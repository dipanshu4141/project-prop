// apps/backend/src/modules/clients/clients.service.ts

import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ClientPropertyStatus, LeadStage, MemberRole } from '@prisma/client';
import { ListingRefService, catalogListingSelect, listingView } from '../catalog/listing-ref.service';

export interface CallerContext {
  workspaceId: string;
  userId:      string;
  role:        MemberRole;
}

@Injectable()
export class ClientsService {
  constructor(
    private prisma:  PrismaService,
    private config:  ConfigService,
    private refs:    ListingRefService,
  ) {}

    async listClients(workspaceId: string, search: string, limit: number) {
    if (!search) return [];
    const digits = search.replace(/\D/g, '').slice(-10);
    const rows = await this.prisma.client.findMany({
      where: {
        workspaceId,
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          ...(digits.length >= 3 ? [{ phones: { some: { phone: { contains: digits } } } }] : []),
        ],
      },
      select: {
        id: true,
        name: true,
        phones: { select: { phone: true }, orderBy: { primary: 'desc' }, take: 1 },
      },
      take: limit,
    });
    return rows.map((c) => ({ id: c.id, name: c.name, phone: c.phones[0]?.phone ?? '' }));
  }

  // ── Role helpers ────────────────────────────────────────────────────────────

  private clientScopeWhere(ctx: CallerContext) {
    // V1: Pool hidden — brokers see all clients in workspace.
    return { workspaceId: ctx.workspaceId };
  }

  private async assertClientAccess(ctx: CallerContext, clientId: string) {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, workspaceId: ctx.workspaceId },
      select: { id: true, ownerId: true },
    });
    if (!client) throw new NotFoundException('Client not found');
    if (ctx.role !== MemberRole.OWNER && client.ownerId !== null && client.ownerId !== ctx.userId) {
      throw new ForbiddenException('This client belongs to another broker');
    }
    return client;
  }

  // ── HELPERS ─────────────────────────────────────────────────────────────────

  private followUpRank(date: Date | null): number {
    if (!date) return 4;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d     = new Date(date); d.setHours(0, 0, 0, 0);
    if (d < today)                       return 1;
    if (d.getTime() === today.getTime()) return 2;
    return 3;
  }

  private buildRequirementLabel(listings: any[]): string {
    if (listings.length === 0) return '—';
    const latest = listings[0];
    if (!latest) return '—';
    const base = [latest.bhk, latest.propertySubType, latest.city].filter(Boolean).join(' ');
    return listings.length === 1 ? base : `${base} +${listings.length - 1} more`;
  }

  private listingInclude(workspaceId: string) {
    return { catalogListing: { select: catalogListingSelect(workspaceId) } };
  }

  // ── CLIENT CORE ─────────────────────────────────────────────────────────────

  async getOrCreateClient(ctx: CallerContext, phone: string, name?: string) {
    const existing = await this.prisma.client.findFirst({
      where: { workspaceId: ctx.workspaceId, phones: { some: { phone } } },
    });
    if (existing) return existing;

    return this.prisma.client.create({
      data: {
        workspaceId: ctx.workspaceId,
        name,
        ownerId: ctx.userId,
        phones:  { create: { phone, primary: true } },
      },
    });
  }

  async getClient(ctx: CallerContext, clientId: string) {
    await this.assertClientAccess(ctx, clientId);

    const client = await this.prisma.client.findFirst({
      where: { id: clientId, workspaceId: ctx.workspaceId },
      include: {
        phones: true,
        owner:  { select: { id: true, name: true, email: true } },
        properties: {
          where: { catalogListingId: { not: null } },
          include: this.listingInclude(ctx.workspaceId),
          orderBy: { sharedAt: 'desc' },
        },
        events: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!client) return null;

    return {
      ...client,
      properties: client.properties
        .filter((cp) => cp.catalogListing)
        .map(({ catalogListing, ...cp }) => ({ ...cp, listingId: cp.catalogListingId, listing: listingView(catalogListing) })),
    };
  }

  // ── LEADS INBOX ─────────────────────────────────────────────────────────────

  async getLeadsInbox(ctx: CallerContext) {
    const clients = await this.prisma.client.findMany({
      where: this.clientScopeWhere(ctx),
      include: {
        phones: true,
        owner:  { select: { id: true, name: true } },
        properties: {
          orderBy: { sharedAt: 'desc' },
          include: this.listingInclude(ctx.workspaceId),
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows = clients.map((client) => {
      const followUps = client.properties.map((cp) => cp.followUpAt).filter(Boolean) as Date[];
      const nearestFollowUpAt = followUps.length > 0 ? new Date(Math.min(...followUps.map((d) => d.getTime()))) : null;
      const primaryPhone = client.phones.find((p) => p.primary)?.phone ?? client.phones[0]?.phone ?? '';
      const listings = client.properties.filter((cp) => cp.catalogListing).map((cp) => listingView(cp.catalogListing));

      return {
        clientId:         client.id,
        name:             client.name,
        phone:            primaryPhone,
        propertiesCount:  client.properties.length,
        requirementLabel: this.buildRequirementLabel(listings),
        nearestFollowUpAt,
        owner:            client.owner,
      };
    });

    rows.sort((a, b) => this.followUpRank(a.nearestFollowUpAt) - this.followUpRank(b.nearestFollowUpAt));
    return rows;
  }

  async setClientFollowUp(ctx: CallerContext, clientId: string, followUpAt: string | null) {
    await this.assertClientAccess(ctx, clientId);
    const cp = await this.prisma.clientProperty.findFirst({
      where: { client: { id: clientId, workspaceId: ctx.workspaceId } },
      orderBy: { lastActionAt: 'desc' },
      select: { id: true },
    });
    if (!cp) throw new NotFoundException('No properties linked to this client');

    const updated = await this.prisma.clientProperty.update({
      where: { id: cp.id },
      data:  { followUpAt: followUpAt ? new Date(followUpAt) : null },
      select: { id: true, followUpAt: true, clientId: true },
    });

    await this.createEvent(updated.clientId, 'FOLLOW_UP_SET', {
      followUpAt,
      clearedAt: followUpAt ? null : new Date().toISOString(),
    });
    return updated;
  }

  // ── LEAD POOL ───────────────────────────────────────────────────────────────

  async getLeadPool(ctx: CallerContext) {
    const clients = await this.prisma.client.findMany({
      where: { workspaceId: ctx.workspaceId, ownerId: null },
      include: {
        phones: true,
        properties: {
          include: this.listingInclude(ctx.workspaceId),
          orderBy: { sharedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return clients.map((c) => ({
      ...c,
      properties: c.properties.map(({ catalogListing, ...cp }) => ({
        ...cp,
        listing: catalogListing ? listingView(catalogListing) : null,
      })),
    }));
  }

  // ── CLAIM / REASSIGN ────────────────────────────────────────────────────────

  async claimLead(ctx: CallerContext, clientId: string) {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, workspaceId: ctx.workspaceId },
      select: { id: true, ownerId: true },
    });
    if (!client) throw new NotFoundException('Client not found');
    if (client.ownerId !== null && client.ownerId !== ctx.userId) {
      throw new ForbiddenException('This lead is already claimed by another broker');
    }
    return this.prisma.client.update({
      where: { id: clientId },
      data:  { ownerId: ctx.userId },
      select: { id: true, ownerId: true },
    });
  }

  async reassignClient(ctx: CallerContext, clientId: string, toUserId: string | null) {
    if (ctx.role !== MemberRole.OWNER) throw new ForbiddenException('Only workspace owners can reassign clients');

    const client = await this.prisma.client.findFirst({
      where: { id: clientId, workspaceId: ctx.workspaceId },
      select: { id: true },
    });
    if (!client) throw new NotFoundException('Client not found');

    if (toUserId !== null) {
      const member = await this.prisma.workspaceMember.findFirst({ where: { workspaceId: ctx.workspaceId, userId: toUserId } });
      if (!member) throw new NotFoundException('Broker not found in workspace');
    }

    const updated = await this.prisma.client.update({
      where: { id: clientId },
      data:  { ownerId: toUserId },
      select: { id: true, ownerId: true, name: true },
    });

    await this.createEvent(clientId, 'CLIENT_REASSIGNED', { fromUserId: null, toUserId, byUserId: ctx.userId });
    return updated;
  }

  // ── CLIENT ↔ LISTING ────────────────────────────────────────────────────────

  async shareProperty(ctx: CallerContext, clientId: string, listingId: string) {
    await this.assertClientAccess(ctx, clientId);
    const ref = await this.refs.resolveOrThrow(ctx.workspaceId, listingId);

    const cp = await this.prisma.clientProperty.upsert({
      where:  { clientId_catalogListingId: { clientId, catalogListingId: ref.id } },
      update: { lastActionAt: new Date() },
      create: { clientId, catalogListingId: ref.id, assignedTo: ctx.userId },
    });

    await this.createEvent(clientId, 'PROPERTY_SHARED', { listingId: ref.id });
    return cp;
  }

  async updateClientPropertyStatus(ctx: CallerContext, clientPropertyId: string, status: LeadStage) {
    const cp = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, client: { workspaceId: ctx.workspaceId } },
      select: { id: true, clientId: true, assignedTo: true },
    });
    if (!cp) throw new NotFoundException('ClientProperty not found');
    if (ctx.role !== MemberRole.OWNER && cp.assignedTo !== ctx.userId) {
      throw new ForbiddenException('This lead is assigned to another broker');
    }

    const updated = await this.prisma.clientProperty.update({
      where: { id: clientPropertyId },
      data:  { status, lastActionAt: new Date() },
    });

    await this.createEvent(updated.clientId, 'STATUS_CHANGED', {
      listingId: updated.catalogListingId,
      status,
    });
    return updated;
  }

  async updateClientPropertyClientStatus(ctx: CallerContext, clientPropertyId: string, clientStatus: ClientPropertyStatus) {
    const cp = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, client: { workspaceId: ctx.workspaceId } },
    });
    if (!cp) throw new NotFoundException('ClientProperty not found');

    return this.prisma.clientProperty.update({
      where: { id: clientPropertyId },
      data:  { clientStatus },
    });
  }

  async updateClientPropertyFollowUp(ctx: CallerContext, clientPropertyId: string, followUpAt: string) {
    const cp = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, client: { workspaceId: ctx.workspaceId } },
    });
    if (!cp) throw new NotFoundException('ClientProperty not found');

    const date = followUpAt ? new Date(followUpAt) : null;
    const updated = await this.prisma.clientProperty.update({
      where: { id: clientPropertyId },
      data:  { followUpAt: date, lastActionAt: new Date() },
    });

    await this.createEvent(updated.clientId, 'FOLLOW_UP_SET', {
      listingId: updated.catalogListingId,
      followUpAt: date,
    });
    return updated;
  }

  // ── FOLLOW-UPS ──────────────────────────────────────────────────────────────

  async getFollowUpsToday(ctx: CallerContext) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const rows = await this.prisma.clientProperty.findMany({
      where: { followUpAt: { lte: today }, client: this.clientScopeWhere(ctx) },
      include: { client: true, ...this.listingInclude(ctx.workspaceId) },
      orderBy: { followUpAt: 'asc' },
    });
    return this.mapFollowUps(rows);
  }

  async getUpcomingFollowUps(ctx: CallerContext) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const end   = new Date(today); end.setDate(end.getDate() + 7);
    const rows = await this.prisma.clientProperty.findMany({
      where: { followUpAt: { gt: today, lte: end }, client: this.clientScopeWhere(ctx) },
      include: { client: true, ...this.listingInclude(ctx.workspaceId) },
      orderBy: { followUpAt: 'asc' },
    });
    return this.mapFollowUps(rows);
  }

  private mapFollowUps(rows: any[]) {
    return rows.map((r) => ({
      clientId:   r.clientId,
      clientName: r.client.name,
      followUpAt: r.followUpAt,
      property:   r.catalogListing ? listingView(r.catalogListing) : {},
    }));
  }

  // ── NOTES ───────────────────────────────────────────────────────────────────

  async addNote(ctx: CallerContext, clientId: string, note: string) {
    await this.assertClientAccess(ctx, clientId);
    return this.createEvent(clientId, 'NOTE_ADDED', { note });
  }

  // ── WHATSAPP ────────────────────────────────────────────────────────────────

  async getWhatsappOptions(ctx: CallerContext, clientId: string) {
    await this.assertClientAccess(ctx, clientId);

    const cps = await this.prisma.clientProperty.findMany({
      where: { clientId, status: { notIn: [LeadStage.CLOSED, LeadStage.LOST] } },
      include: this.listingInclude(ctx.workspaceId),
      orderBy: { sharedAt: 'desc' },
    });

    return cps.map((cp) => {
      const l = cp.catalogListing ? listingView(cp.catalogListing) : null;
      return {
        clientPropertyId: cp.id,
        label: [l?.bhk, l?.propertySubType, l?.area, l?.city].filter(Boolean).join(' '),
        price:      l?.price ?? null,
        followUpAt: cp.followUpAt,
        status:     cp.status,
      };
    });
  }

  async getWhatsappDraft(ctx: CallerContext, clientPropertyId: string) {
    const cp = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, client: { workspaceId: ctx.workspaceId } },
      include: { client: true, ...this.listingInclude(ctx.workspaceId) },
    });
    if (!cp) throw new NotFoundException('ClientProperty not found');

    const listing = cp.catalogListing ? listingView(cp.catalogListing) : {};
    return { message: this.generateWhatsappDraft(cp.client, { ...cp, listing }) };
  }

  async markWhatsappSent(ctx: CallerContext, clientPropertyId: string) {
    const now = new Date();
    const cp  = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, client: { workspaceId: ctx.workspaceId } },
    });
    if (!cp) throw new NotFoundException('ClientProperty not found');

    let followUpAt = cp.followUpAt;
    if (!followUpAt || followUpAt <= now) {
      followUpAt = new Date(now);
      followUpAt.setDate(followUpAt.getDate() + 2);
    }

    const updated = await this.prisma.clientProperty.update({
      where: { id: clientPropertyId },
      data: { status: LeadStage.CONTACTED, lastContactedAt: now, followUpAt, lastActionAt: now },
    });

    await this.createEvent(updated.clientId, 'WHATSAPP_SENT', { listingId: updated.catalogListingId });
    return updated;
  }

  generateWhatsappDraft(client: any, cp: any) {
    const name    = client.name || 'there';
    const listing = cp.listing ?? {};
    const label   = `${listing.bhk ?? ''} ${listing.propertySubType ?? 'property'} in ${listing.area ?? listing.city ?? 'your area'}`;
    return `Hi ${name}, following up regarding the ${label}. Let me know how you'd like to proceed.`;
  }

  // ── SHARE TOKEN ─────────────────────────────────────────────────────────────

  async createShareToken(clientId: string, workspaceId: string) {
    const client = await this.prisma.client.findFirst({ where: { id: clientId, workspaceId }, select: { id: true } });
    if (!client) throw new NotFoundException('Client not found');

    await this.prisma.clientShareToken.deleteMany({ where: { clientId, workspaceId } });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    const shareToken = await this.prisma.clientShareToken.create({ data: { clientId, workspaceId, expiresAt } });

    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3001';
    return { url: `${frontendUrl}/share/${shareToken.token}`, expiresAt };
  }

  async createShareTokenByPhone(phone: string, workspaceId: string, userId: string, name?: string) {
    const normalised = phone.replace(/\D/g, '');

    let client = await this.prisma.client.findFirst({
      where: { workspaceId, phones: { some: { phone: { in: [normalised, phone] } } } },
      select: { id: true, name: true },
    });

    let isNew = false;
    if (!client) {
      client = await this.prisma.client.create({
        data: {
          workspaceId,
          name:    name?.trim() || null,
          ownerId: userId,
          phones:  { create: { phone: normalised, primary: true } },
        },
        select: { id: true, name: true },
      });
      isNew = true;
    } else if (name?.trim() && !client.name) {
      await this.prisma.client.update({ where: { id: client.id }, data: { name: name.trim() } });
    }

    await this.prisma.clientShareToken.deleteMany({ where: { clientId: client.id, workspaceId } });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    const shareToken = await this.prisma.clientShareToken.create({ data: { clientId: client.id, workspaceId, expiresAt } });

    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    return { url: `${frontendUrl}/share/${shareToken.token}`, expiresAt, clientId: client.id, isNew };
  }

  // ── EVENTS ──────────────────────────────────────────────────────────────────

  private async createEvent(clientId: string, type: string, metadata?: Record<string, any>) {
    return this.prisma.clientEvent.create({ data: { clientId, type, metadata: metadata ?? {} } });
  }
}