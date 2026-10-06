/**
 * Scores every ACTIVE catalog requirement against the catalog (no AI calls).
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/catalog-match-backfill.ts
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';
import { CatalogMatchService } from '../modules/catalog/catalog-match.service';

async function main() {
  process.env.RUN_WORKER = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const t0 = Date.now();
  const { rescored } = await app.get(CatalogMatchService).runMaintenance();
  const [matches, active] = await Promise.all([
    prisma.match.count(),
    prisma.requirement.count({ where: { status: 'ACTIVE' } }),
  ]);
  console.log(`Rescored ${rescored} requirements in ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(`Active requirements: ${active} · matches: ${matches}`);
  await app.close();
}

main().catch((err) => { console.error(err); process.exit(1); });