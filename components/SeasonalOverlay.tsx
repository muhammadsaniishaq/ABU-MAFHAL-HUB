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
import Svg, { Path, Circle, Line, G, Defs, LinearGradient as SvgGradient, Stop, Polygon } from 'react-native-svg';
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

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  shape: 'star' | 'diamond' | 'dot' | 'spark';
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

function getParticleCountForIntensity(intensity: AnimationIntensity, isPreview: boolean): number {
  if (isPreview) {
    return intensity === 'low' ? 5 : intensity === 'high' ? 12 : 8;
  }
  return intensity === 'low' ? 6 : intensity === 'high' ? 15 : 10;
}

function getBurstCountForIntensity(intensity: AnimationIntensity): number {
  return intensity === 'low' ? 10 : intensity === 'high' ? 20 : 14;
}

// ─── Islamic Crescent Moon & Swinging Fanous Lanterns SVG ─────────────────────
function IslamicLanternSVG({ gold = '#F5B82E', bright = '#FDE047', size = 34 }: { gold?: string; bright?: string; size?: number }) {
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
          <Stop offset="60%" stopColor={bright} stopOpacity="0.8" />
          <Stop offset="100%" stopColor={gold} stopOpacity="0.25" />
        </SvgGradient>
      </Defs>
      {/* Hanging golden cord */}
      <Line x1="20" y1="0" x2="20" y2="14" stroke={gold} strokeWidth="1.6" />
      <Circle cx="20" cy="15" r="2.6" fill="url(#lanternGold)" />
      {/* Dome */}
      <Path d="M12 24 C12 18 28 18 28 24 Z" fill="url(#lanternGold)" />
      {/* Lantern Body */}
      <Path d="M11 24 L29 24 L26 48 L14 48 Z" fill="#041036" stroke="url(#lanternGold)" strokeWidth="1.6" />
      {/* Inner Warm Candlelight */}
      <Path d="M15 27 L25 27 L23 45 L17 45 Z" fill="url(#lanternGlow)" />
      <Line x1="20" y1="24" x2="20" y2="48" stroke={gold} strokeWidth="1.1" opacity="0.8" />
      {/* Base & Tassel */}
      <Path d="M13 48 L27 48 L23 54 L17 54 Z" fill="url(#lanternGold)" />
      <Line x1="20" y1="54" x2="20" y2="62" stroke={bright} strokeWidth="1.4" />
      <Circle cx="20" cy="63" r="1.8" fill={bright} />
    </Svg>
  );
}

