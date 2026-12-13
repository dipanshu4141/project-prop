import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isWorker } from '../../common/runtime';

const DAY = 86_400_000;
const STALE_PUBLIC_LISTING_DAYS = 90;
const MESSAGE_RETENTION_DAYS = 90;
const ORPHAN_CANONICAL_DAYS = 90;
const BATCH = 500;
const MESSAGE_BATCH = 1000;
const MAX_LISTINGS_SCANNED_PER_RUN = 20_000;
const MAX_MESSAGES_SCANNED_PER_RUN = 100_000;
const MAX_ERRORS_PER_RUN = 50;

/** Groups written by manual entry (form / paste). Their raw text is kept, not pruned. */
const MANUAL_GROUP = 'MANUAL';

type PruneResult = { deleted: number; kept: number; errors: number };

@Injectable()
export class ListingLifecycleService {
  private readonly logger = new Logger('ListingLifecycle');
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  @Cron('30 3 * * *', { timeZone: 'Asia/Kolkata' })
  async runDailyPrune() {
    if (!isWorker() || this.running) return;
    this.running = true;
    const started = Date.now();
    try {
      const now = Date.now();
      const listings = await this.pruneCatalogListings(new Date(now - STALE_PUBLIC_LISTING_DAYS * DAY));
      const canonicals = await this.pruneOrphanCanonicals(new Date(now - ORPHAN_CANONICAL_DAYS * DAY));
      const messages = await this.pruneMessages(new Date(now - MESSAGE_RETENTION_DAYS * DAY));
      const secs = Math.round((Date.now() - started) / 1000);
      this.logger.log(
        `Prune done in ${secs}s — listings=${listings.deleted} kept_for_deals_or_work=${listings.kept} ` +
          `canonicals=${canonicals} messages=${messages.deleted} errors=${listings.errors + messages.errors}`,
      );
    } catch (err: any) {
      this.logger.error(`Prune aborted: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }

  /**
   * Public listings not reposted in 90 days that nobody worked with.
   * Private listings are never auto-deleted.
   *
   * DEAL PROTECTION: PropertyDeal.initiatorListingId and DealChainLink.listingId are plain
   * string columns (no Prisma relation), so the cascade won't stop a delete. They are checked
   * by hand below. If you ever add a relation from either table to Listing, keep this check.
   */
  private async pruneCatalogListings(before: Date): Promise<PruneResult> {
    const where: Prisma.ListingWhereInput = {
      visibility: 'PUBLIC',
      lastSeenAt: { lt: before },
      clientProperties: { none: {} },
      shares: { none: {} },
      savedIn: { none: {} },
      shortlistItems: { none: {} },
      media: { none: {} },
      states: { none: { OR: [{ notes: { not: null } }, { priceOverride: { not: null } }] } },
      matches: { none: { followUps: { some: {} } } },
    };

    const result: PruneResult = { deleted: 0, kept: 0, errors: 0 };
    let cursor: string | undefined;
    let scanned = 0;

    while (scanned < MAX_LISTINGS_SCANNED_PER_RUN && result.errors < MAX_ERRORS_PER_RUN) {
      try {
        const batch = await this.prisma.listing.findMany({
          where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
          select: { id: true },
          orderBy: { id: 'asc' },
          take: BATCH,
        });
        if (batch.length === 0) break;

        // Advance before anything risky, so a failed batch can't cause a loop.
        cursor = batch[batch.length - 1].id;
        scanned += batch.length;
        const ids = batch.map((b) => b.id);

        const [links, deals] = await Promise.all([
          this.prisma.dealChainLink.findMany({ where: { listingId: { in: ids } }, select: { listingId: true } }),
          this.prisma.propertyDeal.findMany({
            where: { initiatorListingId: { in: ids } },
            select: { initiatorListingId: true },
          }),
        ]);
        const inDeals = new Set<string>([
          ...links.map((l) => l.listingId).filter((x): x is string => Boolean(x)),
          ...deals.map((d) => d.initiatorListingId),
        ]);

        const toDelete = ids.filter((id) => !inDeals.has(id));
        result.kept += ids.length - toDelete.length;
        if (toDelete.length === 0) continue;

        const res = await this.prisma.listing.deleteMany({ where: { id: { in: toDelete } } });
        result.deleted += res.count;
      } catch (err: any) {
        result.errors++;
        this.logger.error(`Listing prune batch failed (after cursor ${cursor ?? 'start'}): ${err?.message}`);
      }
    }
    return result;
  }

  /**
   * Canonical properties (the real-world property records) that no listing uses any more.
   * Only old, unverified ones with no deals, media or duplicate links. The age check stops it
   * from racing a brand-new ingest that has created a canonical but not yet its listing.
   */
  private async pruneOrphanCanonicals(before: Date): Promise<number> {
    try {
      const res = await this.prisma.canonicalProperty.deleteMany({
        where: {
          createdAt: { lt: before },
          verified: false,
          globalListings: { none: {} },
          deals: { none: {} },
          media: { none: {} },
          duplicateLinks: { none: {} },
        },
      });
      return res.count;
    } catch (err: any) {
      this.logger.error(`Canonical prune failed: ${err?.message}`);
      return 0;
    }
  }

  /**
   * Old messages no catalog listing or requirement still points at.
   * Manual-entry messages are kept: they are the only copy of what a broker typed.
   * Runs after listing prune, so messages whose listings were just deleted are collected too.
   */
  private async pruneMessages(before: Date): Promise<PruneResult> {
    const result: PruneResult = { deleted: 0, kept: 0, errors: 0 };
    let cursor: string | undefined;
    let scanned = 0;

    while (scanned < MAX_MESSAGES_SCANNED_PER_RUN && result.errors < MAX_ERRORS_PER_RUN) {
      try {
        const batch = await this.prisma.message.findMany({
          where: {
            receivedAt: { lt: before },
            groupName: { not: MANUAL_GROUP },
            ...(cursor ? { id: { gt: cursor } } : {}),
          },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: MESSAGE_BATCH,
        });
        if (batch.length === 0) break;

        cursor = batch[batch.length - 1].id;
        scanned += batch.length;
        const ids = batch.map((b) => b.id);

        const [ls, rs] = await Promise.all([
          this.prisma.listingSource.findMany({ where: { messageId: { in: ids } }, select: { messageId: true } }),
          this.prisma.requirementSource.findMany({ where: { messageId: { in: ids } }, select: { messageId: true } }),
        ]);
        const used = new Set([...ls, ...rs].map((s) => s.messageId));
        const free = ids.filter((id) => !used.has(id));
        result.kept += ids.length - free.length;
        if (free.length === 0) continue;

        const res = await this.prisma.message.deleteMany({ where: { id: { in: free } } });
        result.deleted += res.count;
      } catch (err: any) {
        result.errors++;
        this.logger.error(`Message prune batch failed (after cursor ${cursor ?? 'start'}): ${err?.message}`);
      }
    }
    return result;
  }
}