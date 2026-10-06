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

/** Filters that live only in the sheet — drives the badge on the Filters button. */
function sheetFilterCount(v: RequirementFiltersValue): number {
  let n = 0;
  if (v.propertyType) n++;
  n += v.bhk?.length ?? 0;
  if (v.minBudget || v.maxBudget) n++;
  n += v.chainPolicy?.length ?? 0;
  if (v.freshness && v.freshness !== 'ACTIVE') n++;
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
        'h-9 flex-shrink-0 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-all',
        active
          ? 'bg-[#0B1F14] text-white'
          : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:ring-slate-300',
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
    <div className="grid rounded-xl bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.label}
          onClick={() => onChange(o.value)}
          className={[
            'h-9 rounded-lg text-[13px] font-semibold transition-all',
            value === o.value ? 'bg-white text-[#0B1F14] shadow-sm' : 'text-slate-500',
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
      <p className="mb-2.5 text-[14px] font-semibold text-[#0B1F14]">{title}</p>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export default function RequirementFilters({ value, onChange }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<RequirementFiltersValue>(value);
  const [localityInput, setLocalityInput] = useState(value.locality ?? '');
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    setDraft(value);
    setLocalityInput(value.locality ?? '');
  }, [value]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  /* ── instant actions ── */
  function commit(next: RequirementFiltersValue) { onChange(next); }

  function submitLocality() {
    const loc = localityInput.trim() || undefined;
    if (loc !== value.locality) commit({ ...value, locality: loc });
  }

  /* ── sheet actions ── */
  function openSheet() { setDraft(value); setSheetOpen(true); }
  function applySheet() { commit({ ...draft, locality: value.locality, transactionType: value.transactionType, region: value.region }); setSheetOpen(false); }
  function resetSheet() {
    setDraft({ locality: value.locality, transactionType: value.transactionType, region: value.region, freshness: 'ACTIVE' });
  }
  function clearAll() {
    setLocalityInput('');
    commit({ freshness: 'ACTIVE' });
    setSheetOpen(false);
  }

  /* ── applied-filter chips ── */
  const applied: { key: string; label: string; remove: () => void }[] = [];
  if (value.locality) applied.push({ key: 'loc', label: value.locality, remove: () => commit({ ...value, locality: undefined }) });
  if (value.propertyType) applied.push({
    key: 'pt', label: value.propertyType === 'COMMERCIAL' ? 'Commercial' : 'Residential',
    remove: () => commit({ ...value, propertyType: undefined }),
  });
  (value.bhk ?? []).forEach((b) => applied.push({
    key: `bhk-${b}`, label: `${b} BHK`, remove: () => commit({ ...value, bhk: toggle(value.bhk, b) }),
  }));
  if (value.minBudget || value.maxBudget) applied.push({
    key: 'budget',
    label: value.minBudget && value.maxBudget
      ? `${compactINR(value.minBudget)}–${compactINR(value.maxBudget)}`
      : value.minBudget ? `From ${compactINR(value.minBudget)}` : `Up to ${compactINR(value.maxBudget)}`,
    remove: () => commit({ ...value, minBudget: undefined, maxBudget: undefined }),
  });
  (value.chainPolicy ?? []).forEach((c) => applied.push({
    key: `cp-${c}`, label: CHAIN_POLICY_OPTIONS.find((o) => o.value === c)?.label ?? c,
    remove: () => commit({ ...value, chainPolicy: toggle(value.chainPolicy, c) }),
  }));
  if (value.freshness && value.freshness !== 'ACTIVE') applied.push({
    key: 'fresh', label: FRESHNESS_OPTIONS.find((f) => f.value === value.freshness)?.label ?? value.freshness,
    remove: () => commit({ ...value, freshness: 'ACTIVE' }),
  });

  const badge = sheetFilterCount(value);
  const draftCount = sheetFilterCount(draft);

  return (
    <div className="rounded-[28px] bg-indigo-50/45 px-[var(--gutter)] pt-3 pb-3 backdrop-blur-xl ring-1 ring-inset ring-indigo-100/50 shadow-[0_1px_24px_rgba(30,27,75,0.10)]">

      {/* ── Row 1: search + filters button ── */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={localityInput}
            onChange={(e) => setLocalityInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitLocality(); }}
            onBlur={submitLocality}
            placeholder="Search locality, e.g. Andheri West"
            enterKeyHint="search"
            className="h-11 w-full rounded-full bg-white pl-10 pr-10 text-[14px] text-slate-800 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
          {localityInput && (
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setLocalityInput(''); commit({ ...value, locality: undefined }); }}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          onClick={openSheet}
          className={[
            'relative flex h-11 flex-shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-all',
            badge > 0 ? 'bg-[#141233] text-white' : 'bg-white text-[#141233] ring-1 ring-inset ring-slate-200',
          ].join(' ')}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Filters</span>
          {badge > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-500 px-1 text-[11px] font-bold text-white">
              {badge}
            </span>
          )}
        </button>
      </div>

      {/* ── Row 2: instant transaction-type chips ── */}
      <div className="-mx-[var(--gutter)] mt-3 flex gap-2 overflow-x-auto px-[var(--gutter)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
        <Chip
          active={value.region !== 'ALL'}
          onClick={() => commit({ ...value, region: value.region === 'ALL' ? 'MUMBAI' : 'ALL' })}
        >
          Greater Mumbai
        </Chip>
        <Chip active={!value.transactionType?.length} onClick={() => commit({ ...value, transactionType: [] })}>
          All types
        </Chip>
        {TRANSACTION_TYPE_OPTIONS.map((o) => (
          <Chip
            key={o.value}
            active={value.transactionType?.includes(o.value) ?? false}
            onClick={() => commit({ ...value, transactionType: toggle(value.transactionType, o.value) })}
          >
            {o.label}
          </Chip>
        ))}
      </div>

      {/* ── Row 3: applied filters ── */}
      {applied.length > 0 && (
        <div className="-mx-[var(--gutter)] mt-2.5 flex items-center gap-1.5 overflow-x-auto px-[var(--gutter)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {applied.map((a) => (
            <button
              key={a.key}
              onClick={a.remove}
              className="inline-flex h-7 flex-shrink-0 items-center gap-1 rounded-full bg-indigo-100/70 pl-3 pr-2 text-[12px] font-medium text-indigo-900 hover:bg-indigo-100"
            >
              {a.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          <button onClick={clearAll} className="h-7 flex-shrink-0 px-2 text-[12px] font-medium text-slate-500 hover:text-slate-800">
            Clear all
          </button>
        </div>
      )}

      {/* ── FILTER SHEET ── */}
      {sheetOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/10 backdrop-blur-[10px] sm:items-center" onClick={() => setSheetOpen(false)}>
          <div className="flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-indigo-50/55 backdrop-blur-2xl ring-1 ring-inset ring-indigo-100/60 shadow-[0_8px_40px_rgba(30,27,75,0.20)] sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="flex-shrink-0 px-5 pt-3">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-center justify-between">
                <p className="text-[17px] font-bold text-[#141233]">Filters</p>
                <div className="flex items-center gap-1">
                  {draftCount > 0 && (
                                       <button onClick={resetSheet} className="h-8 rounded-full px-3 text-[13px] font-medium text-slate-600 hover:bg-white/40">Reset</button>
                  )}
                  <button onClick={() => setSheetOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/40" aria-label="Close">
                    <X className="h-4 w-4 text-slate-500" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 divide-y divide-indigo-100/50 overflow-y-auto px-5">
              <Section title="Property type">
                <Segmented
                  options={PROPERTY_TYPE_OPTIONS}
                  value={draft.propertyType}
                  onChange={(v) => setDraft((d) => ({ ...d, propertyType: v }))}
                />
              </Section>

              <Section title="BHK">
                <div className="flex flex-wrap gap-2">
                  {BHK_OPTIONS.map((b) => (
                    <Chip key={b} active={draft.bhk?.includes(b) ?? false} onClick={() => setDraft((d) => ({ ...d, bhk: toggle(d.bhk, b) }))}>
                      {b} BHK
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Client budget">
                <div className="grid grid-cols-2 gap-2">
                  {(['minBudget', 'maxBudget'] as const).map((k) => (
                    <div key={k} className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">₹</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder={k === 'minBudget' ? 'Min' : 'Max'}
                        value={draft[k] ?? ''}
                        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value || undefined }))}
                        className="h-11 w-full rounded-xl bg-white/55 pl-8 pr-3 text-[14px] text-slate-800 ring-1 ring-inset ring-indigo-100/60 focus:outline-none focus:ring-2 focus:ring-indigo-400"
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
                      onClick={() => setDraft((d) => ({ ...d, chainPolicy: toggle(d.chainPolicy, o.value) }))}>
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Freshness">
                <Segmented
                  options={FRESHNESS_OPTIONS}
                  value={draft.freshness ?? 'ACTIVE'}
                  onChange={(v) => setDraft((d) => ({ ...d, freshness: v }))}
                />
                <p className="mt-2 text-[12px] text-slate-500">
                  Requirements go stale after 7 days without a repost and are archived at 30.
                </p>
              </Section>
            </div>

            {/* Footer */}
            <div className="flex-shrink-0 border-t border-indigo-100/50 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
              <button
                onClick={applySheet}
                className="h-12 w-full rounded-xl bg-[#141233] text-[15px] font-semibold text-white active:opacity-90"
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