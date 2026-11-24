import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { usePatientStore } from '../../store/usePatientStore';
import { Card } from '../../components/common/Card';
import { StatusBadge } from '../../components/common/StatusBadge';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function HistoryScreen() {
  const [selectedDay, setSelectedDay] = useState(6); // Default to today (last index in 7-day range)
  const [refreshing, setRefreshing] = useState(false);
  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const fetchLiveTodayDoses = usePatientStore((s) => s.fetchLiveTodayDoses);

  const currentPatient =
    patients.find((p) => p.id === selectedPatientId) || patients[0];

  useEffect(() => {
    if (currentPatient?.id) {
      fetchLiveTodayDoses(currentPatient.id);
    }
  }, [currentPatient?.id, fetchLiveTodayDoses]);

  const onRefresh = useCallback(async () => {
    if (currentPatient?.id) {
      setRefreshing(true);
      await fetchLiveTodayDoses(currentPatient.id);
      setRefreshing(false);
    }
  }, [currentPatient?.id, fetchLiveTodayDoses]);

  const historicalDoses = currentPatient
    ? todayDoses.filter(
        (d) => d.patientId === currentPatient.id && (d.status === 'taken' || d.status === 'skipped')
      )
    : [];

  const takenCount = historicalDoses.filter((d) => d.status === 'taken').length;
  const totalCount = historicalDoses.length;
  const adherencePercent =
    totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 100;

  const days = useMemo(() => {
    const list = [];
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const isToday = i === 0;
      list.push({
        label: DAY_NAMES[d.getDay()],
        date: String(d.getDate()),
        taken: isToday ? takenCount > 0 : true,
        isToday,
      });
    }
    return list;
  }, [takenCount]);

  if (!currentPatient) {
    return (
      <View style={[styles.container, styles.centerBox]}>
        <Text style={styles.emptyTitle}>No patient selected</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
        />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerSub}>{currentPatient.name.toUpperCase()}</Text>
        <Text style={styles.title}>Adherence & History</Text>
      </View>

      {/* Scorecard */}
      <Card style={styles.scoreCard}>
        <View style={styles.scoreRow}>
          <View style={styles.scoreBadge}>
            <Text style={styles.scorePercent}>{adherencePercent}%</Text>
            <Text style={styles.scoreBadgeSub}>Adherence</Text>
          </View>
          <View style={styles.scoreInfo}>
            <Text style={styles.scoreTitle}>
              {adherencePercent >= 85
                ? 'Excellent Adherence'
                : adherencePercent >= 60
                ? 'Good Adherence'
                : 'Attention Needed'}
            </Text>
            <Text style={styles.scoreDesc}>
              {totalCount > 0
                ? `${currentPatient.name} has taken ${takenCount} of ${totalCount} recorded doses.`
                : `No recorded doses yet for ${currentPatient.name}.`}
            </Text>
          </View>
        </View>
      </Card>

      {/* Week Calendar Bar */}
      <Card style={styles.calendarCard}>
        <Text style={styles.calendarHeader}>WEEKLY ADHERENCE TRACKER</Text>
        <View style={styles.daysRow}>
          {days.map((d, index) => {
            const isSelected = selectedDay === index;
            return (
              <TouchableOpacity
                key={d.label}
                activeOpacity={0.8}
                onPress={() => setSelectedDay(index)}
                style={[
                  styles.dayBox,
                  isSelected && styles.dayBoxSelected,
                ]}
              >
                <Text
                  style={[
                    styles.dayLabel,
                    isSelected && styles.dayTextSelected,
                  ]}
                >
                  {d.label}
                </Text>
                <Text
                  style={[
                    styles.dayDate,
                    isSelected && styles.dayTextSelected,
                  ]}
                >
                  {d.date}
                </Text>
                <View
                  style={[
                    styles.statusDot,
                    d.taken
                      ? styles.dotGreen
                      : d.isToday
                      ? styles.dotAmber
                      : styles.dotGray,
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      {/* Dose Log List */}
      <Text style={styles.sectionTitle}>Confirmed Dose History</Text>

      {historicalDoses.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={styles.emptyText}>No confirmed history records yet.</Text>
        </Card>
      ) : (
        historicalDoses.map((dose) => (
          <Card key={dose.id} style={styles.historyCard}>
            <View style={styles.historyRow}>
              <View style={styles.historyMain}>
                <Text style={styles.medName}>
                  {dose.medicineName}{' '}
                  <Text style={styles.strengthText}>
                    {dose.strengthText}
                    {dose.doseQuantity ? ` • ${dose.doseQuantity}` : ''}
                  </Text>
                </Text>
                <Text style={styles.historyTime}>
                  Scheduled: {dose.scheduledTime}
                </Text>
                {dose.actedAt && (
                  <View style={styles.markedRow}>
                    <CheckCircle2 size={12} color={colors.statusTaken} strokeWidth={2.5} style={styles.markedIcon} />
                    <Text style={styles.markedText}>
                      Marked by {dose.markedByNameSnapshot || 'Caretaker'} at{' '}
                      {new Date(dose.actedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
              </View>
              <StatusBadge status={dose.status} isLate={dose.isLate} />
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 60,
  },
  header: {
    marginBottom: spacing.md,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  scoreCard: {
    backgroundColor: colors.surface,
    borderColor: colors.cardBorder,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scoreBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.statusTakenBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    borderWidth: 2,
    borderColor: colors.statusTaken,
  },
  scorePercent: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.statusTaken,
  },
  scoreBadgeSub: {
    fontSize: 8,
    fontWeight: '700',
    color: colors.statusTaken,
    textTransform: 'uppercase',
  },
  scoreInfo: {
    flex: 1,
  },
  scoreTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  scoreDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  calendarCard: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  calendarHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    marginHorizontal: 2,
  },
  dayBoxSelected: {
    backgroundColor: colors.primary,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  dayDate: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  dayTextSelected: {
    color: '#FFFFFF',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 4,
  },
  dotGreen: {
    backgroundColor: colors.statusTaken,
  },
  dotAmber: {
    backgroundColor: colors.statusDue,
  },
  dotGray: {
    backgroundColor: colors.cardBorder,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: spacing.md,
    marginBottom: spacing.md,
    letterSpacing: -0.3,
  },
  historyCard: {
    marginBottom: spacing.sm,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyMain: {
    flex: 1,
  },
  medName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  strengthText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  historyTime: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  markedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  markedIcon: {
    marginTop: 1,
  },
  markedText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.statusTaken,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  centerBox: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
});
