import { Router } from 'express';
import {
  AuthorizationStatus,
  UserRole,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { jwtAuth } from '../../middleware/jwtAuth.js';
import { decryptField, encryptField } from '../../lib/crypto.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createReviewSchema,
  patchReviewSchema,
  finalizeDecisionSchema,
} from '../../validation/schemas.js';
import { logResourceAudit } from '../../services/auditService.js';
import { dispatchWebhook } from '../../webhooks/dispatcher.js';
import type { ReviewDecision } from '@prisma/client';
import { buildDenialLetter } from '../../templates/denialLetter.js';

const reviewerRoles = [UserRole.REVIEWER_RN, UserRole.REVIEWER_MD, UserRole.ADMIN];

export const internalRouter = Router();

internalRouter.use(jwtAuth([UserRole.ADMIN, UserRole.REVIEWER_RN, UserRole.REVIEWER_MD, UserRole.READ_ONLY]));

internalRouter.get('/worklist', jwtAuth(reviewerRoles), async (_req, res) => {
  const rows = await prisma.authorizationRequest.findMany({
    where: {
      status: {
        in: [
          AuthorizationStatus.SUBMITTED,
          AuthorizationStatus.IN_REVIEW,
          AuthorizationStatus.PENDED,
        ],
      },
    },
    orderBy: [{ slaDueAt: 'asc' }, { createdAt: 'asc' }],
    take: 200,
    include: { platform: { select: { name: true, id: true } } },
  });
  res.json({
    data: rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      patientId: r.patientId,
      status: r.status,
      urgency: r.urgency,
      serviceType: r.serviceType,
      slaDueAt: r.slaDueAt,
      submittedAt: r.submittedAt,
      reviewerQueue: r.reviewerQueue,
    })),
  });
});

internalRouter.get('/authorizations/:id', async (req, res) => {
  const row = await prisma.authorizationRequest.findUnique({
    where: { id: req.params.id },
    include: {
      reviews: { orderBy: { createdAt: 'desc' } },
      platform: true,
    },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });

  let clinicalNotes: string | undefined;
  if (row.clinicalNotesEnc) {
    try {
      clinicalNotes = decryptField(row.clinicalNotesEnc);
    } catch {
      clinicalNotes = undefined;
    }
  }

  const reviews = row.reviews.map((r) => ({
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
  }));

  res.json({
    authorization: {
      ...row,
      clinicalNotes,
      clinicalNotesEnc: undefined,
      reviews,
      platform: { id: row.platform.id, name: row.platform.name },
    },
  });
});

internalRouter.post(
  '/authorizations/:id/claim-review',
  jwtAuth(reviewerRoles),
  validateBody(createReviewSchema),
  async (req, res) => {
    const auth = await prisma.authorizationRequest.findUnique({ where: { id: req.params.id } });
    if (!auth) return res.status(404).json({ error: 'Not found' });
    const body = req.body as {
      reviewType: string;
      clinicalCriteria: object[];
      notes?: string;
    };
    const user = req.user!;

    const review = await prisma.clinicalReview.create({
      data: {
        authorizationRequestId: auth.id,
        reviewerId: user.id,
        reviewType: body.reviewType,
        clinicalCriteria: body.clinicalCriteria,
        notesEnc: body.notes ? encryptField(body.notes) : null,
        isFinal: false,
      },
    });

    await prisma.authorizationRequest.update({
      where: { id: auth.id },
      data: { status: AuthorizationStatus.IN_REVIEW },
    });

    await logResourceAudit(req, {
      authorizationRequestId: auth.id,
      action: 'internal.claim_review',
      resource: 'ClinicalReview',
      newState: { reviewId: review.id, reviewerId: user.id },
    });

    res.status(201).json({ ...review, notes: body.notes, notesEnc: undefined });
  },
);

internalRouter.patch(
  '/reviews/:reviewId',
  jwtAuth(reviewerRoles),
  validateBody(patchReviewSchema),
  async (req, res) => {
    const review = await prisma.clinicalReview.findUnique({ where: { id: req.params.reviewId } });
    if (!review || review.isFinal) return res.status(404).json({ error: 'Not found' });
    if (review.reviewerId && review.reviewerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      return res.status(403).json({ error: 'Not your review' });
    }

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
    res.json({ ...updated, notesEnc: undefined });
  },
);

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

