"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ImageIcon, VideoIcon, Upload, X, Loader2, Share2, Trash2,
  CheckCircle2, AlertCircle, Check, EyeOff, ChevronLeft, ChevronRight, Users,
} from "lucide-react";
import imageCompression from "browser-image-compression";
import { useAuth } from "@/context/AuthContext";

interface MediaItem {
  id:             string;
  url:            string;
  type:           "IMAGE" | "VIDEO" | "DOCUMENT";
  mimeType:       string;
  sizeBytes:      number;
  isCompressed:   boolean;
  isShared:       boolean;
  source:         "BROKER_UPLOAD" | "WHATSAPP_INGESTED";
  countedInQuota: boolean;
  createdAt:      string;
  workspaceId:    string;
}

interface UploadFile {
  file:          File;
  preview:       string;
  type:          "IMAGE" | "VIDEO";
  compressed:    boolean;
  status:        "pending" | "compressing" | "uploading" | "done" | "error";
  error?:        string;
  originalSize?: number;
  finalSize?:    number;
}

interface Props {
  listingId:            string;
  canonicalPropertyId?: string;
}

async function compressIfImage(file: File, compressed: boolean): Promise<File> {
  if (!file.type.startsWith("image/") || !compressed) return file;
  try {
    const blob = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1920, useWebWorker: true, fileType: "image/webp" });
    if (blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" });
  } catch {
    return file;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024)      return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function mimeToMediaType(mime: string): "IMAGE" | "VIDEO" | null {
  if (mime.startsWith("image/")) return "IMAGE";
  if (mime.startsWith("video/")) return "VIDEO";
  return null;
}

function toQueueItems(files: File[]): UploadFile[] {
  return files
    .filter((f) => mimeToMediaType(f.type) !== null)
    .map((f) => ({ file: f, preview: URL.createObjectURL(f), type: mimeToMediaType(f.type)!, compressed: true, status: "pending", originalSize: f.size }));
}

