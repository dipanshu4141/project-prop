import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { EmailModule } from '../../core/email/email.module';
import { DueDigestService } from './due-digest.service';
import { LocalityService } from './locality.service';
import { DataMaintenanceService } from './data-maintenance.service';

@Module({
  imports: [PrismaModule, EmailModule],
  providers: [LocalityService, DueDigestService, DataMaintenanceService],
  exports: [LocalityService],
})
export class RequirementsModule {}