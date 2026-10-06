import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { DealsService } from './deals.service';
import { DealsController } from './deals.controller';
import { ListingRefModule } from '../catalog/listing-ref.module';

@Module({
  imports: [PrismaModule, ListingRefModule],
  controllers: [DealsController],
  providers: [DealsService],
  exports: [DealsService],
})
export class DealsModule {}