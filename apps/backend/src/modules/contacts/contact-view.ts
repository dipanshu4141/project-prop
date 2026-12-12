/** Turning a post's contacts + the directory into what screens show. Pure. */
import { PostContact, nameKey } from './contact-parser';

export interface DirEntry {
  phone: string;
  displayName: string | null;
  firmName: string | null;
  sharedLine: boolean;
  nameLocked: boolean;
}

export interface Person {
  name: string | null;
  phones: string[];
  role: 'OFFICE' | 'SHARED_LINE' | null;
  firm: string | null;
}

/**
 * Name shown for each phone:
 *  1. a name an admin locked in the directory
 *  2. the name this post explicitly pairs with the number ("Raj – 98…")
 *  3. the directory's resolved name (fixes weak/combined posts like "Nisha 98…, 98…")
 *  4. whatever weak name the post had
 * Consecutive numbers ending up with the same name/role become one person.
 */
export function buildPeople(post: PostContact[], dir: Map<string, DirEntry>): Person[] {
  const people: Person[] = [];
  for (const c of post) {
    const d = dir.get(c.phone);
    const explicit = (c.strength === 'PAIRED' || c.strength === 'NEXT') && c.name;
    const name =
      d?.nameLocked && d.displayName ? d.displayName
      : explicit ? c.name
      : d?.displayName ?? (c.strength === 'OFFICE' ? null : c.name) ?? null;
    const role: Person['role'] = c.strength === 'OFFICE' ? 'OFFICE' : d?.sharedLine ? 'SHARED_LINE' : null;
    const prev = people[people.length - 1];
    if (prev && nameKey(prev.name ?? '') === nameKey(name ?? '') && prev.role === role) {
      prev.phones.push(c.phone);
      prev.firm = prev.firm ?? d?.firmName ?? null;
    } else {
      people.push({ name, phones: [c.phone], role, firm: d?.firmName ?? null });
    }
  }
  return people;
}

/** Shape the existing screens already read (agents / listingAgents). */
export function agentsFor(rowId: string, people: unknown, firmName: string | null) {
  const list = Array.isArray(people) ? (people as Person[]) : [];
  return list.map((p, i) => ({
    id: `${rowId}:${i}`,
    name: p.name,
    firmName: firmName ?? p.firm ?? null,
    role: p.role,
    isMerged: false,
    phones: p.phones.map((phone) => ({ phone })),
  }));
}
