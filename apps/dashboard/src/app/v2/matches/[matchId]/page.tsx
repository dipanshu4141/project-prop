// 'use client';

// import Link from 'next/link';
// import { useParams } from 'next/navigation';
// import useSWR from 'swr';
// import { ArrowLeft, MessageCircle, Phone } from 'lucide-react';
// import { PageContainer } from '@/components/v2/layout/PageContainer';
// import { PageHeader } from '@/components/v2/layout/PageHeader';
// import { fetcher } from '@/lib/fetcher';

// /* ------------------------------------------------------------------ */
// /* TYPES                                                               */
// /* ------------------------------------------------------------------ */

// type Explain = { label: string; symbol: '✓' | '✗' | '–'; points: number; maxPoints: number; reason: string };

// type Detail = {
//   match: {
//     id: string;
//     score: number;
//     status: string;
//     attemptCount: number;
//     lastContactedAt: string | null;
//     nextActionAt: string | null;
//     notes: string | null;
//     explain: Explain[];
//     chainWarning: boolean;
//     expectedChain: 'TWO_WAY' | 'THREE_WAY';
//     listing: {
//       id: string;
//       refCode: string;
//       isMine: boolean;
//       bhk: string | null;
//       propertySubType: string | null;
//       area: string | null;
//       location: string | null;
//       price: string | null;
//       listingType: string | null;
//       areaSqft: number | null;
//       furnishing: string | null;
//       contacts: string[];
//       senderContact: string | null;
//       message: { groupName: string | null };
//       listingAgents: { agent: { name?: string | null; firm?: string | null; phones?: string[] } }[];
//     };
//   };
//   requirement: {
//     id: string;
//     isPrivate: boolean;
//     status: string;
//     transactionType: string;
//     propertyType: string;
//     propertySubType: string | null;
//     bhkMin: number | null;
//     bhkMax: number | null;
//     budgetMin: string | null;
//     budgetMax: string | null;
//     budgetConfidence: string;
//     localities: string[];
//     furnishing: string | null;
//     chainPolicy: string;
//     constraints: string[];
//     carpetMin: number | null;
//     carpetMax: number | null;
//   };
//   attempts: { channel: 'CALL' | 'WHATSAPP'; at: string; outcome: string | null }[];
// };

// /* ------------------------------------------------------------------ */
// /* HELPERS                                                             */
// /* ------------------------------------------------------------------ */

// const CARD = 'rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]';

// // Money: requirement budgets are paise strings, listing price is a rupee string.
// function inr(rupees: number): string {
//   if (rupees >= 10_000_000) return `₹${(rupees / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
//   if (rupees >= 100_000) return `₹${(rupees / 100_000).toFixed(2).replace(/\.?0+$/, '')}L`;
//   return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
// }

// function budgetText(r: Detail['requirement']): string {
//   const min = r.budgetMin != null ? Number(r.budgetMin) / 100 : null;
//   const max = r.budgetMax != null ? Number(r.budgetMax) / 100 : null;
//   if (min == null && max == null) return '—';
//   if (min != null && max != null && min !== max) return `${inr(min)} – ${inr(max)}`;
//   return inr((max ?? min)!);
// }

// function bhkText(bhkMin: number | null, bhkMax: number | null): string | null {
//   if (bhkMin == null && bhkMax == null) return null;
//   const lo = bhkMin ?? bhkMax;
//   const hi = bhkMax ?? bhkMin;
//   return lo === hi ? `${lo} BHK` : `${lo}–${hi} BHK`;
// }

// function fmtDateTime(iso: string): string {
//   return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// }

// const STATUS_LABEL: Record<string, string> = {
//   NEW: 'Not contacted yet',
//   CALL_NO_ANSWER: 'No answer',
//   AWAITING_AVAILABILITY: 'Awaiting availability',
//   AWAITING_MEDIA: 'Awaiting photos / video',
//   SHORTLISTED: 'Shortlisted',
//   VISIT_SCHEDULED: 'Visit scheduled',
//   DEAL: 'Deal started',
//   NOT_AVAILABLE: 'Not available',
//   REJECTED_FOR_THIS_CLIENT: 'Rejected for this client',
// };

// const SYMBOL_CLASS: Record<Explain['symbol'], string> = {
//   '✓': 'text-emerald-600',
//   '✗': 'text-red-500',
//   '–': 'text-slate-400',
// };

