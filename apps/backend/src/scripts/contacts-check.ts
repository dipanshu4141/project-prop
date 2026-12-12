/**
 * Contact-parsing regression check. No DB, no AI.
 *   cd apps/backend && npx ts-node --transpile-only src/scripts/contacts-check.ts [~/Downloads/chat.txt]
 * Fixtures must pass (exit code 1 otherwise). With an export it also prints how well the directory resolves.
 */
import { readExport } from './export-reader';
import { parseContacts, nameKey } from '../modules/contacts/contact-parser';
import { resolveEvidence, Evidence, STRENGTH_WEIGHT } from '../modules/contacts/contact-resolve';
import { buildPeople, DirEntry } from '../modules/contacts/contact-view';

let failed = 0;
const ok = (cond: boolean, label: string) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) failed++; };
const now = new Date();

/* ── fixtures: real formats from the groups ── */
const newPost = parseContacts('*🦋 APERIRE CONSULTANTS 🦋*\nFor More Details And inspection Call 📞\n📲 *Nisha Dusija - 9820448183*\n📲 *Raj pawar - 9819566289*');
const oldPost = parseContacts('For More Details And inspection Call\n📞Nisha Dusija - 9820448183, 9819566289');
ok(newPost.contacts[1]?.name === 'Raj Pawar' && newPost.contacts[1]?.strength === 'PAIRED', 'new post pairs Raj Pawar with 9819566289');
ok(newPost.firm === 'Aperire Consultants', 'firm line detected');
ok(oldPost.contacts[1]?.strength === 'SHARED', 'old "Nisha – 98…, 98…" post is weak evidence');
const raj = resolveEvidence([
  { value: 'Nisha Dusija', key: 'nisha dusija', weight: 1, posts: 1, lastSeenAt: now },
  { value: 'Raj Pawar', key: 'raj pawar', weight: 3, posts: 1, lastSeenAt: now },
]);
ok(raj.value === 'Raj Pawar', 'directory: 9819566289 → Raj Pawar');
const dir = new Map<string, DirEntry>([
  ['9820448183', { phone: '9820448183', displayName: 'Nisha Dusija', firmName: null, sharedLine: false, nameLocked: false }],
  ['9819566289', { phone: '9819566289', displayName: raj.value, firmName: null, sharedLine: false, nameLocked: false }],
]);
const relabelled = buildPeople(oldPost.contacts, dir);
ok(relabelled.length === 2 && relabelled[1].name === 'Raj Pawar', 'old combined post re-labels to two people');

const farhan = parseContacts('*S P CONSULTANT*\n*FARHAN 7977677973/9892052390*');
ok(buildPeople(farhan.contacts, new Map()).length === 1 && farhan.firm === 'S P Consultant', 'one person with two numbers stays one person');
const office = parseContacts('*📞 Dharmesh Thakur - 9082412259*\n*📞Anamika: 9867958885*\n*📞 Office : 9372518037*');
ok(office.contacts[2]?.strength === 'OFFICE' && office.contacts[2]?.name === null, 'office number gets no person name');
const after = parseContacts('📞 *Vandana Real Estate*\n📲 9819992707 – Vikas\n📲 9819821792 – Vandana');
ok(after.contacts[0]?.name === 'Vikas' && after.firm === 'Vandana Real Estate', 'name written after the number');
const spaced = parseContacts('Mohit Rajput\n📱 99305 90120\nBalram-+91 76781 39086');
ok(spaced.contacts.map((c) => c.phone).join() === '9930590120,7678139086', 'spaced and +91 numbers → 10 digits');
const carried = parseContacts('*KHAN PROPERTIES*\n*ASLAM KHAN*\n*7977706353*\n*9768889720*');
ok(carried.contacts.every((c) => c.name === 'Aslam Khan') && carried.firm === 'Khan Properties', 'name carried over number-only lines');
const twoPeople = parseContacts('Ramdas\n9594833454\n9594833615\nGanesh\n  9594830845');
ok(twoPeople.contacts.map((c) => c.name).join() === 'Ramdas,Ramdas,Ganesh', 'second name line starts a new person');
const fancy = parseContacts('𝙍𝙖𝙠𝙚𝙨𝙝= 7208914077, 9594712652');
ok(fancy.contacts[0]?.name === 'Rakesh', 'styled unicode letters normalised');
const noise = parseContacts('Andheri West\nRENT 75K\n9833503835');
ok(noise.contacts[0]?.name === null, 'locality line is not a name');
const shared = resolveEvidence([
  { value: 'Aditi', key: 'aditi', weight: 60, posts: 20, lastSeenAt: now },
  { value: 'Komal', key: 'komal', weight: 45, posts: 15, lastSeenAt: now },
]);
ok(shared.shared && shared.value === null, 'rotating office line detected as shared');
const spelling = resolveEvidence([
  { value: 'Farhan Machhiwala', key: 'farhan machhiwala', weight: 30, posts: 10, lastSeenAt: now },
  { value: 'Farhan Macchiwala', key: 'farhan macchiwala', weight: 15, posts: 5, lastSeenAt: now },
  { value: 'Farhan', key: 'farhan', weight: 8, posts: 8, lastSeenAt: now },
]);
ok(spelling.value === 'Farhan Machhiwala' && !spelling.shared, 'spelling variants merge into one name');

/* ── corpus stats ── */
const file = process.argv[2];
if (file) {
  const { messages } = readExport(file);
  const seen = new Set<string>();
  const names = new Map<string, Map<string, Evidence>>();
  let parsed = 0, mentions = 0, named = 0;
  const t0 = Date.now();
  for (const m of messages) {
    if (seen.has(m.text) || !/\d{5}/.test(m.text)) continue;
    seen.add(m.text);
    parsed++;
    for (const c of parseContacts(m.text).contacts) {
      mentions++;
      const w = STRENGTH_WEIGHT[c.strength];
      if (!c.name || !w) continue;
      named++;
      const key = nameKey(c.name);
      const per = names.get(c.phone) ?? new Map<string, Evidence>();
      names.set(c.phone, per);
      const e = per.get(key);
      if (e) { e.weight += w; e.posts++; if (m.at > e.lastSeenAt) e.lastSeenAt = m.at; }
      else per.set(key, { value: c.name, key, weight: w, posts: 1, lastSeenAt: m.at });
    }
  }
  const last = messages[messages.length - 1]?.at.getTime() ?? Date.now();
  let resolved = 0, sharedLines = 0;
  for (const per of names.values()) {
    const r = resolveEvidence([...per.values()], { now: last });
    if (r.value) resolved++; else if (r.shared) sharedLines++;
  }
  console.log(`\n${messages.length} messages, ${parsed} unique with numbers, parsed in ${Date.now() - t0} ms`);
  console.log(`${mentions} number mentions, ${((100 * named) / Math.max(mentions, 1)).toFixed(1)}% with a name`);
  console.log(`${names.size} numbers with name evidence → ${resolved} resolved, ${sharedLines} shared lines, ${names.size - resolved - sharedLines} left for admin/more posts`);
}

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nAll contact checks passed');

