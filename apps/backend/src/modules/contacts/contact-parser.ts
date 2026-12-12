/**
 * Deterministic contact extraction for WhatsApp property posts.
 * Phones are the identity (last 10 digits). Names are evidence attached to phones, never an entity.
 * Pure functions only — no DB, no AI. Covered by scripts/contacts-check.ts against a real group export.
 */

export type ContactStrength =
  | 'PAIRED'   // "Raj Pawar - 9819566289"            (name + exactly this phone on one line)
  | 'NEXT'     // "Raj Pawar" line, then "9819566289"  (name line directly before a single phone)
  | 'SHARED'   // "Farhan 7977677973/9892052390"       (one name, several phones on one line)
  | 'CARRIED'  // name carried onto following phone-only lines
  | 'OFFICE'   // "Office: 9372518037"                 (role line — never gets a person name)
  | 'NONE'     // phone with no name nearby
  | 'SENDER';  // the WhatsApp sender's own number (message had no number in its text)

export interface PostContact {
  phone: string;
  name: string | null;
  strength: ContactStrength;
}

export interface ParsedContacts {
  contacts: PostContact[]; // in order of appearance, unique by phone
  firm: string | null;
}

import { VOCAB_STOP } from './contact-vocab.generated';

/* ── phone ─────────────────────────────────────────────────── */

// Optional +91 / 91 / 0, then a 6–9 leading mobile with any single space/dash/dot grouping.
const PHONE = /(?<![\d+])(\+?\s?91[\s\-]*|0)?([6-9](?:[\s\-. ]{0,2}\d){9})(?!\d)/g;

export function last10(raw: string | null | undefined): string | null {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  const t = d.slice(-10);
  return /^[6-9]\d{9}$/.test(t) ? t : null;
}

/** Sender JID → phone. LID JIDs (@lid) carry no phone and return null. */
export function phoneFromJid(jid: string | null | undefined): string | null {
  if (!jid || !jid.endsWith('@s.whatsapp.net')) return null;
  const n = jid.split('@')[0].split(':')[0];
  return /^91[6-9]\d{9}$/.test(n) ? n.slice(2) : null;   // Indian numbers only
}

function phonesIn(line: string): { start: number; end: number; phone: string }[] {
  const out: { start: number; end: number; phone: string }[] = [];
  for (const m of line.matchAll(PHONE)) {
    const digits = m[2].replace(/\D/g, '');
    if (digits.length === 10) out.push({ start: m.index!, end: m.index! + m[0].length, phone: digits });
  }
  return out;
}

/* ── text cleanup ──────────────────────────────────────────── */

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{200E}\u{200F}\u{202A}-\u{202E}\u{2060}\u{2066}-\u{2069}\u{20E3}]/gu;
const MEDIA = /(image|video|audio|document|sticker|GIF) omitted|<attached:[^>]*>/gi;

function norm(line: string): string {
  return line.normalize('NFKC').replace(MEDIA, '').replace(EMOJI, ' ');
}

