// apps/backend/src/modules/dashboard/dashboard.service.ts

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(workspaceId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalClients,
      activeClients,
      listingsThisMonth,
      dealsInProgress,
      completedDealsThisMonth,
      requirementsThisMonth,
      matchesContactedThisMonth,
      dealsStartedThisMonth,
    ] = await this.prisma.$transaction([
      this.prisma.client.count({ where: { workspaceId } }),

      // Active clients = have at least one ClientProperty not CLOSED/LOST
      this.prisma.client.count({
        where: { workspaceId, properties: { some: { status: { notIn: ['CLOSED', 'LOST'] } } } },
      }),

      this.prisma.listing.count({
        where: {
          firstSeenAt: { gte: startOfMonth },
          OR: [
            { ownerWorkspaceId: workspaceId },
            { visibility: 'PUBLIC', sources: { some: { group: { subscriptions: { some: { workspaceId, active: true } } } } } },
          ],
        },
      }),

      this.prisma.propertyDeal.count({
        where: { chain: { some: { workspaceId } }, status: { in: ['INITIATED', 'NEGOTIATING', 'AGREED'] } },
      }),

      this.prisma.propertyDeal.findMany({
        where: { chain: { some: { workspaceId } }, status: 'COMPLETED', completedAt: { gte: startOfMonth } },
        select: { totalCommission: true },
      }),

      // ── Proof-of-value numbers ──
      this.prisma.requirement.count({
        where: {
          firstSeenAt: { gte: startOfMonth },
          OR: [
            { ownerWorkspaceId: workspaceId },
            { visibility: 'PUBLIC', sources: { some: { group: { subscriptions: { some: { workspaceId, active: true } } } } } },
          ],
        },
      }),

      // Distinct matches contacted (not raw taps — call + WhatsApp on one listing counts once)
      this.prisma.matchFollowUp.count({ where: { workspaceId, lastContactedAt: { gte: startOfMonth } } }),

      this.prisma.propertyDeal.count({
        where: { chain: { some: { workspaceId } }, initiatedAt: { gte: startOfMonth } },
      }),
    ]);

    // Sum commission earned this month (paise → rupees)
    const commissionPaise = completedDealsThisMonth.reduce(
      (sum, d) => sum + (d.totalCommission ? Number(d.totalCommission) : 0),
      0,
    );

    return {
      totalClients,
      activeClients,
      listingsThisMonth,
      dealsInProgress,
      commissionThisMonth: Math.round(commissionPaise / 100),
      requirementsThisMonth,
      matchesContactedThisMonth,
      dealsStartedThisMonth,
    };
  }
}