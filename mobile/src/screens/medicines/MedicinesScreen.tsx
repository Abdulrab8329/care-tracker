import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  RefreshControl,
  Image,
} from 'react-native';
import {
  Plus,
  Pill,
  RefreshCw,
  UserCheck,
  FileText,
  Search,
  X,
  Edit2,
  Trash2,
  RotateCcw,
} from 'lucide-react-native';
import { useMedicineManagement } from '../../hooks/useMedicineManagement';
import { Medicine, MedicineFormData, Schedule } from '../../types/medicine';
import { MedicineFormModal } from '../../components/medicine/MedicineFormModal';
import { Card } from '../../components/common/Card';
import { AppButton } from '../../components/common/AppButton';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';
import { formatTime12Hour } from '../../utils/doseGenerator';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatScheduleSummary(schedule: Schedule): string {
  let recurrenceText = 'Daily';
  if (schedule.recurrenceType === 'weekdays') {
    recurrenceText = 'Mon - Fri';
  } else if (schedule.recurrenceType === 'specific_weekdays') {
    const days = (schedule.selectedWeekdays || [])
      .map((d) => WEEKDAY_SHORT[d])
      .join(', ');
    recurrenceText = days ? `Every ${days}` : 'Selected Days';
  } else if (schedule.recurrenceType === 'every_n_days') {
    recurrenceText = `Every ${schedule.intervalDays || 2} Days`;
  }

  const timingDetails =
    schedule.timings && schedule.timings.length > 0
      ? schedule.timings
          .map((t) => `${formatTime12Hour(t.time)} (${t.dosageQuantity})`)
          .join(', ')
      : schedule.timesOfDay.map(formatTime12Hour).join(', ');

  return `${recurrenceText} • ${timingDetails}`;
}

