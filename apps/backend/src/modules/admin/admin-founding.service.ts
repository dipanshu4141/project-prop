import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

@Injectable()
export class AdminFoundingService {
  constructor(private prisma: PrismaService) {}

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
      : { foundingPartner: true };

    const items = await this.prisma.workspace.findMany({
      where,
      take: 50,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        foundingPartner: true,
        foundingPartnerAt: true,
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
      foundingPartner: w.foundingPartner,
      foundingPartnerAt: w.foundingPartnerAt,
      ownerEmail: w.members[0]?.user.email ?? null,
      plan: w.subscription?.plan ?? null,
      status: w.subscription?.status ?? null,
    }));
  }

  async setFoundingPartner(workspaceId: string, enabled: boolean, actorId: string) {
    const before = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { foundingPartner: true },
    });
    if (!before) throw new NotFoundException('Workspace not found');

    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        foundingPartner: enabled,
        foundingPartnerAt: enabled ? new Date() : null,
      },
      select: { id: true, foundingPartner: true },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: actorId,
        workspaceId,
        action: enabled ? 'FOUNDING_PARTNER_ENABLED' : 'FOUNDING_PARTNER_DISABLED',
        entity: 'Workspace',
        entityId: workspaceId,
        before: { foundingPartner: before.foundingPartner },
        after: { foundingPartner: enabled },
      },
    });

    return updated;
  }
}