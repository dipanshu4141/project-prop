// 'use client';

// import { Suspense, useMemo } from 'react';
// import Link from 'next/link';
// import { useRouter, useSearchParams } from 'next/navigation';
// import useSWR from 'swr';
// import { ChevronLeft, ChevronRight, MessageCircle, Phone } from 'lucide-react';
// import { PageContainer } from '@/components/v2/layout/PageContainer';
// import { PageHeader } from '@/components/v2/layout/PageHeader';
// import { fetcher } from '@/lib/fetcher';

// /* ------------------------------------------------------------------ */
// /* TYPES                                                               */
// /* ------------------------------------------------------------------ */

// type Attempt = { channel: 'CALL' | 'WHATSAPP'; at: string; outcome: string | null };

// type MatchItem = {
//   id: string;
//   status: string;
//   nextActionAt: string | null;
//   notes: string | null;
//   attempts: Attempt[]; // already filtered to the selected month, newest first
//   match: {
//     id: string;
//     score: number;
//     requirementId: string;
//     requirement: {
//       transactionType: string;
//       propertySubType: string | null;
//       bhkMin: number | null;
//       bhkMax: number | null;
//       localities: string[];
//     };
//     listing: { bhk: string | null; propertySubType: string | null; area: string | null };
//   };
// };

// type ContactedResponse = { items: MatchItem[]; total: number };

// /* ------------------------------------------------------------------ */
// /* HELPERS                                                             */
// /* ------------------------------------------------------------------ */

// const MONTH_RE = /^\d{4}-\d{2}$/;

// /** Current month in IST as "YYYY-MM". */
// function currentIstMonth(): string {
//   const parts = new Intl.DateTimeFormat('en-CA', {
//     timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
//   }).formatToParts(new Date());
//   const y = parts.find((p) => p.type === 'year')!.value;
//   const m = parts.find((p) => p.type === 'month')!.value;
//   return `${y}-${m}`;
// }

// function shiftMonth(ym: string, delta: number): string {
//   const [y, m] = ym.split('-').map(Number);
//   const d = new Date(Date.UTC(y, m - 1 + delta, 1));
//   return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
// }

// function monthLabel(ym: string): string {
//   const [y, m] = ym.split('-').map(Number);
//   return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
//     month: 'long', year: 'numeric', timeZone: 'UTC',
//   });
// }

// function fmtDateTime(iso: string): string {
//   return new Date(iso).toLocaleString('en-IN', {
//     day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
//   });
// }

// function requirementTitle(r: MatchItem['match']['requirement']): string {
//   const bhk = r.bhkMin != null || r.bhkMax != null ? `${r.bhkMax ?? r.bhkMin} BHK` : null;
//   return [bhk, r.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Requirement';
// }

// function listingTitle(l: MatchItem['match']['listing']): string {
//   const base = [l.bhk, l.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property';
//   return l.area ? `${base} · ${l.area}` : base;
// }

// // Display order of status groups. Anything unknown is ignored.
// const STATUS_ORDER: { value: string; label: string }[] = [
//   { value: 'VISIT_SCHEDULED',          label: 'Visit scheduled' },
//   { value: 'SHORTLISTED',              label: 'Shortlisted' },
//   { value: 'DEAL',                     label: 'Deal started' },
//   { value: 'AWAITING_AVAILABILITY',    label: 'Awaiting availability' },
//   { value: 'AWAITING_MEDIA',           label: 'Awaiting photos / video' },
//   { value: 'CALL_NO_ANSWER',           label: 'No answer' },
//   { value: 'NEW',                      label: 'Contacted, no status yet' },
//   { value: 'NOT_AVAILABLE',            label: 'Not available' },
//   { value: 'REJECTED_FOR_THIS_CLIENT', label: 'Rejected for this client' },
// ];

// /* ------------------------------------------------------------------ */
// /* ROW                                                                 */
// /* ------------------------------------------------------------------ */

// function MatchRow({ item }: { item: MatchItem }) {
//   const req = item.match.requirement;
//   const lastAttempt = item.attempts[0];
//   const hasCall = item.attempts.some((a) => a.channel === 'CALL');
//   const hasWhatsApp = item.attempts.some((a) => a.channel === 'WHATSAPP');

