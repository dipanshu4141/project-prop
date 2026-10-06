'use client';

import { useState } from 'react';
import { MessageCircle, ChevronDown } from 'lucide-react';

export function MessagePreview({ message, groupName }: { message: string; groupName?: string | null }) {
  const [expanded, setExpanded] = useState(false);
  // Most WhatsApp posts are a few lines — this only kicks in for genuinely long ones.
  const isLong = message.split('\n').length > 6 || message.length > 420;

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#141233]">
          <MessageCircle className="h-4 w-4 text-[#25D366]" strokeWidth={2} />
          Original message
        </p>
        {groupName && (
          <span className="max-w-[55%] truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500">{groupName}</span>
        )}
      </div>
      <div className="rounded-2xl rounded-tl-md bg-[#E7F8EE] px-3.5 py-3.5">
        <p className={['whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-700', !expanded && isLong ? 'line-clamp-6' : ''].join(' ')}>
          {message}
        </p>
        {isLong && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700"
          >
            {expanded ? 'Show less' : 'Show more'}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}