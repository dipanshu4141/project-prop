import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LocalityService, localityKey as toLocalityKey } from '../requirements/locality.service';
import { AiRequirement } from '../../ai/property-parser/ai-parser/ai-parser.service';
import { PropertiesService } from '../properties/properties.service';
import { CatalogMatchService } from './catalog-match.service';
import { ContactDirectoryService, MessageContacts, contactColumns } from '../contacts/contact-directory.service';
import { last10 } from '../contacts/contact-parser';

const DAY = 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 7 * DAY;
const ARCHIVE_AFTER_MS = 30 * DAY;
const RECENT_FOR_ALERTS_MS = 2 * 60 * 60 * 1000;
const RESCORE_REPOST_AFTER_MS = DAY; // a plain repost only rescores once a day (freshness bucket)
const GROUP_CACHE_MS = 60_000;
const EXCLUDED_CACHE_MS = 5 * 60_000;

type Target =
  | { kind: 'PUBLIC'; groupIds: string[] }
  | { kind: 'PRIVATE'; ownerWorkspaceId: string; groupIds: string[] }
  | { kind: 'SKIP'; reason: string };
type WriteTarget = Exclude<Target, { kind: 'SKIP' }>;

export type CatalogInput = {
  messageId: string;
  text: string;                    // raw message — contacts are parsed from this, not from the AI
  aiResult: any;
  seenAt: Date;
  senderPhone?: string | null;     // 10 digits when known (not for LID senders)
  senderName?: string | null;      // WhatsApp profile name
  groupJid?: string;               // group messages
  ownerWorkspaceId?: string;       // manual entries — always private to this workspace
};

function parseLoosePossessionDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

