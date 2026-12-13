'use client';

import useSWR from 'swr';
import { fetcher } from '@/lib/fetcher';
import { apiPost } from '@/lib/api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PropertyCard, type Property } from '@/components/v2/cards/PropertyCard';
import { ShareMultiplePropertiesModal } from '@/components/v2/property/ShareMultiplePropertiesModal';
import { X, ChevronLeft, ChevronRight, Share2, ArrowUpDown, CheckSquare, List, LayoutGrid } from 'lucide-react';
import PropertyFilters, { type PropertyFiltersValue, type DatePreset } from './PropertyFilters';

/* ------------------------------------------------------------------ */
/* CONSTANTS                                                           */
/* ------------------------------------------------------------------ */

const LIMIT         = 12;
const SCROLL_KEY    = 'properties-scroll-y';
const SELECTION_KEY = 'property-selection';
const DENSITY_KEY   = 'properties-mobile-density';
const LONG_PRESS_MS = 450;

const FURNISHING_VALUES = ['UNFURNISHED', 'SEMI_FURNISHED', 'FULLY_FURNISHED'] as const;
const DATE_PRESETS: DatePreset[] = ['TODAY', 'LAST_7_DAYS', 'LAST_14_DAYS', 'LAST_30_DAYS'];

const SORT_OPTIONS = [
  { label: 'Last seen',          value: 'last_seen'  },
  { label: 'Urgent first',       value: 'urgent'     },
  { label: 'Price: low to high', value: 'price_asc'  },
  { label: 'Price: high to low', value: 'price_desc' },
];

/* ------------------------------------------------------------------ */
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */

function parseArray(v: string | null): string[] {
  if (!v) return [];
  return v.split(',').filter(Boolean);
}

function serializeArray(v?: string[]): string | undefined {
  if (!v || v.length === 0) return undefined;
  return v.join(',');
}

function parseEnumArray<T extends readonly string[]>(raw: string | null, allowed: T): T[number][] {
  if (!raw) return [];
  const set = new Set(allowed);
  return raw.split(',').filter((v): v is T[number] => set.has(v));
}

function updateParam(params: URLSearchParams, key: string, value: string | number): string {
  const p = new URLSearchParams(params.toString());
  p.set(key, String(value));
  return p.toString();
}

function buildPageRange(current: number, total: number): (number | 'e')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | 'e')[] = [1];
  if (current > 3) pages.push('e');
  const start = Math.max(2, current - 1);
  const end   = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (current < total - 2) pages.push('e');
  pages.push(total);
  return pages;
}

/* ------------------------------------------------------------------ */
/* SUB-COMPONENTS                                                      */
/* ------------------------------------------------------------------ */

function SkeletonCard({ compact }: { compact: boolean }) {
  return (
    <div className={`rounded-xl border border-slate-200/80 bg-white shadow-sm ${compact ? 'p-3' : 'p-5'}`}>
      <div className="h-3 w-20 rounded-full bg-slate-100 animate-pulse" />
      <div className={`${compact ? 'mt-3' : 'mt-4'} h-5 w-24 rounded-full bg-slate-100 animate-pulse`} />
      <div className="mt-2 h-3.5 w-32 rounded-full bg-slate-100 animate-pulse" />
      {!compact && <div className="mt-3 h-3 w-40 rounded-full bg-slate-100 animate-pulse" />}
      <div className="mt-4 h-px bg-slate-100" />
      <div className="mt-3 h-6 w-20 rounded-full bg-slate-100 animate-pulse" />
    </div>
  );
}

