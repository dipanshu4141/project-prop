import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { useDbAuthState } from './db-auth-state';
import {
  makeWASocket,
  DisconnectReason,
  WASocket,
  proto,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import * as crypto from 'crypto';
import P from 'pino';
import { IngestionPhone } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiParserService } from '../../ai/property-parser/ai-parser/ai-parser.service';
import { PreClassifierService } from '../messages/pre-classifier.service';
import { CatalogService } from '../catalog/catalog.service';
import { isWorker } from '../../common/runtime';
import { last10, phoneFromJid } from '../contacts/contact-parser';
import { ConcurrencyQueue } from '../../common/concurrency-queue';

type SessionStatus = 'CONNECTED' | 'DISCONNECTED' | 'QR_PENDING' | 'CONNECTING';

interface SessionMeta {
  socket: WASocket;
  status: SessionStatus;
  syncDone: boolean;
}

/* ── Processing queue tunables ── */
const MAX_PENDING = 2000;                    // beyond this, messages wait for the sweeper
const MAX_ATTEMPTS = 5;
const RETRY_WINDOW_MS = 24 * 60 * 60 * 1000; // never retry anything older than a day
const SWEEP_GRACE_MS = 2 * 60 * 1000;        // backoff base: 2m, 6m, 18m, 54m, 162m

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

