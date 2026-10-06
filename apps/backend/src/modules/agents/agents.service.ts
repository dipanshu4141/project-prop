import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

/** A realtor = a phone number seen on catalog listings. No separate agent table to keep in sync. */

function last10(raw: string | null | undefined): string | null {
  const d = String(raw ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? d : null;
}

function variants(phone: string): string[] {
  return [phone, `91${phone}`, `+91${phone}`];
}

const SORTS: Record<string, string> = {
  propertyCount: '"propertyCount"',
  name:          'name',
  firmName:      '"firmName"',
  createdAt:     '"lastSeenAt"', // the table's date column shows "Last active"
};

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  private visible(workspaceId: string): Prisma.ListingWhereInput {
    return { OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: workspaceId }] };
  }

  async getAgentsList(
    workspaceId: string,
    params: { page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc'; q?: string },
  ) {
    const page = Math.max(Number(params.page) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit) || 10, 1), 100);
    const sortBy = SORTS[params.sortBy ?? ''] ? params.sortBy! : 'propertyCount';
    const dir = params.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const q = (params.q ?? '').trim();
    const qDigits = q.replace(/\D/g, '');

    // Whitelisted identifiers only — never user text in Prisma.raw.
    const orderSql = Prisma.raw(`${SORTS[sortBy]} ${dir} NULLS LAST, phone ASC`);
    const filterSql = q
      ? Prisma.sql`WHERE (name ILIKE ${'%' + q + '%'} OR "firmName" ILIKE ${'%' + q + '%'}
                    ${qDigits.length >= 3 ? Prisma.sql`OR phone LIKE ${'%' + qDigits + '%'}` : Prisma.empty})`
      : Prisma.empty;

    const base = Prisma.sql`
      WITH phones AS (
        SELECT right(regexp_replace(p, '\\D', '', 'g'), 10) AS phone,
               l.id, l."agentName", l."firmName", l."lastSeenAt", l."firstSeenAt"
        FROM "Listing" l,
             unnest(CASE WHEN cardinality(l.contacts) > 0 THEN l.contacts ELSE ARRAY[l."senderContact"] END) AS p
        WHERE p IS NOT NULL
          AND (l.visibility = 'PUBLIC' OR l."ownerWorkspaceId" = ${workspaceId})
      ),
      realtors AS (
        SELECT phone,
               (array_agg("agentName" ORDER BY "lastSeenAt" DESC) FILTER (WHERE "agentName" IS NOT NULL))[1] AS name,
               (array_agg("firmName"  ORDER BY "lastSeenAt" DESC) FILTER (WHERE "firmName"  IS NOT NULL))[1] AS "firmName",
               count(DISTINCT id)::int AS "propertyCount",
               max("lastSeenAt") AS "lastSeenAt"
        FROM phones
        WHERE length(phone) = 10
        GROUP BY phone
      )`;

    const [rows, totalRows] = await Promise.all([
      this.prisma.$queryRaw<{ phone: string; name: string | null; firmName: string | null; propertyCount: number; lastSeenAt: Date }[]>`
        ${base} SELECT * FROM realtors ${filterSql} ORDER BY ${orderSql} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ n: number }[]>`${base} SELECT count(*)::int AS n FROM realtors ${filterSql}`,
    ]);
    const total = totalRows[0]?.n ?? 0;

    return {
      items: rows.map((r) => ({
        id: r.phone,
        name: r.name,
        firmName: r.firmName,
        primaryPhone: r.phone,
        phoneCount: 1,
        propertyCount: r.propertyCount,
        createdAt: r.lastSeenAt,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit), sortBy, sortOrder: dir.toLowerCase(), q },
    };
  }

  async getAgentById(workspaceId: string, id: string) {
    const phone = last10(id);
    if (!phone) throw new NotFoundException('Realtor not found');
    const v = variants(phone);

    const listings = await this.prisma.listing.findMany({
      where: { AND: [this.visible(workspaceId), { OR: [{ contacts: { hasSome: v } }, { senderContact: { in: v } }] }] },
      orderBy: { lastSeenAt: 'desc' },
      take: 100,
      select: {
        id: true, city: true, area: true, price: true, bhk: true, propertySubType: true, listingType: true,
        agentName: true, firmName: true, firstSeenAt: true, lastSeenAt: true,
      },
    });
    if (listings.length === 0) throw new NotFoundException('Realtor not found');

    const requirementsCount = await this.prisma.requirement.count({
      where: {
        phones: { hasSome: v },
        OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: workspaceId }],
      },
    });

    return {
      id: phone,
      name: listings.find((l) => l.agentName)?.agentName ?? null,
      firmName: listings.find((l) => l.firmName)?.firmName ?? null,
      phones: [phone],
      properties: listings.map((l) => ({
        id: l.id,
        city: l.city,
        area: l.area,
        price: l.price != null ? l.price.toString() : null,
        bhk: l.bhk,
        propertySubType: l.propertySubType,
        listingType: l.listingType,
      })),
      requirementsCount,
      createdAt: listings.reduce((min, l) => (l.firstSeenAt < min ? l.firstSeenAt : min), listings[0].firstSeenAt),
      lastSeenAt: listings[0].lastSeenAt,
    };
  }
}