import { Queue, Worker, type Job } from 'bullmq';
import { connection } from './connection.js';
import { QUEUE_REVIEW } from './names.js';
import { prisma } from '../lib/prisma.js';
import {
  AuthorizationStatus,
  ReviewDecision,
  ReviewerQueue,
} from '@prisma/client';
import { evaluateAutoApproval } from '../services/rulesEngine.js';
import { dispatchWebhook } from '../webhooks/dispatcher.js';

export type ReviewJobData = {
  authorizationRequestId: string;
};

export const reviewQueue = new Queue<ReviewJobData>(QUEUE_REVIEW, { connection });

export async function enqueueReviewProcessing(authorizationRequestId: string) {
  await reviewQueue.add(
    'process',
    { authorizationRequestId },
    { removeOnComplete: 100, removeOnFail: 500 },
  );
}

export function startReviewWorker() {
  const worker = new Worker<ReviewJobData>(
    QUEUE_REVIEW,
    async (job: Job<ReviewJobData>) => {
      const auth = await prisma.authorizationRequest.findUnique({
        where: { id: job.data.authorizationRequestId },
        include: { platform: true },
      });
      if (!auth || auth.status !== AuthorizationStatus.SUBMITTED) return;

      const auto = evaluateAutoApproval(auth, auth.platform);
      if (auto) {
        await prisma.$transaction(async (tx) => {
          await tx.clinicalReview.create({
            data: {
              authorizationRequestId: auth.id,
              reviewType: 'AUTO',
              clinicalCriteria: [
                {
                  criteriaSet: 'CUSTOM',
                  version: '1',
                  criteriaId: 'auto-approved',
                  met: true,
                },
              ],
              decision: ReviewDecision.APPROVED,
              decisionReason: 'Auto-determination: platform rules satisfied',
              isFinal: true,
              finalizedAt: new Date(),
              completedAt: new Date(),
            },
          });
          await tx.authorizationRequest.update({
            where: { id: auth.id },
            data: {
              status: AuthorizationStatus.APPROVED,
              reviewerQueue: ReviewerQueue.AUTO,
            },
          });
        });
        const updated = await prisma.authorizationRequest.findUnique({
          where: { id: auth.id },
          include: { platform: true },
        });
        if (updated?.platform) {
          await dispatchWebhook(updated.platform, {
            event: 'decision.issued',
            timestamp: new Date().toISOString(),
            data: {
              authorizationId: updated.id,
              status: updated.status,
              auto: true,
            },
          });
        }
        return;
      }

      await prisma.authorizationRequest.update({
        where: { id: auth.id },
        data: { status: AuthorizationStatus.IN_REVIEW },
      });
    },
    { connection },
  );
  worker.on('failed', (job, err) => console.error('review worker failed', job?.id, err));
  return worker;
}
