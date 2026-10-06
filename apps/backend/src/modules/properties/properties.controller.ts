import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { PropertiesService } from './properties.service';
import { JwtAuthGuard } from '../../auth/guards/auth.guards';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtPayload } from '../../auth/jwt-payload.interface';

/** Listings are read and edited through /catalog/listings. This keeps manual add and share. */
@Controller('properties')
@UseGuards(JwtAuthGuard)
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Post('manual')
  createManual(@CurrentUser() user: JwtPayload, @Body() body: any) {
    return this.propertiesService.createManualProperty(user.workspaceId, body);
  }

  @Post(':id/share')
  shareProperty(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: { platform: 'WHATSAPP'; clientName?: string; clientPhone: string; teamMemberIds: string[] },
  ) {
    return this.propertiesService.shareProperty(user.workspaceId, id, body);
  }
}