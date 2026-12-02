import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Switch,
} from 'react-native';
import {
  ShieldCheck,
  Bell,
  Clock,
  Battery,
  Volume2,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  Smartphone,
  Users,
  MapPin,
} from 'lucide-react-native';
import { usePatientStore } from '../../store/usePatientStore';
import { NativeAlarmService } from '../../services/notifications/nativeAlarmService';
import { AlarmSyncEngine } from '../../services/notifications/alarmSyncEngine';
import {
  AlarmSoundKey,
  AlarmSoundMode,
  getAlarmSoundConfig,
  setCustomAlarmRingtone,
  setPreferredAlarmSound,
} from '../../services/notifications/notifeeAlarmService';
import { pickAlarmRingtone } from '../../services/notifications/ringtonePickerService';
import {
  checkGeofenceArrivalAndNotify,
  DEFAULT_RADIUS_METERS,
  getSavedPlaces,
  requestLocationPermissions,
  SavedPlace,
  SavedPlaceId,
  savePlace,
} from '../../services/location/geofenceService';
import { Card } from '../../components/common/Card';
import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

const OEM_GUIDES: Record<
  string,
  { name: string; steps: string[] }
> = {
  samsung: {
    name: 'Samsung',
    steps: [
      'Open Settings → Apps → CareTracker.',
      'Tap Battery → Select "Unrestricted".',
      'Go to Device Care → Battery → Background usage limits → Add CareTracker to "Never sleeping apps".',
    ],
  },
  xiaomi: {
    name: 'Xiaomi (MIUI / HyperOS)',
    steps: [
      'Open Settings → Apps → Manage Apps → CareTracker.',
      'Enable "Autostart / Background Autostart".',
      'Tap Battery Saver → Select "No Restrictions".',
      'Open Other Permissions → Enable "Display pop-up windows while running in the background".',
    ],
  },
  oppo: {
    name: 'Oppo / Realme (ColorOS)',
    steps: [
      'Open Settings → App Management → CareTracker.',
      'Tap Battery Usage → Turn on "Allow background activity" & "Allow auto-launch".',
      'Enable "Display over other apps / Pop-up windows" in App Permissions.',
      'Go to Battery → More Settings → Sleep standby optimization → Turn Off for CareTracker.',
    ],
  },
  vivo: {
    name: 'Vivo / iQOO (FuntouchOS)',
    steps: [
      'Open Settings → Battery → Background power consumption management.',
      'Find CareTracker and choose "High background power consumption".',
      'In iManager → App manager → Autostart manager → Allow CareTracker.',
      'Enable "Display pop-up windows while running in the background" in App Permissions.',
    ],
  },
  oneplus: {
    name: 'OnePlus (OxygenOS)',
    steps: [
      'Open Settings → Apps → App management → CareTracker → Battery.',
      'Turn on "Allow background activity" and "Allow auto-launch".',
      'Settings → Battery → Advanced settings → Optimize battery use → CareTracker → "Don\'t optimize".',
      'Allow background pop-up windows in App Info → Permissions.',
    ],
  },
};

