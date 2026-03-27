import { ServiceType, Urgency } from '@prisma/client';
import {
  computeSlaDueAt,
  evaluateAutoApproval,
  routeToQueue,
  slaConsumedRatio,
} from '../src/services/rulesEngine.js';

describe('rulesEngine', () => {
  it('computes SLA due times', () => {
    const t = new Date('2026-03-01T12:00:00.000Z');
    const emergent = computeSlaDueAt(t, Urgency.EMERGENT);
    expect(emergent.getTime() - t.getTime()).toBe(60 * 60 * 1000);
    const routine = computeSlaDueAt(t, Urgency.ROUTINE);
    expect(routine.getTime() - t.getTime()).toBe(3 * 24 * 60 * 60 * 1000);
  });

  it('routes inpatient to MD queue', () => {
    expect(routeToQueue(ServiceType.INPATIENT)).toBe('MD');
    expect(routeToQueue(ServiceType.OUTPATIENT)).toBe('RN');
  });

  it('evaluates auto approval with tenant rules', () => {
    const platform = {
      autoApprovalRules: [{ diagnosisPrefixes: ['A00'], procedurePrefixes: ['99213'], requireLowAcuity: true }],
    } as any;
    const ok = evaluateAutoApproval(
      {
        diagnosisCodes: ['A009'],
        requestedProcedures: [{ code: '99213' }],
        urgency: Urgency.ROUTINE,
      },
      platform,
    );
    expect(ok).toBe(true);
  });

  it('computes SLA consumed ratio', () => {
    const start = new Date(0);
    const due = new Date(100);
    const now = new Date(50);
    expect(slaConsumedRatio(start, due, now)).toBeCloseTo(0.5);
  });
});
