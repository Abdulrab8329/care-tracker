import { CaretakerStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../prisma/client';

/**
 * Authorization Guard:
 * Ensures the authenticated user is either the creator of the patient
 * or an ACTIVE caretaker for the patient.
 */
export function requirePatientAccess(paramName: string = 'id') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
          correlationId: req.correlationId,
        },
      });
      return;
    }

    const rawId = req.params[paramName] || req.params.id || req.params.patientId;
    const patientId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!patientId) {
      res.status(400).json({
        error: {
          code: 'INVALID_PATIENT_ID',
          message: 'Patient ID is required in route parameter',
          correlationId: req.correlationId,
        },
      });
      return;
    }

    try {
      const patient = await prisma.patient.findFirst({
        where: {
          id: patientId,
          deletedAt: null,
        },
        include: {
          caretakers: {
            where: {
              status: CaretakerStatus.ACTIVE,
              userId,
            },
          },
        },
      });

      if (!patient) {
        res.status(404).json({
          error: {
            code: 'PATIENT_NOT_FOUND',
            message: 'Patient profile not found or has been deleted',
            correlationId: req.correlationId,
          },
        });
        return;
      }

      const isCreator = patient.createdByUserId === userId;
      const isActiveCaretaker = patient.caretakers.length > 0;

      if (!isCreator && !isActiveCaretaker) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have permission to access or modify this patient profile',
            correlationId: req.correlationId,
          },
        });
        return;
      }

      const { caretakers, ...patientModel } = patient;
      req.patient = patientModel;
      next();
    } catch (err: any) {
      next(err);
    }
  };
}
