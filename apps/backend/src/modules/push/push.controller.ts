import { Body, Controller, Get, Headers, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/auth.guards';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtPayload } from '../../auth/jwt-payload.interface';
import { PushService } from './push.service';

@Controller('push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('public-key')
  publicKey() {
    return { key: this.push.publicKey() };
  }

  @Post('subscribe')
  subscribe(
    @CurrentUser() user: JwtPayload,
    @Body() body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } },
    @Headers('user-agent') ua?: string,
  ) {
    return this.push.subscribe(user.sub, user.workspaceId, body, ua);
  }

  @Post('unsubscribe')
  unsubscribe(@CurrentUser() user: JwtPayload, @Body() body: { endpoint: string }) {
    return this.push.unsubscribe(user.sub, body.endpoint);
  }

  /** Sends a test alert to this workspace's devices (ignores quiet hours and limits). */
  @Post('test')
  test(@CurrentUser() user: JwtPayload) {
    return this.push.notifyWorkspace(
      user.workspaceId,
      { title: 'Test alert', body: 'Match alerts are working on this device.', url: '/v2/dashboard' },
      { force: true },
    );
  }
}