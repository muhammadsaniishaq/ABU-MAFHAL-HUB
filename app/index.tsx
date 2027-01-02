import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { supabase, processOAuthReturn } from '../services/supabase';
import {
  TopLeftSilkRibbon,
  BottomSilkWave,
  Edition2027Badge,
  Brand2027Header,
  DualMascotHero3D,
  StripedGoldProgressBar,
} from '../components/Splash2027Artwork';

export default function AppIntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [adminLogo, setAdminLogo] = useState<string | null>(null);

  const screenOpacity = useSharedValue(1);
  const progress = useSharedValue(0.12);

  const sessionCheckDone = useRef(false);
  const targetRoute = useRef<'pin' | 'splash' | 'dashboard' | 'landing'>('splash');
  const timerDone = useRef(false);

  useEffect(() => {
    progress.value = withTiming(1, { duration: 1950, easing: Easing.out(Easing.cubic) });

    loadLogoConfig();
    checkUserSession();

    const introTimer = setTimeout(() => {
      timerDone.current = true;
      attemptTransition();
    }, 2050);

    return () => {
      clearTimeout(introTimer);
    };
  }, []);

  const loadLogoConfig = async () => {
    try {
      const cached = await AsyncStorage.getItem('cached_app_logo_url');
      if (cached) setAdminLogo(cached);

      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'app_logo')
        .maybeSingle();

      if (data?.value) {
        let logoUrl: string | null = null;
        if (typeof data.value === 'string') {
          if (data.value.trim().startsWith('{')) {
            try {
              const parsed = JSON.parse(data.value);
              logoUrl = parsed.url || parsed.uri || data.value;
            } catch {
              logoUrl = data.value;
            }
          } else {
            logoUrl = data.value;
          }
        } else if (typeof data.value === 'object' && data.value !== null) {
          logoUrl = (data.value as any).url || (data.value as any).uri || null;
        }

        if (logoUrl && typeof logoUrl === 'string' && logoUrl.startsWith('http')) {
          setAdminLogo(logoUrl);
          await AsyncStorage.setItem('cached_app_logo_url', logoUrl);
        }
      }
    } catch {}
  };

  const checkUserSession = async () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const search = window.location.search || '';
        const hash = window.location.hash || '';
        const hasAuth = (hash && hash.includes('access_token')) || (search && search.includes('code='));
        if (hasAuth) {
          await processOAuthReturn();
        }

        const hasActive = await AsyncStorage.getItem('has_active_session');
        const { data: { session } } = await supabase.auth.getSession();
        targetRoute.current = session?.user || hasActive === 'true' ? 'dashboard' : 'splash';
        sessionCheckDone.current = true;
        attemptTransition();
        return;
      }

      let { data: { session } } = await supabase.auth.getSession();
      const hasActive = await AsyncStorage.getItem('has_active_session');

      if (!session && hasActive === 'true') {
        const refreshed = await supabase.auth.refreshSession().catch(() => ({ data: { session: null }, error: null }));
        if (refreshed?.data?.session) {
          session = refreshed.data.session;
        }
      }

      if (session?.user && hasActive === 'true') {
        await AsyncStorage.removeItem('app_unlocked');
        targetRoute.current = 'pin';
      } else {
        await AsyncStorage.removeItem('has_active_session');
        await AsyncStorage.removeItem('app_unlocked');
        await AsyncStorage.removeItem('saved_user_identifier');
        targetRoute.current = 'splash';
      }
    } catch {
      targetRoute.current = 'splash';
    } finally {
      sessionCheckDone.current = true;
      attemptTransition();
    }
  };

  const attemptTransition = () => {
    if (!timerDone.current || !sessionCheckDone.current) return;

    screenOpacity.value = withTiming(0, { duration: 240, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) {
        runOnJS(navigateNext)();
      }
    });
  };

  const navigateNext = () => {
    const route = targetRoute.current;
    if (route === 'pin') {
      router.replace('/(auth)/pin' as any);
    } else if (route === 'dashboard') {
      router.replace('/dashboard' as any);
    } else if (route === 'landing') {
      if (typeof window !== 'undefined') {
        window.location.replace('/landing.html');
      } else {
        router.replace('/splash' as any);
      }
    } else {
      router.replace('/splash' as any);
    }
  };

  const screenStyle = useAnimatedStyle(() => ({ opacity: screenOpacity.value }));

  return (
    <Animated.View style={[s.root, screenStyle]}>
      <StatusBar barStyle="dark-content" translucent backgroundColor="transparent" />

      {/* Pearl White Studio Backdrop blending smoothly into Royal Navy Twilight Floor */}
      <LinearGradient
        colors={['#FFFFFF', '#F7FAFF', '#EBF1FA', '#162F66', '#041033']}
        locations={[0, 0.44, 0.72, 0.87, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Top-Left Sweeping Royal Navy & 24K Liquid Gold Ribbon */}
      <TopLeftSilkRibbon />

      {/* Top-Right 2027 EDITION Gold Crown & Laurel Badge */}
      <View
        style={[
          s.topRightBadge,
          { top: Math.max(insets.top, Platform.OS === 'android' ? 28 : 44) + 6 },
        ]}
      >
        <Edition2027Badge />
      </View>

      {/* Main Content Stage */}
      <View
        style={[
          s.content,
          {
            paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 36 : 52) + 18,
            paddingBottom: Math.max(insets.bottom, 16) + 76,
          },
        ]}
      >
        {/* Glossy 3D Squircle Crest + Metallic ABU MAFHAL [SUB] + Tagline */}
        <Brand2027Header adminLogo={adminLogo} squircle />

        {/* Centerpiece: Official Male & Female ABU MAFHAL Mascots + Pedestal + 3D Golden Orbital Ring */}
        <View style={s.heroWrap}>
          <DualMascotHero3D />
        </View>

        {/* Bottom Loading Text + 24K Striped Gold Progress Bar */}
        <View style={s.loaderBlock}>
          <Text style={s.loadingTxt}>Loading ABU MAFHAL SUB...</Text>
          <StripedGoldProgressBar progress={progress} />
        </View>
      </View>

      {/* Bottom Sweeping Royal Navy & 24K Liquid Gold Wave */}
      <BottomSilkWave />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topRightBadge: {
    position: 'absolute',
    right: 14,
    zIndex: 10,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    zIndex: 5,
  },
  heroWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderBlock: {
    alignItems: 'center',
    gap: 9,
    marginTop: 2,
  },
  loadingTxt: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(2, 8, 27, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
