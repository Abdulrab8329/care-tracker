import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  Clock,
  Check,
  X,
  CheckCircle2,
  Bell,
  AlertCircle,
} from 'lucide-react-native';
import { DoseEvent, DoseGroup } from '../../types/dose';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

interface DoseGroupCardProps {
  group: DoseGroup;
  onTakeDose: (dose: DoseEvent) => void;
  onSkipDose: (dose: DoseEvent) => void;
  onTakeAllDue: (group: DoseGroup) => void;
  onOpenSnooze: (group: DoseGroup) => void;
}

export function DoseGroupCard({
  group,
  onTakeDose,
  onSkipDose,
  onTakeAllDue,
  onOpenSnooze,
}: DoseGroupCardProps) {
  const isAllTaken = group.overallStatus === 'all_taken';
  const isAllSkipped = group.overallStatus === 'all_skipped';
  const hasDueDoses = group.overallStatus === 'has_due';

  // Get list of pending/due doses in this group
  const pendingDoses = group.doses.filter(
    (d) => d.status === 'due' || d.status === 'upcoming'
  );

  return (
    <Card
      style={[
        styles.card,
        isAllTaken
          ? styles.cardTaken
          : isAllSkipped
          ? styles.cardSkipped
          : hasDueDoses
          ? styles.cardDue
          : styles.cardUpcoming,
      ]}
    >
      {/* Group Header: Time slot + Status + Group Actions */}
      <View style={styles.groupHeader}>
        <View style={styles.timeBadgeRow}>
          <View style={styles.timeBadge}>
            <Clock
              size={13}
              color={colors.textPrimary}
              strokeWidth={2.5}
              style={styles.timeIcon}
            />
            <Text style={styles.timeText}>{group.scheduledTime}</Text>
          </View>
          <Text style={styles.medicineCountText}>
            {group.doses.length} {group.doses.length === 1 ? 'Medicine' : 'Medicines'}
          </Text>
        </View>

        {/* Overall Status Badge */}
        {isAllTaken ? (
          <StatusBadge status="taken" />
        ) : isAllSkipped ? (
          <StatusBadge status="skipped" />
        ) : hasDueDoses ? (
          <StatusBadge status="due" />
        ) : (
          <StatusBadge status="upcoming" />
        )}
      </View>

      {/* Top Group Action Bar: Take All Due & Snooze (visible if >1 pending medicine or due) */}
      {pendingDoses.length > 0 && (
        <View style={styles.groupActionBar}>
          {hasDueDoses && (
            <TouchableOpacity
              style={styles.takeAllBtn}
              onPress={() => onTakeAllDue(group)}
              activeOpacity={0.8}
            >
              <Check size={14} color="#FFFFFF" strokeWidth={3} />
              <Text style={styles.takeAllBtnText}>
                Take All ({pendingDoses.length})
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.snoozeBtn}
            onPress={() => onOpenSnooze(group)}
            activeOpacity={0.8}
          >
            <Bell size={13} color={colors.primary} />
            <Text style={styles.snoozeBtnText}>Snooze</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Medicine Items List */}
      <View style={styles.medicinesList}>
        {group.doses.map((dose, idx) => {
          const isTaken = dose.status === 'taken';
          const isSkipped = dose.status === 'skipped';
          const isDue = dose.status === 'due';
          const isPending = isDue || dose.status === 'upcoming';

          return (
            <View
              key={dose.id}
              style={[
                styles.medicineRow,
                idx > 0 && styles.medicineRowBorder,
              ]}
            >
              {/* Checkbox Button */}
              <TouchableOpacity
                style={[
                  styles.checkboxCircle,
                  isTaken && styles.checkboxTaken,
                  isSkipped && styles.checkboxSkipped,
                  isDue && styles.checkboxDue,
                ]}
                onPress={() => (isPending ? onTakeDose(dose) : null)}
                disabled={!isPending}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {isTaken ? (
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                ) : isSkipped ? (
                  <X size={13} color="#FFFFFF" strokeWidth={3} />
                ) : (
                  <View style={styles.emptyCheckDot} />
                )}
              </TouchableOpacity>

              {/* Medicine Info */}
              <View style={styles.medInfoCol}>
                <View style={styles.medNameRow}>
                  <Text
                    style={[
                      styles.medName,
                      (isTaken || isSkipped) && styles.medNameDimmed,
                    ]}
                  >
                    {dose.medicineName}{' '}
                    <Text style={styles.strengthText}>{dose.strengthText}</Text>
                  </Text>
                </View>

                {/* Tags: Dose Quantity & Food Instruction */}
                <View style={styles.tagsRow}>
                  {dose.doseQuantity ? (
                    <Text style={styles.quantityPill}>{dose.doseQuantity}</Text>
                  ) : null}
                  <Text style={styles.typePill}>
                    {dose.medicineType.toUpperCase()}
                  </Text>
                  {dose.foodInstruction && dose.foodInstruction !== 'none' && (
                    <Text style={styles.foodPill}>
                      {dose.foodInstruction.toUpperCase()} FOOD
                    </Text>
                  )}
                  {dose.snoozedUntil && isPending && (
                    <Text style={styles.snoozeTag}>
                      Snoozed to{' '}
                      {new Date(dose.snoozedUntil).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  )}
                </View>

                {/* Attribution or Late Badge if confirmed */}
                {isTaken && (
                  <View style={styles.attributionRow}>
                    <CheckCircle2
                      size={12}
                      color={colors.statusTaken}
                      strokeWidth={2.5}
                    />
                    <Text style={styles.attributionText}>
                      Confirmed by {dose.markedByNameSnapshot || 'You'}
                      {dose.isLate ? ' (Late)' : ''}
                    </Text>
                  </View>
                )}

                {isSkipped && (
                  <View style={styles.attributionRow}>
                    <AlertCircle size={12} color={colors.textSecondary} />
                    <Text style={styles.skippedAttributionText}>
                      Skipped dose
                    </Text>
                  </View>
                )}
              </View>

              {/* Quick Individual Actions if Pending */}
              {isPending && (
                <View style={styles.itemActions}>
                  <TouchableOpacity
                    style={styles.itemTakeBtn}
                    onPress={() => onTakeDose(dose)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.itemTakeBtnText}>Take</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.itemSkipBtn}
                    onPress={() => onSkipDose(dose)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.itemSkipBtnText}>Skip</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
    borderLeftWidth: 5,
    padding: spacing.md,
  },
  cardTaken: {
    borderLeftColor: colors.statusTaken,
  },
  cardSkipped: {
    borderLeftColor: colors.statusSkipped,
  },
  cardDue: {
    borderLeftColor: colors.statusDue,
  },
  cardUpcoming: {
    borderLeftColor: colors.primary,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  timeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  timeIcon: {
    marginRight: 2,
  },
  timeText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  medicineCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  groupActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginVertical: spacing.xs,
    paddingVertical: 4,
  },
  takeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.statusTaken,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
  },
  takeAllBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  snoozeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
  },
  snoozeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  medicinesList: {
    marginTop: spacing.xs,
  },
  medicineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  medicineRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  checkboxCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    backgroundColor: colors.surface,
  },
  checkboxTaken: {
    backgroundColor: colors.statusTaken,
    borderColor: colors.statusTaken,
  },
  checkboxSkipped: {
    backgroundColor: colors.statusSkipped,
    borderColor: colors.statusSkipped,
  },
  checkboxDue: {
    borderColor: colors.statusDue,
    borderWidth: 2.5,
  },
  emptyCheckDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'transparent',
  },
  medInfoCol: {
    flex: 1,
  },
  medNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  medName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  medNameDimmed: {
    color: colors.textSecondary,
  },
  strengthText: {
    fontWeight: '600',
    color: colors.textSecondary,
    fontSize: 14,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  quantityPill: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primaryDark,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  typePill: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    backgroundColor: colors.background,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  foodPill: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    backgroundColor: colors.background,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  snoozeTag: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  attributionText: {
    fontSize: 11,
    color: colors.statusTaken,
    fontWeight: '600',
  },
  skippedAttributionText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: spacing.xs,
  },
  itemTakeBtn: {
    backgroundColor: colors.statusTaken,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
  },
  itemTakeBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  itemSkipBtn: {
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  itemSkipBtnText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
});
