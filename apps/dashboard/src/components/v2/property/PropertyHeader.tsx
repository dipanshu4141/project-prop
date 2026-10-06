"use client";

import { ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvailabilityStatus, PropertyStatusSelect } from "./PropertyStatusSelect";
import { SharePropertyModal } from "./SharePropertyModal";

type Props = {
  title: string;
  propertyId: string;
  status: string;
  prevId?: string | null;
  nextId?: string | null;
  compact?: boolean;
};

export function PropertyHeader({ title, propertyId, status, prevId, nextId, compact = false }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const nav = (
    <div className="flex items-center gap-1">
      <NavButton direction="prev" disabled={!prevId} onClick={() => prevId && router.push(`/v2/properties/${prevId}`)} />
      <NavButton direction="next" disabled={!nextId} onClick={() => nextId && router.push(`/v2/properties/${nextId}`)} />
    </div>
  );

  if (compact) return nav;

  return (
    <>
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          aria-label="Go back"
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white text-[#0B1F14] ring-1 ring-inset ring-slate-200"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[18px] font-bold text-[#0B1F14]">{title}</h1>
        <div className="hidden sm:block">{nav}</div>
        <PropertyStatusSelect listingId={propertyId} current={status as AvailabilityStatus} variant="compact" />
        <button
          onClick={() => setOpen(true)}
          aria-label="Share"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 text-[13px] font-semibold text-white"
        >
          <Share2 className="h-4 w-4" />
          <span className="hidden sm:inline">Share</span>
        </button>
      </div>

      {open && <SharePropertyModal propertyId={propertyId} onClose={() => setOpen(false)} />}
    </>
  );
}

function NavButton({ direction, disabled, onClick }: { direction: "prev" | "next"; disabled: boolean; onClick: () => void }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      aria-label={direction === "prev" ? "Previous property" : "Next property"}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-600 ring-1 ring-inset ring-slate-200 transition-all hover:text-[#0B1F14] active:scale-95 disabled:pointer-events-none disabled:opacity-40"
    >
      {direction === "prev" ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
    </button>
  );
}