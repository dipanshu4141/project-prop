// apps/backend/src/modules/dashboard/dashboard.service.ts

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { monthRange } from '../../common/month-range';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(workspaceId: string) {
    // IST month boundaries — same definition the matches list uses.
    const { from, to } = monthRange();
    const inMonth = { gte: from, lt: to };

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
          firstSeenAt: inMonth,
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
        where: { chain: { some: { workspaceId } }, status: 'COMPLETED', completedAt: inMonth },
        select: { totalCommission: true },
      }),

      // ── Proof-of-value numbers ──
      this.prisma.requirement.count({
        where: {
          firstSeenAt: inMonth,
          OR: [
            { ownerWorkspaceId: workspaceId },
            { visibility: 'PUBLIC', sources: { some: { group: { subscriptions: { some: { workspaceId, active: true } } } } } },
          ],
        },
      }),

      // Matches contacted this month = matches with at least one logged attempt (call/WhatsApp).
      // Same definition as GET /catalog/requirements/contacted.
      this.prisma.matchFollowUp.count({
        where: { workspaceId, attempts: { some: { at: inMonth } } },
      }),

      this.prisma.propertyDeal.count({
        where: { chain: { some: { workspaceId } }, initiatedAt: inMonth },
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