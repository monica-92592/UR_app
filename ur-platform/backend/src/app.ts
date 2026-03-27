import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { applySecurity } from './middleware/security.js';
import { buildV1Router } from './api/v1/index.js';
import { maskForLog } from './lib/mask.js';

const swaggerOptions: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Utilization Review Platform API',
      version: '1.0.0',
      description:
        'API-first UR service. External integration uses `X-API-Key`. Internal dashboard uses `Bearer` JWT from `/api/v1/auth/login`.',
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
        BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ ApiKeyAuth: [] }],
  },
  apis: ['./src/app.ts', './dist/app.js'],
};

export function createApp() {
  const app = express();
  applySecurity(app);

  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim());
  app.use(cors({ origin: origins, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  morgan.token('masked-url', (req) => maskForLog(req.url ?? ''));
  app.use(morgan(':method :masked-url :status :res[content-length] - :response-time ms'));

  const spec = swaggerJsdoc(swaggerOptions);
  app.get('/openapi.json', (_req, res) => {
    res.json(spec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec));

  /**
   * @openapi
   * /health:
   *   get:
   *     summary: Health check
   *     security: []
   *     responses:
   *       200:
   *         description: OK
   */
  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/v1', buildV1Router());

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

  return app;
}