// function Field({ label, value }: { label: string; value: string | null | undefined }) {
//   return (
//     <div>
//       <p className="text-[11px] text-slate-400">{label}</p>
//       <p className="text-[13px] text-slate-800">{value || '—'}</p>
//     </div>
//   );
// }

// /* ------------------------------------------------------------------ */
// /* CARDS                                                               */
// /* ------------------------------------------------------------------ */

// function RequirementCard({ r }: { r: Detail['requirement'] }) {
//   return (
//     <Link href={`/v2/requirements/${r.id}`} className={`${CARD} block transition-colors hover:border-slate-200 hover:bg-slate-50`}>
//       <div className="mb-3 flex items-center justify-between">
//         <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Requirement</p>
//         <span className="text-[12px] text-slate-400">Open →</span>
//       </div>
//       <p className="text-[15px] font-semibold text-slate-900">
//         {[bhkText(r.bhkMin, r.bhkMax), r.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Requirement'}
//       </p>
//       <p className="mb-4 text-[12.5px] text-slate-500">{r.localities.join(', ') || 'No locality'}</p>
//       <div className="grid grid-cols-2 gap-x-4 gap-y-3">
//         <Field label="Budget" value={budgetText(r)} />
//         <Field label="Carpet area" value={r.carpetMin || r.carpetMax ? `${r.carpetMin ?? 0}–${r.carpetMax ?? '∞'} sqft` : null} />
//         <Field label="Furnishing" value={r.furnishing?.replace('_', ' ').toLowerCase()} />
//         <Field label="Chain policy" value={r.chainPolicy.replace(/_/g, ' ').toLowerCase()} />
//         <Field label="Constraints" value={r.constraints.join(', ') || null} />
//         <Field label="Type" value={`${r.transactionType.toLowerCase()} · ${r.propertyType.toLowerCase()}`} />
//       </div>
//     </Link>
//   );
// }

// function PropertyCard({ l }: { l: Detail['match']['listing'] }) {
//   const title = [bhkText(null, null) ?? l.bhk, l.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property';
//   const price = l.price ? inr(Number(l.price)) : null;
//   return (
//     <Link href={`/v2/properties/${l.id}`} className={`${CARD} block transition-colors hover:border-slate-200 hover:bg-slate-50`}>
//       <div className="mb-3 flex items-center justify-between">
//         <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Matched property</p>
//         <span className="text-[12px] text-slate-400">Open →</span>
//       </div>
//       <p className="text-[15px] font-semibold text-slate-900">{title}</p>
//       <p className="mb-4 text-[12.5px] text-slate-500">
//         {[l.area, l.location].filter(Boolean).join(' · ') || 'No location'}
//       </p>
//       <div className="grid grid-cols-2 gap-x-4 gap-y-3">
//         <Field label="Price" value={price} />
//         <Field label="Size" value={l.areaSqft ? `${l.areaSqft} sqft` : null} />
//         <Field label="Furnishing" value={l.furnishing?.replace('_', ' ').toLowerCase()} />
//         <Field label="Source group" value={l.message.groupName} />
//       </div>

//       {l.listingAgents.length > 0 && (
//         <div className="mt-4 space-y-1">
//           <p className="text-[11px] text-slate-400">Agent</p>
//           {l.listingAgents.map((a, i) => (
//             <p key={i} className="text-[13px] text-slate-800">
//               {[a.agent.name, a.agent.firm].filter(Boolean).join(' · ') || 'Unknown'}
//             </p>
//           ))}
//         </div>
//       )}

//       {l.contacts.length > 0 && (
//         <div className="mt-3 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
//           {l.contacts.map((c) => (
//             <a
//               key={c}
//               href={`tel:${c}`}
//               className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
//             >
//               <Phone className="h-3 w-3" />
//               {c}
//             </a>
//           ))}
//         </div>
//       )}
//     </Link>
//   );
// }

// /* ------------------------------------------------------------------ */
// /* STATUS + ATTEMPTS                                                   */
// /* ------------------------------------------------------------------ */

