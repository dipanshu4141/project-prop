'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPatch } from '@/lib/api';

type Catalog = { key: string; label: string; description: string };

type Row = {
  id: string;
  name: string;
  slug: string;
  offerKey: string | null;
  offerActivatedAt: string | null;
  ownerEmail: string | null;
  plan: string | null;
  status: string | null;
};

export function OffersClient() {
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function load(search: string) {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<Row[]>(`/admin/offers${search ? `?q=${encodeURIComponent(search)}` : ''}`);
      setRows(data);
    } catch (e: any) {
      setError(e.message ?? 'Failed to load');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    apiGet<Catalog[]>('/admin/offers/catalog').then(setCatalog).catch(() => {});
    load('');
  }, []);

  async function setOffer(row: Row, offerKey: string | null) {
    setBusy(row.id);
    setError('');
    try {
      await apiPatch(`/admin/offers/${row.id}`, { offerKey });
      await load(q);
    } catch (e: any) {
      setError(e.message ?? 'Update failed');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: '#0B1F14' }}>Offers</h1>
        <p className="text-sm text-gray-400 mt-1">
          Pick an offer for an account. It applies the next time that account subscribes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {catalog.map((c) => (
          <div key={c.key} className="rounded-2xl px-5 py-4" style={{ background: '#fff', border: '1px solid rgba(11,31,20,0.07)' }}>
            <p className="text-sm font-semibold text-[#0B1F14]">{c.label}</p>
            <p className="text-xs text-gray-500 mt-1">{c.description}</p>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); load(q); }}
        className="flex gap-2 rounded-2xl px-5 py-3.5"
        style={{ background: '#fff', border: '1px solid rgba(11,31,20,0.07)' }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search workspace, slug or owner email…"
          className="flex-1 h-8 rounded-lg border border-gray-200 px-3 text-sm bg-gray-50 focus:outline-none focus:border-gray-400"
        />
        <button type="submit" className="h-8 px-4 rounded-lg text-sm font-semibold text-white" style={{ background: '#0B1F14' }}>
          Search
        </button>
      </form>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-700">{error}</div>
      )}

      <div className="rounded-2xl overflow-hidden" style={{ background: '#fff', border: '1px solid rgba(11,31,20,0.07)' }}>
        <table className="w-full">
          <thead>
            <tr style={{ background: '#F7F5F0', borderBottom: '1px solid rgba(11,31,20,0.07)' }}>
              {['Workspace', 'Owner', 'Plan', 'Status', 'Offer'].map((h) => (
                <th key={h} className="py-3 px-4 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="py-16 text-center text-sm text-gray-400">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="py-16 text-center text-sm text-gray-400">No accounts with an offer. Search to add one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-50">
                <td className="py-4 px-4">
                  <p className="text-sm font-semibold text-[#0B1F14]">{r.name}</p>
                  <p className="text-xs text-gray-400 font-mono">{r.slug}</p>
                </td>
                <td className="py-4 px-4 text-sm text-gray-600">{r.ownerEmail ?? '—'}</td>
                <td className="py-4 px-4 text-sm text-gray-600">{r.plan ?? '—'}</td>
                <td className="py-4 px-4 text-sm text-gray-600">{r.status ?? 'No subscription'}</td>
                <td className="py-4 px-4">
                  <select
                    disabled={busy === r.id}
                    value={r.offerKey ?? ''}
                    onChange={(e) => setOffer(r, e.target.value || null)}
                    className="h-8 rounded-lg border border-gray-200 px-2 text-xs bg-white disabled:opacity-50"
                  >
                    <option value="">No offer</option>
                    {catalog.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}