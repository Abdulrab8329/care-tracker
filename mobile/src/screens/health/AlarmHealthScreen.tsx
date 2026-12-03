import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  Linking,
} from 'react-native';
import {
  Bell,
  Clock,
  Battery,
  Volume2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  FileText,
} from 'lucide-react-native';
import { API_HOST } from '../../services/api/apiClient';
import { useAuthStore } from '../../store/useAuthStore';
import { usePatientStore } from '../../store/usePatientStore';
import { NativeAlarmService } from '../../services/notifications/nativeAlarmService';
import { AlarmSyncEngine } from '../../services/notifications/alarmSyncEngine';
import {
  AlarmSoundConfig,
  getAlarmSoundConfig,
  resetAlarmRingtoneToDefault,
  setCustomAlarmRingtone,
} from '../../services/notifications/notifeeAlarmService';
import { pickAlarmRingtone } from '../../services/notifications/ringtonePickerService';
import { AlarmToneSetupModal } from '../../components/notifications/AlarmToneSetupModal';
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

const OEM_GUIDES: Record<string, { name: string; steps: string[] }> = {
  xiaomi: {
    name: 'Xiaomi (MIUI / HyperOS)',
    steps: [
      'Settings → Apps → Manage Apps → MedTracker.',
      'Enable "Autostart / Background Autostart".',
      'Battery Saver → Select "No Restrictions".',
      'Other Permissions → Enable "Display pop-up windows while running in the background".',
    ],
  },
  oppo: {
    name: 'Oppo / Realme (ColorOS)',
    steps: [
      'Settings → App Management → MedTracker.',
      'Battery Usage → Allow background activity & auto-launch.',
      'Enable "Display over other apps" in App Permissions.',
    ],
  },
  vivo: {
    name: 'Vivo / iQOO (FuntouchOS)',
    steps: [
      'Settings → Battery → Background power consumption → High.',
      'iManager → App manager → Autostart manager → Allow MedTracker.',
      'Enable background pop-up windows in App Permissions.',
    ],
  },
  oneplus: {
    name: 'OnePlus (OxygenOS)',
    steps: [
      'Settings → Apps → MedTracker → Battery → Allow background activity & auto-launch.',
      'Battery → Advanced settings → Optimize battery use → Don\'t optimize.',
    ],
  },
  samsung: {
    name: 'Samsung',
    steps: [
      'Settings → Apps → MedTracker → Battery → Unrestricted.',
      'Device Care → Battery → Background usage limits → Never sleeping apps.',
    ],
  },
};

