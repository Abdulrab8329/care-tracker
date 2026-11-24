import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeartPulse, Info, ArrowRight, KeyRound } from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function PhoneLoginScreen() {
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('9876543210');
  const [error, setError] = useState('');
  const requestOtp = useAuthStore((s) => s.requestOtp);
  const setStep = useAuthStore((s) => s.setStep);

  const handleContinue = () => {
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }
    setError('');
    requestOtp(`+91 ${cleanPhone}`);
  };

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
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardView}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Logo & Hero */}
            <View style={styles.heroSection}>
              <View style={styles.logoBadge}>
                <HeartPulse size={32} color={colors.primary} strokeWidth={2.2} />
              </View>
              <Text style={styles.appName}>CareTracker</Text>
              <Text style={styles.tagline}>
                Free Family Medicine Reminders & Care Management
              </Text>
            </View>

            {/* Login Card */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sign In with Mobile</Text>
              <Text style={styles.cardSub}>
                We will send a 6-digit verification code to your phone.
              </Text>

              <AppInput
                label="Mobile Number"
                prefix="+91"
                placeholder="Enter 10-digit number"
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={(text) => {
                  setPhone(text);
                  if (error) setError('');
                }}
                error={error}
              />

              <AppButton
                title="Get Verification OTP"
                icon={<ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />}
                onPress={handleContinue}
                size="lg"
                style={styles.btn}
              />

              {/* Divider & Invitation Code Option */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <TouchableOpacity
                style={styles.inviteCodeBtn}
                activeOpacity={0.8}
                onPress={() => setStep('invite')}
              >
                <KeyRound size={17} color={colors.primary} strokeWidth={2.2} />
                <Text style={styles.inviteCodeBtnText}>I Have an Invitation Code</Text>
              </TouchableOpacity>

              <View style={styles.mockBanner}>
                <Info size={15} color={colors.primaryDark} strokeWidth={2} style={styles.mockIcon} />
                <Text style={styles.mockText}>
                  <Text style={styles.mockBold}>Mock Mode Active:</Text> Pre-filled with test number. Any number works!
                </Text>
              </View>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>
                By continuing, you agree to CareTracker's Terms & Privacy Policy. Independent of clinics & hospitals.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </TouchableWithoutFeedback>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    justifyContent: 'center',
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  logoIcon: {
    fontSize: 30,
  },
  appName: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 280,
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
    lineHeight: 18,
  },
  btn: {
    marginTop: spacing.sm,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.md,
    gap: spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.cardBorder,
  },
  dividerText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.5,
  },
  inviteCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.lg,
  },
  inviteCodeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  mockBanner: {
    marginTop: spacing.lg,
    backgroundColor: colors.primaryLight,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mockIcon: {
    marginTop: 1,
  },
  mockText: {
    flex: 1,
    fontSize: 12,
    color: colors.primaryDark,
    lineHeight: 16,
  },
  mockBold: {
    fontWeight: '700',
  },
  footer: {
    marginTop: spacing.xl,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 300,
  },
});
