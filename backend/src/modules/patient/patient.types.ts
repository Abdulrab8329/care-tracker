import { CaretakerRelation, CaretakerStatus } from '@prisma/client';
import { z } from 'zod';
import { E164_REGEX } from '../auth/auth.types';

// Valid Hex Color Regex (#RRGGBB or #RGB)
export const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export const createPatientSchema = z.object({
  name: z.string().trim().min(1, 'Patient name is required').max(100, 'Name cannot exceed 100 characters'),
  birthYear: z
    .number()
    .int()
    .min(1900, 'Birth year must be 1900 or later')
    .max(new Date().getFullYear(), 'Birth year cannot be in the future')
    .optional(),
  colour: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'Colour must be a valid hex code (e.g. #2563EB)')
    .default('#2563EB'),
  timezone: z.string().trim().min(1, 'Timezone is required').default('Asia/Kolkata'),
  creatorRelation: z.nativeEnum(CaretakerRelation).default(CaretakerRelation.SELF),
  deviceId: z.string().trim().optional(),
});

export const updatePatientSchema = z.object({
  name: z.string().trim().min(1, 'Patient name is required').max(100).optional(),
  birthYear: z
    .number()
    .int()
    .min(1900)
    .max(new Date().getFullYear())
    .optional(),
  colour: z.string().trim().regex(HEX_COLOR_REGEX).optional(),
  timezone: z.string().trim().min(1).optional(),
});

export const inviteCaretakerSchema = z.object({
  invitedPhone: z
    .string()
    .trim()
    .regex(E164_REGEX, 'Invited phone must be a valid E.164 formatted number (e.g. +919876543210)'),
  relation: z.nativeEnum(CaretakerRelation).default(CaretakerRelation.OTHER),
});

export const acceptInvitationSchema = z.object({
  invitationId: z.string().uuid('Invalid invitation ID format'),
});

export const updateDeviceAlarmSchema = z.object({
  deviceId: z.string().trim().min(1, 'Device ID is required'),
  alarmsEnabled: z.boolean(),
});

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type InviteCaretakerInput = z.infer<typeof inviteCaretakerSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export type UpdateDeviceAlarmInput = z.infer<typeof updateDeviceAlarmSchema>;

export interface PatientSummary {
  id: string;
  name: string;
  birthYear: number | null;
  colour: string;
  timezone: string;
  createdByUserId: string;
  createdAt: Date;
  activeMedicinesCount: number;
  caretakersCount: number;
  userRelation: CaretakerRelation | null;
}

export interface CaretakerSummary {
  id: string;
  patientId: string;
  userId: string | null;
  userName: string | null;
  phone: string;
  relation: CaretakerRelation;
  status: CaretakerStatus;
  createdAt: Date;
}
