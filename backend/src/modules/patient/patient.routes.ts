import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateToken } from '../../middleware/authenticateToken';
import { patientController } from './patient.controller';
import { invitationController } from '../invitation/invitation.controller';
import { requirePatientAccess } from './patient.guard';

const router = Router();

// All patient endpoints require an active authenticated user session
router.use(authenticateToken);

// 1. Patient Collection Routes
router.post(
  '/',
  asyncHandler((req, res) => patientController.create(req, res))
);

router.get(
  '/',
  asyncHandler((req, res) => patientController.list(req, res))
);

// 2. Caretaker Invitation Acceptance (Accepts via code or legacy invitationId)
router.post(
  '/invitations/accept',
  asyncHandler((req, res) => invitationController.accept(req, res))
);

// 3. Single Patient Profile Routes (Protected by requirePatientAccess)
router.get(
  '/:id',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.getById(req, res))
);

router.put(
  '/:id',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.update(req, res))
);

router.delete(
  '/:id',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.delete(req, res))
);

// 4. Caretaker Collaboration Routes
router.post(
  '/:id/caretakers/invite',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.inviteCaretaker(req, res))
);

router.get(
  '/:id/caretakers',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.listCaretakers(req, res))
);

router.delete(
  '/:id/caretakers/:caretakerId',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.revokeCaretaker(req, res))
);

// 5. Device-Specific Alarm Preference Routes
router.get(
  '/:id/alarm-settings',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.getAlarmSettings(req, res))
);

router.put(
  '/:id/alarm-settings',
  requirePatientAccess('id'),
  asyncHandler((req, res) => patientController.updateAlarmSettings(req, res))
);

export const patientRoutes = router;
