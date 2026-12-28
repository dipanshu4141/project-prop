import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ChainRole, ContactChannel, MatchCandidateStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LocalityService } from '../requirements/locality.service';
import { DealsService } from '../deals/deals.service';
import { ListingRefService, refCodeFor } from './listing-ref.service';
import { CatalogMatchService } from './catalog-match.service';
import { agentsFor } from '../contacts/contact-view';

const MMR_CITIES = ['Mumbai', 'Thane', 'Navi Mumbai'];
const WAITING: MatchCandidateStatus[] = ['CALL_NO_ANSWER', 'AWAITING_AVAILABILITY', 'AWAITING_MEDIA'];
const HOUR = 60 * 60 * 1000;

function parseCsv(v: any): string[] {
  if (!v || typeof v !== 'string') return [];
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

function flatten(raw: any): Record<string, any> {
  return Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[v.length - 1] : v]));
}

const MATCH_LISTING_SELECT = {
  id: true, visibility: true, ownerWorkspaceId: true, canonicalPropertyId: true,
  bhk: true, propertySubType: true, area: true, location: true, price: true, listingType: true,
  areaSqft: true, furnishing: true, contacts: true, senderContact: true, firmName: true, contactPeople: true, chainPolicy: true,
  sources: { orderBy: { lastSeenAt: 'desc' as const }, take: 1, select: { messageId: true, group: { select: { groupName: true } } } },
} as const;

const DETAIL_LISTING_SELECT = {
  id: true, visibility: true, ownerWorkspaceId: true,
  listingType: true, propertySubType: true, bhk: true, city: true, area: true, location: true,
  price: true, areaSqft: true, furnishing: true, availability: true, urgencyLevel: true,
  tenantTypes: true, lastSeenAt: true, firmName: true, contactPeople: true,
} as const;

