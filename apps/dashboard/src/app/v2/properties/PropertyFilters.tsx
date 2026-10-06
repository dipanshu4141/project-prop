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
  { value: "all",     label: "All listings" },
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

function sheetFilterCount(v: PropertyFiltersValue): number {
  let n = 0;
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
        "h-9 flex-shrink-0 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-all",
        active ? "bg-[#0B1F14] text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:ring-slate-300",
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
    <div className="grid rounded-xl bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.label}
          onClick={() => onChange(o.value)}
          className={[
            "h-9 rounded-lg text-[13px] font-semibold transition-all",
            value === o.value ? "bg-white text-[#0B1F14] shadow-sm" : "text-slate-500",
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
      <p className="mb-2.5 text-[14px] font-semibold text-[#0B1F14]">{title}</p>
      {children}
    </div>
  );
}

const INPUT =
  "h-11 w-full rounded-xl bg-white/55 px-3 text-[14px] text-slate-800 ring-1 ring-inset ring-emerald-100/60 focus:outline-none focus:ring-2 focus:ring-emerald-400";

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export default function PropertyFilters({ value, onChange }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<PropertyFiltersValue>(value);
  const [qInput, setQInput] = useState(value.q ?? "");
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { setDraft(value); setQInput(value.q ?? ""); }, [value]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheetOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const commit = (next: PropertyFiltersValue) => onChange(next);

  function submitQuery() {
    const q = qInput.trim() || undefined;
    if (q !== value.q) commit({ ...value, q });
  }

  function openSheet() { setDraft(value); setSheetOpen(true); }
  function applySheet() {
    commit({ ...draft, q: value.q, listingType: value.listingType, source: value.source, region: value.region });
    setSheetOpen(false);
  }
  function resetSheet() {
    setDraft({ q: value.q, listingType: value.listingType, source: value.source, region: value.region });
  }
  function clearAll() {
    setQInput("");
    commit({});
    setSheetOpen(false);
  }

  const isRent = draft.listingType !== "SALE";
  const isResidential = draft.propertyCategory !== "COMMERCIAL";

  /* ── applied chips ── */
  const applied: { key: string; label: string; remove: () => void }[] = [];
  if (value.q) applied.push({ key: "q", label: `"${value.q}"`, remove: () => commit({ ...value, q: undefined }) });
  if (value.propertyCategory) applied.push({
    key: "cat", label: value.propertyCategory === "COMMERCIAL" ? "Commercial" : "Residential",
    remove: () => commit({ ...value, propertyCategory: undefined }),
  });
  (value.bhk ?? []).forEach((b) => applied.push({ key: `bhk-${b}`, label: b, remove: () => commit({ ...value, bhk: toggle(value.bhk, b) }) }));
  (value.furnishing ?? []).forEach((f) => applied.push({
    key: `f-${f}`, label: FURNISHING_OPTIONS.find((o) => o.value === f)?.label ?? f,
    remove: () => commit({ ...value, furnishing: toggle(value.furnishing, f) }),
  }));
  if (value.minPrice || value.maxPrice) applied.push({
    key: "price",
    label: value.minPrice && value.maxPrice
      ? `${compactINR(value.minPrice)}–${compactINR(value.maxPrice)}`
      : value.minPrice ? `From ${compactINR(value.minPrice)}` : `Up to ${compactINR(value.maxPrice)}`,
    remove: () => commit({ ...value, minPrice: undefined, maxPrice: undefined }),
  });
  if (value.datePreset || value.fromDate || value.toDate) applied.push({
    key: "date",
    label: value.datePreset
      ? `Added: ${DATE_PRESET_OPTIONS.find((d) => d.value === value.datePreset)?.label}`
      : `Added: ${value.fromDate ?? "…"} → ${value.toDate ?? "now"}`,
    remove: () => commit({ ...value, datePreset: undefined, fromDate: undefined, toDate: undefined }),
  });
  (value.tenantTypes ?? []).forEach((t) => applied.push({
    key: `tt-${t}`, label: TENANT_TYPE_OPTIONS.find((o) => o.value === t)?.label ?? t,
    remove: () => commit({ ...value, tenantTypes: toggle(value.tenantTypes, t) }),
  }));
  (value.tenantRestrictions ?? []).forEach((t) => applied.push({
    key: `tr-${t}`, label: TENANT_PREF_OPTIONS.find((o) => o.value === t)?.label ?? t.replace(/_/g, " ").toLowerCase(),
    remove: () => commit({ ...value, tenantRestrictions: toggle(value.tenantRestrictions, t) }),
  }));

  const badge = sheetFilterCount(value);
  const draftCount = sheetFilterCount(draft);
  const source = value.source ?? "all";

  return (
    <div className="rounded-[28px] bg-emerald-50/45 px-[var(--gutter)] pt-3 pb-3 backdrop-blur-xl ring-1 ring-inset ring-emerald-100/50 shadow-[0_1px_24px_rgba(6,78,59,0.10)]">

      {/* ── Row 1: search + filters ── */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitQuery(); }}
            onBlur={submitQuery}
            placeholder="Search area, building…"
            enterKeyHint="search"
            className="h-11 w-full rounded-full bg-white pl-10 pr-10 text-[14px] text-slate-800 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          {qInput && (
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setQInput(""); commit({ ...value, q: undefined }); }}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          onClick={openSheet}
          className={[
            "flex h-11 flex-shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-all",
            badge > 0 ? "bg-[#0B1F14] text-white" : "bg-white text-[#0B1F14] ring-1 ring-inset ring-slate-200",
          ].join(" ")}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Filters</span>
          {badge > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1 text-[11px] font-bold text-white">
              {badge}
            </span>
          )}
        </button>
      </div>

      {/* ── Row 2: instant chips — Rent/Sale + source ── */}
      <div className="-mx-[var(--gutter)] mt-3 flex items-center gap-2 overflow-x-auto px-[var(--gutter)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
        <Chip active={value.listingType === "RENT"} onClick={() => commit({ ...value, listingType: value.listingType === "RENT" ? undefined : "RENT" })}>
          Rent
        </Chip>
        <Chip active={value.listingType === "SALE"} onClick={() => commit({ ...value, listingType: value.listingType === "SALE" ? undefined : "SALE" })}>
          Sale
        </Chip>
        <span className="mx-1 h-5 w-px flex-shrink-0 bg-emerald-200/70" />
        <Chip
          active={value.region !== "ALL"}
          onClick={() => commit({ ...value, region: value.region === "ALL" ? "MUMBAI" : "ALL" })}
        >
          Greater Mumbai
        </Chip>
        {SOURCE_OPTIONS.map((o) => (
          <Chip key={o.value} active={source === o.value} onClick={() => commit({ ...value, source: o.value })}>
            {o.label}
          </Chip>
        ))}
      </div>

      {/* ── Row 3: applied filters ── */}
      {applied.length > 0 && (
        <div className="-mx-[var(--gutter)] mt-2.5 flex items-center gap-1.5 overflow-x-auto px-[var(--gutter)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {applied.map((a) => (
            <button
              key={a.key}
              onClick={a.remove}
              className="inline-flex h-7 flex-shrink-0 items-center gap-1 rounded-full bg-emerald-100/70 pl-3 pr-2 text-[12px] font-medium text-emerald-900 hover:bg-emerald-100"
            >
              {a.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          <button onClick={clearAll} className="h-7 flex-shrink-0 px-2 text-[12px] font-medium text-slate-600 hover:text-slate-900">
            Clear all
          </button>
        </div>
      )}

      {/* ── FILTER SHEET ── */}
      {sheetOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/10 backdrop-blur-[10px] sm:items-center" onClick={() => setSheetOpen(false)}>
          <div className="flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-emerald-50/55 backdrop-blur-2xl ring-1 ring-inset ring-emerald-100/60 shadow-[0_8px_40px_rgba(6,78,59,0.20)] sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex-shrink-0 px-5 pt-3">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-emerald-900/15 sm:hidden" />
              <div className="flex items-center justify-between">
                <p className="text-[17px] font-bold text-[#0B1F14]">Filters</p>
                <div className="flex items-center gap-1">
                  {draftCount > 0 && (
                    <button onClick={resetSheet} className="h-8 rounded-full px-3 text-[13px] font-medium text-slate-600 hover:bg-white/40">Reset</button>
                  )}
                  <button onClick={() => setSheetOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/40" aria-label="Close">
                    <X className="h-4 w-4 text-slate-600" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 divide-y divide-emerald-100/50 overflow-y-auto px-5">
              <Section title="Property type">
                <Segmented
                  options={[
                    { label: "Any", value: undefined },
                    { label: "Residential", value: "RESIDENTIAL" as const },
                    { label: "Commercial", value: "COMMERCIAL" as const },
                  ]}
                  value={draft.propertyCategory}
                  onChange={(v) => setDraft((d) => ({ ...d, propertyCategory: v }))}
                />
              </Section>

              {isResidential && (
                <>
                  <Section title="Configuration">
                    <div className="flex flex-wrap gap-2">
                      {BHK_OPTIONS.map((b) => (
                        <Chip key={b} active={draft.bhk?.includes(b) ?? false} onClick={() => setDraft((d) => ({ ...d, bhk: toggle(d.bhk, b) }))}>
                          {b}
                        </Chip>
                      ))}
                    </div>
                  </Section>

                  <Section title="Furnishing">
                    <div className="flex flex-wrap gap-2">
                      {FURNISHING_OPTIONS.map((f) => (
                        <Chip key={f.value} active={draft.furnishing?.includes(f.value) ?? false}
                          onClick={() => setDraft((d) => ({ ...d, furnishing: toggle(d.furnishing, f.value) }))}>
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
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">₹</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder={k === "minPrice" ? "Min" : "Max"}
                        value={draft[k] ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value || undefined }))}
                        className={`${INPUT} pl-8`}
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
                    onChange={(e) => setDraft((d) => ({ ...d, datePreset: undefined, fromDate: e.target.value || undefined }))}
                    className={INPUT} />
                  <input type="date" aria-label="To date" value={draft.toDate ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, datePreset: undefined, toDate: e.target.value || undefined }))}
                    className={INPUT} />
                </div>
              </Section>

              {isRent && (
                <>
                  <Section title="Tenants allowed">
                    <div className="flex flex-wrap gap-2">
                      {TENANT_TYPE_OPTIONS.map((t) => (
                        <Chip key={t.value} active={draft.tenantTypes?.includes(t.value) ?? false}
                          onClick={() => setDraft((d) => ({ ...d, tenantTypes: toggle(d.tenantTypes, t.value) }))}>
                          {t.label}
                        </Chip>
                      ))}
                    </div>
                  </Section>
                  <Section title="Preferences">
                    <div className="flex flex-wrap gap-2">
                      {TENANT_PREF_OPTIONS.map((t) => (
                        <Chip key={t.value} active={draft.tenantRestrictions?.includes(t.value) ?? false}
                          onClick={() => setDraft((d) => ({ ...d, tenantRestrictions: toggle(d.tenantRestrictions, t.value) }))}>
                          {t.label}
                        </Chip>
                      ))}
                    </div>
                  </Section>
                </>
              )}
            </div>

            <div className="flex-shrink-0 border-t border-emerald-100/50 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
              <button onClick={applySheet} className="h-12 w-full rounded-xl bg-[#0B1F14] text-[15px] font-semibold text-white active:opacity-90">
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