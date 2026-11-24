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
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyRound, ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, UserCheck } from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { Card } from '../../components/common/Card';
import { PatientAvatar } from '../../components/common/PatientAvatar';
import { InvitationService, InvitationValidationResult } from '../../services/api/invitationService';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function InvitationLoginScreen() {
  const insets = useSafeAreaInsets();
  const setStep = useAuthStore((s) => s.setStep);
  const registerWithInvite = useAuthStore((s) => s.registerWithInvite);

  const [code, setCode] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<InvitationValidationResult | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Handle Code Input formatting
  const handleCodeChange = (text: string) => {
    let clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length > 8 && clean.startsWith('CT')) {
      clean = clean.slice(2);
    }
    if (clean.length > 8) {
      clean = clean.slice(0, 8);
    }

    if (clean.length > 4) {
      setCode(`CT-${clean.slice(0, 4)}-${clean.slice(4)}`);
    } else if (clean.length > 0) {
      setCode(`CT-${clean}`);
    } else {
      setCode('');
    }

    // Reset validation if code changes
    if (validationResult) {
      setValidationResult(null);
    }
    if (errorMessage) {
      setErrorMessage('');
    }
  };

  // Validate Code Pre-flight
  const handleValidateCode = async () => {
    const raw = code.replace(/[^A-Z0-9]/g, '');
    if (raw.length < 8) {
      setErrorMessage('Please enter an 8-character code (e.g. CT-8K4P-92MX)');
      return;
    }

    setIsValidating(true);
    setErrorMessage('');
    try {
      const res = await InvitationService.validate(code);
      setValidationResult(res);
      if (res.targetPhone) {
        // Pre-fill phone if targeted
        const cleanTarget = res.targetPhone.replace(/^\+91/, '');
        setPhone(cleanTarget);
      }
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.message || 'Invalid or expired invitation code';
      setErrorMessage(msg);
      setValidationResult(null);
    } finally {
      setIsValidating(false);
    }
  };

  // Submit Registration
  const handleSubmit = async () => {
    if (!name.trim()) {
      setErrorMessage('Please enter your name');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    const res = await registerWithInvite(code, name.trim(), cleanPhone);
    if (!res.success) {
      setErrorMessage(res.error || 'Unable to join patient profile');
      setIsSubmitting(false);
    }
    // On success, state flips to authenticated and navigation takes over automatically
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
                <Text style={styles.backText}>Phone Login</Text>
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
              <Text style={styles.label}>Invitation Code</Text>
              <View style={styles.codeRow}>
                <View style={styles.codeInputContainer}>
                  <AppInput
                    placeholder="CT-XXXX-XXXX"
                    value={code}
                    onChangeText={handleCodeChange}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={14}
                    style={styles.codeInput}
                  />
                </View>
                {!validationResult && (
                  <TouchableOpacity
                    onPress={handleValidateCode}
                    disabled={isValidating || code.length < 8}
                    style={[
                      styles.verifyBtn,
                      (isValidating || code.length < 8) && styles.verifyBtnDisabled,
                    ]}
                    activeOpacity={0.8}
                  >
                    {isValidating ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.verifyBtnText}>Verify</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {/* Validation Preview Card */}
              {validationResult && (
                <View style={styles.previewBox}>
                  <View style={styles.previewHeader}>
                    <CheckCircle2 size={18} color="#16A34A" strokeWidth={2.5} />
                    <Text style={styles.previewTitle}>Valid Invitation Found</Text>
                  </View>

                  <View style={styles.patientPreviewRow}>
                    <PatientAvatar
                      name={validationResult.patient.name}
                      color={validationResult.patient.colour}
                      size={44}
                    />
                    <View style={styles.patientPreviewInfo}>
                      <Text style={styles.patientName}>{validationResult.patient.name}</Text>
                      <Text style={styles.patientMeta}>
                        Invited by <Text style={styles.bold}>{validationResult.inviterName}</Text>
                      </Text>
                    </View>
                  </View>

                  {validationResult.requiresPhoneMatch && (
                    <View style={styles.phoneLockNotice}>
                      <ShieldCheck size={14} color={colors.primary} />
                      <Text style={styles.phoneLockText}>
                        Targeted for: {validationResult.targetPhone}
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

              {/* Step 2 Inputs: Name & Phone */}
              {validationResult && (
                <View style={styles.formSection}>
                  <AppInput
                    label="Your Full Name"
                    placeholder="e.g. Kamala"
                    value={name}
                    onChangeText={setName}
                    autoCapitalize="words"
                  />

                  <AppInput
                    label="Your Mobile Number"
                    prefix="+91"
                    placeholder="Enter 10-digit number"
                    keyboardType="phone-pad"
                    maxLength={10}
                    value={phone}
                    onChangeText={setPhone}
                  />

                  <AppButton
                    title={isSubmitting ? 'Joining Profile...' : 'Join Profile & View Medicines'}
                    icon={!isSubmitting && <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />}
                    onPress={handleSubmit}
                    disabled={isSubmitting}
                    size="lg"
                    style={styles.submitBtn}
                  />
                </View>
              )}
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
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  codeInputContainer: {
    flex: 1,
  },
  codeInput: {
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  verifyBtn: {
    height: 48,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBtnDisabled: {
    backgroundColor: colors.cardBorder,
  },
  verifyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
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
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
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
    fontSize: 16,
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
  submitBtn: {
    marginTop: spacing.sm,
  },
});
