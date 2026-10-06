"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, X, Check, Loader2, ChevronDown, Phone, MessageCircle, UserPlus } from "lucide-react";
import { PropertyAgentsTable } from "@/components/v2/property/PropertyAgentsTable";
import { apiPatch, apiPost } from "@/lib/api";

const LISTING_TYPE_OPTIONS       = ["RENT", "SALE"];
const PROPERTY_CATEGORY_OPTIONS  = ["RESIDENTIAL", "COMMERCIAL"];
const PROPERTY_TYPE_OPTIONS      = ["APARTMENT", "VILLA", "OFFICE", "SHOP", "WAREHOUSE", "SHOWROOM", "PLOT", "OTHER"];
const PROPERTY_STATUS_OPTIONS    = ["NEW", "REVIEW", "APPROVED", "REJECTED"];
const FURNISHING_OPTIONS         = ["FULLY_FURNISHED", "SEMI_FURNISHED", "UNFURNISHED"];
const URGENCY_OPTIONS            = ["NORMAL", "URGENT", "VERY_URGENT"];
const TENANT_TYPE_OPTIONS        = ["FAMILY", "BACHELORS", "GIRLS", "BOYS", "ANY"];
// No religion/caste/community codes — product rule. Must match backend ALLOWED_RESTRICTION_CODES.
const TENANT_RESTRICTION_OPTIONS = ["ONLY_VEGETARIAN", "NO_PETS", "WORKING_PROFESSIONALS", "ONLY_MARRIED"];
const ALLOWED_RESTRICTIONS = new Set(TENANT_RESTRICTION_OPTIONS);

const INPUT =
  "h-10 w-full rounded-xl bg-slate-50 px-3 text-[14px] text-slate-800 ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400";

function pretty(v: string): string {
  const s = v.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatPrice(v: any) {
  const n = Number(v);
  if (!v || isNaN(n)) return null;
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2).replace(/\.?0+$/, "")} Cr`;
  if (n >= 100_000)    return `₹${(n / 100_000).toFixed(2).replace(/\.?0+$/, "")} L`;
  return `₹${n.toLocaleString("en-IN")}`;
}

function toDialable(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function buildWhatsAppPrefill(property: any): string {
  const title = [property.bhk, property.propertySubType].filter(Boolean).join(" ") || "your property";
  const location = property.area || property.city || property.location || "";
  return `Hi, I'm interested in the ${title}${location ? ` in ${location}` : ""}${property.refCode ? ` (${property.refCode})` : ""}. Is it still available?`;
}

/* ------------------------------------------------------------------ */
/* PRIMITIVES                                                          */
/* ------------------------------------------------------------------ */

function Section({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex h-12 w-full items-center justify-between text-left">
        <span className="text-[14px] font-semibold text-[#0B1F14]">{title}</span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-3 pb-4">{children}</div>}
    </div>
  );
}

function Row({ label, display, editMode, children }: {
  label: string;
  display: string | null | undefined;
  editMode: boolean;
  children?: React.ReactNode;
}) {
  if (!editMode) {
    if (!display) return null;
    return (
      <div className="flex items-start justify-between gap-4">
        <span className="flex-shrink-0 text-[13px] text-slate-500">{label}</span>
        <span className="text-right text-[13px] font-medium text-[#0B1F14]">{display}</span>
      </div>
    );
  }
  return (
    <div>
      <label className="mb-1 block text-[12px] font-medium text-slate-500">{label}</label>
      {children}
    </div>
  );
}

function TextInput({ value, onChange }: { value: any; onChange: (v: string) => void }) {
  return <input type="text" value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={INPUT} />;
}

function NumberInput({ value, onChange }: { value: any; onChange: (v: number | null) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      className={INPUT}
    />
  );
}

function SelectInput({ value, options, onChange }: { value: any; options: string[]; onChange: (v: string) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={INPUT}>
      <option value="">Select…</option>
      {options.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}
    </select>
  );
}

function MultiToggle({ value = [], options, onChange }: { value: string[]; options: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = value.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(active ? value.filter((v) => v !== opt) : [...value, opt])}
            className={[
              "h-9 rounded-full px-3.5 text-[13px] font-medium transition-all",
              active ? "bg-[#0B1F14] text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200",
            ].join(" ")}
          >
            {pretty(opt)}
          </button>
        );
      })}
    </div>
  );
}