export function ProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const isNative = NativeAlarmService.isNativeModuleAvailable();

  const [notificationGranted, setNotificationGranted] = useState<boolean | null>(null);
  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean | null>(null);
  const [batteryIgnored, setBatteryIgnored] = useState<boolean | null>(null);

  const [soundConfig, setSoundConfig] = useState<AlarmSoundConfig>({
    mode: 'system_default',
    title: 'Default Alarm (System)',
    channelVersion: 1,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isTestingAlarm, setIsTestingAlarm] = useState(false);
  const [isSetupModalVisible, setIsSetupModalVisible] = useState(false);

  const [isBatteryGuideOpen, setIsBatteryGuideOpen] = useState(false);
  const [selectedOem, setSelectedOem] = useState<string>('xiaomi');

  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [placeType, setPlaceType] = useState<SavedPlaceId>('home');
  const [placeLat, setPlaceLat] = useState('12.9716');
  const [placeLng, setPlaceLng] = useState('77.5946');
  const [geofenceStatus, setGeofenceStatus] = useState<string | null>(null);

  const checkDiagnostics = useCallback(async () => {
    if (!isNative) return;
    try {
      const [notif, exact, battery] = await Promise.all([
        NativeAlarmService.checkNotificationPermission(),
        NativeAlarmService.checkExactAlarmPermission(),
        NativeAlarmService.checkBatteryOptimization(),
      ]);
      setNotificationGranted(notif);
      setExactAlarmGranted(exact);
      setBatteryIgnored(battery);
    } catch {
      // Ignore transient diagnostic errors
    }
  }, [isNative]);

  useEffect(() => {
    checkDiagnostics();
    getAlarmSoundConfig().then(setSoundConfig).catch(() => {});
    getSavedPlaces().then(setSavedPlaces).catch(() => {});
  }, [checkDiagnostics]);

  const handleFixPermissions = async () => {
    if (!notificationGranted) {
      const granted = await NativeAlarmService.requestNotificationPermission();
      if (!granted) NativeAlarmService.openNotificationSettings();
    } else if (!exactAlarmGranted) {
      await NativeAlarmService.requestExactAlarmPermission();
    } else if (!batteryIgnored) {
      await NativeAlarmService.requestIgnoreBatteryOptimization();
    }
    setTimeout(() => checkDiagnostics(), 1000);
  };

  const handleChangeRingtone = async () => {
    const picked = await pickAlarmRingtone();
    if (!picked) return;
    const updated = await setCustomAlarmRingtone(picked.uri, picked.title);
    setSoundConfig(updated);
    const res = await AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses, user?.id);
    setStatusMessage(`Ringtone "${picked.title}" set & ${res.totalScheduled} alarm(s) synced.`);
  };

  const handleResetRingtone = async () => {
    const updated = await resetAlarmRingtoneToDefault();
    setSoundConfig(updated);
    const res = await AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses, user?.id);
    setStatusMessage(`Reset to ${updated.title} & synced ${res.totalScheduled} alarm(s).`);
  };

  const handleTestAlarm = async () => {
    setIsTestingAlarm(true);
    await NativeAlarmService.triggerInstantAlarm({
      title: 'MedTracker Test Alarm',
      body: 'Alarm sound and vibration check successful.',
    });
    setTimeout(() => setIsTestingAlarm(false), 3000);
  };

  const handleSyncAlarms = async () => {
    const res = await AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses, user?.id);
    setStatusMessage(`Synced ${res.totalScheduled} upcoming alarm(s) to this device.`);
  };

  const handleConfirmLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of MedTracker?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const allPermissionsOk =
    notificationGranted !== false &&
    exactAlarmGranted !== false &&
    batteryIgnored !== false;

  const initials = (user?.name || user?.email || 'M')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* SECTION 1: PROFILE HEADER CARD */}
      <Card style={styles.profileCard}>
        <View style={styles.profileRow}>
          {user?.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitials}>{initials}</Text>
            </View>
          )}
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {user?.name || 'MedTracker User'}
            </Text>
            <Text style={styles.profileEmail} numberOfLines={1}>
              {user?.email || user?.phone || 'Signed in with Google'}
            </Text>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>
                Caretaker & Patient • {patients.length} Profile{patients.length === 1 ? '' : 's'}
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleConfirmLogout}>
            <LogOut size={16} color="#DC2626" />
          </TouchableOpacity>
        </View>
      </Card>

      {/* SECTION 2: ALARM & SOUND SETTINGS */}
      <Text style={styles.sectionHeading}>ALARM & SOUND SETTINGS</Text>
      <Card style={styles.settingsCard}>
        {/* Alarm Ringtone Row */}
        <View style={styles.ringtoneRow}>
          <View style={styles.ringtoneIconBox}>
            <Volume2 size={18} color={colors.primary} />
          </View>
          <View style={styles.ringtoneTextCol}>
            <Text style={styles.rowTitle}>Alarm Ringtone</Text>
            <Text style={styles.rowSub} numberOfLines={1}>
              {soundConfig.title || 'Default Alarm (System)'}
            </Text>
          </View>
          <View style={styles.ringtoneActions}>
            {soundConfig.mode === 'custom' && (
              <TouchableOpacity style={styles.resetBtn} onPress={handleResetRingtone}>
                <Text style={styles.resetBtnText}>Reset</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.changeBtn} onPress={handleChangeRingtone}>
              <Text style={styles.changeBtnText}>Change</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.divider} />

        {/* Compact Permission Pills */}
        <View style={styles.permSection}>
          <View style={styles.permHeaderRow}>
            <Text style={styles.permHeading}>Device Permissions</Text>
            {!allPermissionsOk && (
              <TouchableOpacity style={styles.fixAllBtn} onPress={handleFixPermissions}>
                <ShieldAlert size={13} color="#FFFFFF" />
                <Text style={styles.fixAllBtnText}>Fix Permissions</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.permPillsRow}>
            <View style={[styles.permPill, notificationGranted ? styles.pillOk : styles.pillWarn]}>
              <Bell size={12} color={notificationGranted ? '#15803D' : '#B45309'} />
              <Text style={[styles.permPillText, notificationGranted ? styles.textOk : styles.textWarn]}>
                Notifications
              </Text>
            </View>
            <View style={[styles.permPill, exactAlarmGranted ? styles.pillOk : styles.pillWarn]}>
              <Clock size={12} color={exactAlarmGranted ? '#15803D' : '#B45309'} />
              <Text style={[styles.permPillText, exactAlarmGranted ? styles.textOk : styles.textWarn]}>
                Exact Alarms
              </Text>
            </View>
            <View style={[styles.permPill, batteryIgnored ? styles.pillOk : styles.pillWarn]}>
              <Battery size={12} color={batteryIgnored ? '#15803D' : '#B45309'} />
              <Text style={[styles.permPillText, batteryIgnored ? styles.textOk : styles.textWarn]}>
                Unrestricted Battery
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.divider} />

        {/* Test Alarm & Sync Row */}
        <View style={styles.actionButtonsRow}>
          <View style={styles.flexOne}>
            <AppButton
              title={isTestingAlarm ? 'Ringing...' : 'Test Alarm'}
              onPress={handleTestAlarm}
              size="md"
            />
          </View>
          <TouchableOpacity style={styles.syncChipBtn} onPress={handleSyncAlarms}>
            <RefreshCw size={15} color={colors.primary} />
            <Text style={styles.syncChipText}>Sync Alarms</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.wizardLinkBtn}
          onPress={() => setIsSetupModalVisible(true)}
        >
          <Text style={styles.wizardLinkText}>Open Alarm Sound Setup Wizard</Text>
        </TouchableOpacity>

        {statusMessage && (
          <View style={styles.noticeBanner}>
            <CheckCircle2 size={14} color="#15803D" />
            <Text style={styles.noticeText}>{statusMessage}</Text>
          </View>
        )}
      </Card>

      {/* SECTION 3: COLLAPSIBLE DEVICE BATTERY GUIDE */}
      <Card style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          onPress={() => setIsBatteryGuideOpen((v) => !v)}
        >
          <View style={styles.accordionTitleRow}>
            <Smartphone size={17} color={colors.primary} />
            <Text style={styles.accordionTitle}>Device Battery & Autostart Guide</Text>
          </View>
          {isBatteryGuideOpen ? (
            <ChevronUp size={18} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </TouchableOpacity>

        {isBatteryGuideOpen && (
          <View style={styles.accordionBody}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.oemTabsRow}
            >
              {Object.keys(OEM_GUIDES).map((key) => {
                const active = selectedOem === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.oemTab, active && styles.oemTabSelected]}
                    onPress={() => setSelectedOem(key)}
                  >
                    <Text style={[styles.oemTabText, active && styles.oemTabTextSelected]}>
                      {OEM_GUIDES[key].name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {OEM_GUIDES[selectedOem].steps.map((step, idx) => (
              <View key={idx} style={styles.oemStepRow}>
                <View style={styles.oemStepBadge}>
                  <Text style={styles.oemStepNum}>{idx + 1}</Text>
                </View>
                <Text style={styles.oemStepText}>{step}</Text>
              </View>
            ))}

            <TouchableOpacity
              style={styles.batteryPromptBtn}
              onPress={() => {
                NativeAlarmService.requestIgnoreBatteryOptimization();
                setTimeout(() => checkDiagnostics(), 1000);
              }}
            >
              <Battery size={14} color={colors.primary} />
              <Text style={styles.batteryPromptText}>Open Battery Whitelist Prompt</Text>
            </TouchableOpacity>
          </View>
        )}
      </Card>

      {/* SECTION 4: ADVANCED — SAVED PLACES (COLLAPSIBLE) */}
      <Card style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          onPress={() => setIsAdvancedOpen((v) => !v)}
        >
          <View style={styles.accordionTitleRow}>
            <MapPin size={17} color={colors.primary} />
            <Text style={styles.accordionTitle}>Advanced: Saved Places (Geofence)</Text>
          </View>
          {isAdvancedOpen ? (
            <ChevronUp size={18} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </TouchableOpacity>

        {isAdvancedOpen && (
          <View style={styles.accordionBody}>
            <Text style={styles.rowSub}>
              Trigger an arrival reminder at Home (150m) or Clinic (200m) when doses are pending.
            </Text>
            <View style={styles.placeToggleRow}>
              {(['home', 'clinic'] as SavedPlaceId[]).map((id) => (
                <TouchableOpacity
                  key={id}
                  style={[styles.oemTab, placeType === id && styles.oemTabSelected]}
                  onPress={() => setPlaceType(id)}
                >
                  <Text style={[styles.oemTabText, placeType === id && styles.oemTabTextSelected]}>
                    {id === 'home' ? 'Home (150m)' : 'Clinic (200m)'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.coordsRow}>
              <View style={styles.flexOne}>
                <AppInput
                  label="Latitude"
                  value={placeLat}
                  onChangeText={setPlaceLat}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.flexOne}>
                <AppInput
                  label="Longitude"
                  value={placeLng}
                  onChangeText={setPlaceLng}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.actionButtonsRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Save Place"
                  size="md"
                  onPress={async () => {
                    const perms = await requestLocationPermissions();
                    const lat = parseFloat(placeLat);
                    const lng = parseFloat(placeLng);
                    if (Number.isNaN(lat) || Number.isNaN(lng)) return;
                    const updated = await savePlace({
                      id: placeType,
                      label: placeType === 'home' ? 'Home' : 'Clinic / Hospital',
                      latitude: lat,
                      longitude: lng,
                      radiusMeters: DEFAULT_RADIUS_METERS[placeType],
                    });
                    setSavedPlaces(updated);
                    setGeofenceStatus(
                      `Saved ${placeType}. Location: ${perms.fineGranted ? 'Allowed' : 'Denied'}.`
                    );
                  }}
                />
              </View>
              <TouchableOpacity
                style={styles.syncChipBtn}
                onPress={async () => {
                  const lat = parseFloat(placeLat);
                  const lng = parseFloat(placeLng);
                  if (Number.isNaN(lat) || Number.isNaN(lng)) return;
                  const matched = await checkGeofenceArrivalAndNotify(lat, lng, todayDoses, true);
                  setGeofenceStatus(
                    matched ? `Triggered arrival alert for ${matched.label}.` : 'No pending doses.'
                  );
                }}
              >
                <Text style={styles.syncChipText}>Test</Text>
              </TouchableOpacity>
            </View>

            {savedPlaces.length > 0 && (
              <Text style={styles.savedPlacesText}>
                Saved: {savedPlaces.map((p) => `${p.label} (${p.radiusMeters}m)`).join(', ')}
              </Text>
            )}
            {geofenceStatus && (
              <View style={styles.noticeBanner}>
                <CheckCircle2 size={14} color="#15803D" />
                <Text style={styles.noticeText}>{geofenceStatus}</Text>
              </View>
            )}
          </View>
        )}
      </Card>

      {/* SECTION 5: LEGAL & PRIVACY */}
      <Card style={styles.settingsCard}>
        <TouchableOpacity
          style={styles.legalRow}
          onPress={() => Linking.openURL(`${API_HOST}/privacy`)}
        >
          <View style={styles.accordionTitleRow}>
            <FileText size={16} color={colors.primary} />
            <Text style={styles.accordionTitle}>Privacy Policy</Text>
          </View>
          <ChevronRight size={17} color={colors.textSecondary} />
        </TouchableOpacity>
        <View style={styles.divider} />
        <TouchableOpacity
          style={styles.legalRow}
          onPress={() => Linking.openURL(`${API_HOST}/terms`)}
        >
          <View style={styles.accordionTitleRow}>
            <FileText size={16} color={colors.primary} />
            <Text style={styles.accordionTitle}>Terms & Conditions</Text>
          </View>
          <ChevronRight size={17} color={colors.textSecondary} />
        </TouchableOpacity>
      </Card>

      <AlarmToneSetupModal
        visible={isSetupModalVisible}
        onComplete={async () => {
          setIsSetupModalVisible(false);
          const cfg = await getAlarmSoundConfig();
          setSoundConfig(cfg);
          const res = await AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses, user?.id);
          setStatusMessage(`Ringtone "${cfg.title}" active & ${res.totalScheduled} alarm(s) synced.`);
        }}
      />
    </ScrollView>
  );
}

export const AlarmHealthScreen = ProfileScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 70,
  },
  profileCard: {
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  profileEmail: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  rolePill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  logoutBtn: {
    padding: 10,
    borderRadius: borderRadius.md,
    backgroundColor: '#FEF2F2',
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  settingsCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  ringtoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ringtoneIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringtoneTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  rowSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  ringtoneActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  changeBtn: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.md,
  },
  changeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.cardBorder,
    marginVertical: spacing.md,
  },
  permSection: {
    gap: 8,
  },
  permHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  permHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  fixAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
  },
  fixAllBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  permPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  permPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  pillOk: {
    backgroundColor: '#DCFCE7',
  },
  pillWarn: {
    backgroundColor: '#FEF3C7',
  },
  permPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  textOk: {
    color: '#15803D',
  },
  textWarn: {
    color: '#B45309',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  syncChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: borderRadius.md,
  },
  syncChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    backgroundColor: '#DCFCE7',
    padding: spacing.xs + 2,
    borderRadius: borderRadius.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#166534',
  },
  accordionCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accordionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  accordionBody: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  oemTabsRow: {
    gap: 8,
    paddingBottom: 4,
  },
  oemTab: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  oemTabSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primaryBorder,
  },
  oemTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  oemTabTextSelected: {
    color: colors.primary,
    fontWeight: '700',
  },
  oemStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  oemStepBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oemStepNum: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  oemStepText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  batteryPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primaryLight,
  },
  batteryPromptText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  placeToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  savedPlacesText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  wizardLinkBtn: {
    marginTop: spacing.sm,
    alignItems: 'center',
    paddingVertical: 6,
  },
  wizardLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});
