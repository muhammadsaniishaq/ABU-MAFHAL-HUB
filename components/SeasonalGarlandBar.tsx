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

export type GarlandVariant = 'tabbar' | 'button' | 'card' | 'header';

interface SeasonalGarlandBarProps {
  /** Optional preview theme for Admin live preview */
  previewTheme?: SeasonalThemePreset | null;
  forceVisible?: boolean;
  widthOverride?: number;
  variant?: GarlandVariant;
}

/**
 * Ultra-Modern 3D Hanging Balloons / Glowing Orbs & Faceted 3D Gold Stars Garland.
 * Renders cleanly along:
 * - Bottom Navigation Bar (`tabbar`)
 * - Top header edge of ALL service screens — Data, Airtime, Bills, CAC, NIN, BVN, Transfer (`header`)
 * - Dashboard Balance Card (`card`) & Fund Wallet button (`button`)
 * Adapts automatically per celebration (New Year = 3D Glossy Balloons & Stars, Ramadan = 3D Gold Lanterns & Crescents,
 * Eid = Mosque/Crescents & Stars, Anniversary = Gold Crowns & Diamond Orbs, Christmas = 3D Red/Green/Gold Baubles).
 * Strictly pointerEvents="none" — never blocks touches, payments, or navigation.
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

  // 3 smooth staggered twinkle & gentle sway wave channels (60fps native driver)
  const waveA = useRef(new Animated.Value(0.55)).current;
  const waveB = useRef(new Animated.Value(1)).current;
  const waveC = useRef(new Animated.Value(0.75)).current;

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

    const lA = makeWave(waveA, 850, 950, 0);
    const lB = makeWave(waveB, 900, 860, 280);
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
      ? 106
      : variant === 'header'
      ? Math.max(260, Math.min(winW - 20, 420))
      : variant === 'card'
      ? Math.max(220, Math.min(winW - 76, 310))
      : Math.max(210, Math.min(winW * 0.72, 275)));

  const svgHeight = variant === 'button' ? 28 : variant === 'header' ? 38 : 36;
  const celebrationId = theme?.id || 'new_year';

  const palette = useMemo(() => {
    if (theme?.garlandColors?.length) return theme.garlandColors;
    return ['#38BDF8', '#FACC15', '#FFFFFF', '#FB923C', '#60A5FA'];
  }, [theme]);

  // Build graceful scalloped hanging festoon string + 3D hanging mini-balloons/orbs + 3D hanging stars
  const { wirePath, ornaments, stars } = useMemo(() => {
    const padX = variant === 'button' ? 6 : 10;
    const usableW = barWidth - padX * 2;
    const scallops = variant === 'button' ? 2 : variant === 'header' ? 4 : 3;
    const segW = usableW / scallops;
    const topY = variant === 'button' ? 4 : 5;
    const sagY = variant === 'button' ? 11.5 : variant === 'header' ? 16.5 : 15;

    let d = `M ${padX} ${topY}`;
    for (let s = 0; s < scallops; s++) {
      const x1 = padX + s * segW;
      const x2 = x1 + segW;
      const cx = (x1 + x2) / 2;
      d += ` Q ${cx.toFixed(1)} ${sagY.toFixed(1)} ${x2.toFixed(1)} ${topY.toFixed(1)}`;
    }

    const totalOrbs = variant === 'button' ? 7 : variant === 'header' ? 13 : 11;
    const orbScale = variant === 'button' ? 0.76 : variant === 'header' ? 1.04 : 0.96;

    const orbItems: {
      idx: number;
      x: number;
      wireY: number;
      dropLen: number;
      cy: number;
      color: string;
      scale: number;
      waveGroup: 0 | 1 | 2;
    }[] = [];

    for (let i = 0; i < totalOrbs; i++) {
      const u = i / (totalOrbs - 1);
      const x = padX + u * usableW;
      const segPos = u * scallops;
      const segIdx = Math.min(scallops - 1, Math.floor(segPos));
      const t = Math.min(1, Math.max(0, segPos - segIdx));
      const wireY = (1 - t) * (1 - t) * topY + 2 * (1 - t) * t * sagY + t * t * topY;
      const dropLen = i % 2 === 0 ? 5.5 * orbScale : 9.5 * orbScale;

      orbItems.push({
        idx: i,
        x,
        wireY,
        dropLen,
        cy: wireY + dropLen,
        color: palette[i % palette.length],
        scale: (i % 3 === 0 ? 1.08 : 0.94) * orbScale,
        waveGroup: (i % 3) as 0 | 1 | 2,
      });
    }

    // Hanging 3D Faceted Golden Stars (or Ramadan Lanterns / Eid Crescents) at scallop valleys
    const starItems = Array.from({ length: scallops }, (_, s) => {
      const cx = padX + (s + 0.5) * segW;
      const valleyY = (topY + sagY) / 2;
      return {
        idx: s,
        x: cx,
        wireY: valleyY,
        y: valleyY + (variant === 'button' ? 10 : variant === 'header' ? 15.5 : 14),
        outerR: variant === 'button' ? 5.2 : 7.0,
        innerR: variant === 'button' ? 2.2 : 3.0,
      };
    });

    return { wirePath: d, ornaments: orbItems, stars: starItems };
  }, [barWidth, variant, palette]);

  if (!visible || !theme) return null;

  const getWave = (g: 0 | 1 | 2) => (g === 0 ? waveA : g === 1 ? waveB : waveC);
  const isRamadan = celebrationId === 'ramadan';
  const isEid = celebrationId === 'eid_fitr' || celebrationId === 'eid_adha';
  const isMuharram = celebrationId === 'muharram';
  const isAnniversary = celebrationId === 'anniversary';
  const isChristmas = celebrationId === 'christmas';
  const isIndependence = celebrationId === 'independence';

  // Unique gradient ID prefix per variant so multiple mounted garlands never collide in SVG Defs
  const uid = `g_${variant}_${celebrationId}`;

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: barWidth, height: svgHeight }]}>
      {/* Layer 1: Radiant Ambient Glow Halos Behind Hanging 3D Balloons/Orbs (60fps Native) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {ornaments.map((o) => {
          const haloSize = 15 * o.scale;
          const animOp = getWave(o.waveGroup);
          return (
            <Animated.View
              key={`halo-${o.idx}`}
              style={[
                styles.haloDot,
                {
                  width: haloSize,
                  height: haloSize,
                  borderRadius: haloSize / 2,
                  left: o.x - haloSize / 2,
                  top: o.cy - haloSize / 2,
                  backgroundColor: o.color,
                  opacity: animOp.interpolate({
                    inputRange: [0.42, 1],
                    outputRange: [0.18, 0.56],
                  }),
                  transform: [
                    {
                      scale: animOp.interpolate({
                        inputRange: [0.42, 1],
                        outputRange: [0.82, 1.24],
                      }),
                    },
                  ],
                },
              ]}
            />
          );
        })}
      </View>

      {/* Layer 2: Sleek Scalloped Festoon Cord + Real 3D Glossy Hanging Mini-Balloons & 3D Faceted Stars */}
      <Svg width={barWidth} height={svgHeight} viewBox={`0 0 ${barWidth} ${svgHeight}`}>
        <Defs>
          <RadialGradient id={`${uid}_starGlow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFFBEB" stopOpacity="0.95" />
            <Stop offset="48%" stopColor="#FACC15" stopOpacity="0.48" />
            <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
          <SvgGradient id={`${uid}_goldCord`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={isIndependence ? '#008751' : '#B45309'} />
            <Stop offset="30%" stopColor={isIndependence ? '#FFFFFF' : '#FDE047'} />
            <Stop offset="50%" stopColor={isIndependence ? '#22C55E' : '#FFFFFF'} />
            <Stop offset="70%" stopColor={isIndependence ? '#FFFFFF' : '#FDE047'} />
            <Stop offset="100%" stopColor={isIndependence ? '#008751' : '#B45309'} />
          </SvgGradient>
          {/* Per-palette 3D Metallic Gloss Radial Gradients for Realistic Hanging Balloons */}
          {palette.map((hex, pi) => (
            <RadialGradient key={`rg-${pi}`} id={`${uid}_orb_${pi}`} cx="32%" cy="26%" r="70%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="28%" stopColor={hex} />
              <Stop offset="85%" stopColor={hex} stopOpacity="0.92" />
              <Stop offset="100%" stopColor="#0F172A" stopOpacity="0.72" />
            </RadialGradient>
          ))}
        </Defs>

        {/* Subtle dark shadow under cord for 3D depth on any background (white, navy, or glass) */}
        <Path
          d={wirePath}
          fill="none"
          stroke="rgba(4, 16, 54, 0.55)"
          strokeWidth={variant === 'button' ? '2.0' : '2.3'}
          strokeLinecap="round"
        />
        {/* Metallic Gold / Sleek Festoon Wire */}
        <Path
          d={wirePath}
          fill="none"
          stroke={`url(#${uid}_goldCord)`}
          strokeWidth={variant === 'button' ? '1.05' : '1.3'}
          strokeLinecap="round"
        />

        {/* Hanging 3D Glossy Mini-Balloons / Orbs / Diamond Gems */}
        {ornaments.map((o) => {
          const pi = o.idx % palette.length;
          const rx = 4.2 * o.scale;
          const ry = 5.1 * o.scale;

          return (
            <G key={`orn-${o.idx}`}>
              {/* Fine metallic hanging thread */}
              <Line
                x1={o.x}
                y1={o.wireY}
                x2={o.x}
                y2={o.cy - ry + 0.5}
                stroke="#FDE047"
                strokeWidth="0.75"
                strokeOpacity="0.8"
              />

              {isRamadan ? (
                // Ramadan: Hanging 3D Illuminated Mini Moroccan Lanterns (NO party balloons!)
                <G>
                  <Path
                    d={`M ${(o.x - 2.6 * o.scale).toFixed(1)} ${(o.cy - ry * 0.55).toFixed(1)} Q ${o.x.toFixed(1)} ${(o.cy - ry * 1.15).toFixed(1)} ${(o.x + 2.6 * o.scale).toFixed(1)} ${(o.cy - ry * 0.55).toFixed(1)} Z`}
                    fill="#F5B82E"
                  />
                  <Path
                    d={`M ${(o.x - 3 * o.scale).toFixed(1)} ${(o.cy - ry * 0.55).toFixed(1)} L ${(o.x + 3 * o.scale).toFixed(1)} ${(o.cy - ry * 0.55).toFixed(1)} L ${(o.x + 2.2 * o.scale).toFixed(1)} ${(o.cy + ry * 0.75).toFixed(1)} L ${(o.x - 2.2 * o.scale).toFixed(1)} ${(o.cy + ry * 0.75).toFixed(1)} Z`}
                    fill="#041036"
                    stroke="#FDE047"
                    strokeWidth={0.9 * o.scale}
                  />
                  <Circle cx={o.x} cy={o.cy + ry * 0.1} r={2.0 * o.scale} fill="#FEF08A" />
                </G>
              ) : isEid || isMuharram ? (
                // Eid & Muharram: Hanging 3D 8-Point Islamic Star Jewels & Lantern Drops (distinct from New Year!)
                <G>
                  <Polygon
                    points={`${o.x.toFixed(1)},${(o.cy - ry * 0.95).toFixed(1)} ${(o.x + rx * 0.35).toFixed(1)},${(o.cy - ry * 0.35).toFixed(1)} ${(o.x + rx * 0.95).toFixed(1)},${o.cy.toFixed(1)} ${(o.x + rx * 0.35).toFixed(1)},${(o.cy + ry * 0.35).toFixed(1)} ${o.x.toFixed(1)},${(o.cy + ry * 0.95).toFixed(1)} ${(o.x - rx * 0.35).toFixed(1)},${(o.cy + ry * 0.35).toFixed(1)} ${(o.x - rx * 0.95).toFixed(1)},${o.cy.toFixed(1)} ${(o.x - rx * 0.35).toFixed(1)},${(o.cy - ry * 0.35).toFixed(1)}`}
                    fill={`url(#${uid}_orb_${pi})`}
                  />
                  <Circle cx={o.x} cy={o.cy} r={1.3 * o.scale} fill="#FFFFFF" opacity="0.95" />
                </G>
              ) : isAnniversary ? (
                // Anniversary: Hanging 3D Faceted Diamond Gems
                <G>
                  <Polygon
                    points={`${o.x},${o.cy - ry} ${o.x + rx},${o.cy} ${o.x},${o.cy + ry} ${o.x - rx},${o.cy}`}
                    fill={`url(#${uid}_orb_${pi})`}
                  />
                  <Circle cx={o.x - rx * 0.2} cy={o.cy - ry * 0.28} r={rx * 0.28} fill="#FFFFFF" opacity="0.95" />
                </G>
              ) : isChristmas ? (
                // Christmas: Hanging 3D Glossy Round Baubles with Gold Cap
                <G>
                  <Circle cx={o.x} cy={o.cy - rx - 0.5} r={1.4 * o.scale} fill="#FDE047" />
                  <Circle cx={o.x} cy={o.cy} r={rx * 1.05} fill={`url(#${uid}_orb_${pi})`} />
                  <Path
                    d={`M ${(o.x - rx * 0.55).toFixed(1)} ${(o.cy - rx * 0.2).toFixed(1)} Q ${(o.x - rx * 0.35).toFixed(1)} ${(o.cy - rx * 0.65).toFixed(1)} ${(o.x + rx * 0.05).toFixed(1)} ${(o.cy - rx * 0.58).toFixed(1)}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={1.1 * o.scale}
                    strokeLinecap="round"
                    opacity="0.9"
                  />
                </G>
              ) : (
                // New Year, Eid, Ramadan, Muharram, Custom: True 3D Teardrop Glossy Hanging Mini-Balloons!
                <G>
                  {/* Tiny metallic balloon collar/knot at top */}
                  <Polygon
                    points={`${(o.x - 1.5 * o.scale).toFixed(1)},${(o.cy - ry - 0.4).toFixed(1)} ${(o.x + 1.5 * o.scale).toFixed(1)},${(o.cy - ry - 0.4).toFixed(1)} ${o.x.toFixed(1)},${(o.cy - ry + 1.3 * o.scale).toFixed(1)}`}
                    fill="#FDE047"
                  />
                  {/* True 3D Ovoid/Teardrop Glossy Balloon Body */}
                  <Path
                    d={`M ${o.x.toFixed(1)} ${(o.cy - ry).toFixed(1)} C ${(o.x + rx * 1.25).toFixed(1)} ${(o.cy - ry * 0.8).toFixed(1)} ${(o.x + rx * 1.15).toFixed(1)} ${(o.cy + ry * 0.65).toFixed(1)} ${o.x.toFixed(1)} ${(o.cy + ry).toFixed(1)} C ${(o.x - rx * 1.15).toFixed(1)} ${(o.cy + ry * 0.65).toFixed(1)} ${(o.x - rx * 1.25).toFixed(1)} ${(o.cy - ry * 0.8).toFixed(1)} ${o.x.toFixed(1)} ${(o.cy - ry).toFixed(1)} Z`}
                    fill={`url(#${uid}_orb_${pi})`}
                  />
                  {/* Curved Specular Window Reflection Highlight */}
                  <Path
                    d={`M ${(o.x - rx * 0.55).toFixed(1)} ${(o.cy - ry * 0.25).toFixed(1)} Q ${(o.x - rx * 0.42).toFixed(1)} ${(o.cy - ry * 0.68).toFixed(1)} ${(o.x - rx * 0.05).toFixed(1)} ${(o.cy - ry * 0.62).toFixed(1)}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={1.15 * o.scale}
                    strokeLinecap="round"
                    opacity="0.94"
                  />
                  <Circle
                    cx={o.x - rx * 0.52}
                    cy={o.cy + ry * 0.08}
                    r={0.65 * o.scale}
                    fill="#FFFFFF"
                    opacity="0.82"
                  />
                </G>
              )}
            </G>
          );
        })}

        {/* Celebration-Specific Hanging 3D Centerpiece Stars / Lanterns / Crescents / Crowns */}
        {stars.map((st) => (
          <G key={`st-${st.idx}`}>
            <Line
              x1={st.x}
              y1={st.wireY}
              x2={st.x}
              y2={st.y - st.outerR + 1.5}
              stroke="#FDE047"
              strokeWidth="0.95"
              strokeOpacity="0.9"
            />
            <Circle cx={st.x} cy={st.y} r={st.outerR * 1.5} fill={`url(#${uid}_starGlow)`} />

            {isRamadan ? (
              st.idx % 2 === 0 ? (
                <G>
                  <Path
                    d={`M ${st.x - 3.6} ${st.y - 3.6} L ${st.x + 3.6} ${st.y - 3.6} L ${st.x + 2.6} ${st.y + 4.8} L ${st.x - 2.6} ${st.y + 4.8} Z`}
                    fill="#041036"
                    stroke="#FDE047"
                    strokeWidth="1.1"
                  />
                  <Path
                    d={`M ${st.x - 2} ${st.y - 2} L ${st.x + 2} ${st.y - 2} L ${st.x + 1.5} ${st.y + 3.2} L ${st.x - 1.5} ${st.y + 3.2} Z`}
                    fill="#FEF08A"
                  />
                  <Path d={`M ${st.x - 3} ${st.y - 3.6} Q ${st.x} ${st.y - 7} ${st.x + 3} ${st.y - 3.6} Z`} fill="#F5B82E" />
                </G>
              ) : (
                <Path
                  d={`M ${st.x + 2.8} ${st.y - 5.2} A 5.6 5.6 0 1 0 ${st.x + 2.8} ${st.y + 5.2} A 4 4 0 1 1 ${st.x + 2.8} ${st.y - 5.2} Z`}
                  fill="#FDE047"
                />
              )
            ) : isEid || isMuharram ? (
              st.idx % 2 === 0 ? (
                <Path
                  d={`M ${st.x + 2.8} ${st.y - 5.2} A 5.6 5.6 0 1 0 ${st.x + 2.8} ${st.y + 5.2} A 4 4 0 1 1 ${st.x + 2.8} ${st.y - 5.2} Z`}
                  fill={isMuharram ? '#E2E8F0' : '#FDE047'}
                />
              ) : (
                <FacetedStar3D cx={st.x} cy={st.y} outerR={st.outerR} innerR={st.innerR} />
              )
            ) : isAnniversary ? (
              st.idx % 2 === 0 ? (
                <Path
                  d={`M ${st.x - 5.2} ${st.y + 3.5} L ${st.x - 5.8} ${st.y - 2.8} L ${st.x - 2.2} ${st.y} L ${st.x} ${st.y - 4.8} L ${st.x + 2.2} ${st.y} L ${st.x + 5.8} ${st.y - 2.8} L ${st.x + 5.2} ${st.y + 3.5} Z`}
                  fill="#FDE047"
                  stroke="#B45309"
                  strokeWidth="0.7"
                />
              ) : (
                <FacetedStar3D cx={st.x} cy={st.y} outerR={st.outerR} innerR={st.innerR} />
              )
            ) : isIndependence ? (
              st.idx % 2 === 0 ? (
                /* Hanging Mini 3D Nigerian Flag Pennant (Green-White-Green) */
                <G>
                  <Path
                    d={`M ${(st.x - 6).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x - 2).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x - 2).toFixed(1)} ${(st.y + 4.5).toFixed(1)} L ${(st.x - 6).toFixed(1)} ${(st.y + 4.5).toFixed(1)} Z`}
                    fill="#008751"
                  />
                  <Path
                    d={`M ${(st.x - 2).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x + 2).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x + 2).toFixed(1)} ${(st.y + 4.5).toFixed(1)} L ${(st.x - 2).toFixed(1)} ${(st.y + 4.5).toFixed(1)} Z`}
                    fill="#FFFFFF"
                  />
                  <Path
                    d={`M ${(st.x + 2).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x + 6).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x + 6).toFixed(1)} ${(st.y + 4.5).toFixed(1)} L ${(st.x + 2).toFixed(1)} ${(st.y + 4.5).toFixed(1)} Z`}
                    fill="#008751"
                  />
                  <Path
                    d={`M ${(st.x - 6).toFixed(1)} ${(st.y - 4.5).toFixed(1)} L ${(st.x + 6).toFixed(1)} ${(st.y - 4.5).toFixed(1)}`}
                    stroke="#FDE047"
                    strokeWidth="1"
                  />
                </G>
              ) : (
                <FacetedStar3D cx={st.x} cy={st.y} outerR={st.outerR} innerR={st.innerR} />
              )
            ) : (
              <FacetedStar3D cx={st.x} cy={st.y} outerR={st.outerR} innerR={st.innerR} />
            )}
          </G>
        ))}
      </Svg>
    </View>
  );
}

/**
 * Real 3D Beveled / Faceted 5-Point Metallic Gold Star (alternating specular gold & deep gold shadow facets).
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

  return (
    <G>
      {vertices.map((v, idx) => {
        const next = vertices[(idx + 1) % 10];
        const fill = idx % 2 === 0 ? '#FEF08A' : '#D97706';
        return (
          <Polygon
            key={`f-${idx}`}
            points={`${cx.toFixed(1)},${cy.toFixed(1)} ${v.x.toFixed(1)},${v.y.toFixed(1)} ${next.x.toFixed(1)},${next.y.toFixed(1)}`}
            fill={fill}
          />
        );
      })}
      <Circle cx={cx - outerR * 0.14} cy={cy - outerR * 0.14} r={outerR * 0.17} fill="#FFFFFF" opacity="0.92" />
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
