import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
} from 'lucide-react-native';
import { usePatientStore } from '../../store/usePatientStore';
import { AdherenceStats, DoseService } from '../../services/api/doseService';
import { DoseEvent } from '../../types/dose';
import { Card } from '../../components/common/Card';
import { StatusBadge } from '../../components/common/StatusBadge';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

type HistoryFilter = 'all' | 'taken' | 'skipped' | 'missed';

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatActedTime(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function HistoryScreen() {
  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const currentPatient = patients.find((p) => p.id === selectedPatientId) || patients[0];
  const dosesSyncSignature = useMemo(
    () => todayDoses.map((d) => `${d.id}:${d.status}:${d.actedAt || ''}`).join('|'),
    [todayDoses]
  );

  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => toLocalYmd(new Date()));
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>('all');
  const [historyDoses, setHistoryDoses] = useState<DoseEvent[]>([]);
  const [adherence, setAdherence] = useState<AdherenceStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const days = useMemo(() => {
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    const list: { ymd: string; label: string; dateNum: string; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      list.push({
        ymd: toLocalYmd(d),
        label: DAY_NAMES[d.getDay()],
        dateNum: String(d.getDate()),
        isToday: i === 0,
      });
    }
    return list;
  }, []);

  const loadHistory = useCallback(async () => {
    if (!currentPatient?.id) return;
    const startDate = days[0]?.ymd;
    const endDate = days[days.length - 1]?.ymd;
    const [histResult, statsResult] = await Promise.allSettled([
      DoseService.getDoseHistory(currentPatient.id, {
        startDate,
        endDate,
        limit: 200,
      }),
      DoseService.getAdherenceStats(currentPatient.id, windowDays),
    ]);
    if (histResult.status === 'fulfilled') {
      setHistoryDoses(histResult.value.doses);
    } else {
      console.warn('[HISTORY] Failed to load dose history:', histResult.reason);
    }
    if (statsResult.status === 'fulfilled') {
      setAdherence(statsResult.value);
    } else {
      console.warn('[HISTORY] Failed to load adherence stats:', statsResult.reason);
    }
  }, [currentPatient?.id, days, windowDays]);

  useEffect(() => {
    setLoading(true);
    loadHistory().finally(() => setLoading(false));
  }, [loadHistory, dosesSyncSignature]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadHistory();
    setRefreshing(false);
  }, [loadHistory]);

  const dayStatsMap = useMemo(() => {
    const map: Record<string, { taken: number; skipped: number; missed: number; total: number }> = {};
    for (const d of historyDoses) {
      const ymd = toLocalYmd(new Date(d.scheduledAt));
      if (!map[ymd]) map[ymd] = { taken: 0, skipped: 0, missed: 0, total: 0 };
      if (d.status === 'taken') map[ymd].taken++;
      else if (d.status === 'skipped') map[ymd].skipped++;
      else if (d.status === 'missed') map[ymd].missed++;
      if (d.status !== 'upcoming') map[ymd].total++;
    }
    return map;
  }, [historyDoses]);

  const selectedDayDoses = useMemo(() => {
    return historyDoses.filter((d) => {
      const ymd = toLocalYmd(new Date(d.scheduledAt));
      if (ymd !== selectedDateStr) return false;
      if (statusFilter === 'all') {
        return d.status === 'taken' || d.status === 'skipped' || d.status === 'missed' || d.status === 'due';
      }
      return d.status === statusFilter;
    });
  }, [historyDoses, selectedDateStr, statusFilter]);

  if (!currentPatient) {
    return (
      <View style={[styles.container, styles.centerBox]}>
        <Text style={styles.emptyTitle}>No patient selected</Text>
      </View>
    );
  }

  const adherencePercent = adherence?.overallAdherencePercentage ?? 0;
  const takenCount = adherence?.takenCount ?? 0;
  const skippedCount = adherence?.skippedCount ?? 0;
  const missedCount = adherence?.missedCount ?? 0;
  const totalScheduled = adherence?.totalScheduled ?? 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
      }
    >
      {/* Header + 7D / 30D Toggle */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerSub}>{currentPatient.name.toUpperCase()}</Text>
          <Text style={styles.title}>Adherence & History</Text>
        </View>
        <View style={styles.windowToggle}>
          {([7, 30] as (7 | 30)[]).map((w) => (
            <TouchableOpacity
              key={w}
              style={[styles.windowBtn, windowDays === w && styles.windowBtnActive]}
              onPress={() => setWindowDays(w)}
            >
              <Text style={[styles.windowBtnText, windowDays === w && styles.windowBtnTextActive]}>
                {w}D
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Adherence Scorecard */}
      <Card style={styles.scoreCard}>
        <View style={styles.scoreRow}>
          <View style={styles.scoreBadge}>
            <Text style={styles.scorePercent}>{adherencePercent}%</Text>
            <Text style={styles.scoreBadgeSub}>{windowDays}D Rate</Text>
          </View>
          <View style={styles.scoreInfo}>
            <Text style={styles.scoreTitle}>
              {totalScheduled === 0
                ? 'No Recorded Doses Yet'
                : adherencePercent >= 85
                ? 'Excellent Adherence'
                : adherencePercent >= 60
                ? 'Good Adherence'
                : 'Attention Needed'}
            </Text>
            <Text style={styles.scoreDesc}>
              {totalScheduled > 0
                ? `${takenCount} of ${totalScheduled} scheduled doses taken in the last ${windowDays} days.`
                : `Completed, skipped, or missed doses will appear here.`}
            </Text>
          </View>
        </View>

        <View style={styles.statsPillsRow}>
          <View style={[styles.statPill, styles.pillGreen]}>
            <CheckCircle2 size={13} color="#15803D" />
            <Text style={[styles.statPillText, styles.textGreen]}>Taken: {takenCount}</Text>
          </View>
          <View style={[styles.statPill, styles.pillAmber]}>
            <XCircle size={13} color="#B45309" />
            <Text style={[styles.statPillText, styles.textAmber]}>Skipped: {skippedCount}</Text>
          </View>
          <View style={[styles.statPill, styles.pillRed]}>
            <AlertTriangle size={13} color="#B91C1C" />
            <Text style={[styles.statPillText, styles.textRed]}>Missed: {missedCount}</Text>
          </View>
        </View>
      </Card>

      {/* Per-Medicine Adherence Breakdown (Collapsible) */}
      {adherence && adherence.medicineBreakdown.length > 0 && (
        <Card style={styles.breakdownCard}>
          <TouchableOpacity
            style={styles.breakdownHeader}
            onPress={() => setShowBreakdown((v) => !v)}
          >
            <Text style={styles.calendarHeader}>
              BY MEDICINE ({adherence.medicineBreakdown.length})
            </Text>
            {showBreakdown ? (
              <ChevronUp size={16} color={colors.textSecondary} />
            ) : (
              <ChevronDown size={16} color={colors.textSecondary} />
            )}
          </TouchableOpacity>
          {showBreakdown && (
            <View style={styles.breakdownList}>
              {adherence.medicineBreakdown.map((med) => (
                <View key={med.medicineId} style={styles.breakdownRow}>
                  <View style={styles.breakdownMedInfo}>
                    <Text style={styles.breakdownMedName}>{med.medicineName}</Text>
                    <Text style={styles.breakdownMedSub}>
                      {med.takenCount}/{med.totalScheduled} taken
                    </Text>
                  </View>
                  <Text style={styles.breakdownPct}>{med.adherencePercentage}%</Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* Interactive 7-Day Calendar Strip */}
      <Card style={styles.calendarCard}>
        <Text style={styles.calendarHeader}>LAST 7 DAYS (TAP A DAY)</Text>
        <View style={styles.daysRow}>
          {days.map((d) => {
            const isSelected = selectedDateStr === d.ymd;
            const stats = dayStatsMap[d.ymd];
            let dotColor = colors.cardBorder;
            if (stats && stats.total > 0) {
              if (stats.missed > 0) dotColor = '#EF4444';
              else if (stats.skipped > 0) dotColor = '#F59E0B';
              else if (stats.taken > 0) dotColor = '#22C55E';
            }

            return (
              <TouchableOpacity
                key={d.ymd}
                activeOpacity={0.8}
                onPress={() => setSelectedDateStr(d.ymd)}
                style={[styles.dayBox, isSelected && styles.dayBoxSelected]}
              >
                <Text style={[styles.dayLabel, isSelected && styles.dayTextSelected]}>
                  {d.label}
                </Text>
                <Text style={[styles.dayNum, isSelected && styles.dayTextSelected]}>
                  {d.dateNum}
                </Text>
                <View style={[styles.dayDot, { backgroundColor: dotColor }]} />
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        {(['all', 'taken', 'skipped', 'missed'] as HistoryFilter[]).map((f) => {
          const active = statusFilter === f;
          return (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setStatusFilter(f)}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Selected Day Dose Log */}
      <Text style={styles.sectionTitle}>
        {selectedDateStr === toLocalYmd(new Date()) ? "TODAY'S LOG" : `LOG FOR ${selectedDateStr}`}
      </Text>

      {loading ? (
        <ActivityIndicator size="small" color={colors.primary} style={styles.loader} />
      ) : selectedDayDoses.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Clock size={26} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>No {statusFilter === 'all' ? '' : statusFilter} doses</Text>
          <Text style={styles.emptySub}>
            Nothing recorded for this day with the selected filter.
          </Text>
        </Card>
      ) : (
        selectedDayDoses.map((d) => {
          const actedTime = formatActedTime(d.actedAt);
          return (
            <Card key={d.id} style={styles.logCard}>
              <View style={styles.logLeft}>
                <Text style={styles.logMedName}>
                  {d.medicineName}{' '}
                  {d.strengthText ? <Text style={styles.logStrength}>{d.strengthText}</Text> : null}
                </Text>
                <Text style={styles.logMeta}>
                  Scheduled: {d.scheduledTime}
                  {actedTime ? ` • Marked: ${actedTime}` : ''}
                </Text>
                {(d.markedByNameSnapshot || d.note) && (
                  <Text style={styles.logNote}>
                    {d.markedByNameSnapshot ? `By ${d.markedByNameSnapshot}` : ''}
                    {d.markedByNameSnapshot && d.note ? ' — ' : ''}
                    {d.note || ''}
                  </Text>
                )}
              </View>
              <StatusBadge status={d.status} isLate={d.isLate} />
            </Card>
          );
        })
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
  centerBox: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  windowToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 3,
    gap: 4,
  },
  windowBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
  },
  windowBtnActive: {
    backgroundColor: colors.primary,
  },
  windowBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  windowBtnTextActive: {
    color: '#FFFFFF',
  },
  scoreCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  scoreBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scorePercent: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
  },
  scoreBadgeSub: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primaryDark,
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
    lineHeight: 17,
  },
  statsPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.md,
    flexWrap: 'wrap',
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
  },
  pillGreen: { backgroundColor: '#DCFCE7' },
  pillAmber: { backgroundColor: '#FEF3C7' },
  pillRed: { backgroundColor: '#FEE2E2' },
  statPillText: { fontSize: 12, fontWeight: '700' },
  textGreen: { color: '#15803D' },
  textAmber: { color: '#B45309' },
  textRed: { color: '#B91C1C' },
  breakdownCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownList: {
    marginTop: spacing.sm,
    gap: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  breakdownMedInfo: { flex: 1 },
  breakdownMedName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  breakdownMedSub: { fontSize: 11, color: colors.textSecondary },
  breakdownPct: { fontSize: 14, fontWeight: '800', color: colors.primary },
  calendarCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  calendarHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.6,
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  dayBox: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: borderRadius.md,
    minWidth: 40,
  },
  dayBoxSelected: {
    backgroundColor: colors.primary,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dayNum: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  dayTextSelected: {
    color: '#FFFFFF',
  },
  dayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 4,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  filterChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primaryBorder,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  loader: {
    marginVertical: spacing.lg,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptySub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  logCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  logLeft: {
    flex: 1,
  },
  logMedName: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  logStrength: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  logMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  logNote: {
    fontSize: 11,
    color: colors.primaryDark,
    marginTop: 2,
    fontWeight: '600',
  },
});
