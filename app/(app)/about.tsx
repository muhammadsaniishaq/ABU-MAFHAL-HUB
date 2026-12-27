import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Linking,
  Image,
  StyleSheet,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { useAppSettings } from '../../hooks/useAppSettings';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

const L = {
  bg: '#F4F7FB',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  navy: '#0A1628',
  navyMid: '#132645',
  gold: '#D4A017',
  goldAmber: '#F59E0B',
  goldDk: '#92400E',
  goldLight: '#FEF3C7',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldDk: '#065F46',
  sky: '#0284C7',
  skyBg: '#E0F2FE',
  violet: '#7C3AED',
  violetBg: '#F3E8FF',
  rose: '#E11D48',
  roseBg: '#FFE4E6',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

const ABOUT_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'shield-checkmark',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'CAC VERIFIED',
    title: 'Protected Wallet Ecosystem',
    desc: 'Abu Mafhal Ltd (RC-8979939) safeguards your funds with bank-grade encryption, OTP fortress security, and instant automated reconciliation.',
  },
  {
    key: 'pass',
    icon: 'ribbon',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'TAP TO FLIP',
    title: '3D Corporate Identity Pass',
    desc: 'View our official brand verification and system status. Tap Credentials on the card to flip it over and copy our CAC registration, email, or website.',
  },
  {
    key: 'connect',
    icon: 'globe',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'OFFICIAL CHANNELS',
    title: 'Verified Community & Links',
    desc: 'Follow our official website, Telegram, Facebook, Instagram, and X channels for instant updates, promos, and announcements.',
    finishLabel: 'Got It!',
  },
];

const copyStringSafely = async (text: string): Promise<boolean> => {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
};

