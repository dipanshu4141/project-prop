'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPatch } from '@/lib/api';

type Row = {
  id: string;
  name: string;
  slug: string;
  foundingPartner: boolean;
  foundingPartnerAt: string | null;
  ownerEmail: string | null;
  plan: string | null;
  status: string | null;
};

export function FoundingClient() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function load(search: string) {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<Row[]>(`/admin/founding${search ? `?q=${encodeURIComponent(search)}` : ''}`);
      setRows(data);
    } catch (e: any) {
      setError(e.message ?? 'Failed to load');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(''); }, []);

  async function toggle(row: Row) {
    setBusy(row.id);
    setError('');
    try {
      await apiPatch(`/admin/founding/${row.id}`, { enabled: !row.foundingPartner });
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
        <h1 className="text-2xl font-bold" style={{ color: '#0B1F14' }}>Founding Partners</h1>
        <p className="text-sm text-gray-400 mt-1">
          Search a workspace or owner email, then toggle. Applies to the next subscription created.
        </p>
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
              {['Workspace', 'Owner', 'Plan', 'Status', 'Founding Partner'].map((h) => (
                <th key={h} className="py-3 px-4 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="py-16 text-center text-sm text-gray-400">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="py-16 text-center text-sm text-gray-400">No founding partners yet. Search to add one.</td></tr>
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
                  <button
                    disabled={busy === r.id}
                    onClick={() => toggle(r)}
                    className="h-8 px-3 rounded-lg text-xs font-semibold border disabled:opacity-50"
                    style={r.foundingPartner
                      ? { background: '#0B1F14', color: '#fff', borderColor: '#0B1F14' }
                      : { background: '#fff', color: '#374151', borderColor: '#e5e7eb' }}
                  >
                    {busy === r.id ? '…' : r.foundingPartner ? 'Enabled' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}