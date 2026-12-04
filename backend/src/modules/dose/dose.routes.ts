import { NextFunction, Request, Response, Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateToken } from '../../middleware/authenticateToken';
import { prisma } from '../../prisma/client';
import { requirePatientAccess } from '../patient/patient.guard';
import { doseController } from './dose.controller';

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0];
  return val || '';
}

/**
 * Authorization Guard:
 * Resolves dose -> patient and validates caller has active caretaker access
 */
async function requireDoseAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  const doseId = getParam(req.params.id || req.params.doseId);
  if (!doseId) {
    res.status(400).json({
      error: {
        code: 'INVALID_DOSE_ID',
        message: 'Dose ID is required',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  const dose = await prisma.doseEvent.findUnique({
    where: { id: doseId },
    select: { patientId: true },
  });

  if (!dose) {
    res.status(404).json({
      error: {
        code: 'DOSE_NOT_FOUND',
        message: 'Dose event not found',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  req.params.patientId = dose.patientId;
  return requirePatientAccess('patientId')(req, res, next);
}

// =========================================================================
// 1. Patient-nested Dose Router (/v1/patients/:patientId/doses)
// =========================================================================
export const patientDosesRouter = Router({ mergeParams: true });

patientDosesRouter.use(authenticateToken);

patientDosesRouter.get(
  '/today',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => doseController.getToday(req, res))
);

patientDosesRouter.get(
  '/history',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => doseController.getHistory(req, res))
);

patientDosesRouter.post(
  '/bulk-confirm',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => doseController.bulkConfirm(req, res))
);

patientDosesRouter.get(
  '/adherence',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => doseController.getAdherence(req, res))
);

// =========================================================================
// 2. Direct Dose Action Router (/v1/doses)
// =========================================================================
export const directDosesRouter = Router();

directDosesRouter.use(authenticateToken);

directDosesRouter.post(
  '/sync-offline-actions',
  asyncHandler((req, res) => doseController.syncOfflineActions(req, res))
);

directDosesRouter.post(
  '/:id/take',
  requireDoseAccess,
  asyncHandler((req, res) => doseController.take(req, res))
);

directDosesRouter.post(
  '/:id/skip',
  requireDoseAccess,
  asyncHandler((req, res) => doseController.skip(req, res))
);

directDosesRouter.post(
  '/:id/snooze',
  requireDoseAccess,
  asyncHandler((req, res) => doseController.snooze(req, res))
);
