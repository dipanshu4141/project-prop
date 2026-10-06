'use client';

import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';

type CardState = 'hidden' | 'ios-install' | 'offer' | 'working';

const DISMISS_KEY = 'push-card-dismissed';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function subscribeAndSave(reg: ServiceWorkerRegistration): Promise<void> {
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch('/api/push/public-key', { credentials: 'include' });
    const { key } = (await res.json()) as { key: string | null };
    if (!key) throw new Error('Push is not configured on the server');
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
    });
  }
  const save = await fetch('/api/push/subscribe', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!save.ok) throw new Error('Could not save subscription');
}

export function PushAlertsCard() {
  const [state, setState] = useState<CardState>('hidden');
  const [error, setError] = useState('');

  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(DISMISS_KEY) === '1'; } catch {}

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (isIOS && !standalone) {
      if (!dismissed) setState('ios-install');
      return;
    }

    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!supported) return;

    if (Notification.permission === 'granted') {
      // Keep the server copy current (new device, rotated subscription).
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(subscribeAndSave)
        .catch(() => {});
      return;
    }
    if (Notification.permission === 'default' && !dismissed) setState('offer');
  }, []);

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
    setState('hidden');
  }

  async function enable() {
    setError('');
    setState('working');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'hidden' : 'offer');
        return;
      }
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      await subscribeAndSave(reg);
      setState('hidden');
    } catch {
      setError("Couldn't turn on alerts. Please try again.");
      setState('offer');
    }
  }

  if (state === 'hidden') return null;

  return (
    <section className="relative rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_16px_rgba(30,27,75,0.05)]">
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-indigo-50">
          <BellRing className="h-5 w-5 text-indigo-700" />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-[#141233]">Get instant match alerts</p>
          {state === 'ios-install' ? (
            <p className="mt-0.5 text-[12.5px] text-slate-500">
              On iPhone, alerts need the app installed: tap Share, then “Add to Home Screen”, and open GrowCliento from there.
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-[12.5px] text-slate-500">
                Be the first to reply when a requirement matches available inventory.
              </p>
              <button
                onClick={enable}
                disabled={state === 'working'}
                className="mt-3 h-9 rounded-xl bg-[#141233] px-4 text-[13px] font-semibold text-white disabled:opacity-60"
              >
                {state === 'working' ? 'Turning on…' : 'Turn on alerts'}
              </button>
              {error && <p className="mt-2 text-[12px] text-red-600">{error}</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}