"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, ChevronDown, Loader2 } from "lucide-react";
import { WhatsAppMessageCard } from "./WhatsAppMessageCard";
import { apiPost } from "@/lib/api";

type Activity = {
  id:        string;
  action:    string;
  createdAt: string;
  userName?: string | null;
  oldData?:  Record<string, any> | null;
  newData?:  Record<string, any> | null;
  property?: { message?: { rawText?: string; groupName?: string } };
};

const ACTION_LABELS: Record<string, string> = {
  CREATED:         "Listing added",
  UPDATED:         "Details edited",
  APPROVED:        "Marked approved",
  REJECTED:        "Marked rejected",
  REVIEW:          "Sent for review",
  REVERTED:        "Restored an earlier version",
  PROPERTY_SHARED: "Shared with a client",
  LEAD_UPDATED:    "Lead updated",
  STATUS_CHANGED:  "Status changed",
};

const ACTION_DOT: Record<string, string> = {
  CREATED:         "bg-emerald-500",
  UPDATED:         "bg-sky-500",
  APPROVED:        "bg-emerald-500",
  REJECTED:        "bg-red-500",
  REVERTED:        "bg-amber-500",
  PROPERTY_SHARED: "bg-[#25D366]",
};

const SKIP_FIELDS = new Set(["updatedAt", "createdAt", "id", "lastActivityAt", "lastSeenAt"]);

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1)  return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  return new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function prettyField(key: string): string {
  const s = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function display(v: any): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  return String(v);
}

function getChanges(activity: Activity) {
  if (!activity.oldData || !activity.newData) return [];
  return Object.keys(activity.newData).filter(
    (key) => !SKIP_FIELDS.has(key) && JSON.stringify(activity.oldData?.[key]) !== JSON.stringify(activity.newData?.[key]),
  );
}

export function PropertyActivityTimeline({ activities, propertyId }: { activities: Activity[]; propertyId: string }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function revert(activityId: string) {
    if (!confirm("Restore this version? Every change made after it will be undone.")) return;
    setLoadingId(activityId);
    try {
      await apiPost(`/properties/${propertyId}/revert/${activityId}`, {});
      router.refresh();
    } catch {
      alert("Couldn't restore this version. Please try again.");
    } finally {
      setLoadingId(null);
    }
  }

  if (!activities || activities.length === 0) {
    return <p className="py-8 text-center text-[13px] text-slate-500">No activity yet.</p>;
  }

  return (
    <ol className="relative">
      <span className="absolute left-[11px] top-3 bottom-3 w-px bg-slate-200" aria-hidden />

      {activities.map((activity) => {
        const isOpen = openId === activity.id;
        const changes = getChanges(activity);
        const rawMsg = activity.action === "CREATED" ? activity.property?.message?.rawText : null;
        const expandable = changes.length > 0 || Boolean(rawMsg);

        return (
          <li key={activity.id} className="relative flex items-start gap-3 pb-5 last:pb-0">
            <span className="relative z-10 mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white ring-4 ring-white">
              <span className={`h-2.5 w-2.5 rounded-full ${ACTION_DOT[activity.action] ?? "bg-slate-300"}`} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[14px] font-medium text-[#0B1F14]">{ACTION_LABELS[activity.action] ?? prettyField(activity.action)}</p>
                <span className="flex-shrink-0 text-[12px] text-slate-400">{timeAgo(activity.createdAt)}</span>
              </div>
              {activity.userName && <p className="text-[12px] text-slate-500">by {activity.userName}</p>}

              {expandable && (
                <button
                  onClick={() => setOpenId(isOpen ? null : activity.id)}
                  aria-expanded={isOpen}
                  className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700"
                >
                  {isOpen ? "Hide details" : changes.length ? `${changes.length} change${changes.length > 1 ? "s" : ""}` : "View details"}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
              )}

              {isOpen && (
                <div className="mt-2.5 space-y-3 rounded-2xl bg-slate-50 p-3">
                  {changes.length > 0 && (
                    <div className="space-y-2">
                      {changes.map((field) => (
                        <div key={field} className="text-[13px]">
                          <p className="font-medium text-slate-600">{prettyField(field)}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-red-50 px-1.5 text-red-600 line-through">{display(activity.oldData?.[field])}</span>
                            <span className="text-slate-400">→</span>
                            <span className="rounded-md bg-emerald-50 px-1.5 font-medium text-emerald-700">{display(activity.newData?.[field])}</span>
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {rawMsg && <WhatsAppMessageCard message={rawMsg} />}

                  {activity.oldData && (
                    <button
                      onClick={() => revert(activity.id)}
                      disabled={loadingId === activity.id}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:ring-amber-300 disabled:opacity-50"
                    >
                      {loadingId === activity.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                      {loadingId === activity.id ? "Restoring…" : "Restore this version"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}