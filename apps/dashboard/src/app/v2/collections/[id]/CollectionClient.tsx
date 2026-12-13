'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, List, Share2, Trash2, X } from 'lucide-react';
import { apiDel } from '@/lib/api';
import { PropertyCard, type Property } from '@/components/v2/cards/PropertyCard';
import { ShareMultiplePropertiesModal } from '@/components/v2/property/ShareMultiplePropertiesModal';
import {
  CollectionFilters,
  EMPTY_COLLECTION_FILTERS,
  applyCollectionFilters,
  type CollectionFilterValue,
} from './CollectionFilters';

type CollectionItem = {
  id: string;
  collectionId: string;
  listingId: string;
  addedAt: string;
  listing: any;
};

const DENSITY_KEY = 'properties-mobile-density';
const LONG_PRESS_MS = 450;

function toProperty(l: any): Property {
  return {
    refCode: l.refCode ?? '',
    id: l.id,
    listingType: l.listingType,
    propertyCategory: l.propertyCategory ?? '',
    propertySubType: l.propertySubType ?? '',
    price: l.price != null ? String(l.price) : '',
    bhk: l.bhk ?? null,
    area: l.area ?? null,
    city: l.city ?? null,
    location: l.location ?? null,
    areaSqft: l.areaSqft ?? null,
    furnishing: l.furnishing ?? '',
    availability: l.availability ?? '',
    status: l.availability ?? '', // listingView has no status field; verify against PropertiesClient
    urgencyLevel: l.urgencyLevel,
    agents: l.agents ?? [],
  } as Property;
}

export function CollectionClient({ collection }: { collection: any }) {
  const router = useRouter();
  const [items, setItems] = useState<CollectionItem[]>(collection.items ?? []);
  const [filters, setFilters] = useState<CollectionFilterValue>(EMPTY_COLLECTION_FILTERS);

  // view
  const [density, setDensity] = useState<1 | 2>(1);

  // selection
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [shareOpen, setShareOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // long-press
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(DENSITY_KEY) === '2') setDensity(2);
    } catch {}
  }, []);

  function setDensityPersist(d: 1 | 2) {
    setDensity(d);
    try {
      localStorage.setItem(DENSITY_KEY, String(d));
    } catch {}
  }

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  function exitSelection() {
    setSelectionMode(false);
    setSelected(new Set());
  }

  function cancelPress() {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function startPress(e: React.PointerEvent, id: string) {
    if (e.pointerType !== 'touch') return;
    longPressFired.current = false;
    cancelPress();
    pressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      pressTimer.current = null;
      setSelectionMode(true);
      setSelected((prev) => new Set(prev).add(id));
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
    }, LONG_PRESS_MS);
  }

  function swallowClick(e: React.MouseEvent) {
    if (longPressFired.current) {
      e.stopPropagation();
      e.preventDefault();
      longPressFired.current = false;
    }
  }

  const bhkOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.listing?.bhk).filter(Boolean))) as string[],
    [items],
  );
  const furnishingOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.listing?.furnishing).filter(Boolean))) as string[],
    [items],
  );

  const filtered = useMemo(() => applyCollectionFilters(items, filters), [items, filters]);

  const selectedMap = useMemo(() => {
    const m: Record<string, Property> = {};
    for (const i of items) {
      if (selected.has(i.listingId)) m[i.listingId] = toProperty(i.listing);
    }
    return m;
  }, [items, selected]);

  async function removeSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    if (!window.confirm(`Remove ${ids.length} propert${ids.length === 1 ? 'y' : 'ies'} from this collection?`)) return;
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        ids.map((id) => apiDel(`/collections/${collection.id}/items/${id}`)),
      );
      const removed = new Set(ids.filter((_, idx) => results[idx].status === 'fulfilled'));
      setItems((prev) => prev.filter((i) => !removed.has(i.listingId)));
      exitSelection();
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-24 text-center">
        <span className="text-4xl mb-3">{collection.emoji ?? '📁'}</span>
        <p className="text-[15px] font-semibold text-slate-800">Collection is empty</p>
        <p className="mt-1 text-[13px] text-slate-400">Bookmark properties to add them here.</p>
      </div>
    );
  }

  const gridCls = density === 2 ? 'grid-cols-2' : 'grid-cols-1';

  return (
    <div className={selectionMode ? 'pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-0' : 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-0'}>
      <CollectionFilters
        value={filters}
        onChange={setFilters}
        bhkOptions={bhkOptions}
        furnishingOptions={furnishingOptions}
        shown={filtered.length}
        total={items.length}
        rightSlot={
          <>
            {/* mobile density toggle */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 md:hidden">
              <button
                onClick={() => setDensityPersist(1)}
                aria-label="One card per row"
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${density === 1 ? 'bg-emerald-700 text-white' : 'text-slate-500'}`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                onClick={() => setDensityPersist(2)}
                aria-label="Two cards per row"
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${density === 2 ? 'bg-emerald-700 text-white' : 'text-slate-500'}`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>

            {/* desktop select */}
            <button
              onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
              className="hidden h-9 items-center rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-700 md:inline-flex"
            >
              {selectionMode ? 'Done' : 'Select'}
            </button>
          </>
        }
      />

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
          <p className="text-[14px] font-semibold text-slate-800">No properties match these filters</p>
          <button
            onClick={() => setFilters(EMPTY_COLLECTION_FILTERS)}
            className="mt-2 text-[13px] font-semibold text-emerald-700"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className={`grid ${gridCls} gap-3 md:grid-cols-2 xl:grid-cols-3`}>
          {filtered.map((item) => (
            <div
              key={item.id}
              onPointerDown={(e) => startPress(e, item.listingId)}
              onPointerUp={cancelPress}
              onPointerLeave={cancelPress}
              onPointerCancel={cancelPress}
              onClickCapture={swallowClick}
              onContextMenu={(e) => {
                if (pressTimer.current || longPressFired.current) e.preventDefault();
              }}
              className="select-none [-webkit-touch-callout:none]"
            >
              <PropertyCard
                property={toProperty(item.listing)}
                compact={density === 2}
                selectionMode={selectionMode}
                selected={selected.has(item.listingId)}
                onToggleSelect={() => toggle(item.listingId)}
                onView={() => router.push(`/v2/properties/${item.listingId}`)}
              />
            </div>
          ))}
        </div>
      )}

      {/* Selection bar */}
      {selectionMode && (
        <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[640px] items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-lg lg:bottom-6">
          <button
            onClick={exitSelection}
            aria-label="Cancel selection"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
          <span className="flex-1 text-[13px] font-semibold text-slate-800">{selected.size} selected</span>
          <button
            onClick={() => setShareOpen(true)}
            disabled={selected.size === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-[12px] font-semibold text-white disabled:opacity-40"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            onClick={removeSelected}
            disabled={selected.size === 0 || busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[12px] font-semibold text-slate-700 hover:text-red-600 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        </div>
      )}

      {shareOpen && (
        <ShareMultiplePropertiesModal propertiesMap={selectedMap} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}