import { Patient } from '../../types/patient';
import { DoseEvent } from '../../types/dose';
import {
  NativeAlarmService,
  AlarmItem,
  generateDeterministicNotificationId,
} from './nativeAlarmService';
import {
  cancelAllAlarmsForPatient,
  cancelAllScheduledDoseTriggers,
  cancelPatientDoseAlarms,
  ensureDoseChannels,
  schedulePatientDoseAlarms,
} from './notifeeAlarmService';
import { groupDosesByTime } from '../../utils/doseGrouping';
import { PersistentStorage } from '../storage/persistentStorage';

const OFFLINE_ALARMS_KEY = 'offline_scheduled_alarms_v1';

export interface AlarmSyncResult {
  totalScheduled: number;
  patientsSynced: string[];
  alarms: AlarmItem[];
  exactAlarmMissing?: boolean;
}

export const AlarmSyncEngine = {
  /**
   * Syncs today's pending/due doses via native AlarmManager.setAlarmClock
   * (with Notifee triggers cleared to prevent duplicates) for all eligible patients.
   */
  async syncTodayAlarmsToNative(
    patients: Patient[],
    todayDoses: DoseEvent[],
    currentUserId?: string | null
  ): Promise<AlarmSyncResult> {
    if (patients.length === 0 || todayDoses.length === 0) {
      const cachedRaw = await PersistentStorage.getItem(OFFLINE_ALARMS_KEY).catch(() => null);
      const cached: AlarmItem[] = cachedRaw ? JSON.parse(cachedRaw) : [];
      return {
        totalScheduled: cached.length,
        patientsSynced: [],
        alarms: cached,
      };
    }

    await ensureDoseChannels();

    const exactAlarmGranted = NativeAlarmService.isNativeModuleAvailable()
      ? await NativeAlarmService.checkExactAlarmPermission().catch(() => false)
      : false;

    const isPatientAlarmEnabled = (p: Patient) => {
      if (p.alarmsEnabledOnThisDevice === true) return true;
      if (currentUserId && p.userId === currentUserId && p.alarmsEnabledOnThisDevice !== false) {
        return true;
      }
      return false;
    };

    const disabledPatients = patients.filter((p) => !isPatientAlarmEnabled(p));
    await Promise.all(disabledPatients.map((p) => cancelAllAlarmsForPatient(p.id)));

    const existingNativeAlarms = await NativeAlarmService.getScheduledAlarms().catch(() => []);
    for (const existing of existingNativeAlarms) {
      if (disabledPatients.some((p) => p.id === existing.patientId) && existing.notificationId != null) {
        await NativeAlarmService.cancelAlarm(existing.id, existing.notificationId).catch(() => {});
      }
    }

    const eligiblePatients = patients.filter(isPatientAlarmEnabled);
    const scheduledAlarms: AlarmItem[] = [];
    const now = Date.now();

    const buildAndScheduleSubgroup = async (
      patient: Patient,
      subDoses: DoseEvent[],
      alarmKey: string,
      notificationKey: string,
      timestampMs: number,
      isSnoozedGroup: boolean
    ) => {
      // Never re-schedule past-due alarms to now + 3s; only schedule future triggers
      if (timestampMs <= now) {
        return;
      }

      const medSummary = subDoses
        .map((d) => `${d.medicineName} (${d.doseQuantity || d.strengthText})`)
        .join(', ');

      const foodInstructions = Array.from(
        new Set(
          subDoses
            .filter((d) => d.foodInstruction && d.foodInstruction !== 'none')
            .map((d) => `${d.foodInstruction.toUpperCase()} FOOD`)
        )
      ).join(', ');

      const body = foodInstructions
        ? `Take ${medSummary} — ${foodInstructions}`
        : `Take ${medSummary}`;

      const notificationId = generateDeterministicNotificationId(patient.id, notificationKey);

      const alarmItem: AlarmItem = {
        id: `alarm_${alarmKey}`,
        notificationId,
        patientId: patient.id,
        patientName: patient.name,
        patientColor: patient.colour || '#2563EB',
        title: isSnoozedGroup
          ? `⏰ Snoozed: ${patient.name} — Medicine Reminder`
          : `${patient.name} — Medicine Reminder`,
        body,
        timestampMs,
        medicinesJson: JSON.stringify(
          subDoses.map((d) => ({
            id: d.id,
            name: d.medicineName,
            dose: d.doseQuantity || d.strengthText,
            food: d.foodInstruction,
          }))
        ),
      };

      try {
        const nativeOk =
          exactAlarmGranted && (await NativeAlarmService.scheduleAlarm(alarmItem));
        if (nativeOk) {
          await cancelPatientDoseAlarms(alarmItem.id);
        } else {
          await schedulePatientDoseAlarms({
            alarmId: alarmItem.id,
            patientId: alarmItem.patientId,
            patientName: alarmItem.patientName,
            patientColor: alarmItem.patientColor,
            title: alarmItem.title,
            body: alarmItem.body,
            preReminderBody: body,
            timestampMs,
            doseIds: subDoses.map((d) => d.id),
          });
        }
        scheduledAlarms.push(alarmItem);
      } catch (e) {
        console.warn('Failed to schedule alarm item:', e);
      }
    };

    for (const patient of eligiblePatients) {
      const actedGroups = groupDosesByTime(
        todayDoses.filter(
          (d) =>
            d.patientId === patient.id &&
            d.status !== 'due' &&
            d.status !== 'upcoming'
        )
      );
      for (const acted of actedGroups) {
        const actedKey = `${patient.id}_${acted.scheduledTime.replace(/[^a-zA-Z0-9]/g, '')}`;
        const actedId = `alarm_${actedKey}`;
        const notifId = generateDeterministicNotificationId(patient.id, acted.scheduledTime);
        const snoozeNotifId = generateDeterministicNotificationId(
          patient.id,
          `${acted.scheduledTime}_snooze`
        );
        await NativeAlarmService.cancelAlarm(actedId, notifId).catch(() => {});
        await NativeAlarmService.cancelAlarm(`${actedId}_snooze`, snoozeNotifId).catch(() => {});
        await cancelPatientDoseAlarms(actedId).catch(() => {});
        await cancelPatientDoseAlarms(`${actedId}_snooze`).catch(() => {});
      }

      const patientDoses = todayDoses.filter(
        (d) =>
          d.patientId === patient.id &&
          (d.status === 'due' || d.status === 'upcoming')
      );

      const groups = groupDosesByTime(patientDoses);

      for (const group of groups) {
        const baseKey = `${patient.id}_${group.scheduledTime.replace(/[^a-zA-Z0-9]/g, '')}`;
        const snoozedDoses = group.doses.filter(
          (d) => d.snoozedUntil && new Date(d.snoozedUntil).getTime() > now
        );
        const regularDoses = group.doses.filter(
          (d) => !d.snoozedUntil || new Date(d.snoozedUntil).getTime() <= now
        );

        if (snoozedDoses.length > 0 && regularDoses.length > 0) {
          // Mixed group: split by effective trigger time
          const regularMs = new Date(group.scheduledAt).getTime();
          const snoozeMs = Math.min(
            ...snoozedDoses.map((d) => new Date(d.snoozedUntil!).getTime())
          );
          await buildAndScheduleSubgroup(
            patient,
            regularDoses,
            baseKey,
            group.scheduledTime,
            regularMs,
            false
          );
          await buildAndScheduleSubgroup(
            patient,
            snoozedDoses,
            `${baseKey}_snooze`,
            `${group.scheduledTime}_snooze`,
            snoozeMs,
            true
          );
        } else if (snoozedDoses.length > 0) {
          const snoozeMs = Math.min(
            ...snoozedDoses.map((d) => new Date(d.snoozedUntil!).getTime())
          );
          const snoozeSplitNotifId = generateDeterministicNotificationId(
            patient.id,
            `${group.scheduledTime}_snooze`
          );
          await NativeAlarmService.cancelAlarm(`alarm_${baseKey}_snooze`, snoozeSplitNotifId).catch(
            () => {}
          );
          await buildAndScheduleSubgroup(
            patient,
            snoozedDoses,
            baseKey,
            group.scheduledTime,
            snoozeMs,
            true
          );
        } else {
          const regularMs = new Date(group.scheduledAt).getTime();
          const snoozeSplitNotifId = generateDeterministicNotificationId(
            patient.id,
            `${group.scheduledTime}_snooze`
          );
          await NativeAlarmService.cancelAlarm(`alarm_${baseKey}_snooze`, snoozeSplitNotifId).catch(
            () => {}
          );
          await buildAndScheduleSubgroup(
            patient,
            regularDoses,
            baseKey,
            group.scheduledTime,
            regularMs,
            false
          );
        }
      }
    }

    // Cancel stale native alarms that are no longer in the active schedule
    const activeIds = new Set(scheduledAlarms.map((a) => a.id));
    for (const existing of existingNativeAlarms) {
      if (!activeIds.has(existing.id) && existing.notificationId != null) {
        await NativeAlarmService.cancelAlarm(existing.id, existing.notificationId).catch(() => {});
      }
    }

    if (exactAlarmGranted && scheduledAlarms.length > 0) {
      await cancelAllScheduledDoseTriggers();
    }

    await PersistentStorage.setItem(OFFLINE_ALARMS_KEY, JSON.stringify(scheduledAlarms)).catch(() => {});

    return {
      totalScheduled: scheduledAlarms.length,
      patientsSynced: eligiblePatients.map((p) => p.name),
      alarms: scheduledAlarms,
      exactAlarmMissing: !exactAlarmGranted,
    };
  },
};
