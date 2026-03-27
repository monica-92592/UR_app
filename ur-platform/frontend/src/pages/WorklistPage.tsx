import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { fetchWorklist } from '../api/client';

function urgencyColor(u: string) {
  if (u === 'EMERGENT') return 'bg-red-100 text-red-800 border-red-200';
  if (u === 'URGENT') return 'bg-amber-100 text-amber-900 border-amber-200';
  return 'bg-emerald-100 text-emerald-900 border-emerald-200';
}

export function WorklistPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchWorklist>>['data']>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetchWorklist(token)
      .then((r) => setRows(r.data))
      .catch(() => setError('Could not load worklist.'));
  }, [token]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Reviewer worklist</h1>
        <p className="text-slate-600 text-sm mt-1">Pending cases sorted by SLA urgency.</p>
      </div>
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">SLA</th>
              <th className="px-4 py-3 font-medium">Urgency</th>
              <th className="px-4 py-3 font-medium">Patient ref</th>
              <th className="px-4 py-3 font-medium">Service</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Platform</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50/80">
                <td className="px-4 py-2 whitespace-nowrap text-slate-700">
                  {r.slaDueAt ? new Date(r.slaDueAt).toLocaleString() : '—'}
                </td>
                <td className="px-4 py-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${urgencyColor(r.urgency)}`}
                  >
                    {r.urgency}
                  </span>
                </td>
                <td className="px-4 py-2 font-mono text-xs">{r.patientId}</td>
                <td className="px-4 py-2">{r.serviceType}</td>
                <td className="px-4 py-2">{r.status}</td>
                <td className="px-4 py-2">{r.platform.name}</td>
                <td className="px-4 py-2 text-right">
                  <Link
                    to={`/review/${r.id}`}
                    className="text-indigo-600 font-medium hover:underline"
                  >
                    Open
                  </Link>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No items in queue.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
