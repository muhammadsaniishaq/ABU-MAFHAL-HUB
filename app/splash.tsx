import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
  Platform,
  StatusBar,
  Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  withRepeat,
  withSequence,
  withDelay,
  interpolate,
  Easing,
} from 'react-native-reanimated';
import { supabase, processOAuthReturn } from '../services/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SW, height: SH } = Dimensions.get('window');

export type LuxuryTheme = 'sapphire' | 'emerald' | 'pearl';

const GOLD_MOTES = [
  { left: SW * 0.12, top: SH * 0.19, size: 4.5 },
  { left: SW * 0.85, top: SH * 0.24, size: 5 },
  { left: SW * 0.18, top: SH * 0.56, size: 3.8 },
  { left: SW * 0.82, top: SH * 0.54, size: 4.6 },
  { left: SW * 0.5, top: SH * 0.14, size: 3.5 },
  { left: SW * 0.72, top: SH * 0.68, size: 4 },
];

const THEME_PALETTES: Record<
  LuxuryTheme,
  {
    name: string;
    bg: [string, string, string];
    isDark: boolean;
    title: string;
    sub: string;
    gold: string;
    goldBright: string;
    cardBg: [string, string];
    cardBorder: string;
    pillBg: string;
    pillBorder: string;
  }
> = {
  sapphire: {
    name: 'Royal Navy',
    bg: ['#020717', '#071742', '#030A21'],
    isDark: true,
    title: '#FFFFFF',
    sub: '#CBD5E1',
    gold: '#F5B82E',
    goldBright: '#FDE047',
    cardBg: ['rgba(16, 36, 92, 0.78)', 'rgba(5, 14, 42, 0.92)'],
    cardBorder: 'rgba(253, 224, 71, 0.42)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillBorder: 'rgba(245, 184, 46, 0.32)',
  },
  emerald: {
    name: 'Royal Emerald',
    bg: ['#021412', '#06362E', '#031A17'],
    isDark: true,
    title: '#FFFFFF',
    sub: '#A7F3D0',
    gold: '#F5B82E',
    goldBright: '#FDE047',
    cardBg: ['rgba(10, 68, 56, 0.76)', 'rgba(3, 26, 23, 0.92)'],
    cardBorder: 'rgba(253, 224, 71, 0.42)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillBorder: 'rgba(245, 184, 46, 0.32)',
  },
  pearl: {
    name: 'Ivory Pearl',
    bg: ['#F8FAFC', '#EDF2FA', '#FFFFFF'],
    isDark: false,
    title: '#041036',
    sub: '#475569',
    gold: '#D97706',
    goldBright: '#F5B82E',
    cardBg: ['#FFFFFF', '#F1F5F9'],
    cardBorder: 'rgba(217, 119, 6, 0.32)',
    pillBg: 'rgba(4, 16, 54, 0.06)',
    pillBorder: 'rgba(4, 16, 54, 0.12)',
  },
};

const SLIDES = [
  {
    eyebrow: 'GLOBAL FINTECH',
    title: 'Banking Without\nBoundaries',
    subtitle: 'Instant Nigerian bank transfers, virtual accounts, and seamless digital payments in one refined hub.',
    fallbackImg: require('../assets/images/splash_globe_3d.png'),
  },
  {
    eyebrow: 'ALL-IN-ONE SERVICES',
    title: 'Airtime, Data, Bills\n& Identity',
    subtitle: 'Refill data, settle electricity & cable bills, verify NIN/BVN, and register CAC effortlessly in seconds.',
    fallbackImg: require('../assets/images/splash_hub_phone_3d.png'),
  },
  {
    eyebrow: 'BANK-GRADE TRUST',
    title: 'Protected. Instant.\nAlways Reliable.',
    subtitle: 'Secured with biometric locks, encrypted PIN protection, and real-time transaction receipts.',
    fallbackImg: require('../assets/images/splash_skyline_3d.png'),
  },
];

