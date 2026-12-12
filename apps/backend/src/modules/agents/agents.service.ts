import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { last10 } from '../contacts/contact-parser';

/**
 * A realtor = one phone number. Numbers come from the listings this workspace can see;
 * the name/firm come from the Contact directory (public evidence, admin locks), falling back
 * to how the latest listing labelled that number (covers numbers only on your private listings).
 */

const SORTS: Record<string, string> = {
  propertyCount: '"propertyCount"',
  mentions:      '"propertyCount"',
  name:          'name',
  firmName:      '"firmName"',
  createdAt:     '"lastSeenAt"', // the table's date column shows "Last active"
};

type Row = {
  phone: string;
  name: string | null;
  firmName: string | null;
  sharedLine: boolean;
  propertyCount: number;
  lastSeenAt: Date;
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
        SELECT p AS phone, l.id, l."firmName", l."lastSeenAt",
               (SELECT x->>'name' FROM jsonb_array_elements(l."contactPeople") x
                 WHERE x->'phones' @> to_jsonb(p) LIMIT 1) AS "postName"
        FROM "Listing" l, unnest(l.contacts) AS p
        WHERE l.visibility = 'PUBLIC' OR l."ownerWorkspaceId" = ${workspaceId}
      ),
      realtors AS (
        SELECT ph.phone,
               CASE WHEN bool_or(c."sharedLine") AND NOT bool_or(c."nameLocked") THEN NULL
                    ELSE COALESCE(max(c."displayName"),
                                  (array_agg(ph."postName" ORDER BY ph."lastSeenAt" DESC) FILTER (WHERE ph."postName" IS NOT NULL))[1])
               END AS name,
               COALESCE(max(c."firmName"),
                        (array_agg(ph."firmName" ORDER BY ph."lastSeenAt" DESC) FILTER (WHERE ph."firmName" IS NOT NULL))[1]) AS "firmName",
               COALESCE(bool_or(c."sharedLine"), false) AS "sharedLine",
               count(DISTINCT ph.id)::int AS "propertyCount",
               max(ph."lastSeenAt") AS "lastSeenAt"
        FROM phones ph
        LEFT JOIN "Contact" c ON c.phone = ph.phone
        GROUP BY ph.phone
      )`;

    const [rows, totalRows] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        ${base} SELECT * FROM realtors ${filterSql} ORDER BY ${orderSql} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ n: number }[]>`${base} SELECT count(*)::int AS n FROM realtors ${filterSql}`,
    ]);
    const total = totalRows[0]?.n ?? 0;

    return {
      items: rows.map((r) => ({
        id: r.phone,
        name: r.name,
        firmName: r.firmName,
        sharedLine: r.sharedLine,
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

    const [contact, listings, requirementsCount, names] = await Promise.all([
      this.prisma.contact.findUnique({
        where: { phone },
        select: { displayName: true, firmName: true, sharedLine: true, nameLocked: true, firstSeenAt: true, lastSeenAt: true },
      }),
      this.prisma.listing.findMany({
        where: { AND: [this.visible(workspaceId), { contacts: { has: phone } }] },
        orderBy: { lastSeenAt: 'desc' },
        take: 100,
        select: {
          id: true, city: true, area: true, price: true, bhk: true, propertySubType: true, listingType: true,
          firmName: true, contactPeople: true, firstSeenAt: true, lastSeenAt: true,
        },
      }),
      this.prisma.requirement.count({
        where: {
          phones: { has: phone },
          OR: [{ visibility: 'PUBLIC' }, { visibility: 'PRIVATE', ownerWorkspaceId: workspaceId }],
        },
      }),
      // Names seen with this number in public posts — shows who shares an office line.
      this.prisma.contactEvidence.findMany({
        where: { phone, kind: 'NAME' },
        orderBy: { weight: 'desc' },
        take: 5,
        select: { value: true, posts: true },
      }),
    ]);
    if (listings.length === 0 && !contact) throw new NotFoundException('Realtor not found');

    const postName = listings
      .map((l) => (Array.isArray(l.contactPeople) ? (l.contactPeople as any[]) : []).find((p) => p?.phones?.includes(phone))?.name)
      .find(Boolean) ?? null;
    const sharedLine = !!contact?.sharedLine && !contact.nameLocked;

    return {
      id: phone,
      name: sharedLine ? null : contact?.displayName ?? postName,
      firmName: contact?.firmName ?? listings.find((l) => l.firmName)?.firmName ?? null,
      sharedLine,
      knownAs: names.map((n) => ({ name: n.value, posts: n.posts })),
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
      createdAt: contact?.firstSeenAt
        ?? listings.reduce((min, l) => (l.firstSeenAt < min ? l.firstSeenAt : min), listings[0].firstSeenAt),
      lastSeenAt: listings[0]?.lastSeenAt ?? contact?.lastSeenAt ?? null,
    };
  }
}
