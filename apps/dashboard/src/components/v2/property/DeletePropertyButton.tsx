"use client";

import { useState } from "react";
import { Trash2, EyeOff, X, Loader2, AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiDel } from "@/lib/api";

type Props = {
  propertyId:    string;
  propertyLabel: string;
  /** Private = your own inventory → real delete. Public → hide just for you. */
  isPrivate?:    boolean;
  compact?:      boolean;
};

export function DeletePropertyButton({ propertyId, propertyLabel, isPrivate = false, compact }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const Icon = isPrivate ? Trash2 : EyeOff;
  const verb = isPrivate ? "Delete" : "Hide";

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await apiDel(`/catalog/listings/${propertyId}`);
      setOpen(false);
      router.push("/v2/properties");
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? `Failed to ${verb.toLowerCase()} listing`);
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={`${verb} listing`}
        className={
          compact
            ? "flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-red-300 hover:text-red-600 transition-all"
            : "flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 text-[12.5px] font-medium text-slate-500 hover:border-red-300 hover:text-red-600 transition-all"
        }
      >
        <Icon className="h-3.5 w-3.5" />
        {!compact && verb}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${isPrivate ? "bg-red-100" : "bg-slate-100"}`}>
                  <Icon className={`h-4 w-4 ${isPrivate ? "text-red-600" : "text-slate-600"}`} />
                </div>
                <p className="text-[14px] font-semibold text-slate-900">{verb} listing</p>
              </div>
              <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {isPrivate ? (
                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-600" />
                  <div>
                    <p className="text-[13px] font-semibold text-red-800">This cannot be undone</p>
                    <p className="mt-0.5 text-[12.5px] text-red-700">
                      <strong>{propertyLabel}</strong> and its client links, shares and photos will be permanently deleted.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] text-slate-600">
                  <strong>{propertyLabel}</strong> will be hidden from your list. Other realtors still see it, and it stays in any client lists you&apos;ve already shared.
                </p>
              )}

              {error && <p className="text-[12.5px] text-red-600">{error}</p>}

              <div className="flex gap-3">
                <button
                  onClick={() => setOpen(false)}
                  className="h-10 flex-1 rounded-xl border border-slate-200 text-[13.5px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirm}
                  disabled={busy}
                  className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold text-white disabled:opacity-60 ${isPrivate ? "bg-red-600 hover:bg-red-700" : "bg-[#0B1F14]"}`}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy ? `${verb === "Delete" ? "Deleting" : "Hiding"}…` : verb}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}