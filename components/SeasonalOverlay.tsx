import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  Image,
  useWindowDimensions,
} from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Defs,
  LinearGradient as SvgGradient,
  Stop,
  Polygon,
} from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';
import {
  AnimationIntensity,
  SEASONAL_BRAND,
  SeasonalEngineConfig,
  SeasonalThemePreset,
  registerSeasonalBurstHandlers,
} from '../services/seasonalEngine';

interface FireworkRocket {
  id: number;
  x: number;
  startY: number;
  apexY: number;
  color: string;
  animY: Animated.Value;
  animOpacity: Animated.Value;
  animScaleY: Animated.Value;
}

interface CoreFlash {
  id: number;
  x: number;
  y: number;
  color: string;
  animScale: Animated.Value;
  animOpacity: Animated.Value;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  angleDeg: number;
  shape: 'streak' | 'star' | 'glitter' | 'ember';
  animX: Animated.Value;
  animY: Animated.Value;
  animScale: Animated.Value;
  animOpacity: Animated.Value;
  animRotate: Animated.Value;
}

interface BurstRing {
  id: number;
  x: number;
  y: number;
  color: string;
  borderWidth: number;
  animScale: Animated.Value;
  animOpacity: Animated.Value;
}

interface SeasonalOverlayProps {
  /** Optional preview overrides for Admin Dashboard live preview stage */
  previewTheme?: SeasonalThemePreset | null;
  previewConfig?: Partial<SeasonalEngineConfig>;
  isPreviewStage?: boolean;
  stageWidth?: number;
  stageHeight?: number;
}

function getAmbientCount(intensity: AnimationIntensity, isPreview: boolean): number {
  if (isPreview) return intensity === 'low' ? 5 : intensity === 'high' ? 12 : 8;
  return intensity === 'low' ? 6 : intensity === 'high' ? 15 : 10;
}

function getBurstSpec(intensity: AnimationIntensity, isPreview: boolean) {
  if (isPreview) {
    return { outerCount: 12, innerCount: 6, radius: 52 };
  }
  if (intensity === 'low') return { outerCount: 12, innerCount: 6, radius: 85 };
  if (intensity === 'high') return { outerCount: 20, innerCount: 10, radius: 138 };
  return { outerCount: 16, innerCount: 8, radius: 112 };
}

// ─── Islamic Crescent Moon & Swinging Fanous Lanterns SVG ─────────────────────
function IslamicLanternSVG({ gold = '#F5B82E', bright = '#FDE047', size = 32 }: { gold?: string; bright?: string; size?: number }) {
  return (
    <Svg width={size} height={size * 1.65} viewBox="0 0 40 66">
      <Defs>
        <SvgGradient id="lanternGold" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={bright} />
          <Stop offset="55%" stopColor={gold} />
          <Stop offset="100%" stopColor="#B45309" />
        </SvgGradient>
        <SvgGradient id="lanternGlow" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <Stop offset="60%" stopColor={bright} stopOpacity="0.82" />
          <Stop offset="100%" stopColor={gold} stopOpacity="0.25" />
        </SvgGradient>
      </Defs>
      <Line x1="20" y1="0" x2="20" y2="14" stroke={gold} strokeWidth="1.6" />
      <Circle cx="20" cy="15" r="2.6" fill="url(#lanternGold)" />
      <Path d="M12 24 C12 18 28 18 28 24 Z" fill="url(#lanternGold)" />
      <Path d="M11 24 L29 24 L26 48 L14 48 Z" fill="#041036" stroke="url(#lanternGold)" strokeWidth="1.6" />
      <Path d="M15 27 L25 27 L23 45 L17 45 Z" fill="url(#lanternGlow)" />
      <Line x1="20" y1="24" x2="20" y2="48" stroke={gold} strokeWidth="1.1" opacity="0.8" />
      <Path d="M13 48 L27 48 L23 54 L17 54 Z" fill="url(#lanternGold)" />
      <Line x1="20" y1="54" x2="20" y2="62" stroke={bright} strokeWidth="1.4" />
      <Circle cx="20" cy="63" r="1.8" fill={bright} />
    </Svg>
  );
}

