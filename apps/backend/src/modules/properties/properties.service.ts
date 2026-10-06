import { TenantType, ListingType, PropertyCategory, PropertySubType, FurnishingType, UrgencyLevel } from '@prisma/client';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiParseResult, AiParserService } from '../../ai/property-parser/ai-parser/ai-parser.service';
import { looksLikeGarbageName } from '../../common/utils/nameSanitizer';
import { ALLOWED_RESTRICTION_CODES } from './tenantRules';
import { ListingRefService } from '../catalog/listing-ref.service';
import { CatalogMatchService } from '../catalog/catalog-match.service';

@Injectable()
export class PropertiesService {
  private readonly logger = new Logger(PropertiesService.name);

  constructor(
    private prisma:          PrismaService,
    private aiParserService: AiParserService,
    private refs:            ListingRefService,
    private moduleRef:       ModuleRef,
  ) {}

  /** Resolved lazily — CatalogModule imports this module, so it can't be injected directly. */
  private scoreCatalogListing(listingId: string) {
    try {
      this.moduleRef.get(CatalogMatchService, { strict: false })
        .scoreListing(listingId)
        .catch((err) => this.logger.error(`Catalog scoring failed for ${listingId}: ${err.message}`));
    } catch {}
  }

  /* ================================================================
   * CATALOG — canonical property + parsed fields per property in a message
   * ================================================================ */

  async resolveCatalogItems(aiResult: AiParseResult, senderNumber: string | null, seenAt: Date) {
    if (!aiResult || !Array.isArray(aiResult.properties)) return [];

    const cleanSender  = extractIndianPhone(senderNumber || null);
    const contactBlock = (aiResult as any).contactBlock || {};
    const aiContacts   = normalizeContacts(contactBlock.contacts || []);
    const chainPolicy  = mapChainPolicy((aiResult as any).chainPolicy);

    const rawAgent  = contactBlock.agentName ? sanitizeHumanName(contactBlock.agentName) : null;
    const agentName = rawAgent && isValidHumanName(rawAgent) && !looksLikeGarbageName(rawAgent) && !looksLikeFirm(rawAgent)
      ? rawAgent
      : null;
    const firmName  = contactBlock.firmName && looksLikeFirm(contactBlock.firmName) ? contactBlock.firmName : null;

    const out: { canonicalPropertyId: string; fields: Record<string, any> }[] = [];

    for (const item of aiResult.properties as any[]) {
      try {
        // Nothing to identify it by — would create a new canonical on every repost.
        if (isEmptyFingerprint(canonicalFingerprint(item, aiContacts))) continue;

        const canonicalPropertyId = await this.resolveOrCreateCanonical(item, aiContacts);
        await this.clearStaleUnavailability(canonicalPropertyId, seenAt);

        out.push({
          canonicalPropertyId,
          fields: {
            listingType:        mapListingType(item.listingType),
            transactionType:    mapTransactionType(item.transactionType, item.listingType),
            propertyCategory:   mapPropertyCategory(item.propertyCategory),
            propertySubType:    mapPropertySubType(item.propertySubType),
            city:               item.city     || null,
            area:               item.area     || null,
            location:           item.location || null,
            building:           item.building || null,
            price:              item.price   ? BigInt(item.price)   : null,
            deposit:            item.deposit ? BigInt(item.deposit) : null,
            bhk:                normalizeBhk(item.bhk),
            areaSqft:           item.areaSqft || null,
            furnishing:         mapFurnishing(item.furnishing),
            urgencyLevel:       mapUrgency(item.urgencyLevel),
            tenantTypes:        sanitizeTenantTypes(item.tenantTypes),
            tenantRestrictions: sanitizeTenantRestrictions(item.tenantRestrictions),
            agentName,
            firmName,
            contacts:           aiContacts,
            senderContact:      cleanSender,
            rawContactBlock:    JSON.stringify(contactBlock),
            confidence:         item.confidence || 0,
            chainPolicy,
          },
        });
      } catch (err: any) {
        this.logger.error(`resolveCatalogItems: skipped an item — ${err?.message}`);
      }
    }
    return out;
  }

