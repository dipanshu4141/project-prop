// apps/backend/src/modules/admin/admin-properties.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface CanonicalListQuery {
  page?:           number;
  limit?:          number;
  q?:              string;
  verified?:       'true' | 'false';
  duplicatesOnly?: 'true';
  sortBy?:         string;
  sortOrder?:      string;
}

@Injectable()
export class AdminPropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: CanonicalListQuery) {
    const { q, verified, duplicatesOnly, sortBy } = query;
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const dir = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const where: any = {};

    if (q) {
      where.OR = [
        { globalRefCode: { contains: q, mode: 'insensitive' } },
        {
          globalListings: {
            some: {
              OR: [
                { city:     { contains: q, mode: 'insensitive' } },
                { area:     { contains: q, mode: 'insensitive' } },
                { building: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }
    if (verified === 'true')  where.verified = true;
    if (verified === 'false') where.verified = false;
    if (duplicatesOnly === 'true') where.duplicateLinks = { some: { confirmed: null } };

    const orderBy: any[] =
      sortBy === 'totalDealsCompleted' ? [{ totalDealsCompleted: dir }, { createdAt: 'desc' }]
      : sortBy === 'createdAt'         ? [{ createdAt: dir }]
      :                                  [{ globalListings: { _count: dir } }, { createdAt: 'desc' }];

    const [items, total] = await Promise.all([
      this.prisma.canonicalProperty.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, globalRefCode: true, verified: true, verifiedAt: true,
          totalDealsCompleted: true, lastDealAt: true, createdAt: true,
          _count: { select: { globalListings: true } },
          globalListings: {
            take: 1,
            orderBy: { firstSeenAt: 'asc' },
            select: {
              bhk: true, city: true, area: true, propertySubType: true,
              listingType: true, price: true, availability: true,
            },
          },
          duplicateLinks: { where: { confirmed: null }, select: { id: true } },
        },
      }),
      this.prisma.canonicalProperty.count({ where }),
    ]);

    return {
      items: items.map((cp) => {
        const l = cp.globalListings[0];
        return {
          id: cp.id,
          globalRefCode: cp.globalRefCode,
          verified: cp.verified,
          verifiedAt: cp.verifiedAt,
          listingCount: cp._count.globalListings,
          totalDealsCompleted: cp.totalDealsCompleted,
          lastDealAt: cp.lastDealAt,
          createdAt: cp.createdAt,
          bhk: l?.bhk ?? null,
          city: l?.city ?? null,
          area: l?.area ?? null,
          propertySubType: l?.propertySubType ?? null,
          listingType: l?.listingType ?? null,
          price: l?.price?.toString() ?? null,
          availability: l?.availability ?? null,
          pendingDuplicates: cp.duplicateLinks.length,
        };
      }),
      total,
      pages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const cp = await this.prisma.canonicalProperty.findUnique({
      where: { id },
      include: {
        globalListings: {
          orderBy: { firstSeenAt: 'asc' },
          include: {
            ownerWorkspace: { select: { id: true, name: true, slug: true, logoUrl: true, type: true, plan: true } },
            sources: {
              orderBy: { lastSeenAt: 'desc' },
              take: 1,
              select: { messageId: true, group: { select: { groupName: true } } },
            },
            media: { take: 3, select: { url: true, type: true } },
            _count: { select: { clientProperties: true, shares: true } },
          },
        },
        duplicateLinks: {
          include: { canonicalProperty: { select: { globalRefCode: true } } },
          orderBy: { createdAt: 'desc' },
        },
        deals: {
          orderBy: { initiatedAt: 'desc' },
          take: 10,
          include: {
            chain: {
              include: { workspace: { select: { id: true, name: true } } },
              orderBy: { position: 'asc' },
            },
          },
        },
      },
    });
    if (!cp) throw new NotFoundException('Canonical property not found');

    const messageIds = cp.globalListings.map((l) => l.sources[0]?.messageId).filter((x): x is string => Boolean(x));
    const messages = messageIds.length
      ? await this.prisma.message.findMany({
          where: { id: { in: messageIds } },
          select: { id: true, rawText: true, groupName: true, receivedAt: true },
        })
      : [];
    const byId = new Map(messages.map((m) => [m.id, m]));

    const { globalListings, ...rest } = cp;
    return {
      ...rest,
      listings: globalListings.map(({ ownerWorkspace, sources, _count, contacts, senderContact, agentName, firmName, ...l }) => {
        const phones = contacts.length ? contacts : senderContact ? [senderContact] : [];
        return {
          ...l,
          contacts,
          senderContact,
          agentName,
          firmName,
          workspace: ownerWorkspace,  // null = public listing
          message: sources[0]?.messageId ? byId.get(sources[0].messageId) ?? null : null,
          listingAgents: phones.length
            ? [{ agent: { name: agentName, firmName, phones: phones.map((phone) => ({ phone })) } }]
            : [],
          price: l.price?.toString() ?? null,
          deposit: l.deposit?.toString() ?? null,
          clientCount: _count.clientProperties,
          shareCount: _count.shares,
        };
      }),
    };
  }

  async verify(id: string, adminUserId: string) {
    const existing = await this.prisma.canonicalProperty.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException('Canonical property not found');
    return this.prisma.canonicalProperty.update({
      where: { id },
      data: { verified: true, verifiedAt: new Date(), verifiedById: adminUserId },
      select: { id: true, verified: true, verifiedAt: true },
    });
  }

  async getStats() {
    const [totalCanonical, verified, multi, pendingDuplicates] = await Promise.all([
      this.prisma.canonicalProperty.count(),
      this.prisma.canonicalProperty.count({ where: { verified: true } }),
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM (
          SELECT "canonicalPropertyId" FROM "Listing" GROUP BY 1 HAVING count(*) >= 2
        ) t`,
      this.prisma.duplicateLink.count({ where: { confirmed: null } }),
    ]);
    return {
      totalCanonical,
      verified,
      unverified: totalCanonical - verified,
      multiListed: multi[0]?.n ?? 0,
      pendingDuplicates,
    };
  }
}