export default function AboutScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;
  const { settings } = useAppSettings();

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@about_hub_spotlight_v1', ABOUT_TOUR_STEPS);

  const appVersion = '1.0.0';
  const rcNumber = 'RC-8979939';
  const officialEmail = settings?.support_email || 'support@abumafhal.com.ng';
  const officialSite = 'https://abumafhal.com.ng';

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data: prof } = await supabase
          .from('profiles')
          .select('balance')
          .eq('id', user.id)
          .maybeSingle();
        if (prof) setWalletBalance(Number(prof.balance || 0));
      } catch {}
    })();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [entranceAnim]);

  const toggleFlipPass = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const next = !isFlipped;
    setIsFlipped(next);
    Animated.spring(flipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 55,
      useNativeDriver: true,
    }).start();
  };

  const frontRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const frontOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [0, 0, 1, 1] });

  const handleCopy = async (key: string, value: string, label: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const ok = await copyStringSafely(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
      showToast(`${label} copied to clipboard!`);
    }
  };

  const handleSocial = (type: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    let url = '';
    switch (type) {
      case 'facebook':
        url = settings?.support_facebook || 'https://facebook.com/abumafhal';
        break;
      case 'twitter':
        url = settings?.support_twitter || 'https://twitter.com/abumafhal0';
        break;
      case 'instagram':
        url = settings?.support_instagram || 'https://instagram.com/abumafhal';
        break;
      case 'telegram':
        url = settings?.support_telegram || 'https://t.me/abumafhal';
        break;
      case 'website':
        url = officialSite;
        break;
    }
    if (url) {
      let target = url.trim();
      if (!target.startsWith('http://') && !target.startsWith('https://')) {
        target = `https://${target}`;
      }
      Linking.openURL(target).catch(() => showToast('Unable to open external link right now.'));
    }
  };

  const logoSource = settings?.app_logo_icon
    ? {
        uri:
          typeof settings.app_logo_icon === 'string'
            ? settings.app_logo_icon
            : settings.app_logo_icon.url,
      }
    : require('../../assets/images/logo-icon.png');

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="About Abu Mafhal"
        badge={rcNumber}
        badgeColor="#4ADE80"
        icon="shield-checkmark"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/profile'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={styles.headerSubBar}>
            <View style={styles.versionChip}>
              <View style={styles.versionDot} />
              <Text style={styles.versionText}>v{appVersion} • Operational</Text>
            </View>

            <View style={styles.headerQuickRow}>
              <TouchableOpacity
                onPress={() => router.push('/(app)/support' as any)}
                activeOpacity={0.85}
                style={styles.headerActionPill}
              >
                <Ionicons name="headset" size={12.5} color="#FDE047" />
                <Text style={styles.headerActionTxt}>Support</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push('/(app)/reviews' as any)}
                activeOpacity={0.85}
                style={styles.headerGoldPill}
              >
                <Ionicons name="star" size={12} color={L.navy} />
                <Text style={styles.headerGoldTxt}>Reviews</Text>
              </TouchableOpacity>
            </View>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          isTabletOrDesktop && styles.desktopScrollContent,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: entranceAnim,
            transform: [
              {
                translateY: entranceAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
          {/* 1. 3D FLIPPABLE METALLIC CORPORATE IDENTITY PASS */}
          <Animated.View
            ref={guide.registerTarget('pass')}
            onLayout={guide.registerLayoutY('pass')}
            style={[styles.passWrapper, guide.getSpotlightAnimStyle('pass')]}
          >
            {/* FRONT FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[
                styles.passFace,
                {
                  opacity: frontOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: frontRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#0A1628', '#152C52', '#0B1B36']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.passGradient}
              >
                <View style={styles.goldOrbTop} />
                <View style={styles.goldOrbBottom} />
                <View style={styles.goldTopHairline} />

                <View style={styles.passTopRow}>
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="checkmark-circle" size={13} color="#4ADE80" />
                    <Text style={styles.verifiedBadgeTxt}>CAC VERIFIED • {rcNumber}</Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipBtn}
                  >
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={styles.flipBtnTxt}>Credentials</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.brandCenterRow}>
                  <View style={styles.logoPlaque3D}>
                    <Image source={logoSource} style={styles.logoImg} resizeMode="contain" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.brandName}>Abu Mafhal Sub</Text>
                    <Text style={styles.brandTagline}>
                      Nigeria's Trusted Flagship Digital Utility & Identity Hub
                    </Text>
                    <View style={styles.brandMetaPill}>
                      <Ionicons name="code-working" size={11} color="#FDE047" />
                      <Text style={styles.brandMetaTxt}>Build v{appVersion} • Cloud Secured</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.metricsStrip}>
                  <View style={styles.metricCell}>
                    <Text style={styles.metricVal}>99.9%</Text>
                    <Text style={styles.metricLbl}>UPTIME SLA</Text>
                  </View>
                  <View style={styles.metricSep} />
                  <View style={styles.metricCell}>
                    <Text style={styles.metricVal}>256-Bit</Text>
                    <Text style={styles.metricLbl}>ENCRYPTION</Text>
                  </View>
                  <View style={styles.metricSep} />
                  <View style={styles.metricCell}>
                    <Text style={[styles.metricVal, { color: '#FDE047' }]}>24/7</Text>
                    <Text style={styles.metricLbl}>LIVE CARE</Text>
                  </View>
                </View>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE: CORPORATE CREDENTIALS & 1-TAP COPY */}
            <Animated.View
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[
                styles.passFace,
                styles.passBackFace,
                {
                  opacity: backOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: backRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#081224', '#162C51', '#0B1A33']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.passGradient, { justifyContent: 'space-between' }]}
              >
                <View style={styles.goldTopHairline} />

                <View style={styles.passTopRow}>
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="business" size={12.5} color="#FDE047" />
                    <Text style={[styles.verifiedBadgeTxt, { color: '#FDE047' }]}>
                      CORPORATE DOSSIER
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipBtn}
                  >
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={styles.flipBtnTxt}>Brand Crest</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => handleCopy('rc', rcNumber, 'CAC RC Number')}
                    activeOpacity={0.82}
                    style={styles.dossierRow}
                  >
                    <View>
                      <Text style={styles.dossierEyebrow}>REGISTERED ENTITY</Text>
                      <Text style={styles.dossierVal}>Abu Mafhal Ltd ({rcNumber})</Text>
                    </View>
                    <Ionicons
                      name={copiedKey === 'rc' ? 'checkmark-circle' : 'copy-outline'}
                      size={16}
                      color={copiedKey === 'rc' ? '#4ADE80' : '#FDE047'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleCopy('email', officialEmail, 'Official Email')}
                    activeOpacity={0.82}
                    style={styles.dossierRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.dossierEyebrow}>OFFICIAL EMAIL</Text>
                      <Text style={styles.dossierVal} numberOfLines={1}>
                        {officialEmail}
                      </Text>
                    </View>
                    <Ionicons
                      name={copiedKey === 'email' ? 'checkmark-circle' : 'copy-outline'}
                      size={16}
                      color={copiedKey === 'email' ? '#4ADE80' : '#FDE047'}
                    />
                  </TouchableOpacity>
                </View>

                <View style={styles.backActionRow}>
                  <TouchableOpacity
                    onPress={() => handleCopy('web', officialSite, 'Website URL')}
                    activeOpacity={0.85}
                    style={styles.backGoldBtn}
                  >
                    <Ionicons
                      name={copiedKey === 'web' ? 'checkmark-circle' : 'link-outline'}
                      size={15}
                      color={L.navy}
                    />
                    <Text style={styles.backGoldBtnTxt}>
                      {copiedKey === 'web' ? 'URL Copied' : 'Copy Website'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleSocial('website')}
                    activeOpacity={0.85}
                    style={styles.backOutlineBtn}
                  >
                    <Ionicons name="open-outline" size={14} color="#FDE68A" />
                    <Text style={styles.backOutlineBtnTxt}>Open Portal</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. WHO WE ARE & OUR MISSION (3D STORY CARD) */}
          <View style={styles.card3D}>
            <View style={styles.storySection}>
              <View style={styles.storyHeader}>
                <View style={[styles.storyIconTile, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                  <Ionicons name="information-circle" size={18} color={L.navy} />
                </View>
                <Text style={styles.storyHeading}>Who We Are</Text>
              </View>
              <Text style={styles.storyBody}>
                Abu Mafhal Hub is Nigeria's premium, most reliable, and affordable digital utility platform. We deliver seamless instant access to cheap Data, Airtime, Cable TV, Electricity bills, NIN/BVN/CAC identity solutions, Virtual Cards, eSIMs, and secure transfers.
              </Text>
            </View>

            <View style={styles.storyDivider} />

            <View style={[styles.storySection, { marginBottom: 14 }]}>
              <View style={styles.storyHeader}>
                <View style={[styles.storyIconTile, { backgroundColor: L.emeraldBg, borderColor: '#A7F3D0' }]}>
                  <Ionicons name="leaf" size={17} color={L.emerald} />
                </View>
                <Text style={styles.storyHeading}>Our Mission</Text>
              </View>
              <Text style={styles.storyBody}>
                To bridge the gap in digital connectivity and financial access by delivering lightning-fast, fortress-secure, and cost-effective VTU & fintech services to millions of Nigerians — empowering individuals and resellers alike.
              </Text>
            </View>

            {/* 3D Trust Pillars Strip */}
            <View style={styles.pillarsRow}>
              {[
                { icon: 'flash' as const, label: 'Instant', sub: 'Auto Delivery', color: L.sky, bg: L.skyBg },
                { icon: 'shield-checkmark' as const, label: 'Secure', sub: 'OTP & 2FA', color: L.emerald, bg: L.emeraldBg },
                { icon: 'headset' as const, label: '24/7 Care', sub: 'AI & Voice', color: L.goldDk, bg: L.goldLight },
              ].map((p) => (
                <View key={p.label} style={styles.pillarCard3D}>
                  <View style={[styles.pillarIconCircle, { backgroundColor: p.bg }]}>
                    <Ionicons name={p.icon} size={17} color={p.color} />
                  </View>
                  <Text style={styles.pillarTitle}>{p.label}</Text>
                  <Text style={styles.pillarSub}>{p.sub}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* 3. ECOSYSTEM QUICK DIRECTORY */}
          <View style={styles.card3D}>
            <Text style={[styles.storyHeading, { marginBottom: 11 }]}>What Powers Abu Mafhal Hub</Text>
            <View style={styles.ecoGrid}>
              {[
                { title: 'Data & Bills', sub: 'MTN • Airtel • PHCN', icon: 'wifi' as const, color: L.sky, bg: L.skyBg, route: '/(app)/data' },
                { title: 'NIN, BVN & CAC', sub: 'Verified Identity Hub', icon: 'finger-print' as const, color: L.emerald, bg: L.emeraldBg, route: '/(app)/nin-services' },
                { title: 'Virtual Cards', sub: 'Global USD & eSIM', icon: 'card' as const, color: L.violet, bg: L.violetBg, route: '/(app)/virtual-cards' },
                { title: 'QR Pay & Vault', sub: 'Zero-Fee Instant Pay', icon: 'qr-code' as const, color: L.goldDk, bg: L.goldLight, route: '/(app)/qr-pay' },
              ].map((item) => (
                <TouchableOpacity
                  key={item.title}
                  onPress={() => router.push(item.route as any)}
                  activeOpacity={0.84}
                  style={styles.ecoTile3D}
                >
                  <View style={[styles.ecoIconBox, { backgroundColor: item.bg }]}>
                    <Ionicons name={item.icon} size={17} color={item.color} />
                  </View>
                  <Text style={styles.ecoTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.ecoSub} numberOfLines={1}>
                    {item.sub}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* 4. CONNECT DIGITALLY (3D COMMUNITY HUB) */}
          <Animated.View
            ref={guide.registerTarget('connect')}
            onLayout={guide.registerLayoutY('connect')}
            style={[styles.card3D, guide.getSpotlightAnimStyle('connect')]}
          >
            <Text style={[styles.storyHeading, { marginBottom: 12 }]}>Connect Digitally</Text>

            {[
              {
                key: 'website',
                title: 'Official Web Portal',
                sub: 'www.abumafhal.com.ng',
                icon: 'globe-outline' as const,
                color: L.navy,
                bg: '#EFF6FF',
              },
              {
                key: 'telegram',
                title: 'Telegram Community',
                sub: 'Live rate updates & instant alerts',
                icon: 'paper-plane' as const,
                color: '#0284C7',
                bg: '#E0F2FE',
              },
              {
                key: 'facebook',
                title: 'Facebook Official Page',
                sub: 'Follow announcements & giveaways',
                icon: 'logo-facebook' as const,
                color: '#1877F2',
                bg: '#DBEAFE',
              },
              {
                key: 'instagram',
                title: 'Instagram',
                sub: '@abumafhal • Visual showcases',
                icon: 'logo-instagram' as const,
                color: '#DB2777',
                bg: '#FCE7F3',
              },
              {
                key: 'twitter',
                title: 'X (Twitter)',
                sub: '@abumafhal0 • Live status feed',
                icon: 'logo-twitter' as const,
                color: '#0F172A',
                bg: '#F1F5F9',
              },
            ].map((ch, idx, arr) => (
              <TouchableOpacity
                key={ch.key}
                onPress={() => handleSocial(ch.key)}
                activeOpacity={0.82}
                style={[styles.socialRow, idx !== arr.length - 1 && styles.socialRowDivider]}
              >
                <View style={[styles.socialIconTile, { backgroundColor: ch.bg }]}>
                  <Ionicons name={ch.icon} size={18} color={ch.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.socialTitle}>{ch.title}</Text>
                  <Text style={styles.socialSub}>{ch.sub}</Text>
                </View>
                <View style={styles.socialArrow}>
                  <Ionicons name="chevron-forward" size={15} color={L.textSecondary} />
                </View>
              </TouchableOpacity>
            ))}
          </Animated.View>

          {/* 5. EXECUTIVE COPYRIGHT PLAQUE */}
          <View style={styles.footerPlaque}>
            <View style={styles.footerHeartHalo}>
              <Ionicons name="heart" size={16} color={L.rose} />
            </View>
            <Text style={styles.footerTitle}>MADE WITH PRIDE IN NIGERIA</Text>
            <Text style={styles.footerCopy}>
              © {new Date().getFullYear()} Abu Mafhal Ltd ({rcNumber}). All rights reserved.
            </Text>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Non-blocking Floating Copy Toast */}
      {toastMsg && (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />
            <Text style={styles.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      {/* Luminous 3D Frosted Light-Glass Spotlight Guide */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 124,
  },
  desktopScrollContent: {
    maxWidth: 680,
    alignSelf: 'center',
    width: '100%',
  },

  // Header subBar
  headerSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  versionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 11,
  },
  versionDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#4ADE80',
  },
  versionText: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '800',
  },
  headerQuickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerActionTxt: {
    color: '#FDE047',
    fontSize: 10.5,
    fontWeight: '800',
  },
  headerGoldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE047',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerGoldTxt: {
    color: L.navy,
    fontSize: 10.5,
    fontWeight: '900',
  },

  // 3D Flippable Pass
  passWrapper: {
    marginBottom: 16,
    minHeight: 242,
    position: 'relative',
  },
  passFace: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 160, 23, 0.48)',
    borderBottomWidth: 5,
    borderBottomColor: '#B4830E',
    backgroundColor: L.navy,
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 9,
    backfaceVisibility: 'hidden',
  },
  passBackFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  passGradient: {
    padding: 18,
    minHeight: 238,
    position: 'relative',
  },
  goldOrbTop: {
    position: 'absolute',
    top: -34,
    right: -28,
    width: 126,
    height: 126,
    borderRadius: 63,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldOrbBottom: {
    position: 'absolute',
    bottom: -44,
    left: -28,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  goldTopHairline: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    backgroundColor: 'rgba(253, 224, 71, 0.55)',
  },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.4)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  verifiedBadgeTxt: {
    color: '#86EFAC',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  flipBtnTxt: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },
  brandCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  logoPlaque3D: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 5,
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  brandTagline: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 15.5,
    marginBottom: 7,
  },
  brandMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  brandMetaTxt: {
    color: '#FDE68A',
    fontSize: 9.5,
    fontWeight: '800',
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricVal: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  metricLbl: {
    color: '#94A3B8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  metricSep: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },

  // Back Face Dossier
  dossierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  dossierEyebrow: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  dossierVal: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    marginTop: 1,
  },
  backActionRow: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 8,
  },
  backGoldBtn: {
    flex: 1,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backGoldBtnTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },
  backOutlineBtn: {
    flex: 1,
    height: 39,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backOutlineBtnTxt: {
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '800',
  },

  // 3D Cards
  card3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 16,
    marginBottom: 15,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  storySection: {
    marginBottom: 4,
  },
  storyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 7,
  },
  storyIconTile: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyHeading: {
    color: L.textPrimary,
    fontSize: 14.5,
    fontWeight: '900',
  },
  storyBody: {
    color: L.textSecondary,
    fontSize: 12,
    lineHeight: 18.5,
    fontWeight: '500',
  },
  storyDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 13,
  },

  // Pillars
  pillarsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pillarCard3D: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  pillarIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  pillarTitle: {
    color: L.textPrimary,
    fontSize: 11.5,
    fontWeight: '900',
  },
  pillarSub: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '700',
    marginTop: 1,
  },

  // Ecosystem Grid
  ecoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  ecoTile3D: {
    width: '48.2%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
    padding: 12,
  },
  ecoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  ecoTitle: {
    color: L.textPrimary,
    fontSize: 12.5,
    fontWeight: '900',
    marginBottom: 2,
  },
  ecoSub: {
    color: L.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },

  // Social Connect Rows
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  socialRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  socialIconTile: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialTitle: {
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '900',
  },
  socialSub: {
    color: L.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  socialArrow: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Footer Plaque
  footerPlaque: {
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  footerHeartHalo: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: L.roseBg,
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  footerTitle: {
    color: L.navy,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 3,
  },
  footerCopy: {
    color: L.textMuted,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },

  // Toast
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 94,
    alignItems: 'center',
    zIndex: 80,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: L.navy,
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    paddingHorizontal: 15,
    paddingVertical: 9.5,
    borderRadius: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
