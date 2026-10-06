'use client';

// apps/dashboard/src/components/v2/property/PropertyStatusSelect.tsx

import { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { apiPatch } from '@/lib/api';

export type AvailabilityStatus = 'AVAILABLE' | 'UNDER_NEGOTIATION' | 'CLOSED' | 'ON_HOLD';

export type PropertyStatusSelectProps = {
  listingId:     string;
  current:       AvailabilityStatus;
  onChange?:     (status: AvailabilityStatus) => void;
  onConfirmed?:  (status: AvailabilityStatus) => void;
  onError?:      (revertedTo: AvailabilityStatus) => void;
  onOpenChange?: (open: boolean) => void;
  variant?:      'default' | 'compact';
  disabled?:     boolean;
};

export const AVAILABILITY_STATUSES: AvailabilityStatus[] = ['AVAILABLE', 'UNDER_NEGOTIATION', 'ON_HOLD', 'CLOSED'];

const STATUS_STYLES: Record<AvailabilityStatus, { label: string; shortLabel: string; dot: string; pill: string }> = {
  AVAILABLE:         { label: 'Available',         shortLabel: 'Available',   dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800' },
  UNDER_NEGOTIATION: { label: 'Under negotiation', shortLabel: 'Negotiating', dot: 'bg-amber-400',   pill: 'bg-amber-50 text-amber-800' },
  ON_HOLD:           { label: 'On hold',           shortLabel: 'On hold',     dot: 'bg-orange-400',  pill: 'bg-orange-50 text-orange-800' },
  CLOSED:            { label: 'Closed',            shortLabel: 'Closed',      dot: 'bg-slate-400',   pill: 'bg-slate-100 text-slate-600' },
};

function normalise(raw: unknown): AvailabilityStatus {
  return typeof raw === 'string' && raw in STATUS_STYLES ? (raw as AvailabilityStatus) : 'AVAILABLE';
}

function StatusDot({ status }: { status: AvailabilityStatus }) {
  return <span className={`h-2 w-2 flex-shrink-0 rounded-full ${STATUS_STYLES[status].dot}`} />;
}

export function PropertyStatusSelect({
  listingId, current, onChange, onConfirmed, onError, onOpenChange, variant = 'default', disabled = false,
}: PropertyStatusSelectProps) {
  const [status, setStatus] = useState<AvailabilityStatus>(() => normalise(current));
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasError, setHasError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { setStatus(normalise(current)); }, [current]);
  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const handleSelect = async (next: AvailabilityStatus) => {
    if (next === status || disabled) return;
    const prev = status;
    setOpen(false);
    setStatus(next);
    setHasError(false);
    setSaving(true);
    onChange?.(next);
    try {
      // The generic listing PATCH accepts availability — there is no
      // /availability sub-route on the backend.
      // Your own availability for this listing — never changes it for other realtors.
      await apiPatch(`/catalog/listings/${listingId}/state`, { availability: next });
      onConfirmed?.(next);
    } catch {
      setStatus(prev);
      setHasError(true);
      onError?.(prev);
      setTimeout(() => setHasError(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const meta = STATUS_STYLES[status];

  return (
    <div ref={ref} className="relative inline-block">
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setDropUp(window.innerHeight - rect.bottom < 240);
          }
          setOpen((o) => !o);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={[
          'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-all',
          hasError ? 'bg-red-50 text-red-700' : meta.pill,
          disabled ? 'cursor-default' : 'cursor-pointer',
        ].join(' ')}
      >
        <StatusDot status={status} />
        {hasError ? 'Not saved' : variant === 'compact' ? meta.shortLabel : meta.label}
        {saving && <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent opacity-60" />}
        {!disabled && !saving && <ChevronDown className={`h-3.5 w-3.5 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>

      {open && (
        <div
          role="listbox"
          onClick={(e) => e.stopPropagation()}
          className={`absolute left-0 z-[200] min-w-[200px] overflow-hidden rounded-2xl bg-white p-1 shadow-[0_8px_32px_rgba(11,31,20,0.15)] ring-1 ring-slate-100 ${dropUp ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          {AVAILABILITY_STATUSES.map((s) => {
            const m = STATUS_STYLES[s];
            return (
              <button
                key={s}
                role="option"
                aria-selected={s === status}
                onClick={() => handleSelect(s)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] text-slate-700 hover:bg-slate-50"
              >
                <StatusDot status={s} />
                <span className="flex-1">{m.label}</span>
                {s === status && <Check className="h-4 w-4 text-emerald-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const safe = normalise(status);
  return (
    <span className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${STATUS_STYLES[safe].pill}`}>
      <StatusDot status={safe} />
      {STATUS_STYLES[safe].label}
    </span>
  );
}