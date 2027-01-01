import { View, Text, TouchableOpacity, ScrollView, Platform, Image, Dimensions, StyleSheet, RefreshControl, FlatList, Linking, Animated, Easing, Modal, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { supabase } from '../../services/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { useAppSettings, formatWhatsAppPhone } from '../../hooks/useAppSettings';
import GlobalAnnouncementModal from '../../components/GlobalAnnouncementModal';
import CelebrationConfetti, { CelebrationSettings, triggerGlobalConfetti } from '../../components/CelebrationConfetti';
import SeasonalGarlandBar from '../../components/SeasonalGarlandBar';
import SeasonalBalanceCardDecor from '../../components/SeasonalBalanceCardDecor';
import DynamicBanners from '../../components/DynamicBanners';
import OfferAlertBanner from '../../components/OfferAlertBanner';
import ScreenErrorBoundary from '../../components/ScreenErrorBoundary';

const { width: W } = Dimensions.get('window');

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
  navy:    '#0d1b3e',
  navyMid: '#142258',
  gold:    '#f5a623',
  goldDk:  '#d4890e',
  white:   '#ffffff',
  bg:      '#f0f2f8',
  text:    '#0d1b3e',
  textSub: '#5a6890',
  indigo:  '#4F46E5',
};

const CACHE_KEY = '@dashboard_data_v2';

let inMemoryServiceCustoms: Record<string, any> = {};
let inMemoryHiddenFeatures: string[] = [];

// Preload immediately from storage
AsyncStorage.getItem('@app_service_customs_cache').then(s => {
  if (s) try { inMemoryServiceCustoms = JSON.parse(s); } catch (_) {}
}).catch(() => {});
AsyncStorage.getItem('@app_hidden_features_cache').then(s => {
  if (s) try { inMemoryHiddenFeatures = JSON.parse(s); } catch (_) {}
}).catch(() => {});

