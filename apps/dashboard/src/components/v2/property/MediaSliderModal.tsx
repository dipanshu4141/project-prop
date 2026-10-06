'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Loader2, VideoIcon } from 'lucide-react';

interface MediaItem {
  id:       string;
  url:      string;
  type:     'IMAGE' | 'VIDEO' | 'DOCUMENT';
  mimeType: string;
}

interface Props {
  listingId:     string;
  initialIndex?: number;
  onClose:       () => void;
}

export function MediaSliderModal({ listingId, initialIndex = 0, onClose }: Props) {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(initialIndex);
  const touchStartX = useRef(0);

  useEffect(() => {
    fetch(`/api/media/listing/${listingId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => setMedia(Array.isArray(d) ? d.filter((m: MediaItem) => m.type !== 'DOCUMENT') : []))
      .catch(() => setMedia([]))
      .finally(() => setLoading(false));
  }, [listingId]);

  const prev = useCallback(() => setIndex((i) => (i > 0 ? i - 1 : Math.max(media.length - 1, 0))), [media.length]);
  const next = useCallback(() => setIndex((i) => (i < media.length - 1 ? i + 1 : 0)), [media.length]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [prev, next, onClose]);

  const current = media[index];

  const modal = (
    <div
      className="fixed inset-0 z-[200] flex flex-col bg-black/95"
      onClick={onClose}
      onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        const diff = touchStartX.current - e.changedTouches[0].clientX;
        if (diff > 50) next();
        if (diff < -50) prev();
      }}
    >
      {/* Top bar */}
      <div className="flex flex-shrink-0 items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white">
          {media.length > 0 ? `${index + 1} / ${media.length}` : ' '}
        </span>
        <button onClick={onClose} aria-label="Close"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Stage */}
      <div className="relative flex flex-1 items-center justify-center px-2">
        {loading && <Loader2 className="h-8 w-8 animate-spin text-white/60" />}

        {!loading && media.length === 0 && (
          <div className="text-center" onClick={(e) => e.stopPropagation()}>
            <p className="text-[15px] font-semibold text-white">No photos yet</p>
            <p className="mt-1 text-[13px] text-white/60">Upload photos from the property page.</p>
          </div>
        )}

        {current && (
          <div onClick={(e) => e.stopPropagation()}>
            {current.type === 'IMAGE' ? (
              <img key={current.id} src={current.url} className="max-h-[75vh] max-w-[94vw] rounded-xl object-contain" alt="" />
            ) : (
              <video key={current.id} src={current.url} controls className="max-h-[75vh] max-w-[94vw] rounded-xl" />
            )}
          </div>
        )}

        {media.length > 1 && (
          <>
            <button onClick={(e) => { e.stopPropagation(); prev(); }} aria-label="Previous"
              className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:flex">
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); next(); }} aria-label="Next"
              className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:flex">
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails */}
      {media.length > 1 && (
        <div
          className="flex flex-shrink-0 justify-center gap-1.5 overflow-x-auto px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] [&::-webkit-scrollbar]:hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {media.map((m, i) => (
            <button
              key={m.id}
              onClick={() => setIndex(i)}
              aria-label={`Show item ${i + 1}`}
              className={`h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg transition-all ${i === index ? 'ring-2 ring-white' : 'opacity-50 hover:opacity-80'}`}
            >
              {m.type === 'IMAGE'
                ? <img src={m.url} className="h-full w-full object-cover" alt="" />
                : <div className="flex h-full w-full items-center justify-center bg-slate-700"><VideoIcon className="h-4 w-4 text-white" /></div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return createPortal(modal, document.body);
}