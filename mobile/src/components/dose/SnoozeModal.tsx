import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Clock, Bell, X, Check } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';
import { AppButton } from '../common/AppButton';

interface SnoozeModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirmSnooze: (minutes: number) => void;
  title: string;
  medicineNames: string[];
}

const SNOOZE_OPTIONS = [
  { minutes: 10, label: '10 Mins', sub: 'Quick reminder' },
  { minutes: 15, label: '15 Mins', sub: 'Standard snooze' },
  { minutes: 30, label: '30 Mins', sub: 'Half an hour' },
  { minutes: 60, label: '1 Hour', sub: 'Later today' },
];

export function SnoozeModal({
  visible,
  onClose,
  onConfirmSnooze,
  title,
  medicineNames,
}: SnoozeModalProps) {
  const [selectedMinutes, setSelectedMinutes] = useState(15);

  const calculateProjectedTime = (mins: number) => {
    const target = new Date(Date.now() + mins * 60 * 1000);
    return target.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleConfirm = () => {
    onConfirmSnooze(selectedMinutes);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.dialogCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerIconWrapper}>
              <Bell size={20} color={colors.primary} />
            </View>
            <View style={styles.headerTextGroup}>
              <Text style={styles.dialogTitle}>{title}</Text>
              <Text style={styles.dialogSub} numberOfLines={2}>
                {medicineNames.join(', ')}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Body: Snooze Durations */}
          <View style={styles.body}>
            <Text style={styles.sectionLabel}>CHOOSE SNOOZE DURATION</Text>

            <View style={styles.optionsGrid}>
              {SNOOZE_OPTIONS.map((opt) => {
                const isSelected = selectedMinutes === opt.minutes;
                return (
                  <TouchableOpacity
                    key={opt.minutes}
                    style={[
                      styles.optionCard,
                      isSelected && styles.optionCardSelected,
                    ]}
                    onPress={() => setSelectedMinutes(opt.minutes)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.optionHeader}>
                      <Clock
                        size={14}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.optionLabel,
                          isSelected && styles.optionLabelSelected,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </View>
                    <Text style={styles.optionSub}>{opt.sub}</Text>
                    {isSelected && (
                      <View style={styles.selectedCheck}>
                        <Check size={12} color="#FFFFFF" strokeWidth={3} />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Projected Time Summary */}
            <View style={styles.projectedBox}>
              <Clock size={15} color={colors.primary} />
              <Text style={styles.projectedText}>
                Will ring again at{' '}
                <Text style={styles.projectedHighlight}>
                  {calculateProjectedTime(selectedMinutes)}
                </Text>
              </Text>
            </View>
          </View>

          {/* Footer Actions */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>

            <View style={styles.confirmBtnContainer}>
              <AppButton
                title={`Snooze ${selectedMinutes}m`}
                onPress={handleConfirm}
                size="md"
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.15,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: {
        elevation: 6,
      },
    }),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  headerIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  headerTextGroup: {
    flex: 1,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  dialogSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.background,
  },
  body: {
    padding: spacing.lg,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  optionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  optionCard: {
    width: '48%',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    position: 'relative',
  },
  optionCardSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  optionLabelSelected: {
    color: colors.primaryDark,
  },
  optionSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 4,
  },
  selectedCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryLight,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginTop: spacing.md,
  },
  projectedText: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  projectedHighlight: {
    fontWeight: '800',
    color: colors.primary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
    gap: spacing.sm,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  confirmBtnContainer: {
    flex: 1,
  },
});
