import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { ServiceType } from '@prisma/client';

export const referenceRouter = Router();

referenceRouter.get('/criteria-sets', (_req, res) => {
  res.json({
    data: [
      { id: 'MCG', label: 'MCG (Milliman Care Guidelines)', versions: ['2025.1'] },
      { id: 'INTERQUAL', label: 'InterQual', versions: ['2025.1'] },
      { id: 'CUSTOM', label: 'Tenant-specific', versions: ['1'] },
    ],
  });
});

referenceRouter.get('/service-types', (_req, res) => {
  res.json({
    data: Object.values(ServiceType).map((code) => ({ code, description: code })),
  });
});

referenceRouter.get('/denial-reasons', async (_req, res) => {
  const rows = await prisma.denialReason.findMany({ where: { active: true }, orderBy: { code: 'asc' } });
  res.json({ data: rows });
});
