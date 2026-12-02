import { z } from 'zod';

export interface JwtUserPayload {
  userId: string;
  phoneE164?: string | null;
  email?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // Seconds (e.g., 900 for 15m)
}

export interface IOtpProvider {
  generateOtp(phoneE164: string): Promise<string>;
  sendOtp(phoneE164: string, code: string): Promise<boolean>;
}

// E.164 regex: + followed by 1-15 digits, starting with non-zero
export const E164_REGEX = /^\+[1-9]\d{1,14}$/;

export const requestOtpSchema = z.object({
  phoneE164: z
    .string()
    .trim()
    .regex(E164_REGEX, 'Phone number must be a valid E.164 formatted number (e.g. +919876543210)'),
});

export const verifyOtpSchema = z.object({
  phoneE164: z
    .string()
    .trim()
    .regex(E164_REGEX, 'Phone number must be a valid E.164 formatted number (e.g. +919876543210)'),
  code: z
    .string()
    .trim()
    .length(6, 'OTP must be exactly 6 digits')
    .regex(/^\d{6}$/, 'OTP must contain only digits'),
  deviceId: z.string().trim().optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
  deviceId: z.string().trim().optional(),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
  fcmToken: z.string().trim().optional(),
});

export const fcmTokenSchema = z.object({
  fcmToken: z.string().trim().min(1, 'FCM token is required'),
});

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(100, 'Name must not exceed 100 characters')
      .optional(),
    phoneE164: z
      .string()
      .trim()
      .regex(E164_REGEX, 'Phone number must be a valid E.164 formatted number (e.g. +919876543210)')
      .nullable()
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.phoneE164 !== undefined, {
    message: 'At least one field (name or phoneE164) must be provided',
  });

export const googleLoginSchema = z.object({
  idToken: z.string().min(1, 'Google ID token is required'),
  deviceId: z.string().trim().optional(),
  fcmToken: z.string().trim().optional(),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
