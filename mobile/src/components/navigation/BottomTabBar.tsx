import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ClipboardList,
  Pill,
  Users,
  Activity,
  UserCircle2,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { spacing } from '../../theme/spacing';

export type MainTabType = 'today' | 'medicines' | 'family' | 'history' | 'spike';

interface BottomTabBarProps {
  currentTab: MainTabType;
  onTabChange: (tab: MainTabType) => void;
  dueCount?: number;
}

export function BottomTabBar({
  currentTab,
  onTabChange,
  dueCount = 0,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(insets.bottom, 10);

  const tabs: { key: MainTabType; label: string; icon: any }[] = [
    { key: 'today', label: 'Today', icon: ClipboardList },
    { key: 'medicines', label: 'Medicines', icon: Pill },
    { key: 'family', label: 'Family', icon: Users },
    { key: 'history', label: 'History', icon: Activity },
    { key: 'spike', label: 'Profile', icon: UserCircle2 },
  ];

  return (
    <View style={[styles.container, { paddingBottom: safeBottom }]}>
      {tabs.map((tab) => {
        const isActive = currentTab === tab.key;
        const IconComponent = tab.icon;
        const iconColor = isActive ? colors.primary : colors.textMuted;

        return (
          <TouchableOpacity
            key={tab.key}
            activeOpacity={0.7}
            onPress={() => onTabChange(tab.key)}
            style={[styles.tabItem, isActive && styles.tabItemActive]}
          >
            <View style={styles.iconWrapper}>
              <IconComponent
                size={21}
                color={iconColor}
                strokeWidth={isActive ? 2.5 : 2}
              />
              {tab.key === 'today' && dueCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{dueCount}</Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.tabLabel,
                isActive && styles.tabLabelActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
    paddingTop: spacing.xs + 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    minHeight: 46,
  },
  tabItemActive: {
    transform: [{ scale: 1.04 }],
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -10,
    backgroundColor: colors.statusMissed,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
  },
  tabLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },
});
