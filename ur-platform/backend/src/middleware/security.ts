import helmet from 'helmet';
import type { Express } from 'express';

export function applySecurity(app: Express) {
  app.use(helmet());
  app.disable('x-powered-by');
}
