import type { Platform, User } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      platform?: Platform;
      user?: User;
      rawBody?: string;
      validatedQuery?: Record<string, unknown>;
    }
  }
}

export {};
