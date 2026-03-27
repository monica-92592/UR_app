import { Router } from 'express';
import {
  AuthorizationStatus,
  ReviewDecision,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { encryptField, decryptField } from '../../lib/crypto.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createReviewSchema,
  patchReviewSchema,
  finalizeDecisionSchema,
} from '../../validation/schemas.js';
import { logResourceAudit } from '../../services/auditService.js';
import { dispatchWebhook } from '../../webhooks/dispatcher.js';
import { buildDenialLetter } from '../../templates/denialLetter.js';

export const reviewsSubRouter = Router({ mergeParams: true });

reviewsSubRouter.post('/', validateBody(createReviewSchema), async (req, res) => {
  const authorizationId = String((req.params as { authorizationId: string }).authorizationId);
  const row = await prisma.authorizationRequest.findFirst({
    where: { id: authorizationId, platformId: req.platform!.id },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });

  const body = req.body as {
    reviewType: string;
    clinicalCriteria: object[];
    notes?: string;
    submitDraft?: boolean;
  };

  const notesEnc = body.notes ? encryptField(body.notes) : null;

  const review = await prisma.clinicalReview.create({
    data: {
      authorizationRequestId: row.id,
      reviewType: body.reviewType,
      clinicalCriteria: body.clinicalCriteria,
      notesEnc,
      isFinal: false,
    },
  });

  await logResourceAudit(req, {
    authorizationRequestId: row.id,
    action: 'review.create',
    resource: 'ClinicalReview',
    newState: { reviewId: review.id },
  });

  if (body.submitDraft && body.clinicalCriteria.length) {
    // partial submit still not final until decision endpoint
  }

  res.status(201).json({
    ...review,
    notes: body.notes,
    notesEnc: undefined,
  });
});

reviewsSubRouter.get('/', async (req, res) => {
  const authorizationId = String((req.params as { authorizationId: string }).authorizationId);
  const row = await prisma.authorizationRequest.findFirst({
    where: { id: authorizationId, platformId: req.platform!.id },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });

  const reviews = await prisma.clinicalReview.findMany({
    where: { authorizationRequestId: row.id },
    orderBy: { createdAt: 'desc' },
  });
  res.json({
    data: reviews.map((r) => ({
      ...r,
      notes: r.notesEnc
        ? (() => {
            try {
              return decryptField(r.notesEnc);
            } catch {
              return undefined;
            }
          })()
        : undefined,
      notesEnc: undefined,
    })),
  });
});

export const reviewsTopRouter = Router();

function decisionToStatus(d: ReviewDecision): AuthorizationStatus {
  switch (d) {
    case 'APPROVED':
      return AuthorizationStatus.APPROVED;
    case 'DENIED':
      return AuthorizationStatus.DENIED;
    case 'PENDED':
      return AuthorizationStatus.PENDED;
    case 'PARTIAL_APPROVAL':
      return AuthorizationStatus.PARTIAL_APPROVAL;
    case 'REFERRED_TO_PHYSICIAN':
      return AuthorizationStatus.REFERRED_TO_PHYSICIAN;
    default:
      return AuthorizationStatus.IN_REVIEW;
  }
}

reviewsTopRouter.patch('/:reviewId', validateBody(patchReviewSchema), async (req, res) => {
  const review = await prisma.clinicalReview.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'Not found' });
  const auth = await prisma.authorizationRequest.findFirst({
    where: { id: review.authorizationRequestId, platformId: req.platform!.id },
  });
  if (!auth) return res.status(404).json({ error: 'Not found' });
  if (review.isFinal) return res.status(409).json({ error: 'Review is final' });

  const body = req.body as { clinicalCriteria?: object[]; notes?: string };
  const notesEnc =
    body.notes !== undefined ? (body.notes ? encryptField(body.notes) : null) : undefined;

  const updated = await prisma.clinicalReview.update({
    where: { id: review.id },
    data: {
      clinicalCriteria: body.clinicalCriteria ?? undefined,
      notesEnc: notesEnc ?? undefined,
    },
  });
  await logResourceAudit(req, {
    authorizationRequestId: auth.id,
    action: 'review.patch',
    resource: 'ClinicalReview',
    newState: { reviewId: updated.id },
  });
  res.json({
    ...updated,
    notes: body.notes,
    notesEnc: undefined,
  });
});

reviewsTopRouter.post('/:reviewId/decision', validateBody(finalizeDecisionSchema), async (req, res) => {
  const review = await prisma.clinicalReview.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'Not found' });
  const auth = await prisma.authorizationRequest.findFirst({
    where: { id: review.authorizationRequestId, platformId: req.platform!.id },
    include: { platform: true },
  });
  if (!auth) return res.status(404).json({ error: 'Not found' });
  if (review.isFinal) return res.status(409).json({ error: 'Already finalized' });

  const body = req.body as {
    decision: ReviewDecision;
    decisionReason?: string;
    denyReasonCode?: string;
    denyReasonText?: string;
    approvedDays?: number;
    approvedProcedures?: object[];
  };

  const status = decisionToStatus(body.decision);

  const result = await prisma.$transaction(async (tx) => {
    const finalized = await tx.clinicalReview.update({
      where: { id: review.id },
      data: {
        decision: body.decision,
        decisionReason: body.decisionReason,
        denyReasonCode: body.denyReasonCode,
        denyReasonText: body.denyReasonText,
        approvedDays: body.approvedDays,
        approvedProcedures: body.approvedProcedures ?? undefined,
        isFinal: true,
        finalizedAt: new Date(),
        completedAt: new Date(),
      },
    });
    const updatedAuth = await tx.authorizationRequest.update({
      where: { id: auth.id },
      data: { status },
    });
    return { finalized, updatedAuth };
  });

  await logResourceAudit(req, {
    authorizationRequestId: auth.id,
    action: 'review.finalize',
    resource: 'ClinicalReview',
    newState: { reviewId: review.id, decision: body.decision, authorizationStatus: status },
  });

  if (auth.platform.webhookUrl) {
    await dispatchWebhook(auth.platform, {
      event: 'review.completed',
      timestamp: new Date().toISOString(),
      data: { authorizationId: auth.id, reviewId: review.id },
    });
    await dispatchWebhook(auth.platform, {
      event: 'decision.issued',
      timestamp: new Date().toISOString(),
      data: { authorizationId: auth.id, status: result.updatedAuth.status, decision: body.decision },
    });
  }

  let denialLetter: string | undefined;
  if (body.decision === 'DENIED') {
    denialLetter = buildDenialLetter({
      platform: auth.platform,
      patientRef: auth.patientId,
      denialReasonCode: body.denyReasonCode,
      denialReasonText: body.denyReasonText,
    });
  }

  res.json({
    review: result.finalized,
    authorization: { id: auth.id, status: result.updatedAuth.status },
    denialLetter,
  });
});
