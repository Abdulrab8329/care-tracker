import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  User,
  HeartHandshake,
  Shield,
  Heart,
  Baby,
  Users,
  Check,
  X,
  Bell,
} from 'lucide-react-native';
import { Patient, PatientFormData, PatientRelation } from '../../types/patient';
import { AppInput } from '../common/AppInput';
import { AppButton } from '../common/AppButton';
import { PatientAvatar } from '../common/PatientAvatar';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

interface PatientFormModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (data: PatientFormData) => Promise<boolean | null>;
  editingPatient?: Patient | null;
}

const RELATION_OPTIONS: { key: PatientRelation; label: string; icon: any }[] = [
  { key: 'mother', label: 'Mother', icon: HeartHandshake },
  { key: 'father', label: 'Father', icon: Shield },
  { key: 'self', label: 'Self', icon: User },
  { key: 'spouse', label: 'Spouse', icon: Heart },
  { key: 'child', label: 'Child', icon: Baby },
  { key: 'other', label: 'Other', icon: Users },
];

export function PatientFormModal({
  visible,
  onClose,
  onSave,
  editingPatient,
}: PatientFormModalProps) {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<PatientRelation>('mother');
  const [birthYear, setBirthYear] = useState('');
  const [colour, setColour] = useState(colors.patientColors[1]); // Default Coral
  const [alarmsEnabled, setAlarmsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (editingPatient) {
      setName(editingPatient.name);
      setRelation(editingPatient.relation);
      setBirthYear(editingPatient.birthYear ? String(editingPatient.birthYear) : '');
      setColour(editingPatient.colour || colors.patientColors[0]);
      setAlarmsEnabled(editingPatient.alarmsEnabledOnThisDevice);
    } else {
      setName('');
      setRelation('mother');
      setBirthYear('');
      setColour(colors.patientColors[1]);
      setAlarmsEnabled(true);
    }
    setError(null);
  }, [editingPatient, visible]);

  const calculatedAge = () => {
    const year = parseInt(birthYear, 10);
    const currentYear = new Date().getFullYear();
    if (year >= 1900 && year <= currentYear) {
      return `${currentYear - year} years old`;
    }
    return null;
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError('Please enter a patient name');
      return;
    }
    const yearNum = birthYear ? parseInt(birthYear, 10) : undefined;
    if (yearNum && (yearNum < 1900 || yearNum > new Date().getFullYear())) {
      setError(`Birth year must be between 1900 and ${new Date().getFullYear()}`);
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const success = await onSave({
        name: name.trim(),
        relation,
        birthYear: yearNum,
        colour,
        alarmsEnabledOnThisDevice: alarmsEnabled,
      });

      if (success) {
        onClose();
      } else {
        setError('Failed to save patient profile. Please try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save patient profile. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>
                {editingPatient ? 'Edit Patient Profile' : 'Add Family Member'}
              </Text>
              <Text style={styles.subtitle}>
                {editingPatient
                  ? 'Update relationship details & device alarms'
                  : 'Add a patient profile to manage medicine reminders'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={colors.textSecondary} strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* Live Avatar Preview */}
            <View style={styles.previewContainer}>
              <PatientAvatar
                name={name || 'Family'}
                color={colour}
                size={56}
              />
              <Text style={styles.previewLabel}>
                {name.trim() || 'New Family Member'}
              </Text>
              {calculatedAge() && (
                <Text style={styles.previewAge}>{calculatedAge()}</Text>
              )}
            </View>

            {/* Error Banner */}
            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {/* Patient Name Input */}
            <AppInput
              label="Full Name or Nickname"
              placeholder="e.g. Kamala (Mother), Dad, Arun"
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (error) setError(null);
              }}
            />

            {/* Relationship Picker */}
            <Text style={styles.fieldLabel}>Relationship</Text>
            <View style={styles.relationGrid}>
              {RELATION_OPTIONS.map((opt) => {
                const IconComponent = opt.icon;
                const isSelected = relation === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => setRelation(opt.key)}
                    style={[
                      styles.relationChip,
                      isSelected && styles.relationChipActive,
                    ]}
                  >
                    <IconComponent
                      size={16}
                      color={isSelected ? colors.primaryDark : colors.textSecondary}
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.relationChipText,
                        isSelected && styles.relationChipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Birth Year Input */}
            <AppInput
              label="Birth Year (Optional)"
              placeholder="e.g. 1962"
              keyboardType="number-pad"
              maxLength={4}
              value={birthYear}
              onChangeText={setBirthYear}
              helperText={
                calculatedAge() ? `Age: ${calculatedAge()}` : 'Used to personalize dosages'
              }
            />

            {/* Avatar Badge Color Picker */}
            <Text style={styles.fieldLabel}>Avatar Badge Color</Text>
            <View style={styles.colorRow}>
              {colors.patientColors.map((hex) => {
                const isSelected = colour === hex;
                return (
                  <TouchableOpacity
                    key={hex}
                    activeOpacity={0.8}
                    onPress={() => setColour(hex)}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: hex },
                      isSelected && styles.colorSwatchActive,
                    ]}
                  >
                    {isSelected && <Check size={16} color="#FFFFFF" strokeWidth={3} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Device-Specific Alarm Toggle */}
            <View style={styles.alarmToggleBox}>
              <View style={styles.alarmIconWrapper}>
                <Bell size={20} color={colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.alarmTextWrapper}>
                <Text style={styles.alarmTitle}>Ring Alarms on this Phone</Text>
                <Text style={styles.alarmSubtitle}>
                  {alarmsEnabled
                    ? 'This phone sounds alarms for scheduled doses'
                    : 'Muted on this device (other caretakers can still receive)'}
                </Text>
              </View>
              <Switch
                value={alarmsEnabled}
                onValueChange={setAlarmsEnabled}
                trackColor={{ false: colors.cardBorder, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Actions */}
            <View style={styles.actionsRow}>
              <AppButton
                title="Cancel"
                variant="outline"
                onPress={onClose}
                fullWidth={false}
                style={styles.cancelBtn}
              />
              <AppButton
                title={editingPatient ? 'Save Changes' : 'Create Profile'}
                variant="primary"
                onPress={handleSubmit}
                loading={isSubmitting}
                fullWidth={false}
                style={styles.saveBtn}
              />
            </View>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: spacing.xs,
    backgroundColor: colors.background,
    borderRadius: borderRadius.full,
  },
  scrollBody: {
    paddingBottom: spacing.xl,
  },
  previewContainer: {
    alignItems: 'center',
    marginVertical: spacing.md,
    backgroundColor: colors.background,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
  },
  previewLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.sm,
  },
  previewAge: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  errorText: {
    fontSize: 12,
    color: colors.statusMissed,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.xs + 2,
  },
  relationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  relationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    backgroundColor: colors.background,
    gap: 6,
  },
  relationChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  relationChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  relationChipTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  colorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  colorSwatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchActive: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  alarmToggleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.xl,
  },
  alarmIconWrapper: {
    marginRight: spacing.sm,
  },
  alarmTextWrapper: {
    flex: 1,
    marginRight: spacing.sm,
  },
  alarmTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  alarmSubtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  cancelBtn: {
    flex: 1,
  },
  saveBtn: {
    flex: 2,
  },
});
