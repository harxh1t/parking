import express, { type Express, type Request } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { openApiSpec } from './config/openapi.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { vehiclesRouter } from './modules/vehicles/vehicles.routes.js';
import { lotsRouter } from './modules/lots/lots.routes.js';
import { bookingsRouter } from './modules/bookings/bookings.routes.js';
import { paymentsRouter } from './modules/payments/payments.routes.js';
import { gateRouter } from './modules/gate/gate.routes.js';
import { waitlistRouter } from './modules/waitlist/waitlist.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { sendSuccess } from './utils/response.js';

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(cookieParser());
  app.use(pinoHttp({ logger }));

  app.get('/api/v1/health', (_req, res) => {
    sendSuccess(res, { status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/vehicles', vehiclesRouter);
  app.use('/api/v1/lots', lotsRouter);
  app.use('/api/v1/bookings', bookingsRouter);
  app.use('/api/v1/payments', paymentsRouter);
  app.use('/api/v1/gate', gateRouter);
  app.use('/api/v1/waitlist', waitlistRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/analytics', analyticsRouter);

  app.use(errorHandler);

  return app;
}
