import { Queue, Worker, type Job } from 'bullmq';
import { connection } from './connection.js';
import { QUEUE_SLA } from './names.js';
import { AuthorizationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { shouldEscalateAt100, shouldEscalateAt75 } from '../services/rulesEngine.js';
import { dispatchWebhook } from '../webhooks/dispatcher.js';

export type SlaJobData = { authorizationRequestId: string };

export const slaQueue = new Queue<SlaJobData>(QUEUE_SLA, { connection });

export async function scheduleSlaCheck(authorizationRequestId: string, delayMs: number) {
  await slaQueue.add('check', { authorizationRequestId }, { delay: delayMs });
}

export function startSlaWorker() {
  const worker = new Worker<SlaJobData>(
    QUEUE_SLA,
    async (job: Job<SlaJobData>) => {
      const auth = await prisma.authorizationRequest.findUnique({
        where: { id: job.data.authorizationRequestId },
        include: { platform: true },
      });
      if (!auth?.slaDueAt || !auth.submittedAt) return;

      const now = new Date();
      const submitted = auth.submittedAt;

      if (shouldEscalateAt75(submitted, auth.slaDueAt, now, auth.slaEscalated75)) {
        await prisma.authorizationRequest.update({
          where: { id: auth.id },
          data: { slaEscalated75: true },
        });
        if (auth.platform.webhookUrl) {
          await dispatchWebhook(auth.platform, {
            event: 'sla.warning.75',
            timestamp: now.toISOString(),
            data: { authorizationId: auth.id, slaDueAt: auth.slaDueAt },
          });
        }
      }

      if (shouldEscalateAt100(auth.slaDueAt, now, auth.slaEscalated100)) {
        await prisma.authorizationRequest.update({
          where: { id: auth.id },
          data: { slaEscalated100: true },
        });
        if (auth.platform.webhookUrl) {
          await dispatchWebhook(auth.platform, {
            event: 'sla.warning.100',
            timestamp: now.toISOString(),
            data: { authorizationId: auth.id, slaDueAt: auth.slaDueAt },
          });
        }
      }

      const terminal = new Set<AuthorizationStatus>([
        AuthorizationStatus.APPROVED,
        AuthorizationStatus.DENIED,
        AuthorizationStatus.CANCELLED,
        AuthorizationStatus.EXPIRED,
        AuthorizationStatus.PARTIAL_APPROVAL,
      ]).has(auth.status);

      if (!terminal && auth.slaDueAt > now) {
        const nextIn = Math.min(15 * 60 * 1000, Math.max(60_000, auth.slaDueAt.getTime() - now.getTime()));
        await scheduleSlaCheck(auth.id, nextIn);
      }
    },
    { connection },
  );
  worker.on('failed', (job, err) => console.error('sla worker failed', job?.id, err));
  return worker;
}
