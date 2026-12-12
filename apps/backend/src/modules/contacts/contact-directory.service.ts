import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ContactEvidenceKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isWorker } from '../../common/runtime';
import { PostContact, parseContacts, nameKey, toPersonName, toFirmName, looksLikeFirm, last10 } from './contact-parser';
import { resolveEvidence, Evidence, STRENGTH_WEIGHT } from './contact-resolve';
import { buildPeople, DirEntry, Person } from './contact-view';

/** Everything a listing / requirement row stores about who to call. */
export interface MessageContacts {
  phones: string[];            // ordered, 10 digits — fingerprint + search
  firmName: string | null;     // as written in this post
  post: PostContact[];         // raw evidence from this post (kept so rows can be re-labelled later)
  people: Person[];            // what screens show — refreshed when the directory learns more
  senderPhone: string | null;
}

export function contactColumns(mc: MessageContacts) {
  return {
    contacts: mc.phones,
    senderContact: mc.senderPhone,
    firmName: mc.firmName,
    contactPost: mc.post as unknown as Prisma.InputJsonValue,
    contactPeople: mc.people as unknown as Prisma.InputJsonValue,
  };
}

const DIR_SELECT = { phone: true, displayName: true, firmName: true, sharedLine: true, nameLocked: true } as const;
const PROPAGATE_BATCH = 50;
const ROW_BATCH = 500;

@Injectable()
export class ContactDirectoryService {
  private readonly logger = new Logger('ContactDirectory');
  private propagating = false;

  constructor(private readonly prisma: PrismaService) {}

  /* ── ingestion ───────────────────────────────────────────── */

  /** Parse a message's contacts (pure — no DB). People are filled by withPeople(). */
  parseMessage(input: {
    text: string;
    senderPhone?: string | null;
    senderName?: string | null;
    firmHint?: string | null;   // AI firm, or the Add Property form's firm field
  }): MessageContacts {
    const parsed = parseContacts(input.text);
    const senderPhone = last10(input.senderPhone);
    let post = parsed.contacts;
    // No number in the text → the sender is the contact.
    if (post.length === 0 && senderPhone) {
      post = [{ phone: senderPhone, name: toPersonName(input.senderName), strength: 'SENDER' }];
    }
    const firmName = parsed.firm ?? toFirmName(input.firmHint);
    return { phones: post.map((c) => c.phone), firmName, post, people: [], senderPhone };
  }

  /** Attach display people using what the directory knows right now. */
  async withPeople(mc: MessageContacts): Promise<MessageContacts> {
    return { ...mc, people: buildPeople(mc.post, await this.directory(mc.phones)) };
  }

  /** Parse + label, no learning — for private/manual entries. */
  async forMessage(input: { text: string; senderPhone?: string | null; senderName?: string | null; firmHint?: string | null }) {
    return this.withPeople(this.parseMessage(input));
  }

  /**
   * Feed a PUBLIC message's evidence into the global directory. Never call it for private
   * groups or manual entries — their names must not leak to other workspaces.
   */
  async observeMessage(mc: MessageContacts, meta: { messageId: string; seenAt: Date; senderName?: string | null }) {
    await this.observe(mc.post, mc.firmName, mc.senderPhone, meta.senderName ?? null, meta.messageId, meta.seenAt)
      .catch((err) => this.logger.error(`observe failed for ${meta.messageId}: ${err.message}`));
  }

  async directory(phones: string[]): Promise<Map<string, DirEntry>> {
    if (phones.length === 0) return new Map();
    const rows = await this.prisma.contact.findMany({ where: { phone: { in: [...new Set(phones)] } }, select: DIR_SELECT });
    return new Map(rows.map((r) => [r.phone, r]));
  }

  private async observe(
    post: PostContact[], firm: string | null, senderPhone: string | null, senderName: string | null,
    messageId: string, seenAt: Date,
  ) {
    const touched = new Set<string>();

    for (const c of post) {
      await this.bumpContact(c.phone, messageId, seenAt);
      touched.add(c.phone);
      const w = STRENGTH_WEIGHT[c.strength];
      if (c.name && w) await this.addEvidence(c.phone, 'NAME', c.name, nameKey(c.name), w, messageId, seenAt);
      if (firm) await this.addEvidence(c.phone, 'FIRM', firm, firm.toUpperCase(), 1, messageId, seenAt);
    }

    // The sender's WhatsApp profile name is evidence for the sender's own number.
    if (senderPhone && senderName) {
      const firmName = looksLikeFirm(senderName) ? toFirmName(senderName) : null;
      const person = firmName ? null : toPersonName(senderName);
      if (firmName || person) {
        await this.bumpContact(senderPhone, messageId, seenAt);
        touched.add(senderPhone);
        if (person) await this.addEvidence(senderPhone, 'NAME', person, nameKey(person), STRENGTH_WEIGHT.SENDER!, messageId, seenAt);
        if (firmName) await this.addEvidence(senderPhone, 'FIRM', firmName, firmName.toUpperCase(), 2, messageId, seenAt);
      }
    }

    for (const phone of touched) await this.reresolve(phone);
  }

