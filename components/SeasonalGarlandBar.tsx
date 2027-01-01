import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle, Polygon, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';
import { SEASONAL_BRAND, SeasonalThemePreset } from '../services/seasonalEngine';

interface SeasonalGarlandBarProps {
  /** Optional preview theme for Admin live preview */
  previewTheme?: SeasonalThemePreset | null;
  forceVisible?: boolean;
  widthOverride?: number;
}

/**
 * Slim, luxury animated decorative garland that sits gracefully above the bottom navigation bar.
 * Strictly pointerEvents="none" — never blocks touches, taps, or navigation.
 */
export default function SeasonalGarlandBar({
  previewTheme,
  forceVisible = false,
  widthOverride,
}: SeasonalGarlandBarProps) {
  const { width: winW } = useWindowDimensions();
  const ctx = useSeasonalCelebration();

  const theme = previewTheme !== undefined ? previewTheme : ctx.activeTheme;
  const visible = forceVisible
    ? Boolean(theme)
    : Boolean(theme && ctx.isActive && ctx.config.enableBottomGarland);

  const shouldAnimate = visible && !ctx.isReducedMotion && (forceVisible || ctx.isAppActive);
  const pulseA = useRef(new Animated.Value(0.55)).current;
  const pulseB = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      pulseA.setValue(0.85);
      pulseB.setValue(0.85);
      return;
    }

    const useNative = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseA, {
            toValue: 1,
            duration: 1200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
          Animated.timing(pulseA, {
            toValue: 0.45,
            duration: 1200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
        ]),
        Animated.sequence([
          Animated.timing(pulseB, {
            toValue: 0.45,
            duration: 1200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
          Animated.timing(pulseB, {
            toValue: 1,
            duration: 1200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
        ]),
      ])
    );

    loop.start();
    return () => loop.stop();
  }, [shouldAnimate, pulseA, pulseB]);

  if (!visible || !theme) return null;

  const barWidth = Math.max(200, widthOverride || winW - 56);
  const colors = theme.garlandColors?.length
    ? theme.garlandColors
    : [SEASONAL_BRAND.goldPrimary, SEASONAL_BRAND.goldBright, SEASONAL_BRAND.white, SEASONAL_BRAND.silver];

  const isIslamic = theme.visualStyle === 'islamic_lanterns';
  const bulbCount = 9;
  const bulbs = Array.from({ length: bulbCount }, (_, i) => {
    const t = i / (bulbCount - 1);
    const x = 14 + t * (barWidth - 28);
    // Gentle double-festoon arch curve that dips gracefully on left & right and clears center Transfer button
    const centerGap = Math.abs(t - 0.5) < 0.14;
    const archY = centerGap ? 3 : 5 + Math.sin(t * Math.PI * 2) * 3.5;
    return {
      idx: i,
      x,
      y: Math.max(4, Math.abs(archY) + 4),
      color: colors[i % colors.length],
      isCenter: centerGap,
    };
  });

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: barWidth }]}>
      {/* Delicate 24K Gold Festoon Wire */}
      <Svg width={barWidth} height={18} viewBox={`0 0 ${barWidth} 18`}>
        <Defs>
          <SvgGradient id="garlandWire" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={SEASONAL_BRAND.goldPrimary} stopOpacity="0.25" />
            <Stop offset="25%" stopColor={SEASONAL_BRAND.goldBright} stopOpacity="0.85" />
            <Stop offset="50%" stopColor={SEASONAL_BRAND.silver} stopOpacity="0.2" />
            <Stop offset="75%" stopColor={SEASONAL_BRAND.goldBright} stopOpacity="0.85" />
            <Stop offset="100%" stopColor={SEASONAL_BRAND.goldPrimary} stopOpacity="0.25" />
          </SvgGradient>
        </Defs>

        {/* Left Festoon Arc */}
        <Path
          d={`M 10 12 Q ${barWidth * 0.22} 2 ${barWidth * 0.39} 11`}
          fill="none"
          stroke="url(#garlandWire)"
          strokeWidth="1.35"
        />
        {/* Right Festoon Arc */}
        <Path
          d={`M ${barWidth * 0.61} 11 Q ${barWidth * 0.78} 2 ${barWidth - 10} 12`}
          fill="none"
          stroke="url(#garlandWire)"
          strokeWidth="1.35"
        />

        {/* Mini Theme Charms along left & right festoons */}
        {bulbs.map((b) => {
          if (b.isCenter) return null;
          if (isIslamic && (b.idx === 2 || b.idx === 6)) {
            return (
              <Path
                key={`c-${b.idx}`}
                d={`M ${b.x + 2} ${b.y - 3} A 4 4 0 1 0 ${b.x + 2} ${b.y + 4} A 3 3 0 1 1 ${b.x + 2} ${b.y - 3} Z`}
                fill={SEASONAL_BRAND.goldBright}
              />
            );
          }
          if (b.idx % 2 === 1) {
            return (
              <Polygon
                key={`s-${b.idx}`}
                points={`${b.x},${b.y - 3.6} ${b.x + 1.2},${b.y - 1} ${b.x + 3.6},${b.y} ${b.x + 1.2},${b.y + 1.2} ${b.x},${b.y + 3.6} ${b.x - 1.2},${b.y + 1.2} ${b.x - 3.6},${b.y} ${b.x - 1.2},${b.y - 1}`}
                fill={b.color}
              />
            );
          }
          return <Circle key={`d-${b.idx}`} cx={b.x} cy={b.y} r="2.4" fill={b.color} />;
        })}
      </Svg>

      {/* Alternating Animated Glow Beads (Native 60fps Opacity) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {bulbs.map((b) => {
          if (b.isCenter) return null;
          const animOp = b.idx % 2 === 0 ? pulseA : pulseB;
          return (
            <Animated.View
              key={`glow-${b.idx}`}
              style={[
                styles.glowDot,
                {
                  left: b.x - 4.5,
                  top: b.y - 4.5,
                  backgroundColor: b.color,
                  opacity: animOp,
                },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 18,
    alignSelf: 'center',
    position: 'relative',
    justifyContent: 'center',
  },
  glowDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 4,
  },
});
