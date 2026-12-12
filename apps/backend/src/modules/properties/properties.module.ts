import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AiParserModule } from '../../ai/property-parser/ai-parser/ai-parser.module';
import { ListingRefModule } from '../catalog/listing-ref.module';
import { ContactsModule } from '../contacts/contacts.module';
import { PropertiesService } from './properties.service';
import { PropertiesController } from './properties.controller';
import { ListingLifecycleService } from './listing-lifecycle.service';

@Module({
  imports: [PrismaModule, AiParserModule, ListingRefModule, ContactsModule],
  controllers: [PropertiesController],
  providers: [PropertiesService, ListingLifecycleService],
  exports: [PropertiesService],
})
export class PropertiesModule {}