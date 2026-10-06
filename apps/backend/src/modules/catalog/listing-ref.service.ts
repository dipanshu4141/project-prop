import { Injectable, NotFoundException } from '@nestjs/common';
import { MediaType, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export type ListingRef = {
  id: string;
  canonicalPropertyId: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  ownerWorkspaceId: string | null;
};

const REF_SELECT = { id: true, canonicalPropertyId: true, visibility: true, ownerWorkspaceId: true } as const;

/** Derived, not stored — same code for everyone. */
export function refCodeFor(id: string): string {
  return `L-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** Catalog listing fields + this workspace's state + visible media (own or shared). */
export function catalogListingSelect(workspaceId: string) {
  return {
    id: true,
    visibility: true,
    ownerWorkspaceId: true,
    canonicalPropertyId: true,
    listingType: true,
    transactionType: true,
    propertyCategory: true,
    propertySubType: true,
    city: true,
    area: true,
    location: true,
    building: true,
    price: true,
    deposit: true,
    bhk: true,
    areaSqft: true,
    furnishing: true,
    urgencyLevel: true,
    availability: true,
    agentName: true,
    firmName: true,
    contacts: true,
    senderContact: true,
    lastSeenAt: true,
    states: {
      where: { workspaceId },
      take: 1,
      select: { availability: true, notes: true, priceOverride: true, hidden: true },
    },
    media: {
      where: {
        deletedAt: null,
        type: { in: [MediaType.IMAGE, MediaType.VIDEO] },
        OR: [{ workspaceId }, { isShared: true }],
      },
      orderBy: { createdAt: 'asc' as const },
      take: 10,
      select: { id: true, url: true, type: true },
    },
  } satisfies Prisma.ListingSelect;
}

/** Same field names the pages already use for a listing. */
export function listingView(l: any) {
  const s = l.states?.[0];
  const phones: string[] = l.contacts?.length ? l.contacts : l.senderContact ? [l.senderContact] : [];
  const agent = phones.length
    ? { id: `contact-${l.id}`, name: l.agentName ?? null, firmName: l.firmName ?? null, isMerged: false, phones: phones.map((p) => ({ phone: p })) }
    : null;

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
    price: s?.priceOverride ?? l.price,
    deposit: l.deposit,
    bhk: l.bhk,
    areaSqft: l.areaSqft,
    furnishing: l.furnishing,
    urgencyLevel: l.urgencyLevel,
    availability: s?.availability ?? l.availability,
    notes: s?.notes ?? null,
    agentName: l.agentName,
    firmName: l.firmName,
    agents: agent ? [agent] : [],
    listingAgents: agent ? [{ agent }] : [],
    media: l.media ?? [],
    lastSeenAt: l.lastSeenAt,
  };
}

@Injectable()
export class ListingRefService {
  constructor(private readonly prisma: PrismaService) {}

  private visible(workspaceId: string): Prisma.ListingWhereInput {
    return { OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: workspaceId }] };
  }

  /** Accepts a catalog id or a legacy workspace-listing id. */
  async resolve(workspaceId: string, id: string): Promise<ListingRef | null> {
    if (!id) return null;

    const direct = await this.prisma.listing.findFirst({
      where: { id, ...this.visible(workspaceId) },
      select: REF_SELECT,
    });
    if (direct) return direct;

    return null;
  }

  async resolveOrThrow(workspaceId: string, id: string): Promise<ListingRef> {
    const ref = await this.resolve(workspaceId, id);
    if (!ref) throw new NotFoundException('Listing not found');
    return ref;
  }

  /** Read-only batch mapping (original id → catalog id). Never promotes. */
  async resolveMany(workspaceId: string, ids: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (ids.length === 0) return out;

    const direct = await this.prisma.listing.findMany({
      where: { id: { in: ids }, ...this.visible(workspaceId) },
      select: { id: true },
    });
    direct.forEach((d) => out.set(d.id, d.id));

    return out;
  }

  /** An unlinked legacy listing becomes a PRIVATE catalog listing for its workspace. */
}