// apps/backend/src/modules/deals/deals.service.ts

import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DealStatus, AvailabilityStatus, ChainRole } from '@prisma/client';
import { ListingRefService } from '../catalog/listing-ref.service';

const VALID_TRANSITIONS: Record<DealStatus, DealStatus[]> = {
  INITIATED:      ['NEGOTIATING', 'FALLEN_THROUGH'],
  NEGOTIATING:    ['AGREED', 'FALLEN_THROUGH', 'DISPUTED'],
  AGREED:         ['COMPLETED', 'FALLEN_THROUGH', 'DISPUTED'],
  COMPLETED:      [],
  FALLEN_THROUGH: [],
  DISPUTED:       ['NEGOTIATING', 'FALLEN_THROUGH'],
};

const AVAILABILITY_MAP: Partial<Record<DealStatus, AvailabilityStatus>> = {
  NEGOTIATING:    'UNDER_NEGOTIATION',
  COMPLETED:      'CLOSED',
  FALLEN_THROUGH: 'AVAILABLE',
};

const LISTING_FIELDS = {
  id: true, bhk: true, city: true, area: true, building: true,
  listingType: true, price: true, availability: true,
} as const;

function paiseToRupees(paise: bigint | null): number | null {
  if (paise === null) return null;
  return Number(paise) / 100;
}

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: ListingRefService,
  ) {}

  /** Legacy copy if this workspace has one, otherwise the catalog listing it can see. */
  private canonicalInclude(workspaceId: string) {
    return {
      include: {

        globalListings: {
          where: { OR: [{ visibility: 'PUBLIC' as const }, { ownerWorkspaceId: workspaceId }] },
          take: 1,
          select: LISTING_FIELDS,
        },
      },
    };
  }

  async findAll(workspaceId: string, query: { status?: string; page?: number; limit?: number }) {
    const { status, page = 1, limit = 20 } = query;
    const skip = (Math.max(1, page) - 1) * limit;

    const where: any = { chain: { some: { workspaceId } } };
    if (status) where.status = status;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.propertyDeal.findMany({
        where,
        orderBy: { initiatedAt: 'desc' },
        skip,
        take: limit,
        include: {
          client: { select: { name: true } },
          canonicalProperty: this.canonicalInclude(workspaceId),
          chain: { where: { workspaceId }, include: { commission: true } },
        },
      }),
      this.prisma.propertyDeal.count({ where }),
    ]);

    return { items: items.map((d) => this.formatDeal(d)), total, pages: Math.ceil(total / limit) };
  }

  async findOne(workspaceId: string, dealId: string) {
    const deal = await this.prisma.propertyDeal.findFirst({
      where: { id: dealId, chain: { some: { workspaceId } } },
      include: {
        client: { select: { name: true } },
        canonicalProperty: this.canonicalInclude(workspaceId),
        chain: {
          include: { workspace: { select: { id: true, name: true, slug: true } }, commission: true },
          orderBy: { position: 'asc' },
        },
        commissions: true,
      },
    });
    if (!deal) throw new NotFoundException('Deal not found');
    return this.formatDeal(deal);
  }

  async create(workspaceId: string, userId: string, dto: {
    listingId: string;
    clientId?: string;
    dealValue?: number;
    commissionRate?: number;
    notes?: string;
    initiatorRole?: ChainRole;
    additionalChainLinks?: { workspaceId: string; listingId?: string; role: ChainRole }[];
  }) {
    // Accepts a catalog id or a legacy listing id.
    const listing = await this.refs.resolve(workspaceId, dto.listingId);
    if (!listing) throw new NotFoundException('Listing not found');

    const existing = await this.prisma.propertyDeal.findFirst({
      where: {
        canonicalPropertyId: listing.canonicalPropertyId,
        status: { in: ['INITIATED', 'NEGOTIATING', 'AGREED'] },
        chain: { some: { workspaceId } },
      },
      select: { id: true },
    });
    if (existing) {
      throw new BadRequestException('An active deal already exists for this property. Update the existing deal instead.');
    }

    const dealValuePaise = dto.dealValue ? BigInt(Math.round(dto.dealValue * 100)) : null;
    const totalCommission =
      dealValuePaise && dto.commissionRate
        ? BigInt(Math.round(Number(dealValuePaise) * (dto.commissionRate / 100)))
        : null;

    // Informational display figure only — no CommissionSplit row, no money moves.
    const extraLinks = dto.additionalChainLinks ?? [];
    const splitPercent = Number((100 / (1 + extraLinks.length)).toFixed(2));

    const deal = await this.prisma.propertyDeal.create({
      data: {
        canonicalPropertyId: listing.canonicalPropertyId,
        initiatorListingId:  listing.id,
        clientId:            dto.clientId ?? null,
        status:              'INITIATED',
        dealValue:           dealValuePaise,
        totalCommission,
        commissionRate:      dto.commissionRate ?? null,
        notes:               dto.notes ?? null,
        chain: {
          create: [
            {
              workspaceId,
              listingId: listing.id,
              role:      dto.initiatorRole ?? ChainRole.CLOSER,
              position:  0,
              addedBy:   userId,
              splitPercent,
            },
            ...extraLinks.map((link, i) => ({
              workspaceId: link.workspaceId,
              listingId:   link.listingId ?? null,
              role:        link.role,
              position:    i + 1,
              addedBy:     userId,
              splitPercent,
            })),
          ],
        },
      },
      include: {
        chain: { include: { commission: true } },
        canonicalProperty: this.canonicalInclude(workspaceId),
      },
    });

    return this.formatDeal(deal);
  }

  async updateStatus(workspaceId: string, dealId: string, newStatus: DealStatus, notes?: string) {
    const deal = await this.prisma.propertyDeal.findFirst({
      where: { id: dealId, chain: { some: { workspaceId } } },
      select: { id: true, status: true, initiatorListingId: true },
    });
    if (!deal) throw new NotFoundException('Deal not found');

    const allowed = VALID_TRANSITIONS[deal.status];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(`Cannot move from ${deal.status} to ${newStatus}. Allowed: ${allowed.join(', ') || 'none'}`);
    }

    const now = new Date();
    const timestamps: any = {};
    if (newStatus === 'AGREED')         timestamps.agreedAt    = now;
    if (newStatus === 'COMPLETED')      timestamps.completedAt = now;
    if (newStatus === 'FALLEN_THROUGH') timestamps.fallenAt    = now;

    const updated = await this.prisma.propertyDeal.update({
      where: { id: dealId },
      data:  { status: newStatus, notes: notes ?? undefined, ...timestamps },
    });

    const availability = AVAILABILITY_MAP[newStatus];
    if (availability && deal.initiatorListingId) {
      await this.syncAvailability(workspaceId, deal.initiatorListingId, availability);
    }

    return { id: updated.id, status: updated.status };
  }

    /** Status changes update this workspace's own view of the listing. */
  private async syncAvailability(workspaceId: string, listingId: string, availability: AvailabilityStatus) {
    const exists = await this.prisma.listing.findUnique({ where: { id: listingId }, select: { id: true } });
    if (!exists) return;
    await this.prisma.listingState.upsert({
      where:  { workspaceId_listingId: { workspaceId, listingId } },
      create: { workspaceId, listingId, availability },
      update: { availability },
    });
  }

  async updateFinancials(workspaceId: string, dealId: string, dto: { dealValue?: number; commissionRate?: number; notes?: string }) {
    const deal = await this.prisma.propertyDeal.findFirst({
      where: { id: dealId, chain: { some: { workspaceId } } },
      select: { id: true, status: true },
    });
    if (!deal) throw new NotFoundException('Deal not found');
    if (deal.status === 'COMPLETED' || deal.status === 'FALLEN_THROUGH') {
      throw new ForbiddenException('Cannot edit a closed deal');
    }

    const dealValuePaise = dto.dealValue != null ? BigInt(Math.round(dto.dealValue * 100)) : undefined;
    const totalCommission =
      dealValuePaise != null && dto.commissionRate != null
        ? BigInt(Math.round(Number(dealValuePaise) * (dto.commissionRate / 100)))
        : undefined;

    const updated = await this.prisma.propertyDeal.update({
      where: { id: dealId },
      data: {
        dealValue:       dealValuePaise,
        totalCommission,
        commissionRate:  dto.commissionRate ?? undefined,
        notes:           dto.notes ?? undefined,
      },
    });

    return {
      id:              updated.id,
      dealValue:       paiseToRupees(updated.dealValue),
      commissionRate:  updated.commissionRate,
      totalCommission: paiseToRupees(updated.totalCommission),
    };
  }

  private formatDeal(deal: any) {
    const listing = deal.canonicalProperty?.globalListings?.[0] ?? null;
    return {
      id:              deal.id,
      status:          deal.status,
      clientName:      deal.client?.name ?? null,
      dealValue:       paiseToRupees(deal.dealValue),
      commissionRate:  deal.commissionRate,
      totalCommission: paiseToRupees(deal.totalCommission),
      notes:           deal.notes,
      initiatedAt:     deal.initiatedAt,
      agreedAt:        deal.agreedAt,
      completedAt:     deal.completedAt,
      fallenAt:        deal.fallenAt,
      canonicalPropertyId: deal.canonicalPropertyId,
      listing: listing
        ? {
            id:           listing.id,
            bhk:          listing.bhk,
            city:         listing.city,
            area:         listing.area,
            building:     listing.building ?? null,
            listingType:  listing.listingType,
            price:        listing.price?.toString() ?? null,
            availability: listing.availability ?? null,
          }
        : null,
      chain: (deal.chain ?? []).map((link: any) => ({
        id:            link.id,
        workspaceId:   link.workspaceId,
        workspaceName: link.workspace?.name ?? null,
        role:          link.role,
        position:      link.position,
        splitPercent:  link.splitPercent ?? null,
        joinedAt:      link.joinedAt,
        commission:    link.commission
          ? { percentage: link.commission.percentage, amount: paiseToRupees(link.commission.amount), status: link.commission.status }
          : null,
      })),
    };
  }
}