//   return (
//     <Link
//     //   href={`/v2/requirements/${item.match.requirementId}`}
//     href={`/v2/matches/${item.match.id}`}
//       className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors hover:border-slate-200 hover:bg-slate-50"
//     >
//       <div className="flex items-start justify-between gap-3">
//         <div className="min-w-0">
//           <p className="truncate text-[13px] font-semibold text-slate-800">{requirementTitle(req)}</p>
//           <p className="truncate text-[11.5px] text-slate-400">
//             {req.localities.slice(0, 2).join(', ') || 'No locality'}
//           </p>
//         </div>
//         <span className="flex-shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
//           {item.match.score}%
//         </span>
//       </div>

//       <p className="truncate text-[12.5px] text-slate-600">Matched: {listingTitle(item.match.listing)}</p>

//       <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
//         <div className="flex items-center gap-2">
//           {hasCall && <Phone className="h-3 w-3 text-slate-500" aria-label="Called" />}
//           {hasWhatsApp && <MessageCircle className="h-3 w-3 text-slate-500" aria-label="WhatsApp" />}
//           <span>
//             {item.attempts.length} attempt{item.attempts.length !== 1 ? 's' : ''}
//             {lastAttempt && ` · last ${fmtDateTime(lastAttempt.at)}`}
//           </span>
//         </div>
//         {item.nextActionAt && <span>Next: {fmtDateTime(item.nextActionAt)}</span>}
//       </div>

//       {item.notes && <p className="line-clamp-1 text-[11.5px] text-slate-500">{item.notes}</p>}
//     </Link>
//   );
// }

// /* ------------------------------------------------------------------ */
// /* PAGE CONTENT                                                        */
// /* ------------------------------------------------------------------ */

// function MatchesContent() {
//   const router = useRouter();
//   const params = useSearchParams();

//   const thisMonth = currentIstMonth();
//   const raw = params.get('month');
//   // Clamp to a valid month that isn't in the future.
//   const month = raw && MONTH_RE.test(raw) && raw <= thisMonth ? raw : thisMonth;

//   const { data, error, isLoading } = useSWR<ContactedResponse>(
//     `/catalog/requirements/contacted?month=${month}`,
//     fetcher,
//     { revalidateOnFocus: false, dedupingInterval: 30_000 },
//   );

//   const groups = useMemo(() => {
//     const byStatus = new Map<string, MatchItem[]>();
//     for (const it of data?.items ?? []) {
//       const list = byStatus.get(it.status) ?? [];
//       list.push(it);
//       byStatus.set(it.status, list);
//     }
//     return STATUS_ORDER
//       .filter((s) => byStatus.has(s.value))
//       .map((s) => ({ ...s, items: byStatus.get(s.value)! }));
//   }, [data]);

//   const go = (ym: string) => router.push(`/v2/matches?month=${ym}`);

//   return (
//     <PageContainer className="bg-[#F7F5F0]">
//       <PageHeader title="Matches contacted" />

//       {/* Month switcher */}
//       <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-100 bg-white px-3 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
//         <button
//           onClick={() => go(shiftMonth(month, -1))}
//           aria-label="Previous month"
//           className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
//         >
//           <ChevronLeft className="h-4 w-4" />
//         </button>
//         <div className="text-center">
//           <p className="text-[13px] font-semibold text-slate-800">{monthLabel(month)}</p>
//           <p className="text-[11px] text-slate-400">{data?.total ?? 0} contacted</p>
//         </div>
//         <button
//           onClick={() => go(shiftMonth(month, 1))}
//           disabled={month >= thisMonth}
//           aria-label="Next month"
//           className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
//         >
//           <ChevronRight className="h-4 w-4" />
//         </button>
//       </div>

//       {/* States */}
//       {isLoading && (
//         <div className="space-y-3">
//           {[0, 1, 2].map((i) => (
//             <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-100 bg-white" />
//           ))}
//         </div>
//       )}

//       {error && (
//         <p className="py-10 text-center text-[13px] text-red-600">Couldn&apos;t load matches. Try again.</p>
//       )}

