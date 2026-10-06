import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isWorker } from '../../common/runtime';

const DAY = 86_400_000;
const STALE_PUBLIC_LISTING_DAYS = 90;
const MESSAGE_RETENTION_DAYS = 90;
const BATCH = 500;
const MAX_LISTINGS_PER_RUN = 20_000;
const MAX_MESSAGES_PER_RUN = 100_000;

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
      const messages = await this.pruneMessages(new Date(now - MESSAGE_RETENTION_DAYS * DAY));
      this.logger.log(`Prune done in ${Math.round((Date.now() - started) / 1000)}s — listings=${listings} messages=${messages}`);
    } finally {
      this.running = false;
    }
  }

  /** Public listings not reposted in 90 days that nobody worked with. Private listings are never auto-deleted. */
  private async pruneCatalogListings(before: Date): Promise<number> {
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

    let deleted = 0;
    let cursor: string | undefined;
    while (deleted < MAX_LISTINGS_PER_RUN) {
      const batch = await this.prisma.listing.findMany({
        where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
        select: { id: true },
        orderBy: { id: 'asc' },
        take: BATCH,
      });
      if (batch.length === 0) break;
      cursor = batch[batch.length - 1].id;
      const ids = batch.map((b) => b.id);

      // Deal references are plain columns — checked by hand.
      const [links, deals] = await Promise.all([
        this.prisma.dealChainLink.findMany({ where: { listingId: { in: ids } }, select: { listingId: true } }),
        this.prisma.propertyDeal.findMany({ where: { initiatorListingId: { in: ids } }, select: { initiatorListingId: true } }),
      ]);
      const inDeals = new Set<string>([
        ...links.map((l) => l.listingId).filter((x): x is string => Boolean(x)),
        ...deals.map((d) => d.initiatorListingId),
      ]);
      const toDelete = ids.filter((id) => !inDeals.has(id));
      if (toDelete.length === 0) continue;

      const res = await this.prisma.listing.deleteMany({ where: { id: { in: toDelete } } });
      deleted += res.count;
    }
    return deleted;
  }

  /** Old messages no catalog listing or requirement still points at. */
  private async pruneMessages(before: Date): Promise<number> {
    let deleted = 0;
    let cursor: string | undefined;

    while (deleted < MAX_MESSAGES_PER_RUN) {
      const batch = await this.prisma.message.findMany({
        where: { receivedAt: { lt: before }, ...(cursor ? { id: { gt: cursor } } : {}) },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 1000,
      });
      if (batch.length === 0) break;
      cursor = batch[batch.length - 1].id;

      const ids = batch.map((b) => b.id);
      const [ls, rs] = await Promise.all([
        this.prisma.listingSource.findMany({ where: { messageId: { in: ids } }, select: { messageId: true } }),
        this.prisma.requirementSource.findMany({ where: { messageId: { in: ids } }, select: { messageId: true } }),
      ]);
      const used = new Set([...ls, ...rs].map((s) => s.messageId));
      const free = ids.filter((id) => !used.has(id));
      if (free.length === 0) continue;

      const res = await this.prisma.message.deleteMany({ where: { id: { in: free } } });
      deleted += res.count;
    }
    return deleted;
  }
}