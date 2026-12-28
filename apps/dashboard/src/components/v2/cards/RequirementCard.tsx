'use client';

import { Zap, Lock, MapPin, Users, ChevronRight } from 'lucide-react';

export type Requirement = {
  id: string;
  transactionType: 'RENT' | 'SALE' | 'HEAVY_DEPOSIT' | 'PG' | 'LEASE';
  propertyType: 'RESIDENTIAL' | 'COMMERCIAL';
  propertySubType: string | null;
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMin: string | null;
  budgetMax: string | null;
  budgetConfidence: 'LOW' | 'MED' | 'HIGH';
  localities: string[];
  furnishing: string | null;
  urgency: 'NORMAL' | 'URGENT' | 'VERY_URGENT';
  constraints: string[];
  clientProfile: string | null;
  chainPolicy: 'DIRECT' | 'PLUS_ONE' | 'NO_PLUS_ONE' | 'UNKNOWN';
  status: 'ACTIVE' | 'STALE' | 'ARCHIVED';
  postCount: number;
  lastSeenAt: string;
  matchesMyInventory: boolean;
  matchedScore: number | null;
  matchedLocked?: boolean;
};

type Props = {
  requirement: Requirement;
  onView?: () => void;
  variant?: 'default' | 'match';
};

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const diff  = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7)   return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function updatedLabel(iso?: string | null): string {
  if (!iso) return '';
  const recent = Date.now() - new Date(iso).getTime() < 86400000;
  return recent ? `Updated ${timeAgo(iso)}` : `Updated ${dateLabel(iso)}`;
}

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

const RENTAL_TYPES = new Set(['RENT', 'PG', 'HEAVY_DEPOSIT', 'LEASE']);

function budgetParts(r: Requirement): { main: string; suffix: string } {
  const min = toRupees(r.budgetMin);
  const max = toRupees(r.budgetMax);
  const suffix = RENTAL_TYPES.has(r.transactionType) ? '/mo' : '';
  const prefix = r.budgetConfidence === 'LOW' ? '~' : '';
  if (min !== null && max !== null && min !== max) return { main: `${prefix}${formatINR(min)}–${formatINR(max)}`, suffix };
  if (min !== null) return { main: `${prefix}${formatINR(min)}+`, suffix };
  if (max !== null) return { main: `${prefix}Up to ${formatINR(max)}`, suffix };
  return { main: 'Budget N/A', suffix: '' };
}

function configLabel(r: Requirement): string {
  let bhk: string | null = null;
  if (r.bhkMin != null || r.bhkMax != null) {
    bhk = r.bhkMin != null && r.bhkMax != null && r.bhkMin !== r.bhkMax
      ? `${r.bhkMin}–${r.bhkMax} BHK`
      : `${r.bhkMin ?? r.bhkMax} BHK`;
  }
  const sub = r.propertySubType ? r.propertySubType.charAt(0).toUpperCase() + r.propertySubType.slice(1).toLowerCase() : null;
  return [bhk, sub].filter(Boolean).join(' ') || 'Any configuration';
}

function localityLabel(localities: string[]): string {
  if (!localities.length) return 'Any area';
  if (localities.length <= 2) return localities.join(', ');
  return `${localities.slice(0, 2).join(', ')} +${localities.length - 2}`;
}

const TXN_LABEL: Record<Requirement['transactionType'], string> = {
  RENT: 'Rent', SALE: 'Sale', PG: 'PG', LEASE: 'Lease', HEAVY_DEPOSIT: 'Heavy deposit',
};

const TXN_STYLE: Record<Requirement['transactionType'], string> = {
  RENT:          'text-indigo-700',
  SALE:          'text-violet-700',
  PG:            'text-sky-700',
  LEASE:         'text-amber-700',
  HEAVY_DEPOSIT: 'text-rose-700',
};

const CHAIN_LABEL: Record<Requirement['chainPolicy'], string | null> = {
  DIRECT: 'Direct', PLUS_ONE: '+1 OK', NO_PLUS_ONE: 'No +1', UNKNOWN: null,
};

export function RequirementCard({ requirement: r, onView, variant = 'default' }: Props) {
  const budget = budgetParts(r);
  const chain = CHAIN_LABEL[r.chainPolicy];
  const isUrgent = r.urgency === 'URGENT' || r.urgency === 'VERY_URGENT';
  const isMatch = variant === 'match';

  return (
    <button
      onClick={onView}
      className={[
        'group flex w-full flex-col rounded-2xl bg-white p-4 text-left transition-all',
        'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_16px_rgba(30,27,75,0.05)] hover:shadow-[0_2px_4px_rgba(0,0,0,0.05),0_8px_24px_rgba(30,27,75,0.08)]',
        isMatch ? 'ring-1 ring-indigo-200' : '',
      ].join(' ')}
    >
      {/* Label row */}
      <div className="flex items-center justify-between gap-2">
        <p className={`text-[12px] font-medium uppercase tracking-wide ${TXN_STYLE[r.transactionType]}`}>
          {TXN_LABEL[r.transactionType]} · {r.propertyType === 'COMMERCIAL' ? 'Commercial' : 'Residential'}
        </p>
        <div className="flex flex-shrink-0 items-center gap-2">
          <span className="text-[12px] text-slate-400">{updatedLabel(r.lastSeenAt)}</span>
          {isUrgent && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
              <Zap className="h-3 w-3" /> Urgent
            </span>
          )}
        </div>
      </div>

      {/* Title + budget */}
      <p className="mt-1 text-[17px] font-semibold leading-snug text-[#141233] truncate">{configLabel(r)}</p>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className="text-[20px] font-bold tracking-tight text-[#141233]">{budget.main}</span>
        {budget.suffix && <span className="text-[13px] text-slate-500">{budget.suffix}</span>}
      </div>

      {/* Attribute row */}
      <div className="mt-3 flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-[13px] text-slate-600">
          <MapPin className="h-4 w-4 flex-shrink-0 text-indigo-700" strokeWidth={1.75} />
          <span className="truncate">{localityLabel(r.localities)}</span>
        </div>
        {r.clientProfile && (
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <Users className="h-4 w-4 flex-shrink-0 text-indigo-700" strokeWidth={1.75} />
            <span className="truncate" title={r.clientProfile}>{r.clientProfile}</span>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3">
        {r.postCount > 1 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            Reposted ×{r.postCount}
          </span>
        )}
        {chain && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{chain}</span>
        )}
        {r.status !== 'ACTIVE' && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-500">
            {r.status.toLowerCase()}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          {r.matchedScore != null && (
            <span className={[
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
              r.matchedLocked ? 'bg-amber-50 text-amber-700'
                : r.matchesMyInventory ? 'bg-indigo-50 text-indigo-700'
                : 'bg-slate-100 text-slate-600',
            ].join(' ')}>
              {r.matchedLocked && <Lock className="h-3 w-3" />}
              {r.matchedScore}% match
            </span>
          )}
          <ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </button>
  );
}