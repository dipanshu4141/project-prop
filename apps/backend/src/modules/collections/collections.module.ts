import { Module } from '@nestjs/common';
import { CollectionsController } from './collections.controller';
import { CollectionsService } from './collections.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { ListingRefModule } from '../catalog/listing-ref.module';

@Module({
  imports: [PrismaModule, ListingRefModule],
  controllers: [CollectionsController],
  providers: [CollectionsService],
  exports: [CollectionsService],
})
export class CollectionsModule {}