function DashboardContent() {
  const { width, height: winHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = Platform.OS === 'web' && width >= 1024;
  const isTablet = Platform.OS === 'web' && width >= 768 && width < 1024;
  const isWebDesktop = Platform.OS === 'web' && width >= 768;

  const actionItemWidth = isDesktop ? '12%' : isTablet ? '16%' : (width - 32 - 28 - 24) / 4;

  const [userData, setUserData] = useState<{ full_name: string; balance: number; role?: string; avatar_url?: string; kyc_tier?: number; bvn?: string | null } | null>(null);
  const { settings, loading: settingsLoading } = useAppSettings();
  const [showBalance, setShowBalance] = useState(false);

  useEffect(() => {
    (async () => {
      const userHidePref = await AsyncStorage.getItem('hide_balance_by_default');
      if (userHidePref === 'true') {
        setShowBalance(false);
      } else if (!settingsLoading) {
        setShowBalance(!settings?.hide_user_balances);
      }
    })();
  }, [settingsLoading, settings?.hide_user_balances]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dbError, setDbError] = useState<boolean>(false);
  const [showAllActions, setShowAllActions] = useState(false);
  const [featureFlags, setFeatureFlags] = useState<Record<string, any>>({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [primaryAccount, setPrimaryAccount] = useState<{ account_number: string; bank_name: string } | null>(null);
  const [cardUsdBalance, setCardUsdBalance] = useState<number>(0);
  const [cryptoUsdBalance, setCryptoUsdBalance] = useState<number>(0);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const cardShimmer = useRef(new Animated.Value(-1)).current;

  // ── Interactive 3D Frosted-Glass Pixel-Exact Spotlight Coachmark Engine (10 Complete Steps) ──
  type TourKey = 'call' | 'bell' | 'wallet' | 'funding' | 'actions' | 'telecom' | 'rewards' | 'transactions' | 'bills' | 'bottomBar';
  type SpotRect = { x: number; y: number; width: number; height: number };
  const [showTour, setShowTour] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
  const [tooltipHeight, setTooltipHeight] = useState<number>(232);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const scrollOffsetRef = useRef<number>(0);
  const targetRefs = useRef<Partial<Record<TourKey, any>>>({});
  const sectionYRef = useRef<Record<string, number>>({
    call: 0,
    bell: 0,
    wallet: 0,
    funding: 0,
    actions: 260,
    telecom: 520,
    rewards: 740,
    transactions: 960,
    bills: 1180,
    bottomBar: 0,
  });

  // Smooth spring animations: target zoom, gliding spotlight frame, radar pulse burst, specular glass glint & card entrance
  const spotlightScale = useRef(new Animated.Value(1)).current;
  const spotX = useRef(new Animated.Value(16)).current;
  const spotY = useRef(new Animated.Value(60)).current;
  const spotW = useRef(new Animated.Value(120)).current;
  const spotH = useRef(new Animated.Value(60)).current;
  const radarScale = useRef(new Animated.Value(1)).current;
  const radarOpacity = useRef(new Animated.Value(0)).current;
  const tooltipSlide = useRef(new Animated.Value(22)).current;
  const tooltipScale = useRef(new Animated.Value(0.92)).current;
  const tooltipFade = useRef(new Animated.Value(0)).current;
  const glintAnim = useRef(new Animated.Value(-140)).current;
  const arrowBounce = useRef(new Animated.Value(0)).current;
  const staticOne = useRef(new Animated.Value(1)).current;
  const hasMeasuredOnceRef = useRef(false);

  const DASHBOARD_TOUR_STEPS = useMemo(() => {
    const allSteps: Array<{
      key: TourKey;
      icon: any;
      accent: [string, string];
      accentColor: string;
      tag: string;
      title: string;
      desc: string;
      isCircular?: boolean;
    }> = [
      ...(!isWebDesktop
        ? [
            {
              key: 'call' as TourKey,
              icon: 'call',
              accent: ['#22C55E', '#15803D'] as [string, string],
              accentColor: '#16A34A',
              tag: 'LIVE SUPPORT',
              title: '24/7 Direct Voice Call',
              desc: 'Tap this green Call button anytime to speak directly with our live support team for fast help on any order.',
              isCircular: true,
            },
            {
              key: 'bell' as TourKey,
              icon: 'notifications',
              accent: ['#6366F1', '#4338CA'] as [string, string],
              accentColor: '#4F46E5',
              tag: 'ALERTS HUB',
              title: 'Live Notification Bell',
              desc: 'Get real-time deposit alerts, login security notices, special promos, and instant order receipts here.',
              isCircular: true,
            },
          ]
        : []),
      {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#F5A623', '#D4890E'],
        accentColor: '#D97706',
        tag: 'MULTI-WALLET',
        title: '3D Wallet & Account Copy',
        desc: 'Check your Naira, USD Virtual Card & Crypto balances here. Tap your Account Number to copy in 1 click, or tap the eye icon for privacy.',
      },
      {
        key: 'funding',
        icon: 'flash',
        accent: ['#0EA5E9', '#0369A1'],
        accentColor: '#0284C7',
        tag: 'INSTANT FUNDING',
        title: 'Fund Wallet & WA Bot',
        desc: 'Tap Fund Wallet to top up instantly via Bank Transfer or Card, or launch our 24/7 automated WhatsApp Bot with one tap.',
      },
      {
        key: 'actions',
        icon: 'apps',
        accent: ['#8B5CF6', '#6D28D9'],
        accentColor: '#7C3AED',
        tag: 'SERVICES HUB',
        title: 'Quick Services & Shortcuts',
        desc: 'Buy Data, Airtime, Recharge PINs, Transfer, Pay Bills, NIN/BVN & more in 1 tap. Tap "Edit Actions" anytime to pin your favorites.',
      },
      {
        key: 'telecom',
        icon: 'hardware-chip',
        accent: ['#EF4444', '#B91C1C'],
        accentColor: '#DC2626',
        tag: 'TELECOM DECK',
        title: 'Telecom & SIM Hub',
        desc: 'Order Kirani SIM cards, high-speed 4G/5G Data bundles, and instant Airtime recharge from one dedicated hub.',
      },
      {
        key: 'rewards',
        icon: 'gift',
        accent: ['#F59E0B', '#B45309'],
        accentColor: '#D97706',
        tag: 'CASH BONUSES',
        title: 'Refer Friends & Earn Cash',
        desc: 'Share your referral link and earn instant cash bonuses automatically every time your invited friends transact.',
      },
      {
        key: 'transactions',
        icon: 'receipt',
        accent: ['#10B981', '#047857'],
        accentColor: '#059669',
        tag: 'LIVE LEDGER',
        title: 'Recent Transactions',
        desc: 'Monitor every deposit, purchase, and auto-refund live. Tap "See All" anytime to download or share official receipts.',
      },
      {
        key: 'bills',
        icon: 'bulb',
        accent: ['#EA580C', '#C2410C'],
        accentColor: '#EA580C',
        tag: 'UTILITY BILLS',
        title: 'Electricity & Cable TV',
        desc: 'Pay PHCN prepaid/postpaid meters and renew DStv, GOtv, StarTimes & Spectranet subscriptions in seconds.',
      },
      {
        key: 'bottomBar',
        icon: 'compass',
        accent: ['#0D1B3E', '#2563EB'],
        accentColor: '#2563EB',
        tag: isWebDesktop ? 'NAVIGATION MENU' : 'BOTTOM BAR',
        title: isWebDesktop ? 'Quick Navigation Sidebar' : 'Bottom Navigation Bar',
        desc: 'Switch effortlessly between Home, Wallet funding, instant QR Pay scanner, full History, and your Profile & Security Hub.',
      },
    ];
    return allSteps;
  }, [isWebDesktop]);

  const measureTarget = useCallback(
    (key: TourKey, isCircular?: boolean): Promise<SpotRect | null> => {
      return new Promise((resolve) => {
        if (key === 'bottomBar') {
          if (isWebDesktop) {
            resolve({ x: 14, y: 84, width: 220, height: Math.min(440, Math.max(240, winHeight - 140)) });
          } else {
            const barH = 64;
            const barBottomOffset = insets.bottom > 0 ? insets.bottom + (Platform.OS === 'android' ? 10 : 6) : (Platform.OS === 'ios' ? 20 : 14);
            resolve({
              x: 12,
              y: Math.max(80, winHeight - barBottomOffset - barH - 2),
              width: Math.max(200, width - 24),
              height: barH + 4,
            });
          }
          return;
        }

        const node = targetRefs.current[key];
        if (!node) {
          resolve(null);
          return;
        }

        const pad = isCircular ? 7 : 6;
        const clampRect = (rx: number, ry: number, rw: number, rh: number): SpotRect | null => {
          if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 4 || rh <= 4) return null;
          const x = Math.max(4, Math.min(width - 28, rx - pad));
          const visibleTop = Math.max(4, Math.min(winHeight - 36, ry - pad));
          const visibleBottom = Math.min(winHeight - 4, ry + rh + pad);
          const w = Math.min(width - x - 4, rw + pad * 2);
          const rawH = Math.max(28, visibleBottom - visibleTop);
          // Cap height so tall sections (like Quick Actions) still leave generous room for the glass card below
          const h = Math.min(rawH, Math.round(winHeight * 0.48));
          return { x, y: visibleTop, width: Math.max(24, w), height: Math.max(24, h) };
        };

        // 1. Fast pixel-exact DOM measurement on Web
        if (Platform.OS === 'web') {
          try {
            const domNode = node.getBoundingClientRect ? node : (node._nativeTag || node.getNode?.());
            if (domNode && typeof domNode.getBoundingClientRect === 'function') {
              const r = domNode.getBoundingClientRect();
              const clamped = clampRect(r.left, r.top, r.width, r.height);
              if (clamped) {
                resolve(clamped);
                return;
              }
            }
          } catch (_) {}
        }

        // 2. Native & RN Web measureInWindow
        if (typeof node.measureInWindow === 'function') {
          try {
            node.measureInWindow((x: number, y: number, w: number, h: number) => {
              resolve(clampRect(x, y, w, h));
            });
            return;
          } catch (_) {}
        }

        resolve(null);
      });
    },
    [isWebDesktop, winHeight, width, insets.bottom]
  );

  useEffect(() => {
    AsyncStorage.getItem('@dashboard_spotlight_tour_v3')
      .then((val) => {
        if (!val) {
          setTimeout(() => setShowTour(true), 900);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!showTour) {
      spotlightScale.setValue(1);
      hasMeasuredOnceRef.current = false;
      setSpotRect(null);
      return;
    }

    let cancelled = false;
    const safeIdx = Math.min(tourStep, Math.max(0, DASHBOARD_TOUR_STEPS.length - 1));
    const activeStep = DASHBOARD_TOUR_STEPS[safeIdx];
    const activeKey = activeStep?.key;
    const isIconSpot = Boolean(activeStep?.isCircular);

    // 1. Scroll smoothly so the target lands cleanly in the upper viewport (with live delta precision!)
    const isTopItem = activeKey === 'call' || activeKey === 'bell' || activeKey === 'wallet' || activeKey === 'funding' || activeKey === 'bottomBar';
    const scrollTargetIntoUpperView = async () => {
      if (isTopItem) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (!activeKey) return;
      const desiredTop = Math.max(insets.top, 12) + 42;
      const preMeasured = await measureTarget(activeKey, isIconSpot);
      if (preMeasured) {
        const nextY = Math.max(0, scrollOffsetRef.current + (preMeasured.y - desiredTop));
        scrollViewRef.current?.scrollTo({ y: nextY, animated: true });
      } else if (sectionYRef.current[activeKey] !== undefined) {
        const fallbackY = Math.max(0, sectionYRef.current[activeKey] - desiredTop);
        scrollViewRef.current?.scrollTo({ y: fallbackY, animated: true });
      }
    };
    scrollTargetIntoUpperView();

    const runStepLockAndAnimate = async () => {
      if (cancelled || !activeKey) return;
      const measured = await measureTarget(activeKey, isIconSpot);
      if (cancelled) return;

      if (measured) {
        setSpotRect(measured);
        if (!hasMeasuredOnceRef.current) {
          hasMeasuredOnceRef.current = true;
          spotX.setValue(measured.x);
          spotY.setValue(measured.y);
          spotW.setValue(measured.width);
          spotH.setValue(measured.height);
        } else {
          // Smooth gliding spotlight frame directly from previous element to new element!
          Animated.parallel([
            Animated.spring(spotX, { toValue: measured.x, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotY, { toValue: measured.y, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotW, { toValue: measured.width, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotH, { toValue: measured.height, friction: 8, tension: 72, useNativeDriver: false }),
          ]).start();
        }
      }

      // Pop-out target zoom + 3D Glass card spring entrance + Specular Glint Sweep + 3-Wave Radar Pulse Burst
      // Note: Keep tooltipFade >= 0.9 so the card can NEVER stay invisible if user taps quickly!
      spotlightScale.setValue(0.95);
      tooltipSlide.setValue(14);
      tooltipScale.setValue(0.95);
      tooltipFade.setValue(0.9);
      glintAnim.setValue(-140);
      arrowBounce.setValue(0);

      Animated.parallel([
        Animated.spring(spotlightScale, {
          toValue: isIconSpot ? 1.15 : 1.025,
          friction: 5.5,
          tension: 82,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.spring(tooltipSlide, {
          toValue: 0,
          friction: 7,
          tension: 80,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.spring(tooltipScale, {
          toValue: 1,
          friction: 6.5,
          tension: 80,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(tooltipFade, {
          toValue: 1,
          duration: 240,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(glintAnim, {
          toValue: 480,
          duration: 780,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        // 3 gentle animated radar pulse ripples radiating around the exact target!
        Animated.sequence([
          ...[0, 1, 2].map(() =>
            Animated.sequence([
              Animated.parallel([
                Animated.timing(radarScale, { toValue: 1.01, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0.75, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
              ]),
              Animated.parallel([
                Animated.timing(radarScale, { toValue: isIconSpot ? 1.55 : 1.08, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
              ]),
            ])
          ),
        ]),
        // 3 crisp pointer arrow nudges directly toward the highlighted element!
        Animated.sequence([
          ...[0, 1, 2].map(() =>
            Animated.sequence([
              Animated.timing(arrowBounce, { toValue: -5, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
              Animated.timing(arrowBounce, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
            ])
          ),
        ]),
      ]).start();
    };

    const delayMs = isTopItem ? 90 : 320;
    const t1 = setTimeout(runStepLockAndAnimate, delayMs);
    // Re-verify exact rect after smooth scroll fully finishes on slower devices
    const t2 = !isTopItem ? setTimeout(async () => {
      if (cancelled || !activeKey) return;
      const recheck = await measureTarget(activeKey, isIconSpot);
      if (cancelled || !recheck) return;
      setSpotRect(recheck);
      Animated.parallel([
        Animated.spring(spotX, { toValue: recheck.x, friction: 9, tension: 80, useNativeDriver: false }),
        Animated.spring(spotY, { toValue: recheck.y, friction: 9, tension: 80, useNativeDriver: false }),
        Animated.spring(spotW, { toValue: recheck.width, friction: 9, tension: 80, useNativeDriver: false }),
        Animated.spring(spotH, { toValue: recheck.height, friction: 9, tension: 80, useNativeDriver: false }),
      ]).start();
    }, 620) : null;

    return () => {
      cancelled = true;
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [showTour, tourStep, DASHBOARD_TOUR_STEPS, measureTarget, winHeight, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

  const closeTour = () => {
    setShowTour(false);
    setSpotRect(null);
    hasMeasuredOnceRef.current = false;
    spotlightScale.setValue(1);
    AsyncStorage.setItem('@dashboard_spotlight_tour_v3', '1').catch(() => {});
  };

  const getSpotlightStyle = (key: TourKey, isCircular = false) => {
    if (!showTour) return { transform: [{ scale: staticOne }] } as any;
    const currentStepObj = DASHBOARD_TOUR_STEPS[Math.min(tourStep, DASHBOARD_TOUR_STEPS.length - 1)];
    const activeKey = currentStepObj?.key;
    const isCurrent = activeKey === key;

    if (isCurrent) {
      return {
        transform: [{ scale: spotlightScale }],
        borderRadius: isCircular ? 999 : 20,
        zIndex: 45,
      } as any;
    }
    return { transform: [{ scale: staticOne }] } as any;
  };

  const copyToClipboard = async (value: string) => {
    const text = String(value || '').trim();
    if (!text) return false;
    try {
      await Clipboard.setStringAsync(text);
      return true;
    } catch (_) {}
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.focus();
        el.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(el);
        return ok;
      } catch (_) {}
    }
    return false;
  };

  useEffect(() => {
    // Run continuous GPU shimmer only on native; avoid 60fps JS loop lag on mobile web
    if (Platform.OS === 'web') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(cardShimmer, { toValue: 1.5, duration: 2600, useNativeDriver: true }),
        Animated.delay(2200),
        Animated.timing(cardShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [cardShimmer]);

  const [activePartners, setActivePartners] = useState<any[]>([]);
  const [serviceCustoms, setServiceCustoms] = useState<Record<string, any>>(inMemoryServiceCustoms);
  const [hiddenFeatures, setHiddenFeatures] = useState<string[]>(inMemoryHiddenFeatures);
  const [celebrationSettings, setCelebrationSettings] = useState<CelebrationSettings | null>(null);
  const [telecomBannerConfig, setTelecomBannerConfig] = useState<{ is_visible?: boolean; banners?: any[] } | null>(null);
  const [telecomSlideIdx, setTelecomSlideIdx] = useState(0);
  const [waBotNumber, setWaBotNumber] = useState('2349065645747');

  // Auto-cycle telecom slides if multiple exist
  useEffect(() => {
    const customSlides = (telecomBannerConfig?.banners || []).filter((b: any) => b.is_active !== false);
    if (customSlides.length <= 1) return;
    const interval = setInterval(() => {
      setTelecomSlideIdx((prev) => (prev + 1) % customSlides.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [telecomBannerConfig]);

  const partnerAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 1000,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (activePartners.length > 0) {
      const totalWidth = activePartners.length * 100;
      const loop = Animated.loop(
        Animated.timing(partnerAnim, {
          toValue: -totalWidth,
          duration: Math.max(10000, activePartners.length * 5000),
          useNativeDriver: true,
          easing: Easing.linear,
        })
      );
      loop.start();
      return () => loop.stop();
    }
  }, [activePartners.length]);
  
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    loadCachedData().then(() => { loadAllData(); });
    const channel = supabase.channel('dashboard-notifications')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, 
        () => setUnreadCount(prev => prev + 1))
      .subscribe();

    const settingsChannel = supabase.channel('dashboard-settings-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (payload: any) => {
        if (payload.new?.key === 'dashboard_service_customizations') {
          try {
            const parsed = typeof payload.new.value === 'string' ? JSON.parse(payload.new.value) : payload.new.value;
            if (parsed && typeof parsed === 'object') {
              setServiceCustoms(parsed);
              saveCache({ serviceCustoms: parsed });
            }
          } catch (e) {}
        }
        if (payload.new?.key === 'hidden_features') {
          try {
            const parsed = typeof payload.new.value === 'string' ? JSON.parse(payload.new.value) : payload.new.value;
            if (parsed) {
              setHiddenFeatures(parsed);
              saveCache({ hiddenFeatures: parsed });
            }
          } catch (e) {}
        }
        if (payload.new?.key === 'celebration_event_settings') {
          try {
            const parsed = typeof payload.new.value === 'string' ? JSON.parse(payload.new.value) : payload.new.value;
            if (parsed) {
              setCelebrationSettings(parsed);
              saveCache({ celebrationSettings: parsed });
            }
          } catch (e) {}
        }
      })
      .subscribe();

    let profileChannel: any = null;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        profileChannel = supabase.channel(`dashboard-profile-${user.id}`)
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` }, (payload: any) => {
            if (payload.new) {
              setUserData(prev => prev ? { ...prev, ...payload.new } : payload.new);
              saveCache({ userData: payload.new });
            }
          })
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` }, (payload: any) => {
            if (payload.new) {
              setTransactions(prev => [payload.new, ...prev.filter(t => t.id !== payload.new.id).slice(0, 7)]);
            }
          })
          .subscribe();
      }
    });

    return () => { 
      supabase.removeChannel(channel); 
      supabase.removeChannel(settingsChannel);
      if (profileChannel) supabase.removeChannel(profileChannel);
    };
  }, []);

  const loadCachedData = async () => {
    try {
      const [storedCustoms, storedHidden, cachedStr] = await Promise.all([
        AsyncStorage.getItem('@app_service_customs_cache'),
        AsyncStorage.getItem('@app_hidden_features_cache'),
        AsyncStorage.getItem(CACHE_KEY),
      ]);

      if (storedCustoms) {
        try {
          const parsedCustoms = JSON.parse(storedCustoms);
          if (parsedCustoms && typeof parsedCustoms === 'object') {
            inMemoryServiceCustoms = parsedCustoms;
            setServiceCustoms(parsedCustoms);
          }
        } catch (_) {}
      }

      if (storedHidden) {
        try {
          const parsedHidden = JSON.parse(storedHidden);
          if (Array.isArray(parsedHidden)) {
            inMemoryHiddenFeatures = parsedHidden;
            setHiddenFeatures(parsedHidden);
          }
        } catch (_) {}
      }

      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (cached && typeof cached === 'object') {
          if (cached.userData && typeof cached.userData === 'object') setUserData(cached.userData);
          if (Array.isArray(cached.transactions)) setTransactions(cached.transactions);
          if (cached.featureFlags && typeof cached.featureFlags === 'object') setFeatureFlags(cached.featureFlags);
          if (cached.serviceCustoms && typeof cached.serviceCustoms === 'object' && !Array.isArray(cached.serviceCustoms) && Object.keys(inMemoryServiceCustoms).length === 0) {
            setServiceCustoms(cached.serviceCustoms);
          }
          if (Array.isArray(cached.hiddenFeatures) && inMemoryHiddenFeatures.length === 0) {
            setHiddenFeatures(cached.hiddenFeatures);
          }
          if (typeof cached.logoUrl === 'string') setLogoUrl(cached.logoUrl);
          if (typeof cached.unreadCount === 'number') setUnreadCount(cached.unreadCount);
          if (Array.isArray(cached.activePartners)) setActivePartners(cached.activePartners);
          if (cached.celebrationSettings && typeof cached.celebrationSettings === 'object') setCelebrationSettings(cached.celebrationSettings);
          if (cached.telecomBannerConfig && typeof cached.telecomBannerConfig === 'object') setTelecomBannerConfig(cached.telecomBannerConfig);
          if (cached.primaryAccount && typeof cached.primaryAccount === 'object' && cached.primaryAccount.account_number) {
            setPrimaryAccount({
              account_number: String(cached.primaryAccount.account_number),
              bank_name: String(cached.primaryAccount.bank_name || 'Bank'),
            });
          }
          if (Number.isFinite(Number(cached.cardUsdBalance))) setCardUsdBalance(Number(cached.cardUsdBalance));
          if (Number.isFinite(Number(cached.cryptoUsdBalance))) setCryptoUsdBalance(Number(cached.cryptoUsdBalance));
        }
      }
    } catch (e) {
      console.warn("Cache read error:", e);
    } finally {
      setLoading(false);
    }
  };

  const saveCache = async (data: any) => {
    try {
      if (data.serviceCustoms) {
        inMemoryServiceCustoms = data.serviceCustoms;
        AsyncStorage.setItem('@app_service_customs_cache', JSON.stringify(data.serviceCustoms)).catch(() => {});
      }
      if (data.hiddenFeatures) {
        inMemoryHiddenFeatures = data.hiddenFeatures;
        AsyncStorage.setItem('@app_hidden_features_cache', JSON.stringify(data.hiddenFeatures)).catch(() => {});
      }
      const currentCacheStr = await AsyncStorage.getItem(CACHE_KEY);
      const currentCache = currentCacheStr ? JSON.parse(currentCacheStr) : {};
      const newCache = { ...currentCache, ...data, updatedAt: Date.now() };
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(newCache));
    } catch (e) {
      console.warn("Cache write error:", e);
    }
  };

  const loadAllData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await Promise.all([
        fetchUserData(user),
        fetchTransactions(user.id),
        fetchFeatureFlags(),
        fetchAppSettings(),
        fetchUnreadCount(user.id),
        fetchActivePartners()
      ]);
    } catch (error) {
      console.error("Error loading dashboard data:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => { setRefreshing(true); loadAllData(); }, []);

  const fetchUnreadCount = async (userId: string) => {
    try {
      const { count } = await supabase.from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId).eq('is_read', false);
      if (count !== null) { setUnreadCount(count); saveCache({ unreadCount: count }); }
    } catch (e) { console.warn("Error fetching unread count", e); }
  };

  const fetchActivePartners = async () => {
    try {
      const { data } = await supabase.from('partners').select('*').eq('is_active', true).order('sort_order', { ascending: true });
      if (data) { setActivePartners(data); saveCache({ activePartners: data }); }
    } catch (e) { console.warn("Error fetching partners", e); }
  };

  const fetchAppSettings = async () => {
    try {
      const { data } = await supabase.from('app_settings').select('key, value').in('key', [
        'app_logo', 'hidden_features', 'company_name', 'dashboard_service_customizations', 'celebration_event_settings', 'telecom_hub_banner_config', 'whatsapp_bot_number', 'WHATSAPP_BOT_NUMBER', 'whatsapp_number', 'WHATSAPP_NUMBER', 'support_whatsapp'
      ]);
      if (data) {
        data.forEach(setting => {
          if ((setting.key === 'whatsapp_bot_number' || setting.key === 'WHATSAPP_BOT_NUMBER' || setting.key === 'whatsapp_number' || setting.key === 'WHATSAPP_NUMBER') && setting.value) {
            setWaBotNumber(formatWhatsAppPhone(setting.value));
          }
          if (setting.key === 'app_logo' && setting.value) {
            let url = setting.value;
            try { const parsed = JSON.parse(setting.value); if (parsed.url) url = parsed.url; } catch (e) {}
            setLogoUrl(url); saveCache({ logoUrl: url });
          }
          if (setting.key === 'telecom_hub_banner_config') {
            try {
              const parsed = typeof setting.value === 'string' ? JSON.parse(setting.value) : setting.value;
              if (parsed && typeof parsed === 'object') {
                setTelecomBannerConfig(parsed);
                saveCache({ telecomBannerConfig: parsed });
              }
            } catch (e) {}
          }
          if (setting.key === 'hidden_features') {
            try { 
              const parsed = typeof setting.value === 'string' ? JSON.parse(setting.value) : setting.value; 
              if (Array.isArray(parsed)) {
                setHiddenFeatures(parsed); 
                saveCache({ hiddenFeatures: parsed }); 
              }
            } catch (e) {}
          }
          if (setting.key === 'dashboard_service_customizations') {
            try {
              const parsed = typeof setting.value === 'string' ? JSON.parse(setting.value) : setting.value;
              if (parsed && typeof parsed === 'object') {
                setServiceCustoms(parsed);
                saveCache({ serviceCustoms: parsed });
              }
            } catch (e) {}
          }
          if (setting.key === 'celebration_event_settings') {
            try {
              const parsed = typeof setting.value === 'string' ? JSON.parse(setting.value) : setting.value;
              if (parsed && typeof parsed === 'object') {
                setCelebrationSettings(parsed);
                saveCache({ celebrationSettings: parsed });
              }
            } catch (e) {}
          }
        });
      }
    } catch (e) { console.error('Error fetching app settings:', e); }
  };

  const fetchFeatureFlags = async () => {
    try {
      const { data, error } = await supabase.from('feature_flags').select('feature_key, is_enabled, maintenance_message');
      if (error) throw error;
      if (data) {
        const flags = data.reduce((acc: any, curr: any) => { acc[curr.feature_key] = curr; return acc; }, {});
        setFeatureFlags(flags); saveCache({ featureFlags: flags });
      }
    } catch (e) { console.error('Error fetching flags:', e); }
  };

  const fetchTransactions = async (userId: string) => {
    try {
      const { data: txData } = await supabase.from('transactions').select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }).limit(3);
      if (txData) { setTransactions(txData); saveCache({ transactions: txData }); }
    } catch (e) { console.error('Error fetching transactions:', e); }
  };

  const fetchUserData = async (user: any) => {
    try {
      const { data, error } = await supabase.from('profiles')
        .select('full_name, balance, role, avatar_url, kyc_tier, bvn').eq('id', user.id).single();
      if (data) {
        setUserData(data); saveCache({ userData: data }); setDbError(false);
        (async () => {
          try {
            const { data: vaList } = await supabase
              .from('virtual_accounts')
              .select('id, account_number, bank_name')
              .eq('user_id', user.id)
              .order('created_at', { ascending: false });
            if (vaList && vaList.length > 0 && vaList[0].account_number) {
              const acct = {
                account_number: String(vaList[0].account_number),
                bank_name: vaList[0].bank_name || 'Bank',
              };
              setPrimaryAccount(acct);
              saveCache({ primaryAccount: acct });
            }
            Promise.all([
              supabase.from('user_virtual_cards').select('balance, status').eq('user_id', user.id),
              supabase.from('crypto_wallets').select('balance').eq('user_id', user.id),
            ])
              .then(([vcRes, crRes]) => {
                if (vcRes.data) {
                  const totalCard = vcRes.data
                    .filter((c: any) => c.status !== 'terminated')
                    .reduce((acc: number, c: any) => acc + (Number(c.balance) || 0), 0);
                  setCardUsdBalance(totalCard);
                  saveCache({ cardUsdBalance: totalCard });
                }
                if (crRes.data) {
                  const totalCrypto = crRes.data.reduce((acc: number, c: any) => acc + (Number(c.balance) || 0), 0);
                  setCryptoUsdBalance(totalCrypto);
                  saveCache({ cryptoUsdBalance: totalCrypto });
                }
              })
              .catch(() => {});
            const count = vaList?.length || 0;
            if (count === 0) {
              setTimeout(() => {
                supabase.functions.invoke('create-virtual-account', { body: { userId: user.id } }).catch(console.error);
              }, 2000);
            } else if (count === 1 && data.bvn) {
              setTimeout(() => {
                supabase.functions.invoke('create-virtual-account', { body: { userId: user.id, bvn: data.bvn, forceSecondAccount: true } }).catch(console.error);
              }, 2000);
            }
          } catch (vaErr) {
            console.log('Dashboard VA check notice:', vaErr);
          }
        })();

      } else if (error) {
        if (error.message?.includes('recursion') || error.code === '42P17') { setDbError(true); }
        else if (error.code === 'PGRST116') {
          setDbError(false);
          const fallbackName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
          const { data: newProfile } = await supabase.from('profiles')
            .insert({ id: user.id, email: user.email || '', full_name: fallbackName, role: 'user', kyc_tier: 1, balance: 0.00 })
            .select('full_name, balance, role, avatar_url, kyc_tier, bvn').single();
          if (newProfile) { setUserData(newProfile); saveCache({ userData: newProfile }); }
        } else { setDbError(false); }
      }
    } catch (e) { console.error('Profile fetch exception:', e); }
  };

  const formatBalance = (bal: any) => {
    const numBal = Number(bal) || 0;
    const formatted = numBal.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const parts = formatted.split('.');
    return { main: parts[0], dec: parts[1] ? `.${parts[1]}` : '.00' };
  };

  const balanceParts = formatBalance(userData?.balance || 0);

  const formatTxDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const timeStr = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: true });
      if (date.toDateString() === now.toDateString()) return `Today, ${timeStr}`;
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${timeStr}`;
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + `, ${timeStr}`;
    } catch (e) { return ''; }
  };

  const DEFAULT_PINNED_IDS = ['airtime', 'data', 'sim', 'transfer', 'recharge_pin', 'airtime_cash', 'bills', 'nin', 'tickets'];
  const [pinnedActionIds, setPinnedActionIds] = useState<string[]>(DEFAULT_PINNED_IDS);
  const [showEditQuickActionsModal, setShowEditQuickActionsModal] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('@user_custom_quick_actions_v2').then((saved) => {
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPinnedActionIds(parsed);
          }
        } catch (_) {}
      }
    });
  }, []);

  const saveQuickActionPreferences = async (newPinned: string[]) => {
    setPinnedActionIds(newPinned);
    try {
      await AsyncStorage.setItem('@user_custom_quick_actions_v2', JSON.stringify(newPinned));
    } catch (_) {}
  };

  const featureMap: Record<string, string> = {
    '/transfer': 'feature_transfer',
    '/airtime': 'feature_airtime',
    '/recharge-pin': 'feature_airtime',
    '/airtime-to-cash': 'feature_airtime',
    '/data': 'feature_data',
    '/sim': 'feature_sim',
    '/education': 'feature_education',
    '/bills': 'feature_bills',
    '/virtual-cards': 'feature_cards',
    '/esim': 'feature_esim',
    '/crypto': 'feature_crypto',
    '/analytics': 'feature_analytics',
    '/rewards': 'feature_rewards',
    '/referrals': 'feature_rewards',
    '/qr-pay': 'feature_qr',
    '/bvn-services': 'feature_bvn',
    '/nin-services': 'feature_nin',
    '/cac-services': 'feature_cac',
    '/tin-services': 'feature_tin',
    '/social-boost': 'feature_social',
    '/bulk-sms': 'feature_bulk_sms'
  };

  const actionIdFeatureMap: Record<string, string> = {
    'airtime': 'feature_airtime',
    'recharge_pin': 'feature_airtime',
    'airtime_cash': 'feature_airtime',
    'data': 'feature_data',
    'sim': 'feature_sim',
    'transfer': 'feature_transfer',
    'bills': 'feature_bills',
    'education': 'feature_education',
    'nin': 'feature_nin',
    'bvn': 'feature_bvn',
    'cac': 'feature_cac',
    'tin': 'feature_tin',
    'cards': 'feature_cards',
    'esim': 'feature_esim',
    'crypto': 'feature_crypto',
    'analytics': 'feature_analytics',
    'rewards': 'feature_rewards',
    'qr': 'feature_qr',
    'social': 'feature_social',
    'bulk_sms': 'feature_bulk_sms',
  };

  const isNavigatingRef = useRef(false);

  const handleActionPress = (action: any, e?: any) => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;
    setTimeout(() => { isNavigatingRef.current = false; }, 600);

    if (celebrationSettings?.is_enabled && celebrationSettings?.confetti_on_tap) {
      if (e?.nativeEvent?.pageX && e?.nativeEvent?.pageY) {
        triggerGlobalConfetti(e.nativeEvent.pageX, e.nativeEvent.pageY);
      } else {
        triggerGlobalConfetti();
      }
    }
    const featureKey = featureMap[action.route];
    if (featureKey) {
      const flag = featureFlags[featureKey];
      if (flag && !flag.is_enabled) { alert(flag.maintenance_message || 'This feature is currently under maintenance.'); return; }
    }
    if (action.id === 'whatsapp_bot') {
      const botNum = formatWhatsAppPhone(waBotNumber);
      const target = `whatsapp://send?phone=${botNum}&text=Hi`;
      Linking.openURL(target).catch(() => {
        Linking.openURL(`https://wa.me/${botNum}?text=Hi`).catch(() => {});
      });
      return;
    }
    if (action.route) router.push(action.route as any);
  };

  // Base catalog (always the same structure; customizations applied on top)
  const BASE_CATALOG = [
    { id: 'airtime',      icon: 'phone-portrait-outline', label: 'Airtime',         color: '#f97316', route: '/airtime',        badge: null },
    { id: 'data',         icon: 'wifi-outline',           label: 'Data',            color: '#22c55e', route: '/data',           badge: null },
    { id: 'whatsapp_bot', icon: 'logo-whatsapp',          label: 'WA Bot',          color: '#25D366', route: 'whatsapp_bot',    badge: 'NEW' },
    { id: 'sim',          icon: 'hardware-chip-outline',  image: require('../../assets/images/telecom_hub.jpg'), label: 'Buy SIM',         color: '#dc2626', route: '/sim',            badge: 'HOT' },
    { id: 'transfer',     icon: 'swap-horizontal-outline',label: 'Transfer',        color: '#2563eb', route: '/transfer',       badge: null },
    { id: 'recharge_pin', icon: 'key-outline',            label: 'Recharge PIN',   color: '#10b981', route: '/recharge-pin',   badge: 'HOT' },
    { id: 'airtime_cash', icon: 'cash-outline',           label: 'Airtime ➤ Cash',color: '#16a34a', route: '/airtime-to-cash',badge: 'NEW' },
    { id: 'bills',        icon: 'receipt-outline',        label: 'Pay Bills',       color: '#eab308', route: '/bills',          badge: null },
    { id: 'nin',          icon: 'person-add-outline',     label: 'NIN',             color: '#10b981', route: '/nin-services',   badge: null },
    { id: 'tickets',      icon: 'ticket-outline',         label: 'Tickets',         color: '#e11d48', route: '/(app)/tickets', badge: null },
    { id: 'bulk_sms',     icon: 'chatbubbles-outline',    label: 'Bulk SMS',        color: '#3B82F6', route: '/bulk-sms',       badge: null },
    { id: 'education',    icon: 'school-outline',         label: 'Education',       color: '#06b6d4', route: '/education',      badge: null },
    { id: 'cac',          icon: 'briefcase-outline',      label: 'CAC Reg',         color: '#8b5cf6', route: '/cac-services',   badge: 'POPULAR' },
    { id: 'tin',          icon: 'document-text-outline',  label: 'TIN / Tax ID',    color: '#059669', route: '/tin-services',   badge: 'NEW' },
    { id: 'social',       icon: 'rocket-outline',         label: 'Social',          color: '#ec4899', route: '/social-boost',   badge: 'BOOST' },
    { id: 'reviews',      icon: 'star-outline',           label: 'Reviews',         color: '#f5a623', route: '/reviews',        badge: null },
    { id: 'cards',        icon: 'card-outline',           label: 'Cards',           color: '#8B5CF6', route: '/virtual-cards',  badge: null },
    { id: 'esim',         icon: 'cellular-outline',       label: 'eSIM Roam',       color: '#0ea5e9', route: '/esim',           badge: 'GLOBAL' },
    { id: 'crypto',       icon: 'logo-bitcoin',           label: 'Crypto',          color: '#F7931A', route: '/crypto',         badge: 'WEB3' },
    { id: 'analytics',   icon: 'pie-chart-outline',      label: 'Insights',        color: '#DB2777', route: '/analytics',      badge: null },
    { id: 'rewards',      icon: 'gift-outline',           label: 'Rewards',         color: '#9333EA', route: '/rewards',        badge: null },
    { id: 'qr',           icon: 'qr-code-outline',        label: 'QR Pay',          color: '#10B981', route: '/qr-pay',         badge: null },
    { id: 'bvn',          icon: 'finger-print-outline',   label: 'BVN',             color: '#0056D2', route: '/bvn-services',   badge: null },
  ];

  const safeHiddenFeatures = Array.isArray(hiddenFeatures) ? hiddenFeatures : [];
  const safeServiceCustoms = serviceCustoms && typeof serviceCustoms === 'object' ? serviceCustoms : {};

  const isActionHidden = useCallback((action: { id: string; route?: string }) => {
    // 1. Service-specific visibility in dashboard_service_customizations (Hide / Show)
    const cust = safeServiceCustoms[action.id];
    if (cust && cust.is_visible === false) return true;

    // 2. Global hidden features list (Admin Settings)
    const featKey = (action.route && featureMap[action.route]) || actionIdFeatureMap[action.id];
    if (featKey && safeHiddenFeatures.includes(featKey)) return true;

    return false;
  }, [safeServiceCustoms, safeHiddenFeatures]);

  // Apply admin customizations on top of base catalog, filtering out any hidden services
  const ALL_ACTIONS_CATALOG = useMemo(() => {
    return BASE_CATALOG
      .filter(item => !isActionHidden(item))
      .map(item => {
        const cust = serviceCustoms[item.id];
        const featKey = (item.route && featureMap[item.route]) || actionIdFeatureMap[item.id];
        const isMaintenance = featKey && featureFlags[featKey] && featureFlags[featKey].is_enabled === false;

        const defaultBadge = isMaintenance ? 'MAINT' : item.badge;
        const defaultColor = isMaintenance ? '#D97706' : item.color;

        if (!cust) {
          return {
            ...item,
            color: defaultColor,
            badge: defaultBadge,
          };
        }

        return {
          ...item,
          icon: cust.custom_icon || item.icon,
          label: cust.custom_label || item.label,
          color: isMaintenance ? '#D97706' : (cust.custom_color || item.color),
          badge: isMaintenance ? 'MAINT' : (cust.custom_badge !== undefined ? cust.custom_badge : item.badge),
          bgStyle: cust.custom_bg_style || 'tint',
        };
      });
  }, [isActionHidden, serviceCustoms, featureFlags]);

  const catalogMap = useMemo(() => new Map(ALL_ACTIONS_CATALOG.map(a => [a.id, a])), [ALL_ACTIONS_CATALOG]);

  const pinnedActions = useMemo(() => {
    return pinnedActionIds
      .map(id => catalogMap.get(id))
      .filter((a): a is typeof ALL_ACTIONS_CATALOG[0] => Boolean(a));
  }, [pinnedActionIds, catalogMap]);

  const unpinnedActions = useMemo(() => {
    return ALL_ACTIONS_CATALOG.filter(a => !pinnedActionIds.includes(a.id));
  }, [ALL_ACTIONS_CATALOG, pinnedActionIds]);

  const displayedActions = useMemo(() => {
    return showAllActions 
      ? [...pinnedActions, ...unpinnedActions, { id: 'less', icon: 'chevron-up-outline', label: 'Less', color: '#64748b', route: 'less', badge: null }]
      : [...pinnedActions.slice(0, 7), { id: 'more', icon: 'grid-outline', label: 'More', color: T.indigo, route: 'more', badge: null }];
  }, [showAllActions, pinnedActions, unpinnedActions]);

  const isVerified = userData?.kyc_tier && userData.kyc_tier > 1;
  const companyName = String(settings?.company_name || 'MAFHAL SUB');
  const words = companyName.split(' ');
  const firstPart = words[0];
  const rest = words.slice(1).join(' ');

  return (
    <View style={s.container}>
      <StatusBar style="dark" />

      {/* ── Festive Confetti Engine & Floating Particles ── */}
      <CelebrationConfetti settings={celebrationSettings} />

      <ScrollView 
        ref={scrollViewRef}
        style={s.scrollView}
        onScroll={(e) => { scrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={32}
        contentContainerStyle={[{ paddingBottom: isWebDesktop ? 40 : 180 }, isWebDesktop && { maxWidth: 1280, width: '100%', alignSelf: 'center' }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.gold} />}
      >
        {/* ── Separate Clean Light Top Header (Outside ATM Card) ── */}
        {!isWebDesktop && (
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#FFFFFF',
            paddingTop: Math.max(insets.top + 8, 22),
            paddingBottom: 12,
            paddingHorizontal: 18,
            borderBottomWidth: 1,
            borderBottomColor: '#E2E8F0',
          }}>
            <View style={[s.brandRow, { gap: 4 }]}>
              <View style={[s.logoWrapper, {
                width: 46,
                height: 46,
                backgroundColor: '#FFFFFF',
                borderRadius: 13,
                borderWidth: 1,
                borderColor: '#E2E8F0',
                shadowColor: '#0D1B3E',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.14,
                shadowRadius: 8,
                elevation: 5,
                overflow: 'hidden',
              }]}>
                <Image
                  source={require('../../assets/images/logo.png')}
                  style={{ width: 42, height: 42 }}
                  resizeMode="contain"
                />
              </View>
              <Image
                source={require('../../assets/images/abumafhal_sub_3d.png')}
                style={{ width: 145, height: 42, marginLeft: -2 }}
                resizeMode="contain"
              />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {['admin', 'super_admin'].includes(userData?.role || '') && (
                <TouchableOpacity onPress={() => router.push('/manage')} style={s.adminConsoleBtn} activeOpacity={0.8}>
                  <LinearGradient colors={['#f5a623', '#d4890e']} style={s.adminConsoleBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                    <Ionicons name="shield-checkmark" size={10} color="#0d1b3e" style={{ marginRight: 3 }} />
                    <Text style={s.adminConsoleBtnTxt}>Admin</Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
              <View ref={(el) => { targetRefs.current.call = el; }} collapsable={false}>
                <Animated.View style={getSpotlightStyle('call', true)}>
                  <TouchableOpacity onPress={() => router.push('/(app)/voice-call' as any)} style={[s.bellBtn, {
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    shadowColor: '#0D1B3E',
                    shadowOffset: { width: 0, height: 3 },
                    shadowOpacity: 0.12,
                    shadowRadius: 6,
                    elevation: 4,
                  }]} activeOpacity={0.8}>
                    <Ionicons name="call" size={18} color="#16A34A" />
                  </TouchableOpacity>
                </Animated.View>
              </View>
              <View ref={(el) => { targetRefs.current.bell = el; }} collapsable={false}>
                <Animated.View style={getSpotlightStyle('bell', true)}>
                  <TouchableOpacity onPress={() => router.push('/notifications')} style={[s.bellBtn, {
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    shadowColor: '#0D1B3E',
                    shadowOffset: { width: 0, height: 3 },
                    shadowOpacity: 0.12,
                    shadowRadius: 6,
                    elevation: 4,
                  }]} activeOpacity={0.8}>
                    <Ionicons name="notifications" size={19} color="#0D1B3E" />
                    {unreadCount > 0 && (
                      <View style={s.bellBadge}>
                        <Text style={s.bellBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </Animated.View>
              </View>
            </View>
          </View>
        )}

        {/* ─── SEPARATE 3D ATM CARD HERO ─── */}
        <Animated.View
          onLayout={(e) => { sectionYRef.current.wallet = e.nativeEvent.layout.y; }}
          style={getSpotlightStyle('wallet')}
        >
        <LinearGradient
          colors={['#06112b', '#0d1f4a', '#112660']}
          style={[s.headerContainer, { paddingTop: 18, marginHorizontal: 14, marginTop: 12, borderRadius: 24, overflow: 'hidden' }]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          {/* Decorative circles */}
          <View style={s.decorCircle1} />
          <View style={s.decorCircle2} />

          {/* ── Welcome Row + 1-Tap Guide Pill ── */}
          <View style={s.welcomeRow}>
            <View style={s.avatarWrapper}>
              <Image
                source={{ uri: userData?.avatar_url || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?fit=crop&w=150&h=150' }}
                style={s.avatarImage}
              />
              <View style={s.avatarOnline} />
            </View>
            <View style={s.welcomeTextCol}>
              <Text style={s.welcomeSub}>Welcome back 👋</Text>
              <Text style={s.welcomeName} numberOfLines={1}>{userData?.full_name || 'Muhammad Sani'}</Text>
              <View style={[s.verifiedPill, { backgroundColor: isVerified ? 'rgba(74,222,128,0.12)' : 'rgba(251,191,36,0.12)', marginTop: 3 }]}>
                <Ionicons name={isVerified ? 'checkmark-circle' : 'alert-circle'} size={10} color={isVerified ? '#4ade80' : '#fbbf24'} style={{ marginRight: 3 }} />
                <Text style={[s.verifiedTxt, { color: isVerified ? '#4ade80' : '#fbbf24' }]}>
                  {isVerified ? 'Verified Account' : 'Unverified Account'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                setTourStep(0);
                setShowTour(true);
              }}
              activeOpacity={0.8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: 'rgba(245, 166, 35, 0.18)',
                borderWidth: 1,
                borderBottomWidth: 2.5,
                borderColor: 'rgba(245, 166, 35, 0.5)',
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 12,
                marginLeft: 8,
              }}
            >
              <Ionicons name="sparkles" size={13} color="#FDE047" />
              <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FDE68A' }}>Guide</Text>
            </TouchableOpacity>
          </View>

          {/* ── Floating 3D ATM Balance Card (with Festive Garland & Glossy 3D Balloons when active) ── */}
          <View style={{ position: 'relative', marginTop: 14 }}>
            <View style={[s.balanceCard, {
              borderRadius: 22,
              borderWidth: 1.5,
              borderColor: 'rgba(245, 166, 35, 0.45)',
              marginTop: 0,
              overflow: 'hidden',
              shadowColor: '#F5A623',
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 0.25,
              shadowRadius: 18,
              elevation: 10,
            }]}>
              {/* Subtle 3D Glossy Festive Balloons & Sparkles inside Balance Card */}
              <SeasonalBalanceCardDecor />
            {/* 3D ATM Glossy Animated Shine & Geometric Rings */}
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -60,
                bottom: -60,
                width: 70,
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                transform: [
                  { translateX: cardShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-220, 420] }) },
                  { rotate: '22deg' },
                ],
              }}
            />
            {/* Decorative 3D Geometric Rings */}
            <View pointerEvents="none" style={{ position: 'absolute', right: -30, top: -30, width: 120, height: 120, borderRadius: 60, borderWidth: 12, borderColor: 'rgba(245, 166, 35, 0.08)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: -24, bottom: -28, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255, 255, 255, 0.04)' }} />
            <View style={s.watermarkWrapper}>
              <Image
                source={(settings?.app_logo ? { uri: typeof settings.app_logo === 'string' ? settings.app_logo : settings.app_logo.url } : require('../../assets/images/logo.png'))}
                style={s.watermarkImage} resizeMode="contain"
              />
            </View>

            {/* Left: Balance info (Wallet Spotlight Target) */}
            <View
              ref={(el) => { targetRefs.current.wallet = el; }}
              collapsable={false}
              style={s.cardLeft}
            >
              <View style={s.balanceHeader}>
                <Ionicons name="wallet-outline" size={11} color="rgba(255,255,255,0.45)" style={{ marginRight: 4 }} />
                <Text style={s.balanceLabel}>Wallet Balance</Text>
                <TouchableOpacity onPress={() => setShowBalance(!showBalance)} activeOpacity={0.7} style={{ marginLeft: 6 }}>
                  <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={13} color="rgba(255,255,255,0.45)" />
                </TouchableOpacity>
              </View>

              <View style={s.amountRow}>
                {showBalance ? (
                  <Text style={s.amountMain}>
                    <Text style={s.amountSymbol}>₦</Text>
                    {balanceParts.main}
                    <Text style={s.amountDec}>{balanceParts.dec}</Text>
                  </Text>
                ) : (
                  <Text style={s.amountMain}><Text style={s.amountSymbol}>₦</Text>••••••</Text>
                )}
              </View>
              <Text style={s.availLabel}>Available Balance</Text>

              {/* Account Number + Card & Crypto Balances */}
              {primaryAccount?.account_number ? (
                <Animated.View style={showTour && DASHBOARD_TOUR_STEPS[tourStep]?.key === 'funding' ? {
                  transform: [{ scale: spotlightScale }],
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: '#38BDF8',
                  alignSelf: 'flex-start',
                  marginTop: 6,
                } : { alignSelf: 'flex-start', marginTop: 6 }}>
                  <TouchableOpacity
                    onPress={async () => {
                      const ok = await copyToClipboard(primaryAccount.account_number);
                      if (ok) {
                        setCopiedAcct(true);
                        setTimeout(() => setCopiedAcct(false), 2000);
                      }
                    }}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      backgroundColor: copiedAcct ? 'rgba(34, 197, 94, 0.22)' : 'rgba(255,255,255,0.12)',
                      borderWidth: 1,
                      borderColor: copiedAcct ? 'rgba(74, 222, 128, 0.5)' : 'rgba(255,255,255,0.16)',
                      paddingHorizontal: 9,
                      paddingVertical: 4.5,
                      borderRadius: 9,
                    }}
                  >
                    <Ionicons name={copiedAcct ? 'checkmark-circle' : 'business-outline'} size={12} color={copiedAcct ? '#4ADE80' : '#F5A623'} />
                    <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' }}>
                      {copiedAcct ? `Copied ${primaryAccount.account_number}!` : `${primaryAccount.account_number} • ${primaryAccount.bank_name}`}
                    </Text>
                    <Ionicons name={copiedAcct ? 'checkmark' : 'copy-outline'} size={12} color={copiedAcct ? '#4ADE80' : '#FDE68A'} />
                  </TouchableOpacity>
                </Animated.View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                <TouchableOpacity
                  onPress={() => router.push('/(app)/virtual-cards' as any)}
                  activeOpacity={0.8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: 'rgba(16, 185, 129, 0.16)',
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 7,
                  }}
                >
                  <Ionicons name="card-outline" size={10} color="#34D399" />
                  <Text style={{ color: '#A7F3D0', fontSize: 10, fontWeight: '800' }}>
                    Card: {showBalance ? `$${Number(cardUsdBalance || 0).toFixed(2)}` : '••••'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => router.push('/(app)/crypto' as any)}
                  activeOpacity={0.8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: 'rgba(247, 147, 26, 0.18)',
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 7,
                  }}
                >
                  <Ionicons name="logo-bitcoin" size={10} color="#FBBF24" />
                  <Text style={{ color: '#FDE68A', fontSize: 10, fontWeight: '800' }}>
                    Crypto: {showBalance ? `$${Number(cryptoUsdBalance || 0).toFixed(2)}` : '••••'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Right: Action buttons (Funding & WA Bot Spotlight Target) */}
            <View
              ref={(el) => { targetRefs.current.funding = el; }}
              collapsable={false}
              style={s.cardRight}
            >
              <Animated.View style={[{ alignItems: 'stretch', gap: 8 }, getSpotlightStyle('funding')]}>
                <View style={{ position: 'relative' }}>
                  <TouchableOpacity
                    onPress={(e) => handleActionPress({ route: '/(app)/wallet', label: 'Top Up' }, e)}
                    style={s.fundBtn} activeOpacity={0.85}
                  >
                    <LinearGradient colors={[T.gold, T.goldDk]} style={s.fundBtnInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                      <Ionicons name="add-circle" size={14} color={T.navy} />
                      <Text style={s.fundBtnTxt}>Fund Wallet</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                  <View pointerEvents="none" style={{ position: 'absolute', top: -8, left: 0, right: 0, alignItems: 'center', zIndex: 12 }}>
                    <SeasonalGarlandBar variant="button" widthOverride={106} />
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => {
                    const botNum = formatWhatsAppPhone(waBotNumber);
                    const target = `whatsapp://send?phone=${botNum}&text=Hi`;
                    Linking.openURL(target).catch(() => {
                      Linking.openURL(`https://wa.me/${botNum}?text=Hi`).catch(() => {});
                    });
                  }}
                  style={[s.historyBtn, { backgroundColor: 'rgba(37, 211, 102, 0.18)', borderColor: 'rgba(37, 211, 102, 0.45)' }]}
                  activeOpacity={0.85}
                >
                  <Ionicons name="logo-whatsapp" size={13} color="#25D366" style={{ marginRight: 4 }} />
                  <Text style={[s.historyBtnTxt, { color: '#4ade80', fontWeight: '800' }]}>WA Bot</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          </View>
            {/* Realistic Glowing String-Light Garland draped cleanly along the top edge of the Balance Card */}
            <View pointerEvents="none" style={{ position: 'absolute', top: -7, left: 8, right: 8, alignItems: 'center', zIndex: 25 }}>
              <SeasonalGarlandBar variant="card" />
            </View>
          </View>
        </LinearGradient>
        </Animated.View>

        {/* ── Content Sections: 2-column on Desktop, 1-column on Mobile/Tablet ── */}
        {(() => {
          const offerAlertEl = <OfferAlertBanner />;
          const bannersEl = <DynamicBanners placement="dashboard" />;

          const dbErrorEl = dbError ? (
            <View style={s.dbErrorBox}>
              <View style={s.dbErrorHeader}>
                <Ionicons name="warning" size={16} color="#EF4444" />
                <Text style={s.dbErrorTitle}>Database Access Limited</Text>
              </View>
              <Text style={s.dbErrorText}>Infinite recursion detected in database policies. Please apply the SQL fix to Supabase database.</Text>
            </View>
          ) : null;

          const quickActionsEl = (
            <View
              ref={(el) => { targetRefs.current.actions = el; }}
              collapsable={false}
              onLayout={(e) => { sectionYRef.current.actions = e.nativeEvent.layout.y; }}
            >
            <Animated.View
              style={[s.section, isDesktop && { marginHorizontal: 0, marginTop: 0 }, getSpotlightStyle('actions')]}
            >
              <View style={s.sectionHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={s.sectionTitle}>Quick Actions</Text>
                  <View style={{ backgroundColor: T.navyMid + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: T.navyMid }}>{pinnedActions.length} Pinned</Text>
                  </View>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7} 
                  style={s.editBtn}
                  onPress={() => setShowEditQuickActionsModal(true)}
                >
                  <Ionicons name="create-outline" size={11} color={T.indigo} style={{ marginRight: 3 }} />
                  <Text style={s.editBtnTxt}>Edit Actions</Text>
                </TouchableOpacity>
              </View>

              <View style={s.actionsGrid}>
                {displayedActions.map((act, index) => {
                  const isBadged = Boolean(act.badge);
                  return (
                    <TouchableOpacity
                      key={act.id || index}
                      style={[s.actionItem, { width: actionItemWidth }]}
                      onPress={(e) => {
                        if (act.route === 'more') setShowAllActions(true);
                        else if (act.route === 'less') setShowAllActions(false);
                        else handleActionPress(act, e);
                      }}
                      activeOpacity={0.75}
                    >
                      <Animated.View
                        style={[
                          s.actionIconBox,
                          { borderColor: act.color + '45' },
                          isBadged && { transform: [{ scale: pulseAnim }] },
                        ]}
                      >
                        {(act as any).image ? (
                          <Image source={(act as any).image} style={{ width: 26, height: 26, borderRadius: 6 }} resizeMode="cover" />
                        ) : (
                          <Ionicons name={act.icon as any} size={24} color={act.color} />
                        )}
                        {act.badge ? (
                          <View style={[s.badgeOverlay, { backgroundColor: act.color }]}>
                            <Text style={s.badgeText}>{act.badge}</Text>
                          </View>
                        ) : null}
                      </Animated.View>
                      <Text style={s.actionLabel} numberOfLines={1}>{act.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Animated.View>
            </View>
          );

          // ── Telecom & SIM Hub Dynamic Banner Slider ──
          const telecomConfig = telecomBannerConfig || { is_visible: true, banners: [] };
          const isTelecomHidden = safeHiddenFeatures.includes('feature_telecom_sim') || 
            safeHiddenFeatures.includes('feature_sim') || 
            safeServiceCustoms['telecom_hub']?.is_visible === false ||
            telecomConfig.is_visible === false;

          const customSlides = (Array.isArray(telecomConfig.banners) ? telecomConfig.banners : []).filter((b: any) => b && b.is_active !== false);
          const activeTelecomSlides = customSlides.length > 0 ? customSlides : [
            {
              id: 'default-telecom-slide',
              title: 'Telecom & SIM Hub',
              subtitle: 'Buy Kirani SIM Cards, 4G Data (Smile, Alpha, Kirani, Ratel) & instant Airtime recharge.',
              badge: 'NEW',
              image_url: '',
              target_url: '/sim',
              is_default: true,
            }
          ];

          const currentSlide = activeTelecomSlides[telecomSlideIdx % activeTelecomSlides.length] || activeTelecomSlides[0];

          const telecomHubEl = !isTelecomHidden ? (
            <View
              ref={(el) => { targetRefs.current.telecom = el; }}
              collapsable={false}
              onLayout={(e) => { sectionYRef.current.telecom = e.nativeEvent.layout.y; }}
            >
            <Animated.View
              style={[s.section, isDesktop && { marginHorizontal: 0 }, getSpotlightStyle('telecom')]}
            >
              {/* Sliding Telecom Hub Card */}
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 20,
                  padding: 14,
                  borderWidth: 1.5,
                  borderColor: '#E2E8F0',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.05,
                  shadowRadius: 10,
                  elevation: 2,
                  marginTop: 6,
                  overflow: 'hidden',
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => router.push((currentSlide.target_url as any) || '/sim')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                >
                  {currentSlide.image_url ? (
                    <Image
                      source={{ uri: currentSlide.image_url }}
                      style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: '#F1F5F9' }}
                      resizeMode="cover"
                    />
                  ) : (
                    <Image
                      source={require('../../assets/images/telecom_hub.jpg')}
                      style={{ width: 56, height: 56, borderRadius: 14 }}
                      resizeMode="cover"
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                      <Text style={{ fontSize: 15, fontWeight: '900', color: T.navy }} numberOfLines={1}>
                        {currentSlide.title || 'Telecom & SIM Hub'}
                      </Text>
                      {currentSlide.badge ? (
                        <View style={{ backgroundColor: '#EF4444', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                          <Text style={{ fontSize: 9, fontWeight: '900', color: '#FFFFFF' }}>{currentSlide.badge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 11, color: T.textSub, lineHeight: 15, fontWeight: '500' }} numberOfLines={2}>
                      {currentSlide.subtitle || 'Buy Kirani SIM Cards, 4G Data & instant Airtime recharge.'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>

                {/* Carousel Pagination Dots if multiple slides */}
                {activeTelecomSlides.length > 1 && (
                  <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, marginTop: 8 }}>
                    {activeTelecomSlides.map((_: any, idx: number) => {
                      const isActive = idx === (telecomSlideIdx % activeTelecomSlides.length);
                      return (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => setTelecomSlideIdx(idx)}
                          style={{
                            width: isActive ? 16 : 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: isActive ? T.navy : '#CBD5E1',
                          }}
                        />
                      );
                    })}
                  </View>
                )}

                {/* Sub buttons for separate pages */}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                  <TouchableOpacity
                    onPress={() => router.push('/sim')}
                    style={{ flex: 1, backgroundColor: '#FEF2F2', paddingVertical: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#FEE2E2' }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#DC2626' }}>💳 Buy SIM</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => router.push('/data')}
                    style={{ flex: 1, backgroundColor: '#F0FDF4', paddingVertical: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#DCFCE7' }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#16A34A' }}>🌐 Data Hub</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => router.push('/airtime')}
                    style={{ flex: 1, backgroundColor: '#FFF7ED', paddingVertical: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#FFEDD5' }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#EA580C' }}>📞 Airtime</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Animated.View>
            </View>
          ) : null;

          const payBillsEl = !safeHiddenFeatures.includes('feature_bills') ? (
            <View
              ref={(el) => { targetRefs.current.bills = el; }}
              collapsable={false}
              onLayout={(e) => { sectionYRef.current.bills = e.nativeEvent.layout.y; }}
            >
            <Animated.View
              style={[s.section, isDesktop && { marginHorizontal: 0 }, getSpotlightStyle('bills')]}
            >
              <View style={s.sectionHeader}>
                <Text style={s.sectionTitle}>Pay Bills</Text>
                <TouchableOpacity onPress={() => router.push('/bills')} activeOpacity={0.7}>
                  <Text style={s.seeAllTxt}>See All</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.billsScroll}>
                {[
                  { label: 'PHCN',       gradient: ['#fef08a', '#fef9c3'], icon: 'flash',             color: '#eab308' },
                  { label: 'DStv',       gradient: ['#dbeafe', '#eff6ff'], icon: 'tv',                color: '#2563eb' },
                  { label: 'GOtv',       gradient: ['#bbf7d0', '#f0fdf4'], icon: 'play-circle',       color: '#16a34a' },
                  { label: 'StarTimes',  gradient: ['#fed7aa', '#fff7ed'], icon: 'star',              color: '#ea580c' },
                  { label: 'Spectranet', gradient: ['#f5d0fe', '#fdf4ff'], icon: 'globe',             color: '#d946ef' },
                  { label: 'More',       gradient: ['#e2e8f0', '#f1f5f9'], icon: 'ellipsis-horizontal', color: '#64748b' }
                ].map((op, i) => (
                  <TouchableOpacity key={i} onPress={() => router.push('/bills')} style={s.billOpCard} activeOpacity={0.8}>
                    <LinearGradient colors={op.gradient as any} style={s.billOpGlow}>
                      <Ionicons name={op.icon as any} size={20} color={op.color} />
                    </LinearGradient>
                    <Text style={s.billOpLabel}>{op.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </Animated.View>
            </View>
          ) : null;

          const referEarnEl = !safeHiddenFeatures.includes('feature_rewards') ? (
            <View
              ref={(el) => { targetRefs.current.rewards = el; }}
              collapsable={false}
              onLayout={(e) => { sectionYRef.current.rewards = e.nativeEvent.layout.y; }}
            >
            <Animated.View
              style={[s.promoContainer, isDesktop && { marginHorizontal: 0 }, getSpotlightStyle('rewards')]}
            >
              <LinearGradient 
                colors={['#071633', '#0e2652']} 
                style={s.promoCard}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              >
                <View style={s.promoLeft}>
                  <Text style={s.promoTitle}>Refer & Earn</Text>
                  <Text style={s.promoDesc}>Invite friends and earn exciting rewards</Text>
                  <TouchableOpacity onPress={() => router.push('/referrals')} style={s.promoBtn} activeOpacity={0.8}>
                    <Text style={s.promoBtnTxt}>Refer Now</Text>
                    <Ionicons name="arrow-forward" size={10} color={T.white} style={{ marginLeft: 4 }} />
                  </TouchableOpacity>
                </View>
                <View style={s.promoRight}>
                  <Image source={require('../../assets/images/referral_gift.jpg')} style={s.promoGiftImage} resizeMode="contain" />
                </View>
              </LinearGradient>
            </Animated.View>
            </View>
          ) : null;

          const reviewsEl = (
            <View style={[s.promoContainer, { marginTop: isDesktop ? 0 : -8 }, isDesktop && { marginHorizontal: 0 }]}>
              <TouchableOpacity onPress={() => router.push('/reviews')} activeOpacity={0.85}>
                <LinearGradient 
                  colors={['#0d1b3e', '#142258']} 
                  style={[s.promoCard, { borderWidth: 1, borderColor: 'rgba(245,166,35,0.3)' }]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                >
                  <View style={s.promoLeft}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                      <Text style={[s.promoTitle, { fontSize: 12 }]}>Customer Reviews</Text>
                      <View style={{ flexDirection: 'row', marginLeft: 5, gap: 1 }}>
                        {[1,2,3,4,5].map(st => <Ionicons key={st} name="star" size={9} color="#f5a623" />)}
                      </View>
                    </View>
                    <Text style={s.promoDesc}>See what 1,400+ satisfied users say or leave your rating!</Text>
                    <View style={[s.promoBtn, { backgroundColor: '#f5a623', marginTop: 6 }]}>
                      <Text style={[s.promoBtnTxt, { color: '#0d1b3e', fontWeight: 'bold' }]}>Explore Reviews</Text>
                      <Ionicons name="arrow-forward" size={10} color="#0d1b3e" style={{ marginLeft: 4 }} />
                    </View>
                  </View>
                  <View style={s.promoRight}>
                    <Ionicons name="chatbubbles" size={40} color="rgba(245, 166, 35, 0.3)" />
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          );

          const transactionsEl = (
            <View
              ref={(el) => { targetRefs.current.transactions = el; }}
              collapsable={false}
              onLayout={(e) => { sectionYRef.current.transactions = e.nativeEvent.layout.y; }}
            >
            <Animated.View
              style={[s.section, isDesktop && { marginHorizontal: 0, marginTop: 0 }, getSpotlightStyle('transactions')]}
            >
              <View style={s.sectionHeader}>
                <Text style={s.sectionTitle}>Recent Transactions</Text>
                <TouchableOpacity onPress={() => router.push('/history')} activeOpacity={0.7}>
                  <Text style={s.seeAllTxt}>See All</Text>
                </TouchableOpacity>
              </View>

              {(() => {
                const safeTxs = Array.isArray(transactions) ? transactions : [];
                if (safeTxs.length === 0) {
                  return (
                    <View style={s.txEmpty}>
                      <Ionicons name="receipt-outline" size={18} color={T.textSub} style={{ marginBottom: 5 }} />
                      <Text style={s.txEmptyText}>No recent transactions</Text>
                    </View>
                  );
                }
                return safeTxs.slice(0, 3).map((tx, i) => {
                  const isDeposit = tx.type === 'deposit' || tx.type === 'referral_withdrawal';
                  let iconName: any = 'arrow-up';
                  let iconBg = '#107c10';
                  if (tx.type === 'payment' || tx.type === 'bill') { iconName = 'receipt'; iconBg = '#0056d2'; }
                  else if (tx.type === 'transfer') { iconName = 'arrow-up'; iconBg = '#ef4444'; }
                  else if (isDeposit) { iconName = 'arrow-down'; iconBg = '#107c10'; }

                  let metaText = '';
                  if (tx.metadata) {
                    try {
                      const meta = typeof tx.metadata === 'string' ? JSON.parse(tx.metadata) : tx.metadata;
                      metaText = meta?.recipient || meta?.biller || meta?.bank_name || meta?.method || '';
                    } catch (_) {}
                  }
                  if (!metaText) {
                    if (tx.type === 'deposit') metaText = 'Bank Transfer';
                    else if (tx.type === 'transfer') metaText = 'Transfer Out';
                    else if (tx.type === 'bill' || tx.type === 'payment') {
                      if (tx.description?.toLowerCase().includes('airtime')) metaText = 'MTN – 0803 123 4567';
                      else if (tx.description?.toLowerCase().includes('electricity')) metaText = 'KEDCO – Prepaid';
                      else metaText = 'Utility Bill';
                    }
                  }

                  return (
                    <View key={tx.id || i} style={s.txRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <View style={[s.txIconBox, { backgroundColor: iconBg + '18' }]}>
                          <Ionicons name={iconName} size={14} color={iconBg} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.txTitle} numberOfLines={1}>{tx.description || 'Transaction'}</Text>
                          <Text style={s.txSub} numberOfLines={1}>{metaText}</Text>
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[s.txAmount, { color: isDeposit ? '#107c10' : '#ef4444' }]}>
                          {isDeposit ? '+' : '-'}₦{parseFloat(tx.amount || '0').toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </Text>
                        <Text style={s.txDateText}>{formatTxDate(tx.created_at)}</Text>
                      </View>
                    </View>
                  );
                });
              })()}
            </Animated.View>
            </View>
          );

          const safePartners = Array.isArray(activePartners) ? activePartners : [];
          const partnersEl = safePartners.length > 0 ? (
            <View style={[s.section, isDesktop && { marginHorizontal: 0 }]}>
              <View style={s.sectionHeader}>
                <Text style={s.sectionTitle}>Our Partners</Text>
              </View>
              <View style={{ overflow: 'hidden', height: 52, width: '100%' }}>
                <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: partnerAnim }] }}>
                  {(Platform.OS === 'web' ? safePartners : [...safePartners, ...safePartners, ...safePartners, ...safePartners]).map((partner, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 12, backgroundColor: '#f8fafc', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' }}>
                      {partner.logo_url ? (
                        <Image source={{ uri: partner.logo_url }} style={{ width: 24, height: 24, borderRadius: 5, marginRight: 6 }} resizeMode="contain" />
                      ) : (
                        <Ionicons name="business" size={20} color="#CBD5E1" style={{ marginRight: 6 }} />
                      )}
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.4 }}>{partner.name}</Text>
                    </View>
                  ))}
                </Animated.View>
              </View>
            </View>
          ) : null;

          const secureBannerEl = (
            <TouchableOpacity style={[s.secureBanner, isDesktop && { marginHorizontal: 0 }]} activeOpacity={0.9}>
              <View style={s.secureLeft}>
                <View style={s.secureShield}>
                  <Ionicons name="shield-checkmark" size={16} color={T.goldDk} />
                </View>
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={s.secureTitle}>Secure. Fast. Reliable.</Text>
                  <Text style={s.secureDesc} numberOfLines={1}>Your transactions are protected with top-tier security.</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={14} color={T.navy} />
            </TouchableOpacity>
          );

          if (isDesktop) {
            return (
              <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 16, marginTop: 12, alignItems: 'flex-start' }}>
                {/* Left Column (Desktop) */}
                <View style={{ flex: 1.25 }}>
                  {offerAlertEl}
                  {bannersEl}
                  {dbErrorEl}
                  {quickActionsEl}
                  {telecomHubEl}
                  {payBillsEl}
                  <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
                    <View style={{ flex: 1 }}>{referEarnEl}</View>
                    <View style={{ flex: 1 }}>{reviewsEl}</View>
                  </View>
                </View>

                {/* Right Column (Desktop) */}
                <View style={{ flex: 0.95 }}>
                  {transactionsEl}
                  {partnersEl}
                  {secureBannerEl}
                </View>
              </View>
            );
          }

          return (
            <>
              {offerAlertEl}
              {bannersEl}
              {dbErrorEl}
              {quickActionsEl}
              {telecomHubEl}
              {referEarnEl}
              {reviewsEl}
              {transactionsEl}
              {payBillsEl}
              {partnersEl}
              {secureBannerEl}
            </>
          );
        })()}

      </ScrollView>

      {/* ─── CUSTOMIZE QUICK ACTIONS MODAL ─── */}
      <Modal
        visible={showEditQuickActionsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEditQuickActionsModal(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(13, 27, 62, 0.75)', justifyContent: isWebDesktop ? 'center' : 'flex-end', alignItems: isWebDesktop ? 'center' : 'stretch', padding: isWebDesktop ? 20 : 0 }}>
          <View style={{ backgroundColor: T.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderRadius: isWebDesktop ? 24 : undefined, padding: 20, maxHeight: '85%', width: isWebDesktop ? 560 : '100%', maxWidth: 560, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.25, shadowRadius: 20, elevation: 10 }}>
            
            {/* Modal Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: T.indigo + '15', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="apps-sharp" size={20} color={T.indigo} />
                </View>
                <View>
                  <Text style={{ fontSize: 16, fontWeight: '900', color: T.navy }}>Customize Shortcuts</Text>
                  <Text style={{ fontSize: 10, color: T.textSub, fontWeight: '600' }}>Pin & organize services shown on your homepage</Text>
                </View>
              </View>
              <TouchableOpacity 
                onPress={() => setShowEditQuickActionsModal(false)}
                style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="close" size={18} color={T.navy} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10 }}>
              
              {/* Pinned Shortcuts Section */}
              <View style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ fontSize: 11, fontWeight: '900', color: T.navy, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    📌 Pinned Shortcuts ({pinnedActions.length})
                  </Text>
                  <Text style={{ fontSize: 9, color: T.indigo, fontWeight: '700' }}>Tap arrows to reorder</Text>
                </View>

                {pinnedActions.length === 0 ? (
                  <View style={{ padding: 14, backgroundColor: T.bg, borderRadius: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 10, color: T.textSub, fontStyle: 'italic' }}>No pinned shortcuts. Add services below!</Text>
                  </View>
                ) : (
                  <View style={{ gap: 6 }}>
                    {pinnedActions.map((item, idx) => {
                      const id = item.id;
                      return (
                        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: T.bg, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: item.color + '18', alignItems: 'center', justifyContent: 'center' }}>
                              {(item as any).image ? (
                                <Image source={(item as any).image} style={{ width: 22, height: 22, borderRadius: 6 }} resizeMode="cover" />
                              ) : (
                                <Ionicons name={item.icon as any} size={16} color={item.color} />
                              )}
                            </View>
                            <Text style={{ fontSize: 12, fontWeight: '800', color: T.navy }}>{item.label}</Text>
                          </View>

                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            {/* Move Up */}
                            <TouchableOpacity
                              disabled={idx === 0}
                              onPress={() => {
                                if (idx > 0) {
                                  const validPinnedIds = pinnedActionIds.filter(pid => catalogMap.has(pid));
                                  const currentPos = validPinnedIds.indexOf(id);
                                  if (currentPos > 0) {
                                    const newArr = [...validPinnedIds];
                                    const temp = newArr[currentPos];
                                    newArr[currentPos] = newArr[currentPos - 1];
                                    newArr[currentPos - 1] = temp;
                                    setPinnedActionIds(newArr);
                                  }
                                }
                              }}
                              style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: idx === 0 ? '#f1f5f9' : '#e2e8f0', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Ionicons name="chevron-up" size={14} color={idx === 0 ? '#cbd5e1' : T.navy} />
                            </TouchableOpacity>

                            {/* Move Down */}
                            <TouchableOpacity
                              disabled={idx === pinnedActions.length - 1}
                              onPress={() => {
                                if (idx < pinnedActions.length - 1) {
                                  const validPinnedIds = pinnedActionIds.filter(pid => catalogMap.has(pid));
                                  const currentPos = validPinnedIds.indexOf(id);
                                  if (currentPos !== -1 && currentPos < validPinnedIds.length - 1) {
                                    const newArr = [...validPinnedIds];
                                    const temp = newArr[currentPos];
                                    newArr[currentPos] = newArr[currentPos + 1];
                                    newArr[currentPos + 1] = temp;
                                    setPinnedActionIds(newArr);
                                  }
                                }
                              }}
                              style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: idx === pinnedActions.length - 1 ? '#f1f5f9' : '#e2e8f0', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Ionicons name="chevron-down" size={14} color={idx === pinnedActions.length - 1 ? '#cbd5e1' : T.navy} />
                            </TouchableOpacity>

                            {/* Unpin */}
                            <TouchableOpacity
                              onPress={() => {
                                setPinnedActionIds(pinnedActionIds.filter(pid => pid !== id));
                              }}
                              style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: '#fef2f2', alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}
                            >
                              <Ionicons name="close-circle" size={16} color="#ef4444" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Available Services Section */}
              <View style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: T.navy, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                  ➕ Available Services ({unpinnedActions.length})
                </Text>

                {unpinnedActions.length === 0 ? (
                  <View style={{ padding: 12, backgroundColor: T.bg, borderRadius: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 10, color: T.textSub, fontStyle: 'italic' }}>All available services are pinned.</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {unpinnedActions.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => {
                          setPinnedActionIds([...pinnedActionIds, item.id]);
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: T.bg, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' }}
                      >
                        {(item as any).image ? (
                          <Image source={(item as any).image} style={{ width: 16, height: 16, borderRadius: 4 }} resizeMode="cover" />
                        ) : (
                          <Ionicons name={item.icon as any} size={14} color={item.color} />
                        )}
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: T.navy }}>{item.label}</Text>
                        <Ionicons name="add-circle" size={14} color={T.indigo} />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

            </ScrollView>

            {/* Modal Bottom Actions */}
            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10, borderTopWidth: 1, borderColor: '#f1f5f9' }}>
              <TouchableOpacity
                onPress={() => {
                  const activeDefaults = DEFAULT_PINNED_IDS.filter(id => catalogMap.has(id));
                  saveQuickActionPreferences(activeDefaults);
                }}
                style={{ paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: T.bg, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: T.textSub }}>Reset 🔄</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  const sanitizedPinned = pinnedActionIds.filter(id => catalogMap.has(id));
                  saveQuickActionPreferences(sanitizedPinned);
                  setShowEditQuickActionsModal(false);
                }}
                style={{ flex: 1, paddingVertical: 12, borderRadius: 14, backgroundColor: T.navy, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.gold }}
              >
                <Text style={{ fontSize: 12, fontWeight: '900', color: T.gold, textTransform: 'uppercase' }}>Save Shortcuts 💾</Text>
              </TouchableOpacity>
            </View>

          </View>
        </View>
      </Modal>

      {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + ANCHORED 3D FROSTED LIGHT-GLASS GUIDE (TOP-LEVEL MODAL SO NOTHING EVER COVERS NEXT!) ── */}
      {showTour && DASHBOARD_TOUR_STEPS[Math.min(tourStep, DASHBOARD_TOUR_STEPS.length - 1)] && (() => {
        const safeStep = Math.min(tourStep, DASHBOARD_TOUR_STEPS.length - 1);
        const totalSteps = DASHBOARD_TOUR_STEPS.length;
        const activeInfo = DASHBOARD_TOUR_STEPS[safeStep];
        const progressPct = `${Math.round(((safeStep + 1) / totalSteps) * 100)}%`;

        // 🛡️ 100% UNBREAKABLE VIEWPORT POSITIONING:
        // - Top-header steps (Call, Bell, Wallet, Funding) anchor right below the target (never off top!)
        // - Mid/lower steps (Services Hub, Telecom, Rewards, Transactions, Bills) ALWAYS anchor safely from the BOTTOM
        //   so the text, Back & Next buttons can NEVER fly up above the phone edge or get clipped on ANY screen!
        // - Bottom Bar step anchors cleanly directly ABOVE the glowing Bottom Navigation Bar!
        const cardW = Math.min(width - 24, 420);
        const cardLeft = Math.round((width - cardW) / 2);
        const measuredCardH = Math.max(195, Math.min(tooltipHeight, winHeight - 100));

        const rect = spotRect || {
          x: Math.round(width / 2 - 90),
          y: 110,
          width: 180,
          height: 60,
        };
        const targetCenterX = rect.x + rect.width / 2;
        const isHeaderGroup = activeInfo.key === 'call' || activeInfo.key === 'bell' || activeInfo.key === 'wallet' || activeInfo.key === 'funding';
        const isBottomBarKey = activeInfo.key === 'bottomBar';
        const safeBottomDock = isWebDesktop ? 26 : Math.max(insets.bottom, 14) + 18;
        const maxTop = Math.max(72, winHeight - safeBottomDock - measuredCardH);

        const useTopPosition = isHeaderGroup && (rect.y + rect.height + 16) <= maxTop;
        const anchoredTop = Math.max(72, Math.min(maxTop, rect.y + rect.height + 16));
        const anchoredBottom = isBottomBarKey
          ? (isWebDesktop ? 28 : Math.max(insets.bottom, 14) + 92)
          : safeBottomDock;

        const showUpArrow = !isBottomBarKey;
        const showDownArrow = isBottomBarKey && !isWebDesktop;

        // Point the frosted glass arrow DEAD-CENTER horizontally at the exact highlighted element!
        const arrowLeft = Math.max(24, Math.min(cardW - 42, Math.round(targetCenterX - cardLeft - 9)));
        const spotRadius = activeInfo.isCircular ? 999 : 20;

        return (
          <Modal
            visible={showTour}
            transparent
            animationType="none"
            statusBarTranslucent
            onRequestClose={closeTour}
          >
            <View
              pointerEvents="box-none"
              style={{
                flex: 1,
                position: 'relative',
              }}
            >
            {/* 4-Pane Soft Airy Frosted Cutout Scrim (Keeps the Exact Target 100% Crystal Clear & Bright!) */}
            {spotRect && (
              <>
                <View
                  pointerEvents="auto"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: Math.max(0, spotRect.y),
                    backgroundColor: 'rgba(15, 23, 42, 0.34)',
                  }}
                />
                <View
                  pointerEvents="auto"
                  style={{
                    position: 'absolute',
                    top: spotRect.y + spotRect.height,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.34)',
                  }}
                />
                <View
                  pointerEvents="auto"
                  style={{
                    position: 'absolute',
                    top: spotRect.y,
                    left: 0,
                    width: Math.max(0, spotRect.x),
                    height: spotRect.height,
                    backgroundColor: 'rgba(15, 23, 42, 0.34)',
                  }}
                />
                <View
                  pointerEvents="auto"
                  style={{
                    position: 'absolute',
                    top: spotRect.y,
                    left: spotRect.x + spotRect.width,
                    right: 0,
                    height: spotRect.height,
                    backgroundColor: 'rgba(15, 23, 42, 0.34)',
                  }}
                />
              </>
            )}

            {/* GLIDING ANIMATED SPOTLIGHT FRAME + RADAR PULSE HALO + 4 CORNER SCANNER BRACKETS */}
            {spotRect && (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: spotX,
                  top: spotY,
                  width: spotW,
                  height: spotH,
                  borderRadius: spotRadius,
                  borderWidth: 2.5,
                  borderColor: activeInfo.accentColor,
                  shadowColor: activeInfo.accentColor,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.65,
                  shadowRadius: 18,
                  elevation: 18,
                  zIndex: 101,
                }}
              >
                {/* Expanding Animated Radar Halo Ring */}
                <Animated.View
                  style={{
                    position: 'absolute',
                    top: -6,
                    left: -6,
                    right: -6,
                    bottom: -6,
                    borderRadius: activeInfo.isCircular ? 999 : 26,
                    borderWidth: 3,
                    borderColor: activeInfo.accentColor,
                    opacity: radarOpacity,
                    transform: [{ scale: radarScale }],
                  }}
                />

                {/* 4 Precision 3D Glowing Corner L-Brackets (for rectangular targets) */}
                {!activeInfo.isCircular && (
                  <>
                    <View style={{ position: 'absolute', top: -3, left: -3, width: 16, height: 16, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderTopLeftRadius: 8 }} />
                    <View style={{ position: 'absolute', top: -3, right: -3, width: 16, height: 16, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderTopRightRadius: 8 }} />
                    <View style={{ position: 'absolute', bottom: -3, left: -3, width: 16, height: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderBottomLeftRadius: 8 }} />
                    <View style={{ position: 'absolute', bottom: -3, right: -3, width: 16, height: 16, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderBottomRightRadius: 8 }} />
                  </>
                )}

                {/* Floating Live Micro-Pill Locked onto Target Edge */}
                <View
                  style={{
                    position: 'absolute',
                    top: spotRect.y > 32 ? -13 : undefined,
                    bottom: spotRect.y <= 32 ? -13 : undefined,
                    left: activeInfo.isCircular ? -36 : 12,
                    backgroundColor: activeInfo.accentColor,
                    paddingHorizontal: 9,
                    paddingVertical: 2.5,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: '#FFFFFF',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.2,
                    shadowRadius: 4,
                    elevation: 6,
                  }}
                >
                  <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.6 }} numberOfLines={1}>
                    ✨ {activeInfo.tag}
                  </Text>
                </View>
              </Animated.View>
            )}

            {/* ANCHORED LUMINOUS 3D FROSTED LIGHT-GLASS CARD (RIGHT NEXT TO THE EXACT TARGET!) */}
            <Animated.View
              onLayout={(e) => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                if (h > 80 && Math.abs(h - tooltipHeight) > 4) {
                  setTooltipHeight(h);
                }
              }}
              style={[
                {
                  position: 'absolute',
                  left: cardLeft,
                  ...(useTopPosition ? { top: anchoredTop } : { bottom: anchoredBottom }),
                  width: cardW,
                  zIndex: 105,
                  elevation: 26,
                  opacity: tooltipFade,
                  transform: [{ translateY: tooltipSlide }, { scale: tooltipScale }],
                },
              ]}
            >
              {/* Animated Bouncing Upward Frosted-Glass Pointer Arrow (Points DEAD-CENTER at Target Above!) */}
              {showUpArrow && (
                <Animated.View
                  style={{
                    marginLeft: arrowLeft,
                    marginBottom: -8,
                    zIndex: 4,
                    transform: [{ translateY: arrowBounce }],
                  }}
                >
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      backgroundColor: 'rgba(255, 255, 255, 0.96)',
                      borderTopWidth: 2,
                      borderLeftWidth: 2,
                      borderColor: activeInfo.accentColor + '85',
                      borderTopLeftRadius: 4,
                      transform: [{ rotate: '45deg' }],
                    }}
                  />
                </Animated.View>
              )}

              {/* Crystal-Clear Luminous 3D Frosted Light Glass Card (ZERO Dark Background!) */}
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.96)', 'rgba(246, 250, 255, 0.92)', 'rgba(255, 251, 240, 0.95)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[
                  {
                    borderRadius: 26,
                    padding: 17,
                    borderWidth: 1.5,
                    borderColor: 'rgba(255, 255, 255, 0.98)',
                    borderBottomWidth: 5,
                    borderBottomColor: activeInfo.accentColor + '88',
                    shadowColor: '#0D1B3E',
                    shadowOffset: { width: 0, height: 14 },
                    shadowOpacity: 0.2,
                    shadowRadius: 28,
                    elevation: 20,
                    overflow: 'hidden',
                  },
                  Platform.OS === 'web'
                    ? ({
                        backdropFilter: 'blur(28px) saturate(195%)',
                        WebkitBackdropFilter: 'blur(28px) saturate(195%)',
                        boxShadow: '0 20px 48px rgba(13, 27, 62, 0.18), inset 0 1.5px 0 rgba(255, 255, 255, 0.98)',
                      } as any)
                    : {},
                ]}
              >
                {/* One-Shot Specular Glass Glint Beam Sweep on Every Step! */}
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: -40,
                    bottom: -40,
                    width: 64,
                    backgroundColor: 'rgba(255, 255, 255, 0.58)',
                    transform: [{ translateX: glintAnim }, { rotate: '20deg' }],
                  }}
                />

                {/* Soft Pastel Glass Aura Orbs */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: -28,
                    right: -24,
                    width: 112,
                    height: 112,
                    borderRadius: 56,
                    backgroundColor: activeInfo.accentColor + '16',
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    bottom: -34,
                    left: -20,
                    width: 100,
                    height: 100,
                    borderRadius: 50,
                    backgroundColor: 'rgba(245, 166, 35, 0.13)',
                  }}
                />

                {/* Smooth Progress Track */}
                <View style={{ height: 4.5, borderRadius: 4, backgroundColor: 'rgba(13, 27, 62, 0.08)', marginBottom: 12, overflow: 'hidden' }}>
                  <LinearGradient
                    colors={activeInfo.accent}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ width: progressPct as any, height: '100%', borderRadius: 4 }}
                  />
                </View>

                {/* Header Row: 3D Sculpted Icon Medallion + Step Pill + Skip */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <LinearGradient
                      colors={activeInfo.accent}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 15,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 1.5,
                        borderColor: 'rgba(255, 255, 255, 0.8)',
                        shadowColor: activeInfo.accentColor,
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: 0.38,
                        shadowRadius: 10,
                        elevation: 6,
                      }}
                    >
                      <Ionicons name={activeInfo.icon} size={20} color="#FFFFFF" />
                    </LinearGradient>

                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={{
                            backgroundColor: activeInfo.accentColor + '18',
                            borderWidth: 1,
                            borderColor: activeInfo.accentColor + '38',
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 8,
                          }}
                        >
                          <Text style={{ fontSize: 9, fontWeight: '900', color: activeInfo.accentColor, letterSpacing: 0.7 }}>
                            {activeInfo.tag}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B' }}>
                          Step {safeStep + 1} of {totalSteps}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 15.5, fontWeight: '900', color: '#0A1633', marginTop: 2 }} numberOfLines={1}>
                        {activeInfo.title}
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={closeTour}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{
                      backgroundColor: 'rgba(13, 27, 62, 0.06)',
                      borderWidth: 1,
                      borderColor: 'rgba(13, 27, 62, 0.1)',
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 12,
                      marginLeft: 6,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569' }}>Skip</Text>
                  </TouchableOpacity>
                </View>

                {/* Crisp Readable Description */}
                <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 19, fontWeight: '500', marginBottom: 14 }}>
                  {activeInfo.desc}
                </Text>

                {/* Clickable Step Dots + 3D Frosted Glass Navigation Buttons */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                    {DASHBOARD_TOUR_STEPS.map((stItem, idx) => {
                      const isDotActive = safeStep === idx;
                      return (
                        <TouchableOpacity
                          key={stItem.key}
                          onPress={() => setTourStep(idx)}
                          hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                          style={{
                            width: isDotActive ? 18 : 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: isDotActive ? activeInfo.accentColor : 'rgba(13, 27, 62, 0.16)',
                          }}
                        />
                      );
                    })}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {safeStep > 0 && (
                      <TouchableOpacity
                        onPress={() => setTourStep((st) => Math.max(0, st - 1))}
                        activeOpacity={0.82}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 9,
                          borderRadius: 13,
                          backgroundColor: 'rgba(255, 255, 255, 0.9)',
                          borderWidth: 1,
                          borderBottomWidth: 3,
                          borderColor: '#CBD5E1',
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>← Back</Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        if (safeStep < totalSteps - 1) setTourStep((st) => st + 1);
                        else closeTour();
                      }}
                      activeOpacity={0.88}
                      style={{
                        borderRadius: 13,
                        overflow: 'hidden',
                        borderBottomWidth: 3,
                        borderBottomColor: '#B45309',
                        shadowColor: '#F5A623',
                        shadowOffset: { width: 0, height: 5 },
                        shadowOpacity: 0.34,
                        shadowRadius: 10,
                        elevation: 6,
                      }}
                    >
                      <LinearGradient
                        colors={['#FCD34D', '#F5A623', '#D97706']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={{
                          paddingHorizontal: 15,
                          paddingVertical: 9,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '900', color: '#0A1633' }}>
                          {safeStep < totalSteps - 1 ? 'Next' : 'Finish'}
                        </Text>
                        <Ionicons
                          name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'}
                          size={14}
                          color="#0A1633"
                        />
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>
                </View>
              </LinearGradient>

              {/* Animated Bouncing Downward Frosted-Glass Pointer Arrow (Points DEAD-CENTER at Target Below!) */}
              {showDownArrow && (
                <Animated.View
                  style={{
                    marginLeft: arrowLeft,
                    marginTop: -8,
                    zIndex: 4,
                    transform: [{ translateY: arrowBounce }],
                  }}
                >
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      backgroundColor: 'rgba(255, 251, 240, 0.96)',
                      borderBottomWidth: 2,
                      borderRightWidth: 2,
                      borderColor: activeInfo.accentColor + '85',
                      borderBottomRightRadius: 4,
                      transform: [{ rotate: '45deg' }],
                    }}
                  />
                </Animated.View>
              )}
            </Animated.View>
            </View>
          </Modal>
        );
      })()}

      <GlobalAnnouncementModal />
    </View>
  );
}

export default function Dashboard() {
  return (
    <ScreenErrorBoundary screenName="Dashboard">
      <DashboardContent />
    </ScreenErrorBoundary>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  scrollView: { flex: 1 },

  // ─── Premium Header ───
  headerContainer: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    position: 'relative',
  },
  decorCircle1: {
    position: 'absolute', width: 180, height: 180, borderRadius: 90,
    backgroundColor: 'rgba(245,166,35,0.06)',
    top: -60, right: -40,
  },
  decorCircle2: {
    position: 'absolute', width: 120, height: 120, borderRadius: 60,
    backgroundColor: 'rgba(79,70,229,0.08)',
    bottom: 0, left: -30,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoWrapper: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', padding: 4,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 5,
  },
  headerLogo: { width: '100%', height: '100%', borderRadius: 8 },
  brandTxt: { fontSize: 13, fontWeight: '900', color: T.white, letterSpacing: 0.5, lineHeight: 15 },
  brandSub: { fontSize: 8, fontWeight: '700', color: T.gold, letterSpacing: 1.5, lineHeight: 10 },
  bellBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  bellBadge: {
    position: 'absolute', top: 0, right: 0, minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: '#ef4444', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#06112b', paddingHorizontal: 2,
  },
  bellBadgeText: { fontSize: 7.5, fontWeight: '900', color: '#fff' },

  // Welcome row
  welcomeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  avatarWrapper: { position: 'relative' },
  avatarImage: {
    width: 48, height: 48, borderRadius: 24,
    borderWidth: 2.5, borderColor: T.gold,
    backgroundColor: T.navyMid,
  },
  avatarOnline: {
    position: 'absolute', bottom: 1, right: 1,
    width: 12, height: 12, borderRadius: 6,
    backgroundColor: '#22c55e',
    borderWidth: 2, borderColor: '#06112b',
  },
  welcomeTextCol: { flex: 1, marginLeft: 12 },
  welcomeSub: { fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: '500', marginBottom: 1 },
  welcomeName: { fontSize: 16, fontWeight: '900', color: T.white, letterSpacing: 0.2 },
  verifiedPill: {
    flexDirection: 'row', alignItems: 'center', borderRadius: 99,
    paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start',
  },
  verifiedTxt: { fontSize: 9, fontWeight: '700' },

  // ─── Floating Balance Card ───
  balanceCard: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  watermarkWrapper: { position: 'absolute', right: -20, top: -20, width: 100, height: 100, opacity: 0.05 },
  watermarkImage: { width: '100%', height: '100%' },
  cardLeft: { flex: 1.2 },
  balanceHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  balanceLabel: { fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: '600', letterSpacing: 0.3 },
  amountRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 2 },
  amountSymbol: { fontSize: 18, fontWeight: '700', color: T.white, marginRight: 1, lineHeight: 34 },
  amountMain: { fontSize: 30, fontWeight: '900', color: T.white, letterSpacing: -1 },
  amountDec: { fontSize: 16, fontWeight: '700', color: 'rgba(255,255,255,0.6)', marginBottom: 2 },
  availLabel: { fontSize: 9, color: 'rgba(255,255,255,0.35)', fontWeight: '500' },
  cardRight: { alignItems: 'stretch', gap: 8, marginLeft: 12 },
  fundBtn: {
    borderRadius: 12, overflow: 'hidden',
    shadowColor: T.gold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5,
  },
  fundBtnInner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, paddingHorizontal: 12,
  },
  fundBtnTxt: { fontSize: 11, fontWeight: '900', color: T.navy, marginLeft: 4 },
  historyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', paddingVertical: 9,
  },
  historyBtnTxt: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.8)' },

  // Banner card
  bannerCard: {
    width: W - 32, height: 56, borderRadius: 14, overflow: 'hidden',
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },

  // DB error
  dbErrorBox: {
    backgroundColor: '#fef2f2', padding: 12, borderRadius: 14, borderWidth: 1,
    borderColor: '#fee2e2', marginHorizontal: 16, marginBottom: 12, marginTop: 12,
  },
  dbErrorHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 3 },
  dbErrorTitle: { color: '#991b1b', fontWeight: '800', fontSize: 11, marginLeft: 5 },
  dbErrorText: { color: '#b91c1c', fontSize: 9, lineHeight: 13 },

  // Sections
  section: {
    backgroundColor: T.white, borderRadius: 20, padding: 14,
    marginHorizontal: 16, marginBottom: 14, marginTop: 12,
    shadowColor: T.navy, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 2,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: T.navy },
  editBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(79,70,229,0.07)',
    borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3,
  },
  editBtnTxt: { fontSize: 9.5, fontWeight: '700', color: T.indigo },
  seeAllTxt: { fontSize: 10.5, fontWeight: '700', color: T.indigo },

  // Actions grid — 4-column modernized layout
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: 8,
  },
  actionItem: {
    width: (W - 32 - 28 - 24) / 4,
    alignItems: 'center',
    marginBottom: 8,
  },
  actionIconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  actionLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: T.navy,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 12,
  },
  badgeOverlay: {
    position: 'absolute',
    top: -5,
    right: -6,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  badgeText: {
    fontSize: 6.5,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },

  // Promo Banner
  promoContainer: {
    marginHorizontal: 16, marginBottom: 14,
    shadowColor: T.navy, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 3,
  },
  promoCard: { borderRadius: 20, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', overflow: 'hidden' },
  promoLeft: { flex: 1.4 },
  promoTitle: { fontSize: 14, fontWeight: '900', color: T.white, marginBottom: 3 },
  promoDesc: { fontSize: 9.5, color: 'rgba(255,255,255,0.6)', marginBottom: 10, lineHeight: 13 },
  promoBtn: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5,
  },
  promoBtnTxt: { fontSize: 9, fontWeight: '700', color: T.white },
  promoRight: { width: 80, height: 70, position: 'relative' },
  promoGiftImage: { width: 90, height: 90, position: 'absolute', right: -10, bottom: -10 },

  // Transactions
  txRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#f1f5f9',
  },
  txIconBox: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  txTitle: { fontSize: 11, fontWeight: '800', color: T.text },
  txSub: { fontSize: 8.5, color: T.textSub, marginTop: 1 },
  txAmount: { fontSize: 11, fontWeight: '900', textAlign: 'right' },
  txDateText: { fontSize: 8, color: T.textSub, textAlign: 'right', marginTop: 2 },
  txEmpty: { alignItems: 'center', paddingVertical: 20 },
  txEmptyText: { fontSize: 10.5, color: T.textSub, fontStyle: 'italic', marginTop: 6 },
  txStatus: { fontSize: 7.5, fontWeight: '700', color: T.textSub, textAlign: 'right', marginTop: 1, textTransform: 'uppercase' },

  // Pay bills scroll
  billsScroll: { paddingRight: 8 },
  billOpCard: { alignItems: 'center', marginRight: 14, width: 50 },
  billOpGlow: {
    width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    marginBottom: 5, shadowColor: T.navy, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 5, elevation: 1,
  },
  billOpLabel: { fontSize: 8, fontWeight: '700', color: T.textSub, textAlign: 'center' },

  // Secure banner
  secureBanner: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#fef7ea', borderWidth: 1, borderColor: '#fde68a',
    borderRadius: 18, padding: 12, marginHorizontal: 16, marginBottom: 14,
  },
  secureLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  secureShield: {
    width: 32, height: 32, borderRadius: 10, backgroundColor: T.gold + '20',
    alignItems: 'center', justifyContent: 'center',
  },
  secureTitle: { fontSize: 11, fontWeight: '800', color: T.navy },
  secureDesc: { fontSize: 9, color: T.textSub, marginTop: 1 },

  // Admin Console
  adminConsoleBtn: { borderRadius: 8, overflow: 'hidden', shadowColor: '#f5a623', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 5, elevation: 2 },
  adminConsoleBtnGradient: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5 },
  adminConsoleBtnTxt: { fontSize: 9.5, fontWeight: '800', color: '#0d1b3e' },
});
