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
  Switch,
  Modal,
  Pressable,
} from 'react-native';
import {
  Bell,
  Clock,
  Battery,
  Volume2,
  CheckCircle2,
  ChevronRight,
  LogOut,
  MoreVertical,
  RefreshCw,
  ShieldAlert,
  FileText,
  Trash2,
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
import { Card } from '../../components/common/Card';
import { AppButton } from '../../components/common/AppButton';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function ProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const toggleDeviceAlarm = usePatientStore((s) => s.toggleDeviceAlarm);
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
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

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

  const handleConfirmDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This permanently deletes your MedTracker account, patients, medicines, and dose history. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            setIsDeletingAccount(true);
            try {
              await deleteAccount();
            } catch {
              setIsDeletingAccount(false);
              Alert.alert('Delete Failed', 'Could not delete your account. Please try again.');
            }
          },
        },
      ]
    );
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
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={() => setIsProfileMenuOpen(true)}
            accessibilityLabel="Account options"
          >
            <MoreVertical size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </Card>

      <Modal
        visible={isProfileMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsProfileMenuOpen(false)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setIsProfileMenuOpen(false)}>
          <View style={styles.profileMenuCard}>
            <TouchableOpacity
              style={styles.profileMenuItem}
              disabled={isDeletingAccount}
              onPress={() => {
                setIsProfileMenuOpen(false);
                handleConfirmDeleteAccount();
              }}
            >
              <Trash2 size={16} color={colors.error} />
              <Text style={[styles.profileMenuText, { color: colors.error }]}>
                {isDeletingAccount ? 'Deleting Account...' : 'Delete Account'}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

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

        {/* Per-Patient Device Alarm Toggles */}
        {patients.length > 0 && (
          <>
            <View style={styles.permSection}>
              <Text style={styles.permHeading}>Ring Alarms on This Phone</Text>
              {patients.map((p) => (
                <View key={p.id} style={styles.patientAlarmRow}>
                  <View style={styles.ringtoneTextCol}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.rowSub}>
                      {p.alarmsEnabledOnThisDevice
                        ? 'Alarms active on this device'
                        : 'Silenced on this device'}
                    </Text>
                  </View>
                  <Switch
                    value={p.alarmsEnabledOnThisDevice}
                    onValueChange={() => toggleDeviceAlarm(p.id)}
                    trackColor={{ false: colors.cardBorder, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))}
            </View>
            <View style={styles.divider} />
          </>
        )}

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

      {/* SECTION 3: LEGAL & PRIVACY */}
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
        <View style={styles.divider} />
        <TouchableOpacity
          style={styles.legalRow}
          onPress={handleConfirmLogout}
        >
          <View style={styles.accordionTitleRow}>
            <LogOut size={16} color={colors.error} />
            <Text style={[styles.accordionTitle, { color: colors.error }]}>Sign Out</Text>
          </View>
          <ChevronRight size={17} color={colors.error} />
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
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
    alignItems: 'flex-end',
    paddingTop: 96,
    paddingRight: spacing.lg,
  },
  profileMenuCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 6,
    paddingHorizontal: 14,
    elevation: 6,
  },
  profileMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  profileMenuText: {
    fontSize: 14,
    fontWeight: '700',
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
  patientAlarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 10,
  },
});