function CrescentMoonSVG({ gold = '#F5B82E', bright = '#FDE047', size = 32 }: { gold?: string; bright?: string; size?: number }) {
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
      <Path
        d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z"
        fill={color}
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

  // Swinging lantern & twinkling star animated values (native-driver 60fps)
  const swayAnim = useRef(new Animated.Value(0)).current;
  const twinkleAnim = useRef(new Animated.Value(0.45)).current;

  // Ambient floating particles (fixed lightweight pool, zero re-renders per frame)
  const ambientCount = getParticleCountForIntensity(mergedConfig.intensity || 'medium', isPreviewStage);
  const ambientSeeds = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        xPct: ((i * 19 + 7) % 92) / 100,
        size: 6 + (i % 4) * 2.5,
        duration: 5600 + (i % 5) * 1400,
        delay: (i % 6) * 700,
        drift: (i % 2 === 0 ? 1 : -1) * (10 + (i % 3) * 8),
        isStar: i % 2 === 0,
      })),
    []
  );
  const ambientProgress = useRef(ambientSeeds.map(() => new Animated.Value(0))).current;

  // Interactive tap burst & firework state
  const [burstParticles, setBurstParticles] = useState<BurstParticle[]>([]);
  const [burstRings, setBurstRings] = useState<BurstRing[]>([]);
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
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(twinkleAnim, {
          toValue: 0.35,
          duration: 1400,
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

  // 2. Start/stop lightweight floating ambient particles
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

  // 3. Lightweight Interactive Tap Burst & Firework Generator
  const spawnBurst = useCallback(
    (originX?: number, originY?: number, force = false) => {
      if (!activeTheme) return;
      if (!force && (!shouldAnimate || !mergedConfig.enableButtonEffects)) return;

      if (Platform.OS !== 'web' && !isPreviewStage) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }

      const startX = originX !== undefined ? originX : W * 0.5;
      const startY = originY !== undefined ? originY : H * 0.42;
      const palette = activeTheme.particleColors?.length
        ? activeTheme.particleColors
        : [SEASONAL_BRAND.goldBright, SEASONAL_BRAND.goldPrimary, SEASONAL_BRAND.white, SEASONAL_BRAND.silver];

      // Expanding 24K Gold Ring
      const ringId = nextId.current++;
      const ringScale = new Animated.Value(0.2);
      const ringOpacity = new Animated.Value(0.82);
      setBurstRings((prev) => [
        ...prev.slice(-3),
        { id: ringId, x: startX, y: startY, color: activeTheme.accentGold, animScale: ringScale, animOpacity: ringOpacity },
      ]);

      Animated.parallel([
        Animated.timing(ringScale, {
          toValue: isPreviewStage ? 2.1 : 2.9,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(ringOpacity, {
          toValue: 0,
          duration: 480,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
      ]).start(() => {
        setBurstRings((prev) => prev.filter((r) => r.id !== ringId));
      });

      // Themed Sparkle / Firework Particles
      const count = getBurstCountForIntensity(mergedConfig.intensity || 'medium');
      const batch: BurstParticle[] = [];

      for (let i = 0; i < count; i++) {
        const id = nextId.current++;
        const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.3 - 0.15);
        const speed = (isPreviewStage ? 36 : 62) + Math.random() * (isPreviewStage ? 44 : 86);
        const tx = Math.cos(angle) * speed;
        const ty = Math.sin(angle) * speed - (isPreviewStage ? 22 : 42);
        const fall = isPreviewStage ? 55 : 135;

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animScale = new Animated.Value(0.3);
        const animOpacity = new Animated.Value(1);
        const animRotate = new Animated.Value(0);

        const shape: BurstParticle['shape'] =
          i % 4 === 0 ? 'star' : i % 4 === 1 ? 'diamond' : i % 4 === 2 ? 'spark' : 'dot';

        batch.push({
          id,
          x: startX,
          y: startY,
          color: palette[i % palette.length],
          size: shape === 'star' ? 11 : shape === 'spark' ? 8 : 6,
          shape,
          animX,
          animY,
          animScale,
          animOpacity,
          animRotate,
        });

        const dur = 760 + Math.random() * 320;
        Animated.parallel([
          Animated.sequence([
            Animated.timing(animScale, {
              toValue: 1.15,
              duration: 150,
              easing: Easing.out(Easing.back(1.5)),
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.4,
              duration: dur - 150,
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
              duration: 240,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: useNative,
            }),
            Animated.timing(animY, {
              toValue: ty + fall,
              duration: dur - 240,
              easing: Easing.in(Easing.quad),
              useNativeDriver: useNative,
            }),
          ]),
          Animated.timing(animRotate, {
            toValue: (i % 2 === 0 ? 1 : -1) * 260,
            duration: dur,
            easing: Easing.linear,
            useNativeDriver: useNative,
          }),
          Animated.sequence([
            Animated.delay(dur * 0.52),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: dur * 0.48,
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setBurstParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      setBurstParticles((prev) => [...prev.slice(-24), ...batch]);
    },
    [activeTheme, shouldAnimate, mergedConfig.enableButtonEffects, mergedConfig.intensity, isPreviewStage, W, H, useNative]
  );

  const spawnFireworkShow = useCallback(() => {
    if (!activeTheme) return;
    if (!mergedConfig.enableFireworks && !isPreviewStage) return;
    spawnBurst(W * 0.5, isPreviewStage ? H * 0.34 : Math.max(insets.top + 110, 140), true);
    setTimeout(() => spawnBurst(W * 0.24, isPreviewStage ? H * 0.42 : Math.max(insets.top + 165, 195), true), 160);
    setTimeout(() => spawnBurst(W * 0.76, isPreviewStage ? H * 0.40 : Math.max(insets.top + 155, 185), true), 320);
  }, [activeTheme, mergedConfig.enableFireworks, isPreviewStage, spawnBurst, W, H, insets.top]);

  // Register global tap-burst handler ONLY for the main app overlay (not preview stage)
  useEffect(() => {
    if (isPreviewStage) return;
    registerSeasonalBurstHandlers(spawnBurst, spawnFireworkShow);
    return () => registerSeasonalBurstHandlers(null, null);
  }, [isPreviewStage, spawnBurst, spawnFireworkShow]);

  // Gentle periodic ambient firework for New Year / Anniversary / Eid al-Fitr (battery-friendly: every 12s)
  useEffect(() => {
    if (!shouldAnimate || !mergedConfig.enableFireworks || !activeTheme) return;
    const isFireworkStyle =
      activeTheme.visualStyle === 'fireworks_gold' ||
      activeTheme.visualStyle === 'royal_anniversary' ||
      activeTheme.id === 'eid_fitr';
    if (!isFireworkStyle) return;

    const intervalMs = isPreviewStage ? 3600 : mergedConfig.intensity === 'high' ? 9000 : 14000;
    const timer = setInterval(() => {
      const rx = W * (0.2 + Math.random() * 0.6);
      const ry = isPreviewStage ? H * (0.25 + Math.random() * 0.25) : Math.max(insets.top + 80, 110) + Math.random() * 90;
      spawnBurst(rx, ry, true);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [shouldAnimate, mergedConfig.enableFireworks, mergedConfig.intensity, activeTheme, isPreviewStage, W, H, insets.top, spawnBurst]);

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
          ) : activeTheme.visualStyle === 'festive_lights' ? (
            <>
              <Animated.View style={[styles.cornerLeft, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={SEASONAL_BRAND.goldBright} size={isPreviewStage ? 16 : 20} />
              </Animated.View>
              <Animated.View style={[styles.cornerRight, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={SEASONAL_BRAND.silver} size={isPreviewStage ? 16 : 20} />
              </Animated.View>
            </>
          ) : (
            <>
              <Animated.View style={[styles.cornerLeft, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={activeTheme.accentGold} size={isPreviewStage ? 15 : 18} />
              </Animated.View>
              <Animated.View style={[styles.cornerRight, { opacity: twinkleAnim }]}>
                <SparkleStarSVG color={SEASONAL_BRAND.white} size={isPreviewStage ? 14 : 17} />
              </Animated.View>
            </>
          )}

          {/* Optional Admin-Uploaded Custom Decoration Emblem */}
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

      {/* 2. Floating Ambient Gold & Silver Particles */}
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

      {/* 3. Interactive Tap Burst Shockwaves & Sparkle Particles */}
      {burstRings.map((ring) => (
        <Animated.View
          key={`ring-${ring.id}`}
          style={[
            styles.ring,
            {
              left: ring.x - 18,
              top: ring.y - 18,
              borderColor: ring.color,
              opacity: ring.animOpacity,
              transform: [{ scale: ring.animScale }],
            },
          ]}
        />
      ))}

      {burstParticles.map((p) => {
        const rotate = p.animRotate.interpolate({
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
                  { rotate },
                ],
              },
            ]}
          >
            {p.shape === 'star' ? (
              <SparkleStarSVG color={p.color} size={p.size} />
            ) : p.shape === 'diamond' ? (
              <View
                style={{
                  width: p.size,
                  height: p.size,
                  backgroundColor: p.color,
                  transform: [{ rotate: '45deg' }],
                  borderRadius: 1.5,
                }}
              />
            ) : p.shape === 'spark' ? (
              <View
                style={{
                  width: p.size * 1.6,
                  height: p.size * 0.45,
                  backgroundColor: p.color,
                  borderRadius: 3,
                }}
              />
            ) : (
              <View
                style={{
                  width: p.size,
                  height: p.size,
                  borderRadius: p.size / 2,
                  backgroundColor: p.color,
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
    opacity: 0.9,
  },
  cornerRight: {
    opacity: 0.9,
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
  ring: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
  },
  burstParticle: {
    position: 'absolute',
  },
});
