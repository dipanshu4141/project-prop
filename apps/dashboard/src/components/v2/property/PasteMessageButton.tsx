"use client";

import { useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { ManualMessageModal } from "@/components/v2/messages/ManualMessageModal";
import { useRouter } from "next/navigation";

export function PasteMessageButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Paste WhatsApp message"
        className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-3 text-[14px] font-semibold text-[#0B1F14] ring-1 ring-inset ring-slate-200 transition-colors hover:ring-slate-300 sm:px-4"
      >
        <ClipboardPaste className="h-4 w-4" />
        <span className="hidden sm:inline">Paste message</span>
      </button>

      {open && (
        <ManualMessageModal
          onClose={() => setOpen(false)}
          onSuccess={() => {
            setOpen(false);
            // Give the AI parse a moment before refreshing the list.
            setTimeout(() => router.refresh(), 3000);
          }}
        />
      )}
    </>
  );
}