/**
 * Load test — message processing speed with N workspaces subscribed to one group.
 * Reuses real cached AI results (no Gemini calls). Creates isolated fixtures and deletes them.
 * STOP the dev server first.
 *
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/load-test.ts <workspaces> <messages>
 *   e.g. ... load-test.ts 20 100
 */
import 'dotenv/config';
import * as crypto from 'crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';
import { IngestionService } from '../modules/ingestion/ingestion.service';

const W = Number(process.argv[2] ?? 20);
const M = Number(process.argv[3] ?? 100);
const sha256 = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

async function main() {
  process.env.RUN_WORKER = 'false'; // no WhatsApp sessions, no crons — we drive processing directly

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const ingestion = app.get(IngestionService);

  const tag = `loadtest-${Date.now()}`;
  const startedAt = new Date();
  const workspaceIds: string[] = [];
  let phoneId: string | null = null;
  let groupId: string | null = null;

  try {
    // 1) Real message texts with a cached AI result (most recent first)
    const recent = await prisma.message.findMany({
      where: { groupName: { not: 'MANUAL' }, NOT: { groupName: { startsWith: 'LOADTEST' } } },
      orderBy: { receivedAt: 'desc' },
      take: M * 5,
      select: { rawText: true, receivedAt: true },
    });
    const firstSeen = new Map<string, Date>();
    for (const r of recent) if (!firstSeen.has(r.rawText)) firstSeen.set(r.rawText, r.receivedAt);
    const texts = [...firstSeen.keys()];
    const hashes = texts.map(sha256);
    const cachedRows = await prisma.globalMessageCache.findMany({ where: { hash: { in: hashes } }, select: { hash: true } });
    const cached = new Set(cachedRows.map((c) => c.hash));
    const usable = texts.filter((_, i) => cached.has(hashes[i])).slice(0, M);
    if (usable.length === 0) throw new Error('No cached messages found — ingest some real messages first.');

    // 2) Isolated fixtures. BASIC keeps test listings out of the cross-workspace pool.
    const phone = await prisma.ingestionPhone.create({ data: { phone: tag, sessionPath: tag, active: false } });
    phoneId = phone.id;
    const groupJid = `${tag}@g.us`;
    const group = await prisma.ingestionGroup.create({
      data: { groupJid, groupName: `LOADTEST ${tag}`, ingestionPhoneId: phone.id },
    });
    groupId = group.id;

    for (let i = 0; i < W; i++) {
      const ws = await prisma.workspace.create({
        data: { name: `Load test ${i + 1}`, slug: `${tag}-${i + 1}`, type: 'INDIVIDUAL', subscriptionTier: 'BASIC' },
        select: { id: true },
      });
      workspaceIds.push(ws.id);
    }
    await prisma.groupSubscription.createMany({
      data: workspaceIds.map((workspaceId) => ({ groupId: group.id, workspaceId })),
    });

    // 3) Messages keep their original timestamps — no push alerts, no clearing of real unavailable flags
    const msgIds: string[] = [];
    for (const text of usable) {
      const m = await prisma.message.create({
        data: {
          messageKey: `${groupJid}:${sha256(text)}`,
          rawText: text,
          groupName: group.groupName,
          receivedAt: firstSeen.get(text)!,
          workspaceId: workspaceIds[0],
        },
        select: { id: true },
      });
      msgIds.push(m.id);
    }

    console.log(`Workspaces: ${W} | Messages: ${msgIds.length} | Concurrency: ${process.env.PROCESS_CONCURRENCY ?? 3}`);
    const t0 = Date.now();
    for (const id of msgIds) (ingestion as any).enqueue(id);

    // 4) Wait for completion (30 min cap)
    let done = 0;
    const deadline = t0 + 30 * 60 * 1000;
    while (Date.now() < deadline) {
      done = await prisma.message.count({
        where: { id: { in: msgIds }, OR: [{ processedAt: { not: null } }, { processAttempts: { gt: 0 } }] },
      });
      process.stdout.write(`\r  ${done}/${msgIds.length} done · queue ${ingestion.queueDepth()}     `);
      if (done >= msgIds.length) break;
      await new Promise((r) => setTimeout(r, 2000));
    }

    const secs = (Date.now() - t0) / 1000;
    const failed = await prisma.message.count({ where: { id: { in: msgIds }, processedAt: null } });
    const [listings, reqs, cands] = await Promise.all([
      prisma.listingSource.count({ where: { groupId: groupId! } }),
      prisma.requirementSource.count({ where: { groupId: groupId! } }),
      prisma.match.count({ where: { createdAt: { gte: startedAt } } }),
    ]);
    const perMin = (done / secs) * 60;

    console.log(`\n\nProcessed ${done - failed}/${msgIds.length} (${failed} failed) in ${secs.toFixed(1)}s`);
    console.log(`→ ${perMin.toFixed(0)} messages/min with ${W} workspaces per message (${(secs / Math.max(done, 1)).toFixed(2)} s each)`);
    console.log(`→ ≈ ${Math.round(perMin * 60 * 24).toLocaleString('en-IN')} messages/day sustained at this fan-out`);
    console.log(`Created: ${listings} listings · ${reqs} requirements · ${cands} match candidates`);
  } finally {
    // 5) Remove everything the test created
    console.log('Cleaning up…');
    if (groupId) await prisma.groupSubscription.deleteMany({ where: { groupId } });
    if (workspaceIds.length) {
      // Cascades listings, requirements, candidates, agents and the test messages
      await prisma.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
    }
    if (groupId) {
      // Catalog rows that exist only because of the test group
      await prisma.listing.deleteMany({
        where: { createdAt: { gte: startedAt }, AND: [{ sources: { some: { groupId } } }, { sources: { every: { groupId } } }] },
      }).catch(() => {});
      await prisma.requirement.deleteMany({
        where: { createdAt: { gte: startedAt }, AND: [{ sources: { some: { groupId } } }, { sources: { every: { groupId } } }] },
      }).catch(() => {});
      await prisma.ingestionGroup.delete({ where: { id: groupId } }).catch(() => {});
    }
    if (phoneId) await prisma.ingestionPhone.delete({ where: { id: phoneId } }).catch(() => {});
    await prisma.canonicalProperty
      .deleteMany({ where: { createdAt: { gte: startedAt }, globalListings: { none: {} }, deals: { none: {} } } })
      .catch(() => {});
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});