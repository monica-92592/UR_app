import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { fetchAnalytics } from '../api/client';

const COLORS = ['#6366f1', '#22c55e', '#f97316', '#e11d48', '#94a3b8', '#0ea5e9'];

export function DashboardPage() {
  const { token } = useAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetchAnalytics(token)
      .then(setData)
      .catch(() => setError('Unable to load analytics (admin or read-only).'));
  }, [token]);

  const statusRows =
    (data?.requestsByStatus as { status: string; count: number }[] | undefined)?.map((s) => ({
      name: s.status,
      value: s.count,
    })) ?? [];

  const tat = (data?.avgTatHoursByServiceType as Record<string, number>) ?? {};

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Operations dashboard</h1>
        <p className="text-slate-600 text-sm mt-1">Throughput, turnaround, and SLA compliance.</p>
      </div>
      {error && <p className="text-red-600 text-sm">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-medium text-slate-800 mb-2">Requests by status</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie dataKey="value" data={statusRows} outerRadius={100} label>
                  {statusRows.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="font-medium text-slate-800">Average TAT (hours)</h2>
          <ul className="text-sm space-y-2">
            {Object.entries(tat).map(([k, v]) => (
              <li key={k} className="flex justify-between border-b border-slate-100 py-2">
                <span className="text-slate-600">{k}</span>
                <span className="font-mono">{v.toFixed(2)}</span>
              </li>
            ))}
            {!Object.keys(tat).length && <li className="text-slate-500">No completed reviews yet.</li>}
          </ul>
          <div className="grid grid-cols-2 gap-3 text-sm pt-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">SLA compliance</div>
              <div className="text-lg font-semibold">
                {data?.slaComplianceRate != null
                  ? `${Math.round(Number(data.slaComplianceRate) * 100)}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Approval / denial / pend</div>
              <div className="text-xs leading-relaxed font-semibold">
                A {(Number(data?.approvalRate ?? 0) * 100).toFixed(0)}% · D{' '}
                {(Number(data?.denialRate ?? 0) * 100).toFixed(0)}% · P{' '}
                {(Number(data?.pendRate ?? 0) * 100).toFixed(0)}%
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
