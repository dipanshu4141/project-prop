import { Body, Controller, ForbiddenException, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/auth.guards';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtPayload } from '../../auth/jwt-payload.interface';
import { ContactDirectoryService } from './contact-directory.service';

@Controller('admin/contacts')
@UseGuards(JwtAuthGuard)
export class AdminContactsController {
  constructor(private readonly directory: ContactDirectoryService) {}

  private staff(user: JwtPayload) {
    if (user.platformRole !== 'SUPERADMIN' && user.platformRole !== 'SUPPORT') throw new ForbiddenException();
  }

  /** ?filter=unresolved|shared|locked&q=… */
  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: any) {
    this.staff(user);
    return this.directory.adminList(q);
  }

  @Get(':phone')
  get(@CurrentUser() user: JwtPayload, @Param('phone') phone: string) {
    this.staff(user);
    return this.directory.adminGet(phone);
  }

  /** { displayName?, firmName?, unlockName?, unlockFirm? } — setting a value locks it. */
  @Patch(':phone')
  update(@CurrentUser() user: JwtPayload, @Param('phone') phone: string, @Body() body: any) {
    if (user.platformRole !== 'SUPERADMIN') throw new ForbiddenException();
    return this.directory.adminUpdate(phone, body ?? {});
  }
}
