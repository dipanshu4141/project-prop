import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { ContactDirectoryService } from './contact-directory.service';
import { AdminContactsController } from './admin-contacts.controller';

/** Depends only on Prisma — safe to import from catalog, properties and anywhere else. */
@Module({
  imports: [PrismaModule],
  controllers: [AdminContactsController],
  providers: [ContactDirectoryService],
  exports: [ContactDirectoryService],
})
export class ContactsModule {}
