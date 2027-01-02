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
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, processOAuthReturn } from '../services/supabase';
import {
  TopLeftSilkRibbon,
  BottomSilkWave,
  Edition2027Badge,
  Brand2027Header,
  DualMascotHero3D,
  MascotPhoneHero3D,
} from '../components/Splash2027Artwork';

const { width: SW } = Dimensions.get('window');

const SLIDES = [
  {
    key: 'dual_mascot_welcome',
    eyebrow: 'WELCOME TO 2027 EDITION',
    title: 'Your Trusted Digital\nServices Hub',
    subtitle: 'Join thousands of Nigerians enjoying instant Airtime, Data, Bills, Identity & Smart Transfers.',
    fallbackImg: null, // Uses DualMascotHero3D (Male & Female Mascots + Glowing Pedestal + 3D Orbital Ring)
  },
  {
    key: 'mascot_phone_hub',
    eyebrow: 'ALL-IN-ONE SERVICES',
    title: 'Airtime, Data, TV &\nEducation PINs',
    subtitle: 'Top up any network, pay electricity & cable bills, and convert airtime to cash in seconds.',
    fallbackImg: null, // Uses MascotPhoneHero3D (Mascot + 3D Tilted Luxury Smartphone)
  },
  {
    key: 'bank_security',
    eyebrow: 'BANK-GRADE PROTECTION',
    title: 'Protected. Verified.\nAlways Reliable.',
    subtitle: 'Secured with biometric locks, encrypted PIN protection, and instant 24/7 digital delivery.',
    fallbackImg: require('../assets/images/splash_skyline_3d.png'),
  },
];

