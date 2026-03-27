import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

export function createPlatformRateLimiter() {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max: (req: Request) =>
      req.platform?.rateLimitPerHour ??
      (Number(process.env.DEFAULT_RATE_LIMIT_PER_HOUR) || 1000),
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.platform?.id ?? req.ip ?? 'unknown',
    skip: (req) => !req.platform,
  });
}