//       {!isLoading && !error && groups.length === 0 && (
//         <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-white py-16 text-center">
//           <div className="mb-2 text-2xl">📭</div>
//           <p className="text-[13px] font-semibold text-slate-800">No matches contacted</p>
//           <p className="mt-0.5 text-[11.5px] text-slate-400">Calls and WhatsApp taps in {monthLabel(month)} show up here.</p>
//         </div>
//       )}

//       {/* Grouped by status */}
//       {!isLoading && !error && groups.map((g) => (
//         <section key={g.value} className="mb-5">
//           <div className="mb-2 flex items-center gap-2">
//             <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{g.label}</p>
//             <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
//               {g.items.length}
//             </span>
//           </div>
//           <div className="space-y-2">
//             {g.items.map((it) => (
//               <MatchRow key={it.id} item={it} />
//             ))}
//           </div>
//         </section>
//       ))}
//     </PageContainer>
//   );
// }

// /* ------------------------------------------------------------------ */
// /* PAGE                                                                */
// /* ------------------------------------------------------------------ */

// export default function MatchesPage() {
//   // useSearchParams needs a Suspense boundary in the App Router.
//   return (
//     <Suspense fallback={null}>
//       <MatchesContent />
//     </Suspense>
//   );
// }





















'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import { ChevronLeft, ChevronRight, MessageCircle, Phone } from 'lucide-react';
import { PageContainer } from '@/components/v2/layout/PageContainer';
import { PageHeader } from '@/components/v2/layout/PageHeader';
import { fetcher } from '@/lib/fetcher';

/* ------------------------------------------------------------------ */
/* TYPES                                                               */
/* ------------------------------------------------------------------ */

type View = 'year' | 'month' | 'day';
const VIEWS: View[] = ['year', 'month', 'day'];
// Tapping the label moves one level up. Year has no level above it, so it stays put.
const ZOOM_OUT: Partial<Record<View, View>> = { day: 'month', month: 'year' };

type Attempt = { channel: 'CALL' | 'WHATSAPP'; at: string; outcome: string | null };

type MatchItem = {
  id: string;
  status: string;
  nextActionAt: string | null;
  notes: string | null;
  attempts: Attempt[]; // filtered to the requested range, newest first
  match: {
    id: string;
    score: number;
    requirementId: string;
    requirement: {
      transactionType: string;
      propertySubType: string | null;
      bhkMin: number | null;
      bhkMax: number | null;
      localities: string[];
    };
    listing: { bhk: string | null; propertySubType: string | null; area: string | null };
  };
};

type ContactedResponse = { items: MatchItem[]; total: number };

/* ------------------------------------------------------------------ */
/* IST DATE HELPERS — dates are "YYYY-MM-DD" in IST                    */
/* ------------------------------------------------------------------ */

const IST_MS = 330 * 60_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayIst(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

function addDays(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

// Clamps the day so Jan 31 + 1 month becomes Feb 28, not Mar 3.
function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, daysInMonth));
  return first.toISOString().slice(0, 10);
}

function istMidnightIso(d: string): string {
  return new Date(`${d}T00:00:00+05:30`).toISOString();
}

function rangeFor(view: View, anchor: string) {
  let startDate: string;
  let endDate: string;
  if (view === 'day') {
    startDate = anchor;
    endDate = addDays(anchor, 1);
  } else if (view === 'month') {
    startDate = `${anchor.slice(0, 7)}-01`;
    endDate = addMonths(startDate, 1);
  } else {
    const y = Number(anchor.slice(0, 4));
    startDate = `${y}-01-01`;
    endDate = `${y + 1}-01-01`;
  }
  return { startDate, from: istMidnightIso(startDate), to: istMidnightIso(endDate) };
}

function stepAnchor(view: View, anchor: string, dir: 1 | -1): string {
  if (view === 'day') return addDays(anchor, dir);
  if (view === 'month') return addMonths(anchor, dir);
  return addMonths(anchor, 12 * dir);
}

function labelFor(view: View, anchor: string): string {
  const noon = `${anchor}T12:00:00+05:30`;
  if (view === 'day') {
    return new Date(noon).toLocaleDateString('en-IN', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
    });
  }
  if (view === 'month') {
    return new Date(noon).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
  }
  return anchor.slice(0, 4);
}

