/**
 * Demo data for the UI: fake PUBLIC listings + realtors in the new catalog schema. No AI, no WhatsApp, no real people.
 *
 *   cd apps/backend
 *   npx ts-node --transpile-only src/scripts/seed-demo-listings.ts          # create / refresh 60 demo listings
 *   npx ts-node --transpile-only src/scripts/seed-demo-listings.ts --clean  # remove only the demo rows
 *
 * Safe to re-run (upserts by a fixed key). Demo rows use dedupeKey "pub:seed-N" and numbers 90000 000xx.
 */
import 'dotenv/config';
process.env.RUN_WORKER = 'false';

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';

const COUNT = 60;

// [city, area, [buildings]]
const PLACES: [string, string, string[]][] = [
  ['Mumbai', 'Andheri West', ['Lokhandwala Heights', 'Sea Breeze Apartments', 'Oshiwara Residency']],
  ['Mumbai', 'Bandra West', ['Pali Hill Towers', 'Carter Road Residency', 'Hill View Apartments']],
  ['Mumbai', 'Powai', ['Lakeside Gardens', 'Hiranandani Vista', 'Orchid Enclave']],
  ['Mumbai', 'Goregaon East', ['Garden View Society', 'Film City Heights', 'Western Pearl']],
  ['Mumbai', 'Malad West', ['Link Road Plaza', 'Orlem Residency', 'Sunrise Apartments']],
  ['Mumbai', 'Borivali West', ['IC Colony Towers', 'Gorai Palms', 'Skyline Residency']],
  ['Mumbai', 'Chembur', ['Diamond Court', 'Swastik Park Residency', 'Garden Square']],
  ['Mumbai', 'Lower Parel', ['Marina Tower', 'Peninsula Heights', 'Mill Compound Residency']],
  ['Thane', 'Thane West', ['Ghodbunder Greens', 'Hiranandani Estate Tower', 'Lake City Apartments']],
  ['Navi Mumbai', 'Vashi', ['Sector 17 Residency', 'Palm Beach Enclave', 'Harbour View']],
];

// Fictional realtors. Numbers are fake.
const REALTORS = [
  { name: 'Demo Rahul Verma', firm: 'Demo Skyline Realty', phones: ['9000000001', '9000000002'] },
  { name: 'Demo Priya Shah', firm: 'Demo Harbour Properties', phones: ['9000000003'] },
  { name: 'Demo Imran Khan', firm: 'Demo Khan Estates', phones: ['9000000004', '9000000005'] },
  { name: 'Demo Neha Patil', firm: 'Demo Patil Associates', phones: ['9000000006'] },
  { name: 'Demo Arjun Mehta', firm: 'Demo Mehta Consultants', phones: ['9000000007'] },
  { name: 'Demo Kavita Rao', firm: null, phones: ['9000000008'] },
];
// Two people under one firm, to see the "two separate realtors" case in the UI
const PAIR = {
  firm: 'Demo Aperture Consultants',
  a: { name: 'Demo Nisha Dsouza', phone: '9000000011' },
  b: { name: 'Demo Raj Pillai', phone: '9000000012' },
};

const pick = <T,>(arr: T[], i: number) => arr[i % arr.length];

