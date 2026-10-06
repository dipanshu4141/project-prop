/**
 * Replays recent messages into the global catalog using cached AI results only.
 * Idempotent — safe to re-run.
 *
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/catalog-backfill.ts [days=30]
 */
import 'dotenv/config';
import * as crypto from 'crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';
import { CatalogService } from '../modules/catalog/catalog.service';

const DAYS = Number(process.argv[2] ?? 30);
const sha256 = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

async function main() {
  process.env.RUN_WORKER = 'false'; // no WhatsApp sessions, no crons

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const catalog = app.get(CatalogService);

  const since = new Date(Date.now() - DAYS * 86_400_000);
  let cursorId: string | null = null;
  let seen = 0;
  let sent = 0;
  let noCache = 0;
  const t0 = Date.now();

  for (;;) {
    const batch: {
      id: string; rawText: string; messageKey: string; groupName: string;
      sender: string | null; receivedAt: Date; workspaceId: string | null;
    }[] = await prisma.message.findMany({
      where: { receivedAt: { gte: since }, NOT: { messageKey: { contains: ':backfill:' } } },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }], // chronological → repost counts come out right
      take: 500,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      select: { id: true, rawText: true, messageKey: true, groupName: true, sender: true, receivedAt: true, workspaceId: true },
    });
    if (batch.length === 0) break;

    const hashes = batch.map((m) => sha256(m.rawText));
    const cacheRows = await prisma.globalMessageCache.findMany({
      where: { hash: { in: hashes } },
      select: { hash: true, aiResult: true },
    });
    const cache = new Map(cacheRows.map((c) => [c.hash, c.aiResult]));

    for (let i = 0; i < batch.length; i++) {
      const m = batch[i];
      seen++;
      const aiResult = cache.get(hashes[i]);
      if (!aiResult) { noCache++; continue; }

      const isGroup = m.messageKey.includes('@g.us:');
      if (isGroup) {
        await catalog.ingestMessage({
          messageId: m.id,
          groupJid: m.messageKey.split(':')[0],
          aiResult,
          sender: m.sender ?? null,
          seenAt: m.receivedAt,
        });
        sent++;
      } else if (m.groupName === 'MANUAL' && m.workspaceId) {
        await catalog.ingestMessage({
          messageId: m.id,
          ownerWorkspaceId: m.workspaceId,
          aiResult,
          sender: m.sender ?? null,
          seenAt: m.receivedAt,
        });
        sent++;
      }
    }

    cursorId = batch[batch.length - 1].id;
    process.stdout.write(`\r  ${seen} messages · ${sent} sent to catalog · ${noCache} without cached AI result   `);
  }

  const [listings, publicListings, requirements] = await Promise.all([
    prisma.listing.count(),
    prisma.listing.count({ where: { visibility: 'PUBLIC' } }),
    prisma.requirement.count(),
  ]);
  console.log(`\n\nDone in ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(`Catalog now: ${listings} listings (${publicListings} public) · ${requirements} requirements`);
  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});