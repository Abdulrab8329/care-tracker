import { RecurrenceType } from '@prisma/client';

export interface IScheduleRule {
  recurrenceType: RecurrenceType;
  intervalDays?: number | null;
  selectedWeekdays?: number[];
  timeOfDay: string; // HH:mm
  startDate: Date | string; // YYYY-MM-DD or Date
  endDate?: Date | string | null;
  anchorDate?: Date | string | null;
}

/**
 * Converts a calendar date string (YYYY-MM-DD) and time (HH:mm) in a target timezone
 * to an exact UTC Date timestamp.
 */
export function createUtcTimestamp(dateStr: string, timeStr: string, timeZone: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  // 1. Initial UTC assumption
  const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));

  // 2. Format in target timeZone using Intl parts to calculate exact timezone offset reliably
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  });

  const parts = formatter.formatToParts(utcDate);
  const getPart = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || '0', 10);
  const tzHour = getPart('hour') % 24;
  const tzMin = getPart('minute');
  const tzSec = getPart('second');
  const tzYear = getPart('year');
  const tzMonth = getPart('month');
  const tzDay = getPart('day');

  const asLocalInUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMin, tzSec);
  const diff = utcDate.getTime() - asLocalInUtc;

  return new Date(utcDate.getTime() + diff);
}

/**
 * Returns formatted YYYY-MM-DD calendar string for a given Date in a target timezone
 */
export function formatCalendarDate(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // en-CA returns YYYY-MM-DD
}

/**
 * Returns weekday index (0=Sunday, 1=Monday, ..., 6=Saturday) in target timezone
 */
export function getWeekdayInTimezone(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  });
  const dayStr = formatter.format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[dayStr] ?? date.getUTCDay();
}

/**
 * Checks if a schedule occurs on a given calendar date (YYYY-MM-DD)
 */
export function isScheduledOnDate(
  rule: IScheduleRule,
  calendarDateStr: string,
  timeZone: string
): boolean {
  const startDateStr =
    rule.startDate instanceof Date
      ? formatCalendarDate(rule.startDate, timeZone)
      : rule.startDate.toString().split('T')[0];

  if (calendarDateStr < startDateStr) {
    return false;
  }

  if (rule.endDate) {
    const endDateStr =
      rule.endDate instanceof Date
        ? formatCalendarDate(rule.endDate, timeZone)
        : rule.endDate.toString().split('T')[0];
    if (calendarDateStr > endDateStr) {
      return false;
    }
  }

  const [y, m, d] = calendarDateStr.split('-').map(Number);
  const targetDateUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = getWeekdayInTimezone(targetDateUtc, timeZone);

  switch (rule.recurrenceType) {
    case RecurrenceType.DAILY:
      return true;

    case RecurrenceType.WEEKDAYS:
      return weekday >= 1 && weekday <= 5; // Mon-Fri

    case RecurrenceType.SPECIFIC_WEEKDAYS:
      if (!rule.selectedWeekdays || rule.selectedWeekdays.length === 0) return false;
      return rule.selectedWeekdays.includes(weekday);

    case RecurrenceType.EVERY_N_DAYS: {
      const interval = rule.intervalDays && rule.intervalDays >= 1 ? rule.intervalDays : 1;
      const anchorStr = rule.anchorDate
        ? rule.anchorDate instanceof Date
          ? formatCalendarDate(rule.anchorDate, timeZone)
          : rule.anchorDate.toString().split('T')[0]
        : startDateStr;

      const [ay, am, ad] = anchorStr.split('-').map(Number);
      const anchorDateUtc = new Date(Date.UTC(ay, am - 1, ad, 12, 0, 0));

      const diffDays = Math.round(
        (targetDateUtc.getTime() - anchorDateUtc.getTime()) / (24 * 60 * 60 * 1000)
      );

      if (diffDays < 0) return false;
      return diffDays % interval === 0;
    }

    default:
      return false;
  }
}

/**
 * Generates an array of UTC scheduled timestamps for a schedule rule
 * from a starting date across `daysAhead` days.
 */
export function generateScheduleOccurrences(
  rule: IScheduleRule,
  timeZone: string,
  daysAhead: number = 7,
  fromDate: Date = new Date()
): Date[] {
  const occurrences: Date[] = [];
  const currentCalDate = formatCalendarDate(fromDate, timeZone);
  const [cy, cm, cd] = currentCalDate.split('-').map(Number);

  for (let i = 0; i <= daysAhead; i++) {
    const dayDate = new Date(Date.UTC(cy, cm - 1, cd + i, 12, 0, 0));
    const dayDateStr = formatCalendarDate(dayDate, timeZone);

    if (isScheduledOnDate(rule, dayDateStr, timeZone)) {
      const occurrenceUtc = createUtcTimestamp(dayDateStr, rule.timeOfDay, timeZone);
      // Only include occurrences in the future or current day
      occurrences.push(occurrenceUtc);
    }
  }

  return occurrences;
}
