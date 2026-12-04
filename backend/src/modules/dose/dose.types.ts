import { DoseStatus } from '@prisma/client';
import { z } from 'zod';
import { CALENDAR_DATE_REGEX } from '../medicine/medicine.types';

export const takeDoseSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const skipDoseSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const snoozeDoseSchema = z.object({
  snoozeMinutes: z.number().int().min(5).max(180).default(15),
});

export const bulkConfirmDosesSchema = z.object({
  doseIds: z.array(z.string().uuid()).min(1, 'At least one dose ID is required'),
  action: z.enum(['TAKEN', 'SKIPPED']),
  note: z.string().trim().max(300).optional(),
});

export const todayDosesQuerySchema = z.object({
  date: z.string().regex(CALENDAR_DATE_REGEX, 'Date must be in YYYY-MM-DD format').optional(),
});

export const historyDosesQuerySchema = z.object({
  startDate: z.string().regex(CALENDAR_DATE_REGEX).optional(),
  endDate: z.string().regex(CALENDAR_DATE_REGEX).optional(),
  medicineId: z.string().uuid().optional(),
  status: z.nativeEnum(DoseStatus).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const adherenceQuerySchema = z.object({
  windowDays: z.coerce.number().int().min(1).max(90).default(7),
});

export const offlineSyncActionItemSchema = z.object({
  eventId: z.string().min(1).max(128),
  doseId: z.string().uuid(),
  action: z.enum(['TAKEN', 'SKIPPED', 'SNOOZED']),
  actionAt: z.string().datetime(),
  timezone: z.string().max(100).optional(),
});

export const syncOfflineActionsSchema = z.object({
  actions: z.array(offlineSyncActionItemSchema).min(1).max(100),
});

export type TakeDoseInput = z.infer<typeof takeDoseSchema>;
export type SkipDoseInput = z.infer<typeof skipDoseSchema>;
export type SnoozeDoseInput = z.infer<typeof snoozeDoseSchema>;
export type BulkConfirmDosesInput = z.infer<typeof bulkConfirmDosesSchema>;
export type TodayDosesQuery = z.infer<typeof todayDosesQuerySchema>;
export type HistoryDosesQuery = z.infer<typeof historyDosesQuerySchema>;
export type AdherenceQuery = z.infer<typeof adherenceQuerySchema>;
export type SyncOfflineActionsInput = z.infer<typeof syncOfflineActionsSchema>;

export interface DoseEventItem {
  id: string;
  patientId: string;
  medicineId: string;
  scheduleId: string;
  scheduledAt: Date;
  status: DoseStatus;
  isLate: boolean;
  snoozedUntil: Date | null;
  actedAt: Date | null;
  markedByUserId: string | null;
  markedByNameSnapshot: string | null;
  medicineNameSnapshot: string;
  medicineStrengthSnapshot: string;
  doseSnapshot: string;
  foodSnapshot: string | null;
  note: string | null;
  createdAt: Date;
  imageUrl?: string | null;
  // Computed presentation fields
  isSnoozed: boolean;
  timeSlot: string; // "Morning", "Afternoon", "Evening", "Night"
}

export interface AdherenceStats {
  windowDays: number;
  startDate: string;
  endDate: string;
  totalScheduled: number;
  takenCount: number;
  takenOnTimeCount: number;
  takenLateCount: number;
  skippedCount: number;
  missedCount: number;
  overallAdherencePercentage: number;
  medicineBreakdown: {
    medicineId: string;
    medicineName: string;
    strength: string;
    totalScheduled: number;
    takenCount: number;
    skippedCount: number;
    adherencePercentage: number;
  }[];
}
