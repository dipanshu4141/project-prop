import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LocalityService, AreaIndex, localityKey, localityBase } from '../requirements/locality.service';
import { scoreCatalogPair } from '../requirements/match-scorer.service';
import { PushService } from '../push/push.service';
import { isWorker } from '../../common/runtime';

const DAY = 86_400_000;
const MIN_SCORE = 40;
const MAX_PER_REQUIREMENT = 30;
const FETCH_CAP = 500;
const REVERSE_CAP = 1000;
const PUBLIC_LISTING_MAX_AGE_MS = 60 * DAY;   // private (manual) listings never age out
const SUPPRESSION_TTL_MS = 45 * DAY;
const STRONG_SCORE = 75;

const LISTING_SELECT = Prisma.validator<Prisma.ListingSelect>()({
  id: true, visibility: true, ownerWorkspaceId: true, canonicalPropertyId: true,
  area: true, bhk: true, price: true, furnishing: true, tenantRestrictions: true,
  areaSqft: true, lastSeenAt: true, chainPolicy: true,
  transactionType: true, propertyCategory: true, availability: true,
});
type CatListing = Prisma.ListingGetPayload<{ select: typeof LISTING_SELECT }>;

const REQ_SELECT = Prisma.validator<Prisma.RequirementSelect>()({
  id: true, visibility: true, ownerWorkspaceId: true, status: true,
  transactionType: true, propertyType: true, bhkMin: true, bhkMax: true,
  budgetMin: true, budgetMax: true, budgetConfidence: true, localities: true,
  furnishing: true, constraints: true, carpetMin: true, carpetMax: true, chainPolicy: true,
});
type CatReq = Prisma.RequirementGetPayload<{ select: typeof REQ_SELECT }>;

