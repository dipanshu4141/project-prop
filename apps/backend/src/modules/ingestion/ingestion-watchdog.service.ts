import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../core/prisma/prisma.service';
import { IngestionService } from './ingestion.service';
import { EmailService } from '../../core/email/email.service';
import { isWorker } from '../../common/runtime';

const CONFIRM_AFTER_MS = 10 * 60 * 1000;  // a problem must persist across 2 checks
const COOLDOWN_MS = 6 * 60 * 60 * 1000;   // same alert at most every 6h
const BACKLOG_ALERT = 1000;
const DEAD_LETTER_ALERT = 20;

@Injectable()
export class IngestionWatchdogService {
  private readonly logger = new Logger('IngestionWatchdog');
  private readonly firstSeenBad = new Map<string, number>();
  private lastAlert: { key: string; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestion: IngestionService,
    private readonly email: EmailService,
  ) {}

  @Cron('*/15 * * * *')
  async check() {
    if (!isWorker()) return;
    const now = Date.now();
    const bad: string[] = [];

    // 1) Phone sessions
    const phones = await this.ingestion.listPhones();
    const currentlyBad = new Set<string>();
    for (const p of phones) {
      const label = p.displayName || p.phone;
      let msg: string | null = null;
      if (p.status === 'QR_PENDING') msg = `${label}: logged out — needs a QR re-scan`;
      else if (p.status === 'DISCONNECTED') msg = `${label}: disconnected`;
      if (!msg) continue;

      currentlyBad.add(p.id);
      if (!this.firstSeenBad.has(p.id)) this.firstSeenBad.set(p.id, now);
      if (now - (this.firstSeenBad.get(p.id) as number) >= CONFIRM_AFTER_MS) bad.push(msg);
    }
    for (const id of [...this.firstSeenBad.keys()]) {
      if (!currentlyBad.has(id)) this.firstSeenBad.delete(id);
    }

    // 2) Silence during working hours (IST)
    const hourIST = Number(
      new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()),
    );
    const silenceHours = Number(process.env.SILENCE_ALERT_HOURS ?? 3);
    if (hourIST >= 9 && hourIST < 22) {
      const silentHours = (now - this.ingestion.getLastMessageAt().getTime()) / 3_600_000;
      if (silentHours >= silenceHours) {
        bad.push(`No WhatsApp group messages received for ${silentHours.toFixed(1)}h (during working hours)`);
      }
    }

    // 3) Processing backlog
    const depth = this.ingestion.queueDepth();
    if (depth >= BACKLOG_ALERT) bad.push(`Processing backlog: ${depth} messages waiting`);

    // 4) Dead letters — failed all retries in the last day
    const dead = await this.prisma.message.count({
      where: {
        processedAt: null,
        processAttempts: { gte: 5 },
        receivedAt: { gte: new Date(now - 24 * 60 * 60 * 1000) },
      },
    });
    if (dead >= DEAD_LETTER_ALERT) bad.push(`${dead} messages failed processing after 5 attempts (last 24h)`);

    if (bad.length === 0) return;

    const key = bad.map((b) => b.replace(/[\d.]+/g, '#')).join('|'); // ignore changing numbers when deduping
    if (this.lastAlert && this.lastAlert.key === key && now - this.lastAlert.at < COOLDOWN_MS) return;
    this.lastAlert = { key, at: now };

    this.logger.warn(`Ingestion problems: ${bad.join('; ')}`);
    await this.email.sendOpsAlert('WhatsApp ingestion needs attention', bad);
  }
}