function build(i: number) {
  const [city, area, buildings] = pick(PLACES, i * 7);
  const building = pick(buildings, i);
  const isRent = i % 3 !== 0;
  const bhkN = [1, 1, 2, 2, 2, 3, 3, 4][i % 8];
  const areaSqft = 380 + bhkN * 320 + (i % 5) * 40;
  const sale = Math.round((areaSqft * (14000 + (i % 7) * 2500)) / 100000) * 100000;
  const rent = Math.round((20000 + bhkN * 22000 + (i % 6) * 5000) / 1000) * 1000;

  // who posted it
  let firm: string | null;
  let post: { phone: string; name: string | null; strength: string }[];
  let people: { name: string | null; phones: string[]; role: null; firm: string | null }[];
  if (i % 10 === 4) {
    firm = PAIR.firm;
    post = [
      { phone: PAIR.a.phone, name: PAIR.a.name, strength: 'PAIRED' },
      { phone: PAIR.b.phone, name: PAIR.b.name, strength: 'PAIRED' },
    ];
    people = [
      { name: PAIR.a.name, phones: [PAIR.a.phone], role: null, firm },
      { name: PAIR.b.name, phones: [PAIR.b.phone], role: null, firm },
    ];
  } else {
    const r = pick(REALTORS, i);
    firm = r.firm;
    post = r.phones.map((p) => ({ phone: p, name: r.name, strength: r.phones.length > 1 ? 'SHARED' : 'PAIRED' }));
    people = [{ name: r.name, phones: r.phones, role: null, firm }];
  }
  const phones = post.map((p) => p.phone);
  const daysAgo = i % 20;
  const seen = new Date(Date.now() - daysAgo * 86_400_000 - (i % 5) * 3_600_000);

  return {
    canonical: { fingerprint: `seed-${i}`, globalRefCode: `SEED-${String(i).padStart(4, '0')}` },
    listing: {
      visibility: 'PUBLIC' as const,
      dedupeKey: `pub:seed-${i}`,
      listingType: isRent ? ('RENT' as const) : ('SALE' as const),
      transactionType: isRent ? ('RENT' as const) : ('SALE' as const),
      propertyCategory: 'RESIDENTIAL' as const,
      propertySubType: 'APARTMENT' as const,
      city, area, building,
      location: `${building}, ${area}`,
      price: BigInt(isRent ? rent : sale),
      deposit: isRent ? BigInt(rent * 3) : null,
      bhk: `${bhkN}`,
      areaSqft,
      furnishing: (['UNFURNISHED', 'SEMI_FURNISHED', 'FULLY_FURNISHED'] as const)[i % 3],
      floor: 2 + (i % 14),
      totalFloors: 16 + (i % 6),
      urgencyLevel: i % 9 === 0 ? ('URGENT' as const) : ('NORMAL' as const),
      negotiable: i % 2 === 0,
      tenantTypes: isRent ? (i % 4 === 0 ? ['FAMILY' as const] : ['ANY' as const]) : [],
      brokerType: 'BROKER' as const,
      firmName: firm,
      contacts: phones,
      senderContact: phones[0],
      contactPost: post,
      contactPeople: people,
      confidence: 0.9,
      availability: 'AVAILABLE' as const,
      firstSeenAt: seen,
      lastSeenAt: seen,
    },
    contacts: people.map((p) => ({ name: p.name, phones: p.phones, firm })),
  };
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);

  if (process.argv.includes('--clean')) {
    const l = await prisma.listing.deleteMany({ where: { dedupeKey: { startsWith: 'pub:seed-' } } });
    const c = await prisma.canonicalProperty.deleteMany({ where: { globalRefCode: { startsWith: 'SEED-' } } });
    const k = await prisma.contact.deleteMany({ where: { phone: { startsWith: '90000000' } } });
    console.log(`Removed ${l.count} listings, ${c.count} canonical rows, ${k.count} contacts`);
    await app.close();
    return;
  }

  const seenPhones = new Set<string>();
  for (let i = 1; i <= COUNT; i++) {
    const d = build(i);
    const canon = await prisma.canonicalProperty.upsert({
      where: { globalRefCode: d.canonical.globalRefCode },
      create: { ...d.canonical, listingCount: 1 },
      update: {},
    });
    await prisma.listing.upsert({
      where: { dedupeKey: d.listing.dedupeKey },
      create: { ...d.listing, canonicalPropertyId: canon.id } as any,
      update: { ...d.listing, canonicalPropertyId: canon.id } as any,
    });
    for (const p of d.contacts) {
      for (const phone of p.phones) {
        if (seenPhones.has(phone)) continue;
        seenPhones.add(phone);
        await prisma.contact.upsert({
          where: { phone },
          create: {
            phone, displayName: p.name, firmName: p.firm, confidence: 1,
            nameLocked: true, firmLocked: !!p.firm, mentions: 5,
          },
          update: { displayName: p.name, firmName: p.firm, nameLocked: true, firmLocked: !!p.firm },
        });
      }
    }
  }
  const n = await prisma.listing.count({ where: { dedupeKey: { startsWith: 'pub:seed-' } } });
  console.log(`Demo data ready: ${n} listings, ${seenPhones.size} realtors.`);
  console.log('Remove later with:  npx ts-node --transpile-only src/scripts/seed-demo-listings.ts --clean');
  await app.close();
}

main().catch((e) => { console.error(e); process.exit(1); });