import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LocalityService, localityKey as toLocalityKey } from '../requirements/locality.service';
import { AiRequirement } from '../../ai/property-parser/ai-parser/ai-parser.service';
import { PropertiesService } from '../properties/properties.service';
import { CatalogMatchService } from './catalog-match.service';

const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const GROUP_CACHE_MS = 60_000;
const EXCLUDED_CACHE_MS = 5 * 60_000;

type Target =
  | { kind: 'PUBLIC'; groupIds: string[] }
  | { kind: 'PRIVATE'; ownerWorkspaceId: string; groupIds: string[] }
  | { kind: 'SKIP'; reason: string };

type WriteTarget = Exclude<Target, { kind: 'SKIP' }>;

export type CatalogInput = {
  messageId: string;
  aiResult: any;
  sender: string | null;
  seenAt: Date;
  groupJid?: string;          // group messages
  ownerWorkspaceId?: string;  // manual entries — always private to this workspace
};

function last10(p: string | null | undefined): string | null {
  const d = String(p ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? d : null;
}

function parseLoosePossessionDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Global catalog writer — one row per real listing/requirement, never per workspace.
 * Phase 2: runs alongside the legacy per-workspace writes and must never throw.
 */
@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  private readonly groupCache = new Map<string, { target: Target; at: number }>();
  private excludedCache: { phones: Set<string>; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly locality: LocalityService,
    private readonly properties: PropertiesService,
    private readonly matcher: CatalogMatchService,
  ) {}

  async ingestMessage(input: CatalogInput): Promise<void> {
    try {
      const target: Target = input.ownerWorkspaceId
        ? { kind: 'PRIVATE', ownerWorkspaceId: input.ownerWorkspaceId, groupIds: [] }
        : input.groupJid
          ? await this.resolveGroup(input.groupJid)
          : { kind: 'SKIP', reason: 'NO_SOURCE' };

      if (target.kind === 'SKIP') return;
      if (target.kind === 'PUBLIC' && (await this.isExcluded(input))) return;

      await this.writeRequirements(input, target);
      await this.writeListings(input, target);
    } catch (err: any) {
      this.logger.error(`Catalog write failed for message ${input.messageId}: ${err?.message}`);
    }
  }

  /** Call after a group's privacy/owner changes (e.g. admin "make private"). */
  invalidateGroup(groupJid: string) {
    this.groupCache.delete(groupJid);
  }

  /* ── visibility ──────────────────────────────────────────── */

  private async resolveGroup(groupJid: string): Promise<Target> {
    const hit = this.groupCache.get(groupJid);
    if (hit && Date.now() - hit.at < GROUP_CACHE_MS) return hit.target;

    const groups = await this.prisma.ingestionGroup.findMany({
      where: { groupJid },
      select: { id: true, isPrivate: true, workspaceId: true, phone: { select: { purpose: true } } },
    });

    let target: Target;
    if (groups.length === 0) {
      target = { kind: 'SKIP', reason: 'UNKNOWN_GROUP' };
    } else {
      const priv = groups.filter((g) => g.isPrivate || g.phone.purpose === 'PRIVATE');
      if (priv.length > 0) {
        const owner = priv.find((g) => g.workspaceId)?.workspaceId;
        target = owner
          ? { kind: 'PRIVATE', ownerWorkspaceId: owner, groupIds: priv.map((g) => g.id) }
          : { kind: 'SKIP', reason: 'UNLINKED_PRIVATE' }; // stored, shown to nobody until linked
      } else {
        target = { kind: 'PUBLIC', groupIds: groups.map((g) => g.id) };
      }
    }

    this.groupCache.set(groupJid, { target, at: Date.now() });
    return target;
  }

  private async isExcluded(input: CatalogInput): Promise<boolean> {
    if (!this.excludedCache || Date.now() - this.excludedCache.at > EXCLUDED_CACHE_MS) {
      const rows = await this.prisma.excludedPoster.findMany({ select: { phone: true } });
      this.excludedCache = { phones: new Set(rows.map((r) => r.phone)), at: Date.now() };
    }
    const excluded = this.excludedCache.phones;
    if (excluded.size === 0) return false;

    const r = input.aiResult ?? {};
    const phones: (string | null | undefined)[] = [
      input.sender,
      ...((r.properties ?? []) as any[]).flatMap((p) => p?.contacts ?? p?.phones ?? []),
      ...((r.requirements ?? []) as any[]).flatMap((q) => q?.phones ?? []),
    ];
    return phones.some((p) => {
      const d = last10(p);
      return d !== null && excluded.has(d);
    });
  }

  /* ── requirements ────────────────────────────────────────── */

  private async writeRequirements(input: CatalogInput, target: WriteTarget) {
    const items = input.aiResult?.requirements;
    if (!Array.isArray(items) || items.length === 0) return;

    const chainPolicy = input.aiResult?.chainPolicy || 'UNKNOWN';
    const idx = await this.locality.index();

    for (const item of items as AiRequirement[]) {
      try {
        // ⚠ Fingerprint must stay identical to RequirementsService.upsertRequirement until phase 4.
        const rawPhone = item.phones?.[0] || input.sender || '';
        const phoneDigits = rawPhone.replace(/\D/g, '').slice(-10);
        const phone = phoneDigits.length === 10 ? phoneDigits : (rawPhone || input.messageId);

        const bhkRef = item.bhkMax ?? item.bhkMin;
        const bhkBucket = bhkRef != null ? String(Math.round(bhkRef * 2) / 2) : '';

        const budgetRef = item.budgetMax ?? item.budgetMin;
        const budgetBucket = budgetRef != null && budgetRef > 0
          ? String(Math.round(Math.log(budgetRef) / Math.log(1.1)))
          : '';

        const localities = await this.locality.normalizeList(item.localities || []);
        const localityKey = [...new Set(localities.map((l) => toLocalityKey(l, idx)))].sort().join('+') || 'ANY';

        const fingerprint = [phone, item.transactionType.toLowerCase(), bhkBucket, localityKey, budgetBucket]
          .join('|')
          .replace(/\s+/g, '-');

        const dedupeKey = target.kind === 'PUBLIC'
          ? `pub:${fingerprint}`
          : `prv:${target.ownerWorkspaceId}:${fingerprint}`;

        const fields = {
          chainPolicy: chainPolicy as any,
          transactionType: item.transactionType as any,
          propertyType: item.propertyType as any,
          propertySubType: item.propertySubType || null,
          bhkMin: item.bhkMin ?? null,
          bhkMax: item.bhkMax ?? null,
          budgetMin: item.budgetMin != null ? BigInt(Math.round(item.budgetMin * 100)) : null,
          budgetMax: item.budgetMax != null ? BigInt(Math.round(item.budgetMax * 100)) : null,
          budgetConfidence: item.budgetConfidence as any,
          localities,
          city: this.locality.cityFor(localities, idx),
          carpetMin: item.carpetMin ?? null,
          carpetMax: item.carpetMax ?? null,
          furnishing: (item.furnishing as any) ?? null,
          possessionBy: parseLoosePossessionDate(item.possessionBy),
          urgency: item.urgency as any,
          constraints: item.constraints || [],
          clientProfile: item.clientProfile || null,
          phones: item.phones || [],
        };

        const ageMs = Date.now() - input.seenAt.getTime();
        const existing = await this.prisma.requirement.findUnique({
          where: { dedupeKey },
          select: { id: true, lastSeenAt: true },
        });

        let requirementId: string;
        let changed = false;
        if (!existing) {
          if (ageMs > ARCHIVE_AFTER_MS) continue;
          const created = await this.prisma.requirement
            .create({
              data: {
                ...fields,
                visibility: target.kind,
                ownerWorkspaceId: target.kind === 'PRIVATE' ? target.ownerWorkspaceId : null,
                dedupeKey,
                fingerprint,
                firstSeenAt: input.seenAt,
                lastSeenAt: input.seenAt,
                postCount: 1,
                status: ageMs > STALE_AFTER_MS ? 'STALE' : 'ACTIVE',
              } as any,
              select: { id: true },
            })
            .catch(async (e: any) => {
              // Same requirement arriving from two groups at once
              if (e?.code === 'P2002') return this.prisma.requirement.findUnique({ where: { dedupeKey }, select: { id: true } });
              throw e;
            });
          if (!created) continue;
          requirementId = created.id;
          changed = true;
        } else {
          requirementId = existing.id;
          if (input.seenAt.getTime() > existing.lastSeenAt.getTime()) {
            await this.prisma.requirement.update({
              where: { id: existing.id },
              data: { ...fields, lastSeenAt: input.seenAt, status: 'ACTIVE', postCount: { increment: 1 } } as any,
            });
            changed = true;
          }
        }

        await this.touchRequirementSources(requirementId, target.groupIds, input.messageId, input.seenAt);

        if (changed) {
          const recent = Date.now() - input.seenAt.getTime() < 2 * 60 * 60 * 1000;
          await this.matcher.scoreRequirement(requirementId, { notify: recent })
            .catch((err) => this.logger.error(`Catalog scoring failed for requirement ${requirementId}: ${err.message}`));
        }


      } catch (err: any) {
        this.logger.error(`Catalog requirement write failed (message ${input.messageId}): ${err?.message}`);
      }
    }
  }

  /* ── listings ────────────────────────────────────────────── */

  private hiddenCache: { names: string[]; at: number } | null = null;

  private async writeListings(input: CatalogInput, target: WriteTarget) {
    const props = input.aiResult?.properties;
    if (!Array.isArray(props) || props.length === 0) return;

    const items = await this.properties.resolveCatalogItems(input.aiResult, input.sender, input.seenAt);


    for (const { canonicalPropertyId, fields } of items) {
      try {
        const dedupeKey = target.kind === 'PUBLIC'
          ? `pub:${canonicalPropertyId}`
          : `prv:${target.ownerWorkspaceId}:${canonicalPropertyId}`;

        const existing = await this.prisma.listing.findUnique({
          where: { dedupeKey },
          select: { id: true, lastSeenAt: true },
        });

        let listingId: string;
        let changed = false;
        if (!existing) {
          const created = await this.prisma.listing
            .create({
              data: {
                ...fields,
                visibility: target.kind,
                ownerWorkspaceId: target.kind === 'PRIVATE' ? target.ownerWorkspaceId : null,
                dedupeKey,
                canonicalPropertyId,
                firstSeenAt: input.seenAt,
                lastSeenAt: input.seenAt,
              } as any,
              select: { id: true },
            })
            .catch(async (e: any) => {
              if (e?.code === 'P2002') return this.prisma.listing.findUnique({ where: { dedupeKey }, select: { id: true } });
              throw e;
            });
          if (!created) continue;
          listingId = created.id;
          changed = true;
        } else {
          listingId = existing.id;
          // A newer sighting refreshes the post's details (price, contacts, urgency…).
          if (input.seenAt.getTime() > existing.lastSeenAt.getTime()) {
            await this.prisma.listing.update({
              where: { id: existing.id },
              data: { ...fields, lastSeenAt: input.seenAt } as any,
            });
            changed = true;
          }
        }

        await this.touchListingSources(listingId, target.groupIds, input.messageId, input.seenAt);

        if (changed) {
          const recent = Date.now() - input.seenAt.getTime() < 2 * 60 * 60 * 1000;
          await this.matcher.scoreListing(listingId, { notify: recent })
            .catch((err) => this.logger.error(`Catalog scoring failed for listing ${listingId}: ${err.message}`));
        }


      } catch (err: any) {
        this.logger.error(`Catalog listing write failed (message ${input.messageId}): ${err?.message}`);
      }
    }
  }

  private async touchListingSources(listingId: string, groupIds: string[], messageId: string, seenAt: Date) {
    if (groupIds.length === 0) return;
    await this.prisma.listingSource.createMany({
      data: groupIds.map((groupId) => ({ listingId, groupId, messageId, firstSeenAt: seenAt, lastSeenAt: seenAt })),
      skipDuplicates: true,
    });
    await this.prisma.listingSource.updateMany({
      where: { listingId, groupId: { in: groupIds }, lastSeenAt: { lt: seenAt } },
      data: { lastSeenAt: seenAt, messageId },
    });
  }

  private async touchRequirementSources(requirementId: string, groupIds: string[], messageId: string, seenAt: Date) {
    if (groupIds.length === 0) return;
    await this.prisma.requirementSource.createMany({
      data: groupIds.map((groupId) => ({ requirementId, groupId, messageId, firstSeenAt: seenAt, lastSeenAt: seenAt })),
      skipDuplicates: true,
    });
    await this.prisma.requirementSource.updateMany({
      where: { requirementId, groupId: { in: groupIds }, lastSeenAt: { lt: seenAt } },
      data: { lastSeenAt: seenAt, messageId },
    });
  }
}