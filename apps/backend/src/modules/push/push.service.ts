import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from '../../core/prisma/prisma.service';

export type PushPayload = { title: string; body: string; url: string; tag?: string };

const TAG_COOLDOWN_MS = 30 * 60 * 1000;
const WORKSPACE_HOURLY_CAP = 20;
// Only real browser push services — blocks using our server to hit arbitrary URLs.
const PUSH_HOSTS = [
  /(^|\.)fcm\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private configured = false;
  private readonly lastByTag = new Map<string, number>();
  private readonly hourly = new Map<string, { start: number; count: number }>();

  constructor(private readonly prisma: PrismaService) {}

  publicKey(): string | null {
    return process.env.VAPID_PUBLIC_KEY ?? null;
  }

  private ensureConfigured(): boolean {
    if (this.configured) return true;
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    if (!pub || !priv) return false;
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:support@growcliento.com', pub, priv);
    this.configured = true;
    return true;
  }

  async subscribe(
    userId: string,
    workspaceId: string,
    body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } },
    userAgent?: string,
  ) {
    const endpoint = body?.endpoint;
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (!endpoint || !p256dh || !auth || endpoint.length > 1000) {
      throw new BadRequestException('Invalid subscription');
    }

    let host: string;
    try {
      const u = new URL(endpoint);
      if (u.protocol !== 'https:') throw new Error();
      host = u.hostname;
    } catch {
      throw new BadRequestException('Invalid subscription endpoint');
    }
    if (!PUSH_HOSTS.some((re) => re.test(host))) {
      throw new BadRequestException('Unsupported push service');
    }

    await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh, auth, userId, workspaceId, userAgent: userAgent?.slice(0, 300) },
      update: { p256dh, auth, userId, workspaceId, userAgent: userAgent?.slice(0, 300) },
    });
    return { ok: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
    return { ok: true };
  }

  private isQuietHours(): boolean {
    const hour = Number(
      new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()),
    );
    return hour >= 22 || hour < 8;
  }

  private allow(workspaceId: string, tag?: string): boolean {
    const now = Date.now();
    if (tag) {
      const last = this.lastByTag.get(tag);
      if (last && now - last < TAG_COOLDOWN_MS) return false;
    }
    let h = this.hourly.get(workspaceId);
    if (!h || now - h.start > 60 * 60 * 1000) {
      h = { start: now, count: 0 };
      this.hourly.set(workspaceId, h);
    }
    if (h.count >= WORKSPACE_HOURLY_CAP) return false;

    h.count++;
    if (tag) {
      if (this.lastByTag.size > 5000) this.lastByTag.clear();
      this.lastByTag.set(tag, now);
    }
    return true;
  }

  async notifyWorkspace(workspaceId: string, payload: PushPayload, opts: { force?: boolean } = {}): Promise<{ sent: number }> {
    if (!this.ensureConfigured()) return { sent: 0 };
    if (!opts.force && (this.isQuietHours() || !this.allow(workspaceId, payload.tag))) return { sent: 0 };

    const subs = await this.prisma.pushSubscription.findMany({ where: { workspaceId } });
    if (subs.length === 0) return { sent: 0 };

    const data = JSON.stringify(payload);
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            data,
            { TTL: 60 * 60, urgency: 'high' },
          );
          sent++;
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await this.prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
          } else {
            this.logger.warn(`Push send failed (${err?.statusCode ?? 'n/a'}): ${err?.message}`);
          }
        }
      }),
    );
    return { sent };
  }
}