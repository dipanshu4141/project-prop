import { TenantType, ListingType, PropertyCategory, PropertySubType, FurnishingType, UrgencyLevel } from '@prisma/client';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiParseResult, AiParserService } from '../../ai/property-parser/ai-parser/ai-parser.service';
import { ALLOWED_RESTRICTION_CODES } from './tenantRules';
import { ListingRefService } from '../catalog/listing-ref.service';
import { CatalogMatchService } from '../catalog/catalog-match.service';
import { ContactDirectoryService, contactColumns } from '../contacts/contact-directory.service';
import { last10 } from '../contacts/contact-parser';

@Injectable()
export class PropertiesService {
  private readonly logger = new Logger(PropertiesService.name);

  constructor(
    private prisma:          PrismaService,
    private aiParserService: AiParserService,
    private refs:            ListingRefService,
    private moduleRef:       ModuleRef,
    private contacts:        ContactDirectoryService,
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

  /**
   * Property fields + canonical id per item. Contacts are NOT set here — the caller adds
   * contactColumns() from the contact parser. `phones` = parsed numbers in post order.
   */
  async resolveCatalogItems(aiResult: AiParseResult, phones: string[], seenAt: Date) {
    if (!aiResult || !Array.isArray(aiResult.properties)) return [];
    const chainPolicy = mapChainPolicy((aiResult as any).chainPolicy);

    const out: { canonicalPropertyId: string; fields: Record<string, any> }[] = [];

    for (const item of aiResult.properties as any[]) {
      try {
        // Nothing to identify it by — would create a new canonical on every repost.
        if (isEmptyFingerprint(canonicalFingerprint(item, phones))) continue;

        const canonicalPropertyId = await this.resolveOrCreateCanonical(item, phones);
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

  private async resolveOrCreateCanonical(item: any, phones: string[]): Promise<string> {
    const fingerprint = canonicalFingerprint(item, phones);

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
   * FORM = structured fields, no AI.  TEXT = pasted message, parsed by Gemini.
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

    // Validate before writing anything.
    let parsed: AiParseResult;
    if (method === 'FORM') {
      parsed = formToAiResult(propertyData);   // structured fields: no AI
      const p: any = parsed.properties[0];
      if (!p.listingType) throw new BadRequestException('Select a listing type');
      if (!p.area && !p.city) throw new BadRequestException('Enter an area or city');
    } else {
      const outcome = await this.aiParserService.parseMessage([sourceBlock, detailsText].join('\n\n'));
      if (!outcome.success) throw new BadRequestException(`Couldn't read the property details [${outcome.reason}]`);
      parsed = outcome.data;
    }

    // Private entry: parse + label with the directory, but never feed names back into it.
    const mc = await this.contacts.forMessage({
      text:        `${source.name ?? ''} - ${source.contactNumber}`,   // just the contact, not the whole form
      senderPhone: last10(source.contactNumber),
      senderName:  source.name ?? null,
      firmHint:    source.firmName ?? (parsed as any)?.contactBlock?.firmName ?? null,
    });
    if (mc.phones.length === 0) throw new BadRequestException('Enter a valid 10-digit contact number');

    const combinedRawText = [sourceBlock, detailsText].join('\n\n');
    const messageKey      = `manual-${Date.now()}`;
    await this.prisma.message.create({
      data: { workspaceId, id: messageKey, groupName: 'MANUAL', messageKey, rawText: combinedRawText },
    });

    const items = await this.resolveCatalogItems(parsed, mc.phones, new Date());
    if (items.length === 0) throw new BadRequestException('Add at least an area, BHK or building so the property can be identified');
    const listingIds: string[] = [];
    for (const { canonicalPropertyId, fields } of items) {
      const dedupeKey = `prv:${workspaceId}:${canonicalPropertyId}`;
      // A firm typed in the form is trusted as-is (it may not contain words like "Realty").
      const data = { ...(fields as any), ...contactColumns(mc), firmName: source.firmName?.trim() || mc.firmName };
      const listing = await this.prisma.listing.upsert({
        where:  { dedupeKey },
        update: { ...data, lastSeenAt: new Date() },
        create: { ...data, visibility: 'PRIVATE', ownerWorkspaceId: workspaceId, dedupeKey, canonicalPropertyId },
      });
      listingIds.push(listing.id);
      this.scoreCatalogListing(listing.id);
    }

    return { success: true, listingIds };
  }
}

/* ==================================================================
 * PURE HELPERS
 * ================================================================== */

/** FORM mode: build the parser's result shape straight from the form fields (no AI). */
function formToAiResult(d: any): AiParseResult {
  const num = (v: any) => {
    const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')));
    return n > 0 ? n : null;
  };
  const s = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    properties: [{
      listingType:      s(d?.listingType),
      transactionType:  s(d?.listingType),
      propertyCategory: s(d?.category),
      city:             s(d?.city),
      area:             s(d?.area),
      building:         s(d?.building),
      location:         s(d?.location),
      bhk:              s(d?.bhk),
      furnishing:       s(d?.furnishing),
      price:            num(d?.price),
      deposit:          num(d?.deposit),
      confidence:       1,
    }],
  } as any;
}

/**
 * Physical fingerprint — same flat from the same realtor. Uses the FIRST number in the post:
 * realtors keep their lead number but add/drop/reorder the others between reposts
 * (export check: 2.0 distinct first numbers vs 4.5 distinct number sets per active realtor).
 */
function canonicalFingerprint(item: any, phones: string[]): string {
  const firstPhone = phones[0] ?? '';
  return [
    (item.city            || '').toLowerCase().trim(),
    (item.area            || '').toLowerCase().trim(),
    (item.building        || '').toLowerCase().trim(),
    (item.bhk             || '').toLowerCase().trim(),
    (item.propertySubType || '').toLowerCase().trim(),
    String(item.areaSqft  || ''),
    (item.listingType     || '').toLowerCase(),
    firstPhone,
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

function normalizeBhk(input: any): string | null {
  if (!input) return null;
  const text = String(input).toLowerCase();
  if (text.includes('studio')) return 'Studio';
  if (text.includes('rk'))     return '1RK';
  const n = parseFloat((text.match(/\d+(?:\.5)?/) || [])[0] || '');
  if (isNaN(n) || n <= 0 || n > 20) return null;
  return `${n}BHK`;
}