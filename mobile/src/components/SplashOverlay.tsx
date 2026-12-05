import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const SETTLE_MS = 1100;
const FADE_MS = 400;
const HEART =
  'M144,178C118,158 108,146 108,132C108,120 117,112 128,112C135,112 141,116 144,122C147,116 153,112 160,112C171,112 180,120 180,132C180,146 170,158 144,178Z';

type Props = { ready: boolean; skip?: boolean };

export function SplashOverlay({ ready, skip = false }: Props) {
  const [visible, setVisible] = useState(!skip);
  const [settled, setSettled] = useState(false);
  const intro = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (skip) return;
    Animated.timing(intro, {
      toValue: 1,
      duration: SETTLE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setSettled(true));
  }, [skip, intro]);

  useEffect(() => {
    if (!settled || !ready) return;
    Animated.timing(fade, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() =>
      setVisible(false),
    );
  }, [settled, ready, fade]);

  if (skip || !visible) return null;

  const scale = intro.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] });
  const hourRotate = intro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-55deg'] });
  const minuteRotate = intro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '60deg'] });
  const textOpacity = intro.interpolate({
    inputRange: [0.4, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View style={[styles.root, { opacity: fade }]} pointerEvents="auto">
      <Animated.View style={{ opacity: intro, transform: [{ scale }] }}>
        <View style={styles.emblem}>
          <Svg width={120} height={120} viewBox="0 0 120 120">
            <Defs>
              <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#2563EB" />
                <Stop offset="1" stopColor="#0D9488" />
              </LinearGradient>
            </Defs>
            <Rect width={120} height={120} rx={28} fill="url(#g)" />
            <G transform="translate(-84 -86)" fill="none" stroke="#FFFFFF" strokeLinejoin="round">
              <Path d={HEART} strokeWidth={5} />
              <G transform="translate(144 146) scale(0.78) translate(-144 -146)">
                <Path d={HEART} strokeWidth={3.2} />
              </G>
            </G>
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: hourRotate }] }]}>
            <Svg width={120} height={120} viewBox="0 0 120 120">
              <Path
                d="M60,60L60,50"
                stroke="#FFFFFF"
                strokeWidth={4}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: minuteRotate }] }]}>
            <Svg width={120} height={120} viewBox="0 0 120 120">
              <Path
                d="M60,60L60,45"
                stroke="#FFFFFF"
                strokeWidth={4}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </Animated.View>
        </View>
      </Animated.View>
      <Animated.Text style={[styles.title, { opacity: textOpacity }]}>MedTracker</Animated.Text>
      <Animated.Text style={[styles.tagline, { opacity: textOpacity }]}>
        On-time care, every dose
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  emblem: { width: 120, height: 120 },
  title: {
    marginTop: 24,
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  tagline: { marginTop: 6, fontSize: 15, color: '#64748B' },
});
