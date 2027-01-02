import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Dimensions,
  Platform,
  StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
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
  runOnJS,
} from 'react-native-reanimated';
import { supabase, processOAuthReturn } from '../services/supabase';

const { width: SW } = Dimensions.get('window');
const FALLBACK_LOGO = require('../assets/images/logo.png');
const APP_VERSION = Constants?.expoConfig?.version || '1.0.16';

export default function AppIntroScreen() {
  const router = useRouter();
  const [adminLogo, setAdminLogo] = useState<string | null>(null);

  // Silky 60fps Reanimated values (clean, understated, zero visual clutter)
  const logoScale = useSharedValue(0.82);
  const logoOpacity = useSharedValue(0);
  const logoFloatY = useSharedValue(0);
  const haloScale = useSharedValue(0.95);
  const haloOpacity = useSharedValue(0.25);
  const orbitRot = useSharedValue(0);
  const shimmerX = useSharedValue(-160);
  const brandOpacity = useSharedValue(0);
  const brandTranslateY = useSharedValue(16);
  const progress = useSharedValue(0);
  const screenOpacity = useSharedValue(1);

  const sessionCheckDone = useRef(false);
  const targetRoute = useRef<'pin' | 'splash' | 'dashboard' | 'landing'>('splash');
  const timerDone = useRef(false);

  useEffect(() => {
    logoScale.value = withSpring(1, { damping: 14, stiffness: 115 });
    logoOpacity.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });

    logoFloatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    shimmerX.value = withDelay(
      320,
      withTiming(190, { duration: 1050, easing: Easing.inOut(Easing.cubic) })
    );

    orbitRot.value = withRepeat(
      withTiming(360, { duration: 11000, easing: Easing.linear }),
      -1,
      false
    );

    haloScale.value = withRepeat(
      withSequence(
        withTiming(1.1, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.96, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0.55, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.18, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    brandOpacity.value = withDelay(180, withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }));
    brandTranslateY.value = withDelay(160, withSpring(0, { damping: 16, stiffness: 105 }));
    progress.value = withTiming(1, { duration: 1750, easing: Easing.out(Easing.cubic) });

    loadLogoConfig();
    checkUserSession();

    const introTimer = setTimeout(() => {
      timerDone.current = true;
      attemptTransition();
    }, 1850);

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
        targetRoute.current = session?.user || hasActive === 'true' ? 'dashboard' : 'landing';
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

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }, { translateY: logoFloatY.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitRot.value}deg` }],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { rotate: '25deg' }],
  }));

  const brandStyle = useAnimatedStyle(() => ({
    opacity: brandOpacity.value,
    transform: [{ translateY: brandTranslateY.value }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  const screenStyle = useAnimatedStyle(() => ({
    opacity: screenOpacity.value,
  }));

  return (
    <Animated.View style={[s.root, screenStyle]}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Velvet Midnight Royal Navy Backdrop */}
      <LinearGradient
        colors={['#020614', '#061233', '#0A1C4E', '#020614']}
        locations={[0, 0.35, 0.7, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Single Warm Subtle Gold Ambient Glow */}
      <View pointerEvents="none" style={s.warmGoldGlow} />

      {/* Centered Minimalist Brand Medallion */}
      <View style={s.centerStage}>
        <View style={s.medallionStage}>
          <Animated.View style={[s.breathingHalo, haloStyle]} />

          <Animated.View style={[s.orbitHairline, orbitStyle]}>
            <View style={s.orbitGoldBead} />
          </Animated.View>

          <Animated.View style={[s.medallionShadow, logoStyle]}>
            <LinearGradient
              colors={['#FEF08A', '#F5B82E', '#B45309', '#FDE047']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.goldBezel}
            >
              <View style={s.medallionCore}>
                <Image
                  source={adminLogo ? { uri: adminLogo } : FALLBACK_LOGO}
                  style={s.logoImg}
                  resizeMode="contain"
                />
                <Animated.View pointerEvents="none" style={[s.shimmerBeam, shimmerStyle]} />
              </View>
            </LinearGradient>
          </Animated.View>
        </View>

        {/* Regal Clutter-Free Wordmark */}
        <Animated.View style={[s.brandBlock, brandStyle]}>
          <View style={s.wordmarkRow}>
            <Text style={s.wordmarkMain}>ABU MAFHAL</Text>
            <LinearGradient
              colors={['#FDE047', '#F5B82E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.subPill}
            >
              <Text style={s.subPillTxt}>SUB</Text>
            </LinearGradient>
          </View>

          <View style={s.dividerRow}>
            <View style={s.hairline} />
            <Text style={s.subtitle}>DIGITAL SERVICES</Text>
            <View style={s.hairline} />
          </View>
        </Animated.View>
      </View>

      {/* Quiet Luxury Bottom Progress & Security Footer */}
      <Animated.View style={[s.footer, brandStyle]}>
        <View style={s.progressTrack}>
          <Animated.View style={[s.progressFillWrap, progressStyle]}>
            <LinearGradient
              colors={['#B45309', '#F5B82E', '#FEF08A']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>

        <View style={s.securityRow}>
          <Ionicons name="shield-checkmark" size={12} color="#F5B82E" />
          <Text style={s.securityTxt}>Bank-Grade Encryption  •  v{APP_VERSION}</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#020614',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  warmGoldGlow: {
    position: 'absolute',
    width: Math.min(SW * 0.9, 360),
    height: Math.min(SW * 0.9, 360),
    borderRadius: 200,
    backgroundColor: 'rgba(245, 184, 46, 0.08)',
    top: '26%',
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  medallionStage: {
    width: 176,
    height: 176,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  breathingHalo: {
    position: 'absolute',
    width: 162,
    height: 162,
    borderRadius: 81,
    backgroundColor: 'rgba(245, 184, 46, 0.14)',
  },
  orbitHairline: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 1,
    borderColor: 'rgba(245, 184, 46, 0.28)',
    alignItems: 'center',
  },
  orbitGoldBead: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FDE047',
    marginTop: -3,
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  medallionShadow: {
    width: 118,
    height: 118,
    borderRadius: 59,
    shadowColor: '#F5B82E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 22,
    elevation: 14,
  },
  goldBezel: {
    width: 118,
    height: 118,
    borderRadius: 59,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionCore: {
    width: '100%',
    height: '100%',
    borderRadius: 56,
    backgroundColor: '#050F2B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: {
    width: 78,
    height: 78,
  },
  shimmerBeam: {
    position: 'absolute',
    top: -30,
    bottom: -30,
    width: 42,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  brandBlock: {
    alignItems: 'center',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wordmarkMain: {
    fontSize: 25,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1.8,
  },
  subPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  subPillTxt: {
    fontSize: 12,
    fontWeight: '900',
    color: '#041036',
    letterSpacing: 1,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  hairline: {
    width: 26,
    height: 1,
    backgroundColor: 'rgba(245, 184, 46, 0.45)',
  },
  subtitle: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#CBD5E1',
    letterSpacing: 2.6,
  },
  footer: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 44,
    paddingBottom: Platform.OS === 'ios' ? 46 : 36,
  },
  progressTrack: {
    width: '100%',
    maxWidth: 220,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFillWrap: {
    height: '100%',
    borderRadius: 2,
    overflow: 'hidden',
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  securityTxt: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    letterSpacing: 0.3,
  },
});
