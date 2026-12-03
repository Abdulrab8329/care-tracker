import { Request, Response } from 'express';
import { invitationService } from './invitation.service';
import {
  createInvitationSchema,
  validateInvitationSchema,
  acceptInvitationSchema,
} from './invitation.schema';

function getParam(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0];
  if (!param) throw new Error('Missing route parameter');
  return param;
}

export class InvitationController {
  /**
   * Caretaker generates a new invitation code for a patient
   */
  async create(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const input = createInvitationSchema.parse(req.body);
    const result = await invitationService.createInvitation(
      patientId,
      req.user!.userId,
      input
    );

    res.status(201).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  /**
   * List pending invitations for a patient
   */
  async list(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const invitations = await invitationService.listPendingInvitations(
      patientId,
      req.user!.userId
    );

    res.status(200).json({
      data: invitations,
      correlationId: req.correlationId,
    });
  }

  /**
   * Revoke an unconsumed invitation code
   */
  async revoke(req: Request, res: Response): Promise<void> {
    const patientId = getParam(req.params.patientId || req.params.id);
    const invitationId = getParam(req.params.invitationId);
    const result = await invitationService.revokeInvitation(
      patientId,
      req.user!.userId,
      invitationId
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  /**
   * Public pre-flight code validation
   */
  async validate(req: Request, res: Response): Promise<void> {
    const input = validateInvitationSchema.parse(req.body);
    const result = await invitationService.validateInvitation(input.code);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async listPendingForMe(req: Request, res: Response): Promise<void> {
    const invites = await invitationService.listPendingForEmail(req.user!.email);
    res.status(200).json({
      data: invites,
      correlationId: req.correlationId,
    });
  }

  /**
   * Existing user connects a patient profile via invitation code or inviteId
   */
  async accept(req: Request, res: Response): Promise<void> {
    const input = acceptInvitationSchema.parse(req.body);
    const result = await invitationService.acceptInvitation(
      req.user!.userId,
      req.user!.phoneE164 ?? '',
      input,
      req.user!.email
    );

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }
}

export const invitationController = new InvitationController();
