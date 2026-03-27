import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate.js';
import { createAppealSchema, patchAppealDecisionSchema } from '../../validation/schemas.js';
import { logResourceAudit } from '../../services/auditService.js';
import { dispatchWebhook } from '../../webhooks/dispatcher.js';

export const appealsSubRouter = Router({ mergeParams: true });

appealsSubRouter.post('/', validateBody(createAppealSchema), async (req, res) => {
  const authorizationId = String((req.params as { authorizationId: string }).authorizationId);
  const auth = await prisma.authorizationRequest.findFirst({
    where: { id: authorizationId, platformId: req.platform!.id },
    include: { platform: true },
  });
  if (!auth) return res.status(404).json({ error: 'Not found' });

  const body = req.body as { level: 'FIRST' | 'SECOND' | 'EXTERNAL'; submittedBy: string; dueDate?: string };

  const appeal = await prisma.appealRequest.create({
    data: {
      authorizationRequestId: auth.id,
      level: body.level,
      submittedBy: body.submittedBy,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
    },
  });

  await logResourceAudit(req, {
    authorizationRequestId: auth.id,
    action: 'appeal.create',
    resource: 'AppealRequest',
    newState: { appealId: appeal.id },
  });

  if (auth.platform.webhookUrl) {
    await dispatchWebhook(auth.platform, {
      event: 'appeal.filed',
      timestamp: new Date().toISOString(),
      data: { authorizationId: auth.id, appealId: appeal.id, level: body.level },
    });
  }

  res.status(201).json(appeal);
});

appealsSubRouter.get('/', async (req, res) => {
  const authorizationId = String((req.params as { authorizationId: string }).authorizationId);
  const auth = await prisma.authorizationRequest.findFirst({
    where: { id: authorizationId, platformId: req.platform!.id },
  });
  if (!auth) return res.status(404).json({ error: 'Not found' });
  const rows = await prisma.appealRequest.findMany({
    where: { authorizationRequestId: auth.id },
    orderBy: { submittedAt: 'desc' },
  });
  res.json({ data: rows });
});

export const appealsTopRouter = Router();

appealsTopRouter.patch('/:appealId/decision', validateBody(patchAppealDecisionSchema), async (req, res) => {
  const appeal = await prisma.appealRequest.findUnique({ where: { id: req.params.appealId } });
  if (!appeal) return res.status(404).json({ error: 'Not found' });
  const auth = await prisma.authorizationRequest.findFirst({
    where: { id: appeal.authorizationRequestId, platformId: req.platform!.id },
    include: { platform: true },
  });
  if (!auth) return res.status(404).json({ error: 'Not found' });

  const body = req.body as { decision: 'PENDING' | 'UPHELD' | 'OVERTURNED' | 'WITHDRAWN' };

  const updated = await prisma.appealRequest.update({
    where: { id: appeal.id },
    data: { decision: body.decision },
  });

  await logResourceAudit(req, {
    authorizationRequestId: auth.id,
    action: 'appeal.decision',
    resource: 'AppealRequest',
    newState: { appealId: appeal.id, decision: body.decision },
  });

  if (auth.platform.webhookUrl) {
    await dispatchWebhook(auth.platform, {
      event: 'appeal.decided',
      timestamp: new Date().toISOString(),
      data: { authorizationId: auth.id, appealId: appeal.id, decision: body.decision },
    });
  }

  res.json(updated);
});
