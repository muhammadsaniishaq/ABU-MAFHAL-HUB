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
  Easing,
} from 'react-native-reanimated';
import { supabase, processOAuthReturn } from '../services/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SW } = Dimensions.get('window');

export type LuxuryTheme = 'sapphire' | 'emerald' | 'pearl';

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
    cardBg: string;
    cardBorder: string;
    pillBg: string;
    pillBorder: string;
  }
> = {
  sapphire: {
    name: 'Royal Navy',
    bg: ['#020717', '#07163E', '#030A21'],
    isDark: true,
    title: '#FFFFFF',
    sub: '#CBD5E1',
    gold: '#F5B82E',
    goldBright: '#FDE047',
    cardBg: 'rgba(12, 26, 66, 0.62)',
    cardBorder: 'rgba(245, 184, 46, 0.35)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillBorder: 'rgba(245, 184, 46, 0.3)',
  },
  emerald: {
    name: 'Royal Emerald',
    bg: ['#021412', '#06332B', '#031A17'],
    isDark: true,
    title: '#FFFFFF',
    sub: '#A7F3D0',
    gold: '#F5B82E',
    goldBright: '#FDE047',
    cardBg: 'rgba(6, 51, 43, 0.58)',
    cardBorder: 'rgba(245, 184, 46, 0.38)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillBorder: 'rgba(245, 184, 46, 0.3)',
  },
  pearl: {
    name: 'Ivory Pearl',
    bg: ['#F8FAFC', '#EFF3FA', '#FFFFFF'],
    isDark: false,
    title: '#041036',
    sub: '#475569',
    gold: '#D97706',
    goldBright: '#F5B82E',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(217, 119, 6, 0.28)',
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

  // Smooth 60fps animations
  const floatY = useSharedValue(0);
  const slideX = useSharedValue(0);
  const slideOpacity = useSharedValue(1);
  const slideScale = useSharedValue(1);

  const haptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 2400, easing: Easing.inOut(Easing.sin) })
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

  useEffect(() => {
    slideOpacity.value = 0.2;
    slideX.value = slideDir === 'forward' ? 32 : -32;
    slideScale.value = 0.96;

    slideOpacity.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    slideX.value = withSpring(0, { damping: 18, stiffness: 170 });
    slideScale.value = withSpring(1, { damping: 18, stiffness: 170 });
  }, [pageIdx, slideDir]);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const slideAnimStyle = useAnimatedStyle(() => ({
    opacity: slideOpacity.value,
    transform: [{ translateX: slideX.value }, { scale: slideScale.value }],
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

      {/* Subtle Ambient Gold Aura */}
      <View pointerEvents="none" style={[st.ambientAura, { backgroundColor: T.isDark ? 'rgba(245,184,46,0.08)' : 'rgba(245,184,46,0.12)' }]} />

      {/* 1. CLEAN EXECUTIVE TOP BAR */}
      <View style={[st.topBar, { paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 30 : 48) + 8 }]}>
        <View style={st.brandRow}>
          <View style={[st.miniCrest, { borderColor: T.gold }]}>
            <Image
              source={adminLogoUrl ? { uri: adminLogoUrl } : require('../assets/images/logo.png')}
              style={st.miniLogo}
              resizeMode="contain"
            />
          </View>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Text style={[st.brandName, { color: T.title }]}>ABU MAFHAL</Text>
              <View style={[st.brandSubBadge, { backgroundColor: T.gold }]}>
                <Text style={st.brandSubTxt}>SUB</Text>
              </View>
            </View>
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

      {/* 2. UNCLUTTERED 3D HERO STAGE */}
      <Animated.View style={[st.stageContainer, slideAnimStyle]}>
        <Animated.View style={[st.heroFrame, { backgroundColor: T.cardBg, borderColor: T.cardBorder }, floatStyle]}>
          <Image source={heroSource} style={st.heroImg} resizeMode="contain" />
        </Animated.View>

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

      {/* 3. REFINED BOTTOM NAVIGATION DOCK */}
      <View style={[st.bottomDock, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
        {/* Minimalist Expanding Gold Dots */}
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
                      width: active ? 28 : 8,
                      backgroundColor: active ? T.gold : T.isDark ? 'rgba(255,255,255,0.22)' : 'rgba(4,16,54,0.18)',
                    },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Primary 24K Liquid Gold CTA */}
        <TouchableOpacity onPress={goNext} activeOpacity={0.88} style={st.primaryCtaWrap}>
          <LinearGradient
            colors={['#FDE047', '#F5B82E', '#D97706']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={st.primaryCta}
          >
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

        {/* Clean Secondary Sign In Action */}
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
    width: Math.min(SW * 0.95, 380),
    height: Math.min(SW * 0.95, 380),
    borderRadius: 200,
    top: '18%',
    alignSelf: 'center',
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
  miniCrest: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.6,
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
    letterSpacing: 0.9,
  },
  brandSubBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  brandSubTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#041036',
    letterSpacing: 0.6,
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
  heroFrame: {
    width: Math.min(SW - 52, 320),
    height: Math.min(SW - 72, 286),
    borderRadius: 32,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    marginBottom: 28,
    shadowColor: '#041036',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 10,
  },
  heroImg: {
    width: '100%',
    height: '100%',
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
    width: 18,
    height: 1.5,
    borderRadius: 1,
    opacity: 0.75,
  },
  eyebrowTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 2,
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
    maxWidth: 310,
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
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 8,
  },
  primaryCta: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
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
