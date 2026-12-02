import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  ActivityIndicator,
} from 'react-native';
import { UserPlus, X, Info, KeyRound, Share2, Copy, Check, Clock, Phone } from 'lucide-react-native';
import { CaretakerInviteFormData } from '../../types/patient';
import { AppInput } from '../common/AppInput';
import { AppButton } from '../common/AppButton';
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
    case 'Mother':
      return 'MOTHER';
    case 'Father':
      return 'FATHER';
    default:
      return 'OTHER';
  }
}

export function InviteCaretakerModal({
  visible,
  patientId,
  patientName,
  onClose,
  onInvite,
}: InviteCaretakerModalProps) {
  const [activeTab, setActiveTab] = useState<'code' | 'phone'>('code');

  // Shared Code State
  const [codeRelation, setCodeRelation] = useState(CARETAKER_RELATIONS[0]);
  const [targetedPhone, setTargetedPhone] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<CreatedInvitation | null>(null);
  const [copied, setCopied] = useState(false);

  // Phone Invite State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState(CARETAKER_RELATIONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleResetAndClose = () => {
    setName('');
    setPhone('');
    setTargetedPhone('');
    setGeneratedInvite(null);
    setCopied(false);
    setError(null);
    onClose();
  };

  // Generate Invitation Code
  const handleGenerateCode = async () => {
    if (!patientId) {
      setError('Patient ID is required to generate invitation code');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const backendRel = mapRelationToBackend(codeRelation);
      const res = await InvitationService.createInvitation(
        patientId,
        backendRel,
        targetedPhone.trim() || undefined
      );
      setGeneratedInvite(res);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.message || 'Unable to generate invitation code';
      setError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  // Share via WhatsApp / System Sheet
  const handleShareCode = async () => {
    if (!generatedInvite) return;
    try {
      await Share.share({
        message: `Hi! I have set up ${patientName}'s medicine reminders on CareTracker.\n\nOpen CareTracker and use this invitation code to connect:\n👉 ${generatedInvite.code}\n\n(Code is valid for 24 hours. No registration fee required.)`,
      });
    } catch (err) {
      console.warn('[SHARE] Error sharing code:', err);
    }
  };

  // Submit direct phone invite
  const handleSubmitPhone = async () => {
    if (!name.trim()) {
      setError('Please enter the caretaker full name');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    const success = await onInvite({
      name: name.trim(),
      phone: `+91 ${cleanPhone}`,
      relation,
    });
    setIsSubmitting(false);

    if (success) {
      handleResetAndClose();
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleResetAndClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={styles.iconCircle}>
                <UserPlus size={20} color={colors.primary} strokeWidth={2} />
              </View>
              <View>
                <Text style={styles.title}>Invite Family Caretaker</Text>
                <Text style={styles.subtitle}>
                  For {patientName} • Grant medicine management rights
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={handleResetAndClose} style={styles.closeBtn}>
              <X size={20} color={colors.textSecondary} strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          {/* Tab Selector */}
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'code' && styles.tabItemActive]}
              activeOpacity={0.8}
              onPress={() => {
                setActiveTab('code');
                setError(null);
              }}
            >
              <KeyRound size={15} color={activeTab === 'code' ? colors.primary : colors.textSecondary} />
              <Text style={[styles.tabText, activeTab === 'code' && styles.tabTextActive]}>
                Invitation Code (Free)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'phone' && styles.tabItemActive]}
              activeOpacity={0.8}
              onPress={() => {
                setActiveTab('phone');
                setError(null);
              }}
            >
              <Phone size={15} color={activeTab === 'phone' ? colors.primary : colors.textSecondary} />
              <Text style={[styles.tabText, activeTab === 'phone' && styles.tabTextActive]}>
                Direct Phone
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* Error Banner */}
            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {/* TAB 1: INVITATION CODE GENERATION */}
            {activeTab === 'code' && (
              <View style={styles.tabContent}>
                {!generatedInvite ? (
                  <>
                    <View style={styles.noticeBox}>
                      <Info size={16} color={colors.primary} style={styles.noticeIcon} />
                      <Text style={styles.noticeText}>
                        Generate a secure 8-character invitation code. Your family member can enter this code in CareTracker to instantly link to {patientName}'s medicine schedule with zero SMS delays.
                      </Text>
                    </View>

                    {/* Role / Relation */}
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

                    {/* Optional Targeted Phone */}
                    <AppInput
                      label="Target Mobile Number (Optional)"
                      prefix="+91"
                      placeholder="Leave blank for open share"
                      keyboardType="phone-pad"
                      maxLength={10}
                      value={targetedPhone}
                      onChangeText={setTargetedPhone}
                    />

                    <AppButton
                      title={isGenerating ? 'Generating...' : 'Generate 24h Invitation Code'}
                      icon={<KeyRound size={17} color="#FFFFFF" strokeWidth={2.5} />}
                      onPress={handleGenerateCode}
                      disabled={isGenerating}
                      size="lg"
                      style={styles.generateBtn}
                    />
                  </>
                ) : (
                  /* Generated Code Presentation Card */
                  <View style={styles.successCard}>
                    <Text style={styles.successSub}>
                      Share this code with your family member:
                    </Text>

                    <View style={styles.codeBadge}>
                      <Text style={styles.codeText}>{generatedInvite.code}</Text>
                    </View>

                    <View style={styles.timerRow}>
                      <Clock size={14} color="#D97706" />
                      <Text style={styles.timerText}>
                        Single-use • Expires in 24 hours
                      </Text>
                    </View>

                    <Text style={styles.instructionsText}>
                      When they open CareTracker, they can tap <Text style={styles.bold}>"I Have an Invitation Code"</Text> and enter this code to instantly access {patientName}'s medicines and reminders.
                    </Text>

                    <View style={styles.shareButtonsRow}>
                      <AppButton
                        title="Share via WhatsApp / SMS"
                        icon={<Share2 size={16} color="#FFFFFF" strokeWidth={2.2} />}
                        onPress={handleShareCode}
                        size="md"
                        style={styles.shareBtn}
                      />
                      <AppButton
                        title="Done"
                        variant="outline"
                        onPress={handleResetAndClose}
                        size="md"
                        style={styles.doneBtn}
                      />
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* TAB 2: DIRECT PHONE INVITE */}
            {activeTab === 'phone' && (
              <View style={styles.tabContent}>
                {/* Caretaker Name */}
                <AppInput
                  label="Caretaker Name"
                  placeholder="e.g. Priya Raman, Dr. Anita"
                  value={name}
                  onChangeText={(text) => {
                    setName(text);
                    if (error) setError(null);
                  }}
                />

                {/* Mobile Number */}
                <AppInput
                  label="Mobile Number (India)"
                  prefix="+91"
                  placeholder="Enter 10-digit number"
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={phone}
                  onChangeText={(text) => {
                    setPhone(text);
                    if (error) setError(null);
                  }}
                />

                {/* Relationship Chips */}
                <Text style={styles.fieldLabel}>Role / Relation to Patient</Text>
                <View style={styles.relationGrid}>
                  {CARETAKER_RELATIONS.map((rel) => {
                    const isSelected = relation === rel;
                    return (
                      <TouchableOpacity
                        key={rel}
                        activeOpacity={0.75}
                        onPress={() => setRelation(rel)}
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

                {/* Pilot Notice */}
                <View style={styles.infoBox}>
                  <Info size={16} color={colors.primaryDark} strokeWidth={2} style={styles.infoIcon} />
                  <Text style={styles.infoText}>
                    Direct invitations require the caretaker's phone number to match their login. For immediate access without SMS, recommend using the "Invitation Code" tab.
                  </Text>
                </View>

                {/* Action Buttons */}
                <View style={styles.actionsRow}>
                  <AppButton
                    title="Cancel"
                    variant="outline"
                    onPress={handleResetAndClose}
                    fullWidth={false}
                    style={styles.cancelBtn}
                  />
                  <AppButton
                    title="Send Invite"
                    variant="primary"
                    onPress={handleSubmitPhone}
                    loading={isSubmitting}
                    fullWidth={false}
                    style={styles.saveBtn}
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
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
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  closeBtn: {
    padding: spacing.xs,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderRadius: borderRadius.md,
    padding: 3,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
  },
  tabItemActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabTextActive: {
    fontWeight: '700',
    color: colors.primary,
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
    padding: spacing.md,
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
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    padding: spacing.md,
    gap: spacing.sm,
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
    marginBottom: 2,
  },
  relationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  relationChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.surface,
  },
  relationChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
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
    marginTop: spacing.sm,
  },
  successCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.xl,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    padding: spacing.lg,
    alignItems: 'center',
  },
  successSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  codeBadge: {
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.sm,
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
    gap: 5,
    marginBottom: spacing.md,
  },
  timerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D97706',
  },
  instructionsText: {
    fontSize: 13,
    color: colors.textPrimary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.lg,
  },
  bold: {
    fontWeight: '700',
  },
  shareButtonsRow: {
    width: '100%',
    gap: spacing.sm,
  },
  shareBtn: {
    width: '100%',
  },
  doneBtn: {
    width: '100%',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: spacing.md,
    gap: spacing.sm,
  },
  infoIcon: {
    marginTop: 2,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancelBtn: {
    flex: 1,
  },
  saveBtn: {
    flex: 1.5,
  },
});
