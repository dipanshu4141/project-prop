'use client';

import useSWR from 'swr';
import { fetcher } from '@/lib/fetcher';
import { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RequirementCard, type Requirement } from '@/components/v2/cards/RequirementCard';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import RequirementFilters, { type RequirementFiltersValue } from './RequirementFilters';

const LIMIT = 12;

function parseArray(v: string | null): string[] {
  if (!v) return [];
  return v.split(',').filter(Boolean);
}

function serializeArray(v?: string[]): string | undefined {
  if (!v || v.length === 0) return undefined;
  return v.join(',');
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

function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="h-3 w-24 rounded-full bg-slate-100 animate-pulse" />
      <div className="mt-3 h-4 w-40 rounded-full bg-slate-100 animate-pulse" />
      <div className="mt-2 h-5 w-28 rounded-full bg-slate-100 animate-pulse" />
      <div className="mt-4 h-3 w-36 rounded-full bg-slate-100 animate-pulse" />
      <div className="mt-4 h-px bg-slate-100" />
      <div className="mt-3 h-4 w-20 rounded-full bg-slate-100 animate-pulse" />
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
        active ? 'bg-[#141233] text-white' : 'bg-white text-slate-600 hover:bg-slate-100',
        disabled ? 'opacity-40 cursor-not-allowed' : '',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export default function RequirementsClient() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const page = Number(searchParams.get('page') || 1);

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('limit', LIMIT.toString());
    return `/api/catalog/requirements?${params.toString()}`;
  }, [searchParams]);

  const { data, isLoading } = useSWR<{ items: Requirement[]; total: number; pages: number }>(
    apiUrl,
    fetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: true, dedupingInterval: 30000, keepPreviousData: true },
  );

  const loading = isLoading && !data;
  const items   = data?.items ?? [];
  const total   = data?.total ?? 0;
  const pages   = data?.pages ?? 1;

  // Page-scoped: a match on page 2 surfaces when viewing page 2.
  const matches      = items.filter((r) => r.matchesMyInventory);
  const generalItems = items.filter((r) => !r.matchesMyInventory);

  const filters: RequirementFiltersValue = useMemo(() => ({
    transactionType: parseArray(searchParams.get('transactionType')),
    propertyType: (searchParams.get('propertyType') as 'RESIDENTIAL' | 'COMMERCIAL') || undefined,
    bhk: parseArray(searchParams.get('bhk')),
    locality: searchParams.get('locality') || undefined,
    minBudget: searchParams.get('minBudget') || undefined,
    maxBudget: searchParams.get('maxBudget') || undefined,
    freshness: (searchParams.get('freshness') as RequirementFiltersValue['freshness']) || 'ACTIVE',
    chainPolicy: parseArray(searchParams.get('chainPolicy')),
    region: searchParams.get('region') === 'ALL' ? 'ALL' : 'MUMBAI',
  }), [searchParams]);

  function applyFilters(next: RequirementFiltersValue) {
    const params = new URLSearchParams();
    params.set('page', '1');
    const tt = serializeArray(next.transactionType);
    if (tt) params.set('transactionType', tt);
    if (next.propertyType) params.set('propertyType', next.propertyType);
    const bhk = serializeArray(next.bhk);
    if (bhk) params.set('bhk', bhk);
    if (next.locality) params.set('locality', next.locality);
    if (next.minBudget) params.set('minBudget', next.minBudget);
    if (next.maxBudget) params.set('maxBudget', next.maxBudget);
    if (next.freshness && next.freshness !== 'ACTIVE') params.set('freshness', next.freshness);
    const cp = serializeArray(next.chainPolicy);
    if (cp) params.set('chainPolicy', cp);
    if (next.region === 'ALL') params.set('region', 'ALL');
    router.push(`?${params.toString()}`);
  }

  const open = (id: string) => router.push(`/v2/requirements/${id}`);
  const freshnessLabel = filters.freshness === 'ALL' ? 'total' : (filters.freshness ?? 'ACTIVE').toLowerCase();

  return (
    <>
      {/* ── FILTERS — desktop: sticky at top; mobile: fixed glass dock above the bottom nav ── */}
      <div className="hidden lg:sticky lg:top-0 lg:z-20 lg:-mx-[var(--gutter)] lg:block">
        <RequirementFilters value={filters} onChange={applyFilters} />
      </div>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 lg:hidden">
        <RequirementFilters value={filters} onChange={applyFilters} />
      </div>

      {/* ── SUMMARY ── */}
      {!loading && (
        <p className="mt-4 text-[13px] text-slate-500">
          {total.toLocaleString('en-IN')} {freshnessLabel} requirement{total === 1 ? '' : 's'}
        </p>
      )}

      {/* ── MATCHES CAROUSEL ── */}
      {matches.length > 0 && (
        <section className="mt-5">
          <div className="mb-2.5 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h3 className="text-[15px] font-semibold text-[#141233]">Matches your inventory</h3>
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[12px] font-semibold text-indigo-800">
              {matches.length}
            </span>
          </div>
          <div className="-mx-[var(--gutter)] flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-3 overflow-x-auto px-[var(--gutter)] pb-2 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
            {matches.map((r) => (
              <div key={r.id} className="w-[85%] flex-shrink-0 snap-start sm:w-[340px]">
                <RequirementCard requirement={r} variant="match" onView={() => open(r.id)} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── FEED ── */}
      <section className="mt-5">
        {matches.length > 0 && generalItems.length > 0 && (
          <h3 className="mb-2.5 text-[15px] font-semibold text-[#141233]">All requirements</h3>
        )}

        {loading && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {!loading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-3xl bg-white px-6 py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl">📋</div>
            <p className="text-[15px] font-semibold text-[#141233]">No requirements found</p>
            <p className="mt-1 max-w-xs text-[13px] text-slate-500">
              Requirements posted in WhatsApp groups show up here automatically. Try widening your filters.
            </p>
          </div>
        )}

        {generalItems.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {generalItems.map((r) => (
              <RequirementCard key={r.id} requirement={r} onView={() => open(r.id)} />
            ))}
          </div>
        )}

        {/* ── PAGINATION ── */}
        {/* Clears the fixed mobile filter dock — approximate; tighten if the
            dock's height (chip rows wrapping) doesn't match in practice. */}
        <div className="h-32 lg:hidden" aria-hidden="true" />

        {pages > 1 && (
          <div className="mt-8 mb-4 flex items-center justify-center gap-1.5">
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
      </section>
    </>
  );
}