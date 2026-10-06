import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/auth.guards';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtPayload } from '../../auth/jwt-payload.interface';
import { CatalogQueryService } from './catalog-query.service';

@Controller('catalog/listings')
@UseGuards(JwtAuthGuard)
export class CatalogController {
  constructor(private readonly catalog: CatalogQueryService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: any) {
    return this.catalog.list(user.workspaceId, query);
  }

  @Get(':id')
  detail(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.catalog.detail(user.workspaceId, id);
  }

  /** Any listing: my hide / availability / notes / price. */
  @Patch(':id/state')
  updateState(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() body: any) {
    return this.catalog.updateState(user.workspaceId, id, body);
  }

  /** Private listings only: edit the listing itself. */
  @Patch(':id')
  updateDetails(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() body: any) {
    return this.catalog.updateDetails(user.workspaceId, id, body);
  }

  @Post(':id/contacts')
  addContact(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() body: { phone: string }) {
    return this.catalog.addContact(user.workspaceId, id, body.phone);
  }

  /** Private → delete. Public → hide for me. */
  @Delete(':id')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.catalog.remove(user.workspaceId, id);
  }
}