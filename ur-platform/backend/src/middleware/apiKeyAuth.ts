import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';

/**
 * Resolves platform from X-API-Key. Key format: ur_live_<random>
 * Stored value is bcrypt hash of the full key string.
 */
export async function apiKeyAuth(req: Request, res: Response, next: NextFunction) {
  const key = req.header('x-api-key');
  if (!key || !key.startsWith('ur_live_')) {
    return res.status(401).json({ error: 'Missing or invalid X-API-Key' });
  }

  const candidates = await prisma.platform.findMany({
    select: { id: true, apiKeyHash: true, name: true, allowedScopes: true, rateLimitPerHour: true },
  });

  let matched: (typeof candidates)[0] | null = null;
  for (const p of candidates) {
    const ok = await bcrypt.compare(key, p.apiKeyHash);
    if (ok) {
      matched = p;
      break;
    }
  }

  if (!matched) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  const platform = await prisma.platform.findUnique({ where: { id: matched.id } });
  if (!platform) return res.status(401).json({ error: 'Invalid API key' });

  req.platform = platform;
  next();
}
