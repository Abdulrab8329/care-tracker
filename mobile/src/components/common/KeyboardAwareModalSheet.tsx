import React from 'react';
import { View, StyleSheet, useWindowDimensions, StyleProp, ViewStyle } from 'react-native';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { colors } from '../../theme/colors';
import { borderRadius } from '../../theme/spacing';

interface KeyboardAwareModalSheetProps {
  children: React.ReactNode;
  variant?: 'bottom' | 'center';
  sheetStyle?: StyleProp<ViewStyle>;
}

export function KeyboardAwareModalSheet({
  children,
  variant = 'bottom',
  sheetStyle,
}: KeyboardAwareModalSheetProps) {
  const keyboardHeight = useKeyboardInset();
  const { height: windowHeight } = useWindowDimensions();
  const dynamicMaxHeight = Math.max(240, windowHeight - keyboardHeight - 48);

  return (
    <View
      style={[
        styles.overlay,
        variant === 'center' ? styles.overlayCenter : styles.overlayBottom,
        { paddingBottom: keyboardHeight },
      ]}
    >
      <View
        style={[
          variant === 'center' ? styles.centerSheet : styles.bottomSheet,
          { maxHeight: dynamicMaxHeight },
          sheetStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  overlayBottom: {
    justifyContent: 'flex-end',
  },
  overlayCenter: {
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  bottomSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    width: '100%',
  },
  centerSheet: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    width: '100%',
  },
});