function PageBtn({
  children, active, disabled, onClick, 'aria-label': ariaLabel,
}: {
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  'aria-label'?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={[
        'flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-[13px] font-semibold transition-all',
        active ? 'bg-[#0B1F14] text-white' : 'bg-white text-slate-600 hover:bg-slate-100',
        disabled ? 'opacity-40 cursor-not-allowed' : '',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* MAIN COMPONENT                                                      */
/* ------------------------------------------------------------------ */

export default function PropertiesClient({
  onSelectingChange,
}: {
  onSelectingChange?: (active: boolean) => void;
} = {}) {
  const router       = useRouter();
  const searchParams = useSearchParams();

  const sort = searchParams.get('sort') || 'last_seen';
  const page = Number(searchParams.get('page') || 1);

  const [shareOpen, setShareOpen] = useState(false);

  // Mobile only: 1 card per row (default) or 2. Saved so it survives a refresh.
  const [density, setDensity] = useState<1 | 2>(1);

  // Long-press (touch) to start selecting. Mobile has no Select button.
  const pressTimer      = useRef<number | null>(null);
  const longPressFired  = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DENSITY_KEY);
      if (saved === '1' || saved === '2') setDensity(saved === '2' ? 2 : 1);
    } catch {}
  }, []);

  function changeDensity(next: 1 | 2) {
    setDensity(next);
    try { localStorage.setItem(DENSITY_KEY, String(next)); } catch {}
  }

  // Below md: 1 or 2 columns, chosen by the user. md and up: unchanged.
  const gridCls = density === 2
    ? 'grid grid-cols-2 gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-3'
    : 'grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3';

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('limit', LIMIT.toString());
    params.set('sort', sort);
    return `/api/catalog/listings?${params.toString()}`;
  }, [searchParams, sort]);

  const { data, isLoading } = useSWR<{ items: Property[]; total: number; pages: number }>(
    apiUrl,
    fetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: true, dedupingInterval: 30000, keepPreviousData: true },
  );

  const loading = isLoading && !data;
  const items   = data?.items ?? [];
  const total   = data?.total ?? 0;
  const pages   = data?.pages ?? 1;

  const [savedMap,      setSavedMap]      = useState<Record<string, boolean>>({});
  const [navigatingId,  setNavigatingId]  = useState<string | null>(null);
  const [selectedMap,   setSelectedMap]   = useState<Record<string, Property | null>>({});
  const [selectionMode, setSelectionMode] = useState(false);

  const selectedCount = Object.keys(selectedMap).length;
    useEffect(() => {
    onSelectingChange?.(selectionMode);
  }, [selectionMode, onSelectingChange]);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SELECTION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Object.keys(parsed).length > 0) {
          setSelectedMap(parsed);
          setSelectionMode(true);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      if (Object.keys(selectedMap).length > 0) sessionStorage.setItem(SELECTION_KEY, JSON.stringify(selectedMap));
      else sessionStorage.removeItem(SELECTION_KEY);
    } catch {}
  }, [selectedMap]);

  useEffect(() => {
    if (selectedCount > 0) setSelectionMode(true);
  }, [selectedCount]);

  useEffect(() => {
    if (items.length === 0) return;
    setSelectedMap((prev) => {
      let changed = false;
      const copy = { ...prev };
      items.forEach((p) => {
        if (copy[p.id] === null) { copy[p.id] = p; changed = true; }
      });
      return changed ? copy : prev;
    });
  }, [items]);

  useEffect(() => {
    if (items.length === 0) return;
    apiPost<Record<string, boolean>>('/collections/saved-status/batch', { listingIds: items.map((p) => p.id) })
      .then(setSavedMap)
      .catch(() => {});
  }, [items]);

  useEffect(() => {
    if (!data || page >= pages) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', String(page + 1));
    params.set('limit', LIMIT.toString());
    fetcher(`/api/catalog/listings?${params.toString()}`).catch(() => {});
  }, [data, page, pages, searchParams]);

  function toggleSelect(property: Property) {
    setSelectedMap((prev) => {
      const copy = { ...prev };
      if (copy[property.id]) delete copy[property.id];
      else copy[property.id] = property;
      return copy;
    });
  }

  function clearSelection() {
    setSelectedMap({});
    setSelectionMode(false);
    sessionStorage.removeItem(SELECTION_KEY);
  }

  function openProperty(id: string) {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    setNavigatingId(id);
    router.push(`/v2/properties/${id}`);
  }

  /* ── long-press (touch only) ── */

  function startPress(e: React.PointerEvent, property: Property) {
    if (e.pointerType !== 'touch' || selectionMode) return;
    longPressFired.current = false;
    cancelPress();
    pressTimer.current = window.setTimeout(() => {
      longPressFired.current = true;
      setSelectionMode(true);
      toggleSelect(property);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(10);
    }, LONG_PRESS_MS);
  }

  function cancelPress() {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  const filters: PropertyFiltersValue = useMemo(() => {
    const rawPreset = searchParams.get('datePreset');
    return {
      listingType:
        searchParams.get('listingType') === 'RENT' || searchParams.get('listingType') === 'SALE'
          ? (searchParams.get('listingType') as 'RENT' | 'SALE') : undefined,
      propertyCategory:
        searchParams.get('propertyCategory') === 'RESIDENTIAL' || searchParams.get('propertyCategory') === 'COMMERCIAL'
          ? (searchParams.get('propertyCategory') as 'RESIDENTIAL' | 'COMMERCIAL') : undefined,
      q:          searchParams.get('q')        || undefined,
      minPrice:   searchParams.get('minPrice') || undefined,
      maxPrice:   searchParams.get('maxPrice') || undefined,
      bhk:        parseArray(searchParams.get('bhk')),
      furnishing: parseEnumArray(searchParams.get('furnishing'), FURNISHING_VALUES),
      tenantTypes:        parseArray(searchParams.get('tenantTypes')),
      tenantRestrictions: parseArray(searchParams.get('tenantRestrictions')),
      datePreset: DATE_PRESETS.includes(rawPreset as DatePreset) ? (rawPreset as DatePreset) : undefined,
      fromDate:   searchParams.get('fromDate') || undefined,
      toDate:     searchParams.get('toDate')   || undefined,
      source: (['private', 'groups'].includes(searchParams.get('source') ?? '')
        ? searchParams.get('source')
        : 'all') as 'all' | 'private' | 'groups',
      region: searchParams.get('region') === 'ALL' ? 'ALL' : 'MUMBAI',
    };
  }, [searchParams]);

  function applyFilters(next: PropertyFiltersValue) {
    const params = new URLSearchParams();
    params.set('page', '1');
    params.set('sort', sort);
    if (next.listingType)      params.set('listingType',      next.listingType);
    if (next.propertyCategory) params.set('propertyCategory', next.propertyCategory);
    if (next.q)                params.set('q',                next.q);
    if (next.minPrice)         params.set('minPrice',         next.minPrice);
    if (next.maxPrice)         params.set('maxPrice',         next.maxPrice);
    const bhk = serializeArray(next.bhk);
    if (bhk) params.set('bhk', bhk);
    const furnishing = serializeArray(next.furnishing);
    if (furnishing) params.set('furnishing', furnishing);
    const tenantTypes = serializeArray(next.tenantTypes);
    if (tenantTypes) params.set('tenantTypes', tenantTypes);
    const tenantRestrictions = serializeArray(next.tenantRestrictions);
    if (tenantRestrictions) params.set('tenantRestrictions', tenantRestrictions);
    if (next.datePreset) {
      params.set('datePreset', next.datePreset);
    } else {
      if (next.fromDate) params.set('fromDate', next.fromDate);
      if (next.toDate)   params.set('toDate',   next.toDate);
    }
    if (next.source && next.source !== 'all') params.set('source', next.source);
    if (next.region === 'ALL') params.set('region', 'ALL');
    router.push(`?${params.toString()}`);
  }

  return (
    <>
      {/* ── FILTERS — in flow on mobile, sticky on desktop ── */}
      <div className="lg:sticky lg:top-0 lg:z-20 lg:-mx-[var(--gutter)]">
        <PropertyFilters value={filters} onChange={applyFilters} />
      </div>

      {/* ── TOOLBAR ── */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[14px] text-slate-500">
          <span className="text-[18px] font-bold text-[#0B1F14]">{loading ? '—' : total.toLocaleString('en-IN')}</span>{' '}
          properties
        </p>
        <div className="flex items-center gap-2">
          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <select
              value={sort}
              onChange={(e) => {
                const params = new URLSearchParams(searchParams.toString());
                params.set('sort', e.target.value);
                params.set('page', '1');
                router.push(`?${params.toString()}`);
              }}
              aria-label="Sort"
              className="h-9 appearance-none rounded-full bg-white pl-8 pr-4 text-[13px] font-medium text-slate-700 ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {/* Mobile only: cards per row */}
          <div
            role="group"
            aria-label="Cards per row"
            className="flex items-center rounded-full bg-white p-0.5 ring-1 ring-inset ring-slate-200 md:hidden"
          >
            <button
              type="button"
              aria-pressed={density === 1}
              aria-label="One card per row"
              onClick={() => changeDensity(1)}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${density === 1 ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'}`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-pressed={density === 2}
              aria-label="Two cards per row"
              onClick={() => changeDensity(2)}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${density === 2 ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'}`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>

          {/* Desktop: explicit Select button. Mobile: hidden, long-press a card instead. */}
          <button
            onClick={() => (selectionMode ? clearSelection() : setSelectionMode(true))}
            className={[
              'hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all md:inline-flex',
              selectionMode ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200',
            ].join(' ')}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            {selectionMode ? 'Cancel' : 'Select'}
          </button>
        </div>
      </div>

      {/* ── GRID ── */}
      <div className={`mt-4 ${selectedCount > 0 ? 'pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-0' : ''}`}>
        {loading && (
          <div className={gridCls}>
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} compact={density === 2} />)}
          </div>
        )}

        {!loading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-3xl bg-white px-6 py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">🏠</div>
            <p className="text-[15px] font-semibold text-[#0B1F14]">No properties found</p>
            <p className="mt-1 max-w-xs text-[13px] text-slate-500">Try widening your filters, or add a listing yourself.</p>
          </div>
        )}

        {items.length > 0 && (
          <div className={gridCls}>
            {items.map((property) => (
              <div
                key={property.id}
                className="relative cursor-pointer select-none [-webkit-touch-callout:none]"
                onMouseEnter={() => router.prefetch(`/v2/properties/${property.id}`)}
                onPointerDown={(e) => startPress(e, property)}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={(e) => { if (longPressFired.current || pressTimer.current !== null) e.preventDefault(); }}
                // After a long-press, swallow the click that follows the release
                // so the card doesn't also open or toggle again.
                onClickCapture={(e) => {
                  if (longPressFired.current) {
                    e.stopPropagation();
                    e.preventDefault();
                    longPressFired.current = false;
                  }
                }}
                onClick={() => { if (!selectionMode) openProperty(property.id); }}
              >
                <PropertyCard
                  property={property}
                  selectionMode={selectionMode}
                  selected={Boolean(selectedMap[property.id])}
                  savedInCollection={savedMap[property.id] ?? false}
                  compact={density === 2}
                  onToggleSelect={() => toggleSelect(property)}
                  onView={() => openProperty(property.id)}
                />
                {navigatingId === property.id && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-white/70 backdrop-blur-[1px]">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {pages > 1 && (
          <div className="mt-8 mb-4 flex items-center justify-center gap-1">
            <PageBtn disabled={page <= 1} onClick={() => router.push(`?${updateParam(searchParams, 'page', page - 1)}`)} aria-label="Previous">
              <ChevronLeft className="h-4 w-4" />
            </PageBtn>
            {buildPageRange(page, pages).map((p, i) =>
              p === 'e' ? (
                <span key={`el-${i}`} className="w-6 text-center text-[13px] text-slate-400">…</span>
              ) : (
                <PageBtn key={p} active={p === page} onClick={() => router.push(`?${updateParam(searchParams, 'page', p as number)}`)}>
                  {p}
                </PageBtn>
              ),
            )}
            <PageBtn disabled={page >= pages} onClick={() => router.push(`?${updateParam(searchParams, 'page', page + 1)}`)} aria-label="Next">
              <ChevronRight className="h-4 w-4" />
            </PageBtn>
          </div>
        )}
      </div>

      {/* ── SELECTION BAR — sits above the mobile bottom nav ── */}
      <div
        className={[
          'fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:-translate-x-1/2',
          'flex items-center gap-3 rounded-2xl bg-[#0B1F14] px-4 py-3 shadow-2xl lg:min-w-[380px]',
          'transition-all duration-300 ease-out',
          selectedCount > 0 ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
        ].join(' ')}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-[12px] font-bold text-white">
          {selectedCount}
        </span>
        <span className="text-[14px] font-medium text-white/90">selected</span>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={clearSelection}
            aria-label="Clear selection"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            onClick={() => setShareOpen(true)}
            disabled={selectedCount === 0}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-[#25D366] px-4 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </div>
      </div>

      {shareOpen && (
        <ShareMultiplePropertiesModal
          propertiesMap={selectedMap}
          onClose={() => { setShareOpen(false); clearSelection(); }}
        />
      )}
    </>
  );
}