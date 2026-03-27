import { FormEvent, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchAudit } from '../api/client';

export function AuditPage() {
  const { token, user } = useAuth();
  const [authorizationId, setAuthorizationId] = useState('');
  const [rows, setRows] = useState<unknown[]>([]);
  const [error, setError] = useState<string | null>(null);
  const canView = user?.role === 'ADMIN' || user?.role === 'READ_ONLY';

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    if (!token || !canView) return;
    setError(null);
    const q = new URLSearchParams();
    if (authorizationId) q.set('authorizationId', authorizationId);
    try {
      const res = await fetchAudit(token, q);
      setRows((res as { data: unknown[] }).data ?? []);
    } catch {
      setError('Failed to load audit trail.');
    }
  }

  if (!canView) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Audit viewer requires ADMIN or READ_ONLY.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Audit trail</h1>
        <p className="text-slate-600 text-sm mt-1">Immutable log of status changes and API activity.</p>
      </div>
      <form onSubmit={onSearch} className="flex gap-2 items-end">
        <div className="flex-1">
          <label className="block text-xs text-slate-500 mb-1">Authorization ID</label>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            value={authorizationId}
            onChange={(e) => setAuthorizationId(e.target.value)}
            placeholder="Optional filter"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm">
          Search
        </button>
      </form>
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-3 py-2">Time</th>
              <th className="px-3 py-2">Actor</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Resource</th>
              <th className="px-3 py-2">Authorization</th>
            </tr>
          </thead>
          <tbody>
            {(rows as { id: string; createdAt: string; actorType: string; action: string; resource: string; authorizationRequestId?: string }[]).map(
              (r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="px-3 py-2">{r.actorType}</td>
                  <td className="px-3 py-2">{r.action}</td>
                  <td className="px-3 py-2">{r.resource}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{r.authorizationRequestId ?? '—'}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
