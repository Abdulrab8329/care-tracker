import { Request, Response } from 'express';
import { authService } from './auth.service';
import {
  fcmTokenSchema,
  googleLoginSchema,
  logoutSchema,
  refreshTokenSchema,
  requestOtpSchema,
  verifyOtpSchema,
  updateProfileSchema,
} from './auth.types';
import { registerWithInviteSchema } from '../invitation/invitation.schema';

export class AuthController {
  async requestOtp(req: Request, res: Response): Promise<void> {
    const input = requestOtpSchema.parse(req.body);
    const result = await authService.requestOtp(input.phoneE164, req.ip);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async verifyOtp(req: Request, res: Response): Promise<void> {
    const input = verifyOtpSchema.parse(req.body);
    const result = await authService.verifyOtp(input.phoneE164, input.code, input.deviceId);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async googleLogin(req: Request, res: Response): Promise<void> {
    const input = googleLoginSchema.parse(req.body);
    const result = await authService.loginWithGoogle(input.idToken, input.deviceId, input.fcmToken);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async refresh(req: Request, res: Response): Promise<void> {
    const input = refreshTokenSchema.parse(req.body);
    const tokens = await authService.refreshSession(input.refreshToken, input.deviceId);

    res.status(200).json({
      data: tokens,
      correlationId: req.correlationId,
    });
  }

  async logout(req: Request, res: Response): Promise<void> {
    const input = logoutSchema.parse(req.body);
    const result = await authService.logout(input.refreshToken, input.fcmToken);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async registerFcmToken(req: Request, res: Response): Promise<void> {
    const input = fcmTokenSchema.parse(req.body);
    const result = await authService.registerFcmToken(req.user!.userId, input.fcmToken);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async removeFcmToken(req: Request, res: Response): Promise<void> {
    const input = fcmTokenSchema.parse(req.body);
    const result = await authService.removeFcmToken(req.user!.userId, input.fcmToken);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async getMe(req: Request, res: Response): Promise<void> {
    const user = await authService.getMe(req.user!.userId);

    res.status(200).json({
      data: user,
      correlationId: req.correlationId,
    });
  }

  async updateProfile(req: Request, res: Response): Promise<void> {
    const input = updateProfileSchema.parse(req.body);
    const user = await authService.updateProfile(req.user!.userId, input);

    res.status(200).json({
      data: user,
      correlationId: req.correlationId,
    });
  }

  async deleteAccount(req: Request, res: Response): Promise<void> {
    const result = await authService.deleteAccount(req.user!.userId);

    res.status(200).json({
      data: result,
      correlationId: req.correlationId,
    });
  }

  async registerWithInvite(req: Request, res: Response): Promise<void> {
    const input = registerWithInviteSchema.parse(req.body);
    const result = await authService.registerWithInvite(input);

    res.status(201).json({
      data: result,
      correlationId: req.correlationId,
    });
  }
}

export const authController = new AuthController();
