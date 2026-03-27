import type { AuthorizationRequest, Platform, ServiceType, Urgency } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { ReviewerQueue } from '@prisma/client';

const SLA_MS: Record<Urgency, number> = {
  EMERGENT: 60 * 60 * 1000,
  URGENT: 8 * 60 * 60 * 1000,
  ROUTINE: 3 * 24 * 60 * 60 * 1000,
};

export function computeSlaDueAt(submittedAt: Date, urgency: Urgency): Date {
  return new Date(submittedAt.getTime() + SLA_MS[urgency]);
}

/** Route to RN vs MD queue by service type (configurable baseline). */
export function routeToQueue(serviceType: ServiceType): ReviewerQueue {
  if (serviceType === 'INPATIENT' || serviceType === 'SKILLED_NURSING') return ReviewerQueue.MD;
  return ReviewerQueue.RN;
}

type AutoRule = {
  /** ICD-10 prefixes that trigger auto check */
  diagnosisPrefixes?: string[];
  /** CPT/HCPCS code prefixes */
  procedurePrefixes?: string[];
  /** All criteria in list must be marked met in review (used after automated pre-check) */
  requireLowAcuity?: boolean;
};

function parseRules(platform: Platform | null): AutoRule[] {
  const raw = platform?.autoApprovalRules;
  if (!raw || !Array.isArray(raw)) return [];
  return raw.filter((r): r is AutoRule => typeof r === 'object' && r !== null);
}

/**
 * Returns true if this request matches platform auto-approval rules (rule-based).
 * Human review still required to record criteria unless autoFinalize is handled by job.
 */
export function evaluateAutoApproval(
  auth: Pick<AuthorizationRequest, 'diagnosisCodes' | 'requestedProcedures' | 'urgency'>,
  platform: Platform | null,
): boolean {
  const rules = parseRules(platform);
  if (!rules.length) return false;

  const procs = auth.requestedProcedures as Prisma.JsonArray;
  const codes = (procs as { code?: string }[]).map((p) => p.code ?? '').filter(Boolean);

  for (const rule of rules) {
    let diagOk = true;
    if (rule.diagnosisPrefixes?.length) {
      diagOk = auth.diagnosisCodes.some((d) =>
        rule.diagnosisPrefixes!.some((prefix) => d.startsWith(prefix)),
      );
    }
    let procOk = true;
    if (rule.procedurePrefixes?.length) {
      procOk = codes.some((c) => rule.procedurePrefixes!.some((prefix) => c.startsWith(prefix)));
    }
    const urgencyOk = !rule.requireLowAcuity || auth.urgency === 'ROUTINE';
    if (diagOk && procOk && urgencyOk) return true;
  }
  return false;
}

export function slaCheckpointPercent(dueAt: Date, now: Date): number {
  // Without started-at SLA tracking per regulation, approximate progress as elapsed / window from created assumption is wrong.
  // Use inverse: time remaining / total window unknown. Return 0-100 for "time consumed" using dueAt-now vs a nominal window isn't available without start.
  return 0;
}

/** Time remaining ratio until due (0 = past due, 1 = at start of window) — needs anchor; use submittedAt + window. */
export function slaConsumedRatio(submittedAt: Date, dueAt: Date, now: Date): number {
  const total = dueAt.getTime() - submittedAt.getTime();
  if (total <= 0) return 1;
  const elapsed = now.getTime() - submittedAt.getTime();
  return Math.min(1, Math.max(0, elapsed / total));
}

export function shouldEscalateAt75(submittedAt: Date, dueAt: Date, now: Date, already: boolean): boolean {
  if (already) return false;
  return slaConsumedRatio(submittedAt, dueAt, now) >= 0.75;
}

export function shouldEscalateAt100(dueAt: Date, now: Date, already: boolean): boolean {
  if (already) return false;
  return now.getTime() >= dueAt.getTime();
}
