import React, { useState, useEffect, useRef, useImperativeHandle, forwardRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Animated,
  Easing,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../services/supabase';
import { triggerSeasonalTapBurst } from '../services/seasonalEngine';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export interface CelebrationSettings {
  is_enabled: boolean;
  event_type: string;
  event_title: string;
  event_subtitle: string;
  milestone_count?: string;
  confetti_on_tap: boolean;
  show_banner: boolean;
  theme_color?: string;
}

export interface CelebrationConfettiRef {
  burst: (x?: number, y?: number, force?: boolean) => void;
  grandFinale: () => void;
}

// ─── Rich 2026 Luxury Event Presets ───────────────────────────────────────────
export const EVENT_PRESETS: Record<string, {
  name: string;
  badge: string;
  icon: string;
  defaultTitle: string;
  defaultSubtitle: string;
  primaryColor: string;
  bannerGradient: [string, string, string];
  accentGold: string;
  particleColors: string[];
  particleEmojis: string[];
}> = {
  new_year: {
    name: 'New Year Celebration',
    badge: 'HAPPY NEW YEAR',
    icon: 'sparkles',
    defaultTitle: 'Happy New Year 2027! 🎆✨',
    defaultSubtitle: 'Wishing you a prosperous year of breakthroughs & instant transactions!',
    primaryColor: '#F5A623',
    bannerGradient: ['#060D24', '#141B4D', '#2D1657'],
    accentGold: '#FCD34D',
    particleColors: ['#FCD34D', '#F59E0B', '#EF4444', '#38BDF8', '#A855F7', '#34D399', '#EC4899', '#FFFFFF'],
    particleEmojis: ['🎆', '🎉', '✨', '🥳', '🎊', '⭐'],
  },
  milestone: {
    name: 'User Milestone / Target',
    badge: 'MILESTONE REACHED',
    icon: 'trophy',
    defaultTitle: 'Celebration! 50,000+ Active Users 🏆🥳',
    defaultSubtitle: 'Thank you for trusting Abu Mafhal Hub! Celebrating with exclusive rewards.',
    primaryColor: '#D97706',
    bannerGradient: ['#060D24', '#13224F', '#422006'],
    accentGold: '#FCD34D',
    particleColors: ['#FCD34D', '#F59E0B', '#10B981', '#3B82F6', '#EC4899', '#FFFFFF'],
    particleEmojis: ['🏆', '🎉', '⭐', '💎', '🚀', '🥳'],
  },
  company_anniversary: {
    name: 'Company Anniversary',
    badge: 'ANNIVERSARY',
    icon: 'ribbon',
    defaultTitle: 'Happy Company Anniversary! 🎂💎',
    defaultSubtitle: 'Celebrating years of seamless digital finance, excellence, and user trust.',
    primaryColor: '#D97706',
    bannerGradient: ['#060D24', '#1E1B4B', '#3B1D5E'],
    accentGold: '#FDE047',
    particleColors: ['#FCD34D', '#D97706', '#8B5CF6', '#38BDF8', '#FFFFFF'],
    particleEmojis: ['🎂', '💎', '✨', '🎉', '🌟', '🥂'],
  },
  maulid: {
    name: 'Maulud Nabiyy',
    badge: 'MAULID NABIYY',
    icon: 'heart',
    defaultTitle: 'Maulud Mubarak! 🕌💚',
    defaultSubtitle: 'Wishing all our Muslim brothers and sisters a peaceful and blessed Maulud.',
    primaryColor: '#16A34A',
    bannerGradient: ['#042F2E', '#064E3B', '#065F46'],
    accentGold: '#FCD34D',
    particleColors: ['#34D399', '#10B981', '#FCD34D', '#F59E0B', '#FFFFFF'],
    particleEmojis: ['🕌', '💚', '⭐', '✨', '🌙'],
  },
  eid: {
    name: 'Eid Mubarak',
    badge: 'EID SPECIAL',
    icon: 'moon',
    defaultTitle: 'Eid Mubarak! 🌙✨',
    defaultSubtitle: 'May this blessed season bring peace, bountiful blessings, and joy to you.',
    primaryColor: '#D97706',
    bannerGradient: ['#042F2E', '#064E3B', '#142456'],
    accentGold: '#FCD34D',
    particleColors: ['#FCD34D', '#F59E0B', '#34D399', '#10B981', '#FFFFFF'],
    particleEmojis: ['🌙', '⭐', '✨', '🕌', '💫'],
  },
  jummah: {
    name: "Jumu'at Mubarak",
    badge: "JUMU'AT MUBARAK",
    icon: 'sunny',
    defaultTitle: "Jumu'at Mubarak! 🕌✨",
    defaultSubtitle: 'May Allah accept our supplications and grant you a weekend filled with barakah.',
    primaryColor: '#059669',
    bannerGradient: ['#022C22', '#064E3B', '#047857'],
    accentGold: '#FDE047',
    particleColors: ['#34D399', '#10B981', '#FCD34D', '#FEF3C7', '#FFFFFF'],
    particleEmojis: ['🕌', '✨', '⭐', '🌙', '🤲'],
  },
  independence: {
    name: 'Independence Day',
    badge: 'NATIONAL DAY',
    icon: 'flag',
    defaultTitle: 'Happy Independence Day! 🇳🇬',
    defaultSubtitle: 'Celebrating our nation with pride, unity, and financial empowerment.',
    primaryColor: '#16A34A',
    bannerGradient: ['#052E16', '#14532D', '#166534'],
    accentGold: '#86EFAC',
    particleColors: ['#22C55E', '#16A34A', '#FFFFFF', '#86EFAC', '#FCD34D'],
    particleEmojis: ['🇳🇬', '✨', '⭐', '🎉', '🦅'],
  },
  ramadan: {
    name: 'Ramadan Kareem',
    badge: 'RAMADAN KAREEM',
    icon: 'moon-outline',
    defaultTitle: 'Ramadan Kareem! 🕌⭐',
    defaultSubtitle: 'May the blessings of this holy month enlighten your heart and bring ease.',
    primaryColor: '#059669',
    bannerGradient: ['#060D24', '#064E3B', '#0D1B3E'],
    accentGold: '#FCD34D',
    particleColors: ['#34D399', '#FCD34D', '#F59E0B', '#FEF3C7', '#FFFFFF'],
    particleEmojis: ['🕌', '🌙', '⭐', '✨'],
  },
  black_friday: {
    name: 'Mega Promo / Sale',
    badge: 'MEGA SALE',
    icon: 'flash',
    defaultTitle: 'Mega Discount Splash! 💥🛍️',
    defaultSubtitle: 'Enjoy the lowest rates on data, airtime and bills all day long!',
    primaryColor: '#DC2626',
    bannerGradient: ['#1E050A', '#7F1D1D', '#0B1536'],
    accentGold: '#FCD34D',
    particleColors: ['#EF4444', '#FCD34D', '#F59E0B', '#FFFFFF', '#38BDF8'],
    particleEmojis: ['💥', '🛍️', '🔥', '🎁', '⚡'],
  },
  holiday: {
    name: 'Holiday Festival',
    badge: 'SEASON GREETINGS',
    icon: 'gift',
    defaultTitle: 'Happy Holidays! 🎁✨',
    defaultSubtitle: 'Spread love, celebrate joy, and enjoy exclusive festive bonus cashback.',
    primaryColor: '#DC2626',
    bannerGradient: ['#1A0B2E', '#7F1D1D', '#064E3B'],
    accentGold: '#FCD34D',
    particleColors: ['#EF4444', '#22C55E', '#FCD34D', '#F59E0B', '#FFFFFF'],
    particleEmojis: ['🎁', '⭐', '✨', '🎉', '🌟'],
  },
  custom: {
    name: 'Custom Celebration',
    badge: 'SPECIAL EVENT',
    icon: 'ribbon',
    defaultTitle: 'Special Celebration! 🚀',
    defaultSubtitle: 'Welcome to our exclusive celebratory event with instant top rewards.',
    primaryColor: '#D97706',
    bannerGradient: ['#060D24', '#162862', '#312E81'],
    accentGold: '#FCD34D',
    particleColors: ['#FCD34D', '#38BDF8', '#A855F7', '#EC4899', '#34D399', '#F59E0B'],
    particleEmojis: ['🎉', '⭐', '✨', '💎', '🚀'],
  },
};

// Global lightweight burst handler
let activeBurstHandler: ((x?: number, y?: number, force?: boolean) => void) | null = null;
let lastBurstTimestamp = 0;

export const triggerGlobalConfetti = (x?: number, y?: number, force?: boolean) => {
  const now = Date.now();
  if (now - lastBurstTimestamp > 220) {
    lastBurstTimestamp = now;
    if (activeBurstHandler) {
      activeBurstHandler(x, y, force);
    }
    triggerSeasonalTapBurst(x, y, Boolean(force));
  }
};

interface Particle {
  id: number;
  startX: number;
  startY: number;
  color: string;
  size: number;
  kind: 'emoji' | 'ribbon' | 'star' | 'dot';
  emojiText?: string;
  animX: Animated.Value;
  animY: Animated.Value;
  animRotate: Animated.Value;
  animScale: Animated.Value;
  animOpacity: Animated.Value;
}

interface ShockwaveRing {
  id: number;
  x: number;
  y: number;
  color: string;
  animScale: Animated.Value;
  animOpacity: Animated.Value;
}

interface Props {
  settings?: CelebrationSettings | null;
  onPressBanner?: () => void;
  autoListenSupabase?: boolean;
}

const CelebrationConfetti = forwardRef<CelebrationConfettiRef, Props>(
  ({ settings: propSettings, onPressBanner, autoListenSupabase = true }, ref) => {
    const insets = useSafeAreaInsets();
    const [liveSettings, setLiveSettings] = useState<CelebrationSettings | null>(propSettings || null);
    const [particles, setParticles] = useState<Particle[]>([]);
    const [rings, setRings] = useState<ShockwaveRing[]>([]);
    const [bannerDismissed, setBannerDismissed] = useState(false);

    const nextParticleId = useRef(1);
    const nextRingId = useRef(1);
    const bannerShimmer = useRef(new Animated.Value(-1)).current;
    const bannerPop = useRef(new Animated.Value(1)).current;
    const crestFloat = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      if (propSettings !== undefined) {
        setLiveSettings(propSettings);
      }
    }, [propSettings]);

    useEffect(() => {
      if (!autoListenSupabase) return;

      const loadInitial = async () => {
        try {
          const { data } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'celebration_event_settings')
            .maybeSingle();

          if (data?.value) {
            const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
            if (parsed && typeof parsed === 'object') {
              setLiveSettings(parsed);
            }
          }
        } catch {}
      };
      loadInitial();

      const channel = supabase
        .channel('realtime_confetti_sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'app_settings', filter: 'key=eq.celebration_event_settings' },
          (payload: any) => {
            if (payload.new?.value) {
              try {
                const parsed = typeof payload.new.value === 'string' ? JSON.parse(payload.new.value) : payload.new.value;
                if (parsed && typeof parsed === 'object') {
                  setLiveSettings(parsed);
                  setBannerDismissed(false);
                  if (!parsed.is_enabled) {
                    setParticles([]);
                    setRings([]);
                  }
                }
              } catch {}
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }, [autoListenSupabase]);

    const activeSettings = liveSettings !== null ? liveSettings : propSettings;
    const isEnabled = Boolean(activeSettings && activeSettings.is_enabled === true);
    // Top greeting banner permanently disabled per design spec — seasonal visuals run via SeasonalOverlay & SeasonalGarlandBar
    const showBanner = false;

    // Smooth native-only shimmer & floating crest animations on the 3D Festive Banner
    useEffect(() => {
      if (!showBanner || Platform.OS === 'web') return;
      const shimmerLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(bannerShimmer, { toValue: 1.6, duration: 2400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.delay(2200),
          Animated.timing(bannerShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
        ])
      );
      const floatLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(crestFloat, { toValue: -3.5, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(crestFloat, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ])
      );
      shimmerLoop.start();
      floatLoop.start();
      return () => {
        shimmerLoop.stop();
        floatLoop.stop();
      };
    }, [showBanner, bannerShimmer, crestFloat]);

    const spawnShockwave = useCallback((x: number, y: number, color: string) => {
      const id = nextRingId.current++;
      const animScale = new Animated.Value(0.25);
      const animOpacity = new Animated.Value(0.9);
      const useNative = Platform.OS !== 'web';

      setRings((prev) => [...prev.slice(-4), { id, x, y, color, animScale, animOpacity }]);

      Animated.parallel([
        Animated.timing(animScale, {
          toValue: 3.4,
          duration: 560,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(animOpacity, {
          toValue: 0,
          duration: 560,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
      ]).start(() => {
        setRings((prev) => prev.filter((r) => r.id !== id));
      });
    }, []);

    const burst = useCallback((originX?: number, originY?: number, force?: boolean) => {
      if (!force) {
        if (!isEnabled) return;
        if (activeSettings && activeSettings.confetti_on_tap === false) return;
      }

      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }

      const preset = EVENT_PRESETS[activeSettings?.event_type || 'new_year'] || EVENT_PRESETS.new_year;
      const startX = originX !== undefined ? originX : SCREEN_WIDTH / 2;
      const startY = originY !== undefined ? originY : SCREEN_HEIGHT * 0.36;

      // 1. Expanding 24K Gold Firework Shockwave Ring
      spawnShockwave(startX, startY, preset.accentGold || '#FCD34D');

      // 2. 24-Particle 3D Firework & Confetti Burst (GPU-accelerated, capped at 48 total)
      const colors = preset.particleColors;
      const emojis = preset.particleEmojis;
      const particleCount = 24;
      const newBatch: Particle[] = [];
      const useNative = Platform.OS !== 'web';

      for (let i = 0; i < particleCount; i++) {
        const id = nextParticleId.current++;
        const mod = i % 6;
        const kind: Particle['kind'] =
          mod === 0 && emojis.length > 0
            ? 'emoji'
            : mod === 1 || mod === 3
            ? 'ribbon'
            : mod === 2
            ? 'star'
            : 'dot';
        const emojiText = kind === 'emoji' ? emojis[i % emojis.length] : undefined;

        const angle = (Math.PI * 2 * i) / particleCount + (Math.random() * 0.36 - 0.18);
        const velocity = 75 + Math.random() * 145;
        const targetX = Math.cos(angle) * velocity;
        const targetY = Math.sin(angle) * velocity - (65 + Math.random() * 75);
        const fallDistance = 210 + Math.random() * 230;
        const driftX = (Math.random() > 0.5 ? 1 : -1) * (18 + Math.random() * 34);

        const animX = new Animated.Value(0);
        const animY = new Animated.Value(0);
        const animRotate = new Animated.Value(0);
        const animScale = new Animated.Value(0.35);
        const animOpacity = new Animated.Value(1);

        newBatch.push({
          id,
          startX,
          startY,
          color: colors[i % colors.length],
          size: kind === 'emoji' ? 20 : kind === 'ribbon' ? 9 : kind === 'star' ? 11 : 7,
          kind,
          emojiText,
          animX,
          animY,
          animRotate,
          animScale,
          animOpacity,
        });

        const duration = 950 + Math.random() * 450;
        Animated.parallel([
          Animated.sequence([
            Animated.timing(animScale, {
              toValue: kind === 'emoji' ? 1.25 : 1.15,
              duration: 180,
              easing: Easing.out(Easing.back(1.8)),
              useNativeDriver: useNative,
            }),
            Animated.timing(animScale, {
              toValue: 0.78,
              duration: duration - 180,
              useNativeDriver: useNative,
            }),
          ]),
          Animated.sequence([
            Animated.timing(animX, {
              toValue: targetX,
              duration: 280,
              useNativeDriver: useNative,
              easing: Easing.out(Easing.cubic),
            }),
            Animated.timing(animX, {
              toValue: targetX + driftX,
              duration: duration - 280,
              useNativeDriver: useNative,
              easing: Easing.inOut(Easing.sin),
            }),
          ]),
          Animated.sequence([
            Animated.timing(animY, {
              toValue: targetY,
              duration: 280,
              useNativeDriver: useNative,
              easing: Easing.out(Easing.cubic),
            }),
            Animated.timing(animY, {
              toValue: targetY + fallDistance,
              duration: duration - 280,
              useNativeDriver: useNative,
              easing: Easing.in(Easing.quad),
            }),
          ]),
          Animated.timing(animRotate, {
            toValue: (Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 420),
            duration,
            useNativeDriver: useNative,
            easing: Easing.linear,
          }),
          Animated.sequence([
            Animated.delay(duration * 0.58),
            Animated.timing(animOpacity, {
              toValue: 0,
              duration: duration * 0.42,
              useNativeDriver: useNative,
            }),
          ]),
        ]).start(() => {
          setParticles((prev) => prev.filter((p) => p.id !== id));
        });
      }

      setParticles((prev) => [...prev.slice(-24), ...newBatch]);
    }, [isEnabled, activeSettings, spawnShockwave]);

    const grandFinale = useCallback(() => {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      // 3-Point Synchronized Luxury Firework Show!
      burst(SCREEN_WIDTH * 0.5, Math.max(insets.top + 90, 120), true);
      setTimeout(() => {
        burst(SCREEN_WIDTH * 0.22, Math.max(insets.top + 150, 180), true);
      }, 150);
      setTimeout(() => {
        burst(SCREEN_WIDTH * 0.78, Math.max(insets.top + 140, 170), true);
      }, 300);
    }, [burst, insets.top]);

    useImperativeHandle(ref, () => ({
      burst,
      grandFinale,
    }));

    useEffect(() => {
      activeBurstHandler = burst;
      return () => {
        activeBurstHandler = null;
      };
    }, [burst]);

    const handleBannerPress = () => {
      bannerPop.setValue(0.95);
      Animated.spring(bannerPop, {
        toValue: 1,
        friction: 5,
        tension: 120,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
      grandFinale();
      if (onPressBanner) onPressBanner();
    };

    const preset = EVENT_PRESETS[activeSettings?.event_type || 'new_year'] || EVENT_PRESETS.new_year;

    return (
      <>
        {/* ── 3D Luxury Royal Obsidian & 24K Gold Festive Greeting Banner ── */}
        {showBanner && (
          <Animated.View
            style={[
              styles.bannerOuter,
              {
                marginTop: Math.max(insets.top + 6, 12),
                transform: [{ scale: bannerPop }],
              },
            ]}
          >
            <TouchableOpacity onPress={handleBannerPress} activeOpacity={0.92}>
              <LinearGradient
                colors={preset.bannerGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.bannerGradient, { borderColor: preset.accentGold + '80' }]}
              >
                {/* Ambient Golden Orbs & Liquid Shimmer Sweep */}
                <View pointerEvents="none" style={[styles.ambientOrbRight, { borderColor: preset.accentGold + '24' }]} />
                <View pointerEvents="none" style={[styles.ambientOrbLeft, { backgroundColor: preset.primaryColor + '22' }]} />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.shimmerBeam,
                    {
                      transform: [
                        { translateX: bannerShimmer.interpolate({ inputRange: [-1, 1.6], outputRange: [-180, 440] }) },
                        { rotate: '22deg' },
                      ],
                    },
                  ]}
                />

                {/* Left: Floating 3D Metallic Crest */}
                <Animated.View style={{ transform: [{ translateY: crestFloat }], marginRight: 11 }}>
                  <LinearGradient
                    colors={['#FEF08A', '#F5A623', '#B45309']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.crestOrb}
                  >
                    <Ionicons name={preset.icon as any} size={18} color="#060D24" />
                  </LinearGradient>
                </Animated.View>

                {/* Center: Badge + Headline + Subtitle */}
                <View style={styles.bannerTextCol}>
                  <View style={styles.badgeRow}>
                    <View style={[styles.badgePill, { backgroundColor: preset.accentGold + '26', borderColor: preset.accentGold + '66' }]}>
                      <Ionicons name="sparkles" size={9} color={preset.accentGold} />
                      <Text style={[styles.badgeText, { color: preset.accentGold }]}>{preset.badge}</Text>
                    </View>
                  </View>
                  <Text style={styles.bannerTitle} numberOfLines={1}>
                    {activeSettings?.event_title || preset.defaultTitle}
                  </Text>
                  <Text style={styles.bannerSubtitle} numberOfLines={1}>
                    {activeSettings?.event_subtitle || preset.defaultSubtitle}
                  </Text>
                </View>

                {/* Right: 3D Gold Celebrate Trigger Pill + Subtle Dismiss */}
                <View style={styles.bannerRightCol}>
                  <LinearGradient
                    colors={['#FCD34D', '#F59E0B']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.celebratePill}
                  >
                    <Ionicons name="sparkles" size={11} color="#060D24" />
                    <Text style={styles.celebratePillTxt}>Pop!</Text>
                  </LinearGradient>

                  <TouchableOpacity
                    onPress={() => setBannerDismissed(true)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.dismissBtn}
                  >
                    <Ionicons name="close" size={12} color="rgba(255,255,255,0.65)" />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── Non-blocking 3D Fireworks, Shockwaves & Confetti Overlay ── */}
        {(particles.length > 0 || rings.length > 0) && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 99 }]}>
            {/* Expanding 24K Gold Shockwave Rings */}
            {rings.map((ring) => (
              <Animated.View
                key={ring.id}
                style={[
                  styles.shockwaveRing,
                  {
                    left: ring.x - 24,
                    top: ring.y - 24,
                    borderColor: ring.color,
                    opacity: ring.animOpacity,
                    transform: [{ scale: ring.animScale }],
                  },
                ]}
              />
            ))}

            {/* 3D Confetti Ribbons, Spark Stars & Festive Emojis */}
            {particles.map((p) => {
              const rotateStr = p.animRotate.interpolate({
                inputRange: [-420, 420],
                outputRange: ['-420deg', '420deg'],
              });

              return (
                <Animated.View
                  key={p.id}
                  style={[
                    styles.particle,
                    {
                      left: p.startX - p.size / 2,
                      top: p.startY - p.size / 2,
                      opacity: p.animOpacity,
                      transform: [
                        { translateX: p.animX },
                        { translateY: p.animY },
                        { scale: p.animScale },
                        { rotate: rotateStr },
                      ],
                    },
                  ]}
                >
                  {p.kind === 'emoji' ? (
                    <Text style={{ fontSize: p.size }}>{p.emojiText}</Text>
                  ) : p.kind === 'ribbon' ? (
                    <View
                      style={{
                        width: p.size * 1.9,
                        height: p.size * 0.65,
                        backgroundColor: p.color,
                        borderRadius: 3,
                        shadowColor: p.color,
                        shadowOffset: { width: 0, height: 1 },
                        shadowOpacity: 0.6,
                        shadowRadius: 3,
                      }}
                    />
                  ) : p.kind === 'star' ? (
                    <Ionicons name="star" size={p.size} color={p.color} />
                  ) : (
                    <View
                      style={{
                        width: p.size,
                        height: p.size,
                        backgroundColor: p.color,
                        borderRadius: p.size / 2,
                      }}
                    />
                  )}
                </Animated.View>
              );
            })}
          </View>
        )}
      </>
    );
  }
);

export default CelebrationConfetti;

const styles = StyleSheet.create({
  bannerOuter: {
    marginHorizontal: 14,
    marginBottom: 6,
    borderRadius: 20,
    shadowColor: '#060D24',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 8,
  },
  bannerGradient: {
    borderRadius: 20,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderWidth: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  ambientOrbRight: {
    position: 'absolute',
    right: -24,
    top: -26,
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 12,
  },
  ambientOrbLeft: {
    position: 'absolute',
    left: -18,
    bottom: -24,
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  shimmerBeam: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 58,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
  },
  crestOrb: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#F5A623',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 5,
  },
  bannerTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  bannerTitle: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.15,
  },
  bannerSubtitle: {
    fontSize: 10.5,
    color: '#CBD5E1',
    fontWeight: '600',
    marginTop: 1,
  },
  bannerRightCol: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 5,
  },
  celebratePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  celebratePillTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#060D24',
  },
  dismissBtn: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shockwaveRing: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2.5,
  },
  particle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
