import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Polygon,
  G,
  Defs,
  RadialGradient,
  LinearGradient as SvgGradient,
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
 * Celebration-Specific Modern 3D Garland Bar:
 * - New Year: Glowing fairy-light balls + 3D Faceted Beveled 5-Point Golden Stars
 * - Ramadan: Delicate gold arch wire with Hanging Mini Moroccan Lanterns (Fanous) & Golden Crescents
 * - Eid al-Fitr / Eid al-Adha: Royal Gold & Turquoise/Emerald Crescent + Faceted Star Garland
 * - Muharram: Celestial Silver & Sapphire Starlight Garland with Moon Charms
 * - App Launch Anniversary: Royal 24K Gold & Diamond-Violet Ribbon Garland with Faceted Diamond Gems
 * - Christmas: Warm Festive Red, Emerald, Gold & Snow-White Lights + 3D Golden Stars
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
            toValue: 0.42,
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

  const barWidth =
    widthOverride ||
    (variant === 'button'
      ? 104
      : variant === 'card'
      ? Math.max(210, Math.min(winW - 88, 290))
      : Math.max(195, Math.min(winW * 0.66, 255)));

  const svgHeight = variant === 'button' ? 26 : 32;
  const celebrationId = theme?.id || 'new_year';

  const palette = useMemo(() => {
    if (theme?.garlandColors?.length) return theme.garlandColors;
    return ['#38BDF8', '#FACC15', '#FFFFFF', '#FB923C', '#60A5FA'];
  }, [theme]);

  const { wirePath, bulbs, charms } = useMemo(() => {
    const padX = variant === 'button' ? 7 : 10;
    const usableW = barWidth - padX * 2;
    const midY = variant === 'button' ? 8.5 : 10;
    const amp = variant === 'button' ? 2.4 : 3.2;
    const cycles = variant === 'button' ? 2 : 3;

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

    const charmPositions = variant === 'button' ? [0.18, 0.5, 0.82] : [0.13, 0.38, 0.64, 0.88];
    const charmItems = charmPositions.map((u, idx) => {
      const x = padX + u * usableW;
      const waveY = midY + Math.sin(u * Math.PI * 2 * cycles) * amp;
      return {
        idx,
        x,
        cordY: waveY,
        y: waveY + (variant === 'button' ? 8.5 : 11),
        outerR: variant === 'button' ? 5.2 : 6.6,
        innerR: variant === 'button' ? 2.2 : 2.8,
      };
    });

    return { wirePath: d, bulbs: bulbItems, charms: charmItems };
  }, [barWidth, variant, palette]);

  if (!visible || !theme) return null;

  const getWave = (g: 0 | 1 | 2) => (g === 0 ? waveA : g === 1 ? waveB : waveC);
  const isRamadan = celebrationId === 'ramadan';
  const isEid = celebrationId === 'eid_fitr' || celebrationId === 'eid_adha';
  const isMuharram = celebrationId === 'muharram';
  const isAnniversary = celebrationId === 'anniversary';

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: barWidth, height: svgHeight }]}>
      {/* Layer 1: Staggered Radiant Halos Behind Every Glowing Node (60fps Native) */}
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
                    inputRange: [0.42, 1],
                    outputRange: [0.22, 0.58],
                  }),
                  transform: [
                    {
                      scale: animOp.interpolate({
                        inputRange: [0.42, 1],
                        outputRange: [0.82, 1.22],
                      }),
                    },
                  ],
                },
              ]}
            />
          );
        })}
      </View>

      {/* Layer 2: Celebration-Specific Cord, Glowing Nodes & 3D Beveled Charms */}
      <Svg width={barWidth} height={svgHeight} viewBox={`0 0 ${barWidth} ${svgHeight}`}>
        <Defs>
          <RadialGradient id="starGoldHalo3D" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFFBEB" stopOpacity="0.95" />
            <Stop offset="48%" stopColor="#FACC15" stopOpacity="0.48" />
            <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
          <SvgGradient id="royalCordGold" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#B45309" />
            <Stop offset="30%" stopColor="#FDE047" />
            <Stop offset="50%" stopColor="#FFFFFF" />
            <Stop offset="70%" stopColor="#FDE047" />
            <Stop offset="100%" stopColor="#B45309" />
          </SvgGradient>
        </Defs>

        {/* Cord style adapts per celebration: metallic gold wire for Islamic/Anniversary, sleek dark wire for New Year/Christmas */}
        <Path
          d={wirePath}
          fill="none"
          stroke={isRamadan || isEid || isAnniversary ? 'url(#royalCordGold)' : 'rgba(15, 23, 42, 0.8)'}
          strokeWidth={variant === 'button' ? '1.35' : '1.65'}
          strokeLinecap="round"
        />

        {/* Luminous Round Pearls / Diamond Gems along the Cord */}
        {bulbs.map((b) =>
          isAnniversary ? (
            // Anniversary uses faceted diamond gems instead of round New Year bulbs
            <G key={`gem-${b.idx}`}>
              <Polygon
                points={`${b.x},${b.y - b.r * 1.15} ${b.x + b.r},${b.y} ${b.x},${b.y + b.r * 1.15} ${b.x - b.r},${b.y}`}
                fill={b.color}
              />
              <Circle cx={b.x} cy={b.y - b.r * 0.3} r={b.r * 0.32} fill="#FFFFFF" opacity="0.9" />
            </G>
          ) : (
            <G key={`bulb-${b.idx}`}>
              <Circle cx={b.x} cy={b.y} r={b.r} fill={b.color} />
              <Circle
                cx={b.x - b.r * 0.28}
                cy={b.y - b.r * 0.28}
                r={b.r * 0.36}
                fill="#FFFFFF"
                opacity="0.94"
              />
            </G>
          )
        )}

        {/* Celebration-Specific Hanging 3D Charms */}
        {charms.map((ch) => {
          if (isRamadan) {
            // RAMADAN: Hanging Mini Gold Moroccan Lantern (Fanous) alternating with Glowing Crescent Moon
            return (
              <G key={`ram-${ch.idx}`}>
                <Line x1={ch.x} y1={ch.cordY} x2={ch.x} y2={ch.y - 4.5} stroke="#FDE047" strokeWidth="0.9" />
                <Circle cx={ch.x} cy={ch.y} r={ch.outerR * 1.3} fill="url(#starGoldHalo3D)" />
                {ch.idx % 2 === 0 ? (
                  <G>
                    {/* Mini Fanous Lantern */}
                    <Path
                      d={`M ${ch.x - 3} ${ch.y - 3} L ${ch.x + 3} ${ch.y - 3} L ${ch.x + 2.2} ${ch.y + 4} L ${ch.x - 2.2} ${ch.y + 4} Z`}
                      fill="#041036"
                      stroke="#FDE047"
                      strokeWidth="1"
                    />
                    <Path
                      d={`M ${ch.x - 1.6} ${ch.y - 1.8} L ${ch.x + 1.6} ${ch.y - 1.8} L ${ch.x + 1.2} ${ch.y + 2.8} L ${ch.x - 1.2} ${ch.y + 2.8} Z`}
                      fill="#FEF08A"
                    />
                    <Path d={`M ${ch.x - 2.5} ${ch.y - 3} Q ${ch.x} ${ch.y - 6} ${ch.x + 2.5} ${ch.y - 3} Z`} fill="#F5B82E" />
                  </G>
                ) : (
                  /* Glowing Golden Crescent */
                  <Path
                    d={`M ${ch.x + 2.4} ${ch.y - 4.6} A 5 5 0 1 0 ${ch.x + 2.4} ${ch.y + 4.6} A 3.6 3.6 0 1 1 ${ch.x + 2.4} ${ch.y - 4.6} Z`}
                    fill="#FDE047"
                  />
                )}
              </G>
            );
          }

          if (isEid || isMuharram) {
            // EID & MUHARRAM: Crescent Moon + Real 3D Faceted Golden Star
            return (
              <G key={`eid-${ch.idx}`}>
                <Line x1={ch.x} y1={ch.cordY} x2={ch.x} y2={ch.y - 4} stroke="#FDE047" strokeWidth="0.9" />
                <Circle cx={ch.x} cy={ch.y} r={ch.outerR * 1.35} fill="url(#starGoldHalo3D)" />
                {ch.idx % 2 === 0 ? (
                  <Path
                    d={`M ${ch.x + 2.4} ${ch.y - 4.6} A 5 5 0 1 0 ${ch.x + 2.4} ${ch.y + 4.6} A 3.6 3.6 0 1 1 ${ch.x + 2.4} ${ch.y - 4.6} Z`}
                    fill={isMuharram ? '#E2E8F0' : '#FDE047'}
                  />
                ) : (
                  <FacetedStar3D cx={ch.x} cy={ch.y} outerR={ch.outerR} innerR={ch.innerR} />
                )}
              </G>
            );
          }

          if (isAnniversary) {
            // APP LAUNCH ANNIVERSARY: Royal 3D Gold Crown / Faceted Diamond Star
            return (
              <G key={`ann-${ch.idx}`}>
                <Line x1={ch.x} y1={ch.cordY} x2={ch.x} y2={ch.y - 4} stroke="#FDE047" strokeWidth="0.9" />
                <Circle cx={ch.x} cy={ch.y} r={ch.outerR * 1.35} fill="url(#starGoldHalo3D)" />
                {ch.idx % 2 === 0 ? (
                  /* Royal Mini Gold Crown */
                  <Path
                    d={`M ${ch.x - 4.5} ${ch.y + 3} L ${ch.x - 5} ${ch.y - 2.5} L ${ch.x - 2} ${ch.y} L ${ch.x} ${ch.y - 4} L ${ch.x + 2} ${ch.y} L ${ch.x + 5} ${ch.y - 2.5} L ${ch.x + 4.5} ${ch.y + 3} Z`}
                    fill="#FDE047"
                    stroke="#B45309"
                    strokeWidth="0.6"
                  />
                ) : (
                  <FacetedStar3D cx={ch.x} cy={ch.y} outerR={ch.outerR} innerR={ch.innerR} />
                )}
              </G>
            );
          }

          // NEW YEAR & CHRISTMAS & CUSTOM: Real 3D Faceted Beveled 5-Point Golden Stars!
          return (
            <G key={`st-${ch.idx}`}>
              <Circle cx={ch.x} cy={ch.y} r={ch.outerR * 1.45} fill="url(#starGoldHalo3D)" />
              <FacetedStar3D cx={ch.x} cy={ch.y} outerR={ch.outerR} innerR={ch.innerR} />
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/**
 * True 3D Beveled / Faceted 5-Point Metallic Gold Star (light & shadow facets meeting at center).
 * Looks like a genuine 3D gold star ornament instead of a flat polygon.
 */
function FacetedStar3D({
  cx,
  cy,
  outerR,
  innerR,
}: {
  cx: number;
  cy: number;
  outerR: number;
  innerR: number;
}) {
  const vertices: { x: number; y: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    vertices.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }

  // 10 triangular 3D facets alternating bright specular gold (#FEF08A) and deep metallic gold (#D97706)
  return (
    <G>
      {vertices.map((v, idx) => {
        const next = vertices[(idx + 1) % 10];
        const isBrightFace = idx % 2 === 0;
        const fill = isBrightFace ? '#FEF08A' : '#D97706';
        return (
          <Polygon
            key={`f-${idx}`}
            points={`${cx.toFixed(1)},${cy.toFixed(1)} ${v.x.toFixed(1)},${v.y.toFixed(1)} ${next.x.toFixed(1)},${next.y.toFixed(1)}`}
            fill={fill}
          />
        );
      })}
      {/* Crisp white specular glint at center */}
      <Circle cx={cx - outerR * 0.12} cy={cy - outerR * 0.12} r={outerR * 0.16} fill="#FFFFFF" opacity="0.88" />
    </G>
  );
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
