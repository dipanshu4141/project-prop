import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as path from 'path';
import { NestModule, MiddlewareConsumer } from '@nestjs/common';
import { PushModule } from './modules/push/push.module';
import { PrismaModule }     from './core/prisma/prisma.module';
import { AuthModule }       from './auth/auth.module';
import { AdminModule }      from './modules/admin/admin.module';
import { BillingModule }    from './modules/billing/billing.module';
import { MessagesModule }   from './modules/messages/messages.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { AgentsModule }     from './modules/agents/agents.module';
import { ClientsModule }    from './modules/clients/clients.module';
import { TeamModule }       from './modules/team/team.module';
import { WhatsappModule }   from './ingestion/whatsapp/whatsapp.module';
import { AppController }    from './app.controller';
import { PublicModule } from './modules/public/public.module'; 
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { HealthService } from './modules/admin/health.service';
import { DealsModule } from './modules/deals/deals.module';
import { DashboardController } from './modules/dashboard/dashboard.controller';
import { DashboardService }    from './modules/dashboard/dashboard.service';
import { PreClassifierService } from './modules/messages/pre-classifier.service';
import { MessageCacheService } from './modules/messages/message-cache.service';
import { MediaModule } from './modules/media/media.module';
import { CollectionsModule } from './modules/collections/collections.module';
import { ShortlistsModule }  from './modules/shortlists/shortlists.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { PrivateGroupsModule } from './modules/private-groups/private-groups.module';
import { RequirementsModule } from './modules/requirements/requirements.module';
import { ScheduleModule } from '@nestjs/schedule';
import { BillingGuard } from './modules/billing/billing.guard';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ActivityMiddleware } from './middleware/activity.middleware';
import { SettingsModule } from './modules/settings/settings.module';




@Module({
  imports: [
    // Loads apps/backend/.env regardless of where the process is started from
    ConfigModule.forRoot({
      isGlobal:    true,
      envFilePath: path.resolve(__dirname, '../../.env'),
    }),

    PrismaModule,
    ScheduleModule.forRoot(),
    AuthModule,
    AdminModule,
    BillingModule,
    MessagesModule,
    PropertiesModule,
    AgentsModule,
    ClientsModule,
    TeamModule,
    MediaModule,
    SettingsModule,
    // WhatsappModule,
    PublicModule,
    OnboardingModule,
    IngestionModule,
    CollectionsModule,
    ShortlistsModule,
    PrivateGroupsModule,
    DealsModule,
    RequirementsModule,
    PushModule,
    JwtModule.register({ secret: process.env.JWT_SECRET }),
  ],
  controllers: [AppController, DashboardController],
  providers:   [
      {
  provide:  APP_GUARD,
  useClass: BillingGuard,
    },DashboardService],

})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ActivityMiddleware).forRoutes('*');
  }
}