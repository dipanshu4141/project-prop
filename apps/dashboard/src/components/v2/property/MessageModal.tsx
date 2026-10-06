'use client';

import { useEffect, useState } from 'react';
import { X, MessageCircle } from 'lucide-react';

export function MessageModal({
  message,
  groupName,
  receivedAt,
}: {
  message: string;
  groupName?: string | null;
  receivedAt?: string | null;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const time = receivedAt
    ? new Date(receivedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <>
      {/* ── Preview ── */}
      <button onClick={() => setOpen(true)} className="group mt-4 block w-full text-left">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#0B1F14]">
            <MessageCircle className="h-4 w-4 text-[#25D366]" strokeWidth={2} />
            Original message
          </p>
          {groupName && (
            <span className="max-w-[55%] truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500">{groupName}</span>
          )}
        </div>
        <div className="rounded-2xl rounded-tl-md bg-[#E7F8EE] px-3.5 py-3 transition-colors group-hover:bg-[#DCF4E6]">
          <p className="line-clamp-3 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700">{message}</p>
          <p className="mt-2 text-[12px] font-semibold text-emerald-700">Read full message</p>
        </div>
      </button>

      {/* ── Full message ── */}
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <div
            className="relative flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-w-md sm:rounded-3xl"
            style={{ backgroundColor: '#0B141A' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-shrink-0 items-center justify-between px-4 pt-3 pb-3" style={{ backgroundColor: '#1F2C34' }}>
              <div className="min-w-0">
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20 sm:hidden" />
                <p className="text-[14px] font-semibold text-white">WhatsApp message</p>
                {groupName && <p className="truncate text-[12px] text-white/50">{groupName}</p>}
              </div>
              <button onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              className="flex-1 overflow-y-auto px-4 py-5 pb-[max(20px,env(safe-area-inset-bottom))]"
              style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.03'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
              }}
            >
              <div className="max-w-[88%] rounded-2xl rounded-tl-md px-3.5 py-2.5" style={{ backgroundColor: '#202C33' }}>
                <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-slate-100">{message}</p>
                {time && <p className="mt-1.5 text-right text-[11px] text-white/40">{time}</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}