import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
  AppState,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UserPlus, X } from 'lucide-react-native';
import { useAuthStore } from '../store/useAuthStore';
import { usePatientStore } from '../store/usePatientStore';
import { usePatientManagement } from '../hooks/usePatientManagement';
import { PhoneLoginScreen } from '../screens/auth/PhoneLoginScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { InvitationLoginScreen } from '../screens/auth/InvitationLoginScreen';
import { OnboardingScreen } from '../screens/auth/OnboardingScreen';
import { TodayScreen } from '../screens/today/TodayScreen';
import { MedicinesScreen } from '../screens/medicines/MedicinesScreen';
import { FamilyScreen } from '../screens/family/FamilyScreen';
import { HistoryScreen } from '../screens/history/HistoryScreen';
import { AlarmHealthScreen } from '../screens/health/AlarmHealthScreen';
import { TopPatientBar } from '../components/navigation/TopPatientBar';
import { BottomTabBar, MainTabType } from '../components/navigation/BottomTabBar';
import { PatientFormModal } from '../components/patient/PatientFormModal';
import notifee from '@notifee/react-native';
import {
  registerFcmForegroundListener,
  subscribeFcmTokenRefresh,
  syncFcmToken,
} from '../services/notifications/fcmService';
import {
  flushDoseActionQueue,
  handleNotifeeActionEvent,
} from '../services/notifications/alarmActionHandler';
import { AlarmSyncEngine } from '../services/notifications/alarmSyncEngine';
import { NativeAlarmService } from '../services/notifications/nativeAlarmService';
import { resyncTriggerChannelsForRingerMode } from '../services/notifications/notifeeAlarmService';
import { InvitationService, PendingInviteForMe } from '../services/api/invitationService';
import { PersistentStorage } from '../services/storage/persistentStorage';
import {
  ALARM_TONE_SETUP_DONE_KEY,
  AlarmToneSetupModal,
} from '../components/notifications/AlarmToneSetupModal';
import { SplashOverlay } from '../components/SplashOverlay';
import { colors } from '../theme/colors';

