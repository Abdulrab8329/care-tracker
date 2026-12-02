import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Users, UserCheck, User, ArrowRight, Volume2 } from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import {
  getAlarmSoundConfig,
  setCustomAlarmRingtone,
  triggerInstantNotifeeAlarm,
} from '../../services/notifications/notifeeAlarmService';
import { pickAlarmRingtone } from '../../services/notifications/ringtonePickerService';
import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const authUser = useAuthStore((s) => s.user);
  const [selectedOption, setSelectedOption] = useState<'self' | 'family' | 'both'>('both');
  const [userName, setUserName] = useState(authUser?.name || '');
  const [contactPhone, setContactPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [ringtoneTitle, setRingtoneTitle] = useState('Default Alarm (System)');
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);

  useEffect(() => {
    getAlarmSoundConfig()
      .then((cfg) => setRingtoneTitle(cfg.title || 'Default Alarm (System)'))
      .catch(() => {});
  }, []);

  const handleFinish = (skipPhone: boolean) => {
    if (!skipPhone && contactPhone.trim()) {
      const digits = contactPhone.replace(/\D/g, '');
      if (digits.length < 10) {
        setPhoneError('Enter a valid 10-digit mobile number or tap Skip');
        return;
      }
    }
    setPhoneError('');
    completeOnboarding(selectedOption, userName, skipPhone ? undefined : contactPhone);
  };

  const options: {
    key: 'self' | 'family' | 'both';
    icon: any;
    title: string;
    subtitle: string;
  }[] = [
    {
      key: 'both',
      icon: Users,
      title: 'Myself & Family Members',
      subtitle: 'Manage my own medicines and help care for elderly parents or family.',
    },
    {
      key: 'family',
      icon: UserCheck,
      title: 'For a Family Member',
      subtitle: 'Set up schedules and reminders for parents, spouse, or kids.',
    },
    {
      key: 'self',
      icon: User,
      title: 'Just for Myself',
      subtitle: 'Personal reminders to never miss my daily doses.',
    },
  ];

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.badgeText}>QUICK SETUP</Text>
          <Text style={styles.title}>Who are you setting up CareTracker for?</Text>
          <Text style={styles.subtitle}>
            You can always add more family members and caretakers later.
          </Text>
        </View>

        {/* Option Cards */}
        <View style={styles.optionsList}>
          {options.map((opt) => {
            const isSelected = selectedOption === opt.key;
            const IconComponent = opt.icon;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.8}
                onPress={() => setSelectedOption(opt.key)}
                style={[
                  styles.optionCard,
                  isSelected && styles.optionCardSelected,
                ]}
              >
                <View
                  style={[
                    styles.iconCircle,
                    isSelected && styles.iconCircleSelected,
                  ]}
                >
                  <IconComponent
                    size={22}
                    color={isSelected ? colors.primary : colors.textSecondary}
                    strokeWidth={2}
                  />
                </View>
                <View style={styles.textContainer}>
                  <Text
                    style={[
                      styles.optionTitle,
                      isSelected && styles.optionTitleSelected,
                    ]}
                  >
                    {opt.title}
                  </Text>
                  <Text style={styles.optionSub}>{opt.subtitle}</Text>
                </View>
                <View
                  style={[
                    styles.radioCircle,
                    isSelected && styles.radioCircleSelected,
                  ]}
                >
                  {isSelected && <View style={styles.radioDot} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Caretaker Name & Optional Contact Phone */}
        <View style={styles.nameSection}>
          <AppInput
            label="Your Name (Caretaker)"
            placeholder="e.g. Ramesh Kumar"
            value={userName}
            onChangeText={setUserName}
            autoCapitalize="words"
          />

          <AppInput
            label="Contact Mobile Number (Optional — No OTP)"
            prefix="+91"
            placeholder="10-digit number for family calls"
            keyboardType="phone-pad"
            maxLength={10}
            value={contactPhone}
            onChangeText={(text) => {
              setContactPhone(text);
              if (phoneError) setPhoneError('');
            }}
            error={phoneError}
          />
        </View>

        {/* Alarm Ringtone Setup */}
        <View style={styles.ringtoneCard}>
          <View style={styles.ringtoneHeader}>
            <View style={styles.ringtoneIconBox}>
              <Volume2 size={18} color={colors.primary} />
            </View>
            <View style={styles.ringtoneInfo}>
              <Text style={styles.ringtoneLabel}>Medicine Alarm Ringtone</Text>
              <Text style={styles.ringtoneTitle} numberOfLines={1}>
                {ringtoneTitle}
              </Text>
            </View>
          </View>
          <View style={styles.ringtoneActions}>
            <TouchableOpacity
              style={styles.ringtoneBtnPrimary}
              activeOpacity={0.8}
              onPress={async () => {
                const picked = await pickAlarmRingtone();
                if (!picked) return;
                setRingtoneTitle(picked.title);
                await setCustomAlarmRingtone(picked.uri, picked.title);
              }}
            >
              <Text style={styles.ringtoneBtnPrimaryText}>Choose Alarm Ringtone</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.ringtoneBtnSecondary}
              activeOpacity={0.8}
              onPress={() => {
                triggerInstantNotifeeAlarm({
                  title: 'MedTracker Alarm Preview',
                  body: 'This is how your medicine alarm will ring.',
                }).catch(() => {});
              }}
            >
              <Text style={styles.ringtoneBtnSecondaryText}>Test Sound</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Submit */}
        <AppButton
          title="Get Started"
          icon={<ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />}
          onPress={() => handleFinish(false)}
          size="lg"
          style={styles.submitBtn}
        />

        {!contactPhone.trim() && (
          <TouchableOpacity
            style={styles.skipPhoneBtn}
            activeOpacity={0.75}
            onPress={() => handleFinish(true)}
          >
            <Text style={styles.skipPhoneText}>Skip phone for now</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    justifyContent: 'center',
  },
  header: {
    marginBottom: spacing.xl,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryLight,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 20,
  },
  optionsList: {
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  optionCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  iconCircleSelected: {
    backgroundColor: colors.surface,
  },
  textContainer: {
    flex: 1,
    marginRight: spacing.sm,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  optionTitleSelected: {
    color: colors.primaryDark,
  },
  optionSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleSelected: {
    borderColor: colors.primary,
  },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
  },
  nameSection: {
    marginBottom: spacing.lg,
  },
  submitBtn: {
    marginTop: spacing.sm,
  },
  skipPhoneBtn: {
    marginTop: spacing.md,
    alignItems: 'center',
    paddingVertical: 8,
  },
  skipPhoneText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
  ringtoneCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  ringtoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ringtoneIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringtoneInfo: {
    flex: 1,
  },
  ringtoneLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  ringtoneTitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  ringtoneActions: {
    flexDirection: 'row',
    gap: 8,
  },
  ringtoneBtnPrimary: {
    flex: 1,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.md,
    paddingVertical: 9,
    alignItems: 'center',
  },
  ringtoneBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  ringtoneBtnSecondary: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: 'center',
  },
  ringtoneBtnSecondaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});