// Distinct matches per IST date, from attempt dates.
// Keys are "YYYY-MM-DD"; pass a prefix such as "2026-12" to limit to one month.
function countsByDate(items: MatchItem[], prefix: string): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const it of items) {
    for (const a of it.attempts) {
      const date = new Date(new Date(a.at).getTime() + IST_MS).toISOString().slice(0, 10);
      if (!date.startsWith(prefix)) continue;
      const s = sets.get(date) ?? new Set<string>();
      s.add(it.id);
      sets.set(date, s);
    }
  }
  return new Map([...sets].map(([k, v]) => [k, v.size]));
}

/* ------------------------------------------------------------------ */
/* STATUS GROUPS                                                       */
/* ------------------------------------------------------------------ */

const STATUS_ORDER: { value: string; label: string }[] = [
  { value: 'VISIT_SCHEDULED',          label: 'Visit scheduled' },
  { value: 'SHORTLISTED',              label: 'Shortlisted' },
  { value: 'DEAL',                     label: 'Deal started' },
  { value: 'AWAITING_AVAILABILITY',    label: 'Awaiting availability' },
  { value: 'AWAITING_MEDIA',           label: 'Awaiting photos / video' },
  { value: 'CALL_NO_ANSWER',           label: 'No answer' },
  { value: 'NEW',                      label: 'Contacted, no status yet' },
  { value: 'NOT_AVAILABLE',            label: 'Not available' },
  { value: 'REJECTED_FOR_THIS_CLIENT', label: 'Rejected for this client' },
];

/* ------------------------------------------------------------------ */
/* ROW                                                                 */
/* ------------------------------------------------------------------ */

