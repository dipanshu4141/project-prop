'use client';

import useSWR from 'swr';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { fetcher } from '@/lib/fetcher';

type DueItem = {
  id: string;
  status: string;
  nextActionAt: string | null;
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

const WHY: Record<string, string> = {
  CALL_NO_ANSWER: 'Try again',
  AWAITING_AVAILABILITY: 'Awaiting reply',
  AWAITING_MEDIA: 'Awaiting photos/video',
};

function dueAgo(iso: string | null): string {
  if (!iso) return 'Due';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `Due ${Math.max(mins, 1)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Due ${hours}h ago`;
  return `Due ${Math.floor(hours / 24)}d ago`;
}

function reqLabel(r: DueItem['requirement']): string {
  const bhk = r.bhkMin != null || r.bhkMax != null
    ? (r.bhkMin != null && r.bhkMax != null && r.bhkMin !== r.bhkMax ? `${r.bhkMin}–${r.bhkMax}` : `${r.bhkMin ?? r.bhkMax}`) + ' BHK'
    : null;
  const where = r.localities[0] ?? null;
  return [bhk, r.propertySubType?.toLowerCase(), where && `in ${where}`].filter(Boolean).join(' ') || 'a client requirement';
}

export function DueFollowUps() {
  const { data } = useSWR<{ items: DueItem[]; total: number }>('/api/catalog/requirements/due', fetcher, {
    revalidateOnFocus: true,
    dedupingInterval: 30_000,
  });

  if (!data || data.total === 0) return null;

  return (
    <section className="rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_16px_rgba(30,27,75,0.05)]">
      <div className="mb-2 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        <h3 className="text-[15px] font-semibold text-[#141233]">Follow-ups due</h3>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-semibold text-amber-800">{data.total}</span>
      </div>

      <ul className="divide-y divide-slate-100">
        {data.items.slice(0, 5).map((i) => (
          <li key={i.id}>
            <Link
              href={`/v2/requirements/${i.requirementId}?stage=waiting`}
              className="flex items-center gap-3 py-3 first:pt-1 last:pb-1"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-[#141233]">
                  {[i.listing.bhk, i.listing.propertySubType?.toLowerCase()].filter(Boolean).join(' ') || 'Property'}
                  {i.listing.area ? ` · ${i.listing.area}` : ''}
                </p>
                <p className="truncate text-[12px] text-slate-500">
                  {WHY[i.status] ?? 'Follow up'} · for {reqLabel(i.requirement)}
                </p>
              </div>
              <span className="flex-shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                {dueAgo(i.nextActionAt)}
              </span>
              <ChevronRight className="h-4 w-4 flex-shrink-0 text-slate-300" />
            </Link>
          </li>
        ))}
      </ul>
      {data.total > 5 && <p className="mt-2 text-center text-[12px] text-slate-400">+{data.total - 5} more</p>}
    </section>
  );
}