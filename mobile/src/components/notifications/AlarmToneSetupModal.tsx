import React, { useState, useEffect } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Volume2, Play, Check } from 'lucide-react-native';
import {
  getAlarmSoundConfig,
  setCustomAlarmRingtone,
  triggerInstantNotifeeAlarm,
} from '../../services/notifications/notifeeAlarmService';
import { pickAlarmRingtone } from '../../services/notifications/ringtonePickerService';
import { PersistentStorage } from '../../services/storage/persistentStorage';
import { AppButton } from '../common/AppButton';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export const ALARM_TONE_SETUP_DONE_KEY = 'alarm_tone_setup_done_v1';

interface AlarmToneSetupModalProps {
  visible: boolean;
  onComplete: () => void | Promise<void>;
}

export function AlarmToneSetupModal({ visible, onComplete }: AlarmToneSetupModalProps) {
  const [ringtoneTitle, setRingtoneTitle] = useState('Default Alarm (System)');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      getAlarmSoundConfig()
        .then((cfg) => setRingtoneTitle(cfg.title || 'Default Alarm (System)'))
        .catch(() => {});
    }
  }, [visible]);

  const handleChoose = async () => {
    const picked = await pickAlarmRingtone();
    if (!picked) return;
    setRingtoneTitle(picked.title);
    await setCustomAlarmRingtone(picked.uri, picked.title);
  };

  const handleTest = () => {
    triggerInstantNotifeeAlarm({
      title: 'MedTracker Alarm Preview',
      body: 'This is how your medicine alarm will ring.',
    }).catch(() => {});
  };

  const handleFinish = async () => {
    setSaving(true);
    await PersistentStorage.setItem(ALARM_TONE_SETUP_DONE_KEY, '1').catch(() => {});
    await onComplete();
    setSaving(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleFinish}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Volume2 size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>Set Up Medicine Alarm Sound</Text>
          <Text style={styles.subtitle}>
            Pick a loud ringtone from your phone so you never miss a medicine dose.
          </Text>

          <View style={styles.toneBox}>
            <Text style={styles.toneLabel}>Selected Ringtone</Text>
            <Text style={styles.toneValue} numberOfLines={1}>
              {ringtoneTitle}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.pickBtn} onPress={handleChoose}>
              <Text style={styles.pickBtnText}>Choose Alarm Ringtone</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.testBtn} onPress={handleTest}>
              <Play size={14} color={colors.textSecondary} />
              <Text style={styles.testBtnText}>Test</Text>
            </TouchableOpacity>
          </View>

          <AppButton
            title={saving ? 'Saving...' : 'Save & Continue'}
            icon={<Check size={17} color="#FFFFFF" strokeWidth={2.5} />}
            onPress={handleFinish}
            disabled={saving}
            size="lg"
            style={styles.saveBtn}
          />

          <TouchableOpacity style={styles.skipBtn} onPress={handleFinish} disabled={saving}>
            <Text style={styles.skipText}>Skip (I'm a Caretaker)</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  toneBox: {
    width: '100%',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  toneLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  toneValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
    marginBottom: spacing.md,
  },
  pickBtn: {
    flex: 1,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pickBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  testBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  saveBtn: {
    width: '100%',
  },
  skipBtn: {
    marginTop: spacing.md,
    paddingVertical: 6,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
});