function requirementTitle(r: MatchItem['match']['requirement']): string {
  const bhk = r.bhkMin != null || r.bhkMax != null ? `${r.bhkMax ?? r.bhkMin} BHK` : null;
  return [bhk, r.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Requirement';
}

function listingTitle(l: MatchItem['match']['listing']): string {
  const base = [l.bhk, l.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property';
  return l.area ? `${base} · ${l.area}` : base;
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function MatchRow({ item, backHref }: { item: MatchItem; backHref: string }) {
  const req = item.match.requirement;
  const lastAttempt = item.attempts[0];
  const calls = item.attempts.filter((a) => a.channel === 'CALL').length;
  const whatsapps = item.attempts.filter((a) => a.channel === 'WHATSAPP').length;

  const scoreTone =
    item.match.score >= 75
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : item.match.score >= 60
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-slate-200 bg-slate-100 text-slate-600';

  return (
    <Link
      href={`/v2/matches/${item.match.id}?back=${encodeURIComponent(backHref)}`}
      className="group block rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-all hover:-translate-y-px hover:shadow-[0_4px_14px_rgba(0,0,0,0.07)]"
    >
      {/* Top row: score and last contact */}
      <div className="flex items-center justify-between gap-3">
        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${scoreTone}`}>
          {item.match.score}% match
        </span>
        {lastAttempt && <span className="text-[11px] text-slate-400">{fmtDateTime(lastAttempt.at)}</span>}
      </div>

      {/* The two sides, labelled */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-indigo-50/60 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">Client wants</p>
          <p className="mt-0.5 truncate text-[13px] font-semibold text-slate-800">{requirementTitle(req)}</p>
          <p className="truncate text-[11.5px] text-slate-500">{req.localities.slice(0, 2).join(', ') || 'Any area'}</p>
        </div>
        <div className="rounded-xl bg-emerald-50/60 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Matched property</p>
          <p className="mt-0.5 truncate text-[13px] font-semibold text-slate-800">{listingTitle(item.match.listing)}</p>
        </div>
      </div>

      {/* Footer: what was done, and what's next */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[11.5px] text-slate-500">
        {calls > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
            <Phone className="h-3 w-3" /> {calls} call{calls !== 1 ? 's' : ''}
          </span>
        )}
        {whatsapps > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
            <MessageCircle className="h-3 w-3" /> {whatsapps} WhatsApp
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {item.nextActionAt && <span>Next: {fmtDateTime(item.nextActionAt)}</span>}
          <ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>

      {item.notes && <p className="mt-2 line-clamp-1 text-[11.5px] italic text-slate-500">“{item.notes}”</p>}
    </Link>
  );
}
/* ------------------------------------------------------------------ */
/* DAY GRID — month view. Badge only where the count is above zero.    */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function DayGrid({
  ym, counts, today, selected = null, onPick,
}: {
  ym: string;
  counts: Map<string, number>;
  today: string;
  selected?: string | null;
  onPick: (date: string) => void;
}) {
  const [y, m] = ym.split('-').map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="mb-5 rounded-2xl border border-slate-100 bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="mb-2 grid grid-cols-7 text-center text-[10.5px] font-semibold uppercase text-slate-400">
        {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (day === null) return <span key={i} />;
          const date = `${ym}-${String(day).padStart(2, '0')}`;
          const count = counts.get(date) ?? 0;
          const future = date > today;
          const isToday = date === today;
          const isSelected = date === selected;
          return (
            <button
              key={i}
              disabled={future}
              onClick={() => onPick(date)}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg text-[12.5px] text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent ${isSelected ? 'bg-emerald-50 ring-2 ring-emerald-600' : ''}`}
            >
              <span className={isToday ? 'font-bold text-emerald-700' : ''}>{day}</span>
              {count > 0 && (
                <span className="mt-0.5 min-w-[16px] rounded-full bg-emerald-600 px-1 text-center text-[9.5px] font-semibold leading-4 text-white">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE CONTENT                                                        */
/* ------------------------------------------------------------------ */

function MatchesContent() {
  const router = useRouter();
  const params = useSearchParams();

  const today = todayIst();
  const rawView = params.get('view');
  const rawDate = params.get('date');
  const [showDays, setShowDays] = useState(true);
  const [showPicker, setShowPicker] = useState(false);
  const backHref = `/v2/matches?${params.toString()}`;
  const anchor = rawDate && DATE_RE.test(rawDate) && rawDate <= today ? rawDate : today;
  const view: View = (VIEWS as string[]).includes(rawView ?? '') ? (rawView as View) : 'month';

  const range = rangeFor(view, anchor);
  const { data, error, isLoading } = useSWR<ContactedResponse>(
    `/catalog/requirements/contacted?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );
    // Day view: the date picker needs the whole month's counts, but the main query only covers one day.
  const pickerRange = rangeFor('month', anchor);
  const { data: pickerData } = useSWR<ContactedResponse>(
    view === 'day'
      ? `/catalog/requirements/contacted?from=${encodeURIComponent(pickerRange.from)}&to=${encodeURIComponent(pickerRange.to)}`
      : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );

  const monthDayCounts = useMemo(
    () => (view === 'day' ? countsByDate(pickerData?.items ?? [], anchor.slice(0, 7)) : new Map<string, number>()),
    [pickerData, view, anchor],
  );

  const go = (v: View, d: string) => router.replace(`/v2/matches?view=${v}&date=${d}`);
  const zoomOut = () => {
  const next = ZOOM_OUT[view];
    if (next) go(next, anchor);
  };
  const stepBy = (dir: 1 | -1) => go(view, stepAnchor(view, anchor, dir));
  const nextDisabled = rangeFor(view, stepAnchor(view, anchor, 1)).startDate > today;

  const groups = useMemo(() => {
    const byStatus = new Map<string, MatchItem[]>();
    for (const it of data?.items ?? []) {
      const list = byStatus.get(it.status) ?? [];
      list.push(it);
      byStatus.set(it.status, list);
    }
    return STATUS_ORDER
      .filter((s) => byStatus.has(s.value))
      .map((s) => ({ ...s, items: byStatus.get(s.value)! }));
  }, [data]);

  // Year view: distinct matches per month.
  const yearCounts = useMemo(() => {
    if (view !== 'year') return new Map<string, number>();
    const byMonth = new Map<string, Set<string>>();
    for (const it of data?.items ?? []) {
      for (const a of it.attempts) {
        const ym = new Date(new Date(a.at).getTime() + IST_MS).toISOString().slice(0, 7);
        if (!ym.startsWith(anchor.slice(0, 4))) continue;
        const s = byMonth.get(ym) ?? new Set<string>();
        s.add(it.id);
        byMonth.set(ym, s);
      }
    }
    return new Map([...byMonth].map(([k, v]) => [k, v.size]));
  }, [data, view, anchor]);

  // Month view: distinct matches per day.
  const dayCounts = useMemo(
    () => (view === 'month' ? countsByDate(data?.items ?? [], anchor.slice(0, 7)) : new Map<string, number>()),
    [data, view, anchor],
  );

   

  return (
    <PageContainer className="bg-[#F7F5F0]">
      <PageHeader title="Matches contacted" />

      {/* Navigator: arrows step by the current view; tapping the label cycles Year → Month → Day */}
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-100 bg-white px-3 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <button
          onClick={() => stepBy(-1)}
          aria-label={`Previous ${view}`}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          onClick={zoomOut}
          disabled={view === 'year'}
          className="text-center disabled:cursor-default"
          aria-label={view === 'year' ? 'Pick a month' : 'Zoom out'}
        >
          <p className="text-[13px] font-semibold text-slate-800">{labelFor(view, anchor)}</p>
          <p className="text-[10.5px] uppercase tracking-wide text-slate-400">
            {view} · {data?.total ?? 0} contacted
          </p>
        </button>

        <button
          onClick={() => stepBy(1)}
          disabled={nextDisabled}
          aria-label={`Next ${view}`}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-100 bg-white" />
          ))}
        </div>
      )}

      {error && <p className="py-10 text-center text-[13px] text-red-600">Couldn&apos;t load matches. Try again.</p>}

      {/* YEAR VIEW — 12 month tiles with counts; tap a month to open it */}
      {!isLoading && !error && view === 'year' && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {Array.from({ length: 12 }, (_, i) => {
            const ym = `${anchor.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
            const count = yearCounts.get(ym) ?? 0;
            const future = `${ym}-01` > today;
            return (
              <button
                key={ym}
                disabled={future}
                onClick={() => go('month', `${ym}-01`)}
                className="rounded-xl border border-slate-100 bg-white p-3 text-left shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors hover:border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <p className="text-[12px] font-semibold text-slate-800">
                  {new Date(`${ym}-01T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })}
                </p>
                <p className="mt-1 text-[18px] font-bold text-slate-900">{count}</p>
                <p className="text-[10.5px] text-slate-400">contacted</p>
              </button>
            );
          })}
        </div>
      )}

        {/* MONTH VIEW — toggle + calendar with per-day counts */}
        {!isLoading && !error && view === 'month' && (
            <>
            <div className="mb-2 flex justify-end">
                <button
                onClick={() => setShowDays((v) => !v)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[12px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"
                >
                {showDays ? 'Hide dates' : 'Show dates'}
                </button>
            </div>
            {showDays && (
                <DayGrid
                ym={anchor.slice(0, 7)}
                counts={dayCounts}
                today={today}
                onPick={(date) => go('day', date)}
                />
            )}
            </>
        )}


        {/* DAY VIEW — date picker for the month, hidden by default */}
        {!isLoading && !error && view === 'day' && (
            <>
            <div className="mb-2 flex justify-end">
                <button
                onClick={() => setShowPicker((v) => !v)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[12px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"
                >
                {showPicker ? 'Hide dates' : 'Show dates'}
                </button>
            </div>
            {showPicker && (
                <DayGrid
                ym={anchor.slice(0, 7)}
                counts={monthDayCounts}
                today={today}
                selected={anchor}
                onPick={(date) => { setShowPicker(false); go('day', date); }}
                />
            )}
            </>
        )}

      {/* MONTH + DAY VIEWS — list grouped by status */}
      {!isLoading && !error && view !== 'year' && groups.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-white py-16 text-center">
          <div className="mb-2 text-2xl">📭</div>
          <p className="text-[13px] font-semibold text-slate-800">No matches contacted</p>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            Calls and WhatsApp taps in this {view} show up here.
          </p>
        </div>
      )}

      {!isLoading && !error && view !== 'year' && groups.map((g) => (
        <section key={g.value} className="mb-5">
          <div className="mb-2 flex items-center gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{g.label}</p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
              {g.items.length}
            </span>
          </div>
          <div className="space-y-2">
            {g.items.map((it) => (
                <MatchRow key={it.id} item={it} backHref={backHref} />
            ))}
          </div>
        </section>
      ))}
    </PageContainer>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE                                                                */
/* ------------------------------------------------------------------ */

export default function MatchesPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <MatchesContent />
    </Suspense>
  );
}