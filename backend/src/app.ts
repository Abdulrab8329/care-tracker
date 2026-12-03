import express, { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env';
import { correlationId } from './middleware/correlationId';
import { requestLogger } from './middleware/requestLogger';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';
import { healthRouter } from './routes/health';
import { legalRoutes } from './routes/legal.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { authController } from './modules/auth/auth.controller';
import { authenticateToken } from './middleware/authenticateToken';
import { asyncHandler } from './middleware/asyncHandler';
import { patientRoutes } from './modules/patient/patient.routes';
import {
  directMedicinesRouter,
  patientMedicinesRouter,
} from './modules/medicine/medicine.routes';
import {
  directDosesRouter,
  patientDosesRouter,
} from './modules/dose/dose.routes';
import { checkMissedDosesHandler } from './modules/dose/doseCron.controller';
import {
  directInvitationsRouter,
  patientInvitationsRouter,
} from './modules/invitation/invitation.routes';

export function createApp(): Express {
  const app = express();

  // Trust first proxy (Vercel edge router / reverse proxy)
  app.set('trust proxy', 1);

  // Security Headers
  app.use(helmet());

  // CORS Configuration
  const isWildcard = env.CORS_ORIGIN === '*';
  app.use(
    cors({
      origin: isWildcard
        ? '*'
        : env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: !isWildcard,
    })
  );

  // Correlation ID (X-Request-ID)
  app.use(correlationId);

  // Body Parsing with payload size limit
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // HTTP Request Logging with latency and correlation ID
  app.use(requestLogger);

  // Root & Health Check Routes
  app.get('/', (_req, res) => {
    res.status(200).json({
      name: 'CareTracker API',
      status: 'ok',
      version: '1.0.0',
      health: '/v1/health',
    });
  });
  app.use('/health', healthRouter);
  app.use('/', legalRoutes);
  app.use('/v1', healthRouter);
  app.use('/v1/auth', authRoutes);
  app.patch(
    '/v1/users/me',
    authenticateToken,
    asyncHandler((req, res) => authController.updateProfile(req, res))
  );
  app.delete(
    '/v1/users/me',
    authenticateToken,
    asyncHandler((req, res) => authController.deleteAccount(req, res))
  );
  app.post(
    '/v1/users/fcm-token',
    authenticateToken,
    asyncHandler((req, res) => authController.registerFcmToken(req, res))
  );
  app.delete(
    '/v1/users/fcm-token',
    authenticateToken,
    asyncHandler((req, res) => authController.removeFcmToken(req, res))
  );
  app.use('/v1/patients', patientRoutes);
  app.use('/v1/patients/:patientId/medicines', patientMedicinesRouter);
  app.use('/v1/medicines', directMedicinesRouter);
  app.use('/v1/patients/:patientId/doses', patientDosesRouter);
  app.use('/v1/doses', directDosesRouter);
  app.get('/v1/cron/check-missed-doses', asyncHandler(checkMissedDosesHandler));
  app.post('/v1/cron/check-missed-doses', asyncHandler(checkMissedDosesHandler));
  app.use('/v1/invitations', directInvitationsRouter);
  app.use('/v1/invites', directInvitationsRouter);
  app.use('/v1/patients/:id/invitations', patientInvitationsRouter);

  // 404 Route Handler
  app.use(notFoundHandler);

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
}

export const app = createApp();
