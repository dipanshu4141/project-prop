'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';

export type RequirementFreshness = 'ACTIVE' | 'STALE' | 'ARCHIVED' | 'ALL';

export type RequirementFiltersValue = {
  transactionType?: string[];
  propertyType?: 'RESIDENTIAL' | 'COMMERCIAL';
  bhk?: string[];
  locality?: string;
  minBudget?: string;
  maxBudget?: string;
  freshness?: RequirementFreshness;
  chainPolicy?: string[];
  region?: 'MUMBAI' | 'ALL';
  search?: string;
};

type Props = {
  value: RequirementFiltersValue;
  onChange: (v: RequirementFiltersValue) => void;
};

const TRANSACTION_TYPE_OPTIONS = [
  { label: 'Rent',          value: 'RENT' },
  { label: 'Sale',          value: 'SALE' },
  { label: 'PG',            value: 'PG' },
  { label: 'Lease',         value: 'LEASE' },
  { label: 'Heavy deposit', value: 'HEAVY_DEPOSIT' },
];

const BHK_OPTIONS = ['1', '1.5', '2', '2.5', '3', '3.5', '4'];

const FRESHNESS_OPTIONS: { label: string; value: RequirementFreshness }[] = [
  { label: 'Active',   value: 'ACTIVE' },
  { label: 'Stale',    value: 'STALE' },
  { label: 'Archived', value: 'ARCHIVED' },
  { label: 'All',      value: 'ALL' },
];

const CHAIN_POLICY_OPTIONS = [
  { label: 'Direct',  value: 'DIRECT' },
  { label: '+1 OK',   value: 'PLUS_ONE' },
  { label: 'No +1',   value: 'NO_PLUS_ONE' },
  { label: 'Unknown', value: 'UNKNOWN' },
];

const PROPERTY_TYPE_OPTIONS = [
  { label: 'Any',         value: undefined },
  { label: 'Residential', value: 'RESIDENTIAL' as const },
  { label: 'Commercial',  value: 'COMMERCIAL' as const },
];

function toggle(arr: string[] | undefined, v: string): string[] {
  const a = arr ?? [];
  return a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
}

function compactINR(raw?: string): string {
  const n = Number(raw);
  if (!raw || isNaN(n)) return '';
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000)    return `₹${(n / 100_000).toFixed(1)}L`;
  if (n >= 1_000)      return `₹${(n / 1_000).toFixed(0)}k`;
  return `₹${n}`;
}

/** Count of active filters inside the popup — drives the badge on the Filters button. */
function activeCount(v: RequirementFiltersValue): number {
  let n = 0;
  n += v.transactionType?.length ?? 0;
  if (v.region === 'ALL') n++;
  if (v.propertyType) n++;
  n += v.bhk?.length ?? 0;
  if (v.minBudget || v.maxBudget) n++;
  n += v.chainPolicy?.length ?? 0;
  if (v.freshness && v.freshness !== 'ACTIVE') n++;
  if (v.search) n++;
  return n;
}

