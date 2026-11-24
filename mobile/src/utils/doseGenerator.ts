import { Medicine, Schedule } from '../types/medicine';
import { DoseEvent, DoseStatus } from '../types/dose';

/**
 * Format 24-hour "HH:MM" string to 12-hour "hh:mm AM/PM"
 */
export function formatTime12Hour(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24;
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return time24;

  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  h = h ? h : 12; // 0 becomes 12
  const formattedMinutes = m < 10 ? `0${m}` : `${m}`;
  const formattedHours = h < 10 ? `0${h}` : `${h}`;
  return `${formattedHours}:${formattedMinutes} ${ampm}`;
}

/**
 * Check if two dates represent the exact same calendar day
 */
export function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

/**
 * Convert Date to "YYYY-MM-DD" local calendar date string
 */
export function toLocalDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Determines whether a given schedule rule triggers on a target calendar date.
 */
export function isDateInSchedule(targetDate: Date, schedule: Schedule): boolean {
  const targetDateStr = toLocalDateString(targetDate);

  // Check start date boundary
  if (schedule.startDate && targetDateStr < schedule.startDate) {
    return false;
  }

  // Check end date boundary
  if (schedule.endDate && targetDateStr > schedule.endDate) {
    return false;
  }

  const dayOfWeek = targetDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

  switch (schedule.recurrenceType) {
    case 'daily':
      return true;

    case 'weekdays':
      // Monday (1) through Friday (5)
      return dayOfWeek >= 1 && dayOfWeek <= 5;

    case 'specific_weekdays':
      if (!schedule.selectedWeekdays || schedule.selectedWeekdays.length === 0) {
        return false;
      }
      return schedule.selectedWeekdays.includes(dayOfWeek);

    case 'every_n_days': {
      const interval = Math.max(1, schedule.intervalDays || 1);
      const anchorStr = schedule.anchorDate || schedule.startDate;
      if (!anchorStr) return true;

      const [ay, am, ad] = anchorStr.split('-').map(Number);
      const anchorMidnight = new Date(ay, am - 1, ad).getTime();

      const targetMidnight = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate()
      ).getTime();

      const diffMs = targetMidnight - anchorMidnight;
      const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

      return diffDays >= 0 && diffDays % interval === 0;
    }

    default:
      return true;
  }
}

/**
 * Generates dose occurrences for a patient across target dates, strictly avoiding duplicates
 * and preserving any already recorded statuses (taken, skipped).
 */
export function syncPatientDoses(
  patientId: string,
  medicines: Medicine[],
  existingDoses: DoseEvent[],
  targetDates: Date[]
): DoseEvent[] {
  const activeMeds = medicines.filter(
    (m) => m.patientId === patientId && m.status === 'active'
  );

  // Clone existing doses to preserve taken/skipped states
  const updatedDoses = [...existingDoses];
  const now = new Date();

  targetDates.forEach((targetDate) => {
    const targetDateStr = toLocalDateString(targetDate);

    activeMeds.forEach((med) => {
      med.schedules.forEach((sch) => {
        if (!isDateInSchedule(targetDate, sch)) {
          return;
        }

        // Normalize timings: use sch.timings if present, otherwise build from sch.timesOfDay
        const timings =
          sch.timings && sch.timings.length > 0
            ? sch.timings
            : (sch.timesOfDay || ['08:00']).map((time, idx) => ({
                id: `timing_${idx}`,
                time,
                dosageQuantity: '1 dose',
                label: 'Scheduled',
              }));

        timings.forEach((timing) => {
          const [hStr, mStr] = (timing.time || '08:00').split(':');
          const h = parseInt(hStr, 10) || 8;
          const m = parseInt(mStr, 10) || 0;

          const scheduledAtDate = new Date(
            targetDate.getFullYear(),
            targetDate.getMonth(),
            targetDate.getDate(),
            h,
            m,
            0,
            0
          );
          const scheduledAtIso = scheduledAtDate.toISOString();
          const scheduledTime12 = formatTime12Hour(timing.time);

          // Check for existing duplicate by exact scheduled time or schedule ID + date
          const existingIndex = updatedDoses.findIndex((d) => {
            if (d.patientId !== patientId) return false;
            // Match same schedule or same medicine at same scheduled time on the same day
            const sameSchedule = d.scheduleId === sch.id;
            const sameMedicineAndTime =
              d.medicineId === med.id &&
              d.scheduledTime === scheduledTime12;

            if (!sameSchedule && !sameMedicineAndTime) return false;

            const existingDate = new Date(d.scheduledAt);
            return isSameDay(existingDate, targetDate);
          });

          if (existingIndex >= 0) {
            // Already exists! Do NOT overwrite status (taken, skipped, etc.)
            // Update snapshot fields in case medicine or strength was renamed
            const existing = updatedDoses[existingIndex];
            updatedDoses[existingIndex] = {
              ...existing,
              medicineName: med.name,
              medicineType: med.type,
              strengthText: med.strengthText,
              foodInstruction: med.foodInstruction,
              doseQuantity: timing.dosageQuantity || existing.doseQuantity,
            };
          } else {
            // Create new pending/due dose event
            let initialStatus: DoseStatus = 'upcoming';
            if (isSameDay(now, targetDate)) {
              const diffMinutes =
                (now.getTime() - scheduledAtDate.getTime()) / (1000 * 60);
              if (diffMinutes >= -15 && diffMinutes <= 120) {
                initialStatus = 'due';
              } else if (diffMinutes > 120) {
                initialStatus = 'due';
              } else {
                initialStatus = 'upcoming';
              }
            } else if (targetDate < now) {
              initialStatus = 'upcoming';
            }

            const newDose: DoseEvent = {
              id: `dose_${med.id}_${timing.id || timing.time.replace(':', '')}_${targetDateStr}`,
              patientId,
              medicineId: med.id,
              scheduleId: sch.id,
              timingId: timing.id,
              medicineName: med.name,
              medicineType: med.type,
              strengthText: med.strengthText,
              doseQuantity: timing.dosageQuantity || '1 dose',
              foodInstruction: med.foodInstruction,
              scheduledTime: scheduledTime12,
              scheduledAt: scheduledAtIso,
              status: initialStatus,
            };

            updatedDoses.push(newDose);
          }
        });
      });
    });
  });

  // Sort doses chronologically by scheduledAt
  updatedDoses.sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );

  return updatedDoses;
}
