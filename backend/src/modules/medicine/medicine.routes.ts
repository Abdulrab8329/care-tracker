import { NextFunction, Request, Response, Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateToken } from '../../middleware/authenticateToken';
import { prisma } from '../../prisma/client';
import { requirePatientAccess } from '../patient/patient.guard';
import { medicineController } from './medicine.controller';

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0];
  return val || '';
}

/**
 * Authorization Guard:
 * Resolves medicine -> patient and verifies caller has active caretaker access
 */
async function requireMedicineAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  const medicineId = getParam(req.params.id || req.params.medicineId);
  if (!medicineId) {
    res.status(400).json({
      error: {
        code: 'INVALID_MEDICINE_ID',
        message: 'Medicine ID is required',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  const medicine = await prisma.medicine.findUnique({
    where: { id: medicineId },
    select: { patientId: true },
  });

  if (!medicine) {
    res.status(404).json({
      error: {
        code: 'MEDICINE_NOT_FOUND',
        message: 'Medicine record not found',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  req.params.patientId = medicine.patientId;
  return requirePatientAccess('patientId')(req, res, next);
}

// =========================================================================
// 1. Patient-nested Medicine Router (/v1/patients/:patientId/medicines)
// =========================================================================
export const patientMedicinesRouter = Router({ mergeParams: true });

patientMedicinesRouter.use(authenticateToken);

patientMedicinesRouter.post(
  '/',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => medicineController.create(req, res))
);

patientMedicinesRouter.get(
  '/',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => medicineController.listByPatient(req, res))
);

patientMedicinesRouter.post(
  '/generate-doses',
  requirePatientAccess('patientId'),
  asyncHandler((req, res) => medicineController.generateDoses(req, res))
);

// =========================================================================
// 2. Direct Medicine Resource Router (/v1/medicines)
// =========================================================================
export const directMedicinesRouter = Router();

directMedicinesRouter.use(authenticateToken);

directMedicinesRouter.get(
  '/:id',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.getById(req, res))
);

directMedicinesRouter.put(
  '/:id',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.update(req, res))
);

directMedicinesRouter.delete(
  '/:id',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.discontinue(req, res))
);

directMedicinesRouter.put(
  '/:id/schedules',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.syncSchedules(req, res))
);

directMedicinesRouter.put(
  '/:id/schedules/:scheduleId',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.updateSchedule(req, res))
);

// Cloudinary Image Management Endpoints
directMedicinesRouter.post(
  '/:id/image/upload-signature',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.getUploadSignature(req, res))
);

directMedicinesRouter.post(
  '/:id/image/confirm',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.confirmImage(req, res))
);

directMedicinesRouter.delete(
  '/:id/image',
  requireMedicineAccess,
  asyncHandler((req, res) => medicineController.deleteImage(req, res))
);
