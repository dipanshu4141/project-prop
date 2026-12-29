import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { PrismaService } from '../../../src/core/prisma/prisma.service'; // adjust path if different

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

@Injectable()
export class InviteCodesService {
  constructor(private prisma: PrismaService) {}

  private norm(code: string) {
    return code.trim().toUpperCase();
  }

  /** Read-only check. Does not consume the code. */
  async assertUsable(code: string) {
    const c = await this.prisma.inviteCode.findUnique({ where: { code: this.norm(code) } });
    if (!c || c.revokedAt || c.usedAt) {
      throw new BadRequestException('Invalid or already used invite code. Contact us on WhatsApp to get one.');
    }
    return c;
  }

  /** Call INSIDE the transaction that creates the user. Atomic: only one signup can win a code. */
  async redeem(tx: Prisma.TransactionClient, code: string, userId: string) {
    const res = await tx.inviteCode.updateMany({
      where: { code: this.norm(code), usedAt: null, revokedAt: null },
      data: { usedAt: new Date(), usedById: userId },
    });
    if (res.count !== 1) {
      throw new BadRequestException('Invite code is invalid or was just used. Try another code.');
    }
  }

  async create(count: number, note: string | undefined, actorId: string) {
    const n = Math.min(Math.max(count || 1, 1), 100);
    const data = Array.from({ length: n }, () => ({ code: makeCode(), note: note || null, createdById: actorId }));
    await this.prisma.inviteCode.createMany({ data, skipDuplicates: true });
    return this.list();
  }

  list() {
    return this.prisma.inviteCode.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  }

  async revoke(id: string) {
    await this.prisma.inviteCode.updateMany({
      where: { id, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }
}