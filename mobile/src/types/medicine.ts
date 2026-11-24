export type MedicineType =
  | 'tablet'
  | 'capsule'
  | 'syrup'
  | 'drops'
  | 'injection'
  | 'inhaler'
  | 'other';

export type FoodInstruction = 'none' | 'before' | 'after' | 'with';
export type RecurrenceType = 'daily' | 'weekdays' | 'every_n_days' | 'specific_weekdays';

export interface ScheduleTiming {
  id: string;
  time: string; // "08:00" in 24h format
  dosageQuantity: string; // e.g. "1 tablet", "0.5 tablet", "10 ml"
  label?: string; // "Morning", "Afternoon", "Evening", "Night"
}

export interface Schedule {
  id: string;
  medicineId: string;
  recurrenceType: RecurrenceType;
  intervalDays?: number; // Used when recurrenceType is 'every_n_days' (e.g. 2 for alternate days)
  selectedWeekdays?: number[]; // 0=Sunday, 1=Monday ... 6=Saturday
  timings: ScheduleTiming[];
  timesOfDay: string[]; // Fast lookup array ["08:00", "20:00"]
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  anchorDate?: string; // YYYY-MM-DD reference date for every_n_days calculation
}

export interface Medicine {
  id: string;
  patientId: string;
  name: string;
  type: MedicineType;
  strengthText: string; // e.g. "500 mg"
  foodInstruction: FoodInstruction;
  prescribedBy?: string;
  clinicName?: string;
  notes?: string;
  status: 'active' | 'discontinued';
  discontinuedAt?: string;
  imageUrl?: string;
  imagePublicId?: string;
  imageFormat?: string;
  imageSizeBytes?: number;
  schedules: Schedule[];
  createdAt?: string;
  updatedAt?: string;
}

export interface MedicineFormData {
  name: string;
  type: MedicineType;
  strengthText: string;
  foodInstruction: FoodInstruction;
  prescribedBy?: string;
  clinicName?: string;
  notes?: string;
  recurrenceType: RecurrenceType;
  intervalDays?: number;
  selectedWeekdays?: number[];
  timings: {
    id?: string;
    time: string;
    dosageQuantity: string;
    label?: string;
  }[];
  startDate?: string;
  endDate?: string;
  imageUrl?: string;
  imagePublicId?: string;
}
