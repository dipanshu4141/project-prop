import { Module } from '@nestjs/common';
import { InviteCodesService } from './invite-codes.service';

@Module({
  providers: [InviteCodesService],
  exports: [InviteCodesService],
})
export class InvitesModule {}