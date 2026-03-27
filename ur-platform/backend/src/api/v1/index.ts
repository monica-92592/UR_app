import { Router } from 'express';
import { apiKeyAuth } from '../../middleware/apiKeyAuth.js';
import { createPlatformRateLimiter } from '../../middleware/rateLimit.js';
import { apiUsageLogger } from '../../middleware/apiUsage.js';
import { authRouter } from './auth.js';
import { authorizationsRouter } from './authorizations.js';
import { referenceRouter } from './reference.js';
import { reviewsTopRouter } from './reviews.js';
import { appealsTopRouter } from './appeals.js';
import { platformsAdminRouter } from './platforms.js';
import { internalRouter } from './internal.js';

export function buildV1Router() {
  const v1 = Router();

  v1.use('/auth', authRouter);

  const integration = Router();
  const rateLimit = createPlatformRateLimiter();
  integration.use(apiKeyAuth);
  integration.use(rateLimit);
  integration.use(apiUsageLogger());

  integration.use('/authorizations', authorizationsRouter);
  integration.use('/reviews', reviewsTopRouter);
  integration.use('/appeals', appealsTopRouter);
  integration.use('/', referenceRouter);

  v1.use(integration);

  v1.use('/platforms', platformsAdminRouter);
  v1.use('/internal', internalRouter);

  return v1;
}