internalRouter.post(
  '/reviews/:reviewId/decision',
  jwtAuth(reviewerRoles),
  validateBody(finalizeDecisionSchema),
  async (req, res) => {
    const review = await prisma.clinicalReview.findUnique({ where: { id: req.params.reviewId } });
    if (!review) return res.status(404).json({ error: 'Not found' });
    if (review.reviewerId && review.reviewerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      return res.status(403).json({ error: 'Not your review' });
    }
    if (review.isFinal) return res.status(409).json({ error: 'Already finalized' });

    const auth = await prisma.authorizationRequest.findUnique({
      where: { id: review.authorizationRequestId },
      include: { platform: true },
    });
    if (!auth) return res.status(404).json({ error: 'Not found' });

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

    if (auth.platform.webhookUrl) {
      await dispatchWebhook(auth.platform, {
        event: 'decision.issued',
        timestamp: new Date().toISOString(),
        data: { authorizationId: auth.id, status, decision: body.decision },
      });
    }

    const denialLetter =
      body.decision === 'DENIED'
        ? buildDenialLetter({
            platform: auth.platform,
            patientRef: auth.patientId,
            denialReasonCode: body.denyReasonCode,
            denialReasonText: body.denyReasonText,
          })
        : undefined;

    res.json({
      review: result.finalized,
      authorization: { id: auth.id, status: result.updatedAuth.status },
      denialLetter,
    });
  },
);

internalRouter.get('/analytics/summary', jwtAuth([UserRole.ADMIN, UserRole.READ_ONLY]), async (_req, res) => {
  const terminalDecision = [
    AuthorizationStatus.APPROVED,
    AuthorizationStatus.DENIED,
    AuthorizationStatus.PARTIAL_APPROVAL,
    AuthorizationStatus.REFERRED_TO_PHYSICIAN,
  ];

  const [byStatus, reviews, decidedAuths] = await Promise.all([
    prisma.authorizationRequest.groupBy({
      by: ['status'],
      _count: true,
    }),
    prisma.clinicalReview.findMany({
      where: { completedAt: { not: null } },
      take: 2000,
      orderBy: { completedAt: 'desc' },
      include: {
        authorization: { select: { serviceType: true, urgency: true, submittedAt: true } },
      },
    }),
    prisma.authorizationRequest.findMany({
      where: { status: { in: terminalDecision }, slaDueAt: { not: null } },
      include: {
        reviews: {
          where: { isFinal: true },
          orderBy: { completedAt: 'desc' },
          take: 1,
        },
      },
      take: 2000,
    }),
  ]);

  const tatByService: Record<string, { sum: number; n: number }> = {};
  for (const r of reviews) {
    if (!r.completedAt || !r.authorization.submittedAt) continue;
    const ms = r.completedAt.getTime() - r.authorization.submittedAt.getTime();
    const key = r.authorization.serviceType;
    if (!tatByService[key]) tatByService[key] = { sum: 0, n: 0 };
    tatByService[key].sum += ms;
    tatByService[key].n += 1;
  }

  let slaMet = 0;
  for (const a of decidedAuths) {
    const done = a.reviews[0]?.completedAt;
    if (done && a.slaDueAt && done.getTime() <= a.slaDueAt.getTime()) slaMet += 1;
  }

  const denialCount = await prisma.authorizationRequest.count({ where: { status: AuthorizationStatus.DENIED } });
  const approvalCount = await prisma.authorizationRequest.count({ where: { status: AuthorizationStatus.APPROVED } });
  const pendCount = await prisma.authorizationRequest.count({ where: { status: AuthorizationStatus.PENDED } });
  const totalDecided = denialCount + approvalCount + pendCount || 1;

  res.json({
    requestsByStatus: byStatus.map((b) => ({ status: b.status, count: b._count })),
    avgTatHoursByServiceType: Object.fromEntries(
      Object.entries(tatByService).map(([k, v]) => [k, v.n ? v.sum / v.n / 3600000 : 0]),
    ),
    slaComplianceRate: decidedAuths.length ? slaMet / decidedAuths.length : 0,
    approvalRate: approvalCount / totalDecided,
    denialRate: denialCount / totalDecided,
    pendRate: pendCount / totalDecided,
  });
});

internalRouter.get('/audit', jwtAuth([UserRole.ADMIN, UserRole.READ_ONLY]), async (req, res) => {
  const authorizationRequestId = req.query.authorizationId as string | undefined;
  const actorId = req.query.actorId as string | undefined;
  const from = req.query.from ? new Date(String(req.query.from)) : undefined;
  const to = req.query.to ? new Date(String(req.query.to)) : undefined;
  const rows = await prisma.auditLog.findMany({
    where: {
      authorizationRequestId: authorizationRequestId ?? undefined,
      actorId: actorId ?? undefined,
      createdAt: {
        gte: from,
        lte: to,
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json({ data: rows });
});
