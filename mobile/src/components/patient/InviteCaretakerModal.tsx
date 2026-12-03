import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Share,
  Linking,
} from 'react-native';
import { UserPlus, X, Info, KeyRound, Share2, Clock, MessageCircle } from 'lucide-react-native';
import { CaretakerInviteFormData } from '../../types/patient';
import { AppInput } from '../common/AppInput';
import { AppButton } from '../common/AppButton';
import { KeyboardAwareModalSheet } from '../common/KeyboardAwareModalSheet';
import { InvitationService, CreatedInvitation } from '../../services/api/invitationService';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

interface InviteCaretakerModalProps {
  visible: boolean;
  patientId?: string;
  patientName: string;
  onClose: () => void;
  onInvite: (data: CaretakerInviteFormData) => Promise<boolean>;
}

const CARETAKER_RELATIONS = [
  'Self (Patient)',
  'Daughter',
  'Son',
  'Spouse',
  'Sibling',
  'Nurse / Attendant',
  'Other',
];

function mapRelationToBackend(rel: string): string {
  switch (rel) {
    case 'Self (Patient)':
      return 'SELF';
    case 'Daughter':
    case 'Son':
      return 'CHILD';
    case 'Spouse':
      return 'SPOUSE';
    case 'Sibling':
      return 'SIBLING';
    case 'Nurse / Attendant':
      return 'CAREGIVER';
    default:
      return 'OTHER';
  }
}