  private async resolveOrCreateCanonical(item: any, contacts: string[]): Promise<string> {
    const fingerprint = canonicalFingerprint(item, contacts);

    if (isEmptyFingerprint(fingerprint)) {
      const cp = await this.prisma.canonicalProperty.create({ data: { globalRefCode: await this.nextGlobalRefCode() } });
      return cp.id;
    }

    const existing = await this.prisma.canonicalProperty.findUnique({ where: { fingerprint } });
    if (existing) return existing.id;

    const created = await this.prisma.canonicalProperty.upsert({
      where:  { fingerprint },
      update: {},
      create: { fingerprint, globalRefCode: await this.nextGlobalRefCode() },
    });
    return created.id;
  }

  /** A repost after a NOT_AVAILABLE report clears the network-wide suppression counters. */
  private async clearStaleUnavailability(canonicalPropertyId: string, seenAt: Date) {
    const cp = await this.prisma.canonicalProperty.findUnique({
      where: { id: canonicalPropertyId },
      select: { unavailableReportedAt: true },
    });
    if (cp?.unavailableReportedAt && seenAt > cp.unavailableReportedAt) {
      await this.prisma.canonicalProperty.update({
        where: { id: canonicalPropertyId },
        data: { unavailableReportedAt: null, unavailableReportCount: 0 },
      });
    }
  }

  private async nextGlobalRefCode(): Promise<string> {
    const suffix = Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    return `PROP-${new Date().getFullYear()}-${suffix}`;
  }

  /* ================================================================
   * SHARE PROPERTY (create client + link listing)
   * ================================================================ */

  async shareProperty(
    workspaceId: string,
    listingId:   string,
    body: { platform: 'WHATSAPP'; clientName?: string; clientPhone: string; teamMemberIds: string[] },
  ) {
    const ref = await this.refs.resolveOrThrow(workspaceId, listingId);
    const phone = body.clientPhone.replace(/\D/g, '');

    let client = await this.prisma.client.findFirst({ where: { workspaceId, phones: { some: { phone } } } });
    if (!client) {
      client = await this.prisma.client.create({
        data: { workspaceId, name: body.clientName || null, phones: { create: { phone, primary: true } } },
      });
    }

    const clientProperty = await this.prisma.clientProperty.upsert({
      where:  { clientId_catalogListingId: { clientId: client.id, catalogListingId: ref.id } },
      update: { lastContactedAt: new Date() },
      create: { clientId: client.id, catalogListingId: ref.id, lastContactedAt: new Date() },
    });

    const share = await this.prisma.propertyShare.create({
      data: {
        catalogListingId: ref.id,
        workspaceId,
        platform:      body.platform,
        targetType:    'PERSON',
        targetName:    body.clientName,
        targetContact: phone,
        clientId:      client.id,
      },
    });

    return { success: true, clientId: client.id, shareId: share.id, clientPropertyId: clientProperty.id };
  }

  /* ================================================================
   * MANUAL PROPERTY CREATION — always PRIVATE to the workspace
   * ================================================================ */

