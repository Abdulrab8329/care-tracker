import { FoodInstruction, MedicineStatus, MedicineType, RecurrenceType, ScheduleStatus } from '@prisma/client';
import { z } from 'zod';

export const TIME_OF_DAY_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const scheduleItemSchema = z
  .object({
    recurrenceType: z.nativeEnum(RecurrenceType),
    intervalDays: z
      .number()
      .int()
      .min(1, 'Interval days must be at least 1')
      .optional(),
    selectedWeekdays: z
      .array(z.number().int().min(0, 'Weekday must be 0 (Sun) to 6 (Sat)').max(6))
      .optional(),
    timeOfDay: z
      .string()
      .trim()
      .regex(TIME_OF_DAY_REGEX, 'Time of day must be in HH:mm 24-hour format (e.g. 08:30, 20:00)'),
    doseAmount: z.string().trim().min(1, 'Dose amount is required').default('1 dose'),
    slotLabel: z.string().trim().optional(),
    startDate: z
      .string()
      .trim()
      .regex(CALENDAR_DATE_REGEX, 'Start date must be YYYY-MM-DD calendar date'),
    endDate: z
      .string()
      .trim()
      .regex(CALENDAR_DATE_REGEX, 'End date must be YYYY-MM-DD calendar date')
      .optional(),
    anchorDate: z
      .string()
      .trim()
      .regex(CALENDAR_DATE_REGEX, 'Anchor date must be YYYY-MM-DD calendar date')
      .optional(),
  })
  .refine(
    (data) => {
      if (data.recurrenceType === RecurrenceType.EVERY_N_DAYS) {
        return data.intervalDays !== undefined && data.intervalDays >= 1;
      }
      return true;
    },
    {
      message: 'intervalDays must be provided and >= 1 when recurrenceType is EVERY_N_DAYS',
      path: ['intervalDays'],
    }
  )
  .refine(
    (data) => {
      if (data.recurrenceType === RecurrenceType.SPECIFIC_WEEKDAYS) {
        return Array.isArray(data.selectedWeekdays) && data.selectedWeekdays.length > 0;
      }
      return true;
    },
    {
      message: 'selectedWeekdays must contain at least one weekday when recurrenceType is SPECIFIC_WEEKDAYS',
      path: ['selectedWeekdays'],
    }
  );

export const createMedicineSchema = z.object({
  name: z.string().trim().min(1, 'Medicine name is required').max(150),
  type: z.nativeEnum(MedicineType).default(MedicineType.TABLET),
  strengthText: z.string().trim().min(1, 'Strength is required (e.g. 500mg, 5ml)'),
  foodInstruction: z.nativeEnum(FoodInstruction).default(FoodInstruction.NONE),
  prescribedBy: z.string().trim().optional(),
  clinicName: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  schedules: z.array(scheduleItemSchema).min(1, 'At least one schedule is required'),
});

export const updateMedicineSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  type: z.nativeEnum(MedicineType).optional(),
  strengthText: z.string().trim().min(1).optional(),
  foodInstruction: z.nativeEnum(FoodInstruction).optional(),
  prescribedBy: z.string().trim().optional(),
  clinicName: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const updateScheduleSchema = scheduleItemSchema;

export const syncSchedulesSchema = z.object({
  schedules: z.array(scheduleItemSchema).min(1, 'At least one schedule is required'),
});

export const generateDosesSchema = z.object({
  daysAhead: z.number().int().min(1).max(30).default(7),
});

export const confirmImageSchema = z.object({
  publicId: z.string().trim().min(1, 'publicId is required'),
});

export type ScheduleItemInput = z.infer<typeof scheduleItemSchema>;
export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;
export type SyncSchedulesInput = z.infer<typeof syncSchedulesSchema>;
export type GenerateDosesInput = z.infer<typeof generateDosesSchema>;
export type ConfirmImageInput = z.infer<typeof confirmImageSchema>;

export interface MedicineSummary {
  id: string;
  patientId: string;
  name: string;
  type: MedicineType;
  strengthText: string;
  foodInstruction: FoodInstruction;
  prescribedBy: string | null;
  clinicName: string | null;
  notes: string | null;
  status: MedicineStatus;
  imageUrl: string | null;
  imagePublicId: string | null;
  imageFormat: string | null;
  imageSizeBytes: number | null;
  discontinuedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  activeSchedules: ScheduleSummary[];
}

export interface ScheduleSummary {
  id: string;
  medicineId: string;
  status: ScheduleStatus;
  recurrenceType: RecurrenceType;
  intervalDays: number | null;
  selectedWeekdays: number[];
  timeOfDay: string;
  doseAmount: string;
  slotLabel: string | null;
  startDate: Date;
  endDate: Date | null;
  anchorDate: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
}
