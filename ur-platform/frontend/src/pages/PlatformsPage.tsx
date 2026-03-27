import { FormEvent, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { createPlatform, fetchPlatformUsage, rotatePlatformKey } from '../api/client';

export function PlatformsPage() {
  const { user, token } = useAuth();
  const [name, setName] = useState('Demo EHR');
  const [platformType, setPlatformType] = useState('EHR');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [created, setCreated] = useState<{
    platform: { id: string; name: string };
    apiKey: string;
    webhookSecret: string;
  } | null>(null);
  const [usageId, setUsageId] = useState('');
  const [usage, setUsage] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = user?.role === 'ADMIN';

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token || !isAdmin) return;
    setError(null);
    try {
      const res = await createPlatform(token, {
        name,
        platformType,
        webhookUrl: webhookUrl || undefined,
      });
      setCreated(res);
    } catch {
      setError('Failed to create platform.');
    }
  }

  async function loadUsage() {
    if (!token || !usageId) return;
    try {
      const u = await fetchPlatformUsage(token, usageId);
      setUsage(u);
    } catch {
      setError('Usage load failed.');
    }
  }

  async function rotateKey() {
    if (!token || !usageId) return;
    try {
      const r = (await rotatePlatformKey(token, usageId)) as { apiKey: string };
      alert(`New key: ${r.apiKey}`);
    } catch {
      setError('Rotate failed.');
    }
  }

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-900 text-sm">
        Platform administration requires the ADMIN role. Sign in as <code>admin@ur.local</code>.
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Platform tenants</h1>
        <p className="text-slate-600 text-sm mt-1">Register API consumers, rotate keys, inspect usage.</p>
      </div>
      {error && <p className="text-red-600 text-sm">{error}</p>}

      <form onSubmit={onCreate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="font-medium">Register platform</h2>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Name</label>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Type</label>
          <select
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={platformType}
            onChange={(e) => setPlatformType(e.target.value)}
          >
            {['EHR', 'PAYER', 'HOSPITAL', 'TPA', 'CLEARINGHOUSE'].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Webhook URL (optional)</label>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://partner.example/hooks/ur"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
        >
          Create tenant
        </button>
      </form>

      {created && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm space-y-2 font-mono">
          <div>
            <span className="font-sans font-medium text-emerald-900">Platform ID: </span>
            {created.platform.id}
          </div>
          <div className="break-all">
            <span className="font-sans font-medium text-emerald-900">API key: </span>
            {created.apiKey}
          </div>
          <div className="break-all">
            <span className="font-sans font-medium text-emerald-900">Webhook secret: </span>
            {created.webhookSecret}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <h2 className="font-medium">Usage &amp; key rotation</h2>
        <div className="flex gap-2">
          <input
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            placeholder="Platform UUID"
            value={usageId}
            onChange={(e) => setUsageId(e.target.value)}
          />
          <button type="button" onClick={loadUsage} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
            Load usage
          </button>
          <button type="button" onClick={rotateKey} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
            Rotate key
          </button>
        </div>
        <pre className="text-xs bg-slate-900 text-slate-100 p-3 rounded-lg overflow-auto max-h-64">
          {usage ? JSON.stringify(usage, null, 2) : '—'}
        </pre>
        <p className="text-xs text-slate-500">
          Test webhooks using the example consumer in <code>examples/webhook-consumer</code>.
        </p>
      </div>
    </div>
  );
}
