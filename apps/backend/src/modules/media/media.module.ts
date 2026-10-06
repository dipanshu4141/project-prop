import { Module } from '@nestjs/common';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { ListingRefModule } from '../catalog/listing-ref.module';

@Module({
  imports: [PrismaModule, ListingRefModule],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService], // export so ingestion pipeline can call ingestWhatsappMedia
})
export class MediaModule {}