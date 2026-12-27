import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ContactChannel, MatchCandidateStatus } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/auth.guards';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtPayload } from '../../auth/jwt-payload.interface';
import { CatalogRequirementsService } from './catalog-requirements.service';
import { monthRange } from '../../common/month-range';

@Controller('catalog/requirements')
@UseGuards(JwtAuthGuard)
export class CatalogRequirementsController {
  constructor(private readonly svc: CatalogRequirementsService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: any) {
    return this.svc.list(user.workspaceId, query);
  }

  // Static routes before :id
  @Get('due')
  due(@CurrentUser() user: JwtPayload) {
    return this.svc.due(user.workspaceId);
  }

   @Get('contacted')
  contacted(@CurrentUser() user: JwtPayload, @Query('month') month?: string) {
    const { from, to } = monthRange(month);
    return this.svc.contacted(user.workspaceId, from, to);
  }

  @Get('for-listing/:listingId')
  forListing(@CurrentUser() user: JwtPayload, @Param('listingId') listingId: string) {
    return this.svc.forListing(user.workspaceId, listingId);
  }

  @Get(':id')
  detail(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.svc.detail(user.workspaceId, id);
  }

  @Patch(':id')
  updateFields(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() body: any) {
    return this.svc.updateFields(user.workspaceId, id, body);
  }

  @Post(':id/matches/:matchId/attempt')
  attempt(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Body() body: { channel: ContactChannel },
  ) {
    return this.svc.recordAttempt(user.workspaceId, id, matchId, body.channel);
  }

  @Patch(':id/matches/:matchId/notes')
  notes(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Body() body: { notes: string },
  ) {
    return this.svc.updateNotes(user.workspaceId, id, matchId, body.notes);
  }

  @Patch(':id/matches/:matchId/status')
  status(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Body() body: { status: MatchCandidateStatus; attemptOutcome?: string; notes?: string },
  ) {
    return this.svc.updateStatus(user.workspaceId, user.sub, id, matchId, body.status, body.attemptOutcome, body.notes);
  }
}