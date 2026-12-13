'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';

export type CollectionFilterValue = {
  query: string;
  type: 'ALL' | 'RENT' | 'SALE';
  bhk: string;
  furnishing: string;
  minP: string;
  maxP: string;
  sort: 'newest' | 'price-asc' | 'price-desc' | 'area-desc';
};

export const EMPTY_COLLECTION_FILTERS: CollectionFilterValue = {
  query: '',
  type: 'ALL',
  bhk: '',
  furnishing: '',
  minP: '',
  maxP: '',
  sort: 'newest',
};

/** Number of active filters, excluding the search text. */
function countActive(v: CollectionFilterValue) {
  let n = 0;
  if (v.type !== 'ALL') n++;
  if (v.bhk) n++;
  if (v.furnishing) n++;
  if (v.minP || v.maxP) n++;
  if (v.sort !== 'newest') n++;
  return n;
}

export function isCollectionFilterActive(v: CollectionFilterValue) {
  return v.query !== '' || countActive(v) > 0;
}

function priceNum(p: any): number | null {
  const n = parseInt(String(p ?? ''), 10);
  return isNaN(n) ? null : n;
}

/** Applies filters and sort to collection items (each item has a `listing`). */
export function applyCollectionFilters<T extends { listing: any }>(
  items: T[],
  v: CollectionFilterValue,
): T[] {
  const q = v.query.trim().toLowerCase();
  const unit = v.type === 'SALE' ? 100000 : 1;
  const lo = v.minP ? Number(v.minP) * unit : null;
  const hi = v.maxP ? Number(v.maxP) * unit : null;

  const out = items.filter((i) => {
    const l = i.listing ?? {};
    if (v.type !== 'ALL' && l.listingType !== v.type) return false;
    if (v.bhk && l.bhk !== v.bhk) return false;
    if (v.furnishing && l.furnishing !== v.furnishing) return false;
    if (q) {
      const hay = [l.area, l.city, l.location, l.building, l.bhk, l.propertySubType, l.refCode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (lo !== null || hi !== null) {
      const n = priceNum(l.price);
      if (n === null) return false;
      if (lo !== null && n < lo) return false;
      if (hi !== null && n > hi) return false;
    }
    return true;
  });

  const sorted = [...out];
  if (v.sort === 'price-asc') {
    sorted.sort(
      (a, b) =>
        (priceNum(a.listing?.price) ?? Number.MAX_SAFE_INTEGER) -
        (priceNum(b.listing?.price) ?? Number.MAX_SAFE_INTEGER),
    );
  } else if (v.sort === 'price-desc') {
    sorted.sort((a, b) => (priceNum(b.listing?.price) ?? -1) - (priceNum(a.listing?.price) ?? -1));
  } else if (v.sort === 'area-desc') {
    sorted.sort((a, b) => (b.listing?.areaSqft ?? 0) - (a.listing?.areaSqft ?? 0));
  }
  return sorted;
}

type Props = {
  value: CollectionFilterValue;
  onChange: (next: CollectionFilterValue) => void;
  bhkOptions: string[];
  furnishingOptions: string[];
  shown: number;
  total: number;
  rightSlot?: ReactNode;
};

export function CollectionFilters({
  value,
  onChange,
  bhkOptions,
  furnishingOptions,
  shown,
  total,
  rightSlot,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CollectionFilterValue>(value);
  const activeCount = countActive(value);

  function openSheet() {
    setDraft(value);
    setOpen(true);
  }

  function apply() {
    onChange({ ...draft, query: value.query }); // search text lives in the toolbar
    setOpen(false);
  }

  // Escape closes; lock background scroll while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const setD = (patch: Partial<CollectionFilterValue>) => setDraft((d) => ({ ...d, ...patch }));
  const unitLabel = draft.type === 'SALE' ? 'lakh' : '₹';

  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={value.query}
            onChange={(e) => onChange({ ...value, query: e.target.value })}
            placeholder="Search area, building, locality, BHK"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[13px] outline-none focus:border-emerald-600"
          />
        </div>

        <button
          onClick={openSheet}
          className="relative inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:border-slate-300"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters
          {activeCount > 0 && (
            <span className="ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-700 px-1.5 text-[11px] font-bold text-white">
              {activeCount}
            </span>
          )}
        </button>

        {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-400">
          {shown} of {total} saved
        </p>
        {isCollectionFilterActive(value) && (
          <button
            onClick={() => onChange(EMPTY_COLLECTION_FILTERS)}
            className="text-[12px] font-semibold text-emerald-700"
          >
            Clear all
          </button>
        )}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 md:items-center"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-xl md:rounded-2xl"
            >
              {/* header */}
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <p className="text-[15px] font-semibold text-slate-900">Filters</p>
                <button
                  onClick={() => setOpen(false)}
                  aria-label="Close filters"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* body */}
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
                <div>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-400">Listing type</p>
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                    {(['ALL', 'RENT', 'SALE'] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setD({ type: t })}
                        className={`h-9 rounded-lg px-4 text-[13px] font-semibold transition-colors ${
                          draft.type === t ? 'bg-emerald-700 text-white' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {t === 'ALL' ? 'All' : t === 'RENT' ? 'Rent' : 'Sale'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-slate-400">BHK</span>
                    <select
                      value={draft.bhk}
                      onChange={(e) => setD({ bhk: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-[13px] text-slate-700"
                    >
                      <option value="">Any</option>
                      {bhkOptions.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-slate-400">Furnishing</span>
                    <select
                      value={draft.furnishing}
                      onChange={(e) => setD({ furnishing: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-[13px] text-slate-700"
                    >
                      <option value="">Any</option>
                      {furnishingOptions.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div>
                  <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400">
                    Price ({unitLabel})
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={draft.minP}
                      onChange={(e) => setD({ minP: e.target.value.replace(/[^\d.]/g, '') })}
                      inputMode="decimal"
                      placeholder="Min"
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-emerald-600"
                    />
                    <input
                      value={draft.maxP}
                      onChange={(e) => setD({ maxP: e.target.value.replace(/[^\d.]/g, '') })}
                      inputMode="decimal"
                      placeholder="Max"
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-slate-400">Sort by</span>
                  <select
                    value={draft.sort}
                    onChange={(e) => setD({ sort: e.target.value as CollectionFilterValue['sort'] })}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-[13px] text-slate-700"
                  >
                    <option value="newest">Newest</option>
                    <option value="price-asc">Price: low to high</option>
                    <option value="price-desc">Price: high to low</option>
                    <option value="area-desc">Area: largest first</option>
                  </select>
                </label>
              </div>

              {/* footer */}
              <div className="flex items-center gap-3 border-t border-slate-100 px-5 py-4">
                <button
                  onClick={() => setDraft({ ...EMPTY_COLLECTION_FILTERS, query: value.query })}
                  className="h-10 rounded-xl px-3 text-[13px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  Reset
                </button>
                <button
                  onClick={apply}
                  className="h-10 flex-1 rounded-xl bg-emerald-700 text-[13px] font-semibold text-white hover:bg-emerald-800"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}