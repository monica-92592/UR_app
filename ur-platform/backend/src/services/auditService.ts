import { prisma } from '../lib/prisma.js';
import type { Request } from 'express';

export async function logResourceAudit(req: Request, params: {
  authorizationRequestId?: string;
  action: string;
  resource: string;
  previousState?: object;
  newState?: object;
}) {
  const actorType = req.user ? 'USER' : req.platform ? 'PLATFORM_API' : 'SYSTEM';
  const actorId = req.user?.id ?? req.platform?.id;
  await prisma.auditLog.create({
    data: {
      authorizationRequestId: params.authorizationRequestId,
      actorType,
      actorId,
      action: params.action,
      resource: params.resource,
      previousState: params.previousState,
      newState: params.newState,
      ipAddress: req.ip,
      userAgent: req.header('user-agent')?.slice(0, 512),
    },
  });
}