@Injectable()
export class IngestionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IngestionService.name);
  private sessions = new Map<string, SessionMeta>();
  private readonly starting = new Set<string>();
  private readonly startedAt = new Date();
  private lastGroupMessageAt: Date | null = null;

  // Bounded concurrency: a burst can't exhaust the DB pool or hammer Gemini.
  private readonly queue = new ConcurrencyQueue(Number(process.env.PROCESS_CONCURRENCY ?? 3), MAX_PENDING);
  private readonly inFlight = new Set<string>();

  constructor(
    private prisma: PrismaService,
    private aiParser: AiParserService,
    private preClassifier: PreClassifierService,
    private catalog: CatalogService,
  ) {}

  /** Heartbeat for the watchdog — last subscribed-group message seen since boot. */
  getLastMessageAt(): Date {
    return this.lastGroupMessageAt ?? this.startedAt;
  }

  /** Messages waiting or being processed right now. */
  queueDepth(): number {
    return this.queue.size;
  }

  async onModuleInit() {
    if (!isWorker()) {
      this.logger.log('RUN_WORKER=false — WhatsApp sessions, processing and crons run in the worker');
      return;
    }
    const phones = await this.prisma.ingestionPhone.findMany({ where: { active: true } });
    for (const phone of phones) {
      await this.startSession(phone).catch((err) =>
        this.logger.error(`Failed to start session for ${phone.phone}: ${err.message}`),
      );
    }
  }

  async onModuleDestroy() {
    for (const [phoneId, meta] of this.sessions.entries()) {
      await meta.socket.end(undefined);
      this.sessions.delete(phoneId);
    }
  }

  // ─── Session Management ────────────────────────────────────────────────────

  async startSession(phone: IngestionPhone) {
    if (!isWorker()) return; // the worker's reconcile picks the phone up within a minute
    if (this.sessions.has(phone.id) || this.starting.has(phone.id)) {
      this.logger.warn(`Session for ${phone.phone} already running`);
      return;
    }
    this.starting.add(phone.id);

    try {
      const { state, saveCreds } = await useDbAuthState(this.prisma, phone.id);

      const { version } = await fetchLatestBaileysVersion();
      const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: P({ level: 'silent' }),
        browser: ['GrowCliento', 'Chrome', '120.0.0'],
      });

      this.sessions.set(phone.id, { socket: sock, status: 'CONNECTING', syncDone: false });

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          const meta = this.sessions.get(phone.id);
          if (meta) meta.status = 'QR_PENDING';
          await this.prisma.ingestionPhone.update({ where: { id: phone.id }, data: { qrCode: qr } });
          this.logger.log(`QR saved to DB for ${phone.phone}`);
        }

        if (connection === 'open') {
          const meta = this.sessions.get(phone.id);
          if (meta) meta.status = 'CONNECTED';
          await this.prisma.ingestionPhone.update({ where: { id: phone.id }, data: { qrCode: null } });
          this.logger.log(`Connected: ${phone.phone}`);
          // Delay sync — WA rate-limits groupFetchAllParticipating if called immediately
          setTimeout(() => this.syncGroups(phone.id, sock), 30000);
        }

        if (connection === 'close') {
          const reason = (lastDisconnect?.error as Boom)?.output?.statusCode;
          this.logger.warn(`Disconnected: ${phone.phone}, reason=${reason}`);

          const meta = this.sessions.get(phone.id);
          if (meta) meta.status = 'DISCONNECTED';

          const isLoggedOut = reason === DisconnectReason.loggedOut; // 401
          const isRejected  = reason === 405;

          const fresh = await this.prisma.ingestionPhone.findUnique({ where: { id: phone.id } });

          // Release the dead socket's listeners/state before reconnecting
          try {
            sock.ev.removeAllListeners('connection.update');
            sock.ev.removeAllListeners('creds.update');
            sock.ev.removeAllListeners('messages.upsert');
            sock.end(undefined);
          } catch {}

          this.sessions.delete(phone.id);
          if (fresh?.active) {
            if (isLoggedOut || isRejected) {
              // Clear DB auth state so a fresh QR is generated
              await this.prisma.waAuthState.deleteMany({ where: { id: { startsWith: `${phone.id}:` } } });
            }
            setTimeout(() => this.startSession(fresh), 3000);
          }
        }
      });

      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
          await this.handleMessage(msg, phone.id).catch((err) =>
            this.logger.error(`handleMessage error: ${err.message}`),
          );
        }
      });
    } finally {
      this.starting.delete(phone.id);
    }
  }

  async stopSession(phoneId: string) {
    const meta = this.sessions.get(phoneId);
    if (!meta) return;
    await meta.socket.end(undefined);
    this.sessions.delete(phoneId);
  }

  /** Worker only: start sessions for newly added phones, stop removed ones. */
  @Cron(CronExpression.EVERY_MINUTE)
  async reconcileSessions() {
    if (!isWorker()) return;
    const phones = await this.prisma.ingestionPhone.findMany({ where: { active: true } });
    const activeIds = new Set(phones.map((p) => p.id));
    for (const p of phones) {
      if (!this.sessions.has(p.id) && !this.starting.has(p.id)) {
        await this.startSession(p).catch((err) => this.logger.error(`reconcile start ${p.phone}: ${err.message}`));
      }
    }
    for (const id of [...this.sessions.keys()]) {
      if (!activeIds.has(id)) await this.stopSession(id);
    }
  }

  // ─── Manual ingestion (user-initiated, low volume — runs inline) ───────────

  async ingestManual(input: { workspaceId: string; text: string; sender?: string }) {
    const { workspaceId, text, sender } = input;
    const hash = sha256(text);
    const messageKey = `manual-${workspaceId}-${hash}`;

    const cached = await this.prisma.globalMessageCache.findUnique({ where: { hash } });

    const savedMessage = await this.prisma.message.upsert({
      where: { messageKey },
      create: { messageKey, rawText: text, groupName: 'MANUAL', sender, receivedAt: new Date(), workspaceId, processedAt: new Date() },
      update: {},
    }).catch(() => null);

    const messageId = savedMessage?.id ?? '';

    if (cached) {

      await this.catalog.ingestMessage({
        messageId, text, aiResult: cached.aiResult as any, senderPhone: last10(sender), seenAt: new Date(), ownerWorkspaceId: workspaceId,
      });
      return;
    }

    const classified = this.preClassifier.classify(text);
    if (classified.skip) return;

    const outcome = await this.aiParser.parseMessage(text);
    if (!outcome.success) return;

    await this.prisma.globalMessageCache.upsert({
      where:  { hash },
      create: { hash, aiResult: outcome.data as any },
      update: {},
    });

    await this.catalog.ingestMessage({
      messageId, text, aiResult: outcome.data, senderPhone: last10(sender), seenAt: new Date(), ownerWorkspaceId: workspaceId,
    });
  }

  // ─── Backfill (only the group just subscribed; no per-workspace copies) ───


  // ─── Message intake: save, then queue ──────────────────────────────────────

  private async handleMessage(msg: proto.IWebMessageInfo, phoneId: string) {
    const groupJid = msg.key?.remoteJid;
    if (!groupJid?.endsWith('@g.us')) return;

    const text = textOf(msg);
    if (!text.trim()) return;

    const sender = msg.key?.participant || groupJid || '';
    const senderPhone = senderPhoneOf(msg);
    const senderName = (msg.pushName ?? '').trim() || null;

    // Private group linking code PAI-XXXX
    const paiMatch = text.trim().match(/^PAI-[A-Z0-9]{4}$/);
    if (paiMatch) {
      const code = paiMatch[0];
      const request = await this.prisma.privateGroupRequest.findUnique({ where: { code } });
      if (request && request.status === 'PENDING' && request.expiresAt > new Date()) {
        const meta = this.sessions.get(phoneId);
        let groupName = groupJid;
        if (meta?.socket) {
          try {
            const groupMeta = await meta.socket.groupMetadata(groupJid);
            groupName = groupMeta.subject ?? groupJid;
          } catch {}
        }

        // Only claim ownership on first creation; never overwrite workspaceId on update.
        const group = await this.prisma.ingestionGroup.upsert({
          where: { groupJid_ingestionPhoneId: { groupJid, ingestionPhoneId: phoneId } },
          create: {
            groupJid,
            groupName,
            ingestionPhoneId: phoneId,
            isPrivate: true,
            workspaceId: request.workspaceId,
            claimExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          update: { groupName, isPrivate: true, workspaceId: request.workspaceId },
        });

        await this.prisma.$transaction(async (tx) => {
          await tx.privateGroupRequest.update({
            where: { id: request.id },
            data:  { status: 'LINKED', groupJid, groupName },
          });
          await tx.groupSubscription.upsert({
            where: { groupId_workspaceId: { groupId: group.id, workspaceId: request.workspaceId } },
            create: { groupId: group.id, workspaceId: request.workspaceId, active: true },
            update: { active: true },
          });
        });

          this.catalog.invalidateGroup(groupJid);   // ← add here

        this.logger.log(`Private group linked: ${groupJid} (${groupName}) → workspace ${request.workspaceId}`);
      }
      return;
    }

    // Every group the ingestion numbers are in is ingested — subscribing is no longer
    // needed to see listings. Groups joined after the last sync are registered here.
    let group = await this.prisma.ingestionGroup.findUnique({
      where: { groupJid_ingestionPhoneId: { groupJid, ingestionPhoneId: phoneId } },
      select: { id: true, groupName: true },
    });
    if (!group) {
      let groupName = groupJid;
      const meta = this.sessions.get(phoneId);
      try {
        if (meta?.socket) groupName = (await meta.socket.groupMetadata(groupJid)).subject ?? groupJid;
      } catch {}
      group = await this.prisma.ingestionGroup.upsert({
        where: { groupJid_ingestionPhoneId: { groupJid, ingestionPhoneId: phoneId } },
        create: { groupJid, groupName, ingestionPhoneId: phoneId },
        update: {},
        select: { id: true, groupName: true },
      });
    }

    this.lastGroupMessageAt = new Date();

    const now = new Date();
    const messageKey = `${groupJid}:${sha256(text)}`;

    // Save first — a crash or AI failure can no longer lose the message.
    // An identical repost reuses the row and re-queues it with a fresh sighting time.
    const saved = await this.prisma.message.upsert({
      where: { messageKey },
      create: {
        messageKey,
        rawText: text,
        groupName: group.groupName,
        sender,
        senderPhone,
        senderName,
        receivedAt: now,
      },
      update: {
        receivedAt: now, processedAt: null, processAttempts: 0, processError: null,
        sender, senderPhone, senderName,   // a repost by someone else → the newest poster
      },
      select: { id: true },
    }).catch((err) => {
      this.logger.error(`Message save failed: ${err.message}`);
      return null;
    });
    if (!saved) return;

    if (!this.enqueue(saved.id)) {
      this.logger.warn(`Queue full — message ${saved.id} left for the sweeper`);
    }
  }

  // ─── Processing ────────────────────────────────────────────────────────────

  private enqueue(messageId: string): boolean {
    if (this.inFlight.has(messageId)) return true;
    this.inFlight.add(messageId);
    const accepted = this.queue.add(async () => {
      try {
        await this.processMessage(messageId);
      } finally {
        this.inFlight.delete(messageId);
      }
    });
    if (!accepted) this.inFlight.delete(messageId);
    return accepted;
  }

  private async processMessage(messageId: string): Promise<void> {
    const msg = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: {
        id: true, rawText: true, messageKey: true, sender: true, senderPhone: true, senderName: true,
        receivedAt: true, processedAt: true,
      },
    });
    if (!msg || msg.processedAt) return;

    try {
      const groupJid = msg.messageKey.split(':')[0];

      const hash = sha256(msg.rawText);
      let aiResult: any;

      const cached = await this.prisma.globalMessageCache.findUnique({ where: { hash }, select: { aiResult: true } });
      if (cached) {
        aiResult = cached.aiResult;
        await this.prisma.globalMessageCache
          .update({ where: { hash }, data: { hitCount: { increment: 1 } } })
          .catch(() => {});
      } else {
        const classified = this.preClassifier.classify(msg.rawText);
        if (classified.skip) return this.markProcessed(msg.id, msg.receivedAt, `SKIPPED:${classified.skipReason}`);

        const outcome = await this.aiParser.parseMessage(msg.rawText);
        if (!outcome.success) {
          if (outcome.reason === 'empty_input') return this.markProcessed(msg.id, msg.receivedAt, 'EMPTY');
          throw new Error(`AI_${outcome.reason}`); // retryable: timeout, gemini_error, parse/shape errors
        }
        aiResult = outcome.data;
        await this.prisma.globalMessageCache.upsert({
          where:  { hash },
          create: { hash, aiResult: aiResult as any },
          update: {},
        });
      }

      await this.catalog.ingestMessage({
        messageId: msg.id,
        groupJid,
        aiResult,
        text: msg.rawText,
        senderPhone: msg.senderPhone ?? phoneFromJid(msg.sender),
        senderName: msg.senderName,
        seenAt: msg.receivedAt,
      });
      await this.markProcessed(msg.id, msg.receivedAt, null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.message
        .update({
          where: { id: msg.id },
          data: { processAttempts: { increment: 1 }, processError: message.slice(0, 500) },
        })
        .catch(() => {});
      this.logger.warn(`processMessage failed ${msg.id}: ${message}`);
    }
  }

  /**
   * Marks done only if no repost arrived mid-processing (receivedAt unchanged).
   * If one did, the row stays unprocessed and the sweeper handles the newer sighting.
   */
  private async markProcessed(id: string, receivedAt: Date, note: string | null) {
    await this.prisma.message.updateMany({
      where: { id, receivedAt },
      data: { processedAt: new Date(), processError: note },
    });
  }

  /** Worker only: retry unprocessed messages with exponential backoff. */
  @Cron(CronExpression.EVERY_MINUTE)
  async sweepUnprocessed() {
    if (!isWorker()) return;
    const now = Date.now();
    const pending = await this.prisma.message.findMany({
      where: {
        processedAt: null,
        processAttempts: { lt: MAX_ATTEMPTS },
        receivedAt: { gte: new Date(now - RETRY_WINDOW_MS), lte: new Date(now - SWEEP_GRACE_MS) },
        messageKey: { contains: '@g.us:' },
        NOT: { messageKey: { contains: ':backfill:' } },
      },
      orderBy: { receivedAt: 'asc' },
      take: 300,
      select: { id: true, receivedAt: true, processAttempts: true },
    });

    let queued = 0;
    for (const m of pending) {
      if (now - m.receivedAt.getTime() < SWEEP_GRACE_MS * Math.pow(3, m.processAttempts)) continue;
      if (this.enqueue(m.id)) queued++;
    }
    if (queued > 0) this.logger.log(`Sweeper re-queued ${queued} message(s)`);
  }



  // ─── Group Sync ────────────────────────────────────────────────────────────

  private async syncGroups(phoneId: string, sock: WASocket, attempt = 1) {
    const meta = this.sessions.get(phoneId);
    if (!meta) return;
    if (meta.syncDone) return;
    meta.syncDone = true;
    try {
      const groups = await sock.groupFetchAllParticipating();
      for (const [jid, g] of Object.entries(groups)) {
        await this.prisma.ingestionGroup.upsert({
          where: { groupJid_ingestionPhoneId: { groupJid: jid, ingestionPhoneId: phoneId } },
          create: {
            groupJid: jid,
            groupName: g.subject,
            ingestionPhoneId: phoneId,
            claimExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          update: { groupName: g.subject },
        });
      }
      this.logger.log(`syncGroups: synced ${Object.keys(groups).length} groups for ${phoneId}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`syncGroups failed (attempt ${attempt}): ${message}`);
      if (attempt < 3) {
        setTimeout(() => this.syncGroups(phoneId, sock, attempt + 1), 60000 * attempt);
      }
    }
  }

  async syncGroupsForPhone(phoneId: string) {
    const meta = this.sessions.get(phoneId);
    if (!meta || meta.status !== 'CONNECTED') throw new Error('Phone not connected');
    meta.syncDone = false;
    await this.syncGroups(phoneId, meta.socket);
  }

  // ─── Admin API Methods ─────────────────────────────────────────────────────

  async addPhone(phone: string, displayName: string, sessionPath: string) {
    const record = await this.prisma.ingestionPhone.upsert({
      where: { phone },
      create: { phone, displayName, sessionPath, active: true },
      update: { displayName, sessionPath, active: true },
    });
    await this.startSession(record);
    return record;
  }

  async removePhone(phoneId: string) {
    await this.stopSession(phoneId);
    await this.prisma.ingestionPhone.update({ where: { id: phoneId }, data: { active: false } });
  }

  getPhoneStatus(phoneId: string): SessionStatus {
    return this.sessions.get(phoneId)?.status ?? 'DISCONNECTED';
  }

  async listPhones() {
    const phones = await this.prisma.ingestionPhone.findMany({
      where: { active: true },
      orderBy: { createdAt: 'asc' },
    });
    return phones.map((p) => ({ ...p, status: this.getPhoneStatus(p.id) }));
  }

  async getQr(phoneId: string) {
    const phone = await this.prisma.ingestionPhone.findUniqueOrThrow({
      where: { id: phoneId },
      select: { qrCode: true },
    });
    return phone.qrCode;
  }

  async listPhoneGroups(phoneId: string) {
    const meta = this.sessions.get(phoneId);
    if (!meta || meta.status !== 'CONNECTED') return [];
    const groups = await meta.socket.groupFetchAllParticipating();
    return Object.entries(groups).map(([jid, g]) => ({
      jid,
      name: g.subject,
      participantCount: g.participants.length,
    }));
  }

  async listAllGroups() {
    return this.prisma.ingestionGroup.findMany({
      include: {
        phone: { select: { phone: true, displayName: true } },
        _count: { select: { subscriptions: { where: { active: true } } } },
      },
      orderBy: { groupName: 'asc' },
    });
  }

  async addGroup(groupJid: string, groupName: string, ingestionPhoneId: string) {
    return this.prisma.ingestionGroup.upsert({
      where: { groupJid_ingestionPhoneId: { groupJid, ingestionPhoneId } },
      create: { groupJid, groupName, ingestionPhoneId },
      update: { groupName },
    });
  }

  async removeGroup(groupId: string) {
    await this.prisma.groupSubscription.deleteMany({ where: { groupId } });
    return this.prisma.ingestionGroup.delete({ where: { id: groupId } });
  }

  // ─── Workspace API Methods ─────────────────────────────────────────────────

  async getAvailableGroups(workspaceId: string) {
    const subscribed = await this.prisma.groupSubscription.findMany({
      where: { workspaceId, active: true },
      select: { groupId: true },
    });
    const subscribedIds = subscribed.map((s) => s.groupId);
    const now = new Date();

    const groups = await this.prisma.ingestionGroup.findMany({
      where: {
        id: { notIn: subscribedIds },
        OR: [
          { isPrivate: false, OR: [{ claimExpiresAt: null }, { claimExpiresAt: { lt: now } }] },
          { isPrivate: true, workspaceId },
        ],
      },
      include: {
        phone: { select: { phone: true, displayName: true } },
        _count: { select: { subscriptions: { where: { active: true } } } },
      },
      orderBy: { subscriptions: { _count: 'desc' } },
    });

    const lastMessages = await this.prisma.message.findMany({
      where: { groupName: { in: groups.map((g) => g.groupName) } },
      orderBy: { receivedAt: 'desc' },
      distinct: ['groupName'],
      select: { groupName: true, receivedAt: true },
    });
    const lastMsgMap = Object.fromEntries(lastMessages.map((m) => [m.groupName, m.receivedAt]));

    return groups.map((g) => ({
      id:            g.id,
      groupName:     g.groupName,
      groupJid:      g.groupJid,
      phone:         g.phone,
      lastListingAt: lastMsgMap[g.groupName] ?? null,
      _count:        { subscriptions: g._count.subscriptions },
    }));
  }

  async getSubscriptions(workspaceId: string) {
    const subs = await this.prisma.groupSubscription.findMany({
      where: { workspaceId },
      include: { group: { include: { phone: { select: { phone: true, displayName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(subs.map(async (sub) => {
      const listings = await this.prisma.listingSource.aggregate({
        where: { groupId: sub.groupId },
        _count: { listingId: true },
        _max:   { lastSeenAt: true },
      });
      return {
        ...sub,
        propertyCount: listings._count.listingId,
        lastListingAt: listings._max.lastSeenAt ?? null,
      };
    }));
  }

  async subscribe(workspaceId: string, groupId: string) {
    const sub = await this.prisma.groupSubscription.upsert({
      where: { groupId_workspaceId: { groupId, workspaceId } },
      create: { groupId, workspaceId, active: true },
      update: { active: true },
    });

    return sub;
  }

  async unsubscribe(subscriptionId: string, workspaceId: string) {
    return this.prisma.groupSubscription.updateMany({
      where: { id: subscriptionId, workspaceId },
      data: { active: false },
    });
  }
}



/** Text of a message, including photo/video/document captions and disappearing/view-once wrappers. */
function textOf(msg: proto.IWebMessageInfo): string {
  let m: any = msg.message;
  for (let i = 0; i < 3 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ?? m.viewOnceMessage?.message ?? m.viewOnceMessageV2?.message ??
      m.documentWithCaptionMessage?.message ?? null;
    if (!inner) break;
    m = inner;
  }
  return (
    m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption ||
    m?.videoMessage?.caption || m?.documentMessage?.caption || ''
  );
}

/**
 * Sender's phone. Newer WhatsApp sends privacy ids (@lid) that carry no number; Baileys then
 * puts the real number in participantPn / participantAlt / senderPn when it knows it.
 */
function senderPhoneOf(msg: proto.IWebMessageInfo): string | null {
  const k: any = msg.key ?? {};
  for (const jid of [k.participantPn, k.participantAlt, k.senderPn, k.participant, (msg as any).participant]) {
    const p = phoneFromJid(jid);
    if (p) return p;
  }
  return null;
}