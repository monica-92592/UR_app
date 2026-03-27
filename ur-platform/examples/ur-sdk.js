/**
 * Lightweight JavaScript SDK for the UR Platform REST API.
 * Requires Node 18+ (global fetch) or run in browser against CORS-enabled API.
 *
 * Usage:
 *   const ur = createUrSdk({ apiKey: process.env.UR_API_KEY, baseUrl: 'https://api.example.com/api/v1' });
 *   const created = await ur.submitRequest({ ... });
 */

function createUrSdk({ apiKey, baseUrl }) {
  const headers = {
    'Content-Type': 'application/json',
    'X-API-Key': apiKey,
  };

  async function request(method, path, body) {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) throw new Error(`UR API ${res.status}: ${text}`);
    return data;
  }

  return {
    submitRequest: (payload) => request('POST', '/authorizations', payload),
    getStatus: (id) => request('GET', `/authorizations/${id}/status`),
    getAuthorization: (id) => request('GET', `/authorizations/${id}`),
    attachDocument: async (id, fileBuffer, filename, mimeType) => {
      const form = new FormData();
      const blob = new Blob([fileBuffer], { type: mimeType });
      form.append('file', blob, filename);
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/authorizations/${id}/documents`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey },
        body: form,
      });
      if (!res.ok) throw new Error(`Upload failed ${res.status}`);
      return res.json();
    },
    /**
     * Poll until terminal status or timeout. For production prefer webhooks.
     */
    onDecision: async (id, { intervalMs = 5000, maxAttempts = 60 } = {}) => {
      for (let i = 0; i < maxAttempts; i++) {
        const s = await request('GET', `/authorizations/${id}/status`);
        const terminal = ['APPROVED', 'DENIED', 'CANCELLED', 'EXPIRED', 'PARTIAL_APPROVAL'].includes(s.status);
        if (terminal) return s;
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      throw new Error('Timeout waiting for decision');
    },
  };
}

module.exports = { createUrSdk };
