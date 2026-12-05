import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  ActivityIndicator,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  KeyRound,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  X,
  Lock,
} from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { API_HOST } from '../../services/api/apiClient';
import { AppButton } from '../../components/common/AppButton';
import { PatientAvatar } from '../../components/common/PatientAvatar';
import { InvitationService, InvitationValidationResult } from '../../services/api/invitationService';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function InvitationLoginScreen() {
  const insets = useSafeAreaInsets();
  const setStep = useAuthStore((s) => s.setStep);
  const loginWithGoogleAndAcceptInvite = useAuthStore((s) => s.loginWithGoogleAndAcceptInvite);

  const inputRef = useRef<TextInput>(null);
  const [code, setCode] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<InvitationValidationResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Validate code (auto-called when 8 characters are entered)
  const validateFormattedCode = async (formattedCode: string) => {
    Keyboard.dismiss();
    setIsValidating(true);
    setErrorMessage('');
    try {
      const res = await InvitationService.validate(formattedCode);
      setValidationResult(res);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        'Invalid or expired invitation code';
      setErrorMessage(msg);
      setValidationResult(null);
    } finally {
      setIsValidating(false);
    }
  };

  // Format code as CT-XXXX-XXXX
  const handleCodeChange = (text: string) => {
    let clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length > 8 && clean.startsWith('CT')) {
      clean = clean.slice(2);
    }
    if (clean.length > 8) {
      clean = clean.slice(0, 8);
    }

    const formatted =
      clean.length > 4
        ? `CT-${clean.slice(0, 4)}-${clean.slice(4)}`
        : clean.length > 0
          ? `CT-${clean}`
          : '';

    setCode(formatted);
    if (validationResult) setValidationResult(null);
    if (errorMessage) setErrorMessage('');

    if (clean.length === 8) {
      validateFormattedCode(formatted);
    }
  };

  const handleClearCode = () => {
    setCode('');
    setValidationResult(null);
    setErrorMessage('');
    inputRef.current?.focus();
  };

  // Sign in with Google & accept invitation
  const handleGoogleJoin = async () => {
    setIsSubmitting(true);
    setErrorMessage('');

    const res = await loginWithGoogleAndAcceptInvite(code);
    if (!res.success) {
      setErrorMessage(res.error || 'Unable to join patient profile');
      setIsSubmitting(false);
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
            {/* Header with Back Button */}
            <View style={styles.topRow}>
              <TouchableOpacity
                onPress={() => setStep('phone')}
                style={styles.backButton}
                activeOpacity={0.7}
              >
                <ArrowLeft size={20} color={colors.textPrimary} />
                <Text style={styles.backText}>Back to Sign In</Text>
              </TouchableOpacity>
            </View>

            {/* Hero Section */}
            <View style={styles.heroSection}>
              <View style={styles.logoBadge}>
                <KeyRound size={28} color={colors.primary} strokeWidth={2.2} />
              </View>
              <Text style={styles.appName}>Join with Invitation</Text>
              <Text style={styles.tagline}>
                Enter the invitation code shared by your family member or caretaker.
              </Text>
            </View>

            {/* Card */}
            <View style={styles.card}>
              <View style={styles.stepHeaderRow}>
                <Text style={styles.stepPill}>
                  {validationResult ? 'STEP 2 OF 2 • CONFIRM & JOIN' : 'STEP 1 OF 2 • ENTER CODE'}
                </Text>
                {isValidating && (
                  <View style={styles.checkingRow}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.checkingText}>Verifying...</Text>
                  </View>
                )}
              </View>

              <View
                style={[
                  styles.codeBox,
                  !!validationResult && styles.codeBoxVerified,
                  !!errorMessage && styles.codeBoxError,
                ]}
              >
                <TextInput
                  ref={inputRef}
                  placeholder="CT-XXXX-XXXX"
                  placeholderTextColor={colors.textMuted}
                  value={code}
                  onChangeText={handleCodeChange}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={14}
                  editable={!isValidating && !isSubmitting}
                  style={styles.codeTextInput}
                />
                {code.length > 0 && !isValidating && (
                  <TouchableOpacity
                    onPress={handleClearCode}
                    style={styles.clearCodeBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>

              {!validationResult && !errorMessage && (
                <Text style={styles.helperHint}>
                  Verifies automatically once all 8 characters are entered.
                </Text>
              )}

              {/* Verified Care Pass Card */}
              {validationResult && (
                <View style={styles.previewBox}>
                  <View style={styles.previewHeader}>
                    <CheckCircle2 size={16} color="#16A34A" strokeWidth={2.5} />
                    <Text style={styles.previewTitle}>INVITATION VERIFIED</Text>
                  </View>

                  <View style={styles.patientPreviewRow}>
                    <PatientAvatar
                      name={validationResult.patient.name}
                      color={validationResult.patient.colour}
                      size={48}
                    />
                    <View style={styles.patientPreviewInfo}>
                      <Text style={styles.patientName}>{validationResult.patient.name}</Text>
                      <Text style={styles.patientMeta}>
                        Shared by <Text style={styles.bold}>{validationResult.inviterName}</Text>
                      </Text>
                    </View>
                  </View>

                  {validationResult.requiresPhoneMatch && (
                    <View style={styles.phoneLockNotice}>
                      <ShieldCheck size={14} color={colors.primary} />
                      <Text style={styles.phoneLockText}>
                        Reserved for {validationResult.targetPhone}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {/* Error Banner */}
              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* One-Tap Google Sign-In & Join */}
              {validationResult && (
                <View style={styles.formSection}>
                  <AppButton
                    title={isSubmitting ? 'Linking Profile...' : 'Continue with Google & Join'}
                    icon={!isSubmitting && <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />}
                    onPress={handleGoogleJoin}
                    disabled={isSubmitting}
                    size="lg"
                  />
                  <View style={styles.trustRow}>
                    <Lock size={12} color={colors.textMuted} />
                    <Text style={styles.trustText}>
                      Links securely to your Google account — no OTP needed
                    </Text>
                  </View>
                </View>
              )}
            </View>

            <View style={styles.legalFooter}>
              <Text style={styles.legalText}>
                <Text style={styles.legalLink} onPress={() => Linking.openURL(`${API_HOST}/terms`)}>
                  Terms & Conditions
                </Text>
                {'  •  '}
                <Text style={styles.legalLink} onPress={() => Linking.openURL(`${API_HOST}/privacy`)}>
                  Privacy Policy
                </Text>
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
  topRow: {
    marginBottom: spacing.md,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignSelf: 'flex-start',
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  backText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
  },
  appName: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 18,
    paddingHorizontal: spacing.md,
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
    shadowRadius: 12,
    elevation: 3,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  stepPill: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.6,
  },
  checkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkingText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    height: 56,
  },
  codeBoxVerified: {
    borderColor: '#16A34A',
    backgroundColor: '#F8FAFC',
  },
  codeBoxError: {
    borderColor: '#DC2626',
    backgroundColor: '#FEF2F2',
  },
  codeTextInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 2.5,
    textAlign: 'center',
    paddingVertical: 0,
  },
  clearCodeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  previewBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  previewTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#166534',
    letterSpacing: 0.5,
  },
  patientPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  patientPreviewInfo: {
    flex: 1,
  },
  patientName: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  patientMeta: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  bold: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  phoneLockNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#DCFCE7',
  },
  phoneLockText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
    textAlign: 'center',
  },
  formSection: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  trustText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '500',
  },
  legalFooter: {
    marginTop: spacing.lg,
    alignItems: 'center',
  },
  legalText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  legalLink: {
    color: colors.primary,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});