import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform } from 'react-native';
import Svg, {
  Ellipse,
  Path,
  Polygon,
  Circle,
  Defs,
  RadialGradient,
  Stop,
  G,
} from 'react-native-svg';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';

/**
 * Luxury 3D Glossy Metallic Festive Balloons & Sparkles accent for the Dashboard Balance Card.
 * Floats gracefully in the subtle top-right/center-right atmosphere of the Navy Balance Card
 * with smooth 60fps bobbing motion, strictly pointerEvents="none" so it never blocks touches.
 */
export default function SeasonalBalanceCardDecor() {
  const ctx = useSeasonalCelebration();
  const visible = Boolean(ctx.isActive && ctx.activeTheme && ctx.config.enableTopDecorations);
  const shouldAnimate = visible && !ctx.isReducedMotion && ctx.isAppActive;

  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;
  const sparkleOp = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      floatA.setValue(0);
      floatB.setValue(0);
      sparkleOp.setValue(0.85);
      return;
    }

    const useNative = Platform.OS !== 'web';
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(floatA, {
          toValue: 1,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(floatA, {
          toValue: 0,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const loopB = Animated.loop(
      Animated.sequence([
        Animated.delay(450),
        Animated.timing(floatB, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(floatB, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const loopSpark = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkleOp, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(sparkleOp, {
          toValue: 0.35,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
      ])
    );

    loopA.start();
    loopB.start();
    loopSpark.start();

    return () => {
      loopA.stop();
      loopB.stop();
      loopSpark.stop();
    };
  }, [shouldAnimate, floatA, floatB, sparkleOp]);

  if (!visible || !ctx.activeTheme) return null;

  const isIslamic = ctx.activeTheme.visualStyle === 'islamic_lanterns';

  const translateYA = floatA.interpolate({ inputRange: [0, 1], outputRange: [0, -5.5] });
  const rotateA = floatA.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '3deg'] });
  const translateYB = floatB.interpolate({ inputRange: [0, 1], outputRange: [0, -4.5] });
  const rotateB = floatB.interpolate({ inputRange: [0, 1], outputRange: ['4deg', '-3deg'] });

  return (
    <View pointerEvents="none" style={styles.container}>
      {/* Left-side 3D Glossy Gold Balloon Cluster (Floats subtly near center-right behind buttons) */}
      <Animated.View
        style={[
          styles.balloonGoldWrap,
          { transform: [{ translateY: translateYA }, { rotate: rotateA }] },
        ]}
      >
        <Svg width={44} height={64} viewBox="0 0 44 64">
          <Defs>
            <RadialGradient id="goldBalloon3D" cx="35%" cy="28%" r="68%">
              <Stop offset="0%" stopColor="#FFFBEB" />
              <Stop offset="28%" stopColor="#FDE047" />
              <Stop offset="70%" stopColor="#F59E0B" />
              <Stop offset="100%" stopColor="#92400E" />
            </RadialGradient>
          </Defs>
          {/* Curly Golden String */}
          <Path
            d="M22 39 Q19 46 23 52 Q26 57 21 63"
            fill="none"
            stroke="#FDE047"
            strokeWidth="1.15"
            strokeOpacity="0.72"
          />
          {/* Knot */}
          <Polygon points="20,38 24,38 22,35" fill="#D97706" />
          {/* 3D Glossy Balloon Body */}
          <Ellipse cx="22" cy="20" rx="14.5" ry="17.5" fill="url(#goldBalloon3D)" />
          {/* Curved Specular Glass Highlight */}
          <Path
            d="M14 12 C13.5 8.5 16.5 6 19.5 6.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.85"
          />
          <Circle cx="13.5" cy="15.8" r="1.3" fill="#FFFFFF" opacity="0.75" />
        </Svg>
      </Animated.View>

      {/* Secondary 3D Sky-Blue / Pearl-Silver Balloon (Slight overlap for 3D depth) */}
      <Animated.View
        style={[
          styles.balloonBlueWrap,
          { transform: [{ translateY: translateYB }, { rotate: rotateB }] },
        ]}
      >
        <Svg width={36} height={54} viewBox="0 0 36 54">
          <Defs>
            <RadialGradient id="blueBalloon3D" cx="35%" cy="28%" r="68%">
              <Stop offset="0%" stopColor="#F0F9FF" />
              <Stop offset="30%" stopColor={isIslamic ? '#E2E8F0' : '#38BDF8'} />
              <Stop offset="72%" stopColor={isIslamic ? '#94A3B8' : '#0284C7'} />
              <Stop offset="100%" stopColor={isIslamic ? '#334155' : '#1E3A8A'} />
            </RadialGradient>
          </Defs>
          <Path
            d="M18 32 Q21 39 17 44 Q14 48 19 53"
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="1"
            strokeOpacity="0.65"
          />
          <Polygon points="16.5,31.5 19.5,31.5 18,29" fill={isIslamic ? '#94A3B8' : '#0284C7'} />
          <Ellipse cx="18" cy="16.5" rx="11.5" ry="14" fill="url(#blueBalloon3D)" />
          <Path
            d="M12 10.5 C11.8 7.8 14 6 16.5 6.3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            opacity="0.88"
          />
        </Svg>
      </Animated.View>

      {/* Twinkling Micro Gold Stars / Mini Crescent Accent */}
      <Animated.View style={[styles.sparkleAccent, { opacity: sparkleOp }]}>
        <Svg width={24} height={24} viewBox="0 0 24 24">
          {isIslamic ? (
            <G>
              <Path
                d="M16 4 C10.5 4.6 6.8 9.2 7.5 14.5 C8.2 19.6 13.2 22.8 18.2 20.6 C14.5 21 11.2 18.4 10.8 14.6 C10.4 10.8 12.8 6.8 16 4 Z"
                fill="#FDE047"
              />
              <Polygon points="18.5,7 19.2,9 21.2,9.2 19.6,10.5 20.1,12.5 18.5,11.4 16.9,12.5 17.4,10.5 15.8,9.2 17.8,9" fill="#FFFFFF" />
            </G>
          ) : (
            <G>
              <Path d="M12 2 L13.8 9.2 L21 11 L13.8 12.8 L12 20 L10.2 12.8 L3 11 L10.2 9.2 Z" fill="#FDE047" />
              <Circle cx="19" cy="5" r="1.4" fill="#FFFFFF" />
            </G>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 4,
    right: 112,
    width: 78,
    height: 70,
    zIndex: 2,
    opacity: 0.9,
  },
  balloonGoldWrap: {
    position: 'absolute',
    right: 18,
    top: 0,
  },
  balloonBlueWrap: {
    position: 'absolute',
    right: 0,
    top: 10,
  },
  sparkleAccent: {
    position: 'absolute',
    left: 2,
    top: 6,
  },
});
