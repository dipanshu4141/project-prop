import {
  Injectable, CanActivate, ExecutionContext, ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class BillingGuard implements CanActivate {
  constructor(
    private prisma:    PrismaService,
    private reflector: Reflector,
    private jwt:       JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skip = this.reflector.getAllAndOverride<boolean>('skipBilling', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const req   = context.switchToHttp().getRequest();
    const token = req.cookies?.access_token;
    if (!token) return true;

    // Decode only: JwtAuthGuard handles full validation, including expiry.
    let payload: any;
    try {
      payload = this.jwt.decode(token);
    } catch {
      return true;
    }
    if (!payload) return true;

    const workspaceId  = payload?.workspaceId;
    const platformRole = payload?.platformRole;

    // No workspace yet (onboarding step 1) or internal staff: no billing check.
    if (!workspaceId) return true;
    if (platformRole === 'SUPERADMIN' || platformRole === 'SUPPORT') return true;

    const sub = await this.prisma.subscription.findUnique({
      where:  { workspaceId },
      select: { status: true, trialEndsAt: true },
    });

    // Workspace exists but no plan selected.
    if (!sub) {
      throw new ForbiddenException(
        JSON.stringify({ code: 'SUBSCRIPTION_REQUIRED', message: 'Choose a plan to continue.' }),
      );
    }

    if (sub.status === 'ACTIVE') return true;

    if (sub.status === 'TRIALING' && sub.trialEndsAt && sub.trialEndsAt > new Date()) {
      return true;
    }

    // Trial or subscription has ended: no access at all.
    const code = sub.status === 'TRIALING' ? 'TRIAL_EXPIRED' : 'SUBSCRIPTION_REQUIRED';
    const message = sub.status === 'TRIALING'
      ? 'Your trial has expired. Please subscribe to continue.'
      : 'Active subscription required.';

    throw new ForbiddenException(JSON.stringify({ code, message }));
  }
}