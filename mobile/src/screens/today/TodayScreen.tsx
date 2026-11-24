import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator,
  Image,
  FlatList,
  useWindowDimensions,
} from 'react-native';
import {
  CalendarCheck,
  BellOff,
  Bell,
  Check,
  Clock,
  Pill,
  ChevronLeft,
  ChevronRight,
  Utensils,
  AlertCircle,
} from 'lucide-react-native';
import { usePatientStore } from '../../store/usePatientStore';
import { Card } from '../../components/common/Card';
import { SnoozeModal } from '../../components/dose/SnoozeModal';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';
import { DoseEvent, DoseStatus } from '../../types/dose';

export function TodayScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = windowWidth - 32;

  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const patients = usePatientStore((s) => s.patients);
  const todayDoses = usePatientStore((s) => s.todayDoses);
  const isLoading = usePatientStore((s) => s.isLoading);
  const markDoseStatus = usePatientStore((s) => s.markDoseStatus);
  const markGroupDosesStatus = usePatientStore((s) => s.markGroupDosesStatus);
  const snoozeDose = usePatientStore((s) => s.snoozeDose);
  const toggleDeviceAlarm = usePatientStore((s) => s.toggleDeviceAlarm);
  const fetchLiveTodayDoses = usePatientStore((s) => s.fetchLiveTodayDoses);
  const fetchLivePatients = usePatientStore((s) => s.fetchLivePatients);

  const [refreshing, setRefreshing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [snoozeDoseItem, setSnoozeDoseItem] = useState<DoseEvent | null>(null);

  const flatListRef = useRef<FlatList<DoseEvent>>(null);

  const currentPatient =
    patients.find((p) => p.id === selectedPatientId) || patients[0];

  useEffect(() => {
    if (currentPatient?.id) {
      fetchLiveTodayDoses(currentPatient.id);
    }
  }, [currentPatient?.id, fetchLiveTodayDoses]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLivePatients();
    if (currentPatient?.id) {
      await fetchLiveTodayDoses(currentPatient.id);
    }
    setRefreshing(false);
  }, [currentPatient?.id, fetchLivePatients, fetchLiveTodayDoses]);

  const patientDoses = currentPatient
    ? todayDoses.filter((d) => d.patientId === currentPatient.id)
    : [];

  const takenCount = patientDoses.filter((d) => d.status === 'taken').length;
  const dueCount = patientDoses.filter((d) => d.status === 'due').length;
  const totalCount = patientDoses.length;

  // Auto-scroll to first due dose if available
  useEffect(() => {
    if (patientDoses.length > 0 && flatListRef.current) {
      const firstDueIndex = patientDoses.findIndex((d) => d.status === 'due');
      if (firstDueIndex > 0) {
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({
            index: firstDueIndex,
            animated: true,
          });
          setActiveIndex(firstDueIndex);
        }, 300);
      }
    }
  }, [patientDoses.length]);

  const handleTakeDose = (dose: DoseEvent) => {
    markDoseStatus(dose.id, 'taken');
  };

  const handleSkipDose = (dose: DoseEvent) => {
    Alert.alert(
      'Skip Medicine',
      `Are you sure you want to skip ${dose.medicineName}?`,
      [
        { text: 'No, Keep It', style: 'cancel' },
        {
          text: 'Yes, Skip',
          style: 'destructive',
          onPress: () => markDoseStatus(dose.id, 'skipped'),
        },
      ]
    );
  };

  const handleTakeAllDueAcrossDay = () => {
    const allDueIds = patientDoses
      .filter((d) => d.status === 'due')
      .map((d) => d.id);

    if (allDueIds.length > 0) {
      markGroupDosesStatus(allDueIds, 'taken');
    }
  };

  const handleConfirmSnooze = (minutes: number) => {
    if (snoozeDoseItem) {
      snoozeDose(snoozeDoseItem.id, minutes);
      setSnoozeDoseItem(null);
    }
  };

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: any[] }) => {
      if (viewableItems.length > 0 && viewableItems[0].index !== null && viewableItems[0].index !== undefined) {
        setActiveIndex(viewableItems[0].index);
      }
    }
  ).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  const scrollToMedicine = (index: number) => {
    if (index >= 0 && index < patientDoses.length) {
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setActiveIndex(index);
    }
  };

  const formatFoodInstruction = (instruction: string) => {
    switch (instruction.toLowerCase()) {
      case 'before':
        return { text: 'Take BEFORE Food', color: '#0369A1', bg: '#E0F2FE' };
      case 'after':
        return { text: 'Take AFTER Food', color: '#92400E', bg: '#FEF3C7' };
      case 'with':
        return { text: 'Take WITH Food', color: '#6B21A8', bg: '#F3E8FF' };
      default:
        return { text: 'Can take anytime', color: '#475569', bg: '#F1F5F9' };
    }
  };

  if (isLoading && (!patients || patients.length === 0)) {
    return (
      <View style={[styles.container, styles.centerBox]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading family reminders...</Text>
      </View>
    );
  }

  if (!currentPatient) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, styles.centerBox]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
          />
        }
      >
        <Card style={styles.emptyCard}>
          <CalendarCheck size={48} color={colors.textSecondary} style={styles.emptyIcon} />
          <Text style={styles.emptyTitle}>No Family Members Yet</Text>
          <Text style={styles.emptySub}>
            Add a family member or profile from the top bar to track and receive live medicine reminders.
          </Text>
        </Card>
      </ScrollView>
    );
  }

  const renderMedicineCard = ({ item: dose }: { item: DoseEvent }) => {
    const isTaken = dose.status === 'taken';
    const isSkipped = dose.status === 'skipped';
    const isDue = dose.status === 'due';
    const food = formatFoodInstruction(dose.foodInstruction);

    return (
      <View style={[styles.cardWrapper, { width: cardWidth }]}>
        <View style={styles.cardContainer}>
          {/* Top 70% Medicine Image Box */}
          <View style={styles.imageBox}>
            {dose.imageUrl ? (
              <Image
                source={{ uri: dose.imageUrl }}
                style={styles.medicineImage}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.placeholderBox}>
                <View style={styles.placeholderCircle}>
                  <Pill size={64} color={colors.primary} />
                </View>
                <Text style={styles.placeholderText}>Medicine Photo</Text>
                <Text style={styles.placeholderSub}>No image uploaded yet</Text>
              </View>
            )}

            {/* Corner Badges */}
            <View style={styles.topBadgesRow}>
              {/* Scheduled Time Pill */}
              <View style={styles.timePill}>
                <Clock size={16} color="#0F172A" />
                <Text style={styles.timePillText}>{dose.scheduledTime}</Text>
              </View>

              {/* Status Badge */}
              {isTaken ? (
                <View style={[styles.statusBadge, styles.badgeTaken]}>
                  <Check size={16} color="#166534" strokeWidth={3} />
                  <Text style={styles.badgeTakenText}>
                    {dose.isLate ? 'Taken (Late)' : 'Taken'}
                  </Text>
                </View>
              ) : isSkipped ? (
                <View style={[styles.statusBadge, styles.badgeSkipped]}>
                  <Text style={styles.badgeSkippedText}>Skipped</Text>
                </View>
              ) : isDue ? (
                <View style={[styles.statusBadge, styles.badgeDue]}>
                  <AlertCircle size={16} color="#B91C1C" />
                  <Text style={styles.badgeDueText}>DUE NOW</Text>
                </View>
              ) : (
                <View style={[styles.statusBadge, styles.badgeUpcoming]}>
                  <Text style={styles.badgeUpcomingText}>Upcoming</Text>
                </View>
              )}
            </View>
          </View>

          {/* Bottom 30% Medicine Details & Big Buttons */}
          <View style={styles.detailsBox}>
            {/* Medicine Name (Big & Clear for Elders) */}
            <Text style={styles.medicineName} numberOfLines={1}>
              {dose.medicineName}
            </Text>

            {/* Strength and Dose Details */}
            <Text style={styles.medicineSubtitle}>
              {dose.doseQuantity || '1 dose'}
              {dose.strengthText ? ` • ${dose.strengthText}` : ''}
              {dose.medicineType ? ` • ${dose.medicineType}` : ''}
            </Text>

            {/* Food Instruction Badge */}
            <View style={styles.infoPillsRow}>
              <View style={[styles.foodPill, { backgroundColor: food.bg }]}>
                <Utensils size={14} color={food.color} />
                <Text style={[styles.foodPillText, { color: food.color }]}>
                  {food.text}
                </Text>
              </View>

              {/* Snooze button (if due/upcoming) */}
              {!isTaken && !isSkipped && (
                <TouchableOpacity
                  style={styles.snoozePill}
                  onPress={() => setSnoozeDoseItem(dose)}
                  activeOpacity={0.7}
                >
                  <Clock size={14} color="#64748B" />
                  <Text style={styles.snoozePillText}>Snooze</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Two Large Action Buttons (58px tall) */}
            <View style={styles.actionsRow}>
              {isTaken ? (
                <View style={styles.takenCompletedBox}>
                  <Check size={22} color="#16A34A" strokeWidth={3} />
                  <Text style={styles.takenCompletedText}>
                    Completed for Today
                  </Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={[
                      styles.skipButton,
                      isSkipped && styles.skipButtonActive,
                    ]}
                    onPress={() => handleSkipDose(dose)}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.skipButtonText,
                        isSkipped && styles.skipButtonActiveText,
                      ]}
                    >
                      {isSkipped ? 'Skipped' : 'Skip'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.takeButton}
                    onPress={() => handleTakeDose(dose)}
                    activeOpacity={0.8}
                  >
                    <Check size={22} color="#FFFFFF" strokeWidth={3} />
                    <Text style={styles.takeButtonText}>TAKE</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </View>
      </View>
    );
  };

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
      {/* Patient Header Card */}
      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <View style={styles.patientInfoCol}>
            <Text style={styles.todayDate}>
              TODAY •{' '}
              {new Date().toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </Text>
            <Text style={styles.patientHeading}>{currentPatient.name}</Text>
          </View>
          <View
            style={[
              styles.avatarCircle,
              { backgroundColor: currentPatient.colour },
            ]}
          >
            <Text style={styles.avatarInitial}>
              {currentPatient.name.charAt(0)}
            </Text>
          </View>
        </View>

        {/* Progress Bar & Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>
              {takenCount}/{totalCount}
            </Text>
            <Text style={styles.statLabel}>Taken</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={[styles.statVal, dueCount > 0 ? styles.statDue : null]}>
              {dueCount}
            </Text>
            <Text style={styles.statLabel}>Due Now</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statVal}>
              {totalCount > 0
                ? `${Math.round((takenCount / totalCount) * 100)}%`
                : '0%'}
            </Text>
            <Text style={styles.statLabel}>Adherence</Text>
          </View>
        </View>
      </View>

      {/* Device Alarm Warning Banner if silenced */}
      {!currentPatient.alarmsEnabledOnThisDevice && (
        <TouchableOpacity
          style={styles.alarmBanner}
          onPress={() => toggleDeviceAlarm(currentPatient.id)}
          activeOpacity={0.8}
        >
          <BellOff size={18} color="#B45309" />
          <View style={styles.alarmBannerTextGroup}>
            <Text style={styles.alarmBannerTitle}>
              Alarms silenced on this phone
            </Text>
            <Text style={styles.alarmBannerSub}>
              Tap to enable local alarms for {currentPatient.name}
            </Text>
          </View>
          <View style={styles.alarmEnablePill}>
            <Bell size={14} color="#B45309" />
            <Text style={styles.alarmEnablePillText}>Enable</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Global "Take All Due Now" Bar (if multiple medicines are due) */}
      {dueCount > 1 && (
        <View style={styles.globalDueBanner}>
          <View style={styles.globalDueTextWrapper}>
            <Text style={styles.globalDueTitle}>
              {dueCount} Medicines Due Right Now
            </Text>
            <Text style={styles.globalDueSub}>
              Mark all due medicines as taken with one tap
            </Text>
          </View>
          <TouchableOpacity
            style={styles.globalTakeAllBtn}
            onPress={handleTakeAllDueAcrossDay}
            activeOpacity={0.8}
          >
            <Check size={16} color="#FFFFFF" strokeWidth={3} />
            <Text style={styles.globalTakeAllBtnText}>Take All</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Medicine Carousel Header & Navigation Controls */}
      {patientDoses.length > 0 && (
        <View style={styles.carouselNavRow}>
          <TouchableOpacity
            style={[
              styles.navArrowBtn,
              activeIndex === 0 && styles.navArrowBtnDisabled,
            ]}
            onPress={() => scrollToMedicine(activeIndex - 1)}
            disabled={activeIndex === 0}
            activeOpacity={0.7}
          >
            <ChevronLeft
              size={24}
              color={activeIndex === 0 ? '#CBD5E1' : '#1E293B'}
            />
          </TouchableOpacity>

          <View style={styles.navCounterBox}>
            <Text style={styles.navCounterText}>
              Medicine {activeIndex + 1} of {patientDoses.length}
            </Text>
            <View style={styles.dotsRow}>
              {patientDoses.map((_, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    idx === activeIndex && styles.activeDot,
                  ]}
                />
              ))}
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.navArrowBtn,
              activeIndex === patientDoses.length - 1 &&
                styles.navArrowBtnDisabled,
            ]}
            onPress={() => scrollToMedicine(activeIndex + 1)}
            disabled={activeIndex === patientDoses.length - 1}
            activeOpacity={0.7}
          >
            <ChevronRight
              size={24}
              color={
                activeIndex === patientDoses.length - 1 ? '#CBD5E1' : '#1E293B'
              }
            />
          </TouchableOpacity>
        </View>
      )}

      {/* Carousel / Slider of Medicines */}
      {patientDoses.length === 0 ? (
        <Card style={styles.emptyCard}>
          <CalendarCheck
            size={48}
            color={colors.primary}
            strokeWidth={1.75}
            style={styles.emptyIcon}
          />
          <Text style={styles.emptyTitle}>No medicines scheduled today</Text>
          <Text style={styles.emptySub}>
            All caught up or no active prescriptions found for this member.
          </Text>
        </Card>
      ) : (
        <FlatList
          ref={flatListRef}
          data={patientDoses}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + 12}
          decelerationRate="fast"
          renderItem={renderMedicineCard}
          contentContainerStyle={styles.carouselContent}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          getItemLayout={(_, index) => ({
            length: cardWidth + 12,
            offset: (cardWidth + 12) * index,
            index,
          })}
        />
      )}

      {/* Snooze Dialog */}
      {snoozeDoseItem && (
        <SnoozeModal
          visible={Boolean(snoozeDoseItem)}
          onClose={() => setSnoozeDoseItem(null)}
          onConfirmSnooze={handleConfirmSnooze}
          title={`Snooze ${snoozeDoseItem.medicineName}`}
          medicineNames={[snoozeDoseItem.medicineName]}
        />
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
    paddingBottom: 80,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: 16,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  headerCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  patientInfoCol: {
    flex: 1,
  },
  todayDate: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.6,
  },
  patientHeading: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  statBox: {
    alignItems: 'center',
    flex: 1,
  },
  statVal: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  statDue: {
    color: '#DC2626',
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 26,
    backgroundColor: colors.cardBorder,
  },
  alarmBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  alarmBannerTextGroup: {
    flex: 1,
    marginHorizontal: spacing.sm,
  },
  alarmBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
  },
  alarmBannerSub: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
  },
  alarmEnablePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE68A',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
  },
  alarmEnablePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  globalDueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#DC2626',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  globalDueTextWrapper: {
    flex: 1,
    marginRight: spacing.md,
  },
  globalDueTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  globalDueSub: {
    fontSize: 12,
    color: '#FEE2E2',
    marginTop: 2,
  },
  globalTakeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
  },
  globalTakeAllBtnText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '800',
  },
  carouselNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
  },
  navArrowBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowBtnDisabled: {
    opacity: 0.4,
  },
  navCounterBox: {
    alignItems: 'center',
  },
  navCounterText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#CBD5E1',
  },
  activeDot: {
    width: 20,
    backgroundColor: colors.primary,
  },
  carouselContent: {
    paddingVertical: 4,
  },
  cardWrapper: {
    marginRight: 12,
  },
  cardContainer: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 3,
  },
  imageBox: {
    height: 310,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
    position: 'relative',
  },
  medicineImage: {
    width: '92%',
    height: '92%',
  },
  placeholderBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  placeholderText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  placeholderSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  topBadgesRow: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  timePillText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  badgeTaken: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  badgeTakenText: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '800',
  },
  badgeSkipped: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  badgeSkippedText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '700',
  },
  badgeDue: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  badgeDueText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '800',
  },
  badgeUpcoming: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  badgeUpcomingText: {
    color: '#1D4ED8',
    fontSize: 14,
    fontWeight: '700',
  },
  detailsBox: {
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  medicineName: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  medicineSubtitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#475569',
    marginTop: 4,
  },
  infoPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  foodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
  },
  foodPillText: {
    fontSize: 14,
    fontWeight: '800',
  },
  snoozePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  snoozePillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
  },
  skipButton: {
    flex: 1,
    height: 58,
    borderRadius: borderRadius.lg,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButtonActive: {
    backgroundColor: '#F1F5F9',
    borderColor: '#94A3B8',
  },
  skipButtonText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#64748B',
  },
  skipButtonActiveText: {
    color: '#475569',
  },
  takeButton: {
    flex: 1.4,
    height: 58,
    borderRadius: borderRadius.lg,
    backgroundColor: '#16A34A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#16A34A',
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 6,
    elevation: 3,
  },
  takeButtonText: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  takenCompletedBox: {
    flex: 1,
    height: 58,
    borderRadius: borderRadius.lg,
    backgroundColor: '#DCFCE7',
    borderWidth: 2,
    borderColor: '#86EFAC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  takenCompletedText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#166534',
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    borderRadius: borderRadius.lg,
    marginTop: spacing.md,
  },
  emptyIcon: {
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 22,
  },
});
