'use client';
import { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPatch } from '@/lib/api';

type Invite = {
  id: string; code: string; note: string | null;
  usedAt: string | null; revokedAt: string | null; createdAt: string;
};

export default function InvitesPage() {
  const [rows, setRows] = useState<Invite[]>([]);
  const [count, setCount] = useState(5);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function load() {
    try { setRows(await apiGet<Invite[]>('/admin/invite-codes')); }
    catch (e: any) { setErr(e.message); }
  }
  useEffect(() => { load(); }, []);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await apiPost('/admin/invite-codes', { count, note: note || undefined });
      setNote('');
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function revoke(id: string) {
    setErr('');
    try { await apiPatch(`/admin/invite-codes/${id}/revoke`, {}); await load(); }
    catch (e: any) { setErr(e.message); }
  }

  const status = (r: Invite) => (r.revokedAt ? 'Revoked' : r.usedAt ? 'Used' : 'Available');

  return (
    <div className="p-6 max-w-4xl">
      <h1 className="text-[20px] font-bold text-slate-900 mb-4">Invite codes</h1>

      <form onSubmit={generate} className="flex gap-2 mb-4">
        <input type="number" min={1} max={100} value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          className="w-20 h-9 rounded-lg border border-slate-200 px-2 text-[13px]" />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (e.g. Mumbai batch)"
          className="flex-1 h-9 rounded-lg border border-slate-200 px-3 text-[13px]" />
        <button disabled={busy}
          className="h-9 px-4 rounded-lg bg-[#0B1F14] text-white text-[13px] font-semibold disabled:opacity-60">
          Generate
        </button>
      </form>

      {err && <p className="mb-3 text-[13px] text-red-600">{err}</p>}

      <table className="w-full text-[13px]">
        <thead className="text-left text-slate-500">
          <tr><th className="py-2">Code</th><th>Note</th><th>Status</th><th>Created</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              <td className="py-2 font-mono tracking-widest">{r.code}</td>
              <td>{r.note ?? '—'}</td>
              <td>{status(r)}</td>
              <td>{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
              <td className="text-right">
                {status(r) === 'Available' && (
                  <button onClick={() => revoke(r.id)} className="text-red-600 hover:underline">Revoke</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}