@Injectable()
export class CatalogRequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locality: LocalityService,
    private readonly deals: DealsService,
    private readonly refs: ListingRefService,
    private readonly matcher: CatalogMatchService,
  ) {}

  private visReq(ws: string): Prisma.RequirementWhereInput {
    return { OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: ws }] };
  }

  private visListing(ws: string): Prisma.ListingWhereInput {
    return { OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: ws }] };
  }

  /** Catalog id, or a legacy per-workspace requirement id (old links keep working). */
  private async resolveId(ws: string, id: string): Promise<string> {
    const direct = await this.prisma.requirement.findFirst({ where: { id, ...this.visReq(ws) }, select: { id: true } });
    if (direct) return direct.id;
    throw new NotFoundException('Requirement not found');
  }

  /** "Your inventory": your private listings + ones you've saved, shared, or given notes/status (not hidden). */
  async myListingIds(ws: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const [owned, states, saved, clients, shares] = await Promise.all([
      this.prisma.listing.findMany({ where: { id: { in: ids }, visibility: 'PRIVATE', ownerWorkspaceId: ws }, select: { id: true } }),
      this.prisma.listingState.findMany({ where: { workspaceId: ws, listingId: { in: ids }, hidden: false }, select: { listingId: true } }),
      this.prisma.savedCollectionItem.findMany({ where: { catalogListingId: { in: ids }, collection: { workspaceId: ws } }, select: { catalogListingId: true } }),
      this.prisma.clientProperty.findMany({ where: { catalogListingId: { in: ids }, client: { workspaceId: ws } }, select: { catalogListingId: true } }),
      this.prisma.propertyShare.findMany({ where: { catalogListingId: { in: ids }, workspaceId: ws }, select: { catalogListingId: true } }),
    ]);
    const out = new Set<string>();
    owned.forEach((o) => out.add(o.id));
    states.forEach((s) => out.add(s.listingId));
    [...saved, ...clients, ...shares].forEach((x) => x.catalogListingId && out.add(x.catalogListingId));
    return out;
  }

  /* ── feed ─────────────────────────────────────────────────── */

  async list(ws: string, rawQuery: any) {
    const q = flatten(rawQuery);
    const and: Prisma.RequirementWhereInput[] = [this.visReq(ws)];

    const freshness = q.freshness || q.status;
    if (freshness && freshness !== 'ALL') and.push({ status: freshness });
    else if (!freshness) and.push({ status: 'ACTIVE' });

    const region = String(q.region ?? 'MUMBAI').toUpperCase();
    if (region === 'MUMBAI') {
      and.push({ OR: [{ city: null }, ...MMR_CITIES.map((c) => ({ city: { equals: c, mode: 'insensitive' as const } }))] });
    } else if (region !== 'ALL') {
      and.push({ OR: [{ city: null }, { city: { equals: q.region, mode: 'insensitive' } }] });
    }

    const txn = parseCsv(q.transactionType);
    if (txn.length) and.push({ transactionType: { in: txn as any } });
    if (q.propertyType) and.push({ propertyType: q.propertyType });
    const chain = parseCsv(q.chainPolicy);
    if (chain.length) and.push({ chainPolicy: { in: chain as any } });
        const search = String(q.search ?? '').trim();
    if (search) {
      const digits = search.replace(/\D/g, '');
      const canon = await this.locality.normalizeList([search]);
      and.push({
        OR: [
          { city: { contains: search, mode: 'insensitive' } },
          { localities: { hasSome: [...new Set([search, ...canon])] } },
          { propertySubType: { contains: search, mode: 'insensitive' } },
          { clientProfile: { contains: search, mode: 'insensitive' } },
          { constraints: { has: search } },
          ...(digits.length === 10 ? [{ phones: { has: digits } }] : []),
        ],
      });
    }

    const bhk = parseCsv(q.bhk).map(Number).filter((n) => !isNaN(n));
    if (bhk.length) {
      and.push({
        OR: [
          { bhkMin: null, bhkMax: null },
          ...bhk.map((n) => ({
            AND: [
              { OR: [{ bhkMin: null }, { bhkMin: { lte: n } }] },
              { OR: [{ bhkMax: null }, { bhkMax: { gte: n } }] },
            ],
          })),
        ],
      });
    }

    const rawLocs = parseCsv(q.locality);
    if (rawLocs.length) {
      const canon = await this.locality.normalizeList(rawLocs);
      and.push({ localities: { hasSome: [...new Set([...canon, ...rawLocs])] } });
    }

    const minB = Number(q.minBudget);
    const maxB = Number(q.maxBudget);
    if (!isNaN(maxB) && q.maxBudget) and.push({ OR: [{ budgetMin: null }, { budgetMin: { lte: BigInt(Math.round(maxB * 100)) } }] });
    if (!isNaN(minB) && q.minBudget) and.push({ OR: [{ budgetMax: null }, { budgetMax: { gte: BigInt(Math.round(minB * 100)) } }] });

    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(q.limit) || 20));
    const where: Prisma.RequirementWhereInput = { AND: and };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.requirement.findMany({ where, orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      this.prisma.requirement.count({ where }),
    ]);

    // Best visible match per requirement, and best match that's "yours".
    const ids = items.map((r) => r.id);
    const matches = ids.length
      ? await this.prisma.match.findMany({
          where: { requirementId: { in: ids }, listing: this.visListing(ws) },
          select: { requirementId: true, listingId: true, score: true },
          orderBy: { score: 'desc' },
        })
      : [];
    const mine = await this.myListingIds(ws, [...new Set(matches.map((m) => m.listingId))]);

    const bestAny = new Map<string, number>();
    const bestMine = new Map<string, number>();
    for (const m of matches) {
      if (!bestAny.has(m.requirementId)) bestAny.set(m.requirementId, m.score);
      if (mine.has(m.listingId) && m.score >= 60 && !bestMine.has(m.requirementId)) bestMine.set(m.requirementId, m.score);
    }

    return {
      items: items.map((r) => ({
        ...r,
        isPrivate: r.visibility === 'PRIVATE',
        matchesMyInventory: bestMine.has(r.id),
        matchedScore: bestMine.get(r.id) ?? bestAny.get(r.id) ?? null,
        matchedLocked: false,
      })),
      total,
      page,
      pages: Math.ceil(total / limit),
    };
  }

  /* ── detail ───────────────────────────────────────────────── */

  async detail(ws: string, rawId: string) {
    const id = await this.resolveId(ws, rawId);

    const hasAny = await this.prisma.match.count({ where: { requirementId: id } });
    if (hasAny === 0) await this.matcher.scoreRequirement(id).catch(() => {}); // self-heal

    const requirement = await this.prisma.requirement.findUnique({
      where: { id },
      include: { sources: { orderBy: { lastSeenAt: 'desc' }, take: 1, select: { messageId: true } } },
    });
    if (!requirement) throw new NotFoundException('Requirement not found');

    const msgId = requirement.sources[0]?.messageId;
    const message = msgId
      ? await this.prisma.message.findUnique({ where: { id: msgId }, select: { rawText: true, groupName: true } })
      : null;

    const matches = await this.prisma.match.findMany({
      where: { requirementId: id, listing: this.visListing(ws) },
      orderBy: { score: 'desc' },
      include: {
        listing: { select: MATCH_LISTING_SELECT },
        followUps: { where: { workspaceId: ws }, take: 1 },
      },
    });
    const mine = await this.myListingIds(ws, matches.map((m) => m.listingId));
    const msgIds = matches
      .map((m: any) => m.listing.sources?.[0]?.messageId)
      .filter((x: string | undefined): x is string => !!x);
    const msgs = msgIds.length
      ? await this.prisma.message.findMany({ where: { id: { in: msgIds } }, select: { id: true, rawText: true, groupName: true } })
      : [];
    const msgById = new Map(msgs.map((x) => [x.id, x]));
    const candidates = matches.map((m) => this.toCandidate(m, mine, msgById));

    const fresh = candidates.filter((c) => c.status === 'NEW');
    const recommended = fresh.slice(0, 4);
    const weaker = fresh.slice(4);
    const followUps: Record<string, typeof candidates> = {};
    for (const c of candidates.filter((c) => c.status !== 'NEW')) {
      (followUps[c.status] ??= []).push(c);
    }
    for (const k of Object.keys(followUps)) {
      followUps[k].sort((a, b) => (a.nextActionAt?.getTime() ?? Infinity) - (b.nextActionAt?.getTime() ?? Infinity));
    }

    const { sources, ...req } = requirement;
    return {
      requirement: { ...req, isPrivate: req.visibility === 'PRIVATE', message },
      recommended,
      weaker,
      followUps,
    };
  }

    private toCandidate(m: any, mine: Set<string>, msgById: Map<string, { rawText: string; groupName: string | null }>) {
    const f = m.followUps?.[0];
    const l = m.listing;
    const isMine = mine.has(l.id);
    const src = l.sources?.[0];
    const msg = src?.messageId ? msgById.get(src.messageId) : undefined;
    return {
      id: m.id,
      score: m.score,
      explain: m.explain,
      status: (f?.status ?? 'NEW') as string,
      attemptCount: f?.attemptCount ?? 0,
      lastContactedAt: f?.lastContactedAt ?? null,
      nextActionAt: (f?.nextActionAt ?? null) as Date | null,
      notes: f?.notes ?? null,
      locked: false,
      expectedChain: isMine ? ('TWO_WAY' as const) : ('THREE_WAY' as const),
      chainWarning: !isMine && l.chainPolicy === 'NO_PLUS_ONE',
      listing: {
        id: l.id,
        refCode: refCodeFor(l.id),
        isMine,
        bhk: l.bhk,
        propertySubType: l.propertySubType,
        area: l.area,
        location: l.location,
        price: l.price != null ? l.price.toString() : null,
        listingType: l.listingType,
        areaSqft: l.areaSqft,
        furnishing: l.furnishing,
        contacts: l.contacts,
        senderContact: l.senderContact,
        message: { groupName: src?.group?.groupName ?? null, rawText: msg?.rawText ?? null },
        listingAgents: agentsFor(l.id, l.contactPeople, l.firmName ?? null).map((agent) => ({ agent })),
      },
    };
  }

  /* ── fix-parse (private requirements only) ─────────────────── */

  async updateFields(ws: string, rawId: string, dto: { budgetMin?: number | null; budgetMax?: number | null; localities?: string[] }) {
    const id = await this.resolveId(ws, rawId);
    const r = await this.prisma.requirement.findUnique({ where: { id }, select: { visibility: true, ownerWorkspaceId: true } });
    if (r?.visibility !== 'PRIVATE' || r.ownerWorkspaceId !== ws) {
      throw new ForbiddenException('Public requirements belong to the poster — only your private ones can be edited.');
    }

    const data: Prisma.RequirementUpdateInput = {};
    if (dto.budgetMin !== undefined) data.budgetMin = dto.budgetMin != null ? BigInt(Math.round(dto.budgetMin * 100)) : null;
    if (dto.budgetMax !== undefined) data.budgetMax = dto.budgetMax != null ? BigInt(Math.round(dto.budgetMax * 100)) : null;
    if (dto.localities !== undefined) {
      const locs = await this.locality.normalizeList(dto.localities);
      data.localities = locs;
      data.city = this.locality.cityFor(locs, await this.locality.index());
    }
    await this.prisma.requirement.update({ where: { id }, data });
    await this.matcher.scoreRequirement(id).catch(() => {});
    return this.detail(ws, id);
  }

  /* ── follow-ups (per workspace) ───────────────────────────── */

  private async loadMatch(ws: string, requirementId: string, matchId: string) {
    const m = await this.prisma.match.findFirst({
      where: { id: matchId, requirementId, requirement: this.visReq(ws), listing: this.visListing(ws) },
      include: { listing: { select: { id: true, canonicalPropertyId: true } } },
    });
    if (!m) throw new NotFoundException('Match not found');
    return m;
  }

  private ensureFollowUp(ws: string, matchId: string) {
    return this.prisma.matchFollowUp.upsert({
      where: { matchId_workspaceId: { matchId, workspaceId: ws } },
      create: { matchId, workspaceId: ws },
      update: {},
    });
  }

  async recordAttempt(ws: string, rawId: string, matchId: string, channel: ContactChannel) {
    const id = await this.resolveId(ws, rawId);
    await this.loadMatch(ws, id, matchId);
    const f = await this.ensureFollowUp(ws, matchId);
    await this.prisma.followUpAttempt.create({ data: { followUpId: f.id, channel } });
    return this.prisma.matchFollowUp.update({ where: { id: f.id }, data: { lastContactedAt: new Date() } });
  }

  async updateNotes(ws: string, rawId: string, matchId: string, notes: string) {
    const id = await this.resolveId(ws, rawId);
    await this.loadMatch(ws, id, matchId);
    const f = await this.ensureFollowUp(ws, matchId);
    const clean = String(notes ?? '').trim().slice(0, 1000);
    return this.prisma.matchFollowUp.update({ where: { id: f.id }, data: { notes: clean || null } });
  }

  async updateStatus(
    ws: string, userId: string, rawId: string, matchId: string,
    status: MatchCandidateStatus, attemptOutcome?: string, notes?: string,
  ) {
    const id = await this.resolveId(ws, rawId);
    const m = await this.loadMatch(ws, id, matchId);
    const f = await this.ensureFollowUp(ws, matchId);

    if (attemptOutcome) {
      const last = await this.prisma.followUpAttempt.findFirst({ where: { followUpId: f.id }, orderBy: { at: 'desc' } });
      if (last) await this.prisma.followUpAttempt.update({ where: { id: last.id }, data: { outcome: attemptOutcome } });
    }

    const data: Prisma.MatchFollowUpUpdateInput = { status, notes: notes ?? f.notes };

    if (status === 'CALL_NO_ANSWER') {
      const attempts = f.attemptCount + 1;
      data.attemptCount = attempts;
      data.nextActionAt = new Date(Date.now() + 2 * HOUR);
      if (attempts >= 3) {
        data.status = 'REJECTED_FOR_THIS_CLIENT';
        data.notes = [f.notes, 'cold'].filter(Boolean).join(' | ');
      }
    } else if (status === 'AWAITING_AVAILABILITY' || status === 'AWAITING_MEDIA') {
      data.nextActionAt = new Date(Date.now() + 24 * HOUR);
    } else if (status === 'NOT_AVAILABLE') {
      data.nextActionAt = null;
      // Closed for me; counts toward the network-wide "gone" signal.
      if (f.status !== 'NOT_AVAILABLE') {
        await this.prisma.listingState.upsert({
          where: { workspaceId_listingId: { workspaceId: ws, listingId: m.listing.id } },
          create: { workspaceId: ws, listingId: m.listing.id, availability: 'CLOSED' },
          update: { availability: 'CLOSED' },
        });
        await this.prisma.canonicalProperty.update({
          where: { id: m.listing.canonicalPropertyId },
          data: { unavailableReportedAt: new Date(), unavailableReportCount: { increment: 1 } },
        });
      }
    } else if (status === 'DEAL') {
      data.nextActionAt = null;
      const isMine = (await this.myListingIds(ws, [m.listing.id])).has(m.listing.id);
      await this.deals.create(ws, userId, {
        listingId: m.listing.id,
        notes: `Started from +1 Deal matching (requirement ${id})`,
        // Not your listing → you're connecting an outside requirement to an outside listing.
        initiatorRole: isMine ? undefined : ChainRole.CONNECTOR,
      });
    } else {
      data.nextActionAt = null;
    }

    return this.prisma.matchFollowUp.update({ where: { id: f.id }, data });
  }

  async due(ws: string) {
    const where: Prisma.MatchFollowUpWhereInput = {
      workspaceId: ws,
      status: { in: WAITING },
      nextActionAt: { lte: new Date() },
      match: { requirement: { status: 'ACTIVE' } },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.matchFollowUp.findMany({
        where,
        orderBy: { nextActionAt: 'asc' },
        take: 20,
        select: {
          id: true, status: true, nextActionAt: true,
          match: {
            select: {
              requirementId: true,
              requirement: { select: { transactionType: true, propertySubType: true, bhkMin: true, bhkMax: true, localities: true } },
              listing: { select: { bhk: true, propertySubType: true, area: true } },
            },
          },
          notes: true,
          attemptCount: true,
        },
      }),
      this.prisma.matchFollowUp.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: r.status,
        nextActionAt: r.nextActionAt,
        requirementId: r.match.requirementId,
        requirement: r.match.requirement,
        listing: r.match.listing,
        notes: r.notes,
        attemptCount: r.attemptCount,
      })),
      total,
    };
  }

  /* ── property page Matches tab ────────────────────────────── */

  async forListing(ws: string, rawListingId: string) {
    const ref = await this.refs.resolveOrThrow(ws, rawListingId);
    const isMine = (await this.myListingIds(ws, [ref.id])).has(ref.id);
    const listing = await this.prisma.listing.findUnique({ where: { id: ref.id }, select: { chainPolicy: true } });

    const matches = await this.prisma.match.findMany({
      where: { listingId: ref.id, requirement: this.visReq(ws) },
      orderBy: { score: 'desc' },
      include: { requirement: true, followUps: { where: { workspaceId: ws }, take: 1 } },
    });

    const rows = matches.map((m) => ({
      id: m.id,
      requirementId: m.requirementId,
      score: m.score,
      status: m.followUps[0]?.status ?? 'NEW',
      sameWorkspace: true, // every visible requirement opens for you now
      expectedChain: isMine ? ('TWO_WAY' as const) : ('THREE_WAY' as const),
      chainWarning: !isMine && listing?.chainPolicy === 'NO_PLUS_ONE',
      requirement: m.requirement,
    }));

    return {
      recommended: rows.filter((r) => r.status === 'NEW' && r.score >= 60),
      weaker:      rows.filter((r) => r.status === 'NEW' && r.score < 60),
      inProgress:  rows.filter((r) => r.status !== 'NEW' && r.status !== 'REJECTED_FOR_THIS_CLIENT'),
      viewerTier:  'PLUS',
    };
  }

  /* ── matches contacted (list + calendar) ──────────────────── */

  async contacted(ws: string, from: Date, to: Date) {
    const where: Prisma.MatchFollowUpWhereInput = {
      workspaceId: ws,
      attempts: { some: { at: { gte: from, lt: to } } },
      match: { requirement: this.visReq(ws), listing: this.visListing(ws) },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.matchFollowUp.findMany({
        where,
        orderBy: { lastContactedAt: 'desc' },
        take: 1000,
        select: {
          id: true, status: true, lastContactedAt: true, nextActionAt: true, notes: true,
          attempts: { where: { at: { gte: from, lt: to } }, orderBy: { at: 'desc' }, select: { channel: true, at: true, outcome: true } },
          match: {
            select: {
              id: true, score: true, requirementId: true,
              requirement: { select: { transactionType: true, propertySubType: true, bhkMin: true, bhkMax: true, localities: true } },
              listing: { select: { bhk: true, propertySubType: true, area: true } },
            },
          },
        },
      }),
      this.prisma.matchFollowUp.count({ where }),
    ]);
    return { items: rows, total };
  }

  /* ── single match (detail page) ───────────────────────────── */

  async matchDetail(ws: string, matchId: string) {
    const m = await this.prisma.match.findFirst({
      where: { id: matchId, requirement: this.visReq(ws), listing: this.visListing(ws) },
      include: {
        requirement: true,
        listing: { select: DETAIL_LISTING_SELECT },
        followUps: {
          where: { workspaceId: ws },
          take: 1,
          select: { status: true, lastContactedAt: true, nextActionAt: true, notes: true, attemptCount: true },
        },
      },
    });
    if (!m) throw new NotFoundException('Match not found');

    const l = m.listing;
    const r = m.requirement;
    const f = m.followUps[0];
    const isMine = (await this.myListingIds(ws, [l.id])).has(l.id);
    const agents = agentsFor(l.id, l.contactPeople, l.firmName ?? null);

    return {
      match: {
        id: m.id,
        score: m.score,
        status: f?.status ?? 'NEW',
        lastContactedAt: f?.lastContactedAt ?? null,
        nextActionAt: f?.nextActionAt ?? null,
        notes: f?.notes ?? null,
        attemptCount: f?.attemptCount ?? 0,
      },
      requirement: {
        id: r.id,
        transactionType: r.transactionType,
        propertyType: r.propertyType,
        propertySubType: r.propertySubType,
        bhkMin: r.bhkMin,
        bhkMax: r.bhkMax,
        budgetMin: r.budgetMin != null ? r.budgetMin.toString() : null,
        budgetMax: r.budgetMax != null ? r.budgetMax.toString() : null,
        budgetConfidence: r.budgetConfidence,
        localities: r.localities,
        furnishing: r.furnishing,
        urgency: r.urgency,
        constraints: r.constraints,
        clientProfile: r.clientProfile,
        chainPolicy: r.chainPolicy,
        status: r.status,
        postCount: r.postCount,
        lastSeenAt: r.lastSeenAt,
        phones: r.phones,
        matchesMyInventory: isMine,
        matchedScore: m.score,
        matchedLocked: false,
      },
      property: {
        id: l.id,
        refCode: refCodeFor(l.id),
        listingType: l.listingType,
        propertySubType: l.propertySubType,
        bhk: l.bhk,
        area: l.area,
        city: l.city,
        location: l.location,
        areaSqft: l.areaSqft,
        price: l.price != null ? l.price.toString() : null,
        availability: l.availability,
        urgencyLevel: l.urgencyLevel,
        agentName: agents[0]?.name ?? null,
        agents,
        furnishing: l.furnishing,
        tenantTypes: l.tenantTypes,
        isPrivate: l.visibility === 'PRIVATE',
        lastSeenAt: l.lastSeenAt,
      },
    };
  }
}