/* ── My notes — private to this workspace, works on any listing ── */
function NotesEditor({ listingId, initial }: { listingId: string; initial: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = value !== initial;

  async function save() {
    setSaving(true);
    try {
      await apiPatch(`/catalog/listings/${listingId}/state`, { notes: value.trim() || null });
      router.refresh();
    } catch {
      alert("Failed to save notes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={3}
        placeholder="Only you and your team see these notes"
        className="w-full resize-none rounded-xl bg-slate-50 px-3 py-2.5 text-[14px] text-slate-800 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
      />
      {dirty && (
        <button onClick={save} disabled={saving} className="h-9 rounded-xl bg-[#0B1F14] px-4 text-[13px] font-semibold text-white disabled:opacity-60">
          {saving ? "Saving…" : "Save notes"}
        </button>
      )}
    </div>
  );
}

/* ── Quick contact — primary realtor ── */
function QuickContactBar({ property }: { property: any }) {
  const primaryAgent = property.agents?.[0];
  const phone: string | undefined = primaryAgent?.phones?.[0]?.phone;
  if (!phone) return null;

  const initials = (primaryAgent?.name ?? "?").split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="mb-2 flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-sky-100 text-[12px] font-bold text-sky-700">
        {initials}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold text-[#0B1F14]">{primaryAgent?.name || "Realtor"}</p>
        <p className="text-[12px] text-slate-500">{phone}</p>
      </div>
      <a
        href={`tel:+${toDialable(phone)}`}
        aria-label="Call realtor"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0B1F14] ring-1 ring-inset ring-slate-200"
      >
        <Phone className="h-4 w-4" />
      </a>
      <a
        href={`https://wa.me/${toDialable(phone)}?text=${encodeURIComponent(buildWhatsAppPrefill(property))}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="WhatsApp realtor"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-white"
      >
        <MessageCircle className="h-4 w-4" />
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export function PropertyDetails({ property }: { property: any }) {
  const router = useRouter();

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Record<string, any>>({ ...property });
  const [saving, setSaving] = useState(false);

  const [attachOpen, setAttachOpen] = useState(false);
  const [attachPhone, setAttachPhone] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState("");

  const update = (field: string, value: any) => setDraft((prev) => ({ ...prev, [field]: value }));

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await apiPatch(`/catalog/listings/${property.id}`, {
        listingType: draft.listingType,
        propertyCategory: draft.propertyCategory,
        propertySubType: draft.propertySubType,
        bhk: draft.bhk,
        areaSqft: draft.areaSqft,
        furnishing: draft.furnishing,
        floor: draft.floor,
        totalFloors: draft.totalFloors,
        price: draft.price,
        deposit: draft.deposit,
        negotiable: draft.negotiable,
        urgencyLevel: draft.urgencyLevel,
        availableFrom: draft.availableFrom,
        country: draft.country,
        city: draft.city,
        area: draft.area,
        location: draft.location,
        building: draft.building,
        tenantTypes: draft.tenantTypes,
        tenantRestrictions: (draft.tenantRestrictions ?? []).filter((r: string) => ALLOWED_RESTRICTIONS.has(r)),
      });
      setEditMode(false);
      router.refresh();
    } catch {
      alert("Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setDraft({ ...property });
    setEditMode(false);
  }

  async function attachAgentByPhone() {
    setAttachError("");
    if (attachPhone.replace(/\D/g, "").length < 10) {
      setAttachError("Enter a valid 10-digit number");
      return;
    }
    setAttaching(true);
    try {
      await apiPost(`/catalog/listings/${property.id}/contacts`, { phone: attachPhone });
      setAttachOpen(false);
      setAttachPhone("");
      router.refresh();
    } catch (e: any) {
      setAttachError(e?.message ?? "Failed to attach realtor");
    } finally {
      setAttaching(false);
    }
  }

  const visibleRestrictions = (property.tenantRestrictions ?? []).filter((r: string) => ALLOWED_RESTRICTIONS.has(r));

  return (
    <div>
      {/* ── Action bar ── */}
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[15px] font-semibold text-[#0B1F14]">{editMode ? "Editing listing" : "Details"}</p>
        {!property.isPrivate ? (
          <span className="text-[12px] text-slate-400">From the original post</span>
        ) : !editMode ? (
          <button
            onClick={() => setEditMode(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ) : (
          <div className="flex gap-2">
            <button onClick={cancel} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button onClick={save} disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B1F14] px-4 text-[13px] font-semibold text-white disabled:opacity-60">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        )}
      </div>

      {!editMode && <QuickContactBar property={property} />}

      <Section title="Overview" defaultOpen>
        <Row label="Listing type" display={property.listingType && pretty(property.listingType)} editMode={editMode}>
          <SelectInput value={draft.listingType} options={LISTING_TYPE_OPTIONS} onChange={(v) => update("listingType", v)} />
        </Row>
        <Row label="Category" display={property.propertyCategory && pretty(property.propertyCategory)} editMode={editMode}>
          <SelectInput value={draft.propertyCategory} options={PROPERTY_CATEGORY_OPTIONS} onChange={(v) => update("propertyCategory", v)} />
        </Row>
        <Row label="Type" display={property.propertySubType && pretty(property.propertySubType)} editMode={editMode}>
          <SelectInput value={draft.propertySubType} options={PROPERTY_TYPE_OPTIONS} onChange={(v) => update("propertySubType", v)} />
        </Row>
        <Row label="BHK" display={property.bhk} editMode={editMode}>
          <TextInput value={draft.bhk} onChange={(v) => update("bhk", v)} />
        </Row>
        <Row label="Carpet area" display={property.areaSqft ? `${Number(property.areaSqft).toLocaleString("en-IN")} sqft` : null} editMode={editMode}>
          <NumberInput value={draft.areaSqft} onChange={(v) => update("areaSqft", v)} />
        </Row>
        <Row label="Furnishing" display={property.furnishing && pretty(property.furnishing)} editMode={editMode}>
          <SelectInput value={draft.furnishing} options={FURNISHING_OPTIONS} onChange={(v) => update("furnishing", v)} />
        </Row>
        {editMode ? (
          <div className="grid grid-cols-2 gap-3">
            <Row label="Floor" display={null} editMode><NumberInput value={draft.floor} onChange={(v) => update("floor", v)} /></Row>
            <Row label="Total floors" display={null} editMode><NumberInput value={draft.totalFloors} onChange={(v) => update("totalFloors", v)} /></Row>
          </div>
        ) : (
          <Row
            label="Floor"
            display={property.floor != null ? `${property.floor}${property.totalFloors ? ` of ${property.totalFloors}` : ""}` : null}
            editMode={false}
          />
        )}

      </Section>

      <Section title="Pricing">
        <Row label="Price" display={formatPrice(property.price)} editMode={editMode}>
          <NumberInput value={draft.price} onChange={(v) => update("price", v)} />
        </Row>
        <Row label="Deposit" display={formatPrice(property.deposit)} editMode={editMode}>
          <NumberInput value={draft.deposit} onChange={(v) => update("deposit", v)} />
        </Row>
        <Row label="Urgency" display={property.urgencyLevel && property.urgencyLevel !== "NORMAL" ? pretty(property.urgencyLevel) : null} editMode={editMode}>
          <SelectInput value={draft.urgencyLevel} options={URGENCY_OPTIONS} onChange={(v) => update("urgencyLevel", v)} />
        </Row>
        <Row label="Negotiable" display={property.negotiable == null ? null : property.negotiable ? "Yes" : "No"} editMode={editMode}>
          <SelectInput
            value={draft.negotiable === true ? "YES" : draft.negotiable === false ? "NO" : ""}
            options={["YES", "NO"]}
            onChange={(v) => update("negotiable", v === "" ? null : v === "YES")}
          />
        </Row>
        <Row
          label="Available from"
          display={property.availableFrom ? new Date(property.availableFrom).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null}
          editMode={editMode}
        >
          <input type="date" value={draft.availableFrom?.slice(0, 10) ?? ""} onChange={(e) => update("availableFrom", e.target.value || null)} className={INPUT} />
        </Row>
      </Section>

      <Section title="Location">
        {(["building", "area", "location", "city", "country"] as const).map((f) => (
          <Row key={f} label={pretty(f)} display={property[f]} editMode={editMode}>
            <TextInput value={draft[f]} onChange={(v) => update(f, v)} />
          </Row>
        ))}
      </Section>

      <Section title="Tenant preferences">
        <Row label="Tenants allowed" display={property.tenantTypes?.length ? property.tenantTypes.map(pretty).join(", ") : null} editMode={editMode}>
          <MultiToggle value={draft.tenantTypes || []} options={TENANT_TYPE_OPTIONS} onChange={(v) => update("tenantTypes", v)} />
        </Row>
        <Row label="Preferences" display={visibleRestrictions.length ? visibleRestrictions.map(pretty).join(", ") : null} editMode={editMode}>
          <MultiToggle value={draft.tenantRestrictions || []} options={TENANT_RESTRICTION_OPTIONS} onChange={(v) => update("tenantRestrictions", v)} />
        </Row>
        {!editMode && !property.tenantTypes?.length && !visibleRestrictions.length && (
          <p className="text-[13px] text-slate-400">No preferences stated.</p>
        )}
      </Section>

      <Section title="Realtors">
        {property.firmName && <Row label="Firm" display={property.firmName} editMode={false} />}

        <PropertyAgentsTable
          propertyId={property.id}
          firmName={property.firmName}
          agents={property.agents || []}
          confidence={property.confidence}
          editable={false}
          property={property}
        />

        {!property.isPrivate ? null : attachOpen ? (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <input
              type="tel"
              inputMode="tel"
              autoFocus
              placeholder="Realtor phone, e.g. 98200 00000"
              value={attachPhone}
              onChange={(e) => setAttachPhone(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") attachAgentByPhone(); }}
              className={INPUT.replace("bg-slate-50", "bg-white")}
            />
            {attachError && <p className="text-[12px] text-red-600">{attachError}</p>}
            <div className="flex gap-2">
              <button onClick={attachAgentByPhone} disabled={attaching} className="h-9 flex-1 rounded-xl bg-[#0B1F14] text-[13px] font-semibold text-white disabled:opacity-60">
                {attaching ? "Adding…" : "Add realtor"}
              </button>
              <button onClick={() => { setAttachOpen(false); setAttachError(""); }} className="h-9 flex-1 rounded-xl bg-white text-[13px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setAttachOpen(true)} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700">
            <UserPlus className="h-4 w-4" /> Add realtor by phone
          </button>
        )}
      </Section>

      <Section title="My notes" defaultOpen={Boolean(property.notes)}>
        <NotesEditor listingId={property.id} initial={property.notes ?? ""} />
      </Section>
    </div>
  );
}