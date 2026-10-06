import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ListingRefService, catalogListingSelect, listingView } from '../catalog/listing-ref.service';

@Injectable()
export class ShortlistsService {
  constructor(
    private prisma: PrismaService,
    private refs: ListingRefService,
  ) {}

  private async assertShortlist(workspaceId: string, id: string) {
    const s = await this.prisma.clientShortlist.findFirst({ where: { id, workspaceId } });
    if (!s) throw new NotFoundException('Shortlist not found');
    return s;
  }

  private async toCatalogIds(workspaceId: string, listingIds: string[]): Promise<string[]> {
    const out: string[] = [];
    for (const id of listingIds) {
      const ref = await this.refs.resolve(workspaceId, id);
      if (ref) out.push(ref.id);
    }
    return [...new Set(out)];
  }

  async create(workspaceId: string, userId: string, clientId: string, listingIds: string[], name?: string) {
    const client = await this.prisma.client.findFirst({ where: { id: clientId, workspaceId }, select: { id: true } });
    if (!client) throw new NotFoundException('Client not found');

    const catalogIds = await this.toCatalogIds(workspaceId, listingIds);
    return this.prisma.clientShortlist.create({
      data: {
        workspaceId,
        clientId,
        createdById: userId,
        name: name ?? null,
        items: { create: catalogIds.map((catalogListingId) => ({ catalogListingId })) },
      },
      include: { items: true },
    });
  }

  async listForBroker(workspaceId: string, userId: string) {
    const shortlists = await this.prisma.clientShortlist.findMany({
      where: { workspaceId, createdById: userId },
      include: {
        client: { select: { id: true, name: true, phones: { where: { primary: true }, take: 1 } } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return shortlists.map((s) => ({ ...s, itemCount: s._count.items, _count: undefined }));
  }

  async listForClient(workspaceId: string, clientId: string) {
    return this.prisma.clientShortlist.findMany({
      where: { workspaceId, clientId },
      include: { _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOne(workspaceId: string, id: string) {
    const shortlist = await this.prisma.clientShortlist.findFirst({
      where: { id, workspaceId },
      include: {
        client: { select: { id: true, name: true, phones: { where: { primary: true }, take: 1 } } },
        items: {
          where: { catalogListingId: { not: null } },
          include: { catalogListing: { select: catalogListingSelect(workspaceId) } },
          orderBy: { addedAt: 'desc' },
        },
      },
    });
    if (!shortlist) throw new NotFoundException('Shortlist not found');

    return {
      ...shortlist,
      items: shortlist.items
        .filter((i) => i.catalogListing)
        .map((i) => ({
          id: i.id,
          shortlistId: i.shortlistId,
          listingId: i.catalogListingId,
          addedAt: i.addedAt,
          notes: i.notes,
          sentAt: i.sentAt,
          listing: listingView(i.catalogListing),
        })),
    };
  }

  async addItems(workspaceId: string, id: string, listingIds: string[]) {
    await this.assertShortlist(workspaceId, id);
    const catalogIds = await this.toCatalogIds(workspaceId, listingIds);
    await Promise.all(
      catalogIds.map((catalogListingId) =>
        this.prisma.clientShortlistItem.upsert({
          where: { shortlistId_catalogListingId: { shortlistId: id, catalogListingId } },
          update: {},
          create: { shortlistId: id, catalogListingId },
        }),
      ),
    );
    return this.getOne(workspaceId, id);
  }

  async removeItem(workspaceId: string, shortlistId: string, listingId: string) {
    await this.assertShortlist(workspaceId, shortlistId);
    const ref = await this.refs.resolve(workspaceId, listingId);
    if (!ref) return;
    await this.prisma.clientShortlistItem.deleteMany({ where: { shortlistId, catalogListingId: ref.id } });
  }

  async updateItem(workspaceId: string, shortlistId: string, listingId: string, notes?: string, sentAt?: string) {
    await this.assertShortlist(workspaceId, shortlistId);
    const ref = await this.refs.resolveOrThrow(workspaceId, listingId);
    return this.prisma.clientShortlistItem.update({
      where: { shortlistId_catalogListingId: { shortlistId, catalogListingId: ref.id } },
      data: {
        ...(notes !== undefined && { notes }),
        ...(sentAt !== undefined && { sentAt: new Date(sentAt) }),
      },
    });
  }

  async update(workspaceId: string, id: string, name?: string, status?: string) {
    await this.assertShortlist(workspaceId, id);
    return this.prisma.clientShortlist.update({
      where: { id },
      data: { ...(name !== undefined && { name }), ...(status !== undefined && { status: status as any }) },
    });
  }
}