import { Module } from '@nestjs/common';
import { AdminController }           from './admin.controller';
import { AdminPropertiesService }    from './admin-properties.service';
import { AdminWorkspacesService }    from './admin-workspaces.service';
import { AdminUsersService }         from './admin-users.service';
import { AdminSubscriptionsService } from './admin-subscriptions.service';
import { AdminAuditService }         from './admin-audit.service';
import { HealthService }             from './health.service';   // ← add
import { PrismaModule }              from '../../core/prisma/prisma.module';
import { AdminOffersService } from './admin-offers.service';
import {InvitesModule} from "../invites/invites.module";

@Module({
  imports:     [PrismaModule, InvitesModule],
  controllers: [AdminController],
  providers: [
    AdminPropertiesService,
    AdminWorkspacesService,
    AdminUsersService,
    AdminSubscriptionsService,
    AdminAuditService,
    HealthService,   // ← add
    AdminOffersService,
  ],
})
export class AdminModule {}