// function StatusCard({ match, attempts }: { match: Detail['match']; attempts: Detail['attempts'] }) {
//   return (
//     <div className={`${CARD} mt-3`}>
//       <div className="mb-3 flex flex-wrap items-center gap-2">
//         <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[12px] font-semibold text-slate-700">
//           {STATUS_LABEL[match.status] ?? match.status}
//         </span>
//         <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[12px] font-semibold text-emerald-700">
//           {match.score}% match
//         </span>
//         <span className="rounded-md border border-slate-200 px-2 py-0.5 text-[12px] text-slate-500">
//           {match.expectedChain === 'TWO_WAY' ? 'Your inventory' : 'Chain: 3-way'}
//         </span>
//         {match.chainWarning && (
//           <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[12px] text-amber-700">
//             Client refuses chain deals
//           </span>
//         )}
//       </div>

//       <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Contact history</p>
//       {attempts.length === 0 ? (
//         <p className="text-[13px] text-slate-400">No calls or WhatsApp taps this month.</p>
//       ) : (
//         <ul className="space-y-2">
//           {attempts.map((a, i) => (
//             <li key={i} className="flex items-center justify-between gap-3 text-[13px] text-slate-700">
//               <span className="flex items-center gap-2">
//                 {a.channel === 'CALL' ? <Phone className="h-3.5 w-3.5 text-slate-500" /> : <MessageCircle className="h-3.5 w-3.5 text-slate-500" />}
//                 {a.channel === 'CALL' ? 'Call' : 'WhatsApp'}
//                 {a.outcome && <span className="text-slate-400">· {a.outcome}</span>}
//               </span>
//               <span className="text-[12px] text-slate-400">{fmtDateTime(a.at)}</span>
//             </li>
//           ))}
//         </ul>
//       )}

//       {match.nextActionAt && (
//         <p className="mt-3 text-[12.5px] text-slate-500">Next action: {fmtDateTime(match.nextActionAt)}</p>
//       )}
//       {match.notes && <p className="mt-3 text-[13px] text-slate-600">{match.notes}</p>}
//     </div>
//   );
// }

// function ScoreCard({ match }: { match: Detail['match'] }) {
//   return (
//     <div className={`${CARD} mt-3`}>
//       <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Why this matched</p>
//       <ul className="space-y-2">
//         {match.explain.map((x, i) => (
//           <li key={i} className="flex items-start gap-3 text-[13px]">
//             <span className={`w-4 flex-shrink-0 text-center font-bold ${SYMBOL_CLASS[x.symbol]}`}>{x.symbol}</span>
//             <span className="min-w-0 flex-1">
//               <span className="font-medium text-slate-800">{x.label}</span>
//               <span className="text-slate-500"> · {x.reason}</span>
//             </span>
//             <span className="flex-shrink-0 text-[12px] text-slate-400">
//               {x.points}/{x.maxPoints}
//             </span>
//           </li>
//         ))}
//       </ul>
//     </div>
//   );
// }

// /* ------------------------------------------------------------------ */
// /* PAGE                                                                */
// /* ------------------------------------------------------------------ */

// export default function MatchDetailPage() {
//   const { matchId } = useParams<{ matchId: string }>();
//   const { data, error, isLoading } = useSWR<Detail>(
//     matchId ? `/catalog/requirements/matches/${matchId}` : null,
//     fetcher,
//     { revalidateOnFocus: false },
//   );

//   return (
//     <PageContainer className="bg-[#F7F5F0]">
//       <Link href="/v2/matches" className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-slate-500 hover:text-slate-800">
//         <ArrowLeft className="h-3.5 w-3.5" /> Back to matches
//       </Link>
//       <PageHeader title="Match" />

//       {isLoading && (
//         <div className="grid gap-3 lg:grid-cols-2">
//           <div className="h-80 animate-pulse rounded-2xl border border-slate-100 bg-white" />
//           <div className="h-80 animate-pulse rounded-2xl border border-slate-100 bg-white" />
//         </div>
//       )}

//       {error && <p className="py-10 text-center text-[13px] text-red-600">Couldn&apos;t load this match.</p>}

//       {data && (
//         <>
//           <div className="grid gap-3 lg:grid-cols-2">
//             <RequirementCard r={data.requirement} />
//             <PropertyCard l={data.match.listing} />
//           </div>
//           <StatusCard match={data.match} attempts={data.attempts} />
//           <ScoreCard match={data.match} />
//         </>
//       )}
//     </PageContainer>
//   );
// }













