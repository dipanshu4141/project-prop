import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { ListingRefService } from './listing-ref.service';

/** Depends only on Prisma, so any module can import it without cycles. */
@Module({
  imports: [PrismaModule],
  providers: [ListingRefService],
  exports: [ListingRefService],
})
export class ListingRefModule {}