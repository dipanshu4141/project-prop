import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { OFFERS, isOfferKey } from '../billing/offers';

@Injectable()
export class AdminOffersService {
  constructor(private prisma: PrismaService) {}

  catalog() {
    return Object.entries(OFFERS).map(([key, o]) => ({
      key,
      label: o.label,
      description: o.description,
    }));
  }

  async list(q?: string) {
    const search = q?.trim();
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { slug: { contains: search, mode: 'insensitive' as const } },
            { members: { some: { user: { email: { contains: search, mode: 'insensitive' as const } } } } },
          ],
        }
      : { offerKey: { not: null } };

    const items = await this.prisma.workspace.findMany({
      where,
      take: 50,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        offerKey: true,
        offerActivatedAt: true,
        subscription: { select: { plan: true, status: true } },
        members: {
          where: { role: 'OWNER' },
          take: 1,
          select: { user: { select: { email: true } } },
        },
      },
    });

    return items.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      offerKey: w.offerKey,
      offerActivatedAt: w.offerActivatedAt,
      ownerEmail: w.members[0]?.user.email ?? null,
      plan: w.subscription?.plan ?? null,
      status: w.subscription?.status ?? null,
    }));
  }

  async setOffer(workspaceId: string, offerKey: string | null, actorId: string) {
    if (offerKey !== null && !isOfferKey(offerKey)) {
      throw new BadRequestException('Unknown offer');
    }

    const before = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { offerKey: true },
    });
    if (!before) throw new NotFoundException('Workspace not found');

    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        offerKey,
        offerActivatedAt: offerKey ? new Date() : null,
      },
      select: { id: true, offerKey: true, offerActivatedAt: true },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: actorId,
        workspaceId,
        action: offerKey ? 'OFFER_ACTIVATED' : 'OFFER_REMOVED',
        entity: 'Workspace',
        entityId: workspaceId,
        before: { offerKey: before.offerKey },
        after: { offerKey },
      },
    });

    return updated;
  }
}