function inr(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(2).replace(/\.?0+$/, '')}L`;
  if (n >= 1_000) return `₹${Math.round(n / 1_000)}k`;
  return `₹${Math.round(n)}`;
}

@Injectable()
export class CatalogMatchService {
  private readonly logger = new Logger('CatalogMatch');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly locality: LocalityService,
    private readonly push: PushService,
  ) {}

  /* ── requirement → listings ─────────────────────────────── */

  async scoreRequirement(requirementId: string, opts: { notify?: boolean } = {}): Promise<void> {
    const req = await this.prisma.requirement.findUnique({ where: { id: requirementId }, select: REQ_SELECT });
    if (!req) return;

    if (req.status !== 'ACTIVE' || req.localities.length === 0) {
      await this.prisma.match.deleteMany({ where: { requirementId, followUps: { none: {} } } });
      return;
    }

    const idx = await this.locality.index();
    // Public requirement: any listing (a private listing's match is only shown to its owner).
    // Private requirement: public listings + the owner's own private ones.
    const visibility: Prisma.ListingWhereInput = req.visibility === 'PUBLIC'
      ? {}
      : { OR: [{ visibility: 'PUBLIC' }, { ownerWorkspaceId: req.ownerWorkspaceId }] };

    const listings = await this.prisma.listing.findMany({
      where: {
        availability: 'AVAILABLE',
        transactionType: req.transactionType,
        propertyCategory: req.propertyType,
        AND: [
          visibility,
          { OR: this.listingAreaFilter(req.localities, idx) },
          { OR: [{ visibility: 'PRIVATE' }, { lastSeenAt: { gte: new Date(Date.now() - PUBLIC_LISTING_MAX_AGE_MS) } }] },
        ],
      },
      select: LISTING_SELECT,
      orderBy: { lastSeenAt: 'desc' },
      take: FETCH_CAP,
    });

    const suppressed = await this.suppressedSet(listings.map((l) => l.canonicalPropertyId));
    const scored: { listing: CatListing; score: number; explain: unknown[] }[] = [];
    for (const l of listings) {
      if (suppressed.has(l.canonicalPropertyId)) continue;
      const r = scoreCatalogPair(req, l, idx);
      if (r && r.score >= MIN_SCORE) scored.push({ listing: l, ...r });
    }
    scored.sort((a, b) => b.score - a.score);
    const kept = scored.slice(0, MAX_PER_REQUIREMENT);
    const keepIds = kept.map((k) => k.listing.id);

    const existing = keepIds.length
      ? await this.prisma.match.findMany({ where: { requirementId, listingId: { in: keepIds } }, select: { id: true, listingId: true } })
      : [];
    const byListing = new Map(existing.map((e) => [e.listingId, e.id]));
    const fresh = kept.filter((k) => !byListing.has(k.listing.id));

    const ops: Prisma.PrismaPromise<unknown>[] = [
      // Matches someone is following up on are never removed here.
      this.prisma.match.deleteMany({ where: { requirementId, listingId: { notIn: keepIds }, followUps: { none: {} } } }),
    ];
    if (fresh.length) {
      ops.push(this.prisma.match.createMany({
        data: fresh.map((k) => ({ requirementId, listingId: k.listing.id, score: k.score, explain: k.explain as Prisma.InputJsonValue })),
        skipDuplicates: true,
      }));
    }
    for (const k of kept) {
      const id = byListing.get(k.listing.id);
      if (id) ops.push(this.prisma.match.update({ where: { id }, data: { score: k.score, explain: k.explain as Prisma.InputJsonValue } }));
    }
    await this.prisma.$transaction(ops);

    if (opts.notify) {
      for (const k of fresh.filter((f) => f.score >= STRONG_SCORE).slice(0, 5)) {
        await this.alert(req, k.listing, k.score);
      }
    }
  }

  /* ── listing → requirements ─────────────────────────────── */

  async scoreListing(listingId: string, opts: { notify?: boolean } = {}): Promise<void> {
    const l = await this.prisma.listing.findUnique({ where: { id: listingId }, select: LISTING_SELECT });
    if (!l) return;

    if (l.availability !== 'AVAILABLE' || !l.area || !l.transactionType || !l.propertyCategory
        || (await this.suppressedSet([l.canonicalPropertyId])).size > 0) {
      await this.prisma.match.deleteMany({ where: { listingId, followUps: { none: {} } } });
      return;
    }

    const idx = await this.locality.index();
    const variants = new Set(this.locality.variantsFor(l.area, idx));
    for (const s of this.locality.siblingsFor(l.area, idx)) this.locality.variantsFor(s, idx).forEach((v) => variants.add(v));

    const visibility: Prisma.RequirementWhereInput = l.visibility === 'PUBLIC'
      ? {}
      : { OR: [{ visibility: 'PUBLIC' }, { ownerWorkspaceId: l.ownerWorkspaceId }] };

    const reqs = await this.prisma.requirement.findMany({
      where: {
        status: 'ACTIVE',
        transactionType: l.transactionType,
        propertyType: l.propertyCategory,
        localities: { hasSome: [...variants] },
        ...visibility,
      },
      select: REQ_SELECT,
      orderBy: { lastSeenAt: 'desc' },
      take: REVERSE_CAP,
    });

    const qualified: { req: CatReq; score: number; explain: unknown[] }[] = [];
    for (const r of reqs) {
      const res = scoreCatalogPair(r, l, idx);
      if (res && res.score >= MIN_SCORE) qualified.push({ req: r, ...res });
    }

    const keepReqIds = qualified.map((q) => q.req.id);
    const keepSet = new Set(keepReqIds);
    const existing = keepReqIds.length
      ? await this.prisma.match.findMany({ where: { listingId, requirementId: { in: keepReqIds } }, select: { id: true, requirementId: true } })
      : [];
    const byReq = new Map(existing.map((e) => [e.requirementId, e.id]));
    const fresh = qualified.filter((q) => !byReq.has(q.req.id));
    const complete = reqs.length < REVERSE_CAP;

    const ops: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.match.deleteMany({
        where: {
          listingId,
          followUps: { none: {} },
          requirementId: complete ? { notIn: keepReqIds } : { in: reqs.map((r) => r.id).filter((id) => !keepSet.has(id)) },
        },
      }),
    ];
    if (fresh.length) {
      ops.push(this.prisma.match.createMany({
        data: fresh.map((q) => ({ requirementId: q.req.id, listingId, score: q.score, explain: q.explain as Prisma.InputJsonValue })),
        skipDuplicates: true,
      }));
    }
    for (const q of qualified) {
      const id = byReq.get(q.req.id);
      if (id) ops.push(this.prisma.match.update({ where: { id }, data: { score: q.score, explain: q.explain as Prisma.InputJsonValue } }));
    }
    await this.prisma.$transaction(ops);

    if (opts.notify) {
      for (const q of fresh.filter((f) => f.score >= STRONG_SCORE).slice(0, 50)) {
        await this.alert(q.req, l, q.score);
      }
    }
  }

  /* ── alerts: only workspaces for whom one side is "theirs" ── */

  private async alert(req: CatReq, l: CatListing, score: number) {
    const targets = new Set<string>();

    if (req.visibility === 'PRIVATE' && req.ownerWorkspaceId) {
      targets.add(req.ownerWorkspaceId);
    } else if (l.visibility === 'PRIVATE' && l.ownerWorkspaceId) {
      targets.add(l.ownerWorkspaceId);
    } else {
      // Both public: workspaces that hold the listing (worked with it) or are following this requirement.
      const [states, saved, clients, shares, follows] = await Promise.all([
        this.prisma.listingState.findMany({ where: { listingId: l.id, hidden: false }, select: { workspaceId: true }, take: 50 }),
        this.prisma.savedCollectionItem.findMany({ where: { catalogListingId: l.id }, select: { collection: { select: { workspaceId: true } } }, take: 50 }),
        this.prisma.clientProperty.findMany({ where: { catalogListingId: l.id }, select: { client: { select: { workspaceId: true } } }, take: 50 }),
        this.prisma.propertyShare.findMany({ where: { catalogListingId: l.id }, select: { workspaceId: true }, take: 50 }),
        this.prisma.matchFollowUp.findMany({ where: { match: { requirementId: req.id } }, select: { workspaceId: true }, take: 50 }),
      ]);
      states.forEach((s) => targets.add(s.workspaceId));
      saved.forEach((s) => targets.add(s.collection.workspaceId));
      clients.forEach((c) => targets.add(c.client.workspaceId));
      shares.forEach((s) => targets.add(s.workspaceId));
      follows.forEach((f) => targets.add(f.workspaceId));
    }
    if (targets.size === 0) return;

    const bhk = req.bhkMin != null || req.bhkMax != null ? `${req.bhkMax ?? req.bhkMin} BHK` : 'Property';
    const reqText = `${bhk}${req.localities[0] ? ` in ${req.localities[0]}` : ''}`;
    const price = l.price != null && Number(l.price) > 0 ? ` · ${inr(Number(l.price))}` : '';
    const listingText = `${l.bhk ?? 'Property'}${l.area ? ` in ${l.area}` : ''}${price}`;

    for (const ws of [...targets].slice(0, 50)) {
      await this.push
        .notifyWorkspace(ws, {
          title: `New match · ${score}%`,
          body: `Requirement: ${reqText}\nMatch: ${listingText}`,
          url: `/v2/requirements/${req.id}`,
          tag: `req:${req.id}`,
        })
        .catch((err) => this.logger.warn(`Push failed: ${err.message}`));
    }
  }

  /* ── nightly: expiry, rescoring, trimming ───────────────── */

  @Cron('30 4 * * *', { timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (!isWorker()) return;
    await this.runMaintenance();
  }

  async runMaintenance(): Promise<{ rescored: number }> {
    if (this.running) return { rescored: 0 };
    this.running = true;
    const started = Date.now();
    try {
      const now = Date.now();
      // Requirement lifecycle — same rules as before: stale at 7 days, archived at 30.
      await this.prisma.requirement.updateMany({ where: { status: 'ACTIVE', lastSeenAt: { lt: new Date(now - 7 * DAY) } }, data: { status: 'STALE' } });
      await this.prisma.requirement.updateMany({ where: { status: 'STALE', lastSeenAt: { lt: new Date(now - 30 * DAY) } }, data: { status: 'ARCHIVED' } });
      await this.prisma.requirement.deleteMany({
        where: { status: 'ARCHIVED', lastSeenAt: { lt: new Date(now - 90 * DAY) }, matches: { none: { followUps: { some: {} } } } },
      });

      const rescored = await this.rescoreAllActive();

      await this.prisma.match.deleteMany({ where: { requirement: { status: { not: 'ACTIVE' } }, followUps: { none: {} } } });
      await this.prisma.$executeRaw`
        DELETE FROM "Match" WHERE id IN (
          SELECT id FROM (
            SELECT m.id, row_number() OVER (PARTITION BY m."requirementId" ORDER BY m.score DESC) AS rn
            FROM "Match" m
            WHERE NOT EXISTS (SELECT 1 FROM "MatchFollowUp" f WHERE f."matchId" = m.id)
          ) t WHERE t.rn > 30
        )`;

      this.logger.log(`Catalog maintenance done in ${Math.round((Date.now() - started) / 1000)}s — rescored=${rescored}`);
      return { rescored };
    } finally {
      this.running = false;
    }
  }

  async rescoreAllActive(): Promise<number> {
    let cursor: string | undefined;
    let n = 0;
    for (;;) {
      const batch = await this.prisma.requirement.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 200,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (batch.length === 0) break;
      for (const r of batch) {
        await this.scoreRequirement(r.id).catch((err) => this.logger.error(`Rescore ${r.id}: ${err.message}`));
        n++;
      }
      cursor = batch[batch.length - 1].id;
    }
    return n;
  }

  /* ── helpers ─────────────────────────────────────────────── */

  private async suppressedSet(canonicalIds: string[]): Promise<Set<string>> {
    if (canonicalIds.length === 0) return new Set();
    const rows = await this.prisma.canonicalProperty.findMany({
      where: {
        id: { in: canonicalIds },
        unavailableReportCount: { gte: 2 },
        unavailableReportedAt: { gte: new Date(Date.now() - SUPPRESSION_TTL_MS) },
      },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  private listingAreaFilter(localities: string[], idx: AreaIndex): Prisma.ListingWhereInput[] {
    const variants = new Set<string>();
    const bases = new Set<string>();
    for (const loc of localities) {
      this.locality.variantsFor(loc, idx).forEach((v) => variants.add(v));
      const b = localityBase(localityKey(loc, idx));
      if (b) bases.add(b);
    }
    return [
      ...[...variants].map((v) => ({ area: { equals: v, mode: 'insensitive' as const } })),
      ...[...bases].map((b) => ({ area: { startsWith: b, mode: 'insensitive' as const } })),
    ];
  }
}