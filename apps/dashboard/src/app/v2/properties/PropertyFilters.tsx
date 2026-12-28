"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Search, SlidersHorizontal, X } from "lucide-react";

export type DatePreset = "TODAY" | "LAST_7_DAYS" | "LAST_14_DAYS" | "LAST_30_DAYS";

export type PropertyFiltersValue = {
  listingType?: "RENT" | "SALE";
  propertyCategory?: "RESIDENTIAL" | "COMMERCIAL";
  q?: string;
  minPrice?: string;
  maxPrice?: string;
  bhk?: string[];
  furnishing?: ("UNFURNISHED" | "SEMI_FURNISHED" | "FULLY_FURNISHED")[];
  tenantTypes?: string[];
  tenantRestrictions?: string[];
  datePreset?: DatePreset;
  fromDate?: string;
  toDate?: string;
  source?: "all" | "private" | "groups";
  region?: "MUMBAI" | "ALL";
};

type Props = {
  value: PropertyFiltersValue;
  onChange: (v: PropertyFiltersValue) => void;
  isOpen?: boolean;
  onToggle?: () => void;
};

const BHK_OPTIONS = ["1RK", "Studio", "1BHK", "2BHK", "3BHK", "4BHK"];

const FURNISHING_OPTIONS = [
  { value: "UNFURNISHED",     label: "Unfurnished" },
  { value: "SEMI_FURNISHED",  label: "Semi furnished" },
  { value: "FULLY_FURNISHED", label: "Fully furnished" },
] as const;

const DATE_PRESET_OPTIONS: { value: DatePreset; label: string }[] = [
  { value: "TODAY",        label: "Today" },
  { value: "LAST_7_DAYS",  label: "7 days" },
  { value: "LAST_14_DAYS", label: "14 days" },
  { value: "LAST_30_DAYS", label: "30 days" },
];

const TENANT_TYPE_OPTIONS = [
  { value: "FAMILY",    label: "Family" },
  { value: "BACHELORS", label: "Bachelors" },
  { value: "GIRLS",     label: "Girls" },
  { value: "BOYS",      label: "Boys" },
  { value: "ANY",       label: "Any" },
];

// No religion/caste/community options — product rule. Legacy codes in the
// URL still show as removable chips via the fallback label below.
const TENANT_PREF_OPTIONS = [
  { value: "ONLY_VEGETARIAN",       label: "Veg only" },
  { value: "NO_PETS",               label: "No pets" },
  { value: "WORKING_PROFESSIONALS", label: "Working professionals" },
];

const SOURCE_OPTIONS = [
  { value: "all",     label: "All" },
  { value: "private", label: "My inventory" },
  { value: "groups",  label: "My groups" },
] as const;

function toggle<T extends string>(arr: T[] | undefined, v: T): T[] {
  const a = arr ?? [];
  return a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
}

function compactINR(raw?: string): string {
  const n = Number(raw);
  if (!raw || isNaN(n)) return "";
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000)    return `₹${(n / 100_000).toFixed(1)}L`;
  if (n >= 1_000)      return `₹${(n / 1_000).toFixed(0)}k`;
  return `₹${n}`;
}

/** Count of active filters (excluding the search text) — drives the badge on the Filters button. */
function activeCount(v: PropertyFiltersValue): number {
  let n = 0;
  if (v.listingType) n++;
  // if (v.region === "ALL") n++;
  if (v.source && v.source !== "all") n++;
  if (v.propertyCategory) n++;
  n += v.bhk?.length ?? 0;
  n += v.furnishing?.length ?? 0;
  if (v.minPrice || v.maxPrice) n++;
  if (v.datePreset || v.fromDate || v.toDate) n++;
  n += v.tenantTypes?.length ?? 0;
  n += v.tenantRestrictions?.length ?? 0;
  return n;
}

