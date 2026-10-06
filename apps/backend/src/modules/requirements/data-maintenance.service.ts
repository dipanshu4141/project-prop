import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isWorker } from '../../common/runtime';

const DAY = 86_400_000;

@Injectable()
export class DataMaintenanceService {
  private readonly logger = new Logger('DataMaintenance');
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 4 * * *', { timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (!isWorker()) return;
    await this.run();
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const infoLogs = await this.prisma.ingestionLog.deleteMany({ where: { level: 'INFO', createdAt: { lt: new Date(now - 7 * DAY) } } });
      const oldLogs = await this.prisma.ingestionLog.deleteMany({ where: { createdAt: { lt: new Date(now - 30 * DAY) } } });
      const cache = await this.prisma.globalMessageCache.deleteMany({ where: { createdAt: { lt: new Date(now - 45 * DAY) } } });
      this.logger.log(`Retention: logs=${infoLogs.count + oldLogs.count} cache=${cache.count}`);
    } finally {
      this.running = false;
    }
  }
}