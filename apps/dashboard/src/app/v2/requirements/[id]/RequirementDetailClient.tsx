'use client';

import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/fetcher';
import { apiPost } from '@/lib/api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
    ChevronLeft, Phone, MessageCircle, Pencil, X, Lock, MapPin, Users, Link2, Clock,
  ChevronDown, Zap, MoreHorizontal, BookmarkCheck, CalendarCheck, Handshake,
  ThumbsDown, Ban, RotateCcw, Check, AlertCircle, Send, ArrowUpRight, type LucideIcon,
} from 'lucide-react';
import { MessageModal } from '@/components/v2/property/MessageModal';
import type { RequirementDetailData, Candidate, RequirementDetail, CandidateListing } from './page';

/* ------------------------------------------------------------------ */
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */

export function timeAgo(iso?: string | null): string {
  if (!iso) return '—';
  const diff  = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7)   return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Future timestamps: "Today 3:30 pm", "Tomorrow 10:00 am", "4 Oct 9:00 am". */
function nextLabel(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const dayStart = new Date(d);
  dayStart.setHours(0, 0, 0, 0);
  const diffDays = Math.round((dayStart.getTime() - startOfToday.getTime()) / 86_400_000);
  if (diffDays <= 0) return `Today ${time}`;
  if (diffDays === 1) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${time}`;
}

function toRupees(paise: string | null): number | null {
  if (!paise) return null;
  const n = Number(paise);
  return isNaN(n) ? null : n / 100;
}

function formatINR(rupees: number): string {
  if (rupees >= 10_000_000) return `₹${(rupees / 10_000_000).toFixed(1)}Cr`;
  if (rupees >= 100_000)    return `₹${(rupees / 100_000).toFixed(1)}L`;
  if (rupees >= 1_000)      return `₹${(rupees / 1_000).toFixed(0)}k`;
  return `₹${rupees.toLocaleString('en-IN')}`;
}

const RENTAL_TYPES = new Set(['RENT', 'PG', 'HEAVY_DEPOSIT', 'LEASE']);

function budgetParts(r: RequirementDetail): { main: string; suffix: string } {
  const min = toRupees(r.budgetMin);
  const max = toRupees(r.budgetMax);
  const suffix = RENTAL_TYPES.has(r.transactionType) ? '/mo' : '';
  const prefix = r.budgetConfidence === 'LOW' ? '~' : '';
  if (min !== null && max !== null && min !== max) return { main: `${prefix}${formatINR(min)}–${formatINR(max)}`, suffix };
  if (min !== null) return { main: `${prefix}${formatINR(min)}+`, suffix };
  if (max !== null) return { main: `${prefix}Up to ${formatINR(max)}`, suffix };
  return { main: 'Budget N/A', suffix: '' };
}

function configLabel(r: RequirementDetail): string {
  let bhk: string | null = null;
  if (r.bhkMin != null || r.bhkMax != null) {
    bhk = r.bhkMin != null && r.bhkMax != null && r.bhkMin !== r.bhkMax
      ? `${r.bhkMin}–${r.bhkMax} BHK`
      : `${r.bhkMin ?? r.bhkMax} BHK`;
  }
  const sub = r.propertySubType ? r.propertySubType.charAt(0).toUpperCase() + r.propertySubType.slice(1).toLowerCase() : null;
  return [bhk, sub].filter(Boolean).join(' ') || 'Any configuration';
}

function localityLine(localities: string[]): string {
  if (!localities.length) return 'Any area';
  if (localities.length <= 2) return localities.join(', ');
  return `${localities.slice(0, 2).join(', ')} +${localities.length - 2}`;
}

function formatListingPrice(price: string | null, listingType: string | null): string {
  if (!price) return 'price on request';
  const n = parseInt(price, 10);
  if (isNaN(n) || n <= 0) return 'price on request';
  if (listingType === 'RENT') {
    if (n >= 100_000) return `₹${(n / 100_000).toFixed(1)}L/mo`;
    return `₹${n.toLocaleString('en-IN')}/mo`;
  }
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000)    return `₹${(n / 100_000).toFixed(1)}L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

export function getListingPhone(listing: CandidateListing): string | null {
  const agentPhone = listing.listingAgents?.[0]?.agent?.phones?.[0]?.phone;
  if (agentPhone) return agentPhone;
  if (listing.contacts?.length) return listing.contacts[0];
  if (listing.senderContact) return listing.senderContact;
  return null;
}

function getListingAgentName(listing: CandidateListing): string {
  return listing.listingAgents?.[0]?.agent?.name || 'Realtor';
}

export function toDialableDigits(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

function listingTitle(listing: CandidateListing): string {
  return [listing.bhk, listing.propertySubType].filter(Boolean).join(' ') || listing.refCode || 'Property';
}

/** First contact — the original "saw your post" message. */
export function buildFollowUpMessage(listing: CandidateListing, requirement: RequirementDetail): string {
  const config = [listing.bhk, listing.propertySubType].filter(Boolean).join(' ') || 'the property';
  const locality = listing.area || listing.location || 'your area';
  const budget = formatListingPrice(listing.price, listing.listingType);
  const group = listing.message?.groupName || 'the group';
  const profile = requirement.clientProfile || 'a client';
  return `Saw your post for ${config} in ${locality} at ${budget} in ${group}. Still available? Client: ${profile}. Please share photos/video.`;
}

/** Later contact — message matched to where this match currently stands. */
function buildNudgeMessage(c: Candidate, requirement: RequirementDetail): string {
  const l = c.listing;
  const config = [l.bhk, l.propertySubType].filter(Boolean).join(' ') || 'property';
  const locality = l.area || l.location || 'your area';
  switch (c.status) {
    case 'AWAITING_MEDIA':
      return `Hi, following up on the ${config} in ${locality}. Could you share the photos/video when you get a chance?`;
    case 'AWAITING_AVAILABILITY':
      return `Hi, checking back on the ${config} in ${locality}. Is it still available?`;
    case 'CALL_NO_ANSWER':
      return `Hi, I tried calling about the ${config} in ${locality}. Is it still available?`;
    case 'SHORTLISTED':
      return `Hi, my client likes the ${config} in ${locality}. Can we fix a time to visit?`;
    case 'VISIT_SCHEDULED':
      return `Hi, confirming the visit for the ${config} in ${locality}. Is the time still good?`;
    default:
      return buildFollowUpMessage(l, requirement);
  }
}

/** Opening message to whoever posted the requirement. */
/** Opening message to whoever posted the requirement. Quotes the original post and asks if it is still active. */
function buildPosterMessage(r: RequirementDetail): string {
  const original = (r.message?.rawText ?? '').trim();
  const quoted = original.length > 500 ? `${original.slice(0, 500)}…` : original;
  const where = r.localities[0] ? ` in ${r.localities[0]}` : '';
  const intro = original
    ? 'Hi, I saw your requirement in the group:'
    : `Hi, I saw your requirement for ${configLabel(r)}${where}.`;
  const quote = quoted ? `\n\n"${quoted}"\n\n` : '\n\n';
  return `${intro}${quote}Is this requirement still active? If yes, I'd like to share some matching properties with you.`;
}

/** Sends a matched listing to the poster. Deliberately excludes the listing realtor's number. */
function buildSendToPosterMessage(c: Candidate): string {
  const l = c.listing;
  const config = [l.bhk, l.propertySubType].filter(Boolean).join(' ') || 'a property';
  const where = l.area || l.location || '';
  return `Hi, regarding your requirement — I have ${config}${where ? ` in ${where}` : ''} at ${formatListingPrice(l.price, l.listingType)}. Shall I share photos/video?`;
}

const TXN_LABEL: Record<string, string> = {
  RENT: 'Rent', SALE: 'Sale', PG: 'PG', LEASE: 'Lease', HEAVY_DEPOSIT: 'Heavy deposit',
};

const TXN_GRADIENT: Record<string, string> = {
  RENT:          'from-indigo-500 to-indigo-600',
  SALE:          'from-violet-500 to-violet-600',
  PG:            'from-sky-500 to-sky-600',
  LEASE:         'from-amber-500 to-amber-600',
  HEAVY_DEPOSIT: 'from-rose-500 to-rose-600',
};

const CHAIN_LABEL: Record<string, string> = {
  DIRECT: 'Direct', PLUS_ONE: '+1 OK', NO_PLUS_ONE: 'No +1', UNKNOWN: 'Not stated',
};

export const STATUS_META: Record<string, { label: string; dot: string }> = {
  CALL_NO_ANSWER:           { label: 'No answer',                dot: 'bg-amber-400' },
  AWAITING_AVAILABILITY:    { label: 'Awaiting availability',    dot: 'bg-sky-400' },
  AWAITING_MEDIA:           { label: 'Awaiting photos/video',    dot: 'bg-violet-400' },
  SHORTLISTED:              { label: 'Shortlisted',              dot: 'bg-emerald-500' },
  VISIT_SCHEDULED:          { label: 'Visit scheduled',          dot: 'bg-emerald-600' },
  DEAL:                     { label: 'Deal',                     dot: 'bg-[#141233]' },
  NOT_AVAILABLE:            { label: 'Not available',            dot: 'bg-slate-300' },
  REJECTED_FOR_THIS_CLIENT: { label: 'Not a fit',                dot: 'bg-red-300' },
};

export const OUTCOME_OPTIONS = [
  { label: 'Not available',            status: 'NOT_AVAILABLE',            outcome: 'not_available',         dot: 'bg-slate-300', toast: 'Marked unavailable' },
  { label: 'Will confirm on WhatsApp', status: 'AWAITING_AVAILABILITY',    outcome: 'will_confirm_whatsapp', dot: 'bg-sky-400',   toast: "Okay — we'll remind you tomorrow" },
  { label: 'Sending photos/video',     status: 'AWAITING_MEDIA',           outcome: 'sending_media',         dot: 'bg-violet-400', toast: "Okay — we'll remind you tomorrow" },
  { label: 'No answer',                status: 'CALL_NO_ANSWER',           outcome: 'no_answer',             dot: 'bg-amber-400', toast: "Logged — we'll remind you in 2 hours" },
  { label: 'Client rejected',          status: 'REJECTED_FOR_THIS_CLIENT', outcome: 'client_rejected',       dot: 'bg-red-300',   toast: 'Marked not a fit' },
];

export const MOVE_TOAST: Record<string, string> = {
  SHORTLISTED:              'Shortlisted',
  VISIT_SCHEDULED:          'Visit scheduled',
  DEAL:                     'Deal started',
  REJECTED_FOR_THIS_CLIENT: 'Marked not a fit',
  NOT_AVAILABLE:            'Marked unavailable',
  NEW:                      'Moved back to matches',
};

/* ------------------------------------------------------------------ */
/* WORKFLOW MODEL                                                      */
/* ------------------------------------------------------------------ */

type Stage = 'matches' | 'waiting' | 'interested' | 'deals' | 'closed';

const WAITING_STATUSES = new Set(['CALL_NO_ANSWER', 'AWAITING_AVAILABILITY', 'AWAITING_MEDIA']);

const STAGE_HINT: Record<Stage, string> = {
  matches:    'Best fits for this client. Contact one, tell us what happened, and the next best match takes its place.',
  waiting:    'Overdue follow-ups come first.',
  interested: 'Properties your client likes. Next step: book a visit or start a deal.',
  deals:      'Deals started from this requirement.',
  closed:     'Unavailable or not a fit. You can move them back to matches.',
};

const STAGE_EMPTY: Record<Exclude<Stage, 'matches'>, { title: string; body: string }> = {
  waiting:    { title: 'Nothing waiting', body: 'Listings you contact that need a reply show up here, with reminders.' },
  interested: { title: 'Nothing shortlisted yet', body: 'Use the ⋯ menu on a match to shortlist it or schedule a visit.' },
  deals:      { title: 'No deals yet', body: 'Start a deal from a shortlisted match to record who is in the chain.' },
  closed:     { title: 'Nothing closed', body: 'Matches marked unavailable or not a fit are kept here.' },
};

function isDue(c: Candidate): boolean {
  return WAITING_STATUSES.has(c.status) && !!c.nextActionAt && new Date(c.nextActionAt).getTime() <= Date.now();
}

const byNext = (a: Candidate, b: Candidate) =>
  (a.nextActionAt ? new Date(a.nextActionAt).getTime() : Number.MAX_SAFE_INTEGER) -
  (b.nextActionAt ? new Date(b.nextActionAt).getTime() : Number.MAX_SAFE_INTEGER);

/* ------------------------------------------------------------------ */
/* STATUS MENU                                                         */
/* ------------------------------------------------------------------ */

type MenuOption = { status: string; label: string; icon: LucideIcon; confirm?: string; danger?: boolean };

const OPT_SHORTLIST: MenuOption = { status: 'SHORTLISTED', label: 'Shortlist', icon: BookmarkCheck };
const OPT_VISIT: MenuOption = { status: 'VISIT_SCHEDULED', label: 'Schedule visit', icon: CalendarCheck };
const OPT_DEAL: MenuOption = {
  status: 'DEAL', label: 'Start deal', icon: Handshake,
  confirm: 'Start a deal for this match? This only records who is in the chain — no money moves through GrowCliento.',
};
const OPT_NOT_FIT: MenuOption = { status: 'REJECTED_FOR_THIS_CLIENT', label: 'Not a fit', icon: ThumbsDown };
const OPT_UNAVAILABLE: MenuOption = {
  status: 'NOT_AVAILABLE', label: 'No longer available', icon: Ban, danger: true,
  confirm: 'Mark as no longer available? It will be hidden from your matches and flagged for other realtors too.',
};
const OPT_BACK: MenuOption = { status: 'NEW', label: 'Back to matches', icon: RotateCcw };

export function moveOptionsFor(status: string): MenuOption[] {
  switch (status) {
    case 'NEW':
      return [OPT_SHORTLIST, OPT_VISIT, OPT_DEAL, OPT_NOT_FIT];
    case 'CALL_NO_ANSWER':
    case 'AWAITING_AVAILABILITY':
    case 'AWAITING_MEDIA':
      return [OPT_SHORTLIST, OPT_VISIT, OPT_DEAL, OPT_NOT_FIT, OPT_UNAVAILABLE, OPT_BACK];
    case 'SHORTLISTED':
      return [OPT_VISIT, OPT_DEAL, OPT_NOT_FIT, OPT_BACK];
    case 'VISIT_SCHEDULED':
      return [OPT_DEAL, OPT_NOT_FIT];
    case 'REJECTED_FOR_THIS_CLIENT':
      return [OPT_BACK];
    default:
      return []; // DEAL, NOT_AVAILABLE: terminal
  }
}

export function StatusMenu({ options, onSelect }: { options: MenuOption[]; onSelect: (status: string) => void }) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  if (options.length === 0) return null;

  return (
    <div className="relative flex-shrink-0">
      <button
        ref={btnRef}
        onClick={(e) => {
          e.stopPropagation();
          if (!open && btnRef.current) {
            const rect = btnRef.current.getBoundingClientRect();
            setDropUp(window.innerHeight - rect.bottom < 300);
          }
          setOpen((v) => !v);
        }}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className={[
              'absolute right-0 z-20 w-52 overflow-hidden rounded-xl bg-white p-1 shadow-[0_8px_24px_rgba(30,27,75,0.15)] ring-1 ring-slate-100',
              dropUp ? 'bottom-full mb-1' : 'top-full mt-1',
            ].join(' ')}
          >
            {options.map((o) => (
              <button
                key={o.status}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  if (o.confirm && !confirm(o.confirm)) return;
                  onSelect(o.status);
                }}
                className={[
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium hover:bg-slate-50',
                  o.danger ? 'text-red-600' : 'text-slate-700',
                ].join(' ')}
              >
                <o.icon className={['h-4 w-4', o.danger ? 'text-red-500' : 'text-indigo-600'].join(' ')} strokeWidth={1.75} />
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SMALL PIECES                                                        */
/* ------------------------------------------------------------------ */

function ScoreBadge({ score, muted = false }: { score: number; muted?: boolean }) {
  const strong = score >= 60 && !muted;
  return (
    <span className={[
      'inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums',
      strong ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-50 text-amber-700',
    ].join(' ')}>
      {score}% match
    </span>
  );
}

function ChainChip({ candidate }: { candidate: Candidate }) {
  if (!candidate.expectedChain) return null;
  if (candidate.chainWarning) {
    return <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-600">⚠ 3-way, no +1</span>;
  }
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
      {candidate.expectedChain === 'TWO_WAY' ? '2-way' : '3-way'}
    </span>
  );
}

function ExplainList({ explain }: { explain: Candidate['explain'] }) {
  const [open, setOpen] = useState(false);
  const passed = explain.filter((e) => e.symbol === '✓').length;
  const judged = explain.filter((e) => e.symbol !== '–').length;
  const shown = open ? explain : explain.filter((e) => e.symbol === '✗').slice(0, 2);

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-[12px] text-slate-500"
      >
        <span>{passed} of {judged} criteria match</span>
        <ChevronDown className={['h-3.5 w-3.5 transition-transform', open ? 'rotate-180' : ''].join(' ')} />
      </button>
      {shown.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {shown.map((e, i) => (
            <li key={i} className="flex items-start gap-1.5 text-[12px] leading-snug">
              <span className={e.symbol === '✓' ? 'text-emerald-500' : e.symbol === '–' ? 'text-slate-300' : 'text-red-400'}>{e.symbol}</span>
              <span className="text-slate-500"><span className="text-slate-700">{e.label}</span> · {e.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl bg-white px-6 py-12 text-center">
      <p className="text-[14px] font-medium text-[#141233]">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-[12.5px] text-slate-400">{body}</p>
    </div>
  );
}

function SectionHeader({ title, count, amber = false }: { title: string; count: number; amber?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1">
      <span className={`h-2 w-2 rounded-full ${amber ? 'bg-amber-400' : 'bg-slate-300'}`} />
      <p className={`text-[13px] font-semibold ${amber ? 'text-amber-800' : 'text-slate-700'}`}>{title}</p>
      <span className="text-[12px] text-slate-400">{count}</span>
    </div>
  );
}

const CARD_SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_16px_rgba(30,27,75,0.05)]';

function ListingMessageButton({ message, groupName }: { message: string; groupName: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        aria-label="View original message"
        className="flex h-8 w-8 items-center justify-center rounded-full text-indigo-600 hover:bg-indigo-50"
      >
        <MessageCircle className="h-4 w-4" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={() => setOpen(false)}>
          <div
            className="max-h-[70vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-[16px] font-semibold text-[#141233]">
                Original message{groupName ? ` · ${groupName}` : ''}
              </p>
              <button onClick={() => setOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100">
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-[13.5px] leading-relaxed text-slate-700">{message}</p>
          </div>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* CANDIDATE CARD (stage: To contact)                                  */
/* ------------------------------------------------------------------ */

function CandidateCard({
  candidate, requirement, onTap, onAdvance,
}: {
  candidate: Candidate;
  requirement: RequirementDetail;
  onTap: (candidateId: string, channel: 'CALL' | 'WHATSAPP') => void;
  onAdvance: (candidateId: string, status: string) => void;
}) {
  const { listing } = candidate;

  if (candidate.locked) {
    return (
      <div className={`relative overflow-hidden rounded-2xl bg-white p-4 ${CARD_SHADOW}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-[#141233]">{listingTitle(listing)}</p>
            <p className="mt-0.5 truncate text-[13px] text-slate-500">
              {listing.area || '—'} · {formatListingPrice(listing.price, listing.listingType)}
            </p>
          </div>
                    {listing.isMine && (
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">Yours</span>
          )}
          <ScoreBadge score={candidate.score} />
        </div>

        <div className="mt-3"><ExplainList explain={candidate.explain} /></div>

        {/* Decorative placeholder only — no real contact data is ever rendered. */}
        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-3">
          <div className="select-none blur-[5px]" aria-hidden>
            <p className="text-[13px] font-medium text-slate-700">Realtor name</p>
            <p className="text-[12px] text-slate-500">+91 98••• •••••</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141233] px-3 py-1.5 text-[12px] font-semibold text-white">
            <Lock className="h-3 w-3" /> Unlock contact
          </span>
        </div>
      </div>
    );
  }

  const phone = getListingPhone(listing);
  const agentName = getListingAgentName(listing);
  const locationLine = listing.area || listing.location || '—';
  const initials = agentName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className={`rounded-2xl bg-white p-4 ${CARD_SHADOW}`}>
      <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
          <Link
            href={`/v2/properties/${listing.id}`}
            className="group inline-flex max-w-full items-center gap-1 text-[15px] font-semibold text-[#141233]"
          >
            <span className="truncate">{listingTitle(listing)}</span>
            <ArrowUpRight className="h-3.5 w-3.5 flex-shrink-0 text-indigo-600 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <p className="mt-0.5 truncate text-[13px] text-slate-500">{locationLine}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {listing.message?.rawText && (
            <ListingMessageButton message={listing.message.rawText} groupName={listing.message.groupName ?? null} />
          )}
          <ScoreBadge score={candidate.score} />
          <StatusMenu options={moveOptionsFor('NEW')} onSelect={(s) => onAdvance(candidate.id, s)} />
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <p className="text-[17px] font-bold text-[#141233]">{formatListingPrice(listing.price, listing.listingType)}</p>
        <ChainChip candidate={candidate} />
      </div>

      <div className="my-3 h-px bg-slate-100" />
      <ExplainList explain={candidate.explain} />

      {phone ? (
        <>
          <div className="mt-3 flex items-center gap-2">
            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-sky-100 text-[10px] font-bold text-sky-700">
              {initials}
            </span>
            <p className="text-[12.5px] font-medium text-slate-600">{agentName}</p>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a
              href={`tel:+${toDialableDigits(phone)}`}
              onClick={() => onTap(candidate.id, 'CALL')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold text-[#141233] ring-1 ring-inset ring-slate-200 active:bg-slate-50"
            >
              <Phone className="h-4 w-4" /> Call
            </a>
            <a
              href={`https://wa.me/${toDialableDigits(phone)}?text=${encodeURIComponent(buildFollowUpMessage(listing, requirement))}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTap(candidate.id, 'WHATSAPP')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[14px] font-semibold text-white active:opacity-90"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          </div>
        </>
      ) : (
        <p className="mt-4 text-[12px] text-slate-400">No phone on this listing</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* FOLLOW-UP CARD (stages: Waiting / Interested / Deals / Closed)      */
/* ------------------------------------------------------------------ */

function FollowUpCard({
  candidate: c, requirement, due, onTap, onMove, onSaveNote,
}: {
  candidate: Candidate;
  requirement: RequirementDetail;
  due: boolean;
  onTap: (candidateId: string, channel: 'CALL' | 'WHATSAPP') => void;
  onMove: (candidateId: string, status: string) => void;
  onSaveNote: (candidateId: string, notes: string) => Promise<boolean>;
}) {
  const { listing } = c;
  const meta = STATUS_META[c.status] ?? { label: c.status, dot: 'bg-slate-300' };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.notes ?? '');
  const [saving, setSaving] = useState(false);

  const isClosed = c.status === 'NOT_AVAILABLE' || c.status === 'REJECTED_FOR_THIS_CLIENT';
  const phone = c.locked ? null : getListingPhone(listing);
  const posterPhone = requirement.phones?.[0] ?? null;
  const subtitle = [listing.area || listing.location, formatListingPrice(listing.price, listing.listingType)]
    .filter(Boolean)
    .join(' · ');

  async function submitNote() {
    setSaving(true);
    const ok = await onSaveNote(c.id, draft.trim());
    setSaving(false);
    if (ok) setEditing(false);
  }

  const statusLine = (
    <div className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-medium text-slate-500">
      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.label}
      {c.status === 'CALL_NO_ANSWER' && <span className="text-slate-400">· {c.attemptCount} of 3 tries</span>}
    </div>
  );

  if (c.locked) {
    return (
      <div className={`rounded-2xl bg-white p-4 ${CARD_SHADOW}`}>
        {statusLine}
        <Link
          href={`/v2/properties/${listing.id}`}
          className="group mt-1 inline-flex max-w-full items-center gap-1 text-[15px] font-semibold text-[#141233]"
        >
          <span className="truncate">{listingTitle(listing)}</span>
          <ArrowUpRight className="h-3.5 w-3.5 flex-shrink-0 text-indigo-600 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
        <p className="truncate text-[13px] text-slate-500">{subtitle}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-slate-400">
          <Lock className="h-3 w-3" /> Contact details locked on your plan
        </p>
      </div>
    );
  }

  return (
    <div className={['rounded-2xl bg-white p-4', CARD_SHADOW, due ? 'ring-1 ring-amber-200' : ''].join(' ')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {statusLine}
          <Link
            href={`/v2/properties/${listing.id}`}
            className="group mt-1 inline-flex max-w-full items-center gap-1 text-[15px] font-semibold text-[#141233]"
          >
            <span className="truncate">{listingTitle(listing)}</span>
            <ArrowUpRight className="h-3.5 w-3.5 flex-shrink-0 text-indigo-600 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <p className="truncate text-[13px] text-slate-500">{subtitle}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {due ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              Due {timeAgo(c.nextActionAt)}
            </span>
          ) : c.nextActionAt ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
              {nextLabel(c.nextActionAt)}
            </span>
          ) : null}
          <StatusMenu options={moveOptionsFor(c.status)} onSelect={(s) => onMove(c.id, s)} />
        </div>
      </div>

      <p className="mt-2 text-[12px] text-slate-400">Last touched {timeAgo(c.lastContactedAt)}</p>

      {/* Notes */}
      {editing ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={1000}
            autoFocus
            placeholder="e.g. Owner wants 2 months deposit, visit possible after 6 pm"
            className="w-full resize-none rounded-xl bg-slate-50 px-3 py-2.5 text-[14px] text-slate-800 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
          <div className="flex gap-2">
            <button
              onClick={submitNote}
              disabled={saving}
              className="h-9 flex-1 rounded-xl bg-[#141233] text-[13px] font-semibold text-white disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save note'}
            </button>
            <button
              onClick={() => { setEditing(false); setDraft(c.notes ?? ''); }}
              className="h-9 flex-1 rounded-xl bg-white text-[13px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : c.notes ? (
        <button
          onClick={() => { setDraft(c.notes ?? ''); setEditing(true); }}
          className="mt-3 w-full rounded-xl bg-slate-50 px-3 py-2 text-left text-[13px] text-slate-600"
        >
          {c.notes}
        </button>
      ) : (
        <button
          onClick={() => { setDraft(''); setEditing(true); }}
          className="mt-2 text-[12px] font-semibold text-indigo-700"
        >
          + Add note
        </button>
      )}

      {/* Actions */}
      {!isClosed && phone && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a
            href={`tel:+${toDialableDigits(phone)}`}
            onClick={() => onTap(c.id, 'CALL')}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold text-[#141233] ring-1 ring-inset ring-slate-200 active:bg-slate-50"
          >
            <Phone className="h-4 w-4" /> Call
          </a>
          <a
            href={`https://wa.me/${toDialableDigits(phone)}?text=${encodeURIComponent(buildNudgeMessage(c, requirement))}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onTap(c.id, 'WHATSAPP')}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[14px] font-semibold text-white active:opacity-90"
          >
            <MessageCircle className="h-4 w-4" /> {due ? 'Nudge' : 'WhatsApp'}
          </a>
        </div>
      )}
      {!isClosed && !phone && <p className="mt-3 text-[12px] text-slate-400">No phone on this listing</p>}

      {(c.status === 'SHORTLISTED' || c.status === 'VISIT_SCHEDULED') && posterPhone && (
        <a
          href={`https://wa.me/${toDialableDigits(posterPhone)}?text=${encodeURIComponent(buildSendToPosterMessage(c))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-indigo-50 text-[13px] font-semibold text-indigo-700"
        >
          <Send className="h-4 w-4" /> Send details to requirement poster
        </a>
      )}

      {c.status === 'DEAL' && (
        <Link href="/v2/deals" className="mt-3 block text-[13px] font-semibold text-indigo-700">
          View in Pipeline →
        </Link>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MAIN                                                                */
/* ------------------------------------------------------------------ */

export default function RequirementDetailClient({
  id, initialData,
}: {
  id: string;
  initialData: RequirementDetailData;
}) {
  const { data, mutate } = useSWR<RequirementDetailData>(
    `/api/catalog/requirements/${id}`,
    fetcher,
    { fallbackData: initialData, revalidateOnFocus: false },
  );

  const d = data ?? initialData;
  const r = d.requirement;

  const searchParams = useSearchParams();
  const [stage, setStage] = useState<Stage>(() => {
    const fromUrl = searchParams.get('stage');
    if (fromUrl && ['matches', 'waiting', 'interested', 'deals', 'closed'].includes(fromUrl)) return fromUrl as Stage;
    // Nothing new to contact but follow-ups are overdue → open on what needs doing.
    const anyDue = Object.values(initialData.followUps).flat().some(isDue);
    return initialData.recommended.length === 0 && anyDue ? 'waiting' : 'matches';
  });
  const [showWeaker, setShowWeaker] = useState(false);
  const [editing, setEditing] = useState(false);
  const [minInput, setMinInput] = useState(toRupees(r.budgetMin)?.toString() ?? '');
  const [maxInput, setMaxInput] = useState(toRupees(r.budgetMax)?.toString() ?? '');
  const [localitiesInput, setLocalitiesInput] = useState(r.localities.join(', '));

  const [pendingCandidateId, setPendingCandidateId] = useState<string | null>(null);
  const [showSheet, setShowSheet] = useState(false);

  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function notify(msg: string, ok = true) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, ok });
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible' && pendingCandidateId) setShowSheet(true);
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [pendingCandidateId]);

  function handleTap(candidateId: string, channel: 'CALL' | 'WHATSAPP') {
    setPendingCandidateId(candidateId);
    apiPost(`/catalog/requirements/${id}/matches/${candidateId}/attempt`, { channel }).catch(() => {});
  }

  /** PATCH status; surfaces the server's message on failure instead of failing silently. */
  async function patchStatus(candidateId: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/catalog/requirements/${id}/matches/${candidateId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);

    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      const msg = Array.isArray(err?.message) ? err.message[0] : err?.message;
      notify(msg || "Couldn't update this match. Please try again.", false);
      return null;
    }
    return (await res.json().catch(() => ({}))) as { status?: string; nextActionAt?: string | null };
  }

  async function advanceStatus(candidateId: string, status: string) {
    const updated = await patchStatus(candidateId, { status });
    if (!updated) return;
    notify(MOVE_TOAST[status] ?? 'Updated');
    mutate();
  }

  async function resolveOutcome(option: typeof OUTCOME_OPTIONS[number]) {
    if (!pendingCandidateId) return;
    const candidateId = pendingCandidateId;
    setShowSheet(false);
    setPendingCandidateId(null);

    const updated = await patchStatus(candidateId, { status: option.status, attemptOutcome: option.outcome });
    if (!updated) return;
    if (option.status === 'CALL_NO_ANSWER' && updated.status === 'REJECTED_FOR_THIS_CLIENT') {
      notify('No answer 3 times — moved to Closed');
    } else if (updated.nextActionAt) {
      notify(`Saved — follow up ${nextLabel(updated.nextActionAt).toLowerCase()}`);
    } else {
      notify(option.toast);
    }
    mutate();
  }

  function dismissSheet() {
    setShowSheet(false);
    setPendingCandidateId(null);
  }

  async function saveNote(candidateId: string, notes: string): Promise<boolean> {
    const res = await fetch(`/api/catalog/requirements/${id}/matches/${candidateId}/notes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    }).catch(() => null);
    if (!res || !res.ok) {
      notify("Couldn't save the note", false);
      return false;
    }
    notify('Note saved');
    mutate();
    return true;
  }

  async function saveFixParse() {
    const res = await fetch(`/api/catalog/requirements/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        budgetMin: minInput ? Number(minInput) : null,
        budgetMax: maxInput ? Number(maxInput) : null,
        localities: localitiesInput.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    }).catch(() => null);
    if (!res || !res.ok) {
      notify("Couldn't save your changes", false);
      return;
    }
    setEditing(false);
    notify('Updated — matches refreshed');
    mutate();
  }

  /* ── derived workflow data ── */
  const allFollowUps = Object.values(d.followUps).flat();
  const withStatus = (...s: string[]) => allFollowUps.filter((c) => s.includes(c.status));

  const waitingAll = withStatus('CALL_NO_ANSWER', 'AWAITING_AVAILABILITY', 'AWAITING_MEDIA');
  const dueList = waitingAll.filter(isDue).sort(byNext);
  const scheduledList = waitingAll.filter((c) => !isDue(c)).sort(byNext);
  const visitList = withStatus('VISIT_SCHEDULED');
  const shortlistList = withStatus('SHORTLISTED');
  const dealList = withStatus('DEAL');
  const notFitList = withStatus('REJECTED_FOR_THIS_CLIENT');
  const unavailableList = withStatus('NOT_AVAILABLE');
  const hasFollowUps = allFollowUps.length > 0;

  const funnel: { key: Stage; label: string; count: number; due?: number }[] = [
    { key: 'matches',    label: 'To contact', count: d.recommended.length + d.weaker.length },
    { key: 'waiting',    label: 'Waiting',    count: waitingAll.length, due: dueList.length },
    { key: 'interested', label: 'Interested', count: visitList.length + shortlistList.length },
    { key: 'deals',      label: 'Deals',      count: dealList.length },
    { key: 'closed',     label: 'Closed',     count: notFitList.length + unavailableList.length },
  ];

  const sections: { title: string; amber?: boolean; items: Candidate[] }[] =
    stage === 'waiting'    ? [{ title: 'Due now', amber: true, items: dueList }, { title: 'Scheduled', items: scheduledList }]
    : stage === 'interested' ? [{ title: 'Visits scheduled', items: visitList }, { title: 'Shortlisted', items: shortlistList }]
    : stage === 'deals'      ? [{ title: '', items: dealList }]
    : stage === 'closed'     ? [{ title: 'Not a fit', items: notFitList }, { title: 'No longer available', items: unavailableList }]
    : [];
  const visibleSections = sections.filter((s) => s.items.length > 0);

  /* ── sticky action target ── */
  const topMatch = d.recommended.find((c) => !c.locked && getListingPhone(c.listing));
  const firstDue = dueList.find((c) => !c.locked && getListingPhone(c.listing));

  const stickyTarget = (() => {
    if (stage === 'matches' && topMatch) {
      const phone = getListingPhone(topMatch.listing);
      if (phone) return { c: topMatch, phone, text: buildFollowUpMessage(topMatch.listing, r), label: `WhatsApp top match · ${topMatch.score}%` };
    }
    if (stage === 'waiting' && firstDue) {
      const phone = getListingPhone(firstDue.listing);
      if (phone) return { c: firstDue, phone, text: buildNudgeMessage(firstDue, r), label: `Nudge · ${listingTitle(firstDue.listing)}` };
    }
    return null;
  })();

  const budget = budgetParts(r);
  const posterPhone = r.phones?.[0] ?? null;
  const isUrgent = r.urgency === 'URGENT' || r.urgency === 'VERY_URGENT';

  const attributes = [
    { icon: MapPin, label: localityLine(r.localities) },
    { icon: Users,  label: r.clientProfile || 'Client' },
    { icon: Link2,  label: CHAIN_LABEL[r.chainPolicy] ?? r.chainPolicy },
    { icon: Clock,  label: timeAgo(r.lastSeenAt) },
  ];

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <div className="mx-auto max-w-2xl">

        {/* ── HERO ── */}
        <div className="relative bg-[#141233] px-5 pt-5 pb-7">
          <div className="flex items-start justify-between gap-3">
            <Link
              href="/v2/requirements"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/15"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>
            {isUrgent && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-[12px] font-semibold text-white">
                <Zap className="h-3 w-3" /> {r.urgency === 'VERY_URGENT' ? 'Very urgent' : 'Urgent'}
              </span>
            )}
          </div>

          {r.status !== 'ACTIVE' && (
            <span className="mt-5 inline-flex rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium capitalize text-white/60">
              {r.status.toLowerCase()}
            </span>
          )}

          <p className={['text-[12.5px] text-white/50', r.status !== 'ACTIVE' ? 'mt-2' : 'mt-5'].join(' ')}>
            {r.postCount > 1 ? `Reposted ×${r.postCount}` : 'Posted once'}
            {r.message?.groupName ? ` · ${r.message.groupName}` : ''}
          </p>

          <h1 className="mt-4 text-[24px] font-bold leading-tight text-white">{configLabel(r)}</h1>
          <p className="mt-0.5 text-[14px] text-white/60">{localityLine(r.localities)}</p>
        </div>

        {/* ── SHEET ── */}
        <div className="relative -mt-4 rounded-t-3xl bg-white px-5 pt-5 pb-5">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[28px] font-bold tracking-tight text-[#141233]">{budget.main}</span>
                {budget.suffix && <span className="text-[14px] text-slate-500">{budget.suffix}</span>}
              </div>
              {r.budgetConfidence === 'LOW' && (
                <p className="mt-0.5 text-[12px] text-amber-600">Low confidence — tap Edit to correct</p>
              )}
            </div>

            <div className="flex flex-shrink-0 flex-wrap justify-end gap-1.5">
              <span className={`rounded-full bg-gradient-to-r ${TXN_GRADIENT[r.transactionType] ?? 'from-indigo-500 to-indigo-600'} px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm`}>
                {TXN_LABEL[r.transactionType] ?? r.transactionType}
              </span>
              <span className="rounded-full bg-gradient-to-r from-slate-700 to-slate-800 px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm">
                {r.propertyType === 'COMMERCIAL' ? 'Commercial' : 'Residential'}
              </span>
            </div>
          </div>

          {r.isPrivate && (
            <button
              onClick={() => setEditing((v) => !v)}
              className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-indigo-700 hover:underline"
            >
              <Pencil className="h-3 w-3" /> Edit budget / localities
            </button>
          )}

          {editing && (
            <div className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3">
              <div className="grid grid-cols-2 gap-2">
                <input type="number" inputMode="numeric" placeholder="Min ₹" value={minInput}
                  onChange={(e) => setMinInput(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[14px] focus:border-indigo-400 focus:outline-none" />
                <input type="number" inputMode="numeric" placeholder="Max ₹" value={maxInput}
                  onChange={(e) => setMaxInput(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[14px] focus:border-indigo-400 focus:outline-none" />
              </div>
              <input placeholder="Localities, comma-separated" value={localitiesInput}
                onChange={(e) => setLocalitiesInput(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] focus:border-indigo-400 focus:outline-none" />
              <div className="flex gap-2">
                <button onClick={saveFixParse} className="h-9 flex-1 rounded-xl bg-[#141233] text-[13px] font-semibold text-white">Save</button>
                <button onClick={() => setEditing(false)} className="h-9 flex-1 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-600">Cancel</button>
              </div>
            </div>
          )}

          {/* Attribute row */}
          <div className="mt-5 grid grid-cols-4 border-y border-slate-100 py-4">
            {attributes.map(({ icon: Icon, label }, i) => (
              <div key={i} className="flex min-w-0 flex-col items-center gap-1.5 px-1 text-center">
                <Icon className="h-5 w-5 text-indigo-700" strokeWidth={1.75} />
                <span className="w-full truncate text-[12px] text-slate-600" title={label}>{label}</span>
              </div>
            ))}
          </div>

          {r.constraints.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {r.constraints.map((c) => (
                <span key={c} className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] text-slate-600">{c}</span>
              ))}
            </div>
          )}

          {posterPhone && (
            <div className="mt-5 rounded-2xl bg-indigo-50/60 p-3">
              <p className="text-[12.5px] font-medium text-indigo-900">Posted by {posterPhone}</p>
              <p className="text-[12px] text-slate-500">Reply to the poster as soon as you have a match.</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <a
                  href={`tel:+${toDialableDigits(posterPhone)}`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-semibold text-[#141233] ring-1 ring-inset ring-slate-200"
                >
                  <Phone className="h-4 w-4" /> Call poster
                </a>
                <a
                  href={`https://wa.me/${toDialableDigits(posterPhone)}?text=${encodeURIComponent(buildPosterMessage(r))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[13px] font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp poster
                </a>
              </div>
            </div>
          )}

          {r.message && <MessageModal message={r.message.rawText} groupName={r.message.groupName} />}
        </div>

        {/* ── WORKFLOW FUNNEL ── */}
        <div className="px-4 pt-4">
          <div role="tablist" className="grid grid-cols-5 gap-1 rounded-2xl bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            {funnel.map((f) => {
              const active = stage === f.key;
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStage(f.key)}
                  className={[
                    'relative flex flex-col items-center rounded-xl px-1 py-2.5 transition-all',
                    active ? 'bg-[#141233] text-white' : f.key === 'closed' ? 'text-slate-400 hover:bg-slate-50' : 'text-slate-600 hover:bg-slate-50',
                  ].join(' ')}
                >
                  <span className="text-[18px] font-bold leading-none tabular-nums">{f.count}</span>
                  <span className="mt-1 text-[11px] font-medium leading-none">{f.label}</span>
                  {!!f.due && f.due > 0 && (
                    <span className={['absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400 ring-2', active ? 'ring-[#141233]' : 'ring-white'].join(' ')} />
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 px-1 text-[12.5px] leading-snug text-slate-500">{STAGE_HINT[stage]}</p>
        </div>

        {/* ── STAGE CONTENT ── */}
        <div className="space-y-3 px-4 pt-3 pb-6">
          {stage === 'matches' ? (
            <>
              {d.recommended.length === 0 ? (
                <EmptyState
                  title={hasFollowUps ? "You've worked through every match" : 'No matches yet'}
                  body={hasFollowUps
                    ? 'New listings that fit are matched automatically. Check Waiting for anything to follow up.'
                    : 'New listings that fit this requirement are matched automatically as they arrive.'}
                />
              ) : (
                d.recommended.map((c) => (
                  <CandidateCard key={c.id} candidate={c} requirement={r} onTap={handleTap} onAdvance={advanceStatus} />
                ))
              )}
              {d.weaker.length > 0 && (
                <button onClick={() => setShowWeaker((v) => !v)}
                  className="flex w-full items-center justify-center gap-1 py-2 text-[13px] font-medium text-slate-500">
                  {showWeaker ? 'Hide' : 'Show'} weaker matches ({d.weaker.length})
                  <ChevronDown className={['h-4 w-4 transition-transform', showWeaker ? 'rotate-180' : ''].join(' ')} />
                </button>
              )}
              {showWeaker && d.weaker.map((c) => (
                <CandidateCard key={c.id} candidate={c} requirement={r} onTap={handleTap} onAdvance={advanceStatus} />
              ))}
            </>
          ) : visibleSections.length === 0 ? (
            <EmptyState {...STAGE_EMPTY[stage]} />
          ) : (
            <>
              {visibleSections.map((s) => (
                <section key={s.title || 'all'} className="space-y-2.5">
                  {s.title && <SectionHeader title={s.title} count={s.items.length} amber={s.amber} />}
                  {s.items.map((c) => (
                    <FollowUpCard
                      key={c.id}
                      candidate={c}
                      requirement={r}
                      due={isDue(c)}
                      onTap={handleTap}
                      onMove={advanceStatus}
                      onSaveNote={saveNote}
                    />
                  ))}
                </section>
              ))}
              {stage === 'deals' && (
                <Link href="/v2/deals" className="block py-1 text-center text-[13px] font-semibold text-indigo-700">
                  Open Pipeline →
                </Link>
              )}
            </>
          )}
        </div>

        {/* ── STICKY ACTION BAR — sits above the mobile bottom nav ── */}
        {stickyTarget && (
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-slate-100 bg-white/95 px-4 pt-3 pb-3 backdrop-blur lg:bottom-0">
            <div className="flex items-center gap-2">
              <a
                href={`tel:+${toDialableDigits(stickyTarget.phone)}`}
                onClick={() => handleTap(stickyTarget.c.id, 'CALL')}
                className="flex h-12 w-14 flex-shrink-0 items-center justify-center rounded-xl border border-slate-200 text-[#141233]"
                aria-label="Call"
              >
                <Phone className="h-5 w-5" />
              </a>
              <a
                href={`https://wa.me/${toDialableDigits(stickyTarget.phone)}?text=${encodeURIComponent(stickyTarget.text)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleTap(stickyTarget.c.id, 'WHATSAPP')}
                className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-[#141233] px-3 text-[14px] font-semibold text-white"
              >
                <MessageCircle className="h-4 w-4 flex-shrink-0" />
                <span className="truncate">{stickyTarget.label}</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {/* ── ONE-TAP OUTCOME SHEET ── */}
      {showSheet && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={dismissSheet}>
          <div
            className="w-full max-w-md rounded-t-3xl bg-white px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-[16px] font-semibold text-[#141233]">What happened?</p>
              <button onClick={dismissSheet} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100">
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2">
              {OUTCOME_OPTIONS.map((o) => (
                <button key={o.status} onClick={() => resolveOutcome(o)}
                  className="flex h-12 w-full items-center gap-3 rounded-xl bg-slate-50 px-4 text-left text-[14px] font-medium text-slate-700 active:bg-slate-100">
                  <span className={`h-2.5 w-2.5 rounded-full ${o.dot}`} />
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── TOAST ── */}
      {toast && (
        <div
          role="status"
          className={[
            'fixed left-1/2 z-[70] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white shadow-lg',
            'bottom-[calc(8.5rem+env(safe-area-inset-bottom))] lg:bottom-8',
            toast.ok ? 'bg-[#141233]' : 'bg-red-600',
          ].join(' ')}
        >
          {toast.ok ? <Check className="h-4 w-4 flex-shrink-0 text-emerald-400" /> : <AlertCircle className="h-4 w-4 flex-shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}