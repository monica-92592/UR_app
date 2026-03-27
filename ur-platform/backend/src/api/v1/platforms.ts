import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate.js';
import { createPlatformSchema } from '../../validation/schemas.js';
import { jwtAuth } from '../../middleware/jwtAuth.js';
import { UserRole } from '@prisma/client';

export const platformsAdminRouter = Router();

platformsAdminRouter.use(jwtAuth([UserRole.ADMIN]));

platformsAdminRouter.post('/', validateBody(createPlatformSchema), async (req, res) => {
  const body = req.body as {
    name: string;
    platformType: import('@prisma/client').PlatformType;
    webhookUrl?: string;
    allowedScopes?: string[];
    rateLimitPerHour?: number;
  };

  const apiKey = `ur_live_${randomBytes(24).toString('hex')}`;
  const apiKeyHash = await bcrypt.hash(apiKey, 12);
  const webhookSecret = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');

  const row = await prisma.platform.create({
    data: {
      name: body.name,
      platformType: body.platformType,
      apiKeyHash,
      webhookUrl: body.webhookUrl || null,
      webhookSecret,
      allowedScopes: body.allowedScopes ?? [],
      rateLimitPerHour: body.rateLimitPerHour ?? 1000,
      autoApprovalRules: [
        {
          diagnosisPrefixes: ['Z00'],
          procedurePrefixes: ['99213'],
          requireLowAcuity: true,
        },
      ] as object[],
    },
  });

  res.status(201).json({
    platform: {
      id: row.id,
      name: row.name,
      platformType: row.platformType,
      webhookUrl: row.webhookUrl,
      rateLimitPerHour: row.rateLimitPerHour,
    },
    apiKey,
    webhookSecret,
    warning: 'Store apiKey and webhookSecret securely; the API key cannot be retrieved again.',
  });
});

platformsAdminRouter.get('/:id/usage', async (req, res) => {
  const platform = await prisma.platform.findUnique({ where: { id: req.params.id } });
  if (!platform) return res.status(404).json({ error: 'Not found' });

  const since = new Date();
  since.setDate(since.getDate() - 7);
  const logs = await prisma.apiUsageLog.findMany({
    where: { platformId: platform.id, createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  const byStatus: Record<number, number> = {};
  for (const l of logs) {
    byStatus[l.statusCode] = (byStatus[l.statusCode] ?? 0) + 1;
  }

  res.json({
    platformId: platform.id,
    since: since.toISOString(),
    totalRequests: logs.length,
    byStatus,
    recent: logs.slice(0, 50),
  });
});

platformsAdminRouter.post('/:id/rotate-key', async (req, res) => {
  const platform = await prisma.platform.findUnique({ where: { id: req.params.id } });
  if (!platform) return res.status(404).json({ error: 'Not found' });

  const apiKey = `ur_live_${randomBytes(24).toString('hex')}`;
  const apiKeyHash = await bcrypt.hash(apiKey, 12);
  await prisma.platform.update({
    where: { id: platform.id },
    data: { apiKeyHash },
  });

  res.json({ apiKey, warning: 'Previous API key is now invalid.' });
});
