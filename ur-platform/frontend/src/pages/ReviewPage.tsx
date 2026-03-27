import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { claimReview, fetchAuthorization, submitDecision } from '../api/client';

const defaultCriteria = [
  { criteriaSet: 'MCG' as const, version: '2025.1', criteriaId: 'adm-med-nec', met: false },
  { criteriaSet: 'MCG' as const, version: '2025.1', criteriaId: 'level-of-care', met: false },
];

export function ReviewPage() {
  const { id } = useParams();
  const { token } = useAuth();
  const [auth, setAuth] = useState<Record<string, unknown> | null>(null);
  const [criteria, setCriteria] = useState(defaultCriteria);
  const [notes, setNotes] = useState('');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [decision, setDecision] = useState('APPROVED');
  const [denyCode, setDenyCode] = useState('');
  const [denyText, setDenyText] = useState('');
  const [approvedDays, setApprovedDays] = useState<number | ''>('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !id) return;
    fetchAuthorization(token, id)
      .then((r) => {
        setAuth(r.authorization);
        const existing = (r.authorization.reviews as { id: string; isFinal?: boolean }[] | undefined)?.find(
          (x) => !x.isFinal,
        );
        if (existing) setReviewId(existing.id);
      })
      .catch(() => setError('Failed to load case.'));
  }, [token, id]);

  async function handleClaim() {
    if (!token || !id) return;
    setBusy(true);
    setError(null);
    try {
      const created = (await claimReview(token, id, {
        reviewType: 'CONCURRENT',
        clinicalCriteria: criteria,
        notes,
      })) as { id: string };
      setReviewId(created.id);
    } catch {
      setError('Could not claim review.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalize() {
    if (!token || !reviewId) return;
    setBusy(true);
    setError(null);
    try {
      await submitDecision(token, reviewId, {
        decision: decision,
        denyReasonCode: decision === 'DENIED' ? denyCode || undefined : undefined,
        denyReasonText: decision === 'DENIED' ? denyText || undefined : undefined,
        approvedDays: decision === 'PARTIAL_APPROVAL' && approvedDays !== '' ? approvedDays : undefined,
      });
      setConfirmOpen(false);
      if (id) {
        const r = await fetchAuthorization(token, id);
        setAuth(r.authorization);
      }
    } catch {
      setError('Decision submission failed.');
    } finally {
      setBusy(false);
    }
  }

  const docs = (auth?.supportingDocuments as { filename?: string; mimeType?: string }[]) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Link to="/worklist" className="text-sm text-indigo-600 hover:underline">
            ← Worklist
          </Link>
          <h1 className="text-2xl font-semibold mt-2">Clinical review</h1>
          <p className="text-sm text-slate-600 font-mono">{id}</p>
        </div>
        {!reviewId && (
          <button
            type="button"
            onClick={handleClaim}
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium disabled:opacity-50"
          >
            Claim &amp; start
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="font-medium text-slate-800">Clinical notes</h2>
          <p className="text-sm text-slate-700 whitespace-pre-wrap min-h-[120px]">
            {(auth?.clinicalNotes as string) ?? '—'}
          </p>
          <div>
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Supporting documents
            </h3>
            <ul className="text-sm text-slate-600 space-y-1">
              {docs.map((d, i) => (
                <li key={i}>
                  {d.filename} <span className="text-slate-400">({d.mimeType})</span>
                </li>
              ))}
              {!docs.length && <li className="text-slate-400">No attachments</li>}
            </ul>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <h2 className="font-medium text-slate-800">Criteria checklist</h2>
          <div className="space-y-2">
            {criteria.map((c, idx) => (
              <label key={idx} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={c.met}
                  onChange={(e) => {
                    const next = [...criteria];
                    next[idx] = { ...c, met: e.target.checked };
                    setCriteria(next);
                  }}
                />
                <span>
                  {c.criteriaSet} / {c.criteriaId}
                </span>
              </label>
            ))}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Reviewer notes</label>
            <textarea
              className="w-full rounded-lg border border-slate-300 text-sm px-3 py-2"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <h2 className="font-medium text-slate-800">Decision</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Outcome</label>
            <select
              className="w-full rounded-lg border border-slate-300 text-sm px-3 py-2"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              disabled={!reviewId}
            >
              <option value="APPROVED">Approved</option>
              <option value="DENIED">Denied</option>
              <option value="PENDED">Pended</option>
              <option value="PARTIAL_APPROVAL">Partial approval</option>
              <option value="REFERRED_TO_PHYSICIAN">Referred to physician</option>
            </select>
          </div>
          {decision === 'PARTIAL_APPROVAL' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Approved days</label>
              <input
                type="number"
                className="w-full rounded-lg border border-slate-300 text-sm px-3 py-2"
                value={approvedDays}
                onChange={(e) => setApprovedDays(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </div>
          )}
          {decision === 'DENIED' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Denial code</label>
                <input
                  className="w-full rounded-lg border border-slate-300 text-sm px-3 py-2"
                  value={denyCode}
                  onChange={(e) => setDenyCode(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Denial narrative</label>
                <input
                  className="w-full rounded-lg border border-slate-300 text-sm px-3 py-2"
                  value={denyText}
                  onChange={(e) => setDenyText(e.target.value)}
                />
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          disabled={!reviewId || busy}
          onClick={() => setConfirmOpen(true)}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium disabled:opacity-50"
        >
          Submit decision
        </button>
      </section>

      {confirmOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-xl shadow-lg max-w-md w-full p-6 space-y-4">
            <h3 className="font-semibold text-lg">Confirm decision</h3>
            <p className="text-sm text-slate-600">
              You are about to finalize <strong>{decision}</strong> for this authorization. This will notify the
              platform via webhook when configured.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                className="px-3 py-2 text-sm rounded-lg border border-slate-300"
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-3 py-2 text-sm rounded-lg bg-indigo-600 text-white"
                onClick={handleFinalize}
                disabled={busy}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