/** One row per real listing/requirement; workspaces only interact. Must never throw. */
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
    private readonly contacts: ContactDirectoryService,
  ) {}

  async ingestMessage(input: CatalogInput): Promise<void> {
    try {
      const target: Target = input.ownerWorkspaceId
        ? { kind: 'PRIVATE', ownerWorkspaceId: input.ownerWorkspaceId, groupIds: [] }
        : input.groupJid
          ? await this.resolveGroup(input.groupJid)
          : { kind: 'SKIP', reason: 'NO_SOURCE' };
      if (target.kind === 'SKIP') return;

      // Contacts parsed once per message and shared by every item in it.
      const parsed = this.contacts.parseMessage({
        text: input.text,
        senderPhone: input.senderPhone,
        senderName: input.senderName,
        firmHint: input.aiResult?.contactBlock?.firmName ?? null,
      });
      if (target.kind === 'PUBLIC') {
        if (await this.isExcluded(parsed, input)) return;
        // Every public message teaches the directory, even ones with no listing in them.
        await this.contacts.observeMessage(parsed, { messageId: input.messageId, seenAt: input.seenAt, senderName: input.senderName });
      }

      const hasItems =
        (Array.isArray(input.aiResult?.properties) && input.aiResult.properties.length > 0) ||
        (Array.isArray(input.aiResult?.requirements) && input.aiResult.requirements.length > 0);
      if (!hasItems) return;

      const mc = await this.contacts.withPeople(parsed);
      await this.writeListings(input, target, mc);
      await this.writeRequirements(input, target, mc);
    } catch (err: any) {
      this.logger.error(`Catalog write failed for message ${input.messageId}: ${err?.message}`);
    }
  }

  /** Call after a group's privacy/owner changes. */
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
          : { kind: 'SKIP', reason: 'UNLINKED_PRIVATE' };
      } else {
        target = { kind: 'PUBLIC', groupIds: groups.map((g) => g.id) };
      }
    }
    this.groupCache.set(groupJid, { target, at: Date.now() });
    return target;
  }

  private async isExcluded(mc: MessageContacts, input: CatalogInput): Promise<boolean> {
    if (!this.excludedCache || Date.now() - this.excludedCache.at > EXCLUDED_CACHE_MS) {
      const rows = await this.prisma.excludedPoster.findMany({ select: { phone: true } });
      this.excludedCache = { phones: new Set(rows.map((r) => r.phone)), at: Date.now() };
    }
    const excluded = this.excludedCache.phones;
    if (excluded.size === 0) return false;
    const reqPhones = ((input.aiResult?.requirements ?? []) as any[]).flatMap((q) => q?.phones ?? []);
    return [...mc.phones, mc.senderPhone, ...reqPhones].some((p) => {
      const d = last10(p);
      return d !== null && excluded.has(d);
    });
  }

  /* ── listings ────────────────────────────────────────────── */

  private async writeListings(input: CatalogInput, target: WriteTarget, mc: MessageContacts) {
    const items = await this.properties.resolveCatalogItems(input.aiResult, mc.phones, input.seenAt);
    const recent = Date.now() - input.seenAt.getTime() < RECENT_FOR_ALERTS_MS;

    for (const { canonicalPropertyId, fields } of items) {
      try {
        const dedupeKey = target.kind === 'PUBLIC'
          ? `pub:${canonicalPropertyId}`
          : `prv:${target.ownerWorkspaceId}:${canonicalPropertyId}`;
        const data = { ...fields, ...contactColumns(mc) };

        const existing = await this.prisma.listing.findUnique({
          where: { dedupeKey },
          select: {
            id: true, lastSeenAt: true, price: true, bhk: true, area: true, areaSqft: true,
            furnishing: true, transactionType: true, propertyCategory: true,
          },
        });

        let listingId: string;
        let rescore = false;

        if (!existing) {
          const created = await this.prisma.listing
            .create({
              data: {
                ...(data as any),
                visibility: target.kind,
                ownerWorkspaceId: target.kind === 'PRIVATE' ? target.ownerWorkspaceId : null,
                dedupeKey,
                canonicalPropertyId,
                firstSeenAt: input.seenAt,
                lastSeenAt: input.seenAt,
              },
              select: { id: true },
            })
            .catch(async (e: any) => {
              // Same listing arriving from two groups at once
              if (e?.code === 'P2002') return this.prisma.listing.findUnique({ where: { dedupeKey }, select: { id: true } });
              throw e;
            });
          if (!created) continue;
          listingId = created.id;
          rescore = true;
        } else {
          listingId = existing.id;
          if (input.seenAt.getTime() > existing.lastSeenAt.getTime()) {
            // Newest post wins: its fields AND its contact block replace the old ones.
            await this.prisma.listing.update({ where: { id: existing.id }, data: { ...(data as any), lastSeenAt: input.seenAt } });
            rescore =
              matchFieldsChanged(existing, fields) ||
              input.seenAt.getTime() - existing.lastSeenAt.getTime() > RESCORE_REPOST_AFTER_MS;
          }
        }

        await this.touchListingSources(listingId, target.groupIds, input.messageId, input.seenAt);

        if (rescore) {
          await this.matcher
            .scoreListing(listingId, { notify: recent })
            .catch((err) => this.logger.error(`Scoring failed for listing ${listingId}: ${err.message}`));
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

  /* ── requirements ────────────────────────────────────────── */

  private async writeRequirements(input: CatalogInput, target: WriteTarget, mc: MessageContacts) {
    const items = input.aiResult?.requirements;
    if (!Array.isArray(items) || items.length === 0) return;

    const chainPolicy = input.aiResult?.chainPolicy || 'UNKNOWN';
    const idx = await this.locality.index();
    const recent = Date.now() - input.seenAt.getTime() < RECENT_FOR_ALERTS_MS;

    for (const item of items as AiRequirement[]) {
      try {
        // Identity of the poster: first number in the text, then the AI's, then the sender.
        const aiPhones = (item.phones ?? []).map((p) => last10(p)).filter((p): p is string => !!p);
        const phones = mc.phones.length ? mc.phones : aiPhones;
        const phone = phones[0] ?? mc.senderPhone ?? input.messageId;

        const bhkRef = item.bhkMax ?? item.bhkMin;
        const bhkBucket = bhkRef != null ? String(Math.round(bhkRef * 2) / 2) : '';
        const budgetRef = item.budgetMax ?? item.budgetMin;
        const budgetBucket = budgetRef != null && budgetRef > 0 ? String(Math.round(Math.log(budgetRef) / Math.log(1.1))) : '';
        const localities = await this.locality.normalizeList(item.localities || []);
        const localityKey = [...new Set(localities.map((l) => toLocalityKey(l, idx)))].sort().join('+') || 'ANY';

        const fingerprint = [phone, item.transactionType.toLowerCase(), bhkBucket, localityKey, budgetBucket]
          .join('|')
          .replace(/\s+/g, '-');
        const dedupeKey = target.kind === 'PUBLIC' ? `pub:${fingerprint}` : `prv:${target.ownerWorkspaceId}:${fingerprint}`;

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
          phones,
          contactPost: mc.post as unknown as Prisma.InputJsonValue,
          contactPeople: mc.people as unknown as Prisma.InputJsonValue,
        };

        const ageMs = Date.now() - input.seenAt.getTime();
        const existing = await this.prisma.requirement.findUnique({ where: { dedupeKey }, select: { id: true, lastSeenAt: true } });

        let requirementId: string;
        let rescore = false;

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
              if (e?.code === 'P2002') return this.prisma.requirement.findUnique({ where: { dedupeKey }, select: { id: true } });
              throw e;
            });
          if (!created) continue;
          requirementId = created.id;
          rescore = true;
        } else {
          requirementId = existing.id;
          if (input.seenAt.getTime() > existing.lastSeenAt.getTime()) {
            await this.prisma.requirement.update({
              where: { id: existing.id },
              data: { ...fields, lastSeenAt: input.seenAt, status: 'ACTIVE', postCount: { increment: 1 } } as any,
            });
            rescore = input.seenAt.getTime() - existing.lastSeenAt.getTime() > RESCORE_REPOST_AFTER_MS;
          }
        }

        await this.touchRequirementSources(requirementId, target.groupIds, input.messageId, input.seenAt);

        if (rescore) {
          await this.matcher
            .scoreRequirement(requirementId, { notify: recent })
            .catch((err) => this.logger.error(`Scoring failed for requirement ${requirementId}: ${err.message}`));
        }
      } catch (err: any) {
        this.logger.error(`Catalog requirement write failed (message ${input.messageId}): ${err?.message}`);
      }
    }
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

/** Only these fields change who a listing matches. */
function matchFieldsChanged(old: Record<string, any>, next: Record<string, any>): boolean {
  const keys = ['price', 'bhk', 'area', 'areaSqft', 'furnishing', 'transactionType', 'propertyCategory'];
  return keys.some((k) => String(old[k] ?? '') !== String(next[k] ?? ''));
}
