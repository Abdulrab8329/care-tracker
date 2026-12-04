import { Request, Response } from 'express';
import { doseService } from './dose.service';
import {
  adherenceQuerySchema,
  bulkConfirmDosesSchema,
  historyDosesQuerySchema,
  skipDoseSchema,
  snoozeDoseSchema,
  syncOfflineActionsSchema,
  takeDoseSchema,
  todayDosesQuerySchema,
} from './dose.types';

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0];
  return val || '';
}

export class DoseController {
  async take(req: Request, res: Response): Promise<void> {
    const doseId = getParam(req.params.id || req.params.doseId);
    const input = takeDoseSchema.parse(req.body || {});
    const result = await doseService.takeDose(doseId, req.user!.userId, input);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async skip(req: Request, res: Response): Promise<void> {
    const doseId = getParam(req.params.id || req.params.doseId);
    const input = skipDoseSchema.parse(req.body || {});
    const result = await doseService.skipDose(doseId, req.user!.userId, input);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async snooze(req: Request, res: Response): Promise<void> {
    const doseId = getParam(req.params.id || req.params.doseId);
    const input = snoozeDoseSchema.parse(req.body || {});
    const result = await doseService.snoozeDose(doseId, req.user!.userId, input);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async bulkConfirm(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const input = bulkConfirmDosesSchema.parse(req.body);
    const result = await doseService.bulkConfirmDoses(patientId, req.user!.userId, input);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getToday(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const query = todayDosesQuerySchema.parse(req.query);
    const result = await doseService.getTodayDoses(patientId, query.date);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getHistory(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const query = historyDosesQuerySchema.parse(req.query);
    const result = await doseService.getDoseHistory(patientId, query);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getAdherence(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const query = adherenceQuerySchema.parse(req.query);
    const result = await doseService.getAdherenceStats(patientId, query.windowDays);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async syncOfflineActions(req: Request, res: Response): Promise<void> {
    const input = syncOfflineActionsSchema.parse(req.body);
    const result = await doseService.syncOfflineActions(req.user!.userId, input);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }
}

export const doseController = new DoseController();