/* ------------------------------------------------------------------ */
/* PRIMITIVES                                                          */
/* ------------------------------------------------------------------ */

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={[
        "h-8 flex-shrink-0 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150",
        active
          ? "bg-emerald-700 text-white hover:bg-emerald-800"
          : "bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string | undefined>({
  options, value, onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="grid rounded-lg bg-slate-100 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.label}
          onClick={() => onChange(o.value)}
          className={[
            "h-8 rounded-md text-[13px] font-medium transition-all duration-150",
            value === o.value
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 hover:text-slate-800",
          ].join(" ")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-4">
      <p className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {children}
    </div>
  );
}

const INPUT =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14px] text-slate-800 placeholder:text-slate-400 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100";

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export default function PropertyFilters({ value, onChange }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<PropertyFiltersValue>(value);
  const [qInput, setQInput] = useState(value.q ?? "");
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  // Keep the search box in step with the applied query.
  useEffect(() => { setQInput(value.q ?? ""); }, [value.q]);

  // Escape closes; lock background scroll while the sheet is open.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheetOpen(false); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [sheetOpen]);

  function submitQuery() {
    const q = qInput.trim() || undefined;
    if (q !== value.q) onChange({ ...value, q });
  }

  function openSheet() {
    setDraft(value);
    setSheetOpen(true);
  }

  function applySheet() {
    onChange({ ...draft });
    setSheetOpen(false);
  }

  function resetSheet() {
    setDraft({ q: value.q });
  }

  const setD = (patch: Partial<PropertyFiltersValue>) => setDraft((d) => ({ ...d, ...patch }));
  const isRent = draft.listingType !== "SALE";
  const isResidential = draft.propertyCategory !== "COMMERCIAL";
  const badge = activeCount(value);
  const draftCount = activeCount(draft);
  const source = draft.source ?? "all";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3 pb-3 shadow-sm">

      {/* Search + Filters button */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitQuery(); }}
            onBlur={submitQuery}
            placeholder="Search area, building…"
            enterKeyHint="search"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-9 text-[14px] text-slate-800 placeholder:text-slate-400 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
          {qInput && (
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setQInput(""); onChange({ ...value, q: undefined }); }}
              className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          onClick={openSheet}
          className={[
            "flex h-10 flex-shrink-0 items-center gap-2 rounded-lg border px-3.5 text-[14px] font-medium transition-colors",
            badge > 0
              ? "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800"
              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
          ].join(" ")}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Filters</span>
          {badge > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-semibold text-emerald-800">
              {badge}
            </span>
          )}
        </button>
      </div>

      {/* Filter popup */}
      {sheetOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => setSheetOpen(false)}>
          <div
            className="flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex-shrink-0 px-5 pt-3">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
              <div className="flex items-center justify-between">
                <p className="text-[17px] font-semibold text-slate-900">Filters</p>
                <div className="flex items-center gap-1">
                  {draftCount > 0 && (
                    <button onClick={resetSheet} className="h-8 rounded-md px-2.5 text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">Reset</button>
                  )}
                  <button onClick={() => setSheetOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100" aria-label="Close">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5">
              <Section title="Search">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={draft.q ?? ""}
                    onChange={(e) => setD({ q: e.target.value || undefined })}
                    placeholder="Area, building…"
                    className={`${INPUT} pl-9`}
                  />
                </div>
              </Section>

              <Section title="Listing type">
                <Segmented
                  options={[
                    { label: "Any", value: undefined },
                    { label: "Rent", value: "RENT" as const },
                    { label: "Sale", value: "SALE" as const },
                  ]}
                  value={draft.listingType}
                  onChange={(v) => setD({ listingType: v })}
                />
              </Section>

              {/* <Section title="Area">
                <Chip active={draft.region !== "ALL"} onClick={() => setD({ region: draft.region === "ALL" ? "MUMBAI" : "ALL" })}>
                  Greater Mumbai
                </Chip>
              </Section> */}

              <Section title="Listings from">
                <Segmented
                  options={SOURCE_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
                  value={source}
                  onChange={(v) => setD({ source: v })}
                />
              </Section>

              <Section title="Property type">
                <Segmented
                  options={[
                    { label: "Any", value: undefined },
                    { label: "Residential", value: "RESIDENTIAL" as const },
                    { label: "Commercial", value: "COMMERCIAL" as const },
                  ]}
                  value={draft.propertyCategory}
                  onChange={(v) => setD({ propertyCategory: v })}
                />
              </Section>

              {isResidential && (
                <>
                  <Section title="Configuration">
                    <div className="flex flex-wrap gap-2">
                      {BHK_OPTIONS.map((b) => (
                        <Chip key={b} active={draft.bhk?.includes(b) ?? false} onClick={() => setD({ bhk: toggle(draft.bhk, b) })}>
                          {b}
                        </Chip>
                      ))}
                    </div>
                  </Section>

                  <Section title="Furnishing">
                    <div className="flex flex-wrap gap-2">
                      {FURNISHING_OPTIONS.map((f) => (
                        <Chip key={f.value} active={draft.furnishing?.includes(f.value) ?? false}
                          onClick={() => setD({ furnishing: toggle(draft.furnishing, f.value) })}>
                          {f.label}
                        </Chip>
                      ))}
                    </div>
                  </Section>
                </>
              )}

              <Section title={isRent ? "Monthly rent" : "Price"}>
                <div className="grid grid-cols-2 gap-2">
                  {(["minPrice", "maxPrice"] as const).map((k) => (
                    <div key={k} className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">₹</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder={k === "minPrice" ? "Min" : "Max"}
                        value={draft[k] ?? ""}
                        onChange={(e) => setD({ [k]: e.target.value || undefined })}
                        className={`${INPUT} pl-7`}
                      />
                    </div>
                  ))}
                </div>
                {(draft.minPrice || draft.maxPrice) && (
                  <p className="mt-2 text-[12px] text-slate-500">
                    {compactINR(draft.minPrice) || "Any"} – {compactINR(draft.maxPrice) || "Any"}
                  </p>
                )}
              </Section>

              <Section title="Date added">
                <div className="flex flex-wrap gap-2">
                  {DATE_PRESET_OPTIONS.map((p) => (
                    <Chip key={p.value} active={draft.datePreset === p.value}
                      onClick={() => setDraft((d) => d.datePreset === p.value
                        ? { ...d, datePreset: undefined }
                        : { ...d, datePreset: p.value, fromDate: undefined, toDate: undefined })}>
                      {p.label}
                    </Chip>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <input type="date" aria-label="From date" value={draft.fromDate ?? ""}
                    onChange={(e) => setD({ datePreset: undefined, fromDate: e.target.value || undefined })}
                    className={INPUT} />
                  <input type="date" aria-label="To date" value={draft.toDate ?? ""}
                    onChange={(e) => setD({ datePreset: undefined, toDate: e.target.value || undefined })}
                    className={INPUT} />
                </div>
              </Section>

              {isRent && (
                <>
                  <Section title="Tenants allowed">
                    <div className="flex flex-wrap gap-2">
                      {TENANT_TYPE_OPTIONS.map((t) => (
                        <Chip key={t.value} active={draft.tenantTypes?.includes(t.value) ?? false}
                          onClick={() => setD({ tenantTypes: toggle(draft.tenantTypes, t.value) })}>
                          {t.label}
                        </Chip>
                      ))}
                    </div>
                  </Section>
                  <Section title="Preferences">
                    <div className="flex flex-wrap gap-2">
                      {TENANT_PREF_OPTIONS.map((t) => (
                        <Chip key={t.value} active={draft.tenantRestrictions?.includes(t.value) ?? false}
                          onClick={() => setD({ tenantRestrictions: toggle(draft.tenantRestrictions, t.value) })}>
                          {t.label}
                        </Chip>
                      ))}
                    </div>
                  </Section>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex-shrink-0 border-t border-slate-100 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
              <button onClick={applySheet} className="h-11 w-full rounded-lg bg-emerald-700 text-[15px] font-semibold text-white transition-colors hover:bg-emerald-800 active:opacity-90">
                Show results
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}