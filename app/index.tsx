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

const { width: SW, height: SH } = Dimensions.get('window');

// Local high-res luxury crest logo
const FALLBACK_LOGO = require('../assets/images/logo.png');
const APP_VERSION = Constants?.expoConfig?.version || '1.0.14';

export default function AppIntroScreen() {
  const router = useRouter();

  const [statusText, setStatusText] = useState('Securing Connection...');
  const [adminLogo, setAdminLogo] = useState<string | null>(null);

  // Entrance & ambient 60fps Reanimated values
  const logoScale = useSharedValue(0.68);
  const logoOpacity = useSharedValue(0);
  const logoFloatY = useSharedValue(0);

  const ringScale = useSharedValue(0.92);
  const ringOpacity = useSharedValue(0.3);
  const orbitRotation = useSharedValue(0);
  const counterOrbitRotation = useSharedValue(0);
  const shimmerX = useSharedValue(-150);

  const textOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(22);
  const chipsOpacity = useSharedValue(0);
  const chipsTranslateY = useSharedValue(14);

  const progress = useSharedValue(0);
  const screenOpacity = useSharedValue(1);

  // State refs to coordinate intro finish cleanly
  const sessionCheckDone = useRef(false);
  const targetRoute = useRef<'pin' | 'splash' | 'dashboard' | 'landing'>('splash');
  const timerDone = useRef(false);

  useEffect(() => {
    // 1. Crisp spring entrance for the circular logo medallion
    logoScale.value = withSpring(1, { damping: 13, stiffness: 110 });
    logoOpacity.value = withTiming(1, { duration: 550, easing: Easing.out(Easing.cubic) });

    // Subtle zero-gravity levitation
    logoFloatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
        withTiming(3, { duration: 1800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Metallic light-sheen sweep across logo crest
    shimmerX.value = withDelay(
      350,
      withTiming(190, { duration: 1100, easing: Easing.inOut(Easing.cubic) })
    );

    // Precision orbital halo rings
    orbitRotation.value = withRepeat(
      withTiming(360, { duration: 9000, easing: Easing.linear }),
      -1,
      false
    );
    counterOrbitRotation.value = withRepeat(
      withTiming(-360, { duration: 13000, easing: Easing.linear }),
      -1,
      false
    );

    // Breathing golden halo pulse
    ringScale.value = withRepeat(
      withSequence(
        withTiming(1.14, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.96, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    ringOpacity.value = withRepeat(
      withSequence(
        withTiming(0.65, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.22, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    // Staggered typography & feature pills entrance
    textOpacity.value = withDelay(200, withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }));
    textTranslateY.value = withDelay(180, withSpring(0, { damping: 16, stiffness: 100 }));

    chipsOpacity.value = withDelay(420, withTiming(1, { duration: 600, easing: Easing.out(Easing.quad) }));
    chipsTranslateY.value = withDelay(400, withSpring(0, { damping: 16, stiffness: 100 }));

    // Smooth glowing progress bar fill
    progress.value = withTiming(1, { duration: 1900, easing: Easing.out(Easing.cubic) });

    // Progressive status updates
    const t1 = setTimeout(() => {
      setStatusText('Verifying Credentials...');
    }, 620);

    const t2 = setTimeout(() => {
      setStatusText('Opening Abu Mafhal Sub...');
    }, 1280);

    // 2. Fetch Cached / Cloud Admin Logo
    loadLogoConfig();

    // 3. Perform Fast Authentication Check
    checkUserSession();

    // 4. Guaranteed Intro duration timer (~2050ms for silky smooth cinematic intro)
    const introTimer = setTimeout(() => {
      timerDone.current = true;
      attemptTransition();
    }, 2050);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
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
        let logoUrl = null;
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
    } catch (_) {}
  };

  const checkUserSession = async () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const search = window.location.search || '', hash = window.location.hash || '';
        const hasAuth = (hash && hash.includes('access_token')) || (search && search.includes('code='));
        if (hasAuth) {
          await processOAuthReturn();
        }

        const hasActive = await AsyncStorage.getItem('has_active_session');
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user || hasActive === 'true') {
          targetRoute.current = 'dashboard';
        } else {
          targetRoute.current = 'landing';
        }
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
    } catch (e) {
      console.log('Intro session notice:', e);
      targetRoute.current = 'splash';
    } finally {
      sessionCheckDone.current = true;
      attemptTransition();
    }
  };

  const attemptTransition = () => {
    if (!timerDone.current || !sessionCheckDone.current) return;

    screenOpacity.value = withTiming(0, { duration: 260, easing: Easing.in(Easing.cubic) }, (finished) => {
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

  // Animated styles
  const logoAnimatedStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [
      { scale: logoScale.value },
      { translateY: logoFloatY.value },
    ],
  }));

  const ringAnimatedStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));

  const orbitAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitRotation.value}deg` }],
  }));

  const counterOrbitAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${counterOrbitRotation.value}deg` }],
  }));

  const shimmerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { rotate: '25deg' }],
  }));

  const textAnimatedStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslateY.value }],
  }));

  const chipsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: chipsOpacity.value,
    transform: [{ translateY: chipsTranslateY.value }],
  }));

  const progressAnimatedStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  const screenAnimatedStyle = useAnimatedStyle(() => ({
    opacity: screenOpacity.value,
  }));

  return (
    <Animated.View style={[styles.container, screenAnimatedStyle]}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Deep Luxury Midnight Sapphire Backdrop */}
      <LinearGradient
        colors={['#020617', '#06122A', '#0B1E45', '#030917']}
        locations={[0, 0.32, 0.68, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Ambient Dual Lighting Orbs */}
      <View style={styles.ambientGoldOrb} />
      <View style={styles.ambientBlueOrb} />

      {/* Top Subtle Status Pill */}
      <Animated.View style={[styles.topBrandChip, textAnimatedStyle]}>
        <View style={styles.liveDot} />
        <Text style={styles.topBrandChipText}>NEXT-GEN DIGITAL FINTECH</Text>
      </Animated.View>

      {/* Central Luxury Brand Medallion Showcase */}
      <View style={styles.centerContent}>
        <View style={styles.emblemStage}>
          {/* Outer Breathing Golden Halo */}
          <Animated.View style={[styles.haloOuter, ringAnimatedStyle]} />

          {/* Precision Rotating Orbital Ring with Constellation Nodes */}
          <Animated.View style={[styles.orbitRing, orbitAnimatedStyle]}>
            <View style={styles.orbitNodeGold} />
            <View style={styles.orbitNodeCyan} />
          </Animated.View>

          {/* Counter-Rotating Inner Subtle Tech Ring */}
          <Animated.View style={[styles.innerTechRing, counterOrbitAnimatedStyle]}>
            <View style={styles.innerTechDot} />
          </Animated.View>

          {/* Luxury Circular Gold-Bezel Medallion (Zero White Box Corners!) */}
          <Animated.View style={[styles.medallionShadowWrap, logoAnimatedStyle]}>
            <LinearGradient
              colors={['#FDE68A', '#F5A623', '#B45309', '#FCD34D']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.goldBezel}
            >
              <View style={styles.logoInnerMask}>
                <Image
                  source={adminLogo ? { uri: adminLogo } : FALLBACK_LOGO}
                  style={styles.logoImage}
                  resizeMode="cover"
                />
                {/* Glass Light-Sheen Sweep */}
                <Animated.View style={[styles.shimmerBeam, shimmerAnimatedStyle]} pointerEvents="none">
                  <LinearGradient
                    colors={['transparent', 'rgba(255,255,255,0.42)', 'transparent']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={StyleSheet.absoluteFillObject}
                  />
                </Animated.View>
              </View>
            </LinearGradient>
          </Animated.View>
        </View>

        {/* Modern Split-Tone Brand Typography */}
        <Animated.View style={[styles.brandDetails, textAnimatedStyle]}>
          <View style={styles.titleRow}>
            <Text style={styles.brandTitleWhite}>ABU MAFHAL</Text>
            <LinearGradient
              colors={['#FDE047', '#F5A623']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.subAccentBadge}
            >
              <Text style={styles.subAccentText}>SUB</Text>
            </LinearGradient>
          </View>

          <Text style={styles.mottoText}>TRUST  •  QUALITY  •  VALUE</Text>
        </Animated.View>

        {/* Minimalist Glassmorphic Capability Pills */}
        <Animated.View style={[styles.featureRow, chipsAnimatedStyle]}>
          <View style={styles.featurePill}>
            <Ionicons name="flash" size={12} color="#F5A623" />
            <Text style={styles.featurePillText}>Instant Data</Text>
          </View>
          <View style={styles.featurePill}>
            <Ionicons name="receipt" size={12} color="#38BDF8" />
            <Text style={styles.featurePillText}>Smart Bills</Text>
          </View>
          <View style={styles.featurePill}>
            <Ionicons name="wallet" size={12} color="#34D399" />
            <Text style={styles.featurePillText}>Fast Wallet</Text>
          </View>
        </Animated.View>
      </View>

      {/* Bottom Sleek Progress & Bank-Grade Security Footer */}
      <Animated.View style={[styles.bottomContainer, textAnimatedStyle]}>
        <View style={styles.progressHeader}>
          <Text style={styles.statusText}>{statusText}</Text>
          <Ionicons name="lock-closed" size={11} color="#F5A623" />
        </View>

        {/* Glowing Gradient Progress Track */}
        <View style={styles.progressBarBg}>
          <Animated.View style={[styles.progressBarFillWrap, progressAnimatedStyle]}>
            <LinearGradient
              colors={['#D97706', '#F5A623', '#FDE047']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFillObject}
            />
          </Animated.View>
        </View>

        {/* Bank-Grade Encryption Badge */}
        <View style={styles.securityTag}>
          <Ionicons name="shield-checkmark" size={13} color="#34D399" style={{ marginRight: 6 }} />
          <Text style={styles.securityText}>256-Bit SSL Bank-Grade Security</Text>
        </View>

        <Text style={styles.versionText}>v{APP_VERSION} • Powered by Abu Mafhal Tech</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 36) + 20 : 62,
    paddingBottom: 42,
  },
  ambientGoldOrb: {
    position: 'absolute',
    top: SH * 0.2,
    width: SW * 0.92,
    height: SW * 0.92,
    borderRadius: (SW * 0.92) / 2,
    backgroundColor: 'rgba(245, 166, 35, 0.085)',
    alignSelf: 'center',
  },
  ambientBlueOrb: {
    position: 'absolute',
    bottom: -SW * 0.25,
    right: -SW * 0.2,
    width: SW * 0.85,
    height: SW * 0.85,
    borderRadius: (SW * 0.85) / 2,
    backgroundColor: 'rgba(37, 99, 235, 0.12)',
  },
  topBrandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34D399',
    marginRight: 8,
  },
  topBrandChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#CBD5E1',
    letterSpacing: 1.8,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  emblemStage: {
    width: 210,
    height: 210,
    justifyContent: 'center',
    alignItems: 'center',
  },
  haloOuter: {
    position: 'absolute',
    width: 196,
    height: 196,
    borderRadius: 98,
    backgroundColor: 'rgba(245, 166, 35, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.24)',
  },
  orbitRing: {
    position: 'absolute',
    width: 174,
    height: 174,
    borderRadius: 87,
    borderWidth: 1.25,
    borderColor: 'rgba(245, 166, 35, 0.35)',
    borderStyle: 'dashed',
  },
  orbitNodeGold: {
    position: 'absolute',
    top: -4,
    left: '50%',
    marginLeft: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FDE047',
    shadowColor: '#F5A623',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
    elevation: 6,
  },
  orbitNodeCyan: {
    position: 'absolute',
    bottom: -3,
    left: '50%',
    marginLeft: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38BDF8',
  },
  innerTechRing: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.22)',
  },
  innerTechDot: {
    position: 'absolute',
    right: -3,
    top: '50%',
    marginTop: -3,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F5A623',
  },
  medallionShadowWrap: {
    shadowColor: '#F5A623',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 18,
  },
  goldBezel: {
    width: 136,
    height: 136,
    borderRadius: 68,
    padding: 3.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoInnerMask: {
    width: '100%',
    height: '100%',
    borderRadius: 65,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: '108%',
    height: '108%',
  },
  shimmerBeam: {
    position: 'absolute',
    top: -30,
    bottom: -30,
    width: 44,
  },
  brandDetails: {
    alignItems: 'center',
    marginTop: 22,
    paddingHorizontal: 24,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitleWhite: {
    fontSize: 27,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 2.2,
  },
  subAccentBadge: {
    marginLeft: 8,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  subAccentText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#030917',
    letterSpacing: 1.2,
  },
  mottoText: {
    marginTop: 9,
    fontSize: 11,
    fontWeight: '700',
    color: '#F5A623',
    letterSpacing: 2.4,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    paddingHorizontal: 16,
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
  },
  featurePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E2E8F0',
    letterSpacing: 0.2,
  },
  bottomContainer: {
    width: '84%',
    alignItems: 'center',
  },
  progressHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  statusText: {
    fontSize: 11.5,
    color: '#94A3B8',
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  progressBarBg: {
    width: '100%',
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressBarFillWrap: {
    height: '100%',
    borderRadius: 3,
    overflow: 'hidden',
  },
  securityTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.22)',
    marginBottom: 10,
  },
  securityText: {
    fontSize: 11,
    color: '#D1FAE5',
    fontWeight: '600',
  },
  versionText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
    letterSpacing: 0.3,
  },
});