export function MediaGallery({ listingId, canonicalPropertyId }: Props) {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const touchStartX = useRef(0);
  const { workspace } = useAuth();
  const currentWorkspaceId = workspace?.id;

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);

  useEffect(() => {
    fetch(`/api/media/listing/${listingId}`, { credentials: "include" })
      .then((r) => r.json())
      .then((d) => setMedia(Array.isArray(d) ? d : []))
      .catch(() => setMedia([]))
      .finally(() => setLoading(false));
  }, [listingId]);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  const onFilePick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const items = toQueueItems(Array.from(e.target.files ?? []));
    e.target.value = "";
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setQueue((q) => [...q, ...toQueueItems(Array.from(e.dataTransfer.files))]);
  }, []);

  const toggleCompressed = (idx: number) =>
    setQueue((q) => q.map((item, i) => (i === idx ? { ...item, compressed: !item.compressed } : item)));
  const removeFromQueue = (idx: number) => setQueue((q) => q.filter((_, i) => i !== idx));

  const uploadAll = async () => {
    if (uploading) return;
    setUploading(true);

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (item.status !== "pending") continue;

      setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: "compressing" } : it)));
      const fileToUpload = await compressIfImage(item.file, item.compressed);
      const mimeType = fileToUpload.type;
      const sizeBytes = fileToUpload.size;
      setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: "uploading", finalSize: sizeBytes } : it)));

      try {
        const presignRes = await fetch("/api/media/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ listingId, type: item.type, mimeType, sizeBytes, isCompressed: item.compressed }),
        });
        if (!presignRes.ok) {
          const err = await presignRes.json().catch(() => ({}));
          throw new Error((err as any).message ?? "Failed to get upload URL");
        }
        const { presignedUrl, r2Key } = await presignRes.json();

        const putRes = await fetch(presignedUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: fileToUpload });
        if (!putRes.ok) throw new Error("Upload to storage failed");

        const confirmRes = await fetch("/api/media/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ r2Key, listingId, type: item.type, mimeType, sizeBytes, isCompressed: item.compressed }),
        });
        if (!confirmRes.ok) throw new Error("Failed to confirm upload");

        const newMedia: MediaItem = await confirmRes.json();
        setMedia((m) => [...m, newMedia]);
        setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: "done" } : it)));
      } catch (err: any) {
        setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: "error", error: err.message ?? "Upload failed" } : it)));
      }
    }

    setTimeout(() => setQueue((q) => q.filter((it) => it.status !== "done")), 1500);
    setUploading(false);
  };

  function toggleSelect(id: string) {
    const item = media.find((m) => m.id === id);
    if (!item || item.source !== "BROKER_UPLOAD" || item.workspaceId !== currentWorkspaceId) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  async function bulkDelete() {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} item${selectedIds.size > 1 ? "s" : ""}? This can't be undone.`)) return;
    setBulkLoading(true);
    const ids = [...selectedIds];
    await Promise.all(ids.map((id) => fetch(`/api/media/${id}`, { method: "DELETE", credentials: "include" }).catch(() => null)));
    setMedia((m) => m.filter((it) => !selectedIds.has(it.id)));
    showToast(`Deleted ${ids.length} item${ids.length > 1 ? "s" : ""}`);
    setBulkLoading(false);
    exitSelectionMode();
  }

  async function bulkSetShared(shared: boolean) {
    if (selectedIds.size === 0 || !canonicalPropertyId) return;
    setBulkLoading(true);
    const ids = [...selectedIds].filter((id) => {
      const item = media.find((m) => m.id === id);
      return item && item.isShared !== shared && item.workspaceId === currentWorkspaceId;
    });
    await Promise.all(
      ids.map((id) =>
        fetch("/api/media/share-community", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ mediaId: id, canonicalPropertyId }),
        }).catch(() => null),
      ),
    );
    setMedia((m) => m.map((it) => (ids.includes(it.id) ? { ...it, isShared: shared } : it)));
    showToast(shared ? `Shared ${ids.length} with other realtors` : `Made ${ids.length} private`);
    setBulkLoading(false);
    exitSelectionMode();
  }

  const uploaded = media.filter((m) => m.source === "BROKER_UPLOAD" && m.workspaceId === currentWorkspaceId);
  const shared   = media.filter((m) => m.source === "BROKER_UPLOAD" && m.workspaceId !== currentWorkspaceId);
  const ingested = media.filter((m) => m.source === "WHATSAPP_INGESTED");
  const ordered = [...uploaded, ...shared, ...ingested];
  const pendingCount = queue.filter((q) => q.status === "pending").length;

  const lightbox = lightboxIndex !== null ? ordered[lightboxIndex] : null;
  const prev = () => setLightboxIndex((i) => (i === null ? i : (i - 1 + ordered.length) % ordered.length));
  const next = () => setLightboxIndex((i) => (i === null ? i : (i + 1) % ordered.length));

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightboxIndex, ordered.length]);

  const renderGrid = (items: MediaItem[], offset: number) => (
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
      {items.map((item, i) => (
        <MediaTile
          key={item.id}
          item={item}
          selectionMode={selectionMode}
          selected={selectedIds.has(item.id)}
          onToggleSelect={() => toggleSelect(item.id)}
          onView={() => setLightboxIndex(offset + i)}
          editable={item.source === "BROKER_UPLOAD" && item.workspaceId === currentWorkspaceId}
        />
      ))}
    </div>
  );

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5">
        <div className="flex items-center gap-2">
          <p className="text-[15px] font-semibold text-[#0B1F14]">Photos & videos</p>
          {media.length > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-semibold text-slate-600">{media.length}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {uploaded.length > 0 && (
            <button
              onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
              className={[
                "h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                selectionMode ? "bg-emerald-100 text-emerald-800" : "text-slate-600 ring-1 ring-inset ring-slate-200",
              ].join(" ")}
            >
              {selectionMode ? "Done" : "Select"}
            </button>
          )}
          <button
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B1F14] px-4 text-[13px] font-semibold text-white"
          >
            <Upload className="h-4 w-4" /> Upload
          </button>
        </div>
        <input ref={inputRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={onFilePick} />
      </div>

      <div className="space-y-5 px-4 pb-4">
        {/* Empty drop zone */}
        {queue.length === 0 && media.length === 0 && !loading && (
          <div
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => inputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-10 transition-all hover:border-emerald-400 hover:bg-emerald-50/40"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50">
              <ImageIcon className="h-6 w-6 text-emerald-700" strokeWidth={1.75} />
            </span>
            <p className="text-[14px] font-semibold text-[#0B1F14]">Add photos & videos</p>
            <p className="text-center text-[12px] text-slate-500">Tap to choose, or drag files here. Photos are compressed automatically.</p>
          </div>
        )}

        {/* Upload queue */}
        {queue.length > 0 && (
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-[#0B1F14]">Ready to upload</p>
            {queue.map((item, idx) => (
              <div key={idx} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-2.5">
                <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl bg-slate-200">
                  {item.type === "IMAGE" ? (
                    <img src={item.preview} className="h-full w-full object-cover" alt="" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center"><VideoIcon className="h-5 w-5 text-slate-400" /></div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-slate-700">{item.file.name}</p>
                  <p className="text-[12px] text-slate-500">
                    {item.finalSize
                      ? <>{formatBytes(item.originalSize ?? item.file.size)} → <span className="font-medium text-emerald-700">{formatBytes(item.finalSize)}</span></>
                      : formatBytes(item.originalSize ?? item.file.size)}
                  </p>
                  {item.status === "error" && <p className="truncate text-[12px] text-red-600">{item.error}</p>}
                </div>

                {item.status === "pending" && item.type === "IMAGE" && (
                  <button
                    onClick={() => toggleCompressed(idx)}
                    className={`h-7 flex-shrink-0 rounded-full px-2.5 text-[11px] font-semibold ${item.compressed ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}
                    title={item.compressed ? "Compressed — tap for full quality" : "Full quality — tap to compress"}
                  >
                    {item.compressed ? "Smaller" : "HD"}
                  </button>
                )}
                {item.status === "compressing" && <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-amber-500" />}
                {item.status === "uploading" && <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-emerald-500" />}
                {item.status === "done" && <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-500" />}
                {item.status === "error" && <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-500" />}
                {item.status === "pending" && (
                  <button onClick={() => removeFromQueue(idx)} aria-label="Remove"
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}

            {pendingCount > 0 && (
              <button
                onClick={uploadAll}
                disabled={uploading}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F14] text-[14px] font-semibold text-white disabled:opacity-60"
              >
                {uploading
                  ? <><Loader2 className="h-4 w-4 animate-spin" />Uploading…</>
                  : <><Upload className="h-4 w-4" />Upload {pendingCount} file{pendingCount !== 1 ? "s" : ""}</>}
              </button>
            )}
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-square animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        )}

        {uploaded.length > 0 && (
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-[#0B1F14]">Your uploads</p>
            {renderGrid(uploaded, 0)}
          </div>
        )}

        {shared.length > 0 && (
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-[#0B1F14]">Shared by other realtors</p>
            {renderGrid(shared, uploaded.length)}
          </div>
        )}

        {ingested.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <p className="text-[13px] font-semibold text-[#0B1F14]">From WhatsApp</p>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Doesn&apos;t use storage</span>
            </div>
            {renderGrid(ingested, uploaded.length + shared.length)}
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90"
          onClick={() => setLightboxIndex(null)}
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            const d = touchStartX.current - e.changedTouches[0].clientX;
            if (d > 50) next();
            if (d < -50) prev();
          }}
        >
          <button onClick={() => setLightboxIndex(null)} aria-label="Close"
            className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <X className="h-5 w-5" />
          </button>
          {ordered.length > 1 && (
            <span className="absolute left-1/2 top-[max(20px,env(safe-area-inset-top))] -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white">
              {(lightboxIndex ?? 0) + 1} / {ordered.length}
            </span>
          )}
          {lightbox.type === "IMAGE" ? (
            <img src={lightbox.url} className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain" onClick={(e) => e.stopPropagation()} alt="" />
          ) : (
            <video src={lightbox.url} controls className="max-h-[85vh] max-w-[92vw] rounded-xl" onClick={(e) => e.stopPropagation()} />
          )}
          {ordered.length > 1 && (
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
      )}

      {/* Toast */}
      {toast && (
        <div className={[
          "fixed left-1/2 z-[110] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white shadow-lg",
          "bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6",
          toast.ok ? "bg-[#0B1F14]" : "bg-red-600",
        ].join(" ")}>
          {toast.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <AlertCircle className="h-4 w-4" />}
          {toast.msg}
        </div>
      )}

      {/* Bulk action bar */}
      <div className={[
        "fixed inset-x-3 z-40 flex items-center gap-3 rounded-2xl bg-[#0B1F14] px-4 py-3 shadow-2xl transition-all duration-300 ease-out",
        "bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:min-w-[360px] lg:-translate-x-1/2",
        selectedIds.size > 0 ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
      ].join(" ")}>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-[12px] font-bold text-white">{selectedIds.size}</span>
        <span className="text-[14px] font-medium text-white/90">selected</span>
        <div className="ml-auto flex items-center gap-1.5">
          {canonicalPropertyId && (
            <>
              <button onClick={() => bulkSetShared(true)} disabled={bulkLoading} title="Share with other realtors" aria-label="Share with other realtors"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 disabled:opacity-50">
                <Users className="h-4 w-4" />
              </button>
              <button onClick={() => bulkSetShared(false)} disabled={bulkLoading} title="Make private" aria-label="Make private"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 disabled:opacity-50">
                <EyeOff className="h-4 w-4" />
              </button>
            </>
          )}
          <button onClick={bulkDelete} disabled={bulkLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-red-500 px-3.5 text-[13px] font-semibold text-white hover:bg-red-600 disabled:opacity-50">
            {bulkLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function MediaTile({
  item, selectionMode, selected, onToggleSelect, onView, editable,
}: {
  item: MediaItem;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onView: () => void;
  editable: boolean;
}) {
  return (
    <div
      className={[
        "group relative aspect-square cursor-pointer overflow-hidden rounded-xl bg-slate-100 transition-all",
        selected ? "ring-2 ring-emerald-500 ring-offset-2" : "",
        selectionMode && !editable ? "cursor-not-allowed opacity-40" : "",
      ].join(" ")}
      onClick={() => {
        if (selectionMode) { if (editable) onToggleSelect(); }
        else onView();
      }}
    >
      {item.type === "IMAGE" ? (
        <img src={item.url} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" alt="" loading="lazy" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-800">
          <VideoIcon className="h-8 w-8 text-white/70" />
        </div>
      )}

      {selectionMode && editable && (
        <span className={[
          "absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-all",
          selected ? "border-emerald-500 bg-emerald-500 text-white" : "border-white bg-black/25",
        ].join(" ")}>
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
      )}

      {item.isShared && (
        <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
          <Share2 className="h-2.5 w-2.5" /> Shared
        </span>
      )}
    </div>
  );
}