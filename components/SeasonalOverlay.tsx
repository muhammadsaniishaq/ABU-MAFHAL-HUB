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
import SeasonalGarlandBar from './SeasonalGarlandBar';
import {
  AnimationIntensity,
  SEASONAL_BRAND,
  SeasonalEngineConfig,
  SeasonalThemePreset,
  registerSeasonalBurstHandlers,
} from '../services/seasonalEngine';

type FireworkPattern = 'chrysanthemum' | 'willow' | 'peony_double';

interface FireworkRocket {
  id: number;
  x: number;
  startY: number;
  color: string;
  driftX: number;
  animX: Animated.Value;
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
  animRotate: Animated.Value;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  length: number;
  angleDeg: number;
  shape: 'willow_streak' | 'star' | 'crackle' | 'ember';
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
  /** Increment to trigger a choreographed firework show inside the preview stage */
  previewFireSignal?: number;
  /** Optional tap coordinate inside preview stage */
  previewTapPoint?: { x: number; y: number; seq: number } | null;
}

function getAmbientCount(intensity: AnimationIntensity, isPreview: boolean): number {
  if (isPreview) return intensity === 'low' ? 5 : intensity === 'high' ? 12 : 8;
  return intensity === 'low' ? 6 : intensity === 'high' ? 15 : 10;
}