export function RootNavigator({ fromAlarm = false }: { fromAlarm?: boolean }) {
  const insets = useSafeAreaInsets();
  const currentStep = useAuthStore((s) => s.currentStep);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUserId = useAuthStore((s) => s.user?.id);
  const initAuth = useAuthStore((s) => s.initAuth);
  const bootstrapData = usePatientStore((s) => s.bootstrapData);
  const [authHydrated, setAuthHydrated] = useState(false);
  const [currentTab, setCurrentTab] = useState<MainTabType>('today');
  const [isAddPatientModalVisible, setIsAddPatientModalVisible] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<PendingInviteForMe[]>([]);
  const [isConnectingInvite, setIsConnectingInvite] = useState(false);
  const [showAlarmSetupModal, setShowAlarmSetupModal] = useState(false);
  const promptedExactAlarmRef = useRef(false);

  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const { createPatient } = usePatientManagement();

  // Auto-schedule T-5 min pre-reminders & exact Notifee alarms whenever patients or doses change
  useEffect(() => {
    if ((isAuthenticated || currentStep === 'authenticated') && patients.length > 0 && todayDoses.length > 0) {
      AlarmSyncEngine.syncTodayAlarmsToNative(patients, todayDoses, authUserId)
        .then((res) => {
          if (res.exactAlarmMissing && !promptedExactAlarmRef.current) {
            promptedExactAlarmRef.current = true;
            Alert.alert(
              'Enable Exact Medicine Alarms',
              'To ring on time when your phone is locked or offline, allow "Alarms & reminders" for MedTracker.',
              [
                { text: 'Later', style: 'cancel' },
                { text: 'Open Settings', onPress: () => NativeAlarmService.requestExactAlarmPermission() },
              ]
            );
          }
        })
        .catch((err) => console.warn('[ALARM SYNC] Auto-sync failed:', err));
    }
  }, [isAuthenticated, currentStep, patients, todayDoses, authUserId]);

  // Restore authenticated session on app launch
  useEffect(() => {
    initAuth().finally(() => setAuthHydrated(true));
  }, [initAuth]);

  useEffect(() => {
    if (isAuthenticated || currentStep === 'authenticated') {
      bootstrapData();
      InvitationService.getPendingForMe()
        .then(setPendingInvites)
        .catch(() => {});
      flushDoseActionQueue().catch(() => {});
      syncFcmToken().catch(() => {});
      const unsubscribeRefresh = subscribeFcmTokenRefresh();
      const unsubscribeForeground = registerFcmForegroundListener();
      const unsubscribeNotifee = notifee.onForegroundEvent((event) => {
        handleNotifeeActionEvent(event).catch(() => {});
      });
      const appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          flushDoseActionQueue().catch(() => {});
        }
        if (nextState === 'active' || nextState === 'background') {
          resyncTriggerChannelsForRingerMode().catch(() => {});
        }
      });
      const nativeEmitter =
        Platform.OS === 'android' && NativeModules.AlarmBridgeModule
          ? new NativeEventEmitter(NativeModules.AlarmBridgeModule)
          : null;
      const netSub = nativeEmitter?.addListener('onNetworkReconnected', () => {
        flushDoseActionQueue().catch(() => {});
      });
      const ringerSub = nativeEmitter?.addListener('onRingerModeChanged', () => {
        resyncTriggerChannelsForRingerMode().catch(() => {});
      });
      const nativeActionSub = nativeEmitter?.addListener('onNativeDoseAction', (payload: any) => {
        try {
          const meds = JSON.parse(payload?.medicinesJson || '[]');
          const doseIds: string[] = Array.isArray(meds) ? meds.map((m: any) => m?.id).filter(Boolean) : [];
          if (doseIds.length > 0) {
            const store = usePatientStore.getState();
            if (payload?.action === 'TAKEN') store.applyLocalDoseStatus(doseIds, 'taken');
            else if (payload?.action === 'SKIPPED') store.applyLocalDoseStatus(doseIds, 'skipped');
            else if (payload?.action === 'SNOOZED') store.applyLocalSnooze(doseIds, 10);
          }
        } catch {}
        flushDoseActionQueue().catch(() => {});
      });
      return () => {
        unsubscribeRefresh();
        unsubscribeForeground();
        unsubscribeNotifee();
        appStateSub.remove();
        netSub?.remove();
        ringerSub?.remove();
        nativeActionSub?.remove();
      };
    }
    return undefined;
  }, [isAuthenticated, currentStep, bootstrapData]);

  // Calculate total due doses across all patients for the tab badge
  const dueCount = todayDoses.filter((d) => d.status === 'due').length;

  const handleAcceptPendingInvite = async (invite: PendingInviteForMe) => {
    if (isConnectingInvite) return;
    setIsConnectingInvite(true);
    try {
      await InvitationService.acceptInvitationById(invite.inviteId);
      await bootstrapData();
      const freshState = usePatientStore.getState();
      await AlarmSyncEngine.syncTodayAlarmsToNative(
        freshState.patients,
        freshState.todayDoses,
        authUserId
      );
      setPendingInvites((prev) => prev.filter((p) => p.inviteId !== invite.inviteId));
      const setupDone = await PersistentStorage.getItem(ALARM_TONE_SETUP_DONE_KEY);
      if (setupDone !== '1') {
        setShowAlarmSetupModal(true);
      } else {
        Alert.alert(
          'Connected',
          `You are now connected to ${invite.patientName}'s medicine schedule.`
        );
      }
    } catch (err: any) {
      Alert.alert(
        'Unable to Connect',
        err?.response?.data?.error?.message || err?.message || 'Please try again.'
      );
    } finally {
      setIsConnectingInvite(false);
    }
  };

  const renderContent = () => {
    if (currentStep === 'phone') return <PhoneLoginScreen />;
    if (currentStep === 'invite') return <InvitationLoginScreen />;
    if (currentStep === 'otp') return <OtpVerificationScreen />;
    if (currentStep === 'onboarding') return <OnboardingScreen />;

    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" />

      {/* Top Patient Switcher Bar (Visible on Today, Medicines, Family, History) */}
      {currentTab !== 'spike' && (
        <TopPatientBar
          onAddPatientPress={() => setIsAddPatientModalVisible(true)}
        />
      )}

      {/* Auto-Detected Pending Email Invite Banner */}
      {pendingInvites.length > 0 && (
        <View style={styles.inviteBanner}>
          <UserPlus size={18} color={colors.primary} />
          <View style={styles.inviteBannerTextCol}>
            <Text style={styles.inviteBannerTitle} numberOfLines={1}>
              {pendingInvites[0].inviterName} invited you to MedTracker
            </Text>
            <Text style={styles.inviteBannerSub} numberOfLines={1}>
              Profile: {pendingInvites[0].patientName}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.inviteConnectBtn}
            disabled={isConnectingInvite}
            onPress={() => handleAcceptPendingInvite(pendingInvites[0])}
          >
            <Text style={styles.inviteConnectBtnText}>
              {isConnectingInvite ? '...' : 'Connect'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setPendingInvites((prev) => prev.slice(1))}
            style={styles.inviteDismissBtn}
          >
            <X size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Main Tab Screen Content */}
      <View style={styles.screenContainer}>
        {currentTab === 'today' && <TodayScreen />}
        {currentTab === 'medicines' && <MedicinesScreen />}
        {currentTab === 'family' && <FamilyScreen />}
        {currentTab === 'history' && <HistoryScreen />}
        {currentTab === 'spike' && <AlarmHealthScreen />}
      </View>

      {/* Bottom Tab Bar with Inset Protection */}
      <BottomTabBar
        currentTab={currentTab}
        onTabChange={(tab) => setCurrentTab(tab)}
        dueCount={dueCount}
      />

      {/* Quick Add Patient Modal accessible from top bar */}
      <PatientFormModal
        visible={isAddPatientModalVisible}
        onClose={() => setIsAddPatientModalVisible(false)}
        onSave={async (data) => {
          const created = await createPatient(data);
          return !!created;
        }}
      />

      <AlarmToneSetupModal
        visible={showAlarmSetupModal}
        onComplete={async () => {
          setShowAlarmSetupModal(false);
          const freshState = usePatientStore.getState();
          await AlarmSyncEngine.syncTodayAlarmsToNative(
            freshState.patients,
            freshState.todayDoses,
            authUserId
          );
        }}
      />
    </View>
    );
  };

  return (
    <View style={styles.root}>
      {renderContent()}
      <SplashOverlay ready={authHydrated} skip={fromAlarm} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  screenContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  inviteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primaryLight,
    borderBottomWidth: 1,
    borderBottomColor: colors.primaryBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inviteBannerTextCol: {
    flex: 1,
  },
  inviteBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  inviteBannerSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  inviteConnectBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inviteConnectBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  inviteDismissBtn: {
    padding: 4,
  },
});
