/**
 * Parser regression test — runs the real noise filter + Gemini parser on known
 * messages and prints a scorecard. No database writes. Rerun after any prompt change.
 *
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/parse-test.ts
 *   (or: npx tsx src/scripts/parse-test.ts)
 */
import 'dotenv/config';
import { AiParserService } from '../ai/property-parser/ai-parser/ai-parser.service';
import { PreClassifierService } from '../modules/messages/pre-classifier.service';

type Intent = 'LISTING' | 'REQUIREMENT' | 'MIXED' | 'NOISE';
type Case = {
  text: string;
  intent: Intent;
  requirements?: number;
  properties?: number;
  chain?: string;
  txn?: string;
  budget?: [number | null, number]; // [min, max] in rupees, checked on the first requirement
};

const CASES: Case[] = [
  { text: '2bhk semi furnished flat available for rent in Andheri West, 45k, direct owner, no brokerage. 9820011122', intent: 'LISTING', txn: 'RENT' },
  { text: 'Required 2bhk rent in Powai, budget 40-45k for family, urgent. 9930011122', intent: 'REQUIREMENT', requirements: 1, budget: [40000, 45000] },
  { text: '3bhk flat sale Malad West, 2cr, vastu compliant, direct client call me 9819011122', intent: 'LISTING', txn: 'SALE' },
  { text: 'Good morning group 🙏 have a great day ahead', intent: 'NOISE' },
  { text: 'Client looking for 1bhk rent Kandivali east, budget 18-20k, bachelors allowed. Same client also needs 2bhk rent Borivali, budget 25k for his brother. 9867011122', intent: 'REQUIREMENT', requirements: 2 },
  { text: 'PG for boys Goregaon east, triple sharing, 8k per bed all inclusive, food available. 9004011122', intent: 'LISTING', txn: 'PG' },
  { text: '2bhk Kharghar interest free deposit scheme, 15 lakh deposit, 5k maintenance only, direct owner. 9270011122', intent: 'LISTING', txn: 'HEAVY_DEPOSIT' },
  { text: '2000 sqft office space Vashi on lease, 15 yr agreement, direct inventory. Rent 2.5L/month 9819122233', intent: 'LISTING', txn: 'LEASE', chain: 'DIRECT' },
  { text: 'Required 2bhk rent Andheri West for family, budget 1.50k, possession immediate. 9820098765', intent: 'REQUIREMENT', requirements: 1, budget: [null, 150000] },
  { text: '1bhk rent Kandivali west, 60to65k budget, bachelors ok, need urgently for client. 9004098765', intent: 'REQUIREMENT', requirements: 1, budget: [60000, 65000] },
  { text: '3bhk sale Powai 1.8cr ready to move, +1 deal welcome, direct client call me only 9819076543', intent: 'LISTING', chain: 'PLUS_ONE', txn: 'SALE' },
  { text: '1bhk rent Vikhroli 18k, no +1, only direct deals please 9930076543', intent: 'LISTING', chain: 'NO_PLUS_ONE' },
  { text: 'Congratulations Mehta Associates on 10 years in business! 🎉 Proud of the team', intent: 'NOISE' },
  { text: 'Office space BKC 5000 sqft, rent 5L per month, side by side deal ok, 9819065432', intent: 'LISTING', chain: 'PLUS_ONE' },
  { text: '2bhk available Thane west 25k rent negotiable. Also looking for 3bhk sale Kalyan for another client, budget 75-80L, urgent. 9930054321', intent: 'MIXED', properties: 1, requirements: 1 },
  { text: 'Documents required for site visit tomorrow, please carry Aadhar and PAN card copies for verification. 9819043210', intent: 'NOISE' },
  { text: 'Need 2bhk flat on rent in Andheri West for family, budget around 1.5 lakh, immediate possession. 9820098765', intent: 'REQUIREMENT', requirements: 1, budget: [null, 150000] },
  { text: '2bhk available Bandra West 85k, genuine client plz contact 9820011122', intent: 'LISTING' },
  { text: '1.5bhk flat available Mulund west, 55k rent, semi furnished, no pets, working professionals only. Direct owner 9930010987', intent: 'LISTING', txn: 'RENT' },
  { text: 'Shop for sale Dadar TT circle, 400 sqft, 1.2cr, high footfall, if you have any client contact me 9819009876', intent: 'LISTING', txn: 'SALE' },
  // Chain-policy precedence
  { text: '2bhk Bandra West 90k rent, direct deals only 9820033344', intent: 'LISTING', chain: 'NO_PLUS_ONE' },
  { text: '3bhk Juhu 2.5L rent, direct inventory, +1 not allowed 9820044455', intent: 'LISTING', chain: 'NO_PLUS_ONE' },
  { text: '1bhk Andheri East 35k rent, direct owner 9820055566', intent: 'LISTING', chain: 'DIRECT' },
  { text: '2bhk Malad West 40k rent, direct client call me 9820066677', intent: 'LISTING', chain: 'UNKNOWN' },
];

const near = (got: number | null | undefined, want: number) =>
  got != null && Math.abs(got - want) / want <= 0.1;

async function main() {
  const parser = new AiParserService();
  const pre = new PreClassifierService();

  let intentPass = 0;
  let secondaryIssues = 0;

  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i];
    const notes: string[] = [];
    let got: string = 'NOISE';

    const pc = pre.classify(c.text);
    if (pc.skip) {
      got = 'NOISE';
    } else {
      const out = await parser.parseMessage(c.text);
      if (!out.success) {
        got = `ERROR:${out.reason}`;
      } else {
        const d = out.data;
        got = d.intent;

        if (c.requirements != null && d.requirements.length !== c.requirements) notes.push(`requirements ${d.requirements.length}≠${c.requirements}`);
        if (c.properties != null && d.properties.length !== c.properties) notes.push(`properties ${d.properties.length}≠${c.properties}`);
        if (c.chain && d.chainPolicy !== c.chain) notes.push(`chain ${d.chainPolicy}≠${c.chain}`);
        if (c.txn) {
          const t = d.properties[0]?.transactionType ?? d.requirements[0]?.transactionType;
          if (t !== c.txn) notes.push(`txn ${t ?? '—'}≠${c.txn}`);
        }
        if (c.budget) {
          const r = d.requirements[0];
          const [wantMin, wantMax] = c.budget;
          const gotMax = r?.budgetMax ?? r?.budgetMin;
          if (!near(gotMax, wantMax)) notes.push(`budgetMax ${gotMax ?? '—'}≉${wantMax}`);
          if (wantMin != null && !near(r?.budgetMin, wantMin)) notes.push(`budgetMin ${r?.budgetMin ?? '—'}≉${wantMin}`);
        }
      }
    }

    const ok = got === c.intent;
    if (ok) intentPass++;
    secondaryIssues += notes.length;

    console.log(
      `${String(i + 1).padStart(2)} ${ok ? '✓' : '✗'}  got ${got.padEnd(12)} want ${c.intent.padEnd(12)}` +
      (notes.length ? `  ⚠ ${notes.join('; ')}` : ''),
    );
    await new Promise((r) => setTimeout(r, 300)); // be gentle with Gemini rate limits
  }

  const passBar = Math.ceil(CASES.length * 0.9);
  console.log(`\nIntent: ${intentPass}/${CASES.length}  (pass bar: ${passBar})`);
  console.log(`Secondary issues: ${secondaryIssues}`);
  process.exit(intentPass >= passBar ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});