'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import { ArrowLeft, AlertCircle, Check, MessageCircle, Phone, X } from 'lucide-react';
import { apiPost } from '@/lib/api';                  // use the same import path as the requirement page
import {
  STATUS_META, moveOptionsFor, StatusMenu, OUTCOME_OPTIONS, MOVE_TOAST,
  getListingPhone, toDialableDigits, buildFollowUpMessage, timeAgo,
} from '@/app/v2/requirements/[id]/RequirementDetailClient';
import { PageContainer } from '@/components/v2/layout/PageContainer';
import { PageHeader } from '@/components/v2/layout/PageHeader';
import { PropertyCard, type Property } from '@/components/v2/cards/PropertyCard';
import { RequirementCard, type Requirement } from '@/components/v2/cards/RequirementCard';
import { fetcher } from '@/lib/fetcher';

type Detail = {
  match: {
    id: string; score: number; status: string;
    lastContactedAt: string | null; nextActionAt: string | null;
    notes: string | null; attemptCount: number;
  };
  requirement: Requirement;
  property: Property;
};

const STATUS_LABEL: Record<string, string> = {
  NEW: 'Not contacted yet',
  CALL_NO_ANSWER: 'No answer',
  AWAITING_AVAILABILITY: 'Awaiting availability',
  AWAITING_MEDIA: 'Awaiting photos / video',
  SHORTLISTED: 'Shortlisted',
  VISIT_SCHEDULED: 'Visit scheduled',
  DEAL: 'Deal started',
  NOT_AVAILABLE: 'Not available',
  REJECTED_FOR_THIS_CLIENT: 'Rejected for this client',
};

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/* ------------------------------------------------------------------ */
/* ANIMATED MATCH CONNECTOR                                            */
/* ------------------------------------------------------------------ */

const CONNECTOR_CSS = `
@keyframes match-flow-x {
  from { background-position: 0% 50%; }
  to   { background-position: 200% 50%; }
}
@keyframes match-flow-y {
  from { background-position: 50% 0%; }
  to   { background-position: 50% 200%; }
}
@keyframes match-glow {
  0%, 100% { box-shadow: 0 0 4px 0 rgba(16,185,129,0.35), 0 0 0 0 rgba(99,102,241,0.0); }
  50%      { box-shadow: 0 0 14px 3px rgba(16,185,129,0.65), 0 0 22px 6px rgba(99,102,241,0.25); }
}
.match-line-x {
  background-image: linear-gradient(90deg, transparent 0%, #10b981 35%, #6366f1 65%, transparent 100%);
  background-size: 200% 100%;
  animation: match-flow-x 2.4s linear infinite, match-glow 2.4s ease-in-out infinite;
}
.match-line-y {
  background-image: linear-gradient(180deg, transparent 0%, #10b981 35%, #6366f1 65%, transparent 100%);
  background-size: 100% 200%;
  animation: match-flow-y 2.4s linear infinite, match-glow 2.4s ease-in-out infinite;
}
.match-pill {
  animation: match-glow 2.4s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .match-line-x, .match-line-y, .match-pill { animation: none; }
}
`;

