import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Polygon,
  G,
  Defs,
  LinearGradient as SvgGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';
import { SEASONAL_BRAND, SeasonalThemePreset } from '../services/seasonalEngine';

export type GarlandVariant = 'tabbar' | 'button' | 'card';

interface SeasonalGarlandBarProps {
  /** Optional preview theme for Admin live preview */
  previewTheme?: SeasonalThemePreset | null;
  forceVisible?: boolean;
  widthOverride?: number;
  variant?: GarlandVariant;
}

const FESTIVE_BULB_PALETTES: Record<string, string[]> = {
  islamic_lanterns: ['#FDE047', '#FFFFFF', '#F5B82E', '#38BDF8', '#FEF08A'],
  fireworks_gold: ['#FDE047', '#38BDF8', '#FFFFFF', '#F59E0B', '#60A5FA'],
  festive_lights: ['#38BDF8', '#FDE047', '#FFFFFF', '#F59E0B', '#93C5FD'],
  royal_anniversary: ['#FDE047', '#F5B82E', '#FFFFFF', '#38BDF8', '#E2E8F0'],
};

/**
 * Realistic 3D glowing string-light garland draped along the top rim of the Bottom Navigation Bar,
 * hero buttons (e.g. Fund Wallet / Deposit), or cards — inspired by luxury festive fintech fairy lights.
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

  // 3 staggered twinkle wave channels for lifelike fairy-light shimmer (60fps native driver)
  const waveA = useRef(new Animated.Value(0.45)).current;
  const waveB = useRef(new Animated.Value(1)).current;
  const waveC = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      waveA.setValue(0.92);
      waveB.setValue(0.92);
      waveC.setValue(0.92);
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
            toValue: 0.35,
            duration: d2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
        ])
      );

    const lA = makeWave(waveA, 850, 950, 0);
    const lB = makeWave(waveB, 900, 850, 280);
    const lC = makeWave(waveC, 800, 900, 560);
    lA.start();
    lB.start();
    lC.start();

    return () => {
      lA.stop();
      lB.stop();
      lC.stop();
    };
  }, [shouldAnimate, waveA, waveB, waveC]);

  const barWidth =
    widthOverride ||
    (variant === 'button'
      ? 112
      : variant === 'card'
      ? Math.max(200, winW - 64)
      : Math.max(220, winW - 52));

  const svgHeight = variant === 'button' ? 22 : 28;
  const isIslamic = theme?.visualStyle === 'islamic_lanterns';

  const palette = useMemo(() => {
    if (!theme) return FESTIVE_BULB_PALETTES.fireworks_gold;
    return FESTIVE_BULB_PALETTES[theme.visualStyle] || FESTIVE_BULB_PALETTES.fireworks_gold;
  }, [theme]);

  // Compute realistic scalloped cable path & bulb positions along the curve
  const { wirePath, bulbs, charms } = useMemo(() => {
    const padX = variant === 'button' ? 6 : 10;
    const usableW = barWidth - padX * 2;
    const scallops = variant === 'button' ? 2 : 4;
    const segW = usableW / scallops;
    const topY = variant === 'button' ? 5 : 6;
    const sagY = variant === 'button' ? 11.5 : 14.5;

    // Build smooth quadratic scalloped wire path
    let d = `M ${padX} ${topY}`;
    for (let s = 0; s < scallops; s++) {
      const x1 = padX + s * segW;
      const x2 = x1 + segW;
      const cx = (x1 + x2) / 2;
      d += ` Q ${cx.toFixed(1)} ${sagY.toFixed(1)} ${x2.toFixed(1)} ${topY.toFixed(1)}`;
    }

    const totalBulbs = variant === 'button' ? 7 : variant === 'card' ? 11 : 13;
    const bulbItems: {
      idx: number;
      x: number;
      y: number;
      color: string;
      radius: number;
      waveGroup: 0 | 1 | 2;
    }[] = [];

    for (let i = 0; i < totalBulbs; i++) {
      const u = i / (totalBulbs - 1);
      const x = padX + u * usableW;
      // Evaluate exact quadratic Bézier height for the active scallop segment
      const segPos = u * scallops;
      const segIdx = Math.min(scallops - 1, Math.floor(segPos));
      const t = Math.min(1, Math.max(0, segPos - segIdx));
      const y = (1 - t) * (1 - t) * topY + 2 * (1 - t) * t * sagY + t * t * topY;

      bulbItems.push({
        idx: i,
        x,
        y,
        color: palette[i % palette.length],
        radius: variant === 'button' ? 2.8 : 3.4,
        waveGroup: (i % 3) as 0 | 1 | 2,
      });
    }

    // Hanging golden 5-point stars / miniature crescents at each scallop valley
    const charmItems: { idx: number; x: number; topY: number; bottomY: number; color: string }[] = [];
    for (let s = 0; s < scallops; s++) {
      const cx = padX + (s + 0.5) * segW;
      // Midpoint of quadratic Bézier is (topY + sagY) / 2
      const valleyY = (topY + sagY) / 2;
      charmItems.push({
        idx: s,
        x: cx,
        topY: valleyY + 1,
        bottomY: valleyY + (variant === 'button' ? 6.5 : 8.5),
        color: s % 2 === 0 ? SEASONAL_BRAND.goldBright : '#38BDF8',
      });
    }

    return { wirePath: d, bulbs: bulbItems, charms: charmItems };
  }, [barWidth, variant, palette]);

  if (!visible || !theme) return null;

  const getWave = (g: 0 | 1 | 2) => (g === 0 ? waveA : g === 1 ? waveB : waveC);

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: barWidth, height: svgHeight }]}>
      {/* Layer 1: Realistic Scalloped Cable + Socket Caps + Hanging Golden Stars */}
      <Svg width={barWidth} height={svgHeight} viewBox={`0 0 ${barWidth} ${svgHeight}`}>
        <Defs>
          <SvgGradient id="festoonCord" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#94A3B8" stopOpacity="0.65" />
            <Stop offset="25%" stopColor="#F5B82E" stopOpacity="0.95" />
            <Stop offset="50%" stopColor="#E2E8F0" stopOpacity="0.9" />
            <Stop offset="75%" stopColor="#F5B82E" stopOpacity="0.95" />
            <Stop offset="100%" stopColor="#94A3B8" stopOpacity="0.65" />
          </SvgGradient>
          <RadialGradient id="goldStarGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <Stop offset="45%" stopColor="#FDE047" stopOpacity="0.85" />
            <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Subtle dark shadow cord underneath for 3D depth */}
        <Path
          d={wirePath}
          fill="none"
          stroke="rgba(4, 16, 54, 0.55)"
          strokeWidth={variant === 'button' ? '2.1' : '2.4'}
          strokeLinecap="round"
        />
        {/* Metallic Gold/Silver Festoon Wire */}
        <Path
          d={wirePath}
          fill="none"
          stroke="url(#festoonCord)"
          strokeWidth={variant === 'button' ? '1.15' : '1.35'}
          strokeLinecap="round"
        />

        {/* Hanging 5-Point Golden Stars (or Islamic Mini Crescents) from Scallop Valleys */}
        {charms.map((c) => (
          <G key={`charm-${c.idx}`}>
            <Line
              x1={c.x}
              y1={c.topY}
              x2={c.x}
              y2={c.bottomY - 2}
              stroke="#F5B82E"
              strokeWidth="0.9"
              strokeOpacity="0.85"
            />
            <Circle cx={c.x} cy={c.bottomY} r={variant === 'button' ? 4.5 : 5.8} fill="url(#goldStarGlow)" />
            {isIslamic && c.idx % 2 === 1 ? (
              <Path
                d={`M ${c.x + 2} ${c.bottomY - 3.2} A 3.6 3.6 0 1 0 ${c.x + 2} ${c.bottomY + 3.2} A 2.6 2.6 0 1 1 ${c.x + 2} ${c.bottomY - 3.2} Z`}
                fill="#FDE047"
              />
            ) : (
              <Polygon
                points={buildFivePointStar(c.x, c.bottomY, variant === 'button' ? 3.2 : 4.2, variant === 'button' ? 1.4 : 1.9)}
                fill="#FDE047"
                stroke="#FFFFFF"
                strokeWidth="0.4"
              />
            )}
          </G>
        ))}

        {/* Individual 3D Bulb Socket Caps & Luminous Glass Cores */}
        {bulbs.map((b) => (
          <G key={`bulb-${b.idx}`}>
            {/* Mini dark metallic cap */}
            <Circle cx={b.x} cy={b.y - 0.8} r={b.radius * 0.55} fill="#0F172A" />
            {/* Bulb colored body */}
            <Circle cx={b.x} cy={b.y + 1.4} r={b.radius} fill={b.color} />
            {/* White specular glass reflection dot */}
            <Circle cx={b.x - b.radius * 0.3} cy={b.y + 0.6} r={b.radius * 0.35} fill="#FFFFFF" opacity="0.92" />
          </G>
        ))}
      </Svg>

      {/* Layer 2: Staggered Animated Radiant Light Halos (60fps Native Opacity) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {bulbs.map((b) => {
          const glowSize = variant === 'button' ? 11 : 14;
          const animOp = getWave(b.waveGroup);
          return (
            <Animated.View
              key={`halo-${b.idx}`}
              style={[
                styles.haloDot,
                {
                  width: glowSize,
                  height: glowSize,
                  borderRadius: glowSize / 2,
                  left: b.x - glowSize / 2,
                  top: b.y + 1.4 - glowSize / 2,
                  backgroundColor: b.color,
                  opacity: animOp.interpolate({
                    inputRange: [0.35, 1],
                    outputRange: [0.22, 0.72],
                  }),
                  transform: [
                    {
                      scale: animOp.interpolate({
                        inputRange: [0.35, 1],
                        outputRange: [0.75, 1.25],
                      }),
                    },
                  ],
                },
              ]}
            />
          );
        })}
      </View>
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
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
});