  async createManualProperty(
    workspaceId: string,
    payload: {
      method:        'FORM' | 'TEXT';
      propertyData?: any;
      rawText?:      string;
      source: { type: string; contactNumber: string; name?: string; firmName?: string };
    },
  ) {
    const { method, propertyData, rawText, source } = payload;
    if (!source?.contactNumber) throw new BadRequestException('Contact number is mandatory');

    const sourceBlock = [
      'SOURCE:',
      `Source Type: ${source.type}`,
      source.name     ? `Broker Name: ${source.name}`   : null,
      source.firmName ? `Firm Name: ${source.firmName}` : null,
      `Mobile: ${source.contactNumber}`,
      '',
      'PROPERTY DETAILS:',
    ].filter(Boolean).join('\n');

    let detailsText = '';
    if (method === 'TEXT') {
      if (!rawText?.trim()) throw new BadRequestException('Raw text required for TEXT mode');
      detailsText = rawText.trim();
    }
    if (method === 'FORM') {
      if (!propertyData) throw new BadRequestException('propertyData required for FORM mode');
      detailsText = Object.entries(propertyData)
        .map(([k, v]) => (v !== null && v !== undefined && v !== '' ? `${k}: ${v}` : null))
        .filter(Boolean)
        .join('\n');
    }

    const combinedRawText = [sourceBlock, detailsText].join('\n\n');
    const messageKey      = `manual-${Date.now()}`;

    await this.prisma.message.create({
      data: { workspaceId, id: messageKey, groupName: 'MANUAL', messageKey, rawText: combinedRawText },
    });

    const outcome = await this.aiParserService.parseMessage(combinedRawText);
    if (!outcome.success) throw new BadRequestException(`Couldn't read the property details [${outcome.reason}]`);

    const items = await this.resolveCatalogItems(outcome.data, normalizePhone(source.contactNumber), new Date());
    for (const { canonicalPropertyId, fields } of items) {
      const dedupeKey = `prv:${workspaceId}:${canonicalPropertyId}`;
      const listing = await this.prisma.listing.upsert({
        where:  { dedupeKey },
        update: { ...(fields as any), lastSeenAt: new Date() },
        create: { ...(fields as any), visibility: 'PRIVATE', ownerWorkspaceId: workspaceId, dedupeKey, canonicalPropertyId },
      });
      this.scoreCatalogListing(listing.id);
    }

    return { success: true };
  }
}

/* ==================================================================
 * PURE HELPERS
 * ================================================================== */

/** Physical fingerprint — same flat from the same realtor(s); phone order doesn't matter. */
function canonicalFingerprint(item: any, contacts: string[]): string {
  const sortedPhones = [...contacts].sort().join('+');
  return [
    (item.city            || '').toLowerCase().trim(),
    (item.area            || '').toLowerCase().trim(),
    (item.building        || '').toLowerCase().trim(),
    (item.bhk             || '').toLowerCase().trim(),
    (item.propertySubType || '').toLowerCase().trim(),
    String(item.areaSqft  || ''),
    (item.listingType     || '').toLowerCase(),
    sortedPhones,
  ]
    .join('|')
    .replace(/\s+/g, '-');
}

function isEmptyFingerprint(fp: string): boolean {
  return !fp.replace(/[\|\-\+]/g, '').trim();
}

function mapChainPolicy(v: any): import('@prisma/client').ChainPolicy {
  return v === 'DIRECT' || v === 'PLUS_ONE' || v === 'NO_PLUS_ONE' ? v : 'UNKNOWN';
}

function sanitizeTenantTypes(v: any): TenantType[] {
  if (!Array.isArray(v)) return [TenantType.ANY];
  const allowed = Object.values(TenantType);
  const out     = v.filter((x) => allowed.includes(x));
  return out.length === 0 ? [TenantType.ANY] : (out as TenantType[]);
}

function sanitizeTenantRestrictions(v: any): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => ALLOWED_RESTRICTION_CODES.has(x));
}

function mapListingType(v: any): ListingType | null {
  if (v === 'RENT') return ListingType.RENT;
  if (v === 'SALE') return ListingType.SALE;
  return null;
}

function mapTransactionType(v: any, fallbackListingType: any): import('@prisma/client').TransactionType | null {
  const valid = ['RENT', 'SALE', 'HEAVY_DEPOSIT', 'PG', 'LEASE'];
  if (valid.includes(v)) return v;
  if (fallbackListingType === 'SALE') return 'SALE' as any;
  if (fallbackListingType === 'RENT') return 'RENT' as any;
  return null;
}

