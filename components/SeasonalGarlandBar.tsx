import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import Svg, {
  Path,
  Circle,
  Polygon,
  G,
  Defs,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';
import { SeasonalThemePreset } from '../services/seasonalEngine';

export type GarlandVariant = 'tabbar' | 'button' | 'card';

interface SeasonalGarlandBarProps {
  /** Optional preview theme for Admin live preview */
  previewTheme?: SeasonalThemePreset | null;
  forceVisible?: boolean;
  widthOverride?: number;
  variant?: GarlandVariant;
}

/**
 * Exact Reference-Matched Festive Fairy-Light & Golden Star Garland:
 * - Clean gently-waving dark/gold cord right along the top rim
 * - Crisp, bright, glossy colored round bulbs (dynamically themed per celebration!)
 * - Soft luminous glow halos twinkling gently in 3 staggered waves (60fps native driver)
 * - 3–4 chunky, crisp 5-point yellow-gold stars dangling cleanly below the cord
 * Strictly pointerEvents="none" — never blocks touches, taps, or navigation.
 */
export default function SeasonalGarlandBar({
  previewTheme,
  forceVisible = false,
  widthOverride,
  variant = 'tabbar',
}: SeasonalGarlandBarProps) {
  const { width: winW } = useWindowDimensions();
  const ctx = useSeasonalCelebration();

  const theme = previewTheme !== undefined ? previewTheme : ctx.activeTheme;
  const visible = forceVisible
    ? Boolean(theme)
    : Boolean(theme && ctx.isActive && ctx.config.enableBottomGarland);

  const shouldAnimate = visible && !ctx.isReducedMotion && (forceVisible || ctx.isAppActive);

  // 3 smooth staggered twinkle wave channels (60fps native driver)
  const waveA = useRef(new Animated.Value(0.6)).current;
  const waveB = useRef(new Animated.Value(1)).current;
  const waveC = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      waveA.setValue(0.95);
      waveB.setValue(0.95);
      waveC.setValue(0.95);
      return;
    }

    const useNative = Platform.OS !== 'web';
    const makeWave = (val: Animated.Value, d1: number, d2: number, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration: d1,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
          Animated.timing(val, {
            toValue: 0.45,
            duration: d2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
        ])
      );

    const lA = makeWave(waveA, 820, 920, 0);
    const lB = makeWave(waveB, 880, 840, 260);
    const lC = makeWave(waveC, 780, 880, 520);
    lA.start();
    lB.start();
    lC.start();

    return () => {
      lA.stop();
      lB.stop();
      lC.stop();
    };
  }, [shouldAnimate, waveA, waveB, waveC]);

  // Match exact centered proportions from the reference design:
  // ~66% of bottom bar width (centered cleanly), ~76% of balance card width, ~96% of Fund Wallet button
  const barWidth =
    widthOverride ||
    (variant === 'button'
      ? 104
      : variant === 'card'
      ? Math.max(210, Math.min(winW - 88, 290))
      : Math.max(195, Math.min(winW * 0.64, 250)));

  const svgHeight = variant === 'button' ? 24 : 28;

  const palette = useMemo(() => {
    if (theme?.garlandColors?.length) return theme.garlandColors;
    return ['#38BDF8', '#FACC15', '#FFFFFF', '#FB923C', '#60A5FA'];
  }, [theme]);

  // Gentle organic wavy curve + crisp glossy balls sitting neatly along the cord + hanging 5-point gold stars
  const { wirePath, bulbs, stars } = useMemo(() => {
    const padX = variant === 'button' ? 7 : 10;
    const usableW = barWidth - padX * 2;
    const midY = variant === 'button' ? 8.5 : 10;
    const amp = variant === 'button' ? 2.4 : 3.2;
    const cycles = variant === 'button' ? 2 : 3;

    // Sample smooth sine-wave path so cord is sleek and natural (just like reference screenshot)
    const steps = 36;
    let d = '';
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = padX + u * usableW;
      const y = midY + Math.sin(u * Math.PI * 2 * cycles) * amp;
      d += s === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }

    const totalBulbs = variant === 'button' ? 9 : 15;
    const bulbRadius = variant === 'button' ? 3.2 : 4.0;
    const bulbItems: {
      idx: number;
      x: number;
      y: number;
      color: string;
      r: number;
      waveGroup: 0 | 1 | 2;
    }[] = [];

    for (let i = 0; i < totalBulbs; i++) {
      const u = i / (totalBulbs - 1);
      const x = padX + u * usableW;
      const waveY = midY + Math.sin(u * Math.PI * 2 * cycles) * amp;
      // Slight alternating vertical offset so colorful balls pop playfully along the wire
      const yOffset = i % 2 === 0 ? -0.9 : 1.1;
      bulbItems.push({
        idx: i,
        x,
        y: waveY + yOffset,
        color: palette[i % palette.length],
        r: i % 3 === 0 ? bulbRadius * 1.08 : bulbRadius * 0.94,
        waveGroup: (i % 3) as 0 | 1 | 2,
      });
    }

    // 3 (or 4 on card) crisp chunky 5-point yellow-gold stars hanging neatly below the cord
    const starPositions = variant === 'button' ? [0.16, 0.5, 0.84] : [0.13, 0.38, 0.64, 0.88];
    const starItems = starPositions.map((u, idx) => {
      const x = padX + u * usableW;
      const waveY = midY + Math.sin(u * Math.PI * 2 * cycles) * amp;
      return {
        idx,
        x,
        y: waveY + (variant === 'button' ? 7.5 : 9.5),
        outerR: variant === 'button' ? 4.8 : 6.0,
        innerR: variant === 'button' ? 2.1 : 2.6,
      };
    });

    return { wirePath: d, bulbs: bulbItems, stars: starItems };
  }, [barWidth, variant, palette]);

  if (!visible || !theme) return null;

  const getWave = (g: 0 | 1 | 2) => (g === 0 ? waveA : g === 1 ? waveB : waveC);

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: barWidth, height: svgHeight }]}>
      {/* Layer 1: Soft Staggered Luminous Halos Behind Each Ball (60fps Native Opacity) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {bulbs.map((b) => {
          const haloSize = b.r * 3.1;
          const animOp = getWave(b.waveGroup);
          return (
            <Animated.View
              key={`halo-${b.idx}`}
              style={[
                styles.haloDot,
                {
                  width: haloSize,
                  height: haloSize,
                  borderRadius: haloSize / 2,
                  left: b.x - haloSize / 2,
                  top: b.y - haloSize / 2,
                  backgroundColor: b.color,
                  opacity: animOp.interpolate({
                    inputRange: [0.45, 1],
                    outputRange: [0.22, 0.58],
                  }),
                  transform: [
                    {
                      scale: animOp.interpolate({
                        inputRange: [0.45, 1],
                        outputRange: [0.82, 1.2],
                      }),
                    },
                  ],
                },
              ]}
            />
          );
        })}
      </View>

      {/* Layer 2: Crisp Thin Curved Cord + Glossy 3D Colored Balls + Chunky Golden 5-Point Stars */}
      <Svg width={barWidth} height={svgHeight} viewBox={`0 0 ${barWidth} ${svgHeight}`}>
        <Defs>
          <RadialGradient id="starGoldHalo" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
            <Stop offset="50%" stopColor="#FACC15" stopOpacity="0.45" />
            <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Sleek dark-charcoal cord (exactly like reference screenshot) */}
        <Path
          d={wirePath}
          fill="none"
          stroke="rgba(15, 23, 42, 0.78)"
          strokeWidth={variant === 'button' ? '1.35' : '1.6'}
          strokeLinecap="round"
        />

        {/* Glossy 3D Colored Round Bulbs */}
        {bulbs.map((b) => (
          <G key={`bulb-${b.idx}`}>
            {/* Outer soft rim */}
            <Circle cx={b.x} cy={b.y} r={b.r} fill={b.color} />
            {/* Bright inner luminous highlight */}
            <Circle
              cx={b.x - b.r * 0.28}
              cy={b.y - b.r * 0.28}
              r={b.r * 0.36}
              fill="#FFFFFF"
              opacity="0.92"
            />
          </G>
        ))}

        {/* Chunky Bright 5-Point Yellow-Gold Stars Dangling Below */}
        {stars.map((st) => (
          <G key={`st-${st.idx}`}>
            <Circle cx={st.x} cy={st.y} r={st.outerR * 1.45} fill="url(#starGoldHalo)" />
            <Polygon
              points={buildFivePointStar(st.x, st.y, st.outerR, st.innerR)}
              fill="#FACC15"
              stroke="#FEF08A"
              strokeWidth="0.6"
            />
          </G>
        ))}
      </Svg>
    </View>
  );
}

function buildFivePointStar(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'center',
    position: 'relative',
    justifyContent: 'center',
  },
  haloDot: {
    position: 'absolute',
  },
});
