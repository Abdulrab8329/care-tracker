import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import {
  NativeAlarmService,
  AlarmItem,
  AlarmEventPayload,
  generateDeterministicNotificationId,
} from '../services/notifications/nativeAlarmService';

export function AlarmSpikeScreen() {
  const isNativeLinked = NativeAlarmService.isNativeModuleAvailable();
  const [notificationGranted, setNotificationGranted] = useState<boolean | null>(null);
  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean | null>(null);
  const [batteryIgnored, setBatteryIgnored] = useState<boolean | null>(null);
  const [scheduledAlarms, setScheduledAlarms] = useState<AlarmItem[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [isPlayingSound, setIsPlayingSound] = useState(false);

  const addLog = useCallback((msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${time}] ${msg}`, ...prev.slice(0, 49)]);
  }, []);

  const refreshPermissions = useCallback(async () => {
    if (!isNativeLinked) {
      addLog('⚠️ Native module not detected in APK.');
      return;
    }
    try {
      const notif = await NativeAlarmService.checkNotificationPermission();
      setNotificationGranted(notif);

      const exact = await NativeAlarmService.checkExactAlarmPermission();
      setExactAlarmGranted(exact);

      const battery = await NativeAlarmService.checkBatteryOptimization();
      setBatteryIgnored(battery);
    } catch (e: any) {
      addLog(`Error checking permissions: ${e.message}`);
    }
  }, [addLog, isNativeLinked]);

  const refreshScheduledAlarms = useCallback(async () => {
    if (!isNativeLinked) return;
    try {
      const alarms = await NativeAlarmService.getScheduledAlarms();
      setScheduledAlarms(alarms);
    } catch (e: any) {
      addLog(`Error reading alarms: ${e.message}`);
    }
  }, [addLog, isNativeLinked]);

  useEffect(() => {
    if (!isNativeLinked) {
      addLog('⚠️ AlarmBridgeModule is not linked in this APK.');
      addLog('👉 Please rebuild the app: npx react-native run-android --port 8083');
      return;
    }

    addLog('✓ Native AlarmBridgeModule successfully linked!');
    refreshPermissions();
    refreshScheduledAlarms();

    const subFired = NativeAlarmService.addEventListener('onAlarmFired', (data: AlarmEventPayload) => {
      addLog(`🔔 ALARM FIRED: ${data.patientName || data.patientId} (ID: ${data.alarmId})`);
      setIsPlayingSound(true);
      refreshScheduledAlarms();
    });

    const subTaken = NativeAlarmService.addEventListener('onAlarmActionTaken', (data: AlarmEventPayload) => {
      addLog(`✓ ACTION TAKEN: Patient ${data.patientId} (Alarm: ${data.alarmId})`);
      setIsPlayingSound(false);
      refreshScheduledAlarms();
    });

    const subSkip = NativeAlarmService.addEventListener('onAlarmActionSkip', (data: AlarmEventPayload) => {
      addLog(`✕ ACTION SKIP: Patient ${data.patientId} (Alarm: ${data.alarmId})`);
      setIsPlayingSound(false);
      refreshScheduledAlarms();
    });

    const subSnooze = NativeAlarmService.addEventListener('onAlarmActionSnooze', (data: AlarmEventPayload) => {
      const snoozeTime = data.snoozeTimestamp ? new Date(data.snoozeTimestamp).toLocaleTimeString() : '10m';
      addLog(`⏱ ACTION SNOOZE: Patient ${data.patientId} rescheduled to ${snoozeTime}`);
      setIsPlayingSound(false);
      refreshScheduledAlarms();
    });

    return () => {
      subFired?.remove();
      subTaken?.remove();
      subSkip?.remove();
      subSnooze?.remove();
    };
  }, [addLog, isNativeLinked, refreshPermissions, refreshScheduledAlarms]);

  const ensureNativeLinked = (): boolean => {
    if (!isNativeLinked) {
      Alert.alert(
        'Native Rebuild Required',
        'The native Kotlin alarm module (AlarmBridgeModule) is not yet compiled into the APK running on your phone.\n\nMetro only reloads JavaScript code.\n\nPlease rebuild and install the app onto your phone by running in your terminal:\n\nnpx react-native run-android --port 8083'
      );
      return false;
    }
    return true;
  };

  // Instant Alarm Test (0s delay - test sound & notification NOW)
  const testInstantAlarm = async () => {
    if (!ensureNativeLinked()) return;

    try {
      addLog('Triggering instant alarm sound and notification...');
      const ok = await NativeAlarmService.triggerInstantAlarm({
        patientName: 'Kamala (Mother)',
        patientColor: '#FF7A59',
        title: 'Kamala (Mother) — Medicine Due NOW',
        body: 'Take 1 Metformin 500mg, 1 Amlodipine 5mg (After Food)',
      });

      if (ok) {
        setIsPlayingSound(true);
        addLog('🔊 Instant alarm triggered! Ringtone & notification active.');
      } else {
        addLog('Failed to trigger instant alarm.');
      }
    } catch (e: any) {
      addLog(`Error triggering instant alarm: ${e.message}`);
    }
  };

  // Stop Alarm Sound
  const stopAlarmSound = async () => {
    if (!ensureNativeLinked()) return;
    try {
      await NativeAlarmService.stopAlarmSound();
      setIsPlayingSound(false);
      addLog('⏹ Alarm sound stopped.');
    } catch (e: any) {
      addLog(`Error stopping sound: ${e.message}`);
    }
  };

  // Request Notification Permission
  const requestNotification = async () => {
    try {
      addLog('Requesting POST_NOTIFICATIONS permission...');
      const granted = await NativeAlarmService.requestNotificationPermission();
      setNotificationGranted(granted);
      addLog(granted ? '✓ Notification permission granted!' : '✕ Notification permission denied.');
    } catch (e: any) {
      addLog(`Error requesting notification permission: ${e.message}`);
    }
  };

  // Test 1: Fast test in 10 seconds
  const test10Seconds = async () => {
    if (!ensureNativeLinked()) return;

    const timestamp = Date.now() + 10 * 1000;
    const patientId = 'patient_kamala';
    const alarmId = `alarm_quick_${Date.now()}`;
    const notificationId = generateDeterministicNotificationId(patientId, 'quick_test');

    const alarm: AlarmItem = {
      id: alarmId,
      notificationId,
      patientId,
      patientName: 'Kamala (Mother)',
      patientColor: '#FF7A59',
      title: 'Kamala (Mother) — 10s Test Alarm',
      body: 'Take 1 Metformin 500mg (After Food)',
      timestampMs: timestamp,
      medicinesJson: JSON.stringify([{ name: 'Metformin', dose: '500mg' }]),
    };

    const ok = await NativeAlarmService.scheduleAlarm(alarm);
    if (ok) {
      addLog(`⏱ Scheduled alarm to ring in exactly 10 SECONDS (ID: ${notificationId})`);
      addLog('⏳ Please wait 10 seconds for the alarm to sound...');
      refreshScheduledAlarms();
    } else {
      addLog('✕ Failed to schedule alarm. Check exact alarm permission.');
    }
  };

  // Test 2: Background / Killed test in 2 minutes
  const test2Minutes = async () => {
    if (!ensureNativeLinked()) return;

    const timestamp = Date.now() + 2 * 60 * 1000;
    const patientId = 'patient_ramesh';
    const alarmId = `alarm_2min_${Date.now()}`;
    const notificationId = generateDeterministicNotificationId(patientId, '2min_test');

    const alarm: AlarmItem = {
      id: alarmId,
      notificationId,
      patientId,
      patientName: 'Ramesh (Self)',
      patientColor: '#6C5CE7',
      title: 'Ramesh (Self) — 2-Minute Test Alarm',
      body: 'Take 1 Atorvastatin 20mg (Night)',
      timestampMs: timestamp,
      medicinesJson: JSON.stringify([{ name: 'Atorvastatin', dose: '20mg' }]),
    };

    const ok = await NativeAlarmService.scheduleAlarm(alarm);
    if (ok) {
      addLog(`⏱ Scheduled 2-minute alarm for Ramesh (ID: ${notificationId})`);
      addLog('👉 Now minimize or swipe away app to test killed/background trigger!');
      refreshScheduledAlarms();
    } else {
      addLog('✕ Failed to schedule alarm.');
    }
  };

  // Test 3: Patient Isolation Spike (2 Patients at Exact Same Time in 15 seconds)
  const testSimultaneousPatients = async () => {
    if (!ensureNativeLinked()) return;

    const targetTime = Date.now() + 15 * 1000;
    const slotKey = new Date(targetTime).toISOString().slice(0, 16);

    const notif1 = generateDeterministicNotificationId('patient_kamala', slotKey);
    const alarm1: AlarmItem = {
      id: `alarm_kamala_${Date.now()}`,
      notificationId: notif1,
      patientId: 'patient_kamala',
      patientName: 'Kamala (Mother)',
      patientColor: '#FF7A59',
      title: 'Kamala (Mother) — 8:00 AM Medicines',
      body: 'Take 1 Metformin 500mg, 1 Amlodipine 5mg',
      timestampMs: targetTime,
    };

    const notif2 = generateDeterministicNotificationId('patient_ramesh', slotKey);
    const alarm2: AlarmItem = {
      id: `alarm_ramesh_${Date.now()}`,
      notificationId: notif2,
      patientId: 'patient_ramesh',
      patientName: 'Ramesh (Self)',
      patientColor: '#6C5CE7',
      title: 'Ramesh (Self) — 8:00 AM Medicines',
      body: 'Take 1 Atorvastatin 20mg',
      timestampMs: targetTime,
    };

    await NativeAlarmService.scheduleAlarm(alarm1);
    await NativeAlarmService.scheduleAlarm(alarm2);

    addLog(`⏱ Scheduled 2 simultaneous isolated alarms for 15s from now:`);
    addLog(`1. Kamala (#FF7A59) - NotifId: ${notif1}`);
    addLog(`2. Ramesh (#6C5CE7) - NotifId: ${notif2}`);
    addLog(`Rule Check: Both must fire as separate notifications!`);
    refreshScheduledAlarms();
  };

  const clearAll = async () => {
    if (!ensureNativeLinked()) return;
    await NativeAlarmService.clearAllAlarms();
    addLog('Cleared all scheduled alarms from native storage.');
    refreshScheduledAlarms();
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.badgeText}>PHASE 1 SPIKE</Text>
          <Text style={styles.title}>Android Alarm Feasibility</Text>
          <Text style={styles.subtitle}>
            Testing exact alarms, patient isolation, notification actions, and reboot recovery.
          </Text>
        </View>

        {/* Warning Banner if Native Module is missing in current APK */}
        {!isNativeLinked ? (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>⚠️ APK REBUILD REQUIRED</Text>
            <Text style={styles.warningBody}>
              The native Kotlin alarm module is not present in the currently installed APK.
              Metro bundler only pushes JavaScript code; it cannot inject new native Android classes.
            </Text>
            <View style={styles.codeSnippet}>
              <Text style={styles.codeText}>npx react-native run-android --port 8083</Text>
            </View>
            <Text style={styles.warningHint}>
              Run the command above in your terminal so Gradle compiles the Kotlin files and installs the updated APK on your phone.
            </Text>
          </View>
        ) : (
          <View style={styles.successCard}>
            <Text style={styles.successText}>✓ Native AlarmBridgeModule is active and linked</Text>
          </View>
        )}

        {/* Diagnostics Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Device Permissions & Diagnostics</Text>

          {/* Notifications */}
          <View style={styles.diagRow}>
            <View style={styles.diagInfo}>
              <Text style={styles.diagLabel}>Notifications (POST_NOTIFICATIONS)</Text>
              <Text
                style={[
                  styles.diagStatus,
                  notificationGranted ? styles.statusOk : styles.statusWarn,
                ]}
              >
                {notificationGranted ? '✓ Granted' : '✕ Disabled / Not Granted'}
              </Text>
            </View>
            <View style={styles.btnGroup}>
              {!notificationGranted && (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.smallBtnPrimary]}
                  onPress={requestNotification}
                >
                  <Text style={styles.smallBtnTextWhite}>Grant</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => NativeAlarmService.openNotificationSettings()}
              >
                <Text style={styles.smallBtnText}>Settings</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Exact Alarm */}
          <View style={styles.diagRow}>
            <View style={styles.diagInfo}>
              <Text style={styles.diagLabel}>Exact Alarms (SCHEDULE_EXACT_ALARM)</Text>
              <Text
                style={[
                  styles.diagStatus,
                  exactAlarmGranted ? styles.statusOk : styles.statusWarn,
                ]}
              >
                {exactAlarmGranted ? '✓ Permitted' : '✕ Denied by OS'}
              </Text>
            </View>
            {!exactAlarmGranted && (
              <TouchableOpacity
                style={[styles.smallBtn, styles.smallBtnPrimary]}
                onPress={() => NativeAlarmService.requestExactAlarmPermission()}
              >
                <Text style={styles.smallBtnTextWhite}>Fix</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Battery Optimization */}
          <View style={styles.diagRow}>
            <View style={styles.diagInfo}>
              <Text style={styles.diagLabel}>Battery Optimization</Text>
              <Text
                style={[
                  styles.diagStatus,
                  batteryIgnored ? styles.statusOk : styles.statusWarn,
                ]}
              >
                {batteryIgnored ? '✓ Ignored (Safe from sleep)' : '⚠ Optimized (May delay alarms)'}
              </Text>
            </View>
            {!batteryIgnored && (
              <TouchableOpacity
                style={[styles.smallBtn, styles.smallBtnPrimary]}
                onPress={() => NativeAlarmService.requestIgnoreBatteryOptimization()}
              >
                <Text style={styles.smallBtnTextWhite}>Exempt</Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity style={styles.refreshBtn} onPress={refreshPermissions}>
            <Text style={styles.refreshBtnText}>🔄 Re-check All Permissions</Text>
          </TouchableOpacity>
        </View>

        {/* Test Actions Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Spike Test Actions</Text>

          {/* Primary Instant Alarm Test */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnInstant]}
            onPress={testInstantAlarm}
          >
            <Text style={styles.actionBtnText}>🔊 Test Alarm Sound NOW (Instant)</Text>
            <Text style={styles.actionBtnSub}>
              Immediately sounds alarm ringtone, vibrates & displays notification banner
            </Text>
          </TouchableOpacity>

          {/* Stop Sound Button (Shown especially when ringing) */}
          {isPlayingSound && (
            <TouchableOpacity style={styles.stopBtn} onPress={stopAlarmSound}>
              <Text style={styles.stopBtnText}>⏹ Stop Alarm Ringtone</Text>
            </TouchableOpacity>
          )}

          {/* 10-Second Test */}
          <TouchableOpacity style={styles.actionBtn} onPress={test10Seconds}>
            <Text style={styles.actionBtnText}>⏱ Ring Alarm in 10 Seconds</Text>
            <Text style={styles.actionBtnSub}>
              Schedules exact alarm for 10s from now via AlarmManager
            </Text>
          </TouchableOpacity>

          {/* 2-Minute Test */}
          <TouchableOpacity style={styles.actionBtn} onPress={test2Minutes}>
            <Text style={styles.actionBtnText}>⏱ Ring Alarm in 2 Minutes</Text>
            <Text style={styles.actionBtnSub}>
              Schedule and swipe app away to test killed / background trigger
            </Text>
          </TouchableOpacity>

          {/* Patient Isolation Test */}
          <TouchableOpacity
            style={styles.actionBtnSecondary}
            onPress={testSimultaneousPatients}
          >
            <Text style={styles.actionBtnSecondaryText}>
              👥 Test Patient Isolation (2 Alarms at Same Second)
            </Text>
            <Text style={styles.actionBtnSecondarySub}>
              Fires Kamala & Ramesh alarms simultaneously — must never merge!
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.clearBtn} onPress={clearAll}>
            <Text style={styles.clearBtnText}>🗑 Clear All Alarms</Text>
          </TouchableOpacity>
        </View>

        {/* Scheduled Alarms in Native Storage */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Native Scheduled Alarms ({scheduledAlarms.length})</Text>
            <TouchableOpacity onPress={refreshScheduledAlarms}>
              <Text style={styles.linkText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          {scheduledAlarms.length === 0 ? (
            <Text style={styles.emptyText}>No alarms currently scheduled in native storage.</Text>
          ) : (
            scheduledAlarms.map((item) => (
              <View key={item.id} style={styles.alarmItem}>
                <View style={[styles.colorBar, { backgroundColor: item.patientColor }]} />
                <View style={styles.alarmDetails}>
                  <Text style={styles.alarmPatient}>{item.patientName}</Text>
                  <Text style={styles.alarmBody}>{item.body}</Text>
                  <Text style={styles.alarmTime}>
                    Due: {new Date(item.timestampMs).toLocaleTimeString()} (ID: {item.notificationId})
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Live Event Log */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Live Event Log</Text>
          <View style={styles.logBox}>
            {logs.length === 0 ? (
              <Text style={styles.emptyLogText}>Logs will appear here when actions are triggered...</Text>
            ) : (
              logs.map((log, index) => (
                <Text key={index} style={styles.logText}>
                  {log}
                </Text>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  content: {
    padding: 16,
    paddingBottom: 60,
  },
  header: {
    marginBottom: 16,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
    backgroundColor: '#EFF6FF',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: '#475569',
    marginTop: 4,
    lineHeight: 20,
  },
  warningCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 2,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  warningTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#B91C1C',
    marginBottom: 6,
  },
  warningBody: {
    fontSize: 13,
    color: '#7F1D1D',
    lineHeight: 18,
    marginBottom: 8,
  },
  codeSnippet: {
    backgroundColor: '#1E293B',
    padding: 10,
    borderRadius: 6,
    marginBottom: 8,
  },
  codeText: {
    color: '#38BDF8',
    fontFamily: 'monospace',
    fontSize: 12,
    fontWeight: '700',
  },
  warningHint: {
    fontSize: 12,
    color: '#991B1B',
    fontStyle: 'italic',
  },
  successCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 10,
    padding: 10,
    marginBottom: 16,
  },
  successText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#15803D',
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 12,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  diagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  diagInfo: {
    flex: 1,
    marginRight: 10,
  },
  diagLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  diagStatus: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  statusOk: {
    color: '#16A34A',
  },
  statusWarn: {
    color: '#DC2626',
  },
  btnGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  smallBtn: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  smallBtnPrimary: {
    backgroundColor: '#2563EB',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  smallBtnTextWhite: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  refreshBtn: {
    marginTop: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  refreshBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  actionBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  actionBtnInstant: {
    backgroundColor: '#059669', // Emerald Green for immediate test
    marginBottom: 12,
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionBtnSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  stopBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 12,
    alignItems: 'center',
  },
  stopBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  actionBtnSecondary: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  actionBtnSecondaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  actionBtnSecondarySub: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  clearBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  clearBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DC2626',
  },
  emptyText: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    paddingVertical: 12,
  },
  alarmItem: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    marginBottom: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  colorBar: {
    width: 6,
  },
  alarmDetails: {
    padding: 10,
    flex: 1,
  },
  alarmPatient: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  alarmBody: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  alarmTime: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 4,
  },
  logBox: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    padding: 10,
    minHeight: 120,
    maxHeight: 200,
  },
  emptyLogText: {
    color: '#64748B',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  logText: {
    color: '#38BDF8',
    fontSize: 11,
    fontFamily: 'monospace',
    marginBottom: 4,
  },
});
