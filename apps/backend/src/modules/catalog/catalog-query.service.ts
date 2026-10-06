import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

import { ListingRefService, refCodeFor } from './listing-ref.service';
import { CatalogMatchService } from './catalog-match.service';

const MMR_CITIES = ['Mumbai', 'Thane', 'Navi Mumbai'];
const AVAILABILITY = ['AVAILABLE', 'UNDER_NEGOTIATION', 'CLOSED', 'ON_HOLD'] as const;
type Availability = (typeof AVAILABILITY)[number];
const ALLOWED_RESTRICTIONS = new Set(['ONLY_VEGETARIAN', 'NO_PETS', 'WORKING_PROFESSIONALS', 'ONLY_MARRIED']);

function parseCsv(v: any): string[] {
  if (!v || typeof v !== 'string') return [];
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

function dateRange(preset?: string): { gte: Date } | null {
  const days = { TODAY: 0, LAST_7_DAYS: 6, LAST_14_DAYS: 13, LAST_30_DAYS: 29 }[preset ?? ''];
  if (days === undefined) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days);
  return { gte: start };
}

@Injectable()
export class CatalogQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: ListingRefService,
    private readonly matcher: CatalogMatchService,
  ) {}

  private visibleTo(workspaceId: string): Prisma.ListingWhereInput {
    return { OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: workspaceId }] };
  }

  private include(workspaceId: string) {
    return {
      states: { where: { workspaceId }, take: 1 },
      sources: {
        orderBy: { lastSeenAt: 'desc' as const },
        take: 3,
        select: { lastSeenAt: true, messageId: true, group: { select: { groupName: true } } },
      },
    };
  }

  /* ── feed ─────────────────────────────────────────────────── */

  async list(workspaceId: string, rawQuery: any) {
    // A repeated param arrives as an array — keep the last value so nothing becomes NaN.
    const query: Record<string, any> = Object.fromEntries(
      Object.entries(rawQuery ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[v.length - 1] : v]),
    );
    const and: Prisma.ListingWhereInput[] = [this.visibleTo(workspaceId)];

    if (query.hidden !== 'show') and.push({ states: { none: { workspaceId, hidden: true } } });

    const region = String(query.region ?? 'MUMBAI');
    if (region.toUpperCase() === 'MUMBAI') {
      and.push({ OR: [{ city: null }, ...MMR_CITIES.map((c) => ({ city: { equals: c, mode: 'insensitive' as const } }))] });
    } else if (region.toUpperCase() !== 'ALL') {
      and.push({ OR: [{ city: null }, { city: { equals: region, mode: 'insensitive' } }] });
    }

    if (query.source === 'private') {
      and.push({ visibility: 'PRIVATE', ownerWorkspaceId: workspaceId });
    } else if (query.source === 'groups') {
      const subs = await this.prisma.groupSubscription.findMany({
        where: { workspaceId, active: true },
        select: { groupId: true },
      });
      and.push({ sources: { some: { groupId: { in: subs.map((s) => s.groupId) } } } });
    }

    if (query.listingType)      and.push({ listingType: query.listingType });
    if (query.propertyCategory) and.push({ propertyCategory: query.propertyCategory });
    const txn = parseCsv(query.transactionType);
    if (txn.length) and.push({ transactionType: { in: txn as any } });

    if (query.q) {
      and.push({ OR: ['city', 'area', 'building', 'location'].map((f) => ({ [f]: { contains: query.q, mode: 'insensitive' } })) });
    }

    const minPrice = /^\d+$/.test(String(query.minPrice ?? '')) ? BigInt(query.minPrice) : null;
    const maxPrice = /^\d+$/.test(String(query.maxPrice ?? '')) ? BigInt(query.maxPrice) : null;
    if (minPrice !== null || maxPrice !== null) {
      const price: Prisma.BigIntNullableFilter = {};
      if (minPrice !== null) price.gte = minPrice;
      if (maxPrice !== null) price.lte = maxPrice;
      and.push({ price });
    }

    const bhk = parseCsv(query.bhk);
    if (bhk.length) and.push({ bhk: { in: bhk } });
    const furnishing = parseCsv(query.furnishing);
    if (furnishing.length) and.push({ furnishing: { in: furnishing as any } });
    const tenantTypes = parseCsv(query.tenantTypes);
    if (tenantTypes.length) and.push({ tenantTypes: { hasSome: tenantTypes as any } });
    const tenantRestrictions = parseCsv(query.tenantRestrictions);
    if (tenantRestrictions.length) and.push({ tenantRestrictions: { hasSome: tenantRestrictions } });

    // Realtor page: listings posted with this phone
    const contact = String(query.contact ?? '').replace(/\D/g, '').slice(-10);
    if (contact.length === 10) {
      const v = [contact, `91${contact}`, `+91${contact}`];
      and.push({ OR: [{ contacts: { hasSome: v } }, { senderContact: { in: v } }] });
    }

    if (query.area)     and.push({ area:     { contains: query.area,     mode: 'insensitive' } });
    if (query.building) and.push({ building: { contains: query.building, mode: 'insensitive' } });
    if (query.location) and.push({ location: { contains: query.location, mode: 'insensitive' } });

    if (query.smart === 'urgent') and.push({ urgencyLevel: { in: ['URGENT', 'VERY_URGENT'] } });

    const range = dateRange(query.datePreset);
    if (range) and.push({ lastSeenAt: range });

    if (AVAILABILITY.includes(query.availability)) {
      const a = query.availability as Availability;
      and.push({
        OR: [
          { states: { some: { workspaceId, availability: a } } },
          { availability: a, states: { none: { workspaceId, availability: { not: null } } } },
        ],
      });
    }

    let orderBy: Prisma.ListingOrderByWithRelationInput[] = [{ lastSeenAt: 'desc' }, { id: 'asc' }];
    if (query.sort === 'urgent')     orderBy = [{ urgencyLevel: 'desc' }, { lastSeenAt: 'desc' }, { id: 'asc' }];
    if (query.sort === 'price_asc')  orderBy = [{ price: { sort: 'asc',  nulls: 'last' } }, { id: 'asc' }];
    if (query.sort === 'price_desc') orderBy = [{ price: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }];

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
    const where: Prisma.ListingWhereInput = { AND: and };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit, include: this.include(workspaceId) }),
      this.prisma.listing.count({ where }),
    ]);

    return { items: rows.map((l) => this.toView(l)), total, page, pages: Math.ceil(total / limit) };
  }

  /* ── detail ───────────────────────────────────────────────── */

  async detail(workspaceId: string, id: string) {
    // Accepts a catalog id or an old workspace-listing id (old links keep working).
    const ref = await this.refs.resolve(workspaceId, id);
    if (!ref) throw new NotFoundException('Listing not found');

    const listing = await this.prisma.listing.findUnique({
      where: { id: ref.id },
      include: this.include(workspaceId),
    });
    if (!listing) throw new NotFoundException('Listing not found');

    const latestMessageId = listing.sources[0]?.messageId;
    const message = latestMessageId
      ? await this.prisma.message.findUnique({
          where: { id: latestMessageId },
          select: { rawText: true, groupName: true, receivedAt: true },
        })
      : null;

    const [mediaCount] = await Promise.all([
      this.prisma.media.count({
        where: {
          deletedAt: null,
          OR: [
            { catalogListingId: listing.id, workspaceId },
            { catalogListingId: listing.id, isShared: true },
            { canonicalPropertyId: listing.canonicalPropertyId, isShared: true },
          ],
        },
      }),
    ]);

    return { ...this.toView(listing), message, mediaCount };
  }

  /* ── my interaction (any listing I can see) ───────────────── */

  async updateState(
    workspaceId: string,
    rawId: string,
    dto: { hidden?: boolean; availability?: string | null; notes?: string | null; priceOverride?: number | string | null },
  ) {
    const ref = await this.refs.resolveOrThrow(workspaceId, rawId);
    const id = ref.id;

    const data: Prisma.ListingStateUncheckedUpdateInput = {};
    if (dto.hidden !== undefined) data.hidden = Boolean(dto.hidden);
    if (dto.availability !== undefined) {
      if (dto.availability !== null && !AVAILABILITY.includes(dto.availability as Availability)) {
        throw new BadRequestException('Invalid availability');
      }
      data.availability = dto.availability as Availability | null;
    }
    if (dto.notes !== undefined) data.notes = dto.notes ? String(dto.notes).slice(0, 2000) : null;
    if (dto.priceOverride !== undefined) {
      data.priceOverride = dto.priceOverride === null || dto.priceOverride === '' ? null : BigInt(dto.priceOverride);
    }
    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update');

    await this.prisma.listingState.upsert({
      where: { workspaceId_listingId: { workspaceId, listingId: id } },
      create: { workspaceId, listingId: id, ...(data as any) },
      update: data,
    });



    return this.detail(workspaceId, id);
  }

  /* ── private listings only: edit details ──────────────────── */

  async updateDetails(workspaceId: string, rawId: string, dto: Record<string, any>) {
    const ref = await this.refs.resolveOrThrow(workspaceId, rawId);
    if (ref.visibility !== 'PRIVATE' || ref.ownerWorkspaceId !== workspaceId) {
      throw new ForbiddenException('Public listings come from the original post — use notes or your own price instead.');
    }

    const data: Prisma.ListingUpdateInput = {};
    const nullableText = ['listingType', 'propertyCategory', 'propertySubType', 'bhk', 'furnishing', 'city', 'area', 'location', 'building'] as const;
    for (const f of nullableText) {
      if (dto[f] !== undefined) (data as any)[f] = dto[f] === '' ? null : dto[f];
    }
    if (dto.urgencyLevel) data.urgencyLevel = dto.urgencyLevel;

    for (const f of ['areaSqft', 'floor', 'totalFloors'] as const) {
      if (dto[f] !== undefined) (data as any)[f] = dto[f] === null || dto[f] === '' ? null : Number(dto[f]);
    }
    for (const f of ['price', 'deposit'] as const) {
      if (dto[f] !== undefined) (data as any)[f] = dto[f] === null || dto[f] === '' ? null : BigInt(dto[f]);
    }
    if (dto.negotiable !== undefined) data.negotiable = dto.negotiable === null ? null : Boolean(dto.negotiable);
    if (dto.availableFrom !== undefined) data.availableFrom = dto.availableFrom ? new Date(dto.availableFrom) : null;
    if (Array.isArray(dto.tenantTypes)) data.tenantTypes = dto.tenantTypes;
    if (Array.isArray(dto.tenantRestrictions)) {
      data.tenantRestrictions = dto.tenantRestrictions.filter((r: string) => ALLOWED_RESTRICTIONS.has(r));
    }

    await this.prisma.listing.update({ where: { id: ref.id }, data });
    this.matcher.scoreListing(ref.id).catch(() => {});
    return this.detail(workspaceId, ref.id);
  }

  async addContact(workspaceId: string, rawId: string, rawPhone: string) {
    const ref = await this.refs.resolveOrThrow(workspaceId, rawId);
    if (ref.visibility !== 'PRIVATE' || ref.ownerWorkspaceId !== workspaceId) {
      throw new ForbiddenException('Realtors on public listings come from the original post.');
    }
    const phone = String(rawPhone ?? '').replace(/\D/g, '').slice(-10);
    if (phone.length !== 10) throw new BadRequestException('Enter a valid 10-digit phone number');

    const l = await this.prisma.listing.findUnique({ where: { id: ref.id }, select: { contacts: true } });
    if (l && !l.contacts.includes(phone)) {
      await this.prisma.listing.update({ where: { id: ref.id }, data: { contacts: { push: phone } } });
    }
    return this.detail(workspaceId, ref.id);
  }

  /** Private listing I own → delete. Anything else → hide just for me. */
  async remove(workspaceId: string, rawId: string) {
    const ref = await this.refs.resolveOrThrow(workspaceId, rawId);

    if (ref.visibility === 'PRIVATE' && ref.ownerWorkspaceId === workspaceId) {

      await this.prisma.listing.delete({ where: { id: ref.id } });
      return { deleted: true };
    }

    await this.prisma.listingState.upsert({
      where: { workspaceId_listingId: { workspaceId, listingId: ref.id } },
      create: { workspaceId, listingId: ref.id, hidden: true },
      update: { hidden: true },
    });
    return { hidden: true };
  }

  /* ── shape ────────────────────────────────────────────────── */

  private toView(l: any) {
    const state = l.states?.[0];
    const phones: string[] = l.contacts?.length ? l.contacts : l.senderContact ? [l.senderContact] : [];

    return {
      id: l.id,
      refCode: refCodeFor(l.id),
      isPrivate: l.visibility === 'PRIVATE',
      canonicalPropertyId: l.canonicalPropertyId,

      listingType: l.listingType,
      transactionType: l.transactionType,
      propertyCategory: l.propertyCategory,
      propertySubType: l.propertySubType,

      city: l.city,
      area: l.area,
      location: l.location,
      building: l.building,

      price: state?.priceOverride ?? l.price,
      originalPrice: l.price,
      deposit: l.deposit,
      bhk: l.bhk,
      areaSqft: l.areaSqft,
      furnishing: l.furnishing,
      floor: l.floor,
      totalFloors: l.totalFloors,

      urgencyLevel: l.urgencyLevel,
      negotiable: l.negotiable,
      availableFrom: l.availableFrom,
      tenantTypes: l.tenantTypes,
      tenantRestrictions: l.tenantRestrictions,
      brokerType: l.brokerType,
      chainPolicy: l.chainPolicy,
      confidence: l.confidence,

      availability: state?.availability ?? l.availability,
      hidden: state?.hidden ?? false,
      notes: state?.notes ?? null,

      firmName: l.firmName,
      agents: phones.length
        ? [{ id: `contact-${l.id}`, name: l.agentName, isMerged: false, phones: phones.map((p) => ({ phone: p })) }]
        : [],

      sourceGroups: (l.sources ?? []).map((s: any) => s.group.groupName),
      firstSeenAt: l.firstSeenAt,
      lastSeenAt: l.lastSeenAt,
      createdAt: l.firstSeenAt,
      marketFirstSeenAt: l.firstSeenAt,

      leadsCount: 0,
      dueFollowUpsCount: 0,
      overdueFollowUpsCount: 0,
    };
  }
}