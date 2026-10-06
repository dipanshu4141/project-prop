import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { isWorker } from '../../common/runtime';
import { MatchCandidateStatus } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EmailService } from '../../core/email/email.service';

const WAITING: MatchCandidateStatus[] = ['CALL_NO_ANSWER', 'AWAITING_AVAILABILITY', 'AWAITING_MEDIA'];

const REASON: Record<string, string> = {
  CALL_NO_ANSWER: 'No answer — try again',
  AWAITING_AVAILABILITY: 'Awaiting a reply on availability',
  AWAITING_MEDIA: 'Awaiting photos/video',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class DueDigestService {
  private readonly logger = new Logger('DueDigest');

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  @Cron('30 8 * * *', { timeZone: 'Asia/Kolkata' })
  async scheduled() {
    if (!isWorker()) return;
    if (process.env.DUE_DIGEST_ENABLED === 'false') return;
    await this.run();
  }

  async run(): Promise<{ workspaces: number; emails: number }> {
    const due = (
      await this.prisma.matchFollowUp.findMany({
        where: {
          status: { in: WAITING },
          nextActionAt: { lte: new Date() },
          match: { requirement: { status: 'ACTIVE' } },
          workspace: { isActive: true },
        },
        orderBy: { nextActionAt: 'asc' },
        take: 5000,
        select: {
          workspaceId: true,
          status: true,
          match: { select: { listing: { select: { bhk: true, propertySubType: true, area: true } } } },
        },
      })
    ).map((f) => ({ workspaceId: f.workspaceId, status: f.status, listing: f.match.listing }));
    if (due.length === 0) return { workspaces: 0, emails: 0 };

    const byWorkspace = new Map<string, typeof due>();
    for (const row of due) {
      const list = byWorkspace.get(row.workspaceId) ?? [];
      list.push(row);
      byWorkspace.set(row.workspaceId, list);
    }

    // Owners only for now — team members don't get the digest.
    const owners = await this.prisma.workspaceMember.findMany({
      where: { workspaceId: { in: [...byWorkspace.keys()] }, role: 'OWNER', user: { isActive: true } },
      select: { workspaceId: true, user: { select: { email: true, name: true } } },
    });

    let emails = 0;
    for (const owner of owners) {
      const rows = byWorkspace.get(owner.workspaceId) ?? [];
      if (rows.length === 0 || !owner.user.email) continue;

      const items = rows.slice(0, 5).map((r) => ({
        title:
          [[r.listing.bhk, r.listing.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property', r.listing.area]
            .filter(Boolean)
            .join(' · '),
        reason: REASON[r.status] ?? 'Follow up',
      }));

      await this.email.sendDueFollowUpsDigest(owner.user.email, owner.user.name, items, rows.length);
      emails++;
      await sleep(600);
    }

    this.logger.log(`Digest sent: workspaces=${byWorkspace.size} emails=${emails}`);
    return { workspaces: byWorkspace.size, emails };
  }
}