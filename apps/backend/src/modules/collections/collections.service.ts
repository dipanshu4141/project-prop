import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ListingRefService, catalogListingSelect, listingView } from '../catalog/listing-ref.service';

@Injectable()
export class CollectionsService {
  constructor(
    private prisma: PrismaService,
    private refs: ListingRefService,
  ) {}

  private async assertOwn(workspaceId: string, userId: string, id: string) {
    const col = await this.prisma.savedCollection.findFirst({ where: { id, workspaceId, createdById: userId } });
    if (!col) throw new NotFoundException('Collection not found');
    return col;
  }

  async list(workspaceId: string, userId: string) {
    const collections = await this.prisma.savedCollection.findMany({
      where: { workspaceId, createdById: userId },
      include: { _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return collections.map((c) => ({ ...c, itemCount: c._count.items, _count: undefined }));
  }

  async create(workspaceId: string, userId: string, name: string, emoji?: string) {
    return this.prisma.savedCollection.create({ data: { workspaceId, createdById: userId, name, emoji } });
  }

  async getOne(workspaceId: string, userId: string, id: string) {
    const col = await this.prisma.savedCollection.findFirst({
      where: { id, workspaceId, createdById: userId },
      include: {
        items: {
          where: { catalogListingId: { not: null } },
          include: { catalogListing: { select: catalogListingSelect(workspaceId) } },
          orderBy: { addedAt: 'desc' },
        },
      },
    });
    if (!col) throw new NotFoundException('Collection not found');

    return {
      ...col,
      items: col.items
        .filter((i) => i.catalogListing)
        .map((i) => ({
          id: i.id,
          collectionId: i.collectionId,
          listingId: i.catalogListingId,
          addedAt: i.addedAt,
          listing: listingView(i.catalogListing),
        })),
    };
  }

  async update(workspaceId: string, userId: string, id: string, name?: string, emoji?: string) {
    await this.assertOwn(workspaceId, userId, id);
    return this.prisma.savedCollection.update({
      where: { id },
      data: { ...(name !== undefined && { name }), ...(emoji !== undefined && { emoji }) },
    });
  }

  async remove(workspaceId: string, userId: string, id: string) {
    await this.assertOwn(workspaceId, userId, id);
    await this.prisma.savedCollection.delete({ where: { id } });
  }

  async addItem(workspaceId: string, userId: string, collectionId: string, listingId: string) {
    await this.assertOwn(workspaceId, userId, collectionId);
    const ref = await this.refs.resolveOrThrow(workspaceId, listingId);
    return this.prisma.savedCollectionItem.upsert({
      where: { collectionId_catalogListingId: { collectionId, catalogListingId: ref.id } },
      update: {},
      create: { collectionId, catalogListingId: ref.id },
    });
  }

  async removeItem(workspaceId: string, userId: string, collectionId: string, listingId: string) {
    await this.assertOwn(workspaceId, userId, collectionId);
    const ref = await this.refs.resolve(workspaceId, listingId);
    if (!ref) return;
    await this.prisma.savedCollectionItem.deleteMany({ where: { collectionId, catalogListingId: ref.id } });
  }

  async getSavedStatus(workspaceId: string, userId: string, listingId: string) {
    const ref = await this.refs.resolve(workspaceId, listingId);
    if (!ref) return { savedInCollections: [] };
    const items = await this.prisma.savedCollectionItem.findMany({
      where: { catalogListingId: ref.id, collection: { workspaceId, createdById: userId } },
      select: { collectionId: true },
    });
    return { savedInCollections: items.map((i) => i.collectionId) };
  }

  async getBatchSavedStatus(workspaceId: string, userId: string, listingIds: string[]) {
    const map = await this.refs.resolveMany(workspaceId, listingIds);
    const items = await this.prisma.savedCollectionItem.findMany({
      where: { catalogListingId: { in: [...new Set(map.values())] }, collection: { workspaceId, createdById: userId } },
      select: { catalogListingId: true },
    });
    const saved = new Set(items.map((i) => i.catalogListingId));
    return listingIds.reduce((acc, id) => {
      const catalogId = map.get(id);
      acc[id] = catalogId ? saved.has(catalogId) : false;
      return acc;
    }, {} as Record<string, boolean>);
  }
}