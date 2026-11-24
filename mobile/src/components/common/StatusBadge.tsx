import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Check,
  Clock,
  X,
  AlertCircle,
  Calendar,
  AlertTriangle,
} from 'lucide-react-native';
import { DoseStatus } from '../../types/dose';
import { colors } from '../../theme/colors';

interface StatusBadgeProps {
  status: DoseStatus;
  isLate?: boolean;
}

export function StatusBadge({ status, isLate }: StatusBadgeProps) {
  let label = 'Upcoming';
  let textColor = colors.statusUpcoming;
  let bgColor = colors.statusUpcomingBg;
  let IconComponent = Calendar;

  if (status === 'taken') {
    if (isLate) {
      label = 'Taken (Late)';
      textColor = colors.statusTakenLate;
      bgColor = colors.statusTakenLateBg;
      IconComponent = AlertTriangle;
    } else {
      label = 'Taken';
      textColor = colors.statusTaken;
      bgColor = colors.statusTakenBg;
      IconComponent = Check;
    }
  } else if (status === 'due') {
    label = 'Due Now';
    textColor = '#A16207'; // Deep Amber
    bgColor = colors.statusDueBg;
    IconComponent = Clock;
  } else if (status === 'skipped') {
    label = 'Skipped';
    textColor = colors.statusSkipped;
    bgColor = colors.statusSkippedBg;
    IconComponent = X;
  } else if (status === 'missed') {
    label = 'Missed';
    textColor = colors.statusMissed;
    bgColor = colors.statusMissedBg;
    IconComponent = AlertCircle;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      <IconComponent size={11} color={textColor} strokeWidth={3} style={styles.icon} />
      <Text style={[styles.text, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    gap: 4,
  },
  icon: {
    marginRight: 1,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
