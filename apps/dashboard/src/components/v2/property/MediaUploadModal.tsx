'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, Loader2, CheckCircle2, AlertCircle, VideoIcon, ImageIcon } from 'lucide-react';
import imageCompression from 'browser-image-compression';

async function compressIfImage(file: File, compressed: boolean): Promise<File> {
  if (!file.type.startsWith('image/') || !compressed) return file;
  try {
    const blob = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1920, useWebWorker: true, fileType: 'image/webp' });
    if (blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), { type: 'image/webp' });
  } catch {
    return file;
  }
}

interface UploadFile {
  file:          File;
  preview:       string;
  type:          'IMAGE' | 'VIDEO';
  compressed:    boolean;
  status:        'pending' | 'compressing' | 'uploading' | 'done' | 'error';
  error?:        string;
  originalSize?: number;
  finalSize?:    number;
}

interface Props {
  listingId: string;
  onClose:   () => void;
  onDone?:   () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024)      return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function mimeToType(mime: string): 'IMAGE' | 'VIDEO' | null {
  if (mime.startsWith('image/')) return 'IMAGE';
  if (mime.startsWith('video/')) return 'VIDEO';
  return null;
}

function toQueueItems(files: File[]): UploadFile[] {
  return files
    .filter((f) => mimeToType(f.type) !== null)
    .map((f) => ({
      file: f,
      preview: URL.createObjectURL(f),
      type: mimeToType(f.type)!,
      compressed: true,
      status: 'pending',
      originalSize: f.size,
    }));
}

export function MediaUploadModal({ listingId, onClose, onDone }: Props) {
  const [queue, setQueue] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !uploading) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, uploading]);

  // Read the FileList synchronously. The input is cleared right after, and a
  // queued state updater would otherwise read an empty list.
  const onFilePick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const items = toQueueItems(Array.from(e.target.files ?? []));
    e.target.value = '';
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const items = toQueueItems(Array.from(e.dataTransfer.files));
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  const toggleCompressed = (idx: number) =>
    setQueue((q) => q.map((item, i) => (i === idx ? { ...item, compressed: !item.compressed } : item)));

  const removeFromQueue = (idx: number) => {
    setQueue((q) => {
      const target = q[idx];
      if (target) URL.revokeObjectURL(target.preview);
      return q.filter((_, i) => i !== idx);
    });
  };

  const uploadAll = async () => {
    if (uploading) return;
    setUploading(true);

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (item.status !== 'pending') continue;

      setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: 'compressing' } : it)));
      const fileToUpload = await compressIfImage(item.file, item.compressed);
      const mimeType = fileToUpload.type;
      const sizeBytes = fileToUpload.size;
      setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: 'uploading', finalSize: sizeBytes } : it)));

      try {
        const presignRes = await fetch('/api/media/presign', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
          body: JSON.stringify({ listingId, type: item.type, mimeType, sizeBytes, isCompressed: item.compressed }),
        });
        if (!presignRes.ok) {
          const err = await presignRes.json().catch(() => ({}));
          throw new Error((err as any).message ?? 'Failed to get upload URL');
        }
        const { presignedUrl, r2Key } = await presignRes.json();

        const putRes = await fetch(presignedUrl, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: fileToUpload });
        if (!putRes.ok) throw new Error('Upload failed');

        const confirmRes = await fetch('/api/media/confirm', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
          body: JSON.stringify({ r2Key, listingId, type: item.type, mimeType, sizeBytes, isCompressed: item.compressed }),
        });
        if (!confirmRes.ok) throw new Error('Failed to confirm upload');

        setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: 'done' } : it)));
      } catch (err: any) {
        setQueue((q) => q.map((it, idx) => (idx === i ? { ...it, status: 'error', error: err.message ?? 'Upload failed' } : it)));
      }
    }

    setTimeout(() => {
      setQueue((q) => q.filter((it) => it.status !== 'done'));
      setUploading(false);
      onDone?.();
    }, 1000);
  };

  const pendingCount = queue.filter((q) => q.status === 'pending').length;

  const modal = (
    <div
      className="fixed inset-0 z-[150] flex items-end justify-center bg-black/40 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && !uploading && onClose()}
    >
      <div className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex-shrink-0 px-5 pt-3 pb-3">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[17px] font-bold text-[#0B1F14]">Add photos & videos</p>
              <p className="text-[12px] text-slate-500">Photos are compressed automatically. Tap “HD” to keep full quality.</p>
            </div>
            <button onClick={onClose} disabled={uploading} aria-label="Close"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full hover:bg-slate-100 disabled:opacity-40">
              <X className="h-4 w-4 text-slate-500" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 pb-4">
          <div
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => inputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 py-8 transition-all hover:border-emerald-400 hover:bg-emerald-50/40"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50">
              <ImageIcon className="h-6 w-6 text-emerald-700" strokeWidth={1.75} />
            </span>
            <p className="text-[14px] font-semibold text-[#0B1F14]">Tap to choose files</p>
            <p className="text-[12px] text-slate-500">JPG, PNG, WEBP, MP4</p>
          </div>
          <input ref={inputRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={onFilePick} />

          {queue.map((item, idx) => (
            <div key={idx} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-2.5">
              <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl bg-slate-200">
                {item.type === 'IMAGE'
                  ? <img src={item.preview} className="h-full w-full object-cover" alt="" />
                  : <div className="flex h-full w-full items-center justify-center"><VideoIcon className="h-5 w-5 text-slate-400" /></div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-slate-700">{item.file.name}</p>
                <p className="text-[12px] text-slate-500">
                  {item.finalSize
                    ? <>{formatBytes(item.originalSize ?? item.file.size)} → <span className="font-medium text-emerald-700">{formatBytes(item.finalSize)}</span></>
                    : formatBytes(item.originalSize ?? item.file.size)}
                </p>
                {item.status === 'error' && <p className="truncate text-[12px] text-red-600">{item.error}</p>}
              </div>
              {item.status === 'pending' && item.type === 'IMAGE' && (
                <button onClick={() => toggleCompressed(idx)}
                  className={`h-7 flex-shrink-0 rounded-full px-2.5 text-[11px] font-semibold ${item.compressed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                  {item.compressed ? 'Smaller' : 'HD'}
                </button>
              )}
              {item.status === 'compressing' && <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-amber-500" />}
              {item.status === 'uploading' && <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-emerald-500" />}
              {item.status === 'done' && <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-500" />}
              {item.status === 'error' && <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-500" />}
              {item.status === 'pending' && (
                <button onClick={() => removeFromQueue(idx)} aria-label="Remove"
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {pendingCount > 0 && (
          <div className="flex-shrink-0 border-t border-slate-100 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
            <button onClick={uploadAll} disabled={uploading}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F14] text-[15px] font-semibold text-white disabled:opacity-60">
              {uploading
                ? <><Loader2 className="h-4 w-4 animate-spin" />Uploading…</>
                : <><Upload className="h-4 w-4" />Upload {pendingCount} file{pendingCount !== 1 ? 's' : ''}</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}