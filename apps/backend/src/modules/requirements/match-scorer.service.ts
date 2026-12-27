import { Prisma } from '@prisma/client';
import { AreaIndex, localityKey, localityBase } from './locality.service';

/* ── Shapes ── */
type Sym = '✓' | '✗' | '–';
type ScoreLine = { label: string; symbol: Sym; points: number; maxPoints: number; reason: string };
type MatchResult = { score: number; explain: ScoreLine[] };

const LISTING_SELECT = Prisma.validator<Prisma.ListingSelect>()({
  id: true,
  canonicalPropertyId: true,
  area: true,
  bhk: true,
  price: true,
  furnishing: true,
  tenantRestrictions: true,
  areaSqft: true,
  lastSeenAt: true,
  chainPolicy: true,
  transactionType: true,
  propertyCategory: true,
  availability: true,
});
type ScoreListing = Prisma.ListingGetPayload<{ select: typeof LISTING_SELECT }>;

const REQ_SELECT = Prisma.validator<Prisma.RequirementSelect>()({
  id: true,
  status: true,
  transactionType: true,
  propertyType: true,
  bhkMin: true,
  bhkMax: true,
  budgetMin: true,
  budgetMax: true,
  budgetConfidence: true,
  localities: true,
  furnishing: true,
  constraints: true,
  carpetMin: true,
  carpetMax: true,
  chainPolicy: true,
});
type ScoreReq = Prisma.RequirementGetPayload<{ select: typeof REQ_SELECT }>;

/** Used by the catalog matcher. */
export function scoreCatalogPair(req: any, listing: any, idx: AreaIndex): { score: number; explain: unknown[] } | null {
  return scoreMatch(req as ScoreReq, listing as ScoreListing, idx);
}

/* ================================================================
 * PURE SCORING — normalised to 0–100 over the factors that apply.
 * Missing data earns low neutral points ('–'), never a full pass.
 * Hard exclusions return null.
 * ================================================================ */

function line(label: string, symbol: Sym, points: number, maxPoints: number, reason: string): ScoreLine {
  return { label, symbol, points: Math.round(points), maxPoints, reason };
}

