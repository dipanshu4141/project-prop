/**
 * Directory resolution: name/firm evidence per phone → one display value.
 * Pure — shared by the live service and the export check script.
 */
import { ContactStrength, nameKey } from './contact-parser';

export const STRENGTH_WEIGHT: Partial<Record<ContactStrength | 'SENDER', number>> = {
  PAIRED: 3, NEXT: 3, SENDER: 2, SHARED: 1, CARRIED: 1,
};

export interface Evidence {
  value: string;      // display form
  key: string;        // nameKey / firm key
  weight: number;     // summed strength weights (one add per distinct message)
  posts: number;      // distinct messages
  lastSeenAt: Date;
}

export interface Resolved {
  value: string | null;
  shared: boolean;    // two+ people genuinely use this number (office / rotating line)
  confidence: number; // 0..1 share of the winning cluster
  candidates: { value: string; score: number }[];
}

const HALF_LIFE_DAYS = 90;
const MIN_SCORE = 2.5;  // one recent explicit "Name – phone" pairing is enough
const MIN_SHARE = 0.6;
const SHARED_SHARE = 0.25;

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Same person, different spelling/length: "Farhan" ~ "Farhan Machhiwala" ~ "Farhan Macchiwala". */
export function sameName(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = a.split(' '), tb = b.split(' ');
  const [s, l] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (s.every((t, i) => t === l[i] || (t.length >= 5 && lev(t, l[i]) <= 1))) return true; // prefix of tokens
  return a.length >= 6 && b.length >= 6 && lev(a, b) <= 2;
}

function decay(e: Evidence, now: number): number {
  const ageDays = Math.max(0, (now - e.lastSeenAt.getTime()) / 86_400_000);
  return e.weight * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

export function resolveEvidence(evidence: Evidence[], opts: { firm?: boolean; now?: number } = {}): Resolved {
  const now = opts.now ?? Date.now();
  const items = evidence
    .map((e) => ({ e, w: decay(e, now) }))
    .filter((x) => x.w > 0.05)
    .sort((a, b) => b.w - a.w);

  const clusters: { head: string; score: number; posts: number; variants: { e: Evidence; w: number }[] }[] = [];
  for (const it of items) {
    const key = opts.firm ? it.e.key : nameKey(it.e.value);
    const c = clusters.find((x) => (opts.firm ? x.head === key : sameName(x.head, key)));
    if (c) { c.score += it.w; c.posts += it.e.posts; c.variants.push(it); }
    else clusters.push({ head: key, score: it.w, posts: it.e.posts, variants: [it] });
  }
  clusters.sort((a, b) => b.score - a.score);

  const total = clusters.reduce((s, c) => s + c.score, 0);
  const candidates = clusters.slice(0, 5).map((c) => ({ value: pickVariant(c.variants), score: Math.round(c.score * 10) / 10 }));
  if (!clusters.length || total === 0) return { value: null, shared: false, confidence: 0, candidates };

  const [top, second] = clusters;
  const confidence = top.score / total;
  const shared = !opts.firm && !!second && second.score >= SHARED_SHARE * total && second.posts >= 2 && top.posts >= 2;
  const value = !shared && top.score >= (opts.firm ? 1 : MIN_SCORE) && confidence >= MIN_SHARE ? pickVariant(top.variants) : null;
  return { value, shared, confidence: Math.round(confidence * 100) / 100, candidates };
}

/** Most-used spelling; a fuller name wins when it carries ≥30% of the cluster. */
function pickVariant(vs: { e: Evidence; w: number }[]): string {
  const total = vs.reduce((s, v) => s + v.w, 0);
  const sorted = [...vs].sort((a, b) => b.w - a.w);
  const full = sorted
    .filter((v) => v.w >= 0.3 * total)
    .sort((a, b) => b.e.value.split(' ').length - a.e.value.split(' ').length || b.w - a.w)[0];
  return (full ?? sorted[0]).e.value;
}
