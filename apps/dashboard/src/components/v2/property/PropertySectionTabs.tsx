'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/fetcher';
import { FileText, Image, Sparkles } from 'lucide-react';

interface Props {
  listingId:        string;
  detailsContent:   React.ReactNode;
  mediaContent:     React.ReactNode;
  matchingContent:  React.ReactNode;
  mediaCount:       number;
}

export function PropertySectionTabs({ listingId, detailsContent, mediaContent, matchingContent, mediaCount }: Props) {
  const [tab, setTab] = useState<'details' | 'media' | 'matches'>('details');

  // Lightweight count-only fetch so the badge shows before the tab is opened.
  // Same endpoint MatchingRequirements itself uses — SWR dedupes the request.
  const { data } = useSWR<{ recommended: unknown[]; weaker: unknown[]; inProgress: unknown[] }>(
    `/api/catalog/requirements/for-listing/${listingId}`,
    fetcher,
    { revalidateOnFocus: false },
  );
  const matchCount = data ? data.recommended.length + data.weaker.length + data.inProgress.length : null;

  const tabs = [
    { key: 'details' as const,  label: 'Details',  icon: FileText,  count: null },
    { key: 'media'   as const,  label: 'Media',    icon: Image,     count: mediaCount },
    { key: 'matches' as const,  label: 'Matches',  icon: Sparkles,  count: matchCount },
  ];

  return (
    <div className="space-y-3">
      <div role="tablist" className="grid grid-cols-3 rounded-xl bg-slate-200/60 p-1">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={[
                'flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-all',
                active ? 'bg-white text-[#0B1F14] shadow-sm' : 'text-slate-500 hover:text-slate-700',
              ].join(' ')}
            >
              <t.icon className="h-4 w-4" strokeWidth={1.75} />
              {t.label}
              {t.count != null && t.count > 0 && (
                <span className={[
                  'rounded-full px-1.5 text-[11px]',
                  active ? 'bg-emerald-100 text-emerald-800' : 'bg-white/70 text-slate-500',
                  t.key === 'matches' ? (active ? 'bg-indigo-100 text-indigo-800' : 'bg-white/70 text-indigo-600') : '',
                ].join(' ')}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'details' && detailsContent}
      {tab === 'media'   && mediaContent}
      {tab === 'matches' && matchingContent}
    </div>
  );
}