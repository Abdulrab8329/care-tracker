import { z } from 'zod';
import { CaretakerRelation } from '@prisma/client';

export const createInvitationSchema = z.object({
  relation: z.nativeEnum(CaretakerRelation).default(CaretakerRelation.OTHER),
  invitedEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please enter a valid Gmail / email address')
    .optional()
    .or(z.literal('')),
  invitedPhone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{1,14}$/, 'Invited phone must be in standard E.164 format (e.g. +919876543210)')
    .optional(),
});

export const validateInvitationSchema = z.object({
  code: z.string().trim().min(4, 'Invitation code is required'),
});

export const registerWithInviteSchema = z.object({
  code: z.string().trim().min(4, 'Invitation code is required'),
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name cannot exceed 100 characters'),
  phoneE164: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{1,14}$/, 'Phone number must be in standard E.164 format (e.g. +919876543210)'),
  deviceId: z.string().trim().max(100).optional(),
});

export const acceptInvitationSchema = z
  .object({
    code: z.string().trim().min(4).optional(),
    inviteId: z.string().uuid().optional(),
    invitationId: z.string().uuid().optional(),
  })
  .refine((data) => data.code || data.inviteId || data.invitationId, {
    message: 'Either invitation code or inviteId must be provided',
  });

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type ValidateInvitationInput = z.infer<typeof validateInvitationSchema>;
export type RegisterWithInviteInput = z.infer<typeof registerWithInviteSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
