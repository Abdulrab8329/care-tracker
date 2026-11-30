import { Request, Response } from 'express';
import { patientService } from './patient.service';
import {
  acceptInvitationSchema,
  createPatientSchema,
  inviteCaretakerSchema,
  updateDeviceAlarmSchema,
  updatePatientSchema,
} from './patient.types';

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0];
  return val || '';
}

export class PatientController {
  async create(req: Request, res: Response): Promise<void> {
    const input = createPatientSchema.parse(req.body);
    const result = await patientService.createPatient(req.user!.userId, input);

    res.status(201).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async list(req: Request, res: Response): Promise<void> {
    const patients = await patientService.listPatients(req.user!.userId);

    res.status(200).json({
      data: patients,
      correlationId: req.correlationId,
    });
  }

  async getById(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const patient = await patientService.getPatientById(patientId, req.user!.userId);

    res.status(200).json({
      data: patient,
      correlationId: req.correlationId,
    });
  }

  async update(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const input = updatePatientSchema.parse(req.body);
    const updated = await patientService.updatePatient(patientId, req.user!.userId, input);

    res.status(200).json({
      data: updated,
      correlationId: req.correlationId,
    });
  }

  async delete(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const result = await patientService.deletePatient(patientId, req.user!.userId);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async inviteCaretaker(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const input = inviteCaretakerSchema.parse(req.body);
    const result = await patientService.inviteCaretaker(patientId, req.user!.userId, input);

    res.status(201).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async listCaretakers(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const caretakers = await patientService.listCaretakers(patientId);

    res.status(200).json({
      data: caretakers,
      correlationId: req.correlationId,
    });
  }

  async acceptInvitation(req: Request, res: Response): Promise<void> {
    const input = acceptInvitationSchema.parse(req.body);
    const result = await patientService.acceptInvitation(
      input.invitationId,
      req.user!.userId,
      req.user!.phoneE164 ?? ''
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async revokeCaretaker(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const caretakerId = getParam(req.params.caretakerId);
    const result = await patientService.revokeCaretaker(
      patientId,
      req.user!.userId,
      caretakerId
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getAlarmSettings(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const deviceId = (req.query.deviceId as string) || 'default-device';
    const settings = await patientService.getDeviceAlarmSettings(patientId, deviceId);

    res.status(200).json({
      data: settings,
      correlationId: req.correlationId,
    });
  }

  async updateAlarmSettings(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.id);
    const input = updateDeviceAlarmSchema.parse(req.body);
    const settings = await patientService.updateDeviceAlarmSettings(
      patientId,
      input.deviceId,
      input.alarmsEnabled
    );

    res.status(200).json({
      data: settings,
      correlationId: req.correlationId,
    });
  }
}

export const patientController = new PatientController();