function mapPropertyCategory(v: any): PropertyCategory | null {
  if (v === 'RESIDENTIAL') return PropertyCategory.RESIDENTIAL;
  if (v === 'COMMERCIAL')  return PropertyCategory.COMMERCIAL;
  return null;
}

function mapPropertySubType(v: any): PropertySubType {
  if (Object.values(PropertySubType).includes(v)) return v;
  return PropertySubType.OTHER;
}

function mapFurnishing(v: any): FurnishingType | null {
  if (v === 'UNFURNISHED')     return FurnishingType.UNFURNISHED;
  if (v === 'SEMI_FURNISHED')  return FurnishingType.SEMI_FURNISHED;
  if (v === 'FULLY_FURNISHED') return FurnishingType.FULLY_FURNISHED;
  return null;
}

function mapUrgency(v: any): UrgencyLevel {
  if (v === 'VERY_URGENT') return UrgencyLevel.VERY_URGENT;
  if (v === 'URGENT')      return UrgencyLevel.URGENT;
  return UrgencyLevel.NORMAL;
}

function normalizeContacts(input: string[]): string[] {
  const all: string[] = [];
  for (const raw of input || []) {
    for (const m of raw.match(/\+?\d[\d\s\-]{8,}/g) || []) {
      const clean = m.replace(/\D/g, '');
      if (clean.length >= 10) all.push(clean);
    }
  }
  return [...new Set(all)];
}

function extractIndianPhone(jid: string | null): string | null {
  if (!jid) return null;
  const n = jid.split('@')[0].split(':')[0];
  if (!/^\d+$/.test(n)) return null;
  if (n.length === 10) return n;
  if (n.length === 12 && n.startsWith('91')) return n.slice(2);
  return null;
}

function normalizeBhk(input: any): string | null {
  if (!input) return null;
  const text = String(input).toLowerCase();
  if (text.includes('studio')) return 'Studio';
  if (text.includes('rk'))     return '1RK';
  const n = parseFloat((text.match(/\d+(?:\.5)?/) || [])[0] || '');
  if (isNaN(n) || n <= 0 || n > 20) return null;
  return `${n}BHK`;
}

function normalizePhone(input: string): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.length > 10) digits = digits.slice(-10);
  return digits.length === 10 ? digits : null;
}

function looksLikeFirm(line: string): boolean {
  const l = line.toLowerCase();
  return ['realty','real estate','estate','properties','property','broker','consultant','associates','group','infratech','developers'].some((k) => l.includes(k));
}

function sanitizeHumanName(input: string): string | null {
  if (!input) return null;
  let s = input.trim()
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, ' ')
    .replace(/[*_~•]+/g, ' ')
    .replace(/\+?\d[\d\s\-]{8,}/g, ' ');
  const honorifics = ['mr','mr.','mrs','mrs.','ms','ms.','shri','shree','smt','sir','madam'];
  s = s.split(/\s+/).filter((w) => !honorifics.includes(w.toLowerCase())).join(' ');
  s = s.replace(/\./g, ' ').replace(/[-,–—:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.toLowerCase().split(' ').map((w) => w.length === 1 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ');
}

function isValidHumanName(name: string): boolean {
  if (!name) return false;
  const raw   = name.trim();
  const lower = raw.toLowerCase();
  const blocked = new Set(['-','name','agent','broker','mobile','phone','contact','call','number','whatsapp']);
  if (blocked.has(lower.replace(':', ''))) return false;
  if (raw.length < 3 || raw.length > 50)   return false;
  if (/\d/.test(raw))                       return false;
  const nonHuman = ['building','tower','block','society','residency','apartment','apartments','complex','heights','plaza','road','street','lane','nagar','sector','phase','near','opp','opposite','behind','metro','property','properties','realty','estate','brokerage'];
  if (nonHuman.some((w) => lower.includes(w))) return false;
  const parts = raw.split(/\s+/);
  if (parts.length < 1 || parts.length > 4) return false;
  for (const p of parts) { if (!/^[A-Z][a-z]*$/.test(p)) return false; }
  return true;
}