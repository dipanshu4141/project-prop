'use client';

import { Suspense, useMemo } from 'react';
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

type Attempt = { channel: 'CALL' | 'WHATSAPP'; at: string; outcome: string | null };

type MatchItem = {
  id: string;
  status: string;
  nextActionAt: string | null;
  notes: string | null;
  attempts: Attempt[]; // already filtered to the selected month, newest first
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
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */

const MONTH_RE = /^\d{4}-\d{2}$/;

/** Current month in IST as "YYYY-MM". */
function currentIstMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  return `${y}-${m}`;
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
}

function requirementTitle(r: MatchItem['match']['requirement']): string {
  const bhk = r.bhkMin != null || r.bhkMax != null ? `${r.bhkMax ?? r.bhkMin} BHK` : null;
  return [bhk, r.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Requirement';
}

function listingTitle(l: MatchItem['match']['listing']): string {
  const base = [l.bhk, l.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property';
  return l.area ? `${base} · ${l.area}` : base;
}

// Display order of status groups. Anything unknown is ignored.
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

function MatchRow({ item }: { item: MatchItem }) {
  const req = item.match.requirement;
  const lastAttempt = item.attempts[0];
  const hasCall = item.attempts.some((a) => a.channel === 'CALL');
  const hasWhatsApp = item.attempts.some((a) => a.channel === 'WHATSAPP');

  return (
    <Link
      href={`/v2/requirements/${item.match.requirementId}`}
      className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors hover:border-slate-200 hover:bg-slate-50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-slate-800">{requirementTitle(req)}</p>
          <p className="truncate text-[11.5px] text-slate-400">
            {req.localities.slice(0, 2).join(', ') || 'No locality'}
          </p>
        </div>
        <span className="flex-shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
          {item.match.score}%
        </span>
      </div>

      <p className="truncate text-[12.5px] text-slate-600">Matched: {listingTitle(item.match.listing)}</p>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          {hasCall && <Phone className="h-3 w-3 text-slate-500" aria-label="Called" />}
          {hasWhatsApp && <MessageCircle className="h-3 w-3 text-slate-500" aria-label="WhatsApp" />}
          <span>
            {item.attempts.length} attempt{item.attempts.length !== 1 ? 's' : ''}
            {lastAttempt && ` · last ${fmtDateTime(lastAttempt.at)}`}
          </span>
        </div>
        {item.nextActionAt && <span>Next: {fmtDateTime(item.nextActionAt)}</span>}
      </div>

      {item.notes && <p className="line-clamp-1 text-[11.5px] text-slate-500">{item.notes}</p>}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE CONTENT                                                        */
/* ------------------------------------------------------------------ */

function MatchesContent() {
  const router = useRouter();
  const params = useSearchParams();

  const thisMonth = currentIstMonth();
  const raw = params.get('month');
  // Clamp to a valid month that isn't in the future.
  const month = raw && MONTH_RE.test(raw) && raw <= thisMonth ? raw : thisMonth;

  const { data, error, isLoading } = useSWR<ContactedResponse>(
    `/catalog/requirements/contacted?month=${month}`,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );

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

  const go = (ym: string) => router.push(`/v2/matches?month=${ym}`);

  return (
    <PageContainer className="bg-[#F7F5F0]">
      <PageHeader title="Matches contacted" />

      {/* Month switcher */}
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-100 bg-white px-3 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <button
          onClick={() => go(shiftMonth(month, -1))}
          aria-label="Previous month"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center">
          <p className="text-[13px] font-semibold text-slate-800">{monthLabel(month)}</p>
          <p className="text-[11px] text-slate-400">{data?.total ?? 0} contacted</p>
        </div>
        <button
          onClick={() => go(shiftMonth(month, 1))}
          disabled={month >= thisMonth}
          aria-label="Next month"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* States */}
      {isLoading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-100 bg-white" />
          ))}
        </div>
      )}

      {error && (
        <p className="py-10 text-center text-[13px] text-red-600">Couldn&apos;t load matches. Try again.</p>
      )}

      {!isLoading && !error && groups.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-white py-16 text-center">
          <div className="mb-2 text-2xl">📭</div>
          <p className="text-[13px] font-semibold text-slate-800">No matches contacted</p>
          <p className="mt-0.5 text-[11.5px] text-slate-400">Calls and WhatsApp taps in {monthLabel(month)} show up here.</p>
        </div>
      )}

      {/* Grouped by status */}
      {!isLoading && !error && groups.map((g) => (
        <section key={g.value} className="mb-5">
          <div className="mb-2 flex items-center gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{g.label}</p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
              {g.items.length}
            </span>
          </div>
          <div className="space-y-2">
            {g.items.map((it) => (
              <MatchRow key={it.id} item={it} />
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