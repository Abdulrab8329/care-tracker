import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, Info } from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { AppButton } from '../../components/common/AppButton';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function OtpVerificationScreen() {
  const insets = useSafeAreaInsets();
  const [digits, setDigits] = useState(['1', '2', '3', '4', '5', '6']);
  const [error, setError] = useState('');
  const [timer, setTimer] = useState(30);

  const inputRefs = useRef<any[]>([]);

  const pendingPhone = useAuthStore((s) => s.pendingPhone);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleDigitChange = (index: number, value: string) => {
    if (value.length > 1) {
      value = value.charAt(value.length - 1);
    }

    const nextDigits = [...digits];
    nextDigits[index] = value;
    setDigits(nextDigits);
    if (error) setError('');

    // Advance to next box if digit entered
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    // Auto verify if complete
    if (nextDigits.every((d) => d.length > 0) && index === 5) {
      const fullCode = nextDigits.join('');
      submitCode(fullCode);
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const submitCode = async (code: string) => {
    if (code.length !== 6) {
      setError('Please enter all 6 digits');
      return;
    }
    const success = await verifyOtp(code);
    if (!success) {
      setError('Invalid code. Use pilot code 123456');
    }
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <TouchableOpacity onPress={logout} style={styles.backBtn}>
            <ArrowLeft size={16} color={colors.primary} strokeWidth={2.5} style={styles.backIcon} />
            <Text style={styles.backBtnText}>Change Number</Text>
          </TouchableOpacity>

          <View style={styles.hero}>
            <Text style={styles.title}>Verification Code</Text>
            <Text style={styles.subtitle}>
              We sent a 6-digit code to{' '}
              <Text style={styles.phoneHighlight}>
                {pendingPhone || '+91 98765 43210'}
              </Text>
            </Text>
          </View>

          {/* 6 Digit Input Boxes */}
          <View style={styles.otpRow}>
            {digits.map((digit, index) => (
              <TextInput
                key={index}
                ref={(ref) => {
                  inputRefs.current[index] = ref;
                }}
                style={[
                  styles.otpBox,
                  digit ? styles.otpBoxFilled : null,
                  error ? styles.otpBoxError : null,
                ]}
                keyboardType="number-pad"
                maxLength={1}
                value={digit}
                onChangeText={(val) => handleDigitChange(index, val)}
                onKeyPress={({ nativeEvent }) =>
                  handleKeyPress(index, nativeEvent.key)
                }
                textAlign="center"
              />
            ))}
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {/* Action Buttons */}
          <AppButton
            title="Verify & Continue"
            icon={<ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />}
            onPress={() => submitCode(digits.join(''))}
            size="lg"
            style={styles.submitBtn}
          />

          {/* Resend Timer */}
          <View style={styles.resendRow}>
            {timer > 0 ? (
              <Text style={styles.timerText}>
                Resend code in <Text style={styles.timerBold}>{timer}s</Text>
              </Text>
            ) : (
              <TouchableOpacity onPress={() => setTimer(30)}>
                <Text style={styles.resendLink}>Resend Code</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Mock Helper */}
          <View style={styles.mockBanner}>
            <Info size={15} color={colors.primaryDark} strokeWidth={2} style={styles.mockIcon} />
            <Text style={styles.mockText}>
              <Text style={styles.mockBold}>Mock Code:</Text> Default code{' '}
              <Text style={styles.codePill}>123456</Text> is pre-filled. Tap Verify to proceed!
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: spacing.xl,
    paddingVertical: spacing.xs,
  },
  backIcon: {
    marginRight: 6,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  hero: {
    marginBottom: spacing.xl,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing.xs + 2,
    lineHeight: 20,
  },
  phoneHighlight: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  otpBox: {
    flex: 1,
    maxWidth: 48,
    height: 56,
    marginHorizontal: 3,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  otpBoxFilled: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  otpBoxError: {
    borderColor: colors.statusMissed,
  },
  errorText: {
    fontSize: 13,
    color: colors.statusMissed,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  submitBtn: {
    marginTop: spacing.sm,
  },
  resendRow: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  timerText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  timerBold: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  resendLink: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  mockBanner: {
    marginTop: spacing.xl,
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
  codePill: {
    backgroundColor: '#FFFFFF',
    fontWeight: '800',
    color: colors.primaryDark,
    paddingHorizontal: 4,
  },
});
