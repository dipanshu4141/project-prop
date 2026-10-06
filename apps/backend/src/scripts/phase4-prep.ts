/**
 * Phase 4 prep — run BEFORE removing legacy code/tables.
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/phase4-prep.ts
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';
import { ListingRefService } from '../modules/catalog/listing-ref.service';

async function main() {
  process.env.RUN_WORKER = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const refs = app.get(ListingRefService);

  /** Legacy id → catalog id (promotes to a private catalog listing if needed). */
  async function toCatalog(id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    if (await prisma.listing.findUnique({ where: { id }, select: { id: true } })) return id;
    const wl = await prisma.workspaceListing.findUnique({ where: { id }, select: { workspaceId: true } });
    if (!wl) return null;
    return (await refs.resolve(wl.workspaceId, id))?.id ?? null;
  }

  // 1) Deals
  let deals = 0, dealMiss = 0;
  for (const d of await prisma.propertyDeal.findMany({ select: { id: true, initiatorListingId: true } })) {
    const id = await toCatalog(d.initiatorListingId);
    if (!id) { dealMiss++; continue; }
    if (id !== d.initiatorListingId) {
      await prisma.propertyDeal.update({ where: { id: d.id }, data: { initiatorListingId: id } });
      deals++;
    }
  }

  let links = 0, linkMiss = 0;
  for (const l of await prisma.dealChainLink.findMany({ where: { listingId: { not: null } }, select: { id: true, listingId: true } })) {
    const id = await toCatalog(l.listingId);
    if (!id) { linkMiss++; continue; }
    if (id !== l.listingId) {
      await prisma.dealChainLink.update({ where: { id: l.id }, data: { listingId: id } });
      links++;
    }
  }
  console.log(`Deals remapped: ${deals} (unresolved ${dealMiss}) · chain links remapped: ${links} (unresolved ${linkMiss})`);

  // 2) CRM tables — anything still on a legacy id only
  async function fix(name: string, delegate: any) {
    const rows = await delegate.findMany({
      where: { listingId: { not: null }, catalogListingId: null },
      select: { id: true, listingId: true },
    });
    let fixed = 0, failed = 0;
    for (const r of rows) {
      const id = await toCatalog(r.listingId);
      if (!id) { failed++; continue; }
      try {
        await delegate.update({ where: { id: r.id }, data: { catalogListingId: id } });
        fixed++;
      } catch {
        failed++; // usually a duplicate already linked to the same catalog listing
      }
    }
    console.log(`${name}: ${rows.length} unlinked → fixed ${fixed}, unresolved ${failed}`);
  }

  await fix('ClientProperty', prisma.clientProperty);
  await fix('PropertyShare', prisma.propertyShare);
  await fix('SavedCollectionItem', prisma.savedCollectionItem);
  await fix('ClientShortlistItem', prisma.clientShortlistItem);
  await fix('Media', prisma.media);

  await app.close();
}

main().catch((err) => { console.error(err); process.exit(1); });