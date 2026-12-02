import { Request, Response } from 'express';
import { medicineService } from './medicine.service';
import {
  createMedicineSchema,
  generateDosesSchema,
  syncSchedulesSchema,
  updateMedicineSchema,
  updateScheduleSchema,
  confirmImageSchema,
} from './medicine.types';

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0];
  return val || '';
}

export class MedicineController {
  async create(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const input = createMedicineSchema.parse(req.body);
    const result = await medicineService.createMedicine(patientId, req.user!.userId, input);

    res.status(201).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async listByPatient(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const medicines = await medicineService.listMedicines(patientId);

    res.status(200).json({
      data: medicines,
      correlationId: req.correlationId,
    });
  }

  async getById(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const medicine = await medicineService.getMedicineById(medicineId);

    res.status(200).json({
      data: medicine,
      correlationId: req.correlationId,
    });
  }

  async update(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const input = updateMedicineSchema.parse(req.body);
    const updated = await medicineService.updateMedicine(medicineId, req.user!.userId, input);

    res.status(200).json({
      data: updated,
      correlationId: req.correlationId,
    });
  }

  async discontinue(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const result = await medicineService.discontinueMedicine(medicineId, req.user!.userId);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async updateSchedule(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const scheduleId = getParam(req.params.scheduleId);
    const input = updateScheduleSchema.parse(req.body);
    const result = await medicineService.updateSchedule(
      medicineId,
      scheduleId,
      req.user!.userId,
      input
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async syncSchedules(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const input = syncSchedulesSchema.parse(req.body);
    const result = await medicineService.syncSchedules(
      medicineId,
      req.user!.userId,
      input
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async generateDoses(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const input = generateDosesSchema.parse(req.body || {});
    const result = await medicineService.generateDosesForPatient(
      patientId,
      req.user!.userId,
      input.daysAhead
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getUploadSignature(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const signatureData = await medicineService.generateImageUploadSignature(medicineId, req.user!.userId);

    res.status(200).json({
      data: signatureData,
      correlationId: req.correlationId,
    });
  }

  async confirmImage(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const input = confirmImageSchema.parse(req.body);
    const updated = await medicineService.confirmImageUpload(medicineId, req.user!.userId, input.publicId);

    res.status(200).json({
      data: updated,
      correlationId: req.correlationId,
    });
  }

  async deleteImage(req: Request, res: Response): Promise<void> {
    const medicineId = getParam(req.params.id || req.params.medicineId);
    const result = await medicineService.deleteMedicineImage(medicineId, req.user!.userId);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }
}

export const medicineController = new MedicineController();