function inr(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(2).replace(/\.?0+$/, '')}L`;
  if (n >= 1_000) return `₹${Math.round(n / 1_000)}k`;
  return `₹${Math.round(n)}`;
}

function parseBhkNumber(bhk: string | null): number | null {
  if (!bhk) return null;
  if (/studio|rk/i.test(bhk)) return 0.5;
  const m = bhk.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

function scoreMatch(req: ScoreReq, l: ScoreListing, idx: AreaIndex): MatchResult | null {
  // if (req.chainPolicy === 'NO_PLUS_ONE' && l.chainPolicy !== 'DIRECT') return null;
  if (req.chainPolicy === 'NO_PLUS_ONE' && !['DIRECT', 'NO_PLUS_ONE'].includes(l.chainPolicy)) return null;
  if (!l.area) return null;

  if (req.transactionType !== l.transactionType) return null;
  if (l.propertyCategory && (req.propertyType === 'COMMERCIAL') !== (l.propertyCategory === 'COMMERCIAL')) return null; 

  const lines: ScoreLine[] = [];
  const commercial = req.propertyType === 'COMMERCIAL';

  // ── Locality (30) — hard: same locality, or nearby (same first word) ──
  const lKey = localityKey(l.area, idx);
  const reqKeys = req.localities.map((x) => localityKey(x, idx));
  if (reqKeys.includes(lKey)) {
    lines.push(line('Locality', '✓', 30, 30, `In ${l.area}`));
  } else {
    const lBase = localityBase(lKey);
    if (!lBase || !reqKeys.some((k) => localityBase(k) === lBase)) return null;
    lines.push(line('Locality', '✓', 15, 30, `Nearby: ${l.area}`));
  }

  // ── Budget (25) — paise on requirement, rupees on listing ──
  const bMin = req.budgetMin != null ? Number(req.budgetMin) / 100 : null;
  const bMax = req.budgetMax != null ? Number(req.budgetMax) / 100 : null;
  const price = l.price != null ? Number(l.price) : null;
  if (bMin == null && bMax == null) {
    lines.push(line('Budget', '–', 5, 25, 'Client budget not stated'));
  } else if (price == null || price <= 0) {
    lines.push(line('Budget', '–', 6, 25, 'Listing price not stated'));
  } else {
    const lo = bMin ?? bMax! * 0.6;
    const hi = bMax ?? bMin! * 1.25;
    if (price > hi * 1.3 || price < lo * 0.5) return null;
    const range = bMin != null && bMax != null && bMin !== bMax ? `${inr(bMin)}–${inr(bMax)}` : `budget ${inr(bMax ?? bMin!)}`;
    const unclear = req.budgetConfidence === 'LOW';
    if (price >= lo && price <= hi) {
      lines.push(line('Budget', '✓', unclear ? 20 : 25, 25, `${inr(price)} fits ${range}${unclear ? ' (budget unclear)' : ''}`));
    } else if (price >= lo * 0.85 && price <= hi * 1.15) {
      lines.push(line('Budget', '✓', 12, 25, `${inr(price)} slightly outside ${range}`));
    } else {
      lines.push(line('Budget', '✗', 0, 25, `${inr(price)} outside ${range}`));
    }
  }

  // ── BHK (20, residential only) — definite mismatch excludes ──
  if (!commercial) {
    const wants = req.bhkMin != null || req.bhkMax != null;
    const val = parseBhkNumber(l.bhk);
    if (!wants) {
      lines.push(line('BHK', '–', 4, 20, 'BHK not stated'));
    } else if (val == null) {
      lines.push(line('BHK', '–', 5, 20, 'Listing BHK unknown'));
    } else {
      const lo = req.bhkMin ?? req.bhkMax!;
      const hi = req.bhkMax ?? req.bhkMin!;
      if (val >= lo && val <= hi) lines.push(line('BHK', '✓', 20, 20, `${l.bhk} matches`));
      else if (val >= lo - 0.5 && val <= hi + 0.5) lines.push(line('BHK', '✓', 10, 20, `${l.bhk} is close`));
      else return null;
    }
  }

  // ── Carpet area (5 residential / 20 commercial) ──
  const carpetMax = commercial ? 20 : 5;
  if (req.carpetMin == null && req.carpetMax == null) {
    lines.push(line('Carpet area', '–', carpetMax * 0.2, carpetMax, 'Size not stated'));
  } else if (l.areaSqft == null) {
    lines.push(line('Carpet area', '–', carpetMax * 0.3, carpetMax, 'Listing size unknown'));
  } else {
    const lo = req.carpetMin ?? 0;
    const hi = req.carpetMax ?? Infinity;
    if (l.areaSqft >= lo && l.areaSqft <= hi) lines.push(line('Carpet area', '✓', carpetMax, carpetMax, `${l.areaSqft} sqft fits`));
    else if (l.areaSqft >= lo * 0.85 && l.areaSqft <= hi * 1.15) lines.push(line('Carpet area', '✓', carpetMax * 0.5, carpetMax, `${l.areaSqft} sqft is close`));
    else lines.push(line('Carpet area', '✗', 0, carpetMax, `${l.areaSqft} sqft outside range`));
  }

  // ── Furnishing (5) ──
  if (!req.furnishing) lines.push(line('Furnishing', '–', 2, 5, 'No furnishing preference'));
  else if (!l.furnishing) lines.push(line('Furnishing', '–', 2, 5, 'Listing furnishing unknown'));
  else if (req.furnishing === l.furnishing) lines.push(line('Furnishing', '✓', 5, 5, 'Furnishing matches'));
  else lines.push(line('Furnishing', '✗', 0, 5, 'Different furnishing'));

  // ── Pets (5) — only counted when the client has pets ──
  const hasPets = req.constraints.some((c) => /pet/i.test(c) && !/no\s*pet/i.test(c));
  if (hasPets) {
    if (l.tenantRestrictions.includes('NO_PETS')) lines.push(line('Pets', '✗', 0, 5, 'Listing does not allow pets'));
    else lines.push(line('Pets', '✓', 5, 5, 'No pet restriction listed'));
  }

  // ── Freshness (10) ──
  const days = (Date.now() - l.lastSeenAt.getTime()) / 86_400_000;
  if (days <= 1) lines.push(line('Freshness', '✓', 10, 10, 'Seen in the last day'));
  else if (days <= 3) lines.push(line('Freshness', '✓', 8, 10, 'Seen in the last 3 days'));
  else if (days <= 7) lines.push(line('Freshness', '✓', 5, 10, 'Seen this week'));
  else if (days <= 30) lines.push(line('Freshness', '✗', 2, 10, 'Not seen this week'));
  else lines.push(line('Freshness', '✗', 0, 10, 'Not seen in over a month'));

  // ── Chain policy (5) ──
  if (l.chainPolicy === 'DIRECT') lines.push(line('Chain', '✓', 5, 5, 'Direct inventory'));
  else if (l.chainPolicy === 'NO_PLUS_ONE') lines.push(line('Chain', '✓', 5, 5, 'No-chain listing'));
  else if (l.chainPolicy === 'PLUS_ONE') lines.push(line('Chain', '✓', 4, 5, 'Accepts +1 deals'));
  else lines.push(line('Chain', '–', 3, 5, 'Chain policy not stated'));

  const max = lines.reduce((s, x) => s + x.maxPoints, 0);
  const pts = lines.reduce((s, x) => s + x.points, 0);
  return { score: max > 0 ? Math.round((pts / max) * 100) : 0, explain: lines };
}