export function InviteCaretakerModal({
  visible,
  patientId,
  patientName,
  onClose,
}: InviteCaretakerModalProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [codeRelation, setCodeRelation] = useState(CARETAKER_RELATIONS[0]);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<CreatedInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResetAndClose = () => {
    setInvitedEmail('');
    setGeneratedInvite(null);
    setError(null);
    onClose();
  };

  const handleGenerateCode = async () => {
    if (!patientId) {
      setError('Patient ID is required to generate an invitation');
      return;
    }

    const trimmedEmail = invitedEmail.trim().toLowerCase();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid Gmail address or leave it blank');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const backendRel = mapRelationToBackend(codeRelation);
      const res = await InvitationService.createInvitation(
        patientId,
        backendRel,
        trimmedEmail || undefined
      );
      setGeneratedInvite(res);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        'Unable to generate invitation code';
      setError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const buildShareMessage = () => {
    if (!generatedInvite) return '';
    return `Hi! I set up ${patientName}'s medicine reminders on MedTracker.\n\nSign in with Google and use this code to connect:\n👉 ${generatedInvite.code}\n\n(Valid for 24 hours.)`;
  };

  const handleShareWhatsApp = async () => {
    if (!generatedInvite) return;
    const text = buildShareMessage();
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    try {
      const supported = await Linking.canOpenURL(waUrl);
      if (supported) {
        await Linking.openURL(waUrl);
        return;
      }
    } catch {
      // Fallback to system share sheet
    }
    await Share.share({ message: text }).catch(() => {});
  };

  const handleShareSystem = async () => {
    if (!generatedInvite) return;
    await Share.share({ message: buildShareMessage() }).catch(() => {});
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleResetAndClose}
    >
      <KeyboardAwareModalSheet sheetStyle={styles.modalContent}>
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <View style={styles.iconCircle}>
              <UserPlus size={20} color={colors.primary} strokeWidth={2} />
            </View>
            <View>
              <Text style={styles.title}>Invite Family Member</Text>
              <Text style={styles.subtitle}>
                For {patientName} • Connect via Gmail or code
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={handleResetAndClose} style={styles.closeBtn}>
            <X size={20} color={colors.textSecondary} strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollBody}
        >
            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {!generatedInvite ? (
              <View style={styles.tabContent}>
                <View style={styles.noticeBox}>
                  <Info size={16} color={colors.primary} style={styles.noticeIcon} />
                  <Text style={styles.noticeText}>
                    Enter their Gmail for instant 1-tap connect when they sign in, or leave blank to share an invite code via WhatsApp.
                  </Text>
                </View>

                <Text style={styles.fieldLabel}>Role / Relation to Patient</Text>
                <View style={styles.relationGrid}>
                  {CARETAKER_RELATIONS.map((rel) => {
                    const isSelected = codeRelation === rel;
                    return (
                      <TouchableOpacity
                        key={rel}
                        activeOpacity={0.75}
                        onPress={() => setCodeRelation(rel)}
                        style={[
                          styles.relationChip,
                          isSelected && styles.relationChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.relationChipText,
                            isSelected && styles.relationChipTextActive,
                          ]}
                        >
                          {rel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <AppInput
                  label="Family Member Gmail (Optional)"
                  placeholder="e.g. mom@gmail.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={invitedEmail}
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
                  onChangeText={(t) => {
                    setInvitedEmail(t);
                    if (error) setError(null);
                  }}
                />

                <AppButton
                  title={isGenerating ? 'Generating...' : 'Generate Invitation'}
                  icon={<KeyRound size={17} color="#FFFFFF" strokeWidth={2.5} />}
                  onPress={handleGenerateCode}
                  disabled={isGenerating}
                  size="lg"
                  style={styles.generateBtn}
                />
              </View>
            ) : (
              <View style={styles.successCard}>
                <Text style={styles.successSub}>
                  {generatedInvite.invitedEmail
                    ? `Invite ready for ${generatedInvite.invitedEmail}`
                    : 'Share this code with your family member:'}
                </Text>

                <View style={styles.codeBadge}>
                  <Text style={styles.codeText}>{generatedInvite.code}</Text>
                </View>

                <View style={styles.timerRow}>
                  <Clock size={14} color="#D97706" />
                  <Text style={styles.timerText}>Single-use • Expires in 24 hours</Text>
                </View>

                <Text style={styles.instructionsText}>
                  {generatedInvite.invitedEmail
                    ? `When they sign in with ${generatedInvite.invitedEmail}, they'll see a 1-tap Connect banner automatically (or can enter this code as a fallback).`
                    : `When they open MedTracker, they can tap "Join" or "I Have an Invitation Code" and enter this code.`}
                </Text>

                <View style={styles.shareButtonsRow}>
                  <TouchableOpacity
                    style={styles.whatsappBtn}
                    activeOpacity={0.85}
                    onPress={handleShareWhatsApp}
                  >
                    <MessageCircle size={17} color="#FFFFFF" strokeWidth={2.3} />
                    <Text style={styles.whatsappBtnText}>Share on WhatsApp</Text>
                  </TouchableOpacity>

                  <View style={styles.secondaryShareRow}>
                    <TouchableOpacity
                      style={styles.systemShareBtn}
                      activeOpacity={0.8}
                      onPress={handleShareSystem}
                    >
                      <Share2 size={15} color={colors.primary} />
                      <Text style={styles.systemShareText}>More Options</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.doneChipBtn}
                      activeOpacity={0.8}
                      onPress={handleResetAndClose}
                    >
                      <Text style={styles.doneChipText}>Done</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}
          </ScrollView>
      </KeyboardAwareModalSheet>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    maxHeight: '90%',
    paddingBottom: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  scrollBody: {
    padding: spacing.lg,
  },
  tabContent: {
    gap: spacing.md,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
  },
  noticeBox: {
    flexDirection: 'row',
    backgroundColor: colors.primaryLight,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: 8,
    alignItems: 'flex-start',
  },
  noticeIcon: {
    marginTop: 2,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    color: colors.primaryDark,
    lineHeight: 17,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  relationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  relationChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  relationChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primaryBorder,
  },
  relationChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  relationChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  generateBtn: {
    marginTop: spacing.xs,
  },
  successCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  successSub: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  codeBadge: {
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  codeText: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.primary,
    letterSpacing: 2,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  instructionsText: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  shareButtonsRow: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#16A34A',
    paddingVertical: 13,
    borderRadius: borderRadius.lg,
  },
  whatsappBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryShareRow: {
    flexDirection: 'row',
    gap: 10,
  },
  systemShareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingVertical: 11,
    borderRadius: borderRadius.md,
  },
  systemShareText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  doneChipBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 11,
    borderRadius: borderRadius.md,
  },
  doneChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});
