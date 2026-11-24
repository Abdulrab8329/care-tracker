import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface PatientAvatarProps {
  name: string;
  color: string;
  size?: number;
  isSelected?: boolean;
  onPress?: () => void;
}

export function PatientAvatar({
  name,
  color,
  size = 40,
  isSelected = false,
  onPress,
}: PatientAvatarProps) {
  const initial = name ? name.charAt(0).toUpperCase() : '?';

  const avatar = (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        isSelected && styles.selectedBorder,
      ]}
    >
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
        {avatar}
      </TouchableOpacity>
    );
  }

  return avatar;
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBorder: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  initial: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
