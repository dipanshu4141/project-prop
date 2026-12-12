/**
 * Seed a fresh DB from a WhatsApp "Export chat" .txt — runs every message through the real
 * pipeline (pre-classifier → AI cache / Gemini → catalog → contact directory → matching).
 *
 *   cd apps/backend
 *   npx ts-node --transpile-only src/scripts/import-whatsapp-export.ts ~/Downloads/chat.txt --days 14          # dry run: counts + cost
 *   npx ts-node --transpile-only src/scripts/import-whatsapp-export.ts ~/Downloads/chat.txt --days 14 --yes    # import
 *
 * Imported groups are PUBLIC (their listings are visible to every workspace). Each identical text is
 * processed once, at its last-seen time. Re-running is safe: done messages are skipped, AI results are cached.
 * Run it while the backend is stopped, or with the backend running — either is fine.
 */
import 'dotenv/config';
process.env.RUN_WORKER = 'false'; // no WhatsApp sessions, no crons in this process

import { createHash } from 'crypto';
import { basename } from 'path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../core/prisma/prisma.service';
import { IngestionService } from '../modules/ingestion/ingestion.service';
import { readExport } from './export-reader';
import { last10, toPersonName } from '../modules/contacts/contact-parser';

const USD_PER_AI_CALL = 0.0003; // Gemini 2.5 Flash-Lite, ~1.5k in / ~300 out tokens, generous
const INR_PER_USD = 88;
const CONCURRENCY = 3;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const daysArg = args.indexOf('--days');
  const days = daysArg >= 0 ? Number(args[daysArg + 1]) : 0;
  const go = args.includes('--yes');
  if (!file) {
    console.error('Usage: import-whatsapp-export.ts <export.txt> [--days N] [--yes]');
    process.exit(1);
  }

  const { messages } = readExport(file);
  if (messages.length === 0) throw new Error('No messages found — is this a WhatsApp export .txt?');
  const newest = messages.reduce((m, x) => (x.at > m ? x.at : m), messages[0].at);
  const from = days > 0 ? new Date(newest.getTime() - days * 86_400_000) : new Date(0);

  // One entry per distinct text, at its last sighting.
  const byText = new Map<string, { text: string; at: Date; sender: string }>();
  for (const m of messages) {
    if (m.at < from) continue;
    const prev = byText.get(m.text);
    if (!prev || m.at > prev.at) byText.set(m.text, { text: m.text, at: m.at, sender: m.sender });
  }
  const items = [...byText.values()].sort((a, b) => a.at.getTime() - b.at.getTime());

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const ingestion = app.get(IngestionService) as any;

  const cached = new Set(
    (await prisma.globalMessageCache.findMany({
      where: { hash: { in: items.map((i) => sha256(i.text)) } },
      select: { hash: true },
    })).map((r) => r.hash),
  );
  const aiCalls = items.filter((i) => !cached.has(sha256(i.text))).length;
  const usd = aiCalls * USD_PER_AI_CALL;

  console.log(`${messages.length} messages in export, newest ${newest.toISOString().slice(0, 10)}`);
  console.log(`${items.length} distinct texts${days > 0 ? ` in the last ${days} days` : ''}`);
  console.log(`≈ ${aiCalls} AI calls (upper bound — noise is filtered before AI) ≈ $${usd.toFixed(2)} ≈ ₹${Math.ceil(usd * INR_PER_USD)}`);
  if (!go) {
    console.log('\nDry run. Add --yes to import.');
    await app.close();
    return;
  }

  // A PUBLIC pseudo number + group for this export (inactive: no WhatsApp session is ever started for it).
  const groupName = basename(file).replace(/\.txt$/i, '').replace(/^WhatsApp Chat with /i, '') || 'Imported group';
  const groupJid = `import-${sha256(groupName).slice(0, 12)}@g.us`;
  const phone = await prisma.ingestionPhone.upsert({
    where: { phone: 'import' },
    create: { phone: 'import', displayName: 'Chat export import', sessionPath: 'import', active: false, purpose: 'PUBLIC' },
    update: {},
  });
  await prisma.ingestionGroup.upsert({
    where: { groupJid_ingestionPhoneId: { groupJid, ingestionPhoneId: phone.id } },
    create: { groupJid, groupName, ingestionPhoneId: phone.id },
    update: {},
  });

  let done = 0;
  let skipped = 0;
  let failed = 0;
  const started = Date.now();
  let next = 0;

  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      const it = items[i];
      try {
        // Export senders are either a number ("+91 98200 12345") or a name saved in the exporter's phone.
        const senderPhone = last10(it.sender);
        const msg = await prisma.message.upsert({
          where: { messageKey: `${groupJid}:${sha256(it.text)}` },
          create: {
            messageKey: `${groupJid}:${sha256(it.text)}`,
            rawText: it.text,
            groupName,
            sender: senderPhone ? `91${senderPhone}@s.whatsapp.net` : null,
            senderPhone,
            senderName: senderPhone ? null : toPersonName(it.sender),
            receivedAt: it.at,
          },
          update: {},
          select: { id: true, processedAt: true },
        });
        if (msg.processedAt) { skipped++; continue; }
        await ingestion.processMessage(msg.id);
        done++;
      } catch (e: any) {
        failed++;
        if (failed <= 10) console.error(`  failed: ${e?.message}`);
      }
      const n = done + skipped + failed;
      if (n % 200 === 0) {
        const rate = n / ((Date.now() - started) / 1000);
        console.log(`  ${n}/${items.length} · ${rate.toFixed(1)}/s · ~${Math.ceil((items.length - n) / rate / 60)} min left`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const [listings, requirements, contacts, named] = await Promise.all([
    prisma.listing.count(),
    prisma.requirement.count(),
    prisma.contact.count(),
    prisma.contact.count({ where: { displayName: { not: null } } }),
  ]);
  console.log(`\nDone: ${done} processed, ${skipped} already done, ${failed} failed`);
  console.log(`Catalog: ${listings} listings, ${requirements} requirements · Directory: ${contacts} numbers, ${named} named`);
  console.log('Start the backend (worker) — it re-labels older rows with the final names within a few minutes.');
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