function MatchConnector({ score }: { score: number }) {
  return (
    <div className="flex items-center justify-center py-2 lg:px-3 lg:py-0">
      <style>{CONNECTOR_CSS}</style>

      {/* Mobile: vertical line */}
      <div className="flex flex-col items-center gap-2 lg:hidden">
        <div className="match-line-y h-10 w-[2px] rounded-full" />
        <span className="match-pill rounded-full border border-emerald-300 bg-white px-3 py-1 text-[12px] font-semibold text-emerald-700">
          Matched · {score}%
        </span>
        <div className="match-line-y h-10 w-[2px] rounded-full" />
      </div>

      {/* Desktop: horizontal line */}
      <div className="hidden items-center gap-2 lg:flex">
        <div className="match-line-x h-[2px] w-16 rounded-full" />
        <span className="match-pill whitespace-nowrap rounded-full border border-emerald-300 bg-white px-3 py-1 text-[12px] font-semibold text-emerald-700">
          Matched · {score}%
        </span>
        <div className="match-line-x h-[2px] w-16 rounded-full" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* HERO                                                                */
/* ------------------------------------------------------------------ */

function Hero({ match }: { match: Detail['match'] }) {
  return (
    <div className="mb-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Status</p>
      <p className="mt-1 text-[22px] font-bold leading-tight text-slate-900">
        {STATUS_LABEL[match.status] ?? match.status}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate-500">
        <span>Last contacted: {match.lastContactedAt ? fmtDateTime(match.lastContactedAt) : 'Not yet'}</span>
        {match.nextActionAt && <span>Next action: {fmtDateTime(match.nextActionAt)}</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SINGLE-MATCH ACTIONS (bottom section)                               */
/* ------------------------------------------------------------------ */

const MATCH_SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_16px_rgba(30,27,75,0.05)]';

function MatchActions({ d, onChanged }: { d: Detail; onChanged: () => void }) {
  const { match, requirement: r, property: p } = d;
  const base = `/api/catalog/requirements/${r.id}/matches/${match.id}`;
  const meta = STATUS_META[match.status] ?? { label: match.status, dot: 'bg-slate-300' };
  // `as never`: the helpers expect the requirement page's listing/requirement types. Remove once the types line up.
  const phone = getListingPhone(p as never);
  const isClosed = match.status === 'NOT_AVAILABLE' || match.status === 'REJECTED_FOR_THIS_CLIENT';
  const due = !!match.nextActionAt && new Date(match.nextActionAt) <= new Date();

  const [awaiting, setAwaiting] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(match.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function notify(msg: string, ok = true) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, ok });
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }

  // After a call/WhatsApp tap, ask for the outcome when the user returns to this page.
  useEffect(() => {
    if (!awaiting) return;
    function onVis() {
      if (document.visibilityState === 'visible') setSheet(true);
    }
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [awaiting]);

  function tap(channel: 'CALL' | 'WHATSAPP') {
    setAwaiting(true);
    apiPost(`/catalog/requirements/${r.id}/matches/${match.id}/attempt`, { channel }).catch(() => {});
  }

  async function patch(body: Record<string, unknown>) {
    const res = await fetch(`${base}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      const msg = Array.isArray(err?.message) ? err.message[0] : err?.message;
      notify(msg || "Couldn't update this match.", false);
      return false;
    }
    onChanged();
    return true;
  }

  async function move(status: string) {
    if (await patch({ status })) notify(MOVE_TOAST[status] ?? 'Updated');
  }

  async function outcome(option: typeof OUTCOME_OPTIONS[number]) {
    setSheet(false);
    setAwaiting(false);
    if (await patch({ status: option.status, attemptOutcome: option.outcome })) notify(option.toast);
  }

  function closeSheet() {
    setSheet(false);
    setAwaiting(false);
  }

  async function saveNote() {
    setSaving(true);
    const res = await fetch(`${base}/notes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: draft.trim() }),
    }).catch(() => null);
    setSaving(false);
    if (!res || !res.ok) {
      notify("Couldn't save the note", false);
      return;
    }
    setEditing(false);
    notify('Note saved');
    onChanged();
  }

  return (
    <section className="mt-6 space-y-3">
      <h2 className="px-1 text-[13px] font-semibold uppercase tracking-wider text-slate-400">Your follow-up</h2>

      <div className={`rounded-2xl bg-white p-4 ${MATCH_SHADOW} ${due ? 'ring-1 ring-amber-200' : ''}`}>
        {/* Status row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-medium text-slate-500">
            <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
            {meta.label}
            {match.status === 'CALL_NO_ANSWER' && (
              <span className="text-slate-400">· {match.attemptCount} of 3 tries</span>
            )}
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            {due && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                Due {timeAgo(match.nextActionAt)}
              </span>
            )}
            {!isClosed && <StatusMenu options={moveOptionsFor(match.status)} onSelect={move} />}
          </div>
        </div>

        <p className="mt-2 text-[12px] text-slate-400">Last touched {timeAgo(match.lastContactedAt)}</p>

        {/* Notes */}
        {editing ? (
          <div className="mt-3 space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              maxLength={1000}
              autoFocus
              placeholder="e.g. Owner wants 2 months deposit, visit possible after 6 pm"
              className="w-full resize-none rounded-xl bg-slate-50 px-3 py-2.5 text-[14px] text-slate-800 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <div className="flex gap-2">
              <button
                onClick={saveNote}
                disabled={saving}
                className="h-9 flex-1 rounded-xl bg-[#141233] text-[13px] font-semibold text-white disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save note'}
              </button>
              <button
                onClick={() => { setEditing(false); setDraft(match.notes ?? ''); }}
                className="h-9 flex-1 rounded-xl bg-white text-[13px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : match.notes ? (
          <button
            onClick={() => { setDraft(match.notes ?? ''); setEditing(true); }}
            className="mt-3 w-full rounded-xl bg-slate-50 px-3 py-2 text-left text-[13px] text-slate-600"
          >
            {match.notes}
          </button>
        ) : (
          <button
            onClick={() => { setDraft(''); setEditing(true); }}
            className="mt-2 text-[12px] font-semibold text-indigo-700"
          >
            + Add note
          </button>
        )}

        {/* Call / WhatsApp */}
        {!isClosed && phone && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              href={`tel:+${toDialableDigits(phone)}`}
              onClick={() => tap('CALL')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold text-[#141233] ring-1 ring-inset ring-slate-200 active:bg-slate-50"
            >
              <Phone className="h-4 w-4" /> Call
            </a>
            <a
              href={`https://wa.me/${toDialableDigits(phone)}?text=${encodeURIComponent(buildFollowUpMessage(p as never, r as never))}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => tap('WHATSAPP')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[14px] font-semibold text-white active:opacity-90"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          </div>
        )}
        {!isClosed && !phone && <p className="mt-3 text-[12px] text-slate-400">No phone on this listing</p>}

        {match.status === 'DEAL' && (
          <Link href="/v2/deals" className="mt-3 block text-[13px] font-semibold text-indigo-700">
            View in Pipeline →
          </Link>
        )}
      </div>

      <Link
        href={`/v2/requirements/${r.id}`}
        className="block py-1 text-center text-[13px] font-semibold text-indigo-700"
      >
        See all matches for this requirement →
      </Link>

      {/* Outcome sheet */}
      {sheet && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={closeSheet}>
          <div
            className="w-full max-w-md rounded-t-3xl bg-white px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-[16px] font-semibold text-[#141233]">What happened?</p>
              <button onClick={closeSheet} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100">
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2">
              {OUTCOME_OPTIONS.map((o) => (
                <button
                  key={o.status}
                  onClick={() => outcome(o)}
                  className="flex h-12 w-full items-center gap-3 rounded-xl bg-slate-50 px-4 text-left text-[14px] font-medium text-slate-700 active:bg-slate-100"
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${o.dot}`} />
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={[
            'fixed left-1/2 z-[70] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white shadow-lg',
            'bottom-[calc(8.5rem+env(safe-area-inset-bottom))] lg:bottom-8',
            toast.ok ? 'bg-[#141233]' : 'bg-red-600',
          ].join(' ')}
        >
          {toast.ok ? <Check className="h-4 w-4 flex-shrink-0 text-emerald-400" /> : <AlertCircle className="h-4 w-4 flex-shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE                                                                */
/* ------------------------------------------------------------------ */

function MatchDetailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { matchId } = useParams<{ matchId: string }>();

  // Back goes to the matches view the user came from; falls back to the default list.
  const rawBack = searchParams.get('back');
  const backHref = rawBack && rawBack.startsWith('/v2/matches') ? rawBack : '/v2/matches';

  const { data, error, isLoading, mutate } = useSWR<Detail>(
    matchId ? `/catalog/requirements/matches/${matchId}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );

  return (
    <PageContainer className="bg-[#F7F5F0]">
      <Link
        href={backHref}
        className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to matches
      </Link>
      <PageHeader title="Match" />

      {isLoading && (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-100 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-100 bg-white" />
        </div>
      )}

      {error && <p className="py-10 text-center text-[13px] text-red-600">Couldn&apos;t load this match.</p>}

      {data && (
        <>
          <Hero match={data.match} />

          <div className="flex flex-col lg:flex-row lg:items-stretch">
            {/* Requirement */}
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">Requirement</p>
              <div className="flex-1">
                <RequirementCard
                  requirement={data.requirement}
                  variant="match"
                  onView={() => router.push(`/v2/requirements/${data.requirement.id}`)}
                />
              </div>
            </div>

            <MatchConnector score={data.match.score} />

            {/* Property */}
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Matched property</p>
              <div
                className="h-full flex-1 cursor-pointer"
                onClick={() => router.push(`/v2/properties/${data.property.id}`)}
              >
                <PropertyCard property={data.property} />
              </div>
            </div>
          </div>

          <MatchActions d={data} onChanged={() => mutate()} />
        </>
      )}
    </PageContainer>
  );
}

export default function MatchDetailPage() {
  return (
    <Suspense fallback={null}>
      <MatchDetailContent />
    </Suspense>
  );
}