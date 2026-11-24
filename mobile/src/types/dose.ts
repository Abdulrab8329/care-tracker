export type DoseStatus =
  | 'upcoming'
  | 'due'
  | 'taken'
  | 'skipped'
  | 'missed'
  | 'cancelled';

export interface DoseEvent {
  id: string;
  patientId: string;
  medicineId: string;
  scheduleId: string;
  timingId?: string;
  medicineName: string;
  medicineType: string;
  strengthText: string;
  doseQuantity?: string; // e.g. "1 tablet", "0.5 tablet", "5 ml"
  foodInstruction: string;
  scheduledTime: string; // e.g. "08:00 AM"
  scheduledAt: string; // ISO string
  status: DoseStatus;
  isLate?: boolean;
  snoozedUntil?: string;
  note?: string;
  actedAt?: string;
  markedByNameSnapshot?: string;
  imageUrl?: string;
}

export interface DoseGroup {
  id: string;
  patientId: string;
  scheduledTime: string;
  scheduledAt: string;
  doses: DoseEvent[];
  overallStatus: 'all_taken' | 'all_skipped' | 'has_due' | 'upcoming';
  totalCount: number;
  takenCount: number;
  pendingCount: number;
}
