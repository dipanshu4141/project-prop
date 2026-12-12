/** Reads a WhatsApp "Export chat" .txt (iOS "[date, time] Name: text" or Android "date, time - Name: text"). */
import { readFileSync } from 'fs';

export interface ExportMessage { at: Date; sender: string; text: string }

const IOS = /^‎?\[(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp][Mm])?\] ([^:]+?): ([\s\S]*)$/;
const ANDROID = /^‎?(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp][Mm])? - ([^:]+?): ([\s\S]*)$/;
const SKIP = /end-to-end encrypted|omitted|deleted this message|This message was deleted|<Media omitted>|created group|added you|joined using|left$|changed the (subject|group)|changed this group/i;

export function readExport(path: string): { messages: ExportMessage[]; groupName: string | null } {
  const raw: { a: number; b: number; y: number; h: number; mi: number; s: number; ap?: string; sender: string; text: string }[] = [];
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(IOS) ?? line.match(ANDROID);
    if (m) {
      raw.push({ a: +m[1], b: +m[2], y: +m[3], h: +m[4], mi: +m[5], s: +(m[6] ?? 0), ap: m[7], sender: m[8], text: m[9] });
    } else if (raw.length) {
      raw[raw.length - 1].text += '\n' + line;
    }
  }
  // Day-first or month-first? Any first part > 12 means day-first.
  const dayFirst = raw.some((r) => r.a > 12) ? true : raw.some((r) => r.b > 12) ? false : false;
  const groupName = raw[0]?.sender.replace(/^[~\s ]+/, '').trim() || null;
  const messages = raw
    .filter((r) => !SKIP.test(r.text.trim()) && r.text.trim().length >= 10)
    .map((r) => {
      let h = r.h % 12;
      if (r.ap) { if (/p/i.test(r.ap)) h += 12; } else h = r.h;
      const year = r.y < 100 ? 2000 + r.y : r.y;
      const [month, day] = dayFirst ? [r.b, r.a] : [r.a, r.b];
      return {
        at: new Date(year, month - 1, day, h, r.mi, r.s),
        sender: r.sender.replace(/^[~\s ]+/, '').trim(),
        text: r.text.replace(/‎/g, '').trim(),
      };
    });
  return { messages, groupName };
}