export function AlarmHealthScreen() {
  const isNative = NativeAlarmService.isNativeModuleAvailable();
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const selectPatient = usePatientStore((s) => s.selectPatient);
  const toggleDeviceAlarm = usePatientStore((s) => s.toggleDeviceAlarm);

  const [notificationGranted, setNotificationGranted] = useState<boolean | null>(
    null
  );
  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean | null>(null);
  const [batteryIgnored, setBatteryIgnored] = useState<boolean | null>(null);
  const [selectedOem, setSelectedOem] = useState<string>('xiaomi');
  const [syncStatusText, setSyncStatusText] = useState<string | null>(null);
  const [isTestingAlarm, setIsTestingAlarm] = useState(false);
  const [soundMode, setSoundMode] = useState<AlarmSoundMode>('caretracker_alarm');
  const [customRingtoneTitle, setCustomRingtoneTitle] = useState<string | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [placeType, setPlaceType] = useState<SavedPlaceId>('home');
  const [placeLat, setPlaceLat] = useState('12.9716');
  const [placeLng, setPlaceLng] = useState('77.5946');
  const [geofenceStatus, setGeofenceStatus] = useState<string | null>(null);

  useEffect(() => {
    getAlarmSoundConfig()
      .then((cfg) => {
        setSoundMode(cfg.mode);
        setCustomRingtoneTitle(cfg.mode === 'custom' ? cfg.title || 'Phone Ringtone' : null);
      })
      .catch(() => {});
    getSavedPlaces().then(setSavedPlaces).catch(() => {});
  }, []);

  // Check system permissions on mount
  const checkDiagnostics = useCallback(async () => {
    if (!isNative) return;
    try {
      const notif = await NativeAlarmService.checkNotificationPermission();
      setNotificationGranted(notif);

      const exact = await NativeAlarmService.checkExactAlarmPermission();
      setExactAlarmGranted(exact);

      const battery = await NativeAlarmService.checkBatteryOptimization();
      setBatteryIgnored(battery);
    } catch (e: any) {
      console.warn('Diagnostics check error:', e);
    }
  }, [isNative]);

  useEffect(() => {
    checkDiagnostics();
  }, [checkDiagnostics]);

  const handleRequestNotification = async () => {
    const granted = await NativeAlarmService.requestNotificationPermission();
    setNotificationGranted(granted);
    if (!granted) {
      NativeAlarmService.openNotificationSettings();
    }
  };

  const handleRequestExactAlarm = async () => {
    await NativeAlarmService.requestExactAlarmPermission();
    setTimeout(() => checkDiagnostics(), 1000);
  };

  const handleRequestBatteryWhitelist = async () => {
    await NativeAlarmService.requestIgnoreBatteryOptimization();
    setTimeout(() => checkDiagnostics(), 1000);
  };

  const handleTestRing = async () => {
    setIsTestingAlarm(true);
    await NativeAlarmService.triggerInstantAlarm({
      title: 'CareTracker Test Alarm',
      body: 'Exact hardware alarm test successful. Sound and vibration working.',
    });
    setTimeout(() => {
      setIsTestingAlarm(false);
    }, 10000);
  };

  const handleStopRing = async () => {
    await NativeAlarmService.stopAlarmSound();
    setIsTestingAlarm(false);
  };

  const handleSyncAlarmsNow = async () => {
    const res = await AlarmSyncEngine.syncTodayAlarmsToNative(
      patients,
      todayDoses
    );
    setSyncStatusText(
      `Synced ${res.totalScheduled} alarm slots across ${res.patientsSynced.length} family profiles.`
    );
    setTimeout(() => setSyncStatusText(null), 4000);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerSub}>FAMILY DASHBOARD & DIAGNOSTICS</Text>
        <Text style={styles.title}>Alarm Health</Text>
      </View>

      {/* SECTION 1: ALL-IN-ONE FAMILY CARETAKER DASHBOARD */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Users size={16} color={colors.primary} />
          <Text style={styles.sectionHeading}>FAMILY TODAY OVERVIEW</Text>
        </View>

        {patients.map((pat) => {
          const patDoses = todayDoses.filter((d) => d.patientId === pat.id);
          const taken = patDoses.filter((d) => d.status === 'taken').length;
          const due = patDoses.filter((d) => d.status === 'due').length;
          const total = patDoses.length;
          const progressPercent = total > 0 ? (taken / total) * 100 : 0;

          return (
            <Card key={pat.id} style={styles.familyCard}>
              <View style={styles.familyCardHeader}>
                <View style={styles.patientAvatarGroup}>
                  <View
                    style={[
                      styles.avatarCircle,
                      { backgroundColor: pat.colour || colors.primary },
                    ]}
                  >
                    <Text style={styles.avatarInitial}>
                      {pat.name.charAt(0)}
                    </Text>
                  </View>
                  <View style={styles.patientNameCol}>
                    <Text style={styles.patientName}>{pat.name}</Text>
                    <Text style={styles.patientSub}>
                      {total === 0
                        ? 'No medicines scheduled'
                        : `${taken}/${total} Taken • ${due} Due Now`}
                    </Text>
                  </View>
                </View>

                {/* Alarm Switch for this phone */}
                <View style={styles.alarmToggleCol}>
                  <Text style={styles.alarmToggleLabel}>Alarms</Text>
                  <Switch
                    value={pat.alarmsEnabledOnThisDevice}
                    onValueChange={() => toggleDeviceAlarm(pat.id)}
                    trackColor={{ false: '#CBD5E1', true: colors.primaryLight }}
                    thumbColor={
                      pat.alarmsEnabledOnThisDevice ? colors.primary : '#F1F5F9'
                    }
                  />
                </View>
              </View>

              {/* Mini Progress Bar */}
              {total > 0 && (
                <View style={styles.progressBarTrack}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${progressPercent}%` },
                      due > 0 && styles.progressBarDue,
                    ]}
                  />
                </View>
              )}

              {/* Quick Jump Action */}
              <TouchableOpacity
                style={styles.viewTimelineBtn}
                onPress={() => selectPatient(pat.id)}
              >
                <Text style={styles.viewTimelineText}>
                  View {pat.name.split(' ')[0]}'s Timeline
                </Text>
                <ChevronRight size={14} color={colors.primary} />
              </TouchableOpacity>
            </Card>
          );
        })}
      </View>

      {/* SECTION 2: ANDROID 14/15 HARDWARE ALARM DIAGNOSTICS */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <ShieldCheck size={16} color={colors.primary} />
          <Text style={styles.sectionHeading}>
            ANDROID ALARM RELIABILITY CHECKLIST
          </Text>
        </View>

        {/* Diagnostic 1: Exact Alarms */}
        <Card style={styles.diagCard}>
          <View style={styles.diagRow}>
            <View style={styles.diagIconCol}>
              <Clock
                size={20}
                color={exactAlarmGranted ? colors.statusTaken : '#D97706'}
              />
            </View>
            <View style={styles.diagInfoCol}>
              <Text style={styles.diagTitle}>Exact Alarm Access</Text>
              <Text style={styles.diagDesc}>
                Allows reminders to ring at the exact scheduled minute, even
                when the device is locked in Doze mode.
              </Text>
              <View style={styles.diagStatusBadgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    exactAlarmGranted ? styles.pillGreen : styles.pillAmber,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      exactAlarmGranted
                        ? styles.pillTextGreen
                        : styles.pillTextAmber,
                    ]}
                  >
                    {exactAlarmGranted ? 'Enabled' : 'Action Needed'}
                  </Text>
                </View>
              </View>
            </View>
            {!exactAlarmGranted && (
              <TouchableOpacity
                style={styles.fixBtn}
                onPress={handleRequestExactAlarm}
              >
                <Text style={styles.fixBtnText}>Settings</Text>
              </TouchableOpacity>
            )}
          </View>
        </Card>

        {/* Diagnostic 2: Notifications */}
        <Card style={styles.diagCard}>
          <View style={styles.diagRow}>
            <View style={styles.diagIconCol}>
              <Bell
                size={20}
                color={notificationGranted ? colors.statusTaken : '#DC2626'}
              />
            </View>
            <View style={styles.diagInfoCol}>
              <Text style={styles.diagTitle}>Push Notifications</Text>
              <Text style={styles.diagDesc}>
                Required to display full-screen alarm dialogs and dose action
                buttons.
              </Text>
              <View style={styles.diagStatusBadgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    notificationGranted ? styles.pillGreen : styles.pillRed,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      notificationGranted
                        ? styles.pillTextGreen
                        : styles.pillTextRed,
                    ]}
                  >
                    {notificationGranted ? 'Granted' : 'Permission Missing'}
                  </Text>
                </View>
              </View>
            </View>
            {!notificationGranted && (
              <TouchableOpacity
                style={styles.fixBtn}
                onPress={handleRequestNotification}
              >
                <Text style={styles.fixBtnText}>Allow</Text>
              </TouchableOpacity>
            )}
          </View>
        </Card>

        {/* Diagnostic 3: Battery Optimization */}
        <Card style={styles.diagCard}>
          <View style={styles.diagRow}>
            <View style={styles.diagIconCol}>
              <Battery
                size={20}
                color={batteryIgnored ? colors.statusTaken : '#D97706'}
              />
            </View>
            <View style={styles.diagInfoCol}>
              <Text style={styles.diagTitle}>Battery Optimization Whitelist</Text>
              <Text style={styles.diagDesc}>
                Prevents Android from freezing CareTracker background processes
                overnight.
              </Text>
              <View style={styles.diagStatusBadgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    batteryIgnored ? styles.pillGreen : styles.pillAmber,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      batteryIgnored
                        ? styles.pillTextGreen
                        : styles.pillTextAmber,
                    ]}
                  >
                    {batteryIgnored ? 'Unrestricted' : 'Optimized (May Delay)'}
                  </Text>
                </View>
              </View>
            </View>
            {!batteryIgnored && (
              <TouchableOpacity
                style={styles.fixBtn}
                onPress={handleRequestBatteryWhitelist}
              >
                <Text style={styles.fixBtnText}>Disable</Text>
              </TouchableOpacity>
            )}
          </View>
        </Card>
      </View>

      {/* SECTION 3: OEM PHONE BRAND SETTINGS GUIDE */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Smartphone size={16} color={colors.primary} />
          <Text style={styles.sectionHeading}>
            PHONE BRAND BACKGROUND PERMISSIONS
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.oemTabsRow}
        >
          {Object.keys(OEM_GUIDES).map((key) => {
            const isSelected = selectedOem === key;
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.oemTab,
                  isSelected && styles.oemTabSelected,
                ]}
                onPress={() => setSelectedOem(key)}
              >
                <Text
                  style={[
                    styles.oemTabText,
                    isSelected && styles.oemTabTextSelected,
                  ]}
                >
                  {OEM_GUIDES[key].name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Card style={styles.oemGuideCard}>
          <Text style={styles.oemGuideTitle}>
            {OEM_GUIDES[selectedOem].name} Configuration:
          </Text>
          {OEM_GUIDES[selectedOem].steps.map((step, idx) => (
            <View key={idx} style={styles.oemStepRow}>
              <View style={styles.oemStepBadge}>
                <Text style={styles.oemStepNum}>{idx + 1}</Text>
              </View>
              <Text style={styles.oemStepText}>{step}</Text>
            </View>
          ))}
          <TouchableOpacity
            style={styles.oemActionBtn}
            onPress={handleRequestBatteryWhitelist}
          >
            <Battery size={14} color={colors.primary} />
            <Text style={styles.oemActionBtnText}>
              Open Android Battery Whitelist Prompt
            </Text>
          </TouchableOpacity>
        </Card>
      </View>

      {/* SECTION 3B: SAVED PLACES (GEOFENCING REMINDERS) */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <MapPin size={16} color={colors.primary} />
          <Text style={styles.sectionHeading}>
            SAVED PLACES (GEOFENCE REMINDERS)
          </Text>
        </View>

        <Card style={styles.oemGuideCard}>
          <Text style={styles.testCardTitle}>Home & Clinic Arrival Alerts</Text>
          <Text style={styles.testCardDesc}>
            Save your Home (150m radius) or Clinic (200m radius) to trigger a
            reminder when arriving with pending medicines.
          </Text>

          <View style={styles.placeToggleRow}>
            {(['home', 'clinic'] as SavedPlaceId[]).map((id) => (
              <TouchableOpacity
                key={id}
                style={[
                  styles.oemTab,
                  placeType === id && styles.oemTabSelected,
                ]}
                onPress={() => setPlaceType(id)}
              >
                <Text
                  style={[
                    styles.oemTabText,
                    placeType === id && styles.oemTabTextSelected,
                  ]}
                >
                  {id === 'home' ? 'Home (150m)' : 'Clinic (200m)'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.coordsRow}>
            <View style={styles.coordInput}>
              <AppInput
                label="Latitude"
                value={placeLat}
                onChangeText={setPlaceLat}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.coordInput}>
              <AppInput
                label="Longitude"
                value={placeLng}
                onChangeText={setPlaceLng}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.testButtonsRow}>
            <View style={styles.testBtnWrapper}>
              <AppButton
                title="Save Place"
                size="md"
                onPress={async () => {
                  const perms = await requestLocationPermissions();
                  const lat = parseFloat(placeLat);
                  const lng = parseFloat(placeLng);
                  if (Number.isNaN(lat) || Number.isNaN(lng)) {
                    setGeofenceStatus('Enter valid latitude and longitude.');
                    return;
                  }
                  const updated = await savePlace({
                    id: placeType,
                    label: placeType === 'home' ? 'Home' : 'Clinic / Hospital',
                    latitude: lat,
                    longitude: lng,
                    radiusMeters: DEFAULT_RADIUS_METERS[placeType],
                  });
                  setSavedPlaces(updated);
                  setGeofenceStatus(
                    `Saved ${placeType} (${DEFAULT_RADIUS_METERS[placeType]}m). Location permission: ${perms.fineGranted ? 'Granted' : 'Denied'}.`
                  );
                }}
              />
            </View>
            <TouchableOpacity
              style={styles.stopBtn}
              onPress={async () => {
                const lat = parseFloat(placeLat);
                const lng = parseFloat(placeLng);
                if (Number.isNaN(lat) || Number.isNaN(lng)) return;
                const matched = await checkGeofenceArrivalAndNotify(
                  lat,
                  lng,
                  todayDoses,
                  true
                );
                setGeofenceStatus(
                  matched
                    ? `Triggered arrival alert for ${matched.label}.`
                    : 'No pending doses or outside saved radius.'
                );
              }}
            >
              <Text style={styles.stopBtnText}>Test Arrival</Text>
            </TouchableOpacity>
          </View>

          {savedPlaces.length > 0 && (
            <Text style={styles.savedPlacesSummary}>
              Saved: {savedPlaces.map((p) => `${p.label} (${p.radiusMeters}m)`).join(', ')}
            </Text>
          )}
          {geofenceStatus && (
            <View style={styles.syncNotice}>
              <CheckCircle2 size={14} color={colors.statusTaken} />
              <Text style={styles.syncNoticeText}>{geofenceStatus}</Text>
            </View>
          )}
        </Card>
      </View>

      {/* SECTION 4: HARDWARE TEST & SYNC TOOLS */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Volume2 size={16} color={colors.primary} />
          <Text style={styles.sectionHeading}>HARDWARE ALARM TEST</Text>
        </View>

        <Card style={styles.testCard}>
          <Text style={styles.testCardTitle}>Alarm Ringtone & Hardware Test</Text>
          <Text style={styles.testCardDesc}>
            Choose your default alarm sound and verify Notifee ringtone &
            vibration output.
          </Text>

          <View style={styles.placeToggleRow}>
            {(
              [
                { key: 'caretracker_alarm', label: 'Default Chime' },
                { key: 'loud_siren', label: 'Loud Siren' },
              ] as { key: AlarmSoundKey; label: string }[]
            ).map((opt) => (
              <TouchableOpacity
                key={opt.key}
                style={[
                  styles.oemTab,
                  soundMode === opt.key && styles.oemTabSelected,
                ]}
                onPress={async () => {
                  setSoundMode(opt.key);
                  setCustomRingtoneTitle(null);
                  await setPreferredAlarmSound(opt.key);
                  await AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses);
                }}
              >
                <Text
                  style={[
                    styles.oemTabText,
                    soundMode === opt.key && styles.oemTabTextSelected,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={[
                styles.oemTab,
                soundMode === 'custom' && styles.oemTabSelected,
              ]}
              onPress={async () => {
                const picked = await pickAlarmRingtone();
                if (!picked) return;
                setSoundMode('custom');
                setCustomRingtoneTitle(picked.title);
                await setCustomAlarmRingtone(picked.uri, picked.title);
                const res = await AlarmSyncEngine.syncTodayAlarmsToNative(
                  patients,
                  todayDoses
                );
                setSyncStatusText(
                  `Ringtone "${picked.title}" set & ${res.totalScheduled} alarm(s) synced.`
                );
              }}
            >
              <Text
                style={[
                  styles.oemTabText,
                  soundMode === 'custom' && styles.oemTabTextSelected,
                ]}
              >
                {soundMode === 'custom' && customRingtoneTitle
                  ? `Phone: ${customRingtoneTitle}`
                  : 'Choose Phone Ringtone'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.testButtonsRow}>
            <View style={styles.testBtnWrapper}>
              <AppButton
                title={isTestingAlarm ? 'Testing Ringtone...' : 'Test Ring (10s)'}
                onPress={handleTestRing}
                size="md"
              />
            </View>

            {isTestingAlarm && (
              <TouchableOpacity
                style={styles.stopBtn}
                onPress={handleStopRing}
              >
                <Text style={styles.stopBtnText}>Stop Sound</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Sync Local Doses to AlarmManager */}
          <TouchableOpacity
            style={styles.syncEngineBtn}
            onPress={handleSyncAlarmsNow}
          >
            <RefreshCw size={14} color={colors.primary} />
            <Text style={styles.syncEngineBtnText}>
              Sync Upcoming Alarms to Device
            </Text>
          </TouchableOpacity>

          {syncStatusText && (
            <View style={styles.syncNotice}>
              <CheckCircle2 size={14} color={colors.statusTaken} />
              <Text style={styles.syncNoticeText}>{syncStatusText}</Text>
            </View>
          )}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 70,
  },
  header: {
    marginBottom: spacing.md,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.6,
  },
  familyCard: {
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  familyCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  patientAvatarGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  patientNameCol: {
    flex: 1,
  },
  patientName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  patientSub: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  alarmToggleCol: {
    alignItems: 'center',
  },
  alarmToggleLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 2,
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: colors.background,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.statusTaken,
    borderRadius: 3,
  },
  progressBarDue: {
    backgroundColor: colors.statusDue,
  },
  viewTimelineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  viewTimelineText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  diagCard: {
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  diagIconCol: {
    marginTop: 2,
  },
  diagInfoCol: {
    flex: 1,
  },
  diagTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  diagDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  diagStatusBadgeRow: {
    marginTop: 6,
  },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  pillGreen: {
    backgroundColor: '#DCFCE7',
  },
  pillAmber: {
    backgroundColor: '#FEF3C7',
  },
  pillRed: {
    backgroundColor: '#FEE2E2',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pillTextGreen: {
    color: '#166534',
  },
  pillTextAmber: {
    color: '#92400E',
  },
  pillTextRed: {
    color: '#991B1B',
  },
  fixBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    alignSelf: 'center',
  },
  fixBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  oemTabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.sm,
  },
  oemTab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  oemTabSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  oemTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  oemTabTextSelected: {
    color: '#FFFFFF',
  },
  oemGuideCard: {
    padding: spacing.md,
  },
  oemGuideTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  oemStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.xs + 2,
  },
  oemStepBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  oemStepNum: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  oemStepText: {
    fontSize: 13,
    color: colors.textPrimary,
    flex: 1,
    lineHeight: 18,
  },
  testCard: {
    padding: spacing.md,
  },
  testCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  testCardDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  testButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  testBtnWrapper: {
    flex: 1,
  },
  stopBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: borderRadius.md,
  },
  stopBtnText: {
    color: '#991B1B',
    fontSize: 14,
    fontWeight: '800',
  },
  syncEngineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    marginTop: spacing.md,
  },
  syncEngineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  syncNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    backgroundColor: '#DCFCE7',
    padding: spacing.xs + 2,
    borderRadius: borderRadius.sm,
  },
  syncNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#166534',
  },
  oemActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.sm,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primaryLight,
  },
  oemActionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  placeToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  coordInput: {
    flex: 1,
  },
  savedPlacesSummary: {
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
});
