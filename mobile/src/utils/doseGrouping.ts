import { DoseEvent, DoseGroup } from '../types/dose';

/**
 * Groups patient doses by their scheduled reminder time slot (e.g. "08:00 AM")
 * for grouped reminders ("Take these 2 now").
 */
export function groupDosesByTime(doses: DoseEvent[]): DoseGroup[] {
  const map: Record<string, DoseEvent[]> = {};

  doses.forEach((d) => {
    const key = d.scheduledTime;
    if (!map[key]) {
      map[key] = [];
    }
    map[key].push(d);
  });

  const groups: DoseGroup[] = Object.keys(map).map((time) => {
    const groupDoses = map[time];
    const patientId = groupDoses[0]?.patientId || '';
    const scheduledAt = groupDoses[0]?.scheduledAt || '';

    const totalCount = groupDoses.length;
    const takenCount = groupDoses.filter((d) => d.status === 'taken').length;
    const skippedCount = groupDoses.filter((d) => d.status === 'skipped').length;
    const pendingCount = groupDoses.filter(
      (d) => d.status === 'due' || d.status === 'upcoming'
    ).length;

    let overallStatus: DoseGroup['overallStatus'] = 'upcoming';
    if (takenCount === totalCount) {
      overallStatus = 'all_taken';
    } else if (skippedCount === totalCount) {
      overallStatus = 'all_skipped';
    } else if (groupDoses.some((d) => d.status === 'due')) {
      overallStatus = 'has_due';
    } else {
      overallStatus = 'upcoming';
    }

    return {
      id: `${patientId}_${time.replace(/[^a-zA-Z0-9]/g, '')}`,
      patientId,
      scheduledTime: time,
      scheduledAt,
      doses: groupDoses,
      overallStatus,
      totalCount,
      takenCount,
      pendingCount,
    };
  });

  // Sort groups chronologically by scheduledAt
  groups.sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );

  return groups;
}
