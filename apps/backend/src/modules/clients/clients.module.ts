import { Module } from '@nestjs/common';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ClientPropertiesController } from './client-properties.controller';
import { ShortlistsModule } from '../shortlists/shortlists.module';
import { ListingRefModule } from '../catalog/listing-ref.module';

@Module({
  controllers: [ClientsController, ClientPropertiesController],
  providers: [ClientsService, PrismaService],
  exports: [ClientsService],
  imports: [ShortlistsModule, ListingRefModule],
})
export class ClientsModule {}