  private async bumpContact(phone: string, messageId: string, seenAt: Date) {
    const c = await this.prisma.contact.upsert({
      where: { phone },
      create: { phone, mentions: 1, lastMessageId: messageId, firstSeenAt: seenAt, lastSeenAt: seenAt },
      update: {},
      select: { lastMessageId: true, lastSeenAt: true },
    });
    if (c.lastMessageId === messageId) return;
    await this.prisma.contact.update({
      where: { phone },
      data: {
        mentions: { increment: 1 },
        lastMessageId: messageId,
        ...(seenAt > c.lastSeenAt ? { lastSeenAt: seenAt } : {}),
      },
    });
  }

  /** One add per distinct message — a requeued repost of the same message never double-counts. */
  private async addEvidence(
    phone: string, kind: ContactEvidenceKind, value: string, key: string, weight: number,
    messageId: string, seenAt: Date, retry = true,
  ): Promise<void> {
    if (!key) return;
    const where = { phone_kind_key: { phone, kind, key } };
    const existing = await this.prisma.contactEvidence.findUnique({ where, select: { lastMessageId: true, lastSeenAt: true } });
    if (existing) {
      const newer = seenAt > existing.lastSeenAt;
      if (existing.lastMessageId === messageId) {
        if (newer) await this.prisma.contactEvidence.update({ where, data: { lastSeenAt: seenAt } });
        return;
      }
      await this.prisma.contactEvidence.update({
        where,
        data: {
          weight: { increment: weight },
          posts: { increment: 1 },
          lastMessageId: messageId,
          ...(newer ? { lastSeenAt: seenAt, value } : {}),
        },
      });
      return;
    }
    try {
      await this.prisma.contactEvidence.create({
        data: { phone, kind, key, value, weight, posts: 1, lastMessageId: messageId, firstSeenAt: seenAt, lastSeenAt: seenAt },
      });
    } catch (e: any) {
      if (e?.code === 'P2002' && retry) return this.addEvidence(phone, kind, value, key, weight, messageId, seenAt, false);
      throw e;
    }
  }

  /** Recompute one number's name/firm; flag rows for re-labelling only when something changed. */
  async reresolve(phone: string, force = false) {
    const [contact, evidence] = await Promise.all([
      this.prisma.contact.findUnique({ where: { phone } }),
      this.prisma.contactEvidence.findMany({ where: { phone }, orderBy: { weight: 'desc' }, take: 80 }),
    ]);
    if (!contact) return;

    const toEv = (e: (typeof evidence)[number]): Evidence =>
      ({ value: e.value, key: e.key, weight: e.weight, posts: e.posts, lastSeenAt: e.lastSeenAt });
    const name = resolveEvidence(evidence.filter((e) => e.kind === 'NAME').map(toEv));
    const firm = resolveEvidence(evidence.filter((e) => e.kind === 'FIRM').map(toEv), { firm: true });

    const next = {
      displayName: contact.nameLocked ? contact.displayName : name.value,
      firmName: contact.firmLocked ? contact.firmName : firm.value,
      sharedLine: contact.nameLocked ? false : name.shared,
      confidence: name.confidence,
    };
    const changed =
      force ||
      next.displayName !== contact.displayName ||
      next.firmName !== contact.firmName ||
      next.sharedLine !== contact.sharedLine;

    await this.prisma.contact.update({
      where: { phone },
      data: { ...next, ...(changed ? { propagateAt: new Date() } : {}) },
    });
  }

  /* ── re-labelling rows when the directory learns something (the "cascade") ── */

  @Cron(CronExpression.EVERY_MINUTE)
  async propagate() {
    if (!isWorker() || this.propagating) return;
    this.propagating = true;
    try {
      const startedAt = new Date();
      const due = await this.prisma.contact.findMany({
        where: { propagateAt: { not: null, lte: startedAt } },
        select: { phone: true },
        take: PROPAGATE_BATCH,
      });
      for (const { phone } of due) {
        await this.relabelRowsFor(phone);
        await this.prisma.contact.updateMany({
          where: { phone, propagateAt: { lte: startedAt } },
          data: { propagateAt: null },
        });
      }
      if (due.length) this.logger.log(`Re-labelled rows for ${due.length} number(s)`);
    } catch (err: any) {
      this.logger.error(`propagate failed: ${err.message}`);
    } finally {
      this.propagating = false;
    }
  }

