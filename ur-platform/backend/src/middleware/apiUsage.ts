import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';

export function apiUsageLogger() {
  return async (req: Request, res: Response, next: NextFunction) => {
    next();
    res.on('finish', () => {
      if (!req.platform) return;
      void prisma.apiUsageLog
        .create({
          data: {
            platformId: req.platform.id,
            method: req.method,
            path: req.originalUrl.split('?')[0].slice(0, 512),
            statusCode: res.statusCode,
          },
        })
        .catch(() => undefined);
    });
  };
}