function CrescentMoonSVG({ gold = '#F5B82E', bright = '#FDE047', size = 30 }: { gold?: string; bright?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <SvgGradient id="moonGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFFFFF" />
          <Stop offset="35%" stopColor={bright} />
          <Stop offset="100%" stopColor={gold} />
        </SvgGradient>
      </Defs>
      <Path
        d="M25.5 6.5 C16.8 7.5 10.5 15.2 11.8 24.1 C13.1 32.8 21.4 37.9 29.8 34.4 C23.6 35.1 18.2 30.7 17.5 24.3 C16.8 17.8 20.6 11.2 25.5 6.5 Z"
        fill="url(#moonGrad)"
      />
      <Polygon
        points="30,11 31.1,13.6 34,13.8 31.8,15.6 32.5,18.4 30,16.9 27.5,18.4 28.2,15.6 26,13.8 28.9,13.6"
        fill={bright}
      />
    </Svg>
  );
}

function SparkleStarSVG({ color = '#FDE047', size = 14 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z" fill={color} />
    </Svg>
  );
}

export default function SeasonalOverlay({
  previewTheme,
  previewConfig,
  isPreviewStage = false,
  stageWidth,
  stageHeight,
}: SeasonalOverlayProps) {
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ctx = useSeasonalCelebration();

  const W = stageWidth || winW;
  const H = stageHeight || winH;

  const activeTheme = previewTheme !== undefined ? previewTheme : ctx.activeTheme;
  const mergedConfig: SeasonalEngineConfig = useMemo(
    () => ({
      ...ctx.config,
      ...(previewConfig || {}),
    }),
    [ctx.config, previewConfig]
  );

  const isVisible = Boolean(activeTheme && (isPreviewStage || ctx.isActive));
  const shouldAnimate = isVisible && !ctx.isReducedMotion && (isPreviewStage || ctx.isAppActive);
  const useNative = Platform.OS !== 'web';

  // Swinging lantern & twinkling star loops
  const swayAnim = useRef(new Animated.Value(0)).current;
  const twinkleAnim = useRef(new Animated.Value(0.45)).current;

  // Ambient floating particles pool
  const ambientCount = getAmbientCount(mergedConfig.intensity || 'medium', isPreviewStage);
  const ambientSeeds = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        xPct: ((i * 19 + 7) % 92) / 100,
        size: 6 + (i % 4) * 2.4,
        duration: 5800 + (i % 5) * 1400,
        delay: (i % 6) * 700,
        drift: (i % 2 === 0 ? 1 : -1) * (10 + (i % 3) * 8),
        isStar: i % 2 === 0,
      })),
    []
  );
  const ambientProgress = useRef(ambientSeeds.map(() => new Animated.Value(0))).current;

  // Cinematic Multi-Stage Fireworks State
  const [rockets, setRockets] = useState<FireworkRocket[]>([]);
  const [flashes, setFlashes] = useState<CoreFlash[]>([]);
  const [burstRings, setBurstRings] = useState<BurstRing[]>([]);
  const [burstParticles, setBurstParticles] = useState<BurstParticle[]>([]);
  const nextId = useRef(1);

  // 1. Start/stop smooth 60fps lantern sway & twinkle loops
  useEffect(() => {
    if (!shouldAnimate) {
      swayAnim.setValue(0);
      twinkleAnim.setValue(0.75);
      return;
    }

    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(swayAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(swayAnim, {
          toValue: -1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const twinkleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(twinkleAnim, {
          toValue: 1,
          duration: 1350,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(twinkleAnim, {
          toValue: 0.35,
          duration: 1350,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
      ])
    );

    swayLoop.start();
    twinkleLoop.start();
    return () => {
      swayLoop.stop();
      twinkleLoop.stop();
    };
  }, [shouldAnimate, swayAnim, twinkleAnim, useNative]);

  // 2. Start/stop floating ambient particles
  useEffect(() => {
    if (!shouldAnimate || !mergedConfig.enableFloatingParticles) {
      ambientProgress.forEach((v) => v.setValue(0));
      return;
    }

    const activeLoops: Animated.CompositeAnimation[] = [];
    for (let i = 0; i < ambientCount; i++) {
      const seed = ambientSeeds[i];
      const val = ambientProgress[i];
      val.setValue(0);
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(seed.delay),
          Animated.timing(val, {
            toValue: 1,
            duration: seed.duration,
            easing: Easing.linear,
            useNativeDriver: useNative,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: useNative,
          }),
        ])
      );
      loop.start();
      activeLoops.push(loop);
    }

    return () => {
      activeLoops.forEach((l) => l.stop());
    };
  }, [shouldAnimate, mergedConfig.enableFloatingParticles, ambientCount, ambientProgress, ambientSeeds, useNative]);

  // 3. Cinematic Multi-Ring Chrysanthemum Firework Explosion at (cx, cy)
  const detonateCinematicBurst = useCallback(
    (cx: number, cy: number, isGrand = false) => {
      if (!activeTheme) return;

      const palette = activeTheme.particleColors?.length
        ? activeTheme.particleColors
        : ['#FDE047', '#F5B82E', '#FFFFFF', '#38BDF8', '#E2E8F0'];

      const { outerCount, innerCount, radius } = getBurstSpec(mergedConfig.intensity || 'medium', isPreviewStage);
      const scaleMult = isGrand ? 1.15 : 0.92;

      // A. Brilliant White-Gold Core Flash Bloom
      const flashId = nextId.current++;
      const flashScale = new Animated.Value(0.2);
      const flashOpacity = new Animated.Value(0.95);
      setFlashes((prev) => [
        ...prev.slice(-3),
        { id: flashId, x: cx, y: cy, color: activeTheme.accentGold || '#FDE047', animScale: flashScale, animOpacity: flashOpacity },
      ]);
      Animated.parallel([
        Animated.timing(flashScale, {
          toValue: isPreviewStage ? 1.8 : 2.8,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(flashOpacity, {
          toValue: 0,
          duration: 300,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
      ]).start(() => {
        setFlashes((prev) => prev.filter((f) => f.id !== flashId));
      });

      // B. Dual Concentric Shockwave Rings (Inner 24K Gold + Outer Silver Halo)
      const ringSpecs = [
        { color: activeTheme.accentGold || '#FDE047', toScale: isPreviewStage ? 2.2 : 3.4, dur: 520, bw: 2.2 },
        { color: '#FFFFFF', toScale: isPreviewStage ? 1.5 : 2.3, dur: 400, bw: 1.4 },
      ];
      ringSpecs.forEach((rs) => {
        const ringId = nextId.current++;
        const animScale = new Animated.Value(0.22);
        const animOpacity = new Animated.Value(0.88);
        setBurstRings((prev) => [
          ...prev.slice(-5),
          { id: ringId, x: cx, y: cy, color: rs.color, borderWidth: rs.bw, animScale, animOpacity },
        ]);
        Animated.parallel([
          Animated.timing(animScale, {
            toValue: rs.toScale,
            duration: rs.dur,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: useNative,
          }),
          Animated.timing(animOpacity, {
            toValue: 0,
            duration: rs.dur,
            easing: Easing.out(Easing.quad),
            useNativeDriver: useNative,
          }),
        ]).start(() => {
          setBurstRings((prev) => prev.filter((r) => r.id !== ringId));
        });
      });

      // C. Outer Chrysanthemum Ring (Oriented Luminous Spark Streaks with Gravity Arc)
      const batch: BurstParticle[] = [];
      for (let i = 0; i < outerCount; i++) {
        const id = nextId.current++;
        const angleRad = (Math.PI * 2 * i) / outerCount + (Math.random() * 0.14 - 0.07);
        const angleDeg = (angleRad * 180) / Math.PI;
        const dist = radius * scaleMult * (0.78 + Math.random() * 0.34);
        const tx = Math.cos(angleRad) * dist;
        const ty = Math.sin(angleRad) * dist;
        const gravityDrop = (isPreviewStage ? 34 : 78) + Math.random() * 28;

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.35);
        const animOpacity = new Animated.Value(1);
        const animRotate = new Animated.Value(0);

        batch.push({
          id,
          x: cx,
          y: cy,
          color: palette[i % palette.length],
          size: isPreviewStage ? 10 : 14,
          angleDeg,
          shape: i % 3 === 0 ? 'star' : 'streak',
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const dur = 860 + Math.random() * 340;
        Animated.parallel([
          Animated.sequence([
            Animated.timing(animScale, {
              toValue: 1.2,
              duration: 140,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.35,
              duration: dur - 140,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animX, {
            toValue: tx,
            duration: dur,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.timing(animY, {
              toValue: ty,
              duration: dur * 0.42,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animY, {
              toValue: ty + gravityDrop,
              duration: dur * 0.58,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          Animated.sequence([
            Animated.delay(dur * 0.45),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: dur * 0.55,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      // D. Inner Glitter Crown (Delayed Shimmering Gold & White Embers)
      for (let j = 0; j < innerCount; j++) {
        const id = nextId.current++;
        const angleRad = (Math.PI * 2 * j) / innerCount + 0.25;
        const dist = radius * scaleMult * (0.36 + Math.random() * 0.24);
        const tx = Math.cos(angleRad) * dist;
        const ty = Math.sin(angleRad) * dist;
        const drop = isPreviewStage ? 26 : 58;

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.2);
        const animOpacity = new Animated.Value(1);
        const animRotate = new Animated.Value(0);

        batch.push({
          id,
          x: cx,
          y: cy,
          color: j % 2 === 0 ? '#FFFFFF' : '#FDE047',
          size: isPreviewStage ? 7 : 9.5,
          angleDeg: 0,
          shape: j % 2 === 0 ? 'glitter' : 'ember',
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const dur = 980 + Math.random() * 280;
        Animated.parallel([
          Animated.sequence([
            Animated.delay(60),
            Animated.timing(animScale, {
              toValue: 1.15,
              duration: 180,
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.25,
              duration: dur - 240,
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animX, {
            toValue: tx,
            duration: dur,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.timing(animY, {
              toValue: ty,
              duration: dur * 0.38,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animY, {
              toValue: ty + drop,
              duration: dur * 0.62,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animRotate, {
            toValue: 220,
            duration: dur,
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.delay(dur * 0.5),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: dur * 0.5,
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      setBurstParticles((prev) => [...prev.slice(-36), ...batch]);
    },
    [activeTheme, mergedConfig.intensity, isPreviewStage, useNative]
  );

  // 4. Launch Ascending Rocket Trail → Detonate at Apex
  const launchCinematicRocket = useCallback(
    (targetX: number, apexY: number) => {
      if (!activeTheme) return;
      const startY = Math.min(H - 20, apexY + (isPreviewStage ? 78 : 165));
      const rocketId = nextId.current++;
      const animY = new Animated.Value(0);
      const animOpacity = new Animated.Value(0.95);
      const animScaleY = new Animated.Value(0.7);
      const rocketColor = activeTheme.accentGold || '#FDE047';

      setRockets((prev) => [
        ...prev.slice(-3),
        { id: rocketId, x: targetX, startY, apexY, color: rocketColor, animY, animOpacity, animScaleY },
      ]);

      const travelDist = apexY - startY; // negative (upward)
      Animated.parallel([
        Animated.timing(animY, {
          toValue: travelDist,
          duration: isPreviewStage ? 270 : 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(animScaleY, {
          toValue: 1.35,
          duration: isPreviewStage ? 270 : 340,
          useNativeDriver: useNative,
        }),
        Animated.sequence([
          Animated.delay(isPreviewStage ? 200 : 260),
          Animated.timing(animOpacity, {
            toValue: 0,
            duration: 90,
            useNativeDriver: useNative,
          }),
        ]),
      ]).start(() => {
        setRockets((prev) => prev.filter((r) => r.id !== rocketId));
        detonateCinematicBurst(targetX, apexY, true);
      });
    },
    [activeTheme, H, isPreviewStage, useNative, detonateCinematicBurst]
  );

  // 5. Instant Interactive Tap Burst (fires right from tapped button!)
  const spawnTapBurst = useCallback(
    (originX?: number, originY?: number, force = false) => {
      if (!activeTheme) return;
      if (!force && (!shouldAnimate || !mergedConfig.enableButtonEffects)) return;

      if (Platform.OS !== 'web' && !isPreviewStage) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }

      const cx = originX !== undefined ? originX : W * 0.5;
      const cy = originY !== undefined ? originY : H * 0.42;
      detonateCinematicBurst(cx, cy, false);
    },
    [activeTheme, shouldAnimate, mergedConfig.enableButtonEffects, isPreviewStage, W, H, detonateCinematicBurst]
  );

  // 6. Choreographed 3-Rocket Grand Sky Salute
  const spawnFireworkShow = useCallback(() => {
    if (!activeTheme) return;
    if (!mergedConfig.enableFireworks && !isPreviewStage) return;
    launchCinematicRocket(W * 0.5, isPreviewStage ? H * 0.30 : Math.max(insets.top + 105, 130));
    setTimeout(() => {
      launchCinematicRocket(W * 0.24, isPreviewStage ? H * 0.38 : Math.max(insets.top + 155, 180));
    }, 220);
    setTimeout(() => {
      launchCinematicRocket(W * 0.76, isPreviewStage ? H * 0.36 : Math.max(insets.top + 145, 170));
    }, 440);
  }, [activeTheme, mergedConfig.enableFireworks, isPreviewStage, launchCinematicRocket, W, H, insets.top]);

  // Register global tap-burst & grand show handlers for main overlay
  useEffect(() => {
    if (isPreviewStage) return;
    registerSeasonalBurstHandlers(spawnTapBurst, spawnFireworkShow);
    return () => registerSeasonalBurstHandlers(null, null);
  }, [isPreviewStage, spawnTapBurst, spawnFireworkShow]);

  // Periodic ambient cinematic rocket launch when fireworks are enabled (battery-friendly interval)
  useEffect(() => {
    if (!shouldAnimate || !mergedConfig.enableFireworks || !activeTheme) return;
    const isFireworkStyle =
      activeTheme.visualStyle === 'fireworks_gold' ||
      activeTheme.visualStyle === 'royal_anniversary' ||
      activeTheme.id === 'eid_fitr' ||
      isPreviewStage;
    if (!isFireworkStyle) return;

    const intervalMs = isPreviewStage ? 3200 : mergedConfig.intensity === 'high' ? 7500 : 12000;
    const timer = setInterval(() => {
      const rx = W * (0.2 + Math.random() * 0.6);
      const ry = isPreviewStage
        ? H * (0.24 + Math.random() * 0.24)
        : Math.max(insets.top + 85, 115) + Math.random() * 95;
      launchCinematicRocket(rx, ry);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [shouldAnimate, mergedConfig.enableFireworks, mergedConfig.intensity, activeTheme, isPreviewStage, W, H, insets.top, launchCinematicRocket]);

  if (!isVisible || !activeTheme) return null;

  const topOffset = isPreviewStage ? 6 : Math.max(insets.top, 10);
  const swayLeft = swayAnim.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] });
  const swayRight = swayAnim.interpolate({ inputRange: [-1, 1], outputRange: ['5deg', '-5deg'] });
  const customImage = activeTheme.decorationImageUrl || mergedConfig.customDecorationUrl;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root]}>
      {/* 1. Celebration-Specific Top Ambient Decorations */}
      {mergedConfig.enableTopDecorations && (
        <View pointerEvents="none" style={[styles.topDecorRow, { top: topOffset }]}>
          {activeTheme.visualStyle === 'islamic_lanterns' ? (
            <>
              <Animated.View style={[styles.cornerLeft, { transform: [{ rotate: swayLeft }] }]}>
                <IslamicLanternSVG
                  gold={activeTheme.accentGold}
                  bright={SEASONAL_BRAND.goldBright}
                  size={isPreviewStage ? 22 : 28}
                />
              </Animated.View>
              <Animated.View style={[styles.cornerRight, { opacity: twinkleAnim, transform: [{ rotate: swayRight }] }]}>
                <CrescentMoonSVG
                  gold={activeTheme.accentGold}
                  bright={SEASONAL_BRAND.goldBright}
                  size={isPreviewStage ? 24 : 30}
                />
              </Animated.View>
            </>
          ) : (
            <>
              <Animated.View style={[styles.cornerLeft, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={activeTheme.accentGold || SEASONAL_BRAND.goldBright} size={isPreviewStage ? 15 : 19} />
              </Animated.View>
              <Animated.View style={[styles.cornerRight, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={SEASONAL_BRAND.silver} size={isPreviewStage ? 14 : 18} />
              </Animated.View>
            </>
          )}

          {Boolean(customImage) && (
            <Animated.View style={[styles.customEmblemWrap, { opacity: twinkleAnim }]}>
              <Image
                source={{ uri: customImage }}
                style={{ width: isPreviewStage ? 24 : 30, height: isPreviewStage ? 24 : 30, borderRadius: 15 }}
                resizeMode="cover"
              />
            </Animated.View>
          )}
        </View>
      )}

      {/* 2. Floating Ambient Gold & Silver Sparkles */}
      {shouldAnimate && mergedConfig.enableFloatingParticles &&
        ambientSeeds.slice(0, ambientCount).map((seed, idx) => {
          const prog = ambientProgress[idx];
          const translateY = prog.interpolate({
            inputRange: [0, 1],
            outputRange: [-16, H * (isPreviewStage ? 0.85 : 0.72)],
          });
          const translateX = prog.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0, seed.drift, 0],
          });
          const opacity = prog.interpolate({
            inputRange: [0, 0.14, 0.8, 1],
            outputRange: [0, 0.72, 0.55, 0],
          });
          const pColor =
            activeTheme.particleColors[idx % activeTheme.particleColors.length] || SEASONAL_BRAND.goldBright;

          return (
            <Animated.View
              key={`amb-${seed.id}`}
              style={[
                styles.ambientParticle,
                {
                  left: seed.xPct * W,
                  top: topOffset,
                  opacity,
                  transform: [{ translateX }, { translateY }],
                },
              ]}
            >
              {seed.isStar ? (
                <SparkleStarSVG color={pColor} size={seed.size} />
              ) : (
                <View
                  style={{
                    width: seed.size * 0.65,
                    height: seed.size * 0.65,
                    borderRadius: seed.size,
                    backgroundColor: pColor,
                  }}
                />
              )}
            </Animated.View>
          );
        })}

      {/* 3. Ascending Cinematic Rocket Trails */}
      {rockets.map((r) => (
        <Animated.View
          key={`rkt-${r.id}`}
          style={[
            styles.rocketWrap,
            {
              left: r.x - 2,
              top: r.startY,
              opacity: r.animOpacity,
              transform: [{ translateY: r.animY }, { scaleY: r.animScaleY }],
            },
          ]}
        >
          <View style={styles.rocketHead} />
          <View style={[styles.rocketTail, { backgroundColor: r.color }]} />
        </Animated.View>
      ))}

      {/* 4. Brilliant Core Flash Blooms */}
      {flashes.map((f) => (
        <Animated.View
          key={`fl-${f.id}`}
          style={[
            styles.coreFlash,
            {
              left: f.x - 16,
              top: f.y - 16,
              backgroundColor: f.color,
              opacity: f.animOpacity,
              transform: [{ scale: f.animScale }],
            },
          ]}
        />
      ))}

      {/* 5. Dual Concentric Shockwave Rings */}
      {burstRings.map((ring) => (
        <Animated.View
          key={`ring-${ring.id}`}
          style={[
            styles.ring,
            {
              left: ring.x - 18,
              top: ring.y - 18,
              borderColor: ring.color,
              borderWidth: ring.borderWidth,
              opacity: ring.animOpacity,
              transform: [{ scale: ring.animScale }],
            },
          ]}
        />
      ))}

      {/* 6. Multi-Ring Chrysanthemum Spark Streaks, Stars & Glitter Embers */}
      {burstParticles.map((p) => {
        const dynRotate =
          p.shape === 'streak'
            ? `${p.angleDeg.toFixed(0)}deg`
            : p.animRotate.interpolate({
                inputRange: [-360, 360],
                outputRange: ['-360deg', '360deg'],
              });

        return (
          <Animated.View
            key={`bp-${p.id}`}
            style={[
              styles.burstParticle,
              {
                left: p.x - p.size / 2,
                top: p.y - p.size / 2,
                opacity: p.animOpacity,
                transform: [
                  { translateX: p.animX },
                  { translateY: p.animY },
                  { scale: p.animScale },
                  { rotate: dynRotate as any },
                ],
              },
            ]}
          >
            {p.shape === 'streak' ? (
              <View style={styles.streakWrap}>
                <View
                  style={{
                    width: p.size * 1.45,
                    height: 3.2,
                    borderRadius: 2,
                    backgroundColor: p.color,
                    shadowColor: p.color,
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.95,
                    shadowRadius: 5,
                  }}
                />
                <View style={styles.streakTip} />
              </View>
            ) : p.shape === 'star' || p.shape === 'glitter' ? (
              <SparkleStarSVG color={p.color} size={p.size} />
            ) : (
              <View
                style={{
                  width: p.size * 0.75,
                  height: p.size * 0.75,
                  borderRadius: p.size,
                  backgroundColor: p.color,
                  shadowColor: p.color,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.9,
                  shadowRadius: 4,
                }}
              />
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 9998,
    elevation: 98,
    overflow: 'hidden',
  },
  topDecorRow: {
    position: 'absolute',
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  cornerLeft: {
    opacity: 0.92,
  },
  cornerRight: {
    opacity: 0.92,
  },
  customEmblemWrap: {
    position: 'absolute',
    left: '50%',
    marginLeft: -15,
    top: 2,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: SEASONAL_BRAND.goldPrimary,
    padding: 1.5,
    backgroundColor: 'rgba(4,16,54,0.65)',
  },
  ambientParticle: {
    position: 'absolute',
  },
  rocketWrap: {
    position: 'absolute',
    alignItems: 'center',
  },
  rocketHead: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: '#FFFFFF',
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  rocketTail: {
    width: 2.2,
    height: 24,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    opacity: 0.85,
  },
  coreFlash: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 14,
  },
  ring: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  burstParticle: {
    position: 'absolute',
  },
  streakWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  streakTip: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    marginLeft: -2,
  },
});
