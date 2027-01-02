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
  interpolate,
  runOnJS,
} from 'react-native-reanimated';
import { supabase, processOAuthReturn } from '../services/supabase';

const { width: SW, height: SH } = Dimensions.get('window');
const FALLBACK_LOGO = require('../assets/images/logo.png');
const APP_VERSION = Constants?.expoConfig?.version || '1.0.16';

const GOLD_MOTES = [
  { left: SW * 0.14, top: SH * 0.22, size: 4.5 },
  { left: SW * 0.82, top: SH * 0.26, size: 5.5 },
  { left: SW * 0.22, top: SH * 0.62, size: 3.8 },
  { left: SW * 0.78, top: SH * 0.58, size: 4.8 },
  { left: SW * 0.48, top: SH * 0.15, size: 3.5 },
  { left: SW * 0.62, top: SH * 0.72, size: 4.2 },
];

export default function AppIntroScreen() {
  const router = useRouter();
  const [adminLogo, setAdminLogo] = useState<string | null>(null);

  // 3D Perspective & Luxury Motion Shared Values (60fps native UI thread)
  const logoScale = useSharedValue(0.72);
  const logoOpacity = useSharedValue(0);
  const logoTiltY = useSharedValue(28);
  const logoFloatY = useSharedValue(0);
  const haloScale = useSharedValue(0.92);
  const haloOpacity = useSharedValue(0.24);
  const orbitRot = useSharedValue(0);
  const shimmerX = useSharedValue(-160);
  const moteBreath = useSharedValue(0);
  const brandOpacity = useSharedValue(0);
  const brandTranslateY = useSharedValue(20);
  const progress = useSharedValue(0);
  const screenOpacity = useSharedValue(1);

  const sessionCheckDone = useRef(false);
  const targetRoute = useRef<'pin' | 'splash' | 'dashboard' | 'landing'>('splash');
  const timerDone = useRef(false);

  useEffect(() => {
    // 3D Medallion Swivel & Spring Entrance
    logoScale.value = withSpring(1, { damping: 13, stiffness: 105 });
    logoOpacity.value = withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) });
    logoTiltY.value = withSpring(0, { damping: 14, stiffness: 85 });

    // Smooth 3D Zero-Gravity Levitation
    logoFloatY.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(3, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Liquid-Gold Specular Sweep
    shimmerX.value = withDelay(
      280,
      withTiming(210, { duration: 1150, easing: Easing.inOut(Easing.cubic) })
    );

    // Orbital Golden Hairline Ring
    orbitRot.value = withRepeat(
      withTiming(360, { duration: 10500, easing: Easing.linear }),
      -1,
      false
    );

    // Breathing Warm Gold Aura
    haloScale.value = withRepeat(
      withSequence(
        withTiming(1.14, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.95, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0.6, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.18, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Gentle Drifting Gold Dust Motes
    moteBreath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    brandOpacity.value = withDelay(180, withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }));
    brandTranslateY.value = withDelay(160, withSpring(0, { damping: 16, stiffness: 105 }));
    progress.value = withTiming(1, { duration: 1800, easing: Easing.out(Easing.cubic) });

    loadLogoConfig();
    checkUserSession();

    const introTimer = setTimeout(() => {
      timerDone.current = true;
      attemptTransition();
    }, 1900);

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
    transform: [
      { perspective: 900 },
      { scale: logoScale.value },
      { translateY: logoFloatY.value },
      { rotateY: `${logoTiltY.value}deg` },
    ],
  }));

  const groundShadowStyle = useAnimatedStyle(() => {
    const sc = interpolate(logoFloatY.value, [-7, 3], [0.76, 1.05]);
    const op = interpolate(logoFloatY.value, [-7, 3], [0.22, 0.5]);
    return {
      opacity: op * logoOpacity.value,
      transform: [{ scaleX: sc }],
    };
  });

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

  const moteStyle = useAnimatedStyle(() => ({
    opacity: interpolate(moteBreath.value, [0, 1], [0.22, 0.72]),
    transform: [{ translateY: interpolate(moteBreath.value, [0, 1], [0, -10]) }],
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

      {/* Deep Velvet Royal Obsidian-Navy Backdrop */}
      <LinearGradient
        colors={['#020614', '#061336', '#0A1E54', '#020614']}
        locations={[0, 0.35, 0.7, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Soft Warm Gold Ambient Glow */}
      <View pointerEvents="none" style={s.warmGoldGlow} />

      {/* Subtle Floating 24K Gold Dust Motes */}
      {GOLD_MOTES.map((m, idx) => (
        <Animated.View
          key={idx}
          pointerEvents="none"
          style={[
            s.goldMote,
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

      {/* Centered 3D Luxury Medallion Showcase */}
      <View style={s.centerStage}>
        <View style={s.medallionStage}>
          <Animated.View style={[s.breathingHalo, haloStyle]} />

          <Animated.View style={[s.orbitHairline, orbitStyle]}>
            <View style={s.orbitGoldBead} />
          </Animated.View>

          <Animated.View style={[s.medallionShadow, logoStyle]}>
            <LinearGradient
              colors={['#FFFBEB', '#FDE047', '#F5B82E', '#92400E', '#FDE047']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.goldBezel}
            >
              <View style={s.medallionCore}>
                {/* 3D Curved Glass Lens Top Gloss */}
                <LinearGradient
                  colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.0)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  pointerEvents="none"
                  style={s.lensGloss}
                />
                <Image
                  source={adminLogo ? { uri: adminLogo } : FALLBACK_LOGO}
                  style={s.logoImg}
                  resizeMode="contain"
                />
                <Animated.View pointerEvents="none" style={[s.shimmerBeam, shimmerStyle]} />
              </View>
            </LinearGradient>
          </Animated.View>

          {/* Dynamic 3D Ground Reflection Shadow */}
          <Animated.View pointerEvents="none" style={[s.groundShadow, groundShadowStyle]} />
        </View>

        {/* Regal Wordmark */}
        <Animated.View style={[s.brandBlock, brandStyle]}>
          <View style={s.wordmarkRow}>
            <Text style={s.wordmarkMain}>ABU MAFHAL</Text>
            <LinearGradient
              colors={['#FEF08A', '#F5B82E', '#D97706']}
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
    width: Math.min(SW * 0.92, 370),
    height: Math.min(SW * 0.92, 370),
    borderRadius: 200,
    backgroundColor: 'rgba(245, 184, 46, 0.09)',
    top: '25%',
  },
  goldMote: {
    position: 'absolute',
    backgroundColor: '#FDE047',
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  medallionStage: {
    width: 186,
    height: 196,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  breathingHalo: {
    position: 'absolute',
    width: 168,
    height: 168,
    borderRadius: 84,
    backgroundColor: 'rgba(245, 184, 46, 0.14)',
  },
  orbitHairline: {
    position: 'absolute',
    width: 158,
    height: 158,
    borderRadius: 79,
    borderWidth: 1,
    borderColor: 'rgba(245, 184, 46, 0.3)',
    alignItems: 'center',
  },
  orbitGoldBead: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FEF08A',
    marginTop: -3.5,
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 7,
  },
  medallionShadow: {
    width: 124,
    height: 124,
    borderRadius: 62,
    shadowColor: '#F5B82E',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.42,
    shadowRadius: 24,
    elevation: 16,
  },
  goldBezel: {
    width: 124,
    height: 124,
    borderRadius: 62,
    padding: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionCore: {
    width: '100%',
    height: '100%',
    borderRadius: 59,
    backgroundColor: '#050F2B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  lensGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    borderTopLeftRadius: 59,
    borderTopRightRadius: 59,
  },
  logoImg: {
    width: 82,
    height: 82,
  },
  shimmerBeam: {
    position: 'absolute',
    top: -30,
    bottom: -30,
    width: 46,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  groundShadow: {
    position: 'absolute',
    bottom: 6,
    width: 86,
    height: 10,
    borderRadius: 10,
    backgroundColor: '#F5B82E',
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
    fontSize: 26,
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
    width: 28,
    height: 1,
    backgroundColor: 'rgba(245, 184, 46, 0.48)',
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
    maxWidth: 224,
    height: 3.5,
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