/** Punctuation-only cleanup — used for firm detection (keeps words like "by", "key"). */
function punct(s: string): string {
  return s
    .replace(/[*_~`>•●▪◆■□|/\\=:;,()[\]{}"“”‘’!?#@+━─▬〰ஜ۩۞]/g, ' ')
    .replace(/[–—]+/g, ' ')
    .replace(/\s-\s|^-|-$/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+|\S+\.(com|in|net|org|io|co)\b\S*|\S*\d{3,}\S*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.\-]+|[\s.\-]+$/g, '');
}

const LABEL =
  /\b(call(s|ing)?|contacts?|contect|cont|mob(ile)?|mo|ph(one)?|tel|whats\s?app|wa|w\/a|office|off|for|more|details?|deatils|information|info|inspection|site|visit|regards|thanks|thank you|reach|us|me|on|at|mr|mrs|ms|miss|sir|ji|dr|shri|smt|and|or|number|no|pls|please|dm|via|only|direct|any|time|anytime|with|keys?|by|name|agent|broker\s?name)\b\.?/gi;

/** Full cleanup — used for person-name detection. */
function clean(s: string): string {
  return punct(s.replace(/[–—\-]+/g, ' ')).replace(LABEL, ' ').replace(/\s+/g, ' ').trim().replace(/^[\s.]+|[\s.]+$/g, '');
}

const FIRM =
  /\b(propert(y|ies|ys|ise)|proparties|propertie|realt(y|ty|ors?|ies)|reality|realitty|real\s?estate|estates?|consult\w*|agenc(y|ies)|associates?|assosiates|housing|homes?|infra\w*|developers?|builders?|group|solutions?|enterprises?|brokers|arranger|services?|corporation|ventures?|ltd|llp|pvt|& ?co)\b/i;

export function looksLikeFirm(s: string | null | undefined): boolean {
  return !!s && FIRM.test(s);
}

const STOP = new Set(
  `bhk rk rent sale flat flats furnished semi unfurnished fully parking car cars possession immediate immediately allowed allow allows
  bachelor bachelors family families deposit price asking negotiable nego slightly final carpet sqft sq ft floor building tower west east
  north south road rd lane nagar station metro near opp opposite available lock key client clients profile mandatory required notice prior
  hours hour cr crore lac lakh lakhs k lease commercial shop office residential society complex apartment apartments villa bungalow plot
  location area size budget requirement urgent need needed wanted looking per month brokerage owner direct property properties new resale
  ready under construction balcony view sea garden gym pool lift security amenities cast caste welcome all only veg nonveg non working couple
  girls boys students company heavy pg room rooms hall kitchen bath bathroom bedroom bed deal deals code id prop inventory option options
  mumbai andheri bandra juhu khar santacruz powai goregaon malad borivali kandivali versova lokhandwala oshiwara jogeshwari dahisar thane navi
  vile parle mira worli dadar colaba marine drive chembur ghatkopar mulund vikhroli sion wadala kurla bkc lower parel prabhadevi mahim matunga irla
  kindly msg message single female male occupancy competitive pricing scope negotiation ideal offices startups professionals clean peaceful
  premium bookings out right outright not less than that this the great gratitude luxurious luxury sole mandate expat quality viewing viewings
  facing newly renovated spacious best hai ka ki ke se aur nahi chahiye today tomorrow morning evening pm am hrs hr days day week months year
  years madam team sale investment investor details facilitie facilities rental
  source type whatspp watsapp watsap whatsap plz detials deatails deatils send share listing listings photo photos video videos`.split(/\s+/),
);

function smartCase(s: string): string {
  return s
    .split(' ')
    .map((w) => (w.length <= 2 || (w.length === 3 && w === w.toUpperCase() && /[A-Z]{3}/.test(w) && !/[AEIOU]/.test(w))
      ? w.toUpperCase()
      : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

/** A cleaned segment → display person name, or null if it isn't one. */
export function toPersonName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = clean(norm(raw));
  if (!s || looksLikeFirm(s)) return null;
  const toks = s.split(' ').filter(Boolean);
  if (toks.length < 1 || toks.length > 4) return null;
  for (const t of toks) {
    if (!/^[A-Za-z][A-Za-z.']*$/.test(t)) return null;
    const lw = t.toLowerCase().replace(/\.$/, '');
    if (STOP.has(lw) || VOCAB_STOP.has(lw)) return null;
  }
  if (Math.max(...toks.map((t) => t.replace(/\./g, '').length)) < 3) return null;
  return toks.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

/** Words that mean the line is a heading ("Rental Properties", "Property Details"), not a firm. */
const NOT_FIRM =
  /\b(details?|available|availability|rentals?|renat|sale|resale|rent|requirements?|purchase|outright|lease|pre-?leas\w*|list|listings?|hot|urgent|bhk|apartments?|flats?|highlights|photos|videos|specialization|trusted|partner|commercial|residential|exclusive|wanted|needed)\b/i;
const FIRM_LEAD = /^(?:(?:please|pls|kindly)\s+)?(?:(?:connect|contact|call|reach|regards|from|by|team|firm\s+name|company(?:\s+name)?|for\s+more\s+details?|for\s+details?)\s+(?:us\s+)?(?:with|to|at)?\s*)+/i;
const FIRM_TAIL = /\s+(?:on|at|for\s+more\b.*|for\s+details?\b.*)$/i;

export function toFirmName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = punct(norm(raw)).replace(FIRM_LEAD, '').replace(FIRM_TAIL, '').trim();
  if (!s || !looksLikeFirm(s) || NOT_FIRM.test(s) || s.split(' ').length > 6) return null;
  if (s === s.toUpperCase() || s === s.toLowerCase()) return smartCase(s);
  return s.split(' ').map((w) => (w.length > 2 && /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

/** Comparison key for a name: lowercase letters and single spaces. */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
}

/* ── parser ────────────────────────────────────────────────── */

const RANK: Record<ContactStrength, number> = { PAIRED: 5, NEXT: 4, SHARED: 3, CARRIED: 2, SENDER: 2, OFFICE: 1, NONE: 0 };

export function parseContacts(text: string): ParsedContacts {
  const found: PostContact[] = [];
  const firms = new Map<string, number>();
  const addFirm = (f: string | null) => { if (f) firms.set(f, (firms.get(f) ?? 0) + 1); };

  let pending: string | null = null; // name-only line just seen
  let pendingAge = 9;                // non-empty lines since it
  let lastName: string | null = null;
  let inRun = false;                 // previous non-empty line had phones

  for (const original of String(text ?? '').split('\n')) {
    const line = norm(original);
    if (!line.trim()) continue;
    const ps = phonesIn(line);

    if (ps.length === 0) {
      const firm = toFirmName(line);
      if (firm) { addFirm(firm); if (pending) pendingAge++; inRun = false; continue; }
      const n = toPersonName(line);
      if (n) { pending = n; pendingAge = 0; }
      else if (clean(line)) pendingAge++;
      inRun = false;
      continue;
    }

    // Segments around the phones: s0 p1 s1 p2 … pn sn
    const raws: string[] = [];
    let cursor = 0;
    for (const p of ps) { raws.push(line.slice(cursor, p.start)); cursor = p.end; }
    raws.push(line.slice(cursor));
    raws.forEach((r) => addFirm(toFirmName(r)));
    const office = raws.map((r) => /\b(office|off|landline)\b/i.test(r));
    const names = raws.map((r) => toPersonName(r));

    let lineOut: PostContact[];
    if (names[0] || names.slice(1, ps.length).some(Boolean)) {
      // Names precede phones: "Raj 98… / Amit 97…"
      let cur: string | null = null;
      lineOut = ps.map((p, i) => {
        if (names[i]) { cur = names[i]; return { phone: p.phone, name: cur, strength: 'PAIRED' as ContactStrength }; }
        return { phone: p.phone, name: cur, strength: (cur ? 'SHARED' : 'NONE') as ContactStrength };
      });
    } else if (names.slice(1).some(Boolean)) {
      // Names follow phones: "98… – Vikas"
      lineOut = ps.map((p, i) => ({ phone: p.phone, name: names[i + 1], strength: (names[i + 1] ? 'PAIRED' : 'NONE') as ContactStrength }));
    } else {
      lineOut = ps.map((p) => ({ phone: p.phone, name: null, strength: 'NONE' as ContactStrength }));
    }

    // One name over several phones on the same line is weaker evidence.
    const perName = new Map<string, number>();
    lineOut.forEach((c) => c.name && perName.set(c.name, (perName.get(c.name) ?? 0) + 1));

    lineOut = lineOut.map((c, i) => {
      if (office[i]) return { phone: c.phone, name: null, strength: 'OFFICE' };
      if (c.name) return { ...c, strength: c.strength === 'PAIRED' && perName.get(c.name)! > 1 ? 'SHARED' : c.strength };
      const freshPending = pending && pendingAge <= 1 && !inRun;
      if (freshPending) return { phone: c.phone, name: pending, strength: ps.length === 1 ? 'NEXT' : 'SHARED' };
      if (inRun && lastName) return { phone: c.phone, name: lastName, strength: 'CARRIED' };
      return c;
    });

    for (const c of lineOut) {
      found.push(c);
      if (c.name) lastName = c.name;
    }
    inRun = true;
    pending = null;
    pendingAge = 9;
  }

  // Unique by phone, keeping the strongest evidence; order of first appearance.
  const best = new Map<string, PostContact>();
  for (const c of found) {
    const prev = best.get(c.phone);
    if (!prev || RANK[c.strength] > RANK[prev.strength]) best.set(c.phone, c);
  }
  const order = [...new Set(found.map((c) => c.phone))];

  let firm: string | null = null;
  let top = 0;
  for (const [f, n] of firms) if (n >= top) { firm = f; top = n; } // ties → later (closer to the signature)

  return { contacts: order.map((p) => best.get(p)!), firm };
}
