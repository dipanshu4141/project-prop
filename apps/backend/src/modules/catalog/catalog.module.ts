import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { RequirementsModule } from '../requirements/requirements.module';
import { PropertiesModule } from '../properties/properties.module';
import { PushModule } from '../push/push.module';
import { DealsModule } from '../deals/deals.module';
import { ListingRefModule } from './listing-ref.module';
import { ContactsModule } from '../contacts/contacts.module';
import { CatalogService } from './catalog.service';
import { CatalogQueryService } from './catalog-query.service';
import { CatalogMatchService } from './catalog-match.service';
import { CatalogRequirementsService } from './catalog-requirements.service';
import { CatalogController } from './catalog.controller';
import { CatalogRequirementsController } from './catalog-requirements.controller';

@Module({
  imports: [PrismaModule, RequirementsModule, PropertiesModule, PushModule, DealsModule, ListingRefModule, ContactsModule],
  controllers: [CatalogController, CatalogRequirementsController],
  providers: [CatalogService, CatalogQueryService, CatalogMatchService, CatalogRequirementsService],
  exports: [CatalogService, CatalogQueryService, CatalogMatchService],
})
export class CatalogModule {}