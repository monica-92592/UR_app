# Utilization Review (UR) Platform

API-first utilization review service for payers, hospitals, EHRs, and clearinghouses. It provides REST endpoints for authorization submissions, clinical reviews, appeals, SLA-aware routing, BullMQ-backed async processing, webhook notifications (HMAC-signed), and an internal React dashboard for reviewers.

## Architecture

| Layer | Technology |
|--------|------------|
| API | Node.js 20+, Express, TypeScript |
| Data | PostgreSQL + Prisma ORM |
| Queue | BullMQ + Redis |
| Auth | `X-API-Key` (bcrypt-hashed per tenant) + JWT for internal users |
| PHI at rest | AES-256-GCM for clinical note fields (`APP_ENCRYPTION_KEY`) |
| Dashboard | React 18, Vite, TailwindCSS, Recharts |

Generated OpenAPI is served at `http://localhost:4000/docs` and `http://localhost:4000/openapi.json`. A static outline lives in `docs/openapi.yaml`.

## Quick start

1. **Start infrastructure**

   ```bash
   cd ur-platform
   docker compose up -d
   cp .env.example .env
   ```

   Ensure `APP_ENCRYPTION_KEY` is exactly 64 hex characters (32 bytes). The value in `.env.example` is for local development only.

2. **Backend**

   ```bash
   cd backend
   npm install
   npx prisma db push
   npm run db:seed
   npm run dev
   ```

   The API listens on port **4000** by default.

3. **Frontend**

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Open `http://localhost:5173`. Sign in with seeded accounts (password `ChangeMe!UR2026`):

   - `admin@ur.local` — platform registration, analytics
   - `nurse@ur.local` / `md@ur.local` — reviewer worklist & decisions
   - `readonly@ur.local` — analytics + audit (no clinical actions)

4. **Create an API tenant**

   Log in as admin in the UI (Platforms page) **or** `POST /api/v1/platforms` with a Bearer token from `/api/v1/auth/login`. Store the returned `apiKey` and `webhookSecret` securely.

5. **Submit a UR request**

   ```bash
   curl -s http://localhost:4000/api/v1/authorizations \
     -H "Content-Type: application/json" \
     -H "X-API-Key: $UR_API_KEY" \
     -d '{
       "patientId":"P-1","providerId":"PRV-1",
       "requestType":"CONCURRENT","serviceType":"OUTPATIENT",
       "requestedProcedures":[{"code":"99213"}],
       "diagnosisCodes":["Z0000"],"urgency":"ROUTINE",
       "submit":true
     }'
   ```

## Core behaviors

- **Routing** — `rulesEngine` assigns RN vs MD queues by service type; urgency drives SLA due times (emergent 1h, urgent 8h, routine 3 days).
- **Auto determination** — `Platform.autoApprovalRules` JSON array is evaluated in a BullMQ worker; matching low-acuity patterns auto-approve and emit webhooks.
- **SLA monitoring** — delayed jobs re-check consumption vs due time; at 75% and 100% of the window (from submission) outbound `sla.warning.75` / `sla.warning.100` webhooks fire when `webhookUrl`/`webhookSecret` are set.
- **Webhooks** — JSON POST payload signed with `HMAC-SHA256` using the tenant `webhookSecret`; hex digest in `X-UR-Signature`.
- **Audit** — high-level API usage rows in `api_usage_logs`; fine-grained resource audit can be extended via `auditService.logResourceAudit`.

## Examples

| Path | Description |
|------|-------------|
| `examples/ur-sdk.js` | Minimal Node SDK (`submitRequest`, `getStatus`, `attachDocument`, `onDecision`) |
| `examples/webhook-consumer` | Express listener verifying signatures |
| `examples/epic-fhir/mapCoverageToAuthorization.js` | FHIR mapping illustration |
| `examples/postman-collection.json` | Starter requests |

## Security notes

- PHI must not appear in URL paths; integrations should use server-generated UUIDs.
- Rotate keys via `POST /api/v1/platforms/:id/rotate-key` (admin JWT).
- Run TLS termination at your edge (ingress, load balancer, or reverse proxy) for production.

## Tests

```bash
cd backend && npm test
```

## License

Proprietary — adjust for your organization as needed.