  async relabelRowsFor(phone: string) {
    // Listings
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.listing.findMany({
        where: { contacts: { has: phone }, ...(cursor ? { id: { gt: cursor } } : {}) },
        select: { id: true, contactPost: true, contactPeople: true },
        orderBy: { id: 'asc' },
        take: ROW_BATCH,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      const dir = await this.directory(rows.flatMap((r) => postOf(r.contactPost).map((c) => c.phone)));
      for (const r of rows) {
        const people = buildPeople(postOf(r.contactPost), dir);
        if (JSON.stringify(people) !== JSON.stringify(r.contactPeople)) {
          await this.prisma.listing.update({ where: { id: r.id }, data: { contactPeople: people as unknown as Prisma.InputJsonValue } });
        }
      }
    }
    // Requirements
    cursor = undefined;
    for (;;) {
      const rows = await this.prisma.requirement.findMany({
        where: { phones: { has: phone }, ...(cursor ? { id: { gt: cursor } } : {}) },
        select: { id: true, contactPost: true, contactPeople: true },
        orderBy: { id: 'asc' },
        take: ROW_BATCH,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      const dir = await this.directory(rows.flatMap((r) => postOf(r.contactPost).map((c) => c.phone)));
      for (const r of rows) {
        const people = buildPeople(postOf(r.contactPost), dir);
        if (JSON.stringify(people) !== JSON.stringify(r.contactPeople)) {
          await this.prisma.requirement.update({ where: { id: r.id }, data: { contactPeople: people as unknown as Prisma.InputJsonValue } });
        }
      }
    }
  }

  /** Private listings: the owner adds a realtor number by hand. */
  async addToListing(listingId: string, rawPhone: string) {
    const phone = last10(rawPhone);
    if (!phone) return null;
    const l = await this.prisma.listing.findUnique({ where: { id: listingId }, select: { contacts: true, contactPost: true } });
    if (!l || l.contacts.includes(phone)) return phone;
    const post = [...postOf(l.contactPost), { phone, name: null, strength: 'NONE' as const }];
    const people = buildPeople(post, await this.directory(post.map((c) => c.phone)));
    await this.prisma.listing.update({
      where: { id: listingId },
      data: {
        contacts: { push: phone },
        contactPost: post as unknown as Prisma.InputJsonValue,
        contactPeople: people as unknown as Prisma.InputJsonValue,
      },
    });
    return phone;
  }

  /* ── admin: the ~5% the system can't settle ──────────────── */

  async adminList(q: { q?: string; filter?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 30));
    const text = String(q.q ?? '').trim();
    const digits = text.replace(/\D/g, '');
    const and: Prisma.ContactWhereInput[] = [];
    if (text) {
      and.push({
        OR: [
          { displayName: { contains: text, mode: 'insensitive' } },
          { firmName: { contains: text, mode: 'insensitive' } },
          ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
        ],
      });
    }
    if (q.filter === 'unresolved') and.push({ displayName: null, sharedLine: false, mentions: { gte: 3 } });
    if (q.filter === 'shared') and.push({ sharedLine: true });
    if (q.filter === 'locked') and.push({ OR: [{ nameLocked: true }, { firmLocked: true }] });
    const where: Prisma.ContactWhereInput = { AND: and };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.contact.findMany({ where, orderBy: [{ mentions: 'desc' }, { phone: 'asc' }], skip: (page - 1) * limit, take: limit }),
      this.prisma.contact.count({ where }),
    ]);
    return { items, total, page, pages: Math.ceil(total / limit) };
  }

  async adminGet(phoneRaw: string) {
    const phone = last10(phoneRaw);
    const contact = phone ? await this.prisma.contact.findUnique({ where: { phone } }) : null;
    if (!contact) throw new NotFoundException('Number not found');
    const evidence = await this.prisma.contactEvidence.findMany({
      where: { phone: contact.phone },
      orderBy: [{ kind: 'asc' }, { weight: 'desc' }],
      take: 40,
    });
    return { ...contact, evidence };
  }

  /** Set (and lock) a name/firm, or unlock to go back to automatic. Rows re-label within a minute. */
  async adminUpdate(phoneRaw: string, dto: { displayName?: string | null; firmName?: string | null; unlockName?: boolean; unlockFirm?: boolean }) {
    const phone = last10(phoneRaw);
    if (!phone || !(await this.prisma.contact.findUnique({ where: { phone }, select: { phone: true } }))) {
      throw new NotFoundException('Number not found');
    }
    const data: Prisma.ContactUpdateInput = {};
    if (dto.displayName !== undefined) { data.displayName = dto.displayName?.trim() || null; data.nameLocked = true; data.sharedLine = false; }
    if (dto.firmName !== undefined) { data.firmName = dto.firmName?.trim() || null; data.firmLocked = true; }
    if (dto.unlockName) data.nameLocked = false;
    if (dto.unlockFirm) data.firmLocked = false;
    await this.prisma.contact.update({ where: { phone }, data });
    await this.reresolve(phone, true);
    return this.adminGet(phone);
  }
}

function postOf(json: Prisma.JsonValue | null | undefined): PostContact[] {
  return Array.isArray(json) ? (json as unknown as PostContact[]) : [];
}
