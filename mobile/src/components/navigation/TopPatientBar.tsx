import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Bell, Plus, Check } from 'lucide-react-native';
import { usePatientStore } from '../../store/usePatientStore';
import { PatientAvatar } from '../common/PatientAvatar';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

interface TopPatientBarProps {
  onAddPatientPress?: () => void;
}

export function TopPatientBar({ onAddPatientPress }: TopPatientBarProps) {
  const patients = usePatientStore((s) => s.patients);
  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const selectPatient = usePatientStore((s) => s.selectPatient);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {patients.map((patient) => {
          const isSelected = patient.id === selectedPatientId;
          return (
            <TouchableOpacity
              key={patient.id}
              activeOpacity={0.75}
              onPress={() => selectPatient(patient.id)}
              style={[
                styles.patientChip,
                isSelected && styles.patientChipSelected,
              ]}
            >
              <PatientAvatar
                name={patient.name}
                color={patient.colour}
                size={30}
                isSelected={isSelected}
              />
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.patientName,
                  isSelected && styles.patientNameSelected,
                ]}
              >
                {patient.name}
              </Text>
              {patient.alarmsEnabledOnThisDevice && (
                <Bell
                  size={12}
                  color={isSelected ? colors.primary : colors.textMuted}
                  strokeWidth={2.5}
                />
              )}
              {isSelected && (
                <View style={styles.activeDot}>
                  <Check size={10} color="#FFFFFF" strokeWidth={3.5} />
                </View>
              )}
            </TouchableOpacity>
          );
        })}

        {onAddPatientPress && (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onAddPatientPress}
            style={styles.addChip}
          >
            <View style={styles.addCircle}>
              <Plus size={14} color={colors.textSecondary} strokeWidth={2.5} />
            </View>
            <Text style={styles.addText}>Add</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
    paddingVertical: spacing.sm,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  patientChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: borderRadius.full,
    borderWidth: 1.5,
    borderColor: 'transparent',
    gap: 7,
  },
  patientChipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
    elevation: 2,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  patientName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    maxWidth: 120,
  },
  patientNameSelected: {
    color: colors.primaryDark,
    fontWeight: '800',
  },
  activeDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 1,
  },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: borderRadius.full,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.cardBorder,
    gap: 6,
    backgroundColor: colors.surface,
  },
  addCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});
