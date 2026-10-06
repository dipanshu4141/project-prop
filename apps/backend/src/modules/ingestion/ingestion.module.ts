// FULL FILE REPLACEMENT:
import { Module } from '@nestjs/common';
import { IngestionService } from './ingestion.service';
import { IngestionController, IngestionAdminController } from './ingestion.controller';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AiParserModule } from '../../ai/property-parser/ai-parser/ai-parser.module';
import { PropertiesModule } from '../properties/properties.module';
import { PreClassifierService } from '../messages/pre-classifier.service';
import { RequirementsModule } from '../requirements/requirements.module';
import { EmailModule } from '../../core/email/email.module';
import { CatalogModule } from '../catalog/catalog.module';
import { IngestionWatchdogService } from './ingestion-watchdog.service';

@Module({
  imports: [PrismaModule, AiParserModule, PropertiesModule, RequirementsModule, EmailModule, CatalogModule],
  controllers: [IngestionController, IngestionAdminController],
  providers: [IngestionService, PreClassifierService, IngestionWatchdogService],
  exports: [IngestionService],
})
export class IngestionModule {}