function getBurstSpec(intensity: AnimationIntensity, isPreview: boolean) {
  if (isPreview) {
    return { outerCount: 14, innerCount: 8, crackleCount: 6, radius: 58 };
  }
  if (intensity === 'low') return { outerCount: 14, innerCount: 6, crackleCount: 5, radius: 92 };
  if (intensity === 'high') return { outerCount: 22, innerCount: 10, crackleCount: 10, radius: 148 };
  return { outerCount: 18, innerCount: 8, crackleCount: 8, radius: 122 };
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

function NigeriaMiniFlagSVG({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 36 42">
      <Defs>
        <SvgGradient id="ovNgPole" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor="#FEF08A" />
          <Stop offset="100%" stopColor="#B45309" />
        </SvgGradient>
      </Defs>
      <Path d="M5 6 L5 39" stroke="url(#ovNgPole)" strokeWidth="2.4" strokeLinecap="round" />
      <Circle cx="5" cy="4.5" r="2.2" fill="#FDE047" />
      <Path d="M6.2 8 Q11 6 15.2 8 L15.2 24 Q11 22 6.2 24 Z" fill="#008751" />
      <Path d="M15.2 8 Q19.5 10 24 8 L24 24 Q19.5 26 15.2 24 Z" fill="#FFFFFF" />
      <Path d="M24 8 Q28.5 6 33 8 L33 24 Q28.5 22 24 24 Z" fill="#008751" />
    </Svg>
  );
}

function NigeriaMiniBalloonPairSVG({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 36 44">
      {/* Green Balloon */}
      <Path d="M13 24 Q11 31 14 38" fill="none" stroke="#FDE047" strokeWidth="1" />
      <Path d="M13 4 C19 4 22 8.5 22 14 C22 19.5 18 23.5 13 24 C8 23.5 4 19.5 4 14 C4 8.5 7 4 13 4 Z" fill="#008751" />
      <Path d="M8 10 Q9 7 12 7" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
      {/* White-Gold Balloon */}
      <Path d="M25 27 Q27 34 24 41" fill="none" stroke="#FDE047" strokeWidth="1" />
      <Path d="M25 9 C30 9 33 13 33 18 C33 23 29.5 26.5 25 27 C20.5 26.5 17 23 17 18 C17 13 20 9 25 9 Z" fill="#FFFFFF" />
      <Path d="M21 14 Q22 11.5 24.5 11.5" fill="none" stroke="#22C55E" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
    </Svg>
  );
}

function StarburstFlareSVG({ color = '#FDE047', size = 44 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        d="M24 2 L26.5 19.5 L44 24 L26.5 28.5 L24 46 L21.5 28.5 L4 24 L21.5 19.5 Z"
        fill="#FFFFFF"
        opacity="0.92"
      />
      <Path
        d="M10 10 L23 21 L38 10 L27 24 L38 38 L24 27 L10 38 L21 24 Z"
        fill={color}
        opacity="0.72"
      />
    </Svg>
  );
}

export default function SeasonalOverlay({
  previewTheme,
  previewConfig,
  isPreviewStage = false,
  stageWidth,
  stageHeight,
  previewFireSignal = 0,
  previewTapPoint = null,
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
  const patternCounter = useRef(0);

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

  // 3. Cinema-Grade Multi-Pattern Air-Drag & Parabolic Gravity Explosion
  const detonateCinematicBurst = useCallback(
    (cx: number, cy: number, isGrand = false, forcedPattern?: FireworkPattern) => {
      if (!activeTheme) return;

      const patterns: FireworkPattern[] = ['chrysanthemum', 'willow', 'peony_double'];
      const pattern = forcedPattern || patterns[patternCounter.current++ % patterns.length];

      const basePalette = activeTheme.particleColors?.length
        ? activeTheme.particleColors
        : ['#FDE047', '#F5B82E', '#FFFFFF', '#38BDF8', '#E2E8F0'];

      const outerPalette =
        pattern === 'willow'
          ? ['#FDE047', '#F5B82E', '#FEF08A', '#FFFFFF']
          : pattern === 'peony_double'
          ? ['#38BDF8', '#E2E8F0', '#FFFFFF', '#60A5FA']
          : basePalette;

      const innerPalette =
        pattern === 'peony_double'
          ? ['#FDE047', '#F5B82E', '#FFFFFF']
          : ['#FFFFFF', '#FDE047', '#E2E8F0'];

      const { outerCount, innerCount, crackleCount, radius } = getBurstSpec(
        mergedConfig.intensity || 'medium',
        isPreviewStage
      );
      const scaleMult = isGrand ? 1.16 : 0.88;

      // A. Starburst Core Flash Bloom (Incandescent Detonation Center)
      const flashId = nextId.current++;
      const flashScale = new Animated.Value(0.18);
      const flashOpacity = new Animated.Value(1);
      const flashRotate = new Animated.Value(0);
      setFlashes((prev) => [
        ...prev.slice(-3),
        {
          id: flashId,
          x: cx,
          y: cy,
          color: activeTheme.accentGold || '#FDE047',
          animScale: flashScale,
          animOpacity: flashOpacity,
          animRotate: flashRotate,
        },
      ]);
      Animated.parallel([
        Animated.timing(flashScale, {
          toValue: isPreviewStage ? 1.9 : 2.9,
          duration: 340,
          easing: Easing.out(Easing.exp),
          useNativeDriver: useNative,
        }),
        Animated.timing(flashRotate, {
          toValue: 45,
          duration: 340,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.sequence([
          Animated.delay(70),
          Animated.timing(flashOpacity, {
            toValue: 0,
            duration: 270,
            easing: Easing.out(Easing.quad),
            useNativeDriver: useNative,
          }),
        ]),
      ]).start(() => {
        setFlashes((prev) => prev.filter((f) => f.id !== flashId));
      });

      // B. Dual Concentric Shockwave Rings (Outer Gold + Crisp Inner White)
      const ringSpecs = [
        { color: outerPalette[0], toScale: isPreviewStage ? 2.3 : 3.6, dur: 580, bw: 2.2 },
        { color: '#FFFFFF', toScale: isPreviewStage ? 1.55 : 2.4, dur: 420, bw: 1.4 },
      ];
      ringSpecs.forEach((rs) => {
        const ringId = nextId.current++;
        const animScale = new Animated.Value(0.2);
        const animOpacity = new Animated.Value(0.86);
        setBurstRings((prev) => [
          ...prev.slice(-5),
          { id: ringId, x: cx, y: cy, color: rs.color, borderWidth: rs.bw, animScale, animOpacity },
        ]);
        Animated.parallel([
          Animated.timing(animScale, {
            toValue: rs.toScale,
            duration: rs.dur,
            easing: Easing.out(Easing.exp),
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

      const batch: BurstParticle[] = [];

      // C. Layer 1 — Outer Streamers with True Air-Drag Exponential Out + Parabolic Willow Gravity
      const willowDrop = pattern === 'willow' ? (isPreviewStage ? 58 : 128) : isPreviewStage ? 36 : 82;
      const baseDur = pattern === 'willow' ? 1220 : 940;

      for (let i = 0; i < outerCount; i++) {
        const id = nextId.current++;
        const jitter = (Math.random() - 0.5) * 0.16;
        const angleRad = (Math.PI * 2 * i) / outerCount + jitter;
        const angleDeg = (angleRad * 180) / Math.PI;
        const dist = radius * scaleMult * (0.82 + Math.random() * 0.32);

        // Air-drag peak position + gentle horizontal drift as it cascades
        const peakX = Math.cos(angleRad) * dist;
        const peakY = Math.sin(angleRad) * dist;
        const finalX = peakX * 1.12;
        const gravityY = peakY + willowDrop * (0.82 + Math.random() * 0.36);

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.25);
        const animOpacity = new Animated.Value(1);
        const animRotate = new Animated.Value(0);

        batch.push({
          id,
          x: cx,
          y: cy,
          color: outerPalette[i % outerPalette.length],
          size: isPreviewStage ? 9 : 12.5,
          length: pattern === 'willow' ? (isPreviewStage ? 18 : 26) : isPreviewStage ? 13 : 19,
          angleDeg,
          shape: i % 4 === 0 ? 'star' : 'willow_streak',
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const dur = baseDur + Math.random() * 320;
        const expandDur = dur * 0.36;
        const fallDur = dur * 0.64;

        Animated.parallel([
          // Dynamic stretch on detonation, tapering into a delicate glowing ember
          Animated.sequence([
            Animated.timing(animScale, {
              toValue: 1.28,
              duration: 130,
              easing: Easing.out(Easing.exp),
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.32,
              duration: dur - 130,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          // Exponential air-drag on X (explosive burst → weightless deceleration)
          Animated.timing(animX, {
            toValue: finalX,
            duration: dur,
            easing: Easing.out(Easing.exp),
            useNativeDriver: useNative,
          }),
          // Smooth parabolic Y arc (radial burst → peak → willow gravity cascade)
          Animated.sequence([
            Animated.timing(animY, {
              toValue: peakY,
              duration: expandDur,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animY, {
              toValue: gravityY,
              duration: fallDur,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          // Gentle twinkle fade-out during cascade
          Animated.sequence([
            Animated.delay(dur * 0.42),
            Animated.timing(animOpacity, {
              toValue: 0.52,
              duration: dur * 0.14,
              useNativeDriver: useNative,
            }),
            Animated.timing(animOpacity, {
              toValue: 0.92,
              duration: dur * 0.1,
              useNativeDriver: useNative,
            }),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: dur * 0.34,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      // D. Layer 2 — Inner Luminous Crown (Delayed Secondary Bloom)
      for (let j = 0; j < innerCount; j++) {
        const id = nextId.current++;
        const angleRad = (Math.PI * 2 * j) / innerCount + 0.22;
        const dist = radius * scaleMult * (0.4 + Math.random() * 0.2);
        const tx = Math.cos(angleRad) * dist;
        const ty = Math.sin(angleRad) * dist;
        const drop = isPreviewStage ? 28 : 64;

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.15);
        const animOpacity = new Animated.Value(1);
        const animRotate = new Animated.Value(0);

        batch.push({
          id,
          x: cx,
          y: cy,
          color: innerPalette[j % innerPalette.length],
          size: isPreviewStage ? 7.5 : 10,
          length: 10,
          angleDeg: 0,
          shape: j % 2 === 0 ? 'star' : 'ember',
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const dur = 980 + Math.random() * 260;
        Animated.parallel([
          Animated.sequence([
            Animated.delay(55),
            Animated.timing(animScale, {
              toValue: 1.18,
              duration: 160,
              easing: Easing.out(Easing.back(1.4)),
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.25,
              duration: dur - 215,
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animX, {
            toValue: tx,
            duration: dur,
            easing: Easing.out(Easing.exp),
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.timing(animY, {
              toValue: ty,
              duration: dur * 0.36,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animY, {
              toValue: ty + drop,
              duration: dur * 0.64,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animRotate, {
            toValue: (j % 2 === 0 ? 1 : -1) * 240,
            duration: dur,
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.delay(dur * 0.48),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: dur * 0.52,
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      // E. Layer 3 — Secondary Strobe Crackle Glitter (Twinkling Diamond Finale)
      for (let k = 0; k < crackleCount; k++) {
        const id = nextId.current++;
        const angleRad = Math.random() * Math.PI * 2;
        const dist = radius * scaleMult * (0.55 + Math.random() * 0.52);
        const cx2 = cx + Math.cos(angleRad) * dist;
        const cy2 = cy + Math.sin(angleRad) * dist;

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.1);
        const animOpacity = new Animated.Value(0);
        const animRotate = new Animated.Value(0);

        batch.push({
          id,
          x: cx2,
          y: cy2,
          color: k % 2 === 0 ? '#FFFFFF' : '#FDE047',
          size: isPreviewStage ? 7 : 9,
          length: 8,
          angleDeg: 0,
          shape: 'crackle',
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const delayMs = 240 + Math.random() * 220;
        const driftX = (Math.random() - 0.5) * 18;
        const driftY = isPreviewStage ? 22 : 46;

        Animated.sequence([
          Animated.delay(delayMs),
          Animated.parallel([
            Animated.timing(animX, { toValue: driftX, duration: 540, useNativeDriver: useNative }),
            Animated.timing(animY, { toValue: driftY, duration: 540, easing: Easing.in(Easing.quad), useNativeDriver: useNative }),
            Animated.sequence([
              Animated.timing(animScale, { toValue: 1.25, duration: 110, useNativeDriver: useNative }),
              Animated.timing(animScale, { toValue: 0.4, duration: 430, useNativeDriver: useNative }),
            ]),
            // Authentic strobe crackle shimmer (flash → dim → flash → fade)
            Animated.sequence([
              Animated.timing(animOpacity, { toValue: 1, duration: 80, useNativeDriver: useNative }),
              Animated.timing(animOpacity, { toValue: 0.2, duration: 100, useNativeDriver: useNative }),
              Animated.timing(animOpacity, { toValue: 0.95, duration: 90, useNativeDriver: useNative }),
              Animated.timing(animOpacity, { toValue: 0, duration: 270, useNativeDriver: useNative }),
            ]),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      setBurstParticles((prev) => [...prev.slice(-42), ...batch]);
    },
    [activeTheme, mergedConfig.intensity, isPreviewStage, useNative]
  );

  // 4. Launch Ascending Curved Rocket with Glowing Tail → Detonate at Apex
  const launchCinematicRocket = useCallback(
    (targetX: number, apexY: number, forcedPattern?: FireworkPattern) => {
      if (!activeTheme) return;
      const startY = Math.min(H - 18, apexY + (isPreviewStage ? 84 : 185));
      const driftX = (Math.random() - 0.5) * (isPreviewStage ? 18 : 34);
      const startX = targetX - driftX;
      const rocketId = nextId.current++;

      const animX = new Animated.Value(0);
      const animY = new Animated.Value(0);
      const animOpacity = new Animated.Value(0.96);
      const animScaleY = new Animated.Value(0.65);
      const rocketColor = activeTheme.accentGold || '#FDE047';

      setRockets((prev) => [
        ...prev.slice(-3),
        { id: rocketId, x: startX, startY, color: rocketColor, driftX, animX, animY, animOpacity, animScaleY },
      ]);

      const travelY = apexY - startY;
      const flightMs = isPreviewStage ? 290 : 370;

      Animated.parallel([
        Animated.timing(animX, {
          toValue: driftX,
          duration: flightMs,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(animY, {
          toValue: travelY,
          duration: flightMs,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(animScaleY, {
          toValue: 1.45,
          duration: flightMs,
          useNativeDriver: useNative,
        }),
        Animated.sequence([
          Animated.delay(flightMs - 90),
          Animated.timing(animOpacity, {
            toValue: 0,
            duration: 90,
            useNativeDriver: useNative,
          }),
        ]),
      ]).start(() => {
        setRockets((prev) => prev.filter((r) => r.id !== rocketId));
        detonateCinematicBurst(targetX, apexY, true, forcedPattern);
      });
    },
    [activeTheme, H, isPreviewStage, useNative, detonateCinematicBurst]
  );

  // 5. Snappy Interactive Tap Burst (Right at Tapped Button Coordinates)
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

  // 6. Choreographed 3-Pattern Luxury Sky Salute (Chrysanthemum → Willow → Double Peony)
  const spawnFireworkShow = useCallback(() => {
    if (!activeTheme) return;
    if (!mergedConfig.enableFireworks && !isPreviewStage) return;
    launchCinematicRocket(W * 0.5, isPreviewStage ? H * 0.28 : Math.max(insets.top + 100, 128), 'chrysanthemum');
    setTimeout(() => {
      launchCinematicRocket(W * 0.24, isPreviewStage ? H * 0.36 : Math.max(insets.top + 150, 178), 'willow');
    }, 240);
    setTimeout(() => {
      launchCinematicRocket(W * 0.76, isPreviewStage ? H * 0.34 : Math.max(insets.top + 140, 168), 'peony_double');
    }, 480);
  }, [activeTheme, mergedConfig.enableFireworks, isPreviewStage, launchCinematicRocket, W, H, insets.top]);

  // Register global tap-burst & grand show handlers for main overlay
  useEffect(() => {
    if (isPreviewStage) return;
    registerSeasonalBurstHandlers(spawnTapBurst, spawnFireworkShow);
    return () => registerSeasonalBurstHandlers(null, null);
  }, [isPreviewStage, spawnTapBurst, spawnFireworkShow]);

  // Trigger choreographed show inside Admin preview stage when requested
  useEffect(() => {
    if (!isPreviewStage || previewFireSignal <= 0) return;
    spawnFireworkShow();
  }, [isPreviewStage, previewFireSignal, spawnFireworkShow]);

  // Trigger tap burst at exact tap coordinates inside Admin preview stage
  useEffect(() => {
    if (!isPreviewStage || !previewTapPoint) return;
    detonateCinematicBurst(previewTapPoint.x, previewTapPoint.y, true);
  }, [isPreviewStage, previewTapPoint, detonateCinematicBurst]);

  // Periodic ambient cinematic rocket launch when fireworks are enabled
  useEffect(() => {
    if (!shouldAnimate || !mergedConfig.enableFireworks || !activeTheme) return;
    const isFireworkStyle =
      activeTheme.visualStyle === 'fireworks_gold' ||
      activeTheme.visualStyle === 'royal_anniversary' ||
      activeTheme.id === 'eid_fitr' ||
      isPreviewStage;
    if (!isFireworkStyle) return;

    const intervalMs = isPreviewStage ? 3100 : mergedConfig.intensity === 'high' ? 7000 : 11500;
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
      {/* 0. Hanging 3D Balloons & Stars Garland Draped Across Top Edge of ALL Service Screens (Data, Airtime, Bills, CAC, NIN, BVN, Transfer...) */}
      {!isPreviewStage && mergedConfig.enableBottomGarland && (
        <View pointerEvents="none" style={[styles.globalHeaderGarland, { top: Math.max(insets.top - 4, 2) }]}>
          <SeasonalGarlandBar variant="header" />
        </View>
      )}

      {/* 1. Celebration-Specific Top Ambient Decorations */}
      {mergedConfig.enableTopDecorations && (
        <View pointerEvents="none" style={[styles.topDecorRow, { top: topOffset }]}>
          {activeTheme.id === 'independence' ? (
            <>
              <Animated.View style={[styles.cornerLeft, { transform: [{ rotate: swayLeft }] }]}>
                <NigeriaMiniFlagSVG size={isPreviewStage ? 22 : 28} />
              </Animated.View>
              <Animated.View style={[styles.cornerRight, { transform: [{ rotate: swayRight }] }]}>
                <NigeriaMiniBalloonPairSVG size={isPreviewStage ? 22 : 28} />
              </Animated.View>
            </>
          ) : activeTheme.visualStyle === 'islamic_lanterns' ? (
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

      {/* 3. Ascending Curved Rocket Trails */}
      {rockets.map((r) => (
        <Animated.View
          key={`rkt-${r.id}`}
          style={[
            styles.rocketWrap,
            {
              left: r.x - 2.5,
              top: r.startY,
              opacity: r.animOpacity,
              transform: [
                { translateX: r.animX },
                { translateY: r.animY },
                { scaleY: r.animScaleY },
              ],
            },
          ]}
        >
          <View style={styles.rocketHead} />
          <View style={[styles.rocketTail, { backgroundColor: r.color }]} />
          <View style={styles.rocketTailFade} />
        </Animated.View>
      ))}

      {/* 4. Starburst Detonation Core Flashes */}
      {flashes.map((f) => {
        const rot = f.animRotate.interpolate({
          inputRange: [0, 45],
          outputRange: ['0deg', '45deg'],
        });
        return (
          <Animated.View
            key={`fl-${f.id}`}
            style={[
              styles.coreFlashWrap,
              {
                left: f.x - 22,
                top: f.y - 22,
                opacity: f.animOpacity,
                transform: [{ scale: f.animScale }, { rotate: rot }],
              },
            ]}
          >
            <StarburstFlareSVG color={f.color} size={44} />
          </Animated.View>
        );
      })}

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

      {/* 6. Parabolic Willow Streamers, Stars, Embers & Strobe Crackle Glitter */}
      {burstParticles.map((p) => {
        const dynRotate =
          p.shape === 'willow_streak'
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
            {p.shape === 'willow_streak' ? (
              <View style={styles.streakWrap}>
                <View
                  style={{
                    width: p.length * 0.45,
                    height: 2,
                    borderRadius: 1,
                    backgroundColor: p.color,
                    opacity: 0.45,
                  }}
                />
                <View
                  style={{
                    width: p.length * 0.7,
                    height: 3.2,
                    borderRadius: 2,
                    backgroundColor: p.color,
                    marginLeft: -2,
                    shadowColor: p.color,
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.95,
                    shadowRadius: 5,
                  }}
                />
                <View style={styles.streakTip} />
              </View>
            ) : p.shape === 'star' || p.shape === 'crackle' ? (
              <SparkleStarSVG color={p.color} size={p.size} />
            ) : (
              <View
                style={{
                  width: p.size * 0.72,
                  height: p.size * 0.72,
                  borderRadius: p.size,
                  backgroundColor: p.color,
                  shadowColor: p.color,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.95,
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
  globalHeaderGarland: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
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
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 7,
  },
  rocketTail: {
    width: 2.4,
    height: 20,
    borderRadius: 2,
    opacity: 0.9,
  },
  rocketTailFade: {
    width: 1.4,
    height: 12,
    borderRadius: 1,
    backgroundColor: '#F59E0B',
    opacity: 0.4,
    marginTop: -2,
  },
  coreFlashWrap: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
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
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: '#FFFFFF',
    marginLeft: -2,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 4,
  },
});