/* ------------------------------------------------------------------ */
/* PRIMITIVES                                                          */
/* ------------------------------------------------------------------ */

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={[
        'h-8 flex-shrink-0 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150',
        active
          ? 'bg-indigo-700 text-white hover:bg-indigo-800'
          : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string | undefined>({
  options, value, onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid rounded-lg bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.label}
          onClick={() => onChange(o.value)}
          className={[
            'h-8 rounded-md text-[13px] font-medium transition-all duration-150',
            value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          ].join(' ')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-4">
      <p className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {children}
    </div>
  );
}

const INPUT =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14px] text-slate-800 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100';

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export default function RequirementFilters({ value, onChange }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<RequirementFiltersValue>(value);
  const [localityInput, setLocalityInput] = useState(value.locality ?? '');
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  // Keep the search box in step with the applied locality.
  useEffect(() => {
    setLocalityInput(value.locality ?? '');
  }, [value.locality]);

  // Escape closes; lock background scroll while the sheet is open.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [sheetOpen]);

  /* ── locality (instant) ── */
  function submitLocality() {
    const loc = localityInput.trim() || undefined;
    if (loc !== value.locality) onChange({ ...value, locality: loc });
  }

  /* ── sheet ── */
  function openSheet() {
    setDraft(value);
    setSheetOpen(true);
  }
  function applySheet() {
    onChange({ ...draft, locality: value.locality });
    setSheetOpen(false);
  }
  function resetSheet() {
    setDraft({ locality: value.locality, search: value.search, freshness: 'ACTIVE' });
  }
  function clearAll() {
    setLocalityInput('');
    onChange({ freshness: 'ACTIVE' });
  }

  const setD = (patch: Partial<RequirementFiltersValue>) => setDraft((d) => ({ ...d, ...patch }));

  /* ── applied-filter chips ── */
  const applied: { key: string; label: string; remove: () => void }[] = [];
  if (value.locality) applied.push({
    key: 'loc', label: value.locality,
    remove: () => { setLocalityInput(''); onChange({ ...value, locality: undefined }); },
  });
  (value.transactionType ?? []).forEach((t) => applied.push({
    key: `tt-${t}`, label: TRANSACTION_TYPE_OPTIONS.find((o) => o.value === t)?.label ?? t,
    remove: () => onChange({ ...value, transactionType: toggle(value.transactionType, t) }),
  }));
  if (value.propertyType) applied.push({
    key: 'pt', label: value.propertyType === 'COMMERCIAL' ? 'Commercial' : 'Residential',
    remove: () => onChange({ ...value, propertyType: undefined }),
  });
  (value.bhk ?? []).forEach((b) => applied.push({
    key: `bhk-${b}`, label: `${b} BHK`,
    remove: () => onChange({ ...value, bhk: toggle(value.bhk, b) }),
  }));
  if (value.minBudget || value.maxBudget) applied.push({
    key: 'budget',
    label: value.minBudget && value.maxBudget
      ? `${compactINR(value.minBudget)}–${compactINR(value.maxBudget)}`
      : value.minBudget ? `From ${compactINR(value.minBudget)}` : `Up to ${compactINR(value.maxBudget)}`,
    remove: () => onChange({ ...value, minBudget: undefined, maxBudget: undefined }),
  });
  (value.chainPolicy ?? []).forEach((c) => applied.push({
    key: `cp-${c}`, label: CHAIN_POLICY_OPTIONS.find((o) => o.value === c)?.label ?? c,
    remove: () => onChange({ ...value, chainPolicy: toggle(value.chainPolicy, c) }),
  }));
  if (value.freshness && value.freshness !== 'ACTIVE') applied.push({
    key: 'fresh', label: FRESHNESS_OPTIONS.find((f) => f.value === value.freshness)?.label ?? value.freshness,
    remove: () => onChange({ ...value, freshness: 'ACTIVE' }),
  });
  if (value.region === 'ALL') applied.push({
    key: 'region', label: 'All regions',
    remove: () => onChange({ ...value, region: 'MUMBAI' }),
  });


  if (value.search) applied.push({
    key: 'search', label: `"${value.search}"`,
    remove: () => onChange({ ...value, search: undefined }),
  });

  const badge = activeCount(value);
  const draftCount = activeCount(draft);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3 pb-3 shadow-sm">

      {/* Row 1: search + Filters button */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={localityInput}
            onChange={(e) => setLocalityInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitLocality(); }}
            onBlur={submitLocality}
            placeholder="Search locality, e.g. Andheri West"
            enterKeyHint="search"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-9 text-[14px] text-slate-800 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          {localityInput && (
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setLocalityInput(''); onChange({ ...value, locality: undefined }); }}
              className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          onClick={openSheet}
          className={[
            'flex h-10 flex-shrink-0 items-center gap-2 rounded-lg border px-3.5 text-[14px] font-medium transition-colors',
            badge > 0
              ? 'border-indigo-700 bg-indigo-700 text-white hover:bg-indigo-800'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
          ].join(' ')}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Filters</span>
          {badge > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-semibold text-indigo-800">
              {badge}
            </span>
          )}
        </button>
      </div>

      {/* Row 2: applied filters */}
      {applied.length > 0 && (
        <div className="-mx-4 mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 px-4 pt-3 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {applied.map((a) => (
            <button
              key={a.key}
              onClick={a.remove}
              className="inline-flex h-7 flex-shrink-0 items-center gap-1.5 rounded-md bg-indigo-50 pl-2.5 pr-2 text-[12px] font-medium text-indigo-800 transition-colors hover:bg-indigo-100"
            >
              {a.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          <button onClick={clearAll} className="h-7 flex-shrink-0 px-2 text-[12px] font-medium text-slate-500 hover:text-slate-900">
            Clear all
          </button>
        </div>
      )}

      {/* Filter popup */}
      {sheetOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => setSheetOpen(false)}>
          <div
            className="flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex-shrink-0 px-5 pt-3">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-center justify-between">
                <p className="text-[17px] font-semibold text-slate-900">Filters</p>
                <div className="flex items-center gap-1">
                  {draftCount > 0 && (
                    <button onClick={resetSheet} className="h-8 rounded-md px-2.5 text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">Reset</button>
                  )}
                  <button onClick={() => setSheetOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100" aria-label="Close">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5">
              <Section title="Search">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={draft.search ?? ''}
                    onChange={(e) => setD({ search: e.target.value || undefined })}
                    placeholder="Area, building, client need…"
                    className={`${INPUT} pl-9`}
                  />
                </div>
              </Section>

              <Section title="Region">
                <Chip active={draft.region !== 'ALL'} onClick={() => setD({ region: draft.region === 'ALL' ? 'MUMBAI' : 'ALL' })}>
                  Greater Mumbai
                </Chip>
              </Section>

              <Section title="Listing type">
                <div className="flex flex-wrap gap-2">
                  <Chip active={!draft.transactionType?.length} onClick={() => setD({ transactionType: [] })}>
                    All types
                  </Chip>
                  {TRANSACTION_TYPE_OPTIONS.map((o) => (
                    <Chip key={o.value} active={draft.transactionType?.includes(o.value) ?? false}
                      onClick={() => setD({ transactionType: toggle(draft.transactionType, o.value) })}>
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Property type">
                <Segmented
                  options={PROPERTY_TYPE_OPTIONS}
                  value={draft.propertyType}
                  onChange={(v) => setD({ propertyType: v })}
                />
              </Section>

              <Section title="BHK">
                <div className="flex flex-wrap gap-2">
                  {BHK_OPTIONS.map((b) => (
                    <Chip key={b} active={draft.bhk?.includes(b) ?? false} onClick={() => setD({ bhk: toggle(draft.bhk, b) })}>
                      {b} BHK
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Client budget">
                <div className="grid grid-cols-2 gap-2">
                  {(['minBudget', 'maxBudget'] as const).map((k) => (
                    <div key={k} className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">₹</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder={k === 'minBudget' ? 'Min' : 'Max'}
                        value={draft[k] ?? ''}
                        onChange={(e) => setD({ [k]: e.target.value || undefined })}
                        className={`${INPUT} pl-7`}
                      />
                    </div>
                  ))}
                </div>
                {(draft.minBudget || draft.maxBudget) && (
                  <p className="mt-2 text-[12px] text-slate-500">
                    {compactINR(draft.minBudget) || 'Any'} – {compactINR(draft.maxBudget) || 'Any'}
                  </p>
                )}
              </Section>

              <Section title="Chain policy">
                <div className="flex flex-wrap gap-2">
                  {CHAIN_POLICY_OPTIONS.map((o) => (
                    <Chip key={o.value} active={draft.chainPolicy?.includes(o.value) ?? false}
                      onClick={() => setD({ chainPolicy: toggle(draft.chainPolicy, o.value) })}>
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Freshness">
                <Segmented
                  options={FRESHNESS_OPTIONS}
                  value={draft.freshness ?? 'ACTIVE'}
                  onChange={(v) => setD({ freshness: v })}
                />
                <p className="mt-2 text-[12px] text-slate-500">
                  Requirements go stale after 7 days without a repost and are archived at 30.
                </p>
              </Section>
            </div>

            {/* Footer */}
            <div className="flex-shrink-0 border-t border-slate-100 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
              <button
                onClick={applySheet}
                className="h-11 w-full rounded-lg bg-indigo-700 text-[15px] font-semibold text-white transition-colors hover:bg-indigo-800 active:opacity-90"
              >
                Show results
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}