export default function SplashScreen() {
  const router = useRouter();
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const insets = useSafeAreaInsets();

  const [pageIdx, setPageIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<'forward' | 'backward'>('forward');
  const [isDark, setIsDark] = useState(false);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [customSlideImages, setCustomSlideImages] = useState<(string | null)[]>([null, null, null]);
  const [adminLogoUrl, setAdminLogoUrl] = useState<string | null>(null);

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  const slideX = useSharedValue(0);
  const slideOpacity = useSharedValue(1);
  const slideScale = useSharedValue(1);
  const ctaShimmerX = useSharedValue(-160);
  const floatY = useSharedValue(0);

  const haptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 2300, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 2300, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    ctaShimmerX.value = withRepeat(
      withSequence(
        withDelay(1200, withTiming(380, { duration: 1100, easing: Easing.inOut(Easing.quad) })),
        withDelay(2600, withTiming(-160, { duration: 0 }))
      ),
      -1,
      false
    );

    loadSavedMode();
    loadAdminConfig();
    checkAuthSession();

    const channel = supabase
      .channel('public:app_settings:splash_sync_2027')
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
    const dir = slideDir === 'forward' ? 1 : -1;
    slideOpacity.value = 0.28;
    slideX.value = dir * 32;
    slideScale.value = 0.96;

    slideOpacity.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    slideX.value = withSpring(0, { damping: 18, stiffness: 170 });
    slideScale.value = withSpring(1, { damping: 18, stiffness: 170 });
  }, [pageIdx, slideDir]);

  const slideAnimStyle = useAnimatedStyle(() => ({
    opacity: slideOpacity.value,
    transform: [{ translateX: slideX.value }, { scale: slideScale.value }],
  }));

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const ctaShimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ctaShimmerX.value }, { rotate: '22deg' }],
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

  const loadSavedMode = async () => {
    try {
      const saved = await AsyncStorage.getItem('app_splash_2027_mode');
      if (saved === 'dark') setIsDark(true);
    } catch {}
  };

  const toggleMode = () => {
    haptic();
    const next = !isDark;
    setIsDark(next);
    AsyncStorage.setItem('app_splash_2027_mode', next ? 'dark' : 'light').catch(() => {});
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

  const activeSlide = SLIDES[pageIdx];
  const customUrl = customSlideImages[pageIdx];
  const titleColor = isDark ? '#FFFFFF' : '#051540';
  const subColor = isDark ? '#CBD5E1' : '#475569';
  const pillBg = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(6,26,77,0.06)';
  const pillBorder = isDark ? 'rgba(253,224,71,0.3)' : 'rgba(6,26,77,0.12)';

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
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} translucent backgroundColor="transparent" />

      {/* Pearl White / Optional Royal Navy Studio Backdrop */}
      <LinearGradient
        colors={
          isDark
            ? ['#02081B', '#071845', '#030C26']
            : ['#FFFFFF', '#F6F9FE', '#ECF2FA', '#F8FAFD']
        }
        style={StyleSheet.absoluteFillObject}
      />

      {/* Sweeping Top-Left Royal Navy & 24K Liquid Gold Ribbon */}
      <TopLeftSilkRibbon dark={isDark} />

      {/* Top-Right Controls: 2027 Badge + Theme Switch + Skip */}
      <View
        style={[
          st.topRightBar,
          { top: Math.max(insets.top, Platform.OS === 'android' ? 28 : 44) + 6 },
        ]}
      >
        <TouchableOpacity
          onPress={toggleMode}
          style={[st.iconBtn, { backgroundColor: pillBg, borderColor: pillBorder }]}
          activeOpacity={0.75}
        >
          <Ionicons name={isDark ? 'sunny' : 'moon'} size={14} color={isDark ? '#FDE047' : '#061A4D'} />
        </TouchableOpacity>

        {pageIdx < SLIDES.length - 1 ? (
          <TouchableOpacity
            onPress={handleSignIn}
            style={[st.skipBtn, { backgroundColor: pillBg, borderColor: pillBorder }]}
            activeOpacity={0.75}
          >
            <Text style={[st.skipTxt, { color: titleColor }]}>Skip</Text>
          </TouchableOpacity>
        ) : (
          <Edition2027Badge dark={isDark} />
        )}
      </View>

      {/* Main Content */}
      <View
        style={[
          st.mainContent,
          {
            paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 36 : 52) + 14,
            paddingBottom: Math.max(insets.bottom, 16) + 76,
          },
        ]}
      >
        {/* Crest + Metallic ABU MAFHAL [SUB] Header */}
        <Brand2027Header adminLogo={adminLogoUrl} dark={isDark} compact squircle />

        {/* Dynamic Slide Showcase */}
        <Animated.View style={[st.slideStage, slideAnimStyle]}>
          {pageIdx === 0 && !customUrl ? (
            <DualMascotHero3D dark={isDark} compact />
          ) : pageIdx === 1 && !customUrl ? (
            <MascotPhoneHero3D adminLogo={adminLogoUrl} dark={isDark} compact />
          ) : (
            <Animated.View style={[st.card3DWrap, floatStyle]}>
              <LinearGradient
                colors={['#FEF08A', '#F5B82E', '#B45309', '#FDE047']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={st.cardGoldRim}
              >
                <LinearGradient
                  colors={
                    isDark
                      ? ['rgba(12, 32, 86, 0.9)', 'rgba(4, 14, 42, 0.96)']
                      : ['#FFFFFF', '#F1F5FA']
                  }
                  style={st.cardInner}
                >
                  <Image
                    source={customUrl ? { uri: customUrl } : activeSlide.fallbackImg}
                    style={st.cardHeroImg}
                    resizeMode="contain"
                  />
                </LinearGradient>
              </LinearGradient>
            </Animated.View>
          )}

          {/* Crisp Editorial Copy */}
          <View style={st.copyBlock}>
            <Text style={[st.headline, { color: titleColor }]}>{activeSlide.title}</Text>
            <Text style={[st.subCopy, { color: subColor }]}>{activeSlide.subtitle}</Text>
          </View>
        </Animated.View>

        {/* Bottom Interactive Controls (above Bottom Silk Wave) */}
        <View style={st.controlsBlock}>
          {/* Animated Dots */}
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
                        width: active ? 26 : 8,
                        backgroundColor: active
                          ? '#F5B82E'
                          : isDark
                          ? 'rgba(255,255,255,0.22)'
                          : '#CBD5E1',
                      },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Primary Luxury Royal Navy & 24K Gold CTA */}
          <TouchableOpacity onPress={goNext} activeOpacity={0.88} style={st.ctaOuter}>
            <LinearGradient
              colors={['#FEF08A', '#F5B82E', '#B45309']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={st.ctaGoldBorder}
            >
              <LinearGradient
                colors={isDark ? ['#FEF08A', '#F5B82E', '#D97706'] : ['#061A4D', '#0B2870', '#041136']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={st.ctaBtn}
              >
                <Animated.View pointerEvents="none" style={[st.ctaShimmer, ctaShimmerStyle]} />
                <Text style={[st.ctaTxt, { color: isDark ? '#041036' : '#FEF08A' }]}>
                  {pageIdx < SLIDES.length - 1
                    ? 'Continue'
                    : hasValidSession
                    ? 'Open Dashboard'
                    : 'Create Free Account'}
                </Text>
                <Ionicons name="arrow-forward" size={18} color={isDark ? '#041036' : '#FDE047'} />
              </LinearGradient>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleSignIn} activeOpacity={0.75} style={st.signInRow}>
            <Text style={[st.signInMuted, { color: subColor }]}>Already have an account? </Text>
            <Text style={[st.signInLink, { color: isDark ? '#FDE047' : '#061A4D' }]}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom Sweeping Royal Navy & 24K Liquid Gold Wave */}
      <BottomSilkWave dark={isDark} />
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topRightBar: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 20,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtn: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipTxt: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  mainContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    zIndex: 10,
  },
  slideStage: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card3DWrap: {
    width: Math.min(SW - 64, 276),
    height: Math.min(SW - 104, 224),
    borderRadius: 28,
    marginVertical: 10,
    shadowColor: '#061A4D',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 10,
  },
  cardGoldRim: {
    flex: 1,
    borderRadius: 28,
    padding: 2,
  },
  cardInner: {
    flex: 1,
    borderRadius: 26,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeroImg: {
    width: '100%',
    height: '100%',
  },
  copyBlock: {
    alignItems: 'center',
    paddingHorizontal: 10,
    marginTop: 2,
  },
  headline: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 28,
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  subCopy: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  controlsBlock: {
    width: '100%',
    alignItems: 'center',
    maxWidth: 360,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  ctaOuter: {
    width: '100%',
    borderRadius: 18,
    shadowColor: '#061A4D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 8,
    marginBottom: 10,
  },
  ctaGoldBorder: {
    borderRadius: 18,
    padding: 1.8,
  },
  ctaBtn: {
    height: 52,
    borderRadius: 16.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  ctaShimmer: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 58,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  ctaTxt: {
    fontSize: 15.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  signInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  signInMuted: {
    fontSize: 13,
    fontWeight: '500',
  },
  signInLink: {
    fontSize: 13.5,
    fontWeight: '900',
  },
});