export function MedicinesScreen() {
  const {
    currentPatient,
    patientMedicines,
    activeCount,
    discontinuedCount,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    addMedicine,
    updateMedicine,
    discontinueMedicine,
    reactivateMedicine,
    refreshMedicines,
  } = useMedicineManagement();

  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshMedicines();
    setRefreshing(false);
  }, [refreshMedicines]);

  const handleOpenAdd = () => {
    setEditingMedicine(null);
    setModalVisible(true);
  };

  const handleOpenEdit = (medicine: Medicine) => {
    setEditingMedicine(medicine);
    setModalVisible(true);
  };

  const handleSaveMedicine = async (
    formData: MedicineFormData
  ): Promise<Medicine | null> => {
    if (editingMedicine) {
      const ok = await updateMedicine(editingMedicine.id, formData);
      return ok ? editingMedicine : null;
    } else {
      const res = await addMedicine(formData);
      return res;
    }
  };

  const handleConfirmDiscontinue = (medicine: Medicine) => {
    Alert.alert(
      'Discontinue Medicine?',
      `Are you sure you want to discontinue ${medicine.name}? Future scheduled reminders will be cancelled. Past taken and skipped history will be safely preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discontinue',
          style: 'destructive',
          onPress: () => discontinueMedicine(medicine.id),
        },
      ]
    );
  };

  const handleConfirmReactivate = (medicine: Medicine) => {
    Alert.alert(
      'Reactivate Medicine?',
      `Do you want to reactivate ${medicine.name}? Daily reminder schedules will resume starting today.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reactivate',
          onPress: () => reactivateMedicine(medicine.id),
        },
      ]
    );
  };

  if (!currentPatient) {
    return (
      <View style={styles.centerContainer}>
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
        <View style={styles.headerTextWrapper}>
          <Text style={styles.headerSub}>{currentPatient.name.toUpperCase()}</Text>
          <Text style={styles.title}>Prescriptions</Text>
        </View>
        <AppButton
          title="Add Medicine"
          icon={<Plus size={16} color="#FFFFFF" strokeWidth={2.5} />}
          size="sm"
          fullWidth={false}
          onPress={handleOpenAdd}
        />
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <Search size={16} color={colors.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search medicines, strength, or doctor..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchQuery('')}
            style={styles.searchClearBtn}
          >
            <X size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setStatusFilter('active')}
          style={[
            styles.filterTab,
            statusFilter === 'active' && styles.filterTabActive,
          ]}
        >
          <Text
            style={[
              styles.filterText,
              statusFilter === 'active' && styles.filterTextActive,
            ]}
          >
            Active ({activeCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setStatusFilter('discontinued')}
          style={[
            styles.filterTab,
            statusFilter === 'discontinued' && styles.filterTabActive,
          ]}
        >
          <Text
            style={[
              styles.filterText,
              statusFilter === 'discontinued' && styles.filterTextActive,
            ]}
          >
            Discontinued ({discontinuedCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Medicines List */}
      {patientMedicines.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Pill size={40} color={colors.textMuted} strokeWidth={1.5} style={styles.emptyIcon} />
          <Text style={styles.emptyTitle}>
            {searchQuery
              ? 'No matching medicines found'
              : `No ${statusFilter} prescriptions`}
          </Text>
          <Text style={styles.emptySub}>
            {statusFilter === 'active'
              ? 'Tap "Add Medicine" to configure dosages, schedules, and daily reminders.'
              : 'Discontinued medicines will be archived here without affecting past history.'}
          </Text>
          {statusFilter === 'active' && !searchQuery && (
            <View style={styles.emptyActionWrapper}>
              <AppButton
                title="Add Medicine"
                icon={<Plus size={16} color="#FFFFFF" strokeWidth={2.5} />}
                size="sm"
                fullWidth={false}
                onPress={handleOpenAdd}
              />
            </View>
          )}
        </Card>
      ) : (
        patientMedicines.map((med) => {
          const isDiscontinued = med.status === 'discontinued';

          return (
            <Card
              key={med.id}
              style={[
                styles.medCard,
                isDiscontinued && styles.medCardDiscontinued,
              ]}
            >
              <View style={styles.medHeader}>
                {med.imageUrl ? (
                  <Image
                    source={{ uri: med.imageUrl }}
                    style={styles.medThumbnail}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.medThumbnailPlaceholder}>
                    <Pill size={22} color={colors.primary} />
                  </View>
                )}
                <View style={styles.medHeaderInfo}>
                  <Text style={[styles.medName, isDiscontinued && styles.textDiscontinued]}>
                    {med.name}{' '}
                    <Text style={styles.strengthText}>{med.strengthText}</Text>
                  </Text>
                  <View style={styles.tagsRow}>
                    <Text style={styles.typeBadge}>
                      {med.type.toUpperCase()}
                    </Text>
                    {med.foodInstruction !== 'none' && (
                      <Text style={styles.foodBadge}>
                        {med.foodInstruction.toUpperCase()} FOOD
                      </Text>
                    )}
                    {isDiscontinued && (
                      <Text style={styles.discontinuedBadge}>DISCONTINUED</Text>
                    )}
                  </View>
                </View>

                {/* Card Action Buttons */}
                <View style={styles.cardActionsRow}>
                  {!isDiscontinued ? (
                    <>
                      <TouchableOpacity
                        style={styles.actionIconBtn}
                        onPress={() => handleOpenEdit(med)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Edit2 size={16} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionIconBtn}
                        onPress={() => handleConfirmDiscontinue(med)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Trash2 size={16} color={colors.error} />
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      style={styles.reactivateBtn}
                      onPress={() => handleConfirmReactivate(med)}
                    >
                      <RotateCcw size={14} color={colors.primary} />
                      <Text style={styles.reactivateText}>Resume</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Schedules Section */}
              <View style={styles.scheduleBox}>
                <Text style={styles.scheduleLabel}>DOSAGE SCHEDULE</Text>
                {med.schedules.map((sch) => (
                  <View key={sch.id} style={styles.scheduleRow}>
                    <RefreshCw
                      size={13}
                      color={isDiscontinued ? colors.textMuted : colors.primary}
                      strokeWidth={2}
                      style={styles.scheduleIcon}
                    />
                    <Text
                      style={[
                        styles.scheduleSummary,
                        isDiscontinued && styles.textMuted,
                      ]}
                    >
                      {formatScheduleSummary(sch)}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Doctor & Clinic */}
              {(med.prescribedBy || med.clinicName) && (
                <View style={styles.doctorBox}>
                  <UserCheck size={13} color={colors.textSecondary} strokeWidth={2} style={styles.doctorIcon} />
                  <Text style={styles.doctorText}>
                    {med.prescribedBy || 'Attending Physician'}
                    {med.clinicName ? ` • ${med.clinicName}` : ''}
                  </Text>
                </View>
              )}

              {/* Notes */}
              {med.notes && (
                <View style={styles.notesBox}>
                  <FileText size={13} color={colors.textMuted} strokeWidth={2} style={styles.notesIcon} />
                  <Text style={styles.notesText}>{med.notes}</Text>
                </View>
              )}
            </Card>
          );
        })
      )}

      {/* Add / Edit Medicine Modal */}
      {modalVisible && (
        <MedicineFormModal
          visible={modalVisible}
          onClose={() => {
            setModalVisible(false);
            setEditingMedicine(null);
          }}
          onSave={handleSaveMedicine}
          patient={currentPatient}
          initialMedicine={editingMedicine}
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
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 70,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  headerTextWrapper: {
    flex: 1,
    marginRight: spacing.xs,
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.md,
  },
  searchIcon: {
    marginRight: spacing.xs,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
  },
  searchClearBtn: {
    padding: 6,
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    padding: 3,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  filterTabActive: {
    backgroundColor: colors.primaryLight,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  filterTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  emptyIcon: {
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyActionWrapper: {
    marginTop: spacing.md,
  },
  medCard: {
    marginBottom: spacing.md,
  },
  medCardDiscontinued: {
    opacity: 0.78,
    backgroundColor: '#F1F5F9',
  },
  medHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  medThumbnail: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    backgroundColor: '#F1F5F9',
    marginRight: spacing.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  medThumbnailPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  medHeaderInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  medName: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  textDiscontinued: {
    color: colors.textSecondary,
  },
  strengthText: {
    fontWeight: '600',
    color: colors.textSecondary,
    fontSize: 15,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  typeBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primaryDark,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  foodBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    backgroundColor: colors.background,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  discontinuedBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#991B1B',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  actionIconBtn: {
    padding: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.background,
  },
  reactivateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
  },
  reactivateText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  scheduleBox: {
    backgroundColor: colors.background,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginTop: spacing.xs,
  },
  scheduleLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scheduleIcon: {
    marginTop: 1,
  },
  scheduleSummary: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    flex: 1,
  },
  textMuted: {
    color: colors.textMuted,
  },
  doctorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  doctorIcon: {
    marginTop: 1,
  },
  doctorText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  notesBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  notesIcon: {
    marginTop: 2,
  },
  notesText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: 'italic',
    flex: 1,
  },
});
