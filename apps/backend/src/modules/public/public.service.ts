import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { catalogListingSelect, listingView } from '../catalog/listing-ref.service';

const ALLOWED_RESPOND_STATUSES = ['INTERESTED', 'NOT_INTERESTED'] as const;
type RespondStatus = (typeof ALLOWED_RESPOND_STATUSES)[number];

@Injectable()
export class PublicService {
  constructor(private readonly prisma: PrismaService) {}

  async getShareData(token: string) {
    const shareToken = await this.prisma.clientShareToken.findUnique({
      where: { token },
      include: {
        client:    { select: { id: true, name: true } },
        workspace: { select: { id: true, name: true } },
      },
    });

    if (!shareToken) throw new NotFoundException('Share link not found');
    if (shareToken.expiresAt < new Date()) throw new NotFoundException('Share link has expired');

    if (!shareToken.viewedAt) {
      await this.prisma.clientShareToken.update({
        where: { id: shareToken.id },
        data:  { viewedAt: new Date() },
      });
    }

    const clientProperties = await this.prisma.clientProperty.findMany({
      where: {
        clientId: shareToken.clientId,
        client: { workspaceId: shareToken.workspaceId },
        catalogListingId: { not: null },
      },
      include: { catalogListing: { select: catalogListingSelect(shareToken.workspaceId) } },
      orderBy: { sharedAt: 'asc' },
    });

    return {
      clientName:    shareToken.client.name,
      workspaceName: shareToken.workspace.name,
      properties: clientProperties
        .filter((cp) => cp.catalogListing)
        .map((cp) => {
          const l = listingView(cp.catalogListing);
          return {
            id:           cp.id,
            clientStatus: cp.clientStatus,
            listing: {
              id:           l.id,
              bhk:          l.bhk,
              propertyType: l.propertySubType,
              area:         l.areaSqft,
              areaUnit:     'sq ft',
              city:         l.city,
              locality:     l.area,
              price:        l.price,
              media:        l.media,
            },
          };
        }),
    };
  }

  async respond(token: string, clientPropertyId: string, status: RespondStatus) {
    if (!ALLOWED_RESPOND_STATUSES.includes(status)) {
      throw new BadRequestException(`Status must be one of: ${ALLOWED_RESPOND_STATUSES.join(', ')}`);
    }

    const shareToken = await this.prisma.clientShareToken.findUnique({
      where: { token },
      select: { clientId: true, workspaceId: true, expiresAt: true },
    });
    if (!shareToken) throw new NotFoundException('Share link not found');
    if (shareToken.expiresAt < new Date()) throw new NotFoundException('Share link has expired');

    const clientProperty = await this.prisma.clientProperty.findFirst({
      where: { id: clientPropertyId, clientId: shareToken.clientId, client: { workspaceId: shareToken.workspaceId } },
    });
    if (!clientProperty) throw new NotFoundException('Property not found for this share link');

    const updated = await this.prisma.clientProperty.update({
      where: { id: clientPropertyId },
      data:  { clientStatus: status },
    });
    return { id: updated.id, clientStatus: updated.clientStatus };
  }
}