const API = '/api/v1';

function authHeaders(token?: string | null, apiKey?: string | null): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  if (apiKey) h['X-API-Key'] = apiKey;
  return h;
}

export async function login(email: string, password: string) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Login failed');
  return res.json() as Promise<{
    token: string;
    user: { id: string; email: string; displayName: string; role: string };
  }>;
}

export async function fetchWorklist(token: string) {
  const res = await fetch(`${API}/internal/worklist`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Failed to load worklist');
  return res.json() as Promise<{
    data: Array<{
      id: string;
      patientId: string;
      status: string;
      urgency: string;
      serviceType: string;
      slaDueAt: string | null;
      submittedAt: string | null;
      reviewerQueue: string | null;
      platform: { id: string; name: string };
    }>;
  }>;
}

export async function fetchAuthorization(token: string, id: string) {
  const res = await fetch(`${API}/internal/authorizations/${id}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Failed to load authorization');
  return res.json() as Promise<{ authorization: Record<string, unknown> }>;
}

export async function claimReview(
  token: string,
  authorizationId: string,
  body: { reviewType: string; clinicalCriteria: object[]; notes?: string },
) {
  const res = await fetch(`${API}/internal/authorizations/${authorizationId}/claim-review`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Claim failed');
  return res.json();
}

export async function submitDecision(
  token: string,
  reviewId: string,
  body: Record<string, unknown>,
) {
  const res = await fetch(`${API}/internal/reviews/${reviewId}/decision`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Decision failed');
  return res.json();
}

export async function fetchAnalytics(token: string) {
  const res = await fetch(`${API}/internal/analytics/summary`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Analytics failed');
  return res.json();
}

export async function fetchAudit(token: string, q: URLSearchParams) {
  const res = await fetch(`${API}/internal/audit?${q.toString()}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Audit failed');
  return res.json();
}

export async function createPlatform(token: string, body: Record<string, unknown>) {
  const res = await fetch(`${API}/platforms`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Create platform failed');
  return res.json();
}

export async function fetchPlatformUsage(token: string, platformId: string) {
  const res = await fetch(`${API}/platforms/${platformId}/usage`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Usage failed');
  return res.json();
}

export async function rotatePlatformKey(token: string, platformId: string) {
  const res = await fetch(`${API}/platforms/${platformId}/rotate-key`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Rotate failed');
  return res.json();
}

export async function fetchDenialReasons(apiKey: string) {
  const res = await fetch(`${API}/denial-reasons`, { headers: authHeaders(null, apiKey) });
  if (!res.ok) throw new Error('Denial reasons failed');
  return res.json() as Promise<{ data: Array<{ code: string; label: string }> }>;
}
