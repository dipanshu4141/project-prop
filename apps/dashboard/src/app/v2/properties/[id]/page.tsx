import { serverGet } from "@/lib/serverApi";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, MapPin, Ruler, Sofa, Layers, Zap, Phone, MessageCircle } from "lucide-react";

import { PropertyDetails } from "@/components/v2/property/PropertyDetails";
import { MediaGallery } from "@/components/v2/property/MediaGallery";
import { PropertySectionTabs } from "@/components/v2/property/PropertySectionTabs";
import { DeletePropertyButton } from "@/components/v2/property/DeletePropertyButton";
import { MessagePreview } from "@/components/v2/property/MessagePreview";
import { MatchingRequirements } from "@/components/v2/property/MatchingRequirements";
import { PropertyStatusSelect, type AvailabilityStatus } from "@/components/v2/property/PropertyStatusSelect";

type Property = {
  id:                  string;
  refCode:             string;
  isPrivate:           boolean;
  listingType:         string | null;
  propertyCategory:    string | null;
  propertySubType:     string | null;
  bhk:                 string | null;
  areaSqft:            number | null;
  furnishing:          string | null;
  floor:               number | null;
  totalFloors:         number | null;
  price:               string | number | null;
  originalPrice:       string | number | null;
  deposit:             string | number | null;
  negotiable:          boolean | null;
  urgencyLevel:        string | null;
  availableFrom:       string | null;
  city:                string | null;
  area:                string | null;
  location:            string | null;
  building:            string | null;
  tenantTypes:         string[];
  tenantRestrictions:  string[];
  availability:        AvailabilityStatus;
  notes:               string | null;
  firmName:            string | null;
  confidence:          number;
  canonicalPropertyId: string;
  agents:              any[];
  sourceGroups:        string[];
  message:             { rawText: string; groupName: string | null; receivedAt: string } | null;
  workspaceListingId:  string | null;
  mediaCount:          number;
  firstSeenAt:         string;
  lastSeenAt:          string;
};

async function getProperty(id: string): Promise<Property | null> {
  try { return await serverGet<Property>(`/catalog/listings/${id}`); }
  catch { return null; }
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return isNaN(n) || n <= 0 ? null : n;
}

function formatINR(rupees: number): string {
  if (rupees >= 10_000_000) return `₹${(rupees / 10_000_000).toFixed(2).replace(/\.?0+$/, "")}Cr`;
  if (rupees >= 100_000)    return `₹${(rupees / 100_000).toFixed(2).replace(/\.?0+$/, "")}L`;
  return `₹${rupees.toLocaleString("en-IN")}`;
}

function prettyEnum(s: string | null): string | null {
  if (!s || s === "OTHER") return null;
  return s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
}

function bhkLabel(bhk: string | null): string | null {
  if (!bhk) return null;
  if (/studio|rk/i.test(bhk)) return bhk;
  return `${bhk.replace(/bhk/i, "").trim()} BHK`;
}

function buildTitle(p: Property): string {
  return [bhkLabel(p.bhk), prettyEnum(p.propertySubType)].filter(Boolean).join(" ") || "Property";
}

function postedLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 7) return `Posted ${days}d ago`;
  return `Posted ${date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

function toDialable(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function buildWhatsAppPrefill(p: Property): string {
  const locality = p.area || p.city || p.location || "";
  return `Hi, I'm interested in the ${buildTitle(p)}${locality ? ` in ${locality}` : ""}. Is it still available?`;
}

