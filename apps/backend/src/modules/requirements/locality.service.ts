import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

export type AreaEntry = { name: string; aliases: string[]; city: string };
export type AreaIndex = {
  byKey: Map<string, AreaEntry>;   // cleaned name/alias → area
  byBase: Map<string, string[]>;   // first word → area names sharing it (e.g. andheri → Andheri East, Andheri West)
};

const CACHE_MS = 10 * 60 * 1000;
const CITY_SUFFIX = /\s+(thane|pune|bangalore|bengaluru|delhi|gurgaon|gurugram|noida|hyderabad)$/;

/** "Andheri (W), Mumbai" → "andheri west". */
export function cleanLocality(raw: string): string {
  let s = String(raw ?? '')
    .toLowerCase()
    .replace(/[().,/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bw\b/g, 'west')
    .replace(/\be\b/g, 'east');
  if (s.endsWith(' mumbai') && !s.endsWith('navi mumbai')) s = s.slice(0, -7).trim();
  const stripped = s.replace(CITY_SUFFIX, '').trim();
  if (stripped) s = stripped;
  return s;
}

export function titleCase(s: string): string {
  return s
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** Comparison key — resolves aliases through the Area table. */
export function localityKey(raw: string, idx: AreaIndex): string {
  const k = cleanLocality(raw);
  const a = idx.byKey.get(k);
  return a ? cleanLocality(a.name) : k;
}

/** Display form stored on requirements. */
export function canonicalLocality(raw: string, idx: AreaIndex): string {
  const k = cleanLocality(raw);
  const a = idx.byKey.get(k);
  return a ? a.name : titleCase(k);
}

/** First word, used for "nearby" (Andheri West ↔ Andheri East). */
export function localityBase(key: string): string | null {
  const first = key.split(' ')[0];
  return first && first.length >= 4 ? first : null;
}

@Injectable()
export class LocalityService {
  private cache: { index: AreaIndex; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async index(): Promise<AreaIndex> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.index;

    const areas = await this.prisma.area.findMany({ select: { name: true, aliases: true, city: true } });
    const byKey = new Map<string, AreaEntry>();
    const byBase = new Map<string, string[]>();

    for (const a of areas) {
      const entry: AreaEntry = { name: a.name, aliases: a.aliases ?? [], city: a.city };
      for (const v of [a.name, ...entry.aliases]) {
        const k = cleanLocality(v);
        if (k) byKey.set(k, entry);
      }
      const base = localityBase(cleanLocality(a.name));
      if (base) byBase.set(base, [...(byBase.get(base) ?? []), a.name]);
    }

    const index = { byKey, byBase };
    this.cache = { index, at: Date.now() };
    return index;
  }

  /** De-duplicated canonical names, for storing on a requirement. */
  async normalizeList(raws: string[]): Promise<string[]> {
    const idx = await this.index();
    const out = new Map<string, string>();
    for (const r of raws ?? []) {
      if (!r || !String(r).trim()) continue;
      const k = localityKey(r, idx);
      if (k && !out.has(k)) out.set(k, canonicalLocality(r, idx));
    }
    return [...out.values()];
  }

  /** City of the first locality that resolves to a known Area (powers the region filter). */
  cityFor(localities: string[], idx: AreaIndex): string | null {
    for (const l of localities) {
      const a = idx.byKey.get(cleanLocality(l));
      if (a?.city) return a.city;
    }
    return null;
  }

  /** Spellings a stored value might use: raw, canonical, aliases, W/E short forms. */
  variantsFor(raw: string, idx: AreaIndex): string[] {
    const k = cleanLocality(raw);
    const out = new Set<string>();
    const add = (s?: string | null) => { if (s && s.trim()) out.add(s.trim()); };

    add(raw);
    add(k);
    add(titleCase(k));
    const a = idx.byKey.get(k);
    if (a) { add(a.name); a.aliases.forEach(add); }

    const canon = a ? a.name : titleCase(k);
    const m = canon.match(/^(.*)\s(West|East)$/i);
    if (m) {
      const d = m[2][0].toUpperCase();
      add(`${m[1]} ${d}`);
      add(`${m[1]} (${d})`);
    }
    return [...out];
  }

  /** Other known areas sharing the first word (Andheri West → Andheri East). */
  siblingsFor(raw: string, idx: AreaIndex): string[] {
    const base = localityBase(localityKey(raw, idx));
    return base ? idx.byBase.get(base) ?? [] : [];
  }
}