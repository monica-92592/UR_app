import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { AuthorizationStatus, RequestType, ServiceType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { encryptField, decryptField } from '../../lib/crypto.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import {
  createAuthorizationSchema,
  listAuthorizationsQuerySchema,
  patchAuthorizationSchema,
} from '../../validation/schemas.js';
import { computeSlaDueAt, routeToQueue } from '../../services/rulesEngine.js';
import { logResourceAudit } from '../../services/auditService.js';
import { dispatchWebhook } from '../../webhooks/dispatcher.js';
import { enqueueReviewProcessing } from '../../queues/reviewQueue.js';
import { scheduleSlaCheck } from '../../queues/slaQueue.js';
import { reviewsSubRouter } from './reviews.js';
import { appealsSubRouter } from './appeals.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

export const authorizationsRouter = Router();

function mapAuthResponse(row: {
  id: string;
  externalId: string | null;
  status: AuthorizationStatus;
  patientId: string;
  providerId: string;
  facilityId: string | null;
  requestType: unknown;
  serviceType: unknown;
  requestedProcedures: unknown;
  diagnosisCodes: string[];
  admissionDate: Date | null;
  dischargeDate: Date | null;
  urgency: unknown;
  clinicalNotesEnc: string | null;
  supportingDocuments: unknown;
  createdAt: Date;
  updatedAt: Date;
  submittedAt: Date | null;
  slaDueAt: Date | null;
  reviewerQueue: unknown;
}) {
  let clinicalNotes: string | undefined;
  if (row.clinicalNotesEnc) {
    try {
      clinicalNotes = decryptField(row.clinicalNotesEnc);
    } catch {
      clinicalNotes = undefined;
    }
  }
  return {
    id: row.id,
    externalId: row.externalId,
    status: row.status,
    patientId: row.patientId,
    providerId: row.providerId,
    facilityId: row.facilityId,
    requestType: row.requestType,
    serviceType: row.serviceType,
    requestedProcedures: row.requestedProcedures,
    diagnosisCodes: row.diagnosisCodes,
    admissionDate: row.admissionDate,
    dischargeDate: row.dischargeDate,
    urgency: row.urgency,
    clinicalNotes,
    supportingDocuments: row.supportingDocuments,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    submittedAt: row.submittedAt,
    slaDueAt: row.slaDueAt,
    reviewerQueue: row.reviewerQueue,
  };
}

const terminal = new Set<AuthorizationStatus>([
  AuthorizationStatus.APPROVED,
  AuthorizationStatus.DENIED,
  AuthorizationStatus.CANCELLED,
  AuthorizationStatus.EXPIRED,
  AuthorizationStatus.PARTIAL_APPROVAL,
  AuthorizationStatus.REFERRED_TO_PHYSICIAN,
]);

authorizationsRouter.post('/', validateBody(createAuthorizationSchema), async (req, res) => {
  const platformId = req.platform!.id;
  const body = req.body as {
    externalId?: string;
    patientId: string;
    providerId: string;
    facilityId?: string;
    requestType: import('@prisma/client').RequestType;
    serviceType: import('@prisma/client').ServiceType;
    requestedProcedures: { code: string; description?: string; quantity?: number }[];
    diagnosisCodes: string[];
    admissionDate?: string;
    dischargeDate?: string;
    urgency: import('@prisma/client').Urgency;
    clinicalNotes?: string;
    supportingDocuments?: object[];
    submit?: boolean;
  };

  const submitted = body.submit === true;
  const clinicalNotesEnc = body.clinicalNotes ? encryptField(body.clinicalNotes) : null;
  const submittedAt = submitted ? new Date() : null;
  const slaDueAt = submitted ? computeSlaDueAt(submittedAt!, body.urgency) : null;
  const queue = routeToQueue(body.serviceType);

  const row = await prisma.authorizationRequest.create({
    data: {
      platformId,
      externalId: body.externalId,
      status: submitted ? 'SUBMITTED' : 'DRAFT',
      patientId: body.patientId,
      providerId: body.providerId,
      facilityId: body.facilityId,
      requestType: body.requestType,
      serviceType: body.serviceType,
      requestedProcedures: body.requestedProcedures,
      diagnosisCodes: body.diagnosisCodes,
      admissionDate: body.admissionDate ? new Date(body.admissionDate) : null,
      dischargeDate: body.dischargeDate ? new Date(body.dischargeDate) : null,
      urgency: body.urgency,
      clinicalNotesEnc,
      supportingDocuments: (body.supportingDocuments ?? []) as object[],
      submittedAt,
      slaDueAt,
      reviewerQueue: queue,
    },
  });

  await logResourceAudit(req, {
    authorizationRequestId: row.id,
    action: 'authorization.create',
    resource: 'AuthorizationRequest',
    newState: { id: row.id, status: row.status },
  });

  const platform = req.platform!;
  if (submitted) {
    await dispatchWebhook(platform, {
      event: 'request.submitted',
      timestamp: new Date().toISOString(),
      data: { authorizationId: row.id, externalId: row.externalId },
    });
    await enqueueReviewProcessing(row.id);
    await scheduleSlaCheck(row.id, 60_000);
  }

  res.status(201).json(mapAuthResponse(row));
});

authorizationsRouter.get('/', validateQuery(listAuthorizationsQuerySchema), async (req, res) => {
  const q = req.validatedQuery as {
    status?: AuthorizationStatus;
    requestType?: RequestType;
    serviceType?: ServiceType;
    from?: string;
    to?: string;
    limit?: number;
    cursor?: string;
  };
  const take = q.limit ?? 25;
  const rows = await prisma.authorizationRequest.findMany({
    where: {
      platformId: req.platform!.id,
      status: q.status,
      requestType: q.requestType as RequestType | undefined,
      serviceType: q.serviceType as ServiceType | undefined,
      createdAt: {
        gte: q.from ? new Date(q.from) : undefined,
        lte: q.to ? new Date(q.to) : undefined,
      },
    },
    orderBy: { createdAt: 'desc' },
    take: take + 1,
    cursor: q.cursor ? { id: q.cursor } : undefined,
    skip: q.cursor ? 1 : 0,
  });
  let nextCursor: string | undefined;
  if (rows.length > take) {
    const last = rows.pop();
    nextCursor = last?.id;
  }
  res.json({ data: rows.map(mapAuthResponse), nextCursor });
});

authorizationsRouter.get('/:id', async (req, res) => {
  const row = await prisma.authorizationRequest.findFirst({
    where: { id: req.params.id, platformId: req.platform!.id },
    include: {
      reviews: {
        orderBy: { createdAt: 'desc' },
      },
      appeals: { orderBy: { submittedAt: 'desc' } },
    },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });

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
    ...mapAuthResponse(row),
    reviews,
    appeals: row.appeals,
  });
});

authorizationsRouter.patch('/:id', validateBody(patchAuthorizationSchema), async (req, res) => {
  const existing = await prisma.authorizationRequest.findFirst({
    where: { id: req.params.id, platformId: req.platform!.id },
  });
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (!['DRAFT', 'PENDED'].includes(existing.status)) {
    return res.status(409).json({ error: 'Updates only allowed in DRAFT or PENDED' });
  }

  const body = req.body as {
    clinicalNotes?: string;
    requestedProcedures?: object[];
    diagnosisCodes?: string[];
    admissionDate?: string | null;
    dischargeDate?: string | null;
    urgency?: import('@prisma/client').Urgency;
  };
  const clinicalNotesEnc =
    body.clinicalNotes !== undefined
      ? body.clinicalNotes
        ? encryptField(body.clinicalNotes)
        : null
      : undefined;

  const row = await prisma.authorizationRequest.update({
    where: { id: existing.id },
    data: {
      clinicalNotesEnc: clinicalNotesEnc ?? undefined,
      requestedProcedures: body.requestedProcedures ?? undefined,
      diagnosisCodes: body.diagnosisCodes ?? undefined,
      admissionDate:
        body.admissionDate === undefined
          ? undefined
          : body.admissionDate
            ? new Date(body.admissionDate)
            : null,
      dischargeDate:
        body.dischargeDate === undefined
          ? undefined
          : body.dischargeDate
            ? new Date(body.dischargeDate)
            : null,
      urgency: body.urgency ?? undefined,
    },
  });

  await logResourceAudit(req, {
    authorizationRequestId: row.id,
    action: 'authorization.patch',
    resource: 'AuthorizationRequest',
    previousState: { status: existing.status },
    newState: { status: row.status },
  });

  res.json(mapAuthResponse(row));
});

authorizationsRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.authorizationRequest.findFirst({
    where: { id: req.params.id, platformId: req.platform!.id },
  });
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (terminal.has(existing.status)) {
    return res.status(409).json({ error: 'Cannot cancel a decided request' });
  }

  const row = await prisma.authorizationRequest.update({
    where: { id: existing.id },
    data: { status: 'CANCELLED' },
  });
  await logResourceAudit(req, {
    authorizationRequestId: row.id,
    action: 'authorization.cancel',
    resource: 'AuthorizationRequest',
    previousState: { status: existing.status },
    newState: { status: row.status },
  });
  res.json(mapAuthResponse(row));
});

authorizationsRouter.post('/:id/documents', upload.single('file'), async (req, res) => {
  const existing = await prisma.authorizationRequest.findFirst({
    where: { id: req.params.id, platformId: req.platform!.id },
  });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const file = req.file;
  if (!file) return res.status(400).json({ error: 'file required (multipart field: file)' });

  const docs = (existing.supportingDocuments as unknown[]) ?? [];
  docs.push({
    id: randomUUID(),
    filename: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    dataBase64: file.buffer.toString('base64'),
    uploadedAt: new Date().toISOString(),
  });

  const row = await prisma.authorizationRequest.update({
    where: { id: existing.id },
    data: { supportingDocuments: docs as object[] },
  });
  await logResourceAudit(req, {
    authorizationRequestId: row.id,
    action: 'authorization.attach_document',
    resource: 'AuthorizationRequest',
  });
  res.status(201).json(mapAuthResponse(row));
});

authorizationsRouter.get('/:id/status', async (req, res) => {
  const row = await prisma.authorizationRequest.findFirst({
    where: { id: req.params.id, platformId: req.platform!.id },
    select: { id: true, status: true, submittedAt: true, slaDueAt: true, updatedAt: true },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json({
    id: row.id,
    status: row.status,
    submittedAt: row.submittedAt,
    slaDueAt: row.slaDueAt,
    updatedAt: row.updatedAt,
  });
});

authorizationsRouter.use('/:authorizationId/reviews', reviewsSubRouter);
authorizationsRouter.use('/:authorizationId/appeals', appealsSubRouter);