function agentInitials(name?: string | null): string {
  if (!name) return "?";
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const property = await getProperty(id);
  if (!property) notFound();

  const p = property;
  const isSale = p.listingType === "SALE";
  const title = buildTitle(p);
  const price = toNum(p.price);
  const originalPrice = toNum(p.originalPrice);
  const priceOverridden = price !== null && originalPrice !== null && price !== originalPrice;
  const deposit = toNum(p.deposit);
  const isUrgent = p.urgencyLevel === "URGENT" || p.urgencyLevel === "VERY_URGENT";
  const locationLine = [p.area, p.city].filter(Boolean).join(", ");

  const primaryAgent = p.agents?.[0];
  const agentPhone: string | undefined = primaryAgent?.phones?.[0]?.phone;
  const agentName: string = primaryAgent?.name || "Realtor";

  const attributes = [
    { icon: MapPin, label: p.area || p.city || "—" },
    { icon: Ruler,  label: p.areaSqft ? `${p.areaSqft.toLocaleString("en-IN")} sqft` : "—" },
    { icon: Sofa,   label: prettyEnum(p.furnishing) ?? "—" },
    { icon: Layers, label: p.floor != null ? `Floor ${p.floor}${p.totalFloors ? `/${p.totalFloors}` : ""}` : "—" },
  ];

  // Matches still read the legacy copy until phase 3c.
  const matchesId = p.id;

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <div className="mx-auto max-w-2xl pb-8 lg:pt-6">

        {/* ── HERO ── */}
        <div className="bg-[#0B1F14] px-5 pt-5 pb-7 lg:rounded-t-3xl">
          <div className="flex items-start justify-between gap-3">
            <Link
              href="/v2/properties"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/15"
              aria-label="Back to properties"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>
            <div className="flex items-center gap-2">
              {isUrgent && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-[12px] font-semibold text-white">
                  <Zap className="h-3 w-3" /> {p.urgencyLevel === "VERY_URGENT" ? "Very urgent" : "Urgent"}
                </span>
              )}
              <div className="[&_button]:border-white/25 [&_button]:text-white/80 [&_button]:hover:border-red-400/60 [&_button]:hover:text-red-300 [&_button]:hover:bg-red-500/10">
                <DeletePropertyButton propertyId={p.id} propertyLabel={title} isPrivate={p.isPrivate} />
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {p.isPrivate && (
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium text-white/80">Your inventory</span>
            )}
            {postedLabel(p.message?.receivedAt ?? p.lastSeenAt) && (
              <span className="text-[12.5px] text-white/50">{postedLabel(p.message?.receivedAt ?? p.lastSeenAt)}</span>
            )}
          </div>

          <h1 className="mt-3 text-[24px] font-bold leading-tight text-white">{title}</h1>
          {(p.building || locationLine) && (
            <p className="mt-0.5 text-[14px] text-white/60">{[p.building, locationLine].filter(Boolean).join(" · ")}</p>
          )}
          {p.sourceGroups.length > 0 && (
            <p className="mt-2 text-[12px] text-white/45">
              Seen in {p.sourceGroups.slice(0, 2).join(", ")}
              {p.sourceGroups.length > 2 ? ` +${p.sourceGroups.length - 2}` : ""}
            </p>
          )}
        </div>

        {/* ── SHEET ── */}
        <div className="relative -mt-4 rounded-t-3xl bg-white px-5 pt-5 pb-5">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-[28px] font-bold tracking-tight text-[#141233]">
                  {price ? formatINR(price) : "Price on request"}
                </span>
                {price && !isSale && <span className="text-[14px] text-slate-500">/mo</span>}
              </div>
              {priceOverridden && originalPrice && (
                <p className="text-[12px] text-slate-400">Posted at {formatINR(originalPrice)}</p>
              )}
              {deposit && <span className="text-[14px] text-slate-500">Deposit {formatINR(deposit)}</span>}
            </div>

            <div className="flex flex-shrink-0 flex-wrap justify-end gap-1.5">
              <span className={[
                "rounded-full px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm",
                isSale ? "bg-gradient-to-r from-violet-500 to-violet-600" : "bg-gradient-to-r from-emerald-500 to-emerald-600",
              ].join(" ")}>
                For {isSale ? "sale" : "rent"}
              </span>
              {p.propertyCategory && (
                <span className="rounded-full bg-gradient-to-r from-slate-700 to-slate-800 px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm">
                  {prettyEnum(p.propertyCategory)}
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <PropertyStatusSelect listingId={p.id} current={p.availability} variant="compact" />
            {p.negotiable && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-medium text-emerald-800">Negotiable</span>
            )}
            {p.availableFrom && (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] text-slate-600">
                Available {new Date(p.availableFrom).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-4 border-y border-slate-100 py-4">
            {attributes.map(({ icon: Icon, label }, i) => (
              <div key={i} className="flex min-w-0 flex-col items-center gap-1.5 px-1 text-center">
                <Icon className="h-5 w-5 text-emerald-700" strokeWidth={1.75} />
                <span className={`w-full truncate text-[12px] ${label === "—" ? "text-slate-300" : "text-slate-600"}`} title={label}>
                  {label}
                </span>
              </div>
            ))}
          </div>

          {agentPhone && (
            <div className="mt-5">
              <div className="mb-2 flex items-center gap-2">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-sky-100 text-[10px] font-bold text-sky-700">
                  {agentInitials(agentName)}
                </span>
                <p className="text-[13px] font-medium text-slate-600">{agentName}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`tel:+${toDialable(agentPhone)}`}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold text-[#141233] ring-1 ring-inset ring-slate-200"
                >
                  <Phone className="h-4 w-4" /> Call
                </a>
                <a
                  href={`https://wa.me/${toDialable(agentPhone)}?text=${encodeURIComponent(buildWhatsAppPrefill(p))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[14px] font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              </div>
            </div>
          )}

          {p.message && <MessagePreview message={p.message.rawText} groupName={p.message.groupName} />}
        </div>

        {/* ── TABS ── */}
        <div className="space-y-3 px-4 pt-4">
          <PropertySectionTabs
            listingId={matchesId}
            detailsContent={
              <div className="rounded-2xl bg-white px-4 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <PropertyDetails property={p} />
              </div>
            }
            mediaContent={<MediaGallery listingId={p.id} canonicalPropertyId={p.canonicalPropertyId} />}
            matchingContent={<MatchingRequirements listingId={matchesId} />}
            mediaCount={p.mediaCount ?? 0}
          />
        </div>
      </div>
    </div>
  );
}