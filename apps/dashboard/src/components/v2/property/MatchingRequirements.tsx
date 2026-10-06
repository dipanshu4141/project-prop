'use client';

import useSWR from 'swr';
import { fetcher } from '@/lib/fetcher';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type MatchedRequirement = {
  id: string;
  transactionType: string;
  propertyType: string;
  propertySubType: string | null;
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMin: string | null;
  budgetMax: string | null;
  budgetConfidence: string;
  localities: string[];
  clientProfile: string | null;
  chainPolicy: string;
  postCount: number;
  lastSeenAt: string;
};

type Candidate = {
  id: string;
  requirementId: string;
  score: number;
  status: string;
  sameWorkspace: boolean;
  expectedChain?: 'TWO_WAY' | 'THREE_WAY';
  chainWarning?: boolean;
  requirement: MatchedRequirement;
};

type MatchResponse = {
  recommended: Candidate[];
  weaker: Candidate[];
  inProgress: Candidate[];
  viewerTier: string;
};

const RENTAL_TYPES = new Set(['RENT', 'PG', 'HEAVY_DEPOSIT', 'LEASE']);

function toRupees(paise: string | null): number | null {
  if (!paise) return null;
  const n = Number(paise);
  return isNaN(n) ? null : n / 100;
}

function formatINR(rupees: number): string {
  if (rupees >= 10_000_000) return `₹${(rupees / 10_000_000).toFixed(1)}Cr`;
  if (rupees >= 100_000)    return `₹${(rupees / 100_000).toFixed(1)}L`;
  if (rupees >= 1_000)      return `₹${(rupees / 1_000).toFixed(0)}k`;
  return `₹${rupees.toLocaleString('en-IN')}`;
}

function formatBudget(r: MatchedRequirement): string {
  const min = toRupees(r.budgetMin);
  const max = toRupees(r.budgetMax);
  const suffix = RENTAL_TYPES.has(r.transactionType) ? '/mo' : '';
  const prefix = r.budgetConfidence === 'LOW' ? '~' : '';
  if (min !== null && max !== null && min !== max) return `${prefix}${formatINR(min)}–${formatINR(max)}${suffix}`;
  if (min !== null) return `${prefix}${formatINR(min)}${suffix}+`;
  if (max !== null) return `${prefix}Up to ${formatINR(max)}${suffix}`;
  return 'Budget N/A';
}

function configLabel(r: MatchedRequirement): string {
  let bhk: string | null = null;
  if (r.bhkMin != null || r.bhkMax != null) {
    bhk = r.bhkMin != null && r.bhkMax != null && r.bhkMin !== r.bhkMax
      ? `${r.bhkMin}-${r.bhkMax} BHK`
      : `${r.bhkMin ?? r.bhkMax} BHK`;
  }
  const sub = r.propertySubType ? r.propertySubType.charAt(0).toUpperCase() + r.propertySubType.slice(1).toLowerCase() : null;
  return [bhk, sub].filter(Boolean).join(' · ') || 'Any config';
}

function localityLabel(localities: string[]): string {
  if (!localities.length) return 'Any locality';
  if (localities.length <= 2) return localities.join(', ');
  return `${localities.slice(0, 2).join(', ')} +${localities.length - 2}`;
}

function MatchRow({ candidate, onOpen }: { candidate: Candidate; onOpen: () => void }) {
  const r = candidate.requirement;

  const content = (
    <>
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-slate-800 truncate">{formatBudget(r)} · {configLabel(r)}</p>
        <p className="text-[11px] text-slate-400 truncate">
          {localityLabel(r.localities)}{r.clientProfile ? ` · ${r.clientProfile}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {!candidate.sameWorkspace && (
          <span className="text-[10px] font-medium text-slate-400 bg-slate-100 rounded px-1.5 py-0.5">Other workspace</span>
        )}
        <span className={[
          'rounded-full px-2 py-0.5 text-[11px] font-bold',
          candidate.score >= 60 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
        ].join(' ')}>
          {candidate.score}%
        </span>
      </div>
    </>
  );

  // A cross-workspace requirement's own detail page 404s for anyone outside
  // its owning workspace — not clickable.
  if (!candidate.sameWorkspace) {
    return (
      <div className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
        {content}
      </div>
    );
  }

  return (
    <button
      onClick={onOpen}
      className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 hover:bg-emerald-50/40 hover:border-emerald-200 transition-colors px-3 py-2.5"
    >
      {content}
    </button>
  );
}

export function MatchingRequirements({ listingId }: { listingId: string }) {
  const router = useRouter();
  const [showWeaker, setShowWeaker] = useState(false);
  const { data, isLoading } = useSWR<MatchResponse>(
    `/api/catalog/requirements/for-listing/${listingId}`,
    fetcher,
    { revalidateOnFocus: false },
  );

  if (isLoading || !data) return null;

  const total = data.recommended.length + data.weaker.length + data.inProgress.length;
  if (total === 0) return null;

  return (
    <div className="rounded-2xl bg-white border border-slate-100 shadow-[0_1px_3px_rgba(0,0,0,0.06)] px-4 py-4">
      <p className="text-[11.5px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
        Requirements matching this listing
      </p>

      <div className="space-y-2">
        {data.recommended.map((c) => (
          <MatchRow key={c.id} candidate={c} onOpen={() => router.push(`/v2/requirements/${c.requirementId}`)} />
        ))}
        {data.inProgress.map((c) => (
          <MatchRow key={c.id} candidate={c} onOpen={() => router.push(`/v2/requirements/${c.requirementId}`)} />
        ))}
      </div>

      {data.recommended.length === 0 && data.inProgress.length === 0 && (
        <p className="text-[12px] text-slate-400">No strong matches yet.</p>
      )}

      {data.weaker.length > 0 && (
        <button
          onClick={() => setShowWeaker((v) => !v)}
          className="mt-2 w-full text-center text-[11.5px] font-medium text-slate-400 py-1.5"
        >
          {showWeaker ? 'Hide' : 'Show'} weaker matches ({data.weaker.length})
        </button>
      )}
      {showWeaker && (
        <div className="space-y-2 mt-2">
          {data.weaker.map((c) => (
            <MatchRow key={c.id} candidate={c} onOpen={() => router.push(`/v2/requirements/${c.requirementId}`)} />
          ))}
        </div>
      )}
    </div>
  );
}