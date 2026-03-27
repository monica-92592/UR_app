import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { maskForLog } from '../lib/mask.js';

export function auditMiddleware(resource: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    const send = res.send;
    res.send = function (body: unknown) {
      void (async () => {
        try {
          const durationMs = Date.now() - start;
          const action = `${req.method} ${req.path}`;
          const actorType = req.user ? 'USER' : req.platform ? 'PLATFORM_API' : 'ANON';
          const actorId = req.user?.id ?? req.platform?.id ?? undefined;
          await prisma.auditLog.create({
            data: {
              authorizationRequestId: undefined,
              actorType,
              actorId,
              action,
              resource,
              metadata: {
                durationMs,
                statusCode: res.statusCode,
                queryMasked: req.query ? maskForLog(JSON.stringify(req.query)) : undefined,
              },
              ipAddress: req.ip,
              userAgent: req.header('user-agent')?.slice(0, 512),
            },
          });
        } catch (e) {
          console.error('audit log failed', e);
        }
      })();
      return send.call(this, body);
    };
    next();
  };
}

export async function auditAuthEvent(req: Request, action: string, meta?: Record<string, unknown>) {
  await prisma.auditLog.create({
    data: {
      actorType: 'USER',
      actorId: undefined,
      action,
      resource: 'auth',
      metadata: meta as object | undefined,
      ipAddress: req.ip,
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 512) || undefined,
    },
  });
}