export default function SplashScreen() {
  const router = useRouter();
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const insets = useSafeAreaInsets();

  const [pageIdx, setPageIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<'forward' | 'backward'>('forward');
  const [theme, setTheme] = useState<LuxuryTheme>('sapphire');
  const [hasValidSession, setHasValidSession] = useState(false);
  const [customSlideImages, setCustomSlideImages] = useState<(string | null)[]>([null, null, null]);
  const [adminLogoUrl, setAdminLogoUrl] = useState<string | null>(null);

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  // 60 FPS True 3D Perspective & Shimmer Shared Values
  const floatY = useSharedValue(0);
  const tilt3D = useSharedValue(0);
  const cardShimmerX = useSharedValue(-220);
  const ctaShimmerX = useSharedValue(-160);
  const moteBreath = useSharedValue(0);
  const slideX = useSharedValue(0);
  const slideRotY = useSharedValue(0);
  const slideOpacity = useSharedValue(1);
  const slideScale = useSharedValue(1);

  const haptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  useEffect(() => {
    // 3D Zero-Gravity Levitation
    floatY.value = withRepeat(
      withSequence(
        withTiming(-10, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 2400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Subtle 3D Spatial Tilt Breathing (-3.5deg <-> +3.5deg)
    tilt3D.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
        withTiming(-1, { duration: 3000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Periodic Liquid-Gold Shimmer Sweep across 3D Hero Card
    cardShimmerX.value = withRepeat(
      withSequence(
        withDelay(900, withTiming(380, { duration: 1350, easing: Easing.inOut(Easing.cubic) })),
        withDelay(2400, withTiming(-220, { duration: 0 }))
      ),
      -1,
      false
    );

    // Periodic Shimmer Sweep across 24K Gold CTA Button
    ctaShimmerX.value = withRepeat(
      withSequence(
        withDelay(1500, withTiming(420, { duration: 1100, easing: Easing.inOut(Easing.quad) })),
        withDelay(2600, withTiming(-160, { duration: 0 }))
      ),
      -1,
      false
    );

    // Ambient Gold Light Motes
    moteBreath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    loadSavedTheme();
    loadAdminConfig();
    checkAuthSession();

    const channel = supabase
      .channel('public:app_settings:splash_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings', filter: 'key=eq.app_splash_slides' },
        (payload) => {
          if (payload?.new && (payload.new as any).value) {
            setCustomSlideImages(extractSlideUrls((payload.new as any).value));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Crisp 3D Perspective Slide Flip-In Transition
  useEffect(() => {
    const dir = slideDir === 'forward' ? 1 : -1;
    slideOpacity.value = 0.25;
    slideX.value = dir * 38;
    slideRotY.value = dir * 12;
    slideScale.value = 0.94;

    slideOpacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    slideX.value = withSpring(0, { damping: 17, stiffness: 165 });
    slideRotY.value = withSpring(0, { damping: 16, stiffness: 140 });
    slideScale.value = withSpring(1, { damping: 17, stiffness: 165 });
  }, [pageIdx, slideDir]);

  const card3DStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 950 },
      { translateY: floatY.value },
      { rotateY: `${tilt3D.value * 4.2}deg` },
      { rotateX: `${tilt3D.value * -2.2}deg` },
    ],
  }));

  const groundShadowStyle = useAnimatedStyle(() => {
    const sc = interpolate(floatY.value, [-10, 2], [0.76, 1.04]);
    const op = interpolate(floatY.value, [-10, 2], [0.16, 0.38]);
    return {
      opacity: op,
      transform: [{ scaleX: sc }],
    };
  });

  const slideAnimStyle = useAnimatedStyle(() => ({
    opacity: slideOpacity.value,
    transform: [
      { perspective: 1000 },
      { translateX: slideX.value },
      { rotateY: `${slideRotY.value}deg` },
      { scale: slideScale.value },
    ],
  }));

  const cardShimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cardShimmerX.value }, { rotate: '22deg' }],
  }));

  const ctaShimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ctaShimmerX.value }, { rotate: '22deg' }],
  }));

  const moteStyle = useAnimatedStyle(() => ({
    opacity: interpolate(moteBreath.value, [0, 1], [0.18, 0.65]),
    transform: [{ translateY: interpolate(moteBreath.value, [0, 1], [0, -10]) }],
  }));

  const isValidSlideUrl = (url: any): string | null => {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith('blob:')) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
      return trimmed;
    }
    return null;
  };

  const extractSlideUrls = (raw: any): (string | null)[] => {
    if (!raw) return [null, null, null];
    let parsed = raw;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch {}
    }
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch {}
    }
    if (!Array.isArray(parsed)) return [null, null, null];
    return [
      isValidSlideUrl(parsed.find((s: any) => s.order === 0)?.url),
      isValidSlideUrl(parsed.find((s: any) => s.order === 1)?.url),
      isValidSlideUrl(parsed.find((s: any) => s.order === 2)?.url),
    ];
  };

  const loadSavedTheme = async () => {
    try {
      const saved = await AsyncStorage.getItem('app_splash_luxury_theme');
      if (saved === 'sapphire' || saved === 'emerald' || saved === 'pearl') {
        setTheme(saved);
      }
    } catch {}
  };

  const cycleTheme = async () => {
    haptic();
    const order: LuxuryTheme[] = ['sapphire', 'emerald', 'pearl'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    AsyncStorage.setItem('app_splash_luxury_theme', next).catch(() => {});
  };

  const loadAdminConfig = async () => {
    try {
      const cached = await AsyncStorage.getItem('cached_splash_slides_v3');
      if (cached) setCustomSlideImages(extractSlideUrls(cached));

      const { data: slidesData } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'app_splash_slides')
        .maybeSingle();

      if (slidesData?.value) {
        setCustomSlideImages(extractSlideUrls(slidesData.value));
        const str = typeof slidesData.value === 'string' ? slidesData.value : JSON.stringify(slidesData.value);
        AsyncStorage.setItem('cached_splash_slides_v3', str).catch(() => {});
      }

      const { data: logoData } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'app_logo')
        .maybeSingle();

      if (logoData?.value) {
        let logoUrl: string | null = null;
        if (typeof logoData.value === 'string') {
          if (logoData.value.trim().startsWith('{')) {
            try {
              const p = JSON.parse(logoData.value);
              logoUrl = p.url || p.uri || logoData.value;
            } catch {
              logoUrl = logoData.value;
            }
          } else {
            logoUrl = logoData.value;
          }
        } else if (typeof logoData.value === 'object' && logoData.value !== null) {
          logoUrl = (logoData.value as any).url || (logoData.value as any).uri || null;
        }
        if (logoUrl && logoUrl.startsWith('http')) setAdminLogoUrl(logoUrl);
      }
    } catch {}
  };

  const checkAuthSession = async () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const search = window.location.search || '';
        const hash = window.location.hash || '';
        if ((hash && hash.includes('access_token')) || (search && search.includes('code='))) {
          await processOAuthReturn();
        }
      }
      const { data: { session } } = await supabase.auth.getSession();
      const hasActive = await AsyncStorage.getItem('has_active_session');
      if (session?.user && hasActive === 'true' && preview !== 'true') {
        setHasValidSession(true);
      }
    } catch {}
  };

  const goNext = () => {
    haptic();
    if (pageIdx < SLIDES.length - 1) {
      setSlideDir('forward');
      setPageIdx((p) => p + 1);
    } else {
      handleGetStarted();
    }
  };

  const goPrev = () => {
    if (pageIdx <= 0) return;
    haptic();
    setSlideDir('backward');
    setPageIdx((p) => p - 1);
  };

  const handleGetStarted = () => {
    haptic();
    if (preview === 'true') {
      router.back();
      return;
    }
    if (hasValidSession) {
      router.replace('/(app)/dashboard' as any);
    } else {
      router.replace('/(auth)/signup' as any);
    }
  };

  const handleSignIn = () => {
    haptic();
    if (preview === 'true') {
      router.back();
      return;
    }
    router.replace('/(auth)/login' as any);
  };

  const T = THEME_PALETTES[theme];
  const activeSlide = SLIDES[pageIdx];
  const heroSource = customSlideImages[pageIdx]
    ? { uri: customSlideImages[pageIdx]! }
    : activeSlide.fallbackImg;

  return (
    <View
      style={st.root}
      onTouchStart={(e) => {
        touchStartX.current = e.nativeEvent.pageX;
        touchStartY.current = e.nativeEvent.pageY;
      }}
      onTouchEnd={(e) => {
        const dx = e.nativeEvent.pageX - touchStartX.current;
        const dy = Math.abs(e.nativeEvent.pageY - touchStartY.current);
        if (Math.abs(dx) > 45 && dy < 70) {
          if (dx < 0 && pageIdx < SLIDES.length - 1) goNext();
          else if (dx > 0 && pageIdx > 0) goPrev();
        }
      }}
    >
      <StatusBar barStyle={T.isDark ? 'light-content' : 'dark-content'} translucent backgroundColor="transparent" />

      <LinearGradient colors={T.bg} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFillObject} />

      {/* Warm Subtle Gold Backlight Aura */}
      <View
        pointerEvents="none"
        style={[
          st.ambientAura,
          { backgroundColor: T.isDark ? 'rgba(245,184,46,0.09)' : 'rgba(245,184,46,0.12)' },
        ]}
      />

      {/* Subtle Floating 24K Gold Bokeh Motes */}
      {T.isDark &&
        GOLD_MOTES.map((m, idx) => (
          <Animated.View
            key={idx}
            pointerEvents="none"
            style={[
              st.goldMote,
              {
                left: m.left,
                top: m.top,
                width: m.size,
                height: m.size,
                borderRadius: m.size / 2,
              },
              moteStyle,
            ]}
          />
        ))}

      {/* 1. CLEAN EXECUTIVE TOP BAR */}
      <View style={[st.topBar, { paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 30 : 48) + 8 }]}>
        <View style={st.brandRow}>
          <LinearGradient colors={['#FEF08A', '#F5B82E', '#B45309']} style={st.miniCrestBezel}>
            <View style={st.miniCrestInner}>
              <Image
                source={adminLogoUrl ? { uri: adminLogoUrl } : require('../assets/images/logo.png')}
                style={st.miniLogo}
                resizeMode="contain"
              />
            </View>
          </LinearGradient>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[st.brandName, { color: T.title }]}>ABU MAFHAL</Text>
            <LinearGradient colors={['#FEF08A', '#F5B82E']} style={st.brandSubBadge}>
              <Text style={st.brandSubTxt}>SUB</Text>
            </LinearGradient>
          </View>
        </View>

        <View style={st.topActions}>
          <TouchableOpacity
            onPress={cycleTheme}
            style={[st.themeBtn, { backgroundColor: T.pillBg, borderColor: T.pillBorder }]}
            activeOpacity={0.75}
          >
            <Ionicons name={T.isDark ? 'moon' : 'sunny'} size={14} color={T.gold} />
          </TouchableOpacity>

          {pageIdx < SLIDES.length - 1 && (
            <TouchableOpacity
              onPress={handleSignIn}
              style={[st.skipBtn, { backgroundColor: T.pillBg, borderColor: T.pillBorder }]}
              activeOpacity={0.75}
            >
              <Text style={[st.skipTxt, { color: T.title }]}>Skip</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 2. TRUE 3D PERSPECTIVE LUXURY HERO STAGE */}
      <Animated.View style={[st.stageContainer, slideAnimStyle]}>
        <View style={st.hero3DCluster}>
          <Animated.View style={[st.heroOuterBevel, card3DStyle]}>
            <LinearGradient
              colors={T.isDark ? ['#FEF08A', '#F5B82E', '#78350F', '#F5B82E'] : ['#FDE047', '#D97706', '#F5B82E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={st.heroGoldRim}
            >
              <LinearGradient
                colors={T.cardBg}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={st.heroGlassCard}
              >
                {/* Top Curved Specular Glass Sheen */}
                <LinearGradient
                  colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  pointerEvents="none"
                  style={st.topGlassGloss}
                />

                {/* Animated Liquid-Gold Shimmer Sweep */}
                <Animated.View pointerEvents="none" style={[st.cardShimmer, cardShimmerStyle]} />

                <Image source={heroSource} style={st.heroImg} resizeMode="contain" />
              </LinearGradient>
            </LinearGradient>
          </Animated.View>

          {/* Dynamic 3D Ground Shadow synced with levitation */}
          <Animated.View
            pointerEvents="none"
            style={[
              st.groundShadow,
              { backgroundColor: T.isDark ? '#F5B82E' : '#041036' },
              groundShadowStyle,
            ]}
          />
        </View>

        {/* Crisp Editorial Copy */}
        <View style={st.copyBlock}>
          <View style={st.eyebrowRow}>
            <View style={[st.eyebrowLine, { backgroundColor: T.gold }]} />
            <Text style={[st.eyebrowTxt, { color: T.gold }]}>{activeSlide.eyebrow}</Text>
            <View style={[st.eyebrowLine, { backgroundColor: T.gold }]} />
          </View>

          <Text style={[st.headline, { color: T.title }]}>{activeSlide.title}</Text>
          <Text style={[st.subCopy, { color: T.sub }]}>{activeSlide.subtitle}</Text>
        </View>
      </Animated.View>

      {/* 3. REFINED BOTTOM DOCK */}
      <View style={[st.bottomDock, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
        <View style={st.dotsRow}>
          {SLIDES.map((_, idx) => {
            const active = idx === pageIdx;
            return (
              <TouchableOpacity
                key={idx}
                onPress={() => {
                  haptic();
                  setSlideDir(idx > pageIdx ? 'forward' : 'backward');
                  setPageIdx(idx);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              >
                <View
                  style={[
                    st.dot,
                    {
                      width: active ? 30 : 8,
                      backgroundColor: active ? T.gold : T.isDark ? 'rgba(255,255,255,0.22)' : 'rgba(4,16,54,0.18)',
                    },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Shimmering 24K Liquid Gold Primary CTA */}
        <TouchableOpacity onPress={goNext} activeOpacity={0.88} style={st.primaryCtaWrap}>
          <LinearGradient
            colors={['#FEF08A', '#F5B82E', '#D97706']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={st.primaryCta}
          >
            <Animated.View pointerEvents="none" style={[st.ctaShimmer, ctaShimmerStyle]} />
            <Text style={st.primaryCtaTxt}>
              {pageIdx < SLIDES.length - 1
                ? 'Continue'
                : hasValidSession
                ? 'Open Dashboard'
                : 'Create Free Account'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color="#041036" />
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleSignIn} activeOpacity={0.75} style={st.secondaryRow}>
          <Text style={[st.secondaryMuted, { color: T.sub }]}>Already have an account? </Text>
          <Text style={[st.secondaryAction, { color: T.gold }]}>Sign In</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
  },
  ambientAura: {
    position: 'absolute',
    width: Math.min(SW * 0.96, 390),
    height: Math.min(SW * 0.96, 390),
    borderRadius: 200,
    top: '16%',
    alignSelf: 'center',
  },
  goldMote: {
    position: 'absolute',
    backgroundColor: '#FDE047',
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniCrestBezel: {
    width: 40,
    height: 40,
    borderRadius: 20,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCrestInner: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
    backgroundColor: '#050F2B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  miniLogo: {
    width: 26,
    height: 26,
  },
  brandName: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1,
  },
  brandSubBadge: {
    paddingHorizontal: 6.5,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  brandSubTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#041036',
    letterSpacing: 0.7,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  themeBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtn: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipTxt: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  stageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  hero3DCluster: {
    alignItems: 'center',
    marginBottom: 24,
  },
  heroOuterBevel: {
    width: Math.min(SW - 56, 316),
    height: Math.min(SW - 76, 282),
    borderRadius: 34,
    shadowColor: '#F5B82E',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
    elevation: 14,
  },
  heroGoldRim: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
    padding: 2,
  },
  heroGlassCard: {
    flex: 1,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    overflow: 'hidden',
  },
  topGlassGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  cardShimmer: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroImg: {
    width: '100%',
    height: '100%',
  },
  groundShadow: {
    width: Math.min(SW * 0.52, 190),
    height: 11,
    borderRadius: 10,
    marginTop: 14,
  },
  copyBlock: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  eyebrowLine: {
    width: 20,
    height: 1.5,
    borderRadius: 1,
    opacity: 0.8,
  },
  eyebrowTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 2.2,
  },
  headline: {
    fontSize: 28,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 35,
    letterSpacing: -0.3,
    marginBottom: 10,
  },
  subCopy: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontWeight: '500',
    maxWidth: 312,
  },
  bottomDock: {
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  dot: {
    height: 7,
    borderRadius: 3.5,
  },
  primaryCtaWrap: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#F5B82E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.36,
    shadowRadius: 18,
    elevation: 10,
  },
  primaryCta: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  ctaShimmer: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 54,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  primaryCtaTxt: {
    fontSize: 15.5,
    fontWeight: '900',
    color: '#041036',
    letterSpacing: 0.3,
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 4,
  },
  secondaryMuted: {
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryAction: {
    fontSize: 13.5,
    fontWeight: '900',
  },
});
