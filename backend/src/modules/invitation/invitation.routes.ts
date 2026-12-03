import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateToken } from '../../middleware/authenticateToken';
import { requirePatientAccess } from '../patient/patient.guard';
import { invitationController } from './invitation.controller';

const router = Router();

// Rate limiter for public validation: max 10 requests per 15 minutes per IP
const validateRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many invitation validation attempts. Please wait before trying again.',
    },
  },
});

// 1. Public Pre-Flight Validation
router.post(
  '/validate',
  validateRateLimiter,
  asyncHandler((req, res) => invitationController.validate(req, res))
);

// 2. Pending invitations matching logged-in user's Gmail
router.get(
  '/pending',
  authenticateToken,
  asyncHandler((req, res) => invitationController.listPendingForMe(req, res))
);

// 3. Existing Authenticated User Account Linking via Invitation Code or inviteId
router.post(
  '/accept',
  authenticateToken,
  asyncHandler((req, res) => invitationController.accept(req, res))
);

export const directInvitationsRouter = router;

// Nested router for patient-scoped invitations: /v1/patients/:id/invitations
const patientRouter = Router({ mergeParams: true });

patientRouter.use(authenticateToken);

patientRouter.post(
  '/',
  requirePatientAccess('id'),
  asyncHandler((req, res) => invitationController.create(req, res))
);

patientRouter.get(
  '/',
  requirePatientAccess('id'),
  asyncHandler((req, res) => invitationController.list(req, res))
);

patientRouter.delete(
  '/:invitationId',
  requirePatientAccess('id'),
  asyncHandler((req, res) => invitationController.revoke(req, res))
);

export const patientInvitationsRouter = patientRouter;
