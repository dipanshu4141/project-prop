import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../core/prisma/prisma.service';

const WRITE_EVERY_MS = 5 * 60 * 1000;

@Injectable()
export class ActivityMiddleware implements NestMiddleware {
  // Per-process memory of the last write per workspace. "Last active" only
  // needs minute-level accuracy, so at most one write per workspace per 5 min.
  private readonly lastWrite = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {}

  use(req: Request, _res: Response, next: NextFunction) {
    try {
      const token = req.cookies?.access_token;
      if (token) {
        const payload = jwt.decode(token) as { workspaceId?: string } | null;
        const workspaceId = payload?.workspaceId;
        if (workspaceId) {
          const now = Date.now();
          if (now - (this.lastWrite.get(workspaceId) ?? 0) >= WRITE_EVERY_MS) {
            this.lastWrite.set(workspaceId, now);
            this.prisma.workspace
              .updateMany({ where: { id: workspaceId }, data: { lastActiveAt: new Date() } })
              .catch(() => {});
          }
        }
      }
    } catch {}
    next();
  }
}