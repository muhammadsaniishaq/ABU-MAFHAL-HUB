import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TextInput,
  Modal,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../../services/supabase';
import BrandAlertModal, { AlertType, BrandAlertState } from '../../../components/BrandAlertModal';
import DynamicBanners from '../../../components/DynamicBanners';
import ErrorBoundary from '../../../components/ErrorBoundary';

interface ServiceItem {
  id: string;
  pricingId: string;
  title: string;
  shortTitle: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  tint: string;
  route: string;
  category: 'instant' | 'desk';
  badge: 'INSTANT API' | 'ASSISTED DESK';
  tagLabel: string;
  defaultPrice: number;
}

const ALL_SERVICES: ServiceItem[] = [
  // 1. Instant Automated API Services
  {
    id: 'nin',
    pricingId: 'nin_premium',
    title: 'Verify & Print Slip',
    shortTitle: 'Print Slip',
    desc: 'Digital ID cards & official slips (PDF & PNG)',
    icon: 'finger-print',
    accent: '#059669',
    tint: '#ECFDF5',
    route: '/(app)/nin-services/verify-nin',
    category: 'instant',
    badge: 'INSTANT API',
    tagLabel: 'Instant',
    defaultPrice: 120,
  },
  {
    id: 'phone',
    pricingId: 'nin_phone',
    title: 'Verify by Phone',
    shortTitle: 'NIN by Phone',
    desc: 'Instant NIN lookup via mobile phone number',
    icon: 'call',
    accent: '#0284C7',
    tint: '#F0F9FF',
    route: '/(app)/nin-services/verify-phone',
    category: 'instant',
    badge: 'INSTANT API',
    tagLabel: 'Instant',
    defaultPrice: 120,
  },
  {
    id: 'bvn',
    pricingId: 'vnin_val',
    title: 'BVN & VNIN Link',
    shortTitle: 'VNIN Link',
    desc: 'Validate BVN & link identity to NIBSS',
    icon: 'card',
    accent: '#7C3AED',
    tint: '#F5F3FF',
    route: '/(app)/nin-services/validation',
    category: 'instant',
    badge: 'INSTANT API',
    tagLabel: 'Instant',
    defaultPrice: 500,
  },

  // 2. Assisted Desk & NIMC Requests
  {
    id: 'demo',
    pricingId: 'nin_verify',
    title: 'Demographic Search',
    shortTitle: 'Demographics',
    desc: 'Lookup by Full Name, State & Date of Birth',
    icon: 'people',
    accent: '#2563EB',
    tint: '#EFF6FF',
    route: '/(app)/nin-services/demographic',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Desk',
    defaultPrice: 300,
  },
  {
    id: 'mod',
    pricingId: 'nin_mod_name',
    title: 'NIN Modification',
    shortTitle: 'Modification',
    desc: 'Update bio, Name, DOB & contact details',
    icon: 'create',
    accent: '#D97706',
    tint: '#FFFBEB',
    route: '/(app)/nin-services/modification',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Desk',
    defaultPrice: 6000,
  },
  {
    id: 'val',
    pricingId: 'nin_val_norecord',
    title: 'NIN Validation',
    shortTitle: 'Validation',
    desc: 'Fix record sync errors & NIMC no-record issues',
    icon: 'checkmark-circle',
    accent: '#0D9488',
    tint: '#F0FDFA',
    route: '/(app)/nin-services/validation',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Desk',
    defaultPrice: 700,
  },
  {
    id: 'delink',
    pricingId: 'nin_mod_phone',
    title: 'Delink Phone',
    shortTitle: 'Delink Phone',
    desc: 'Remove old mobile numbers linked to your NIN',
    icon: 'cut',
    accent: '#DC2626',
    tint: '#FEF2F2',
    route: '/(app)/nin-services/delink',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Desk',
    defaultPrice: 1500,
  },
  {
    id: 'ipe',
    pricingId: 'ipe_clearance',
    title: 'IPE Clearance',
    shortTitle: 'IPE Clear',
    desc: 'Pre-employment & institutional verification',
    icon: 'briefcase',
    accent: '#4F46E5',
    tint: '#EEF2FF',
    route: '/(app)/nin-services/ipe-clearance',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Desk',
    defaultPrice: 500,
  },
  {
    id: 'track',
    pricingId: 'pers_status',
    title: 'Tracking Status',
    shortTitle: 'Status Check',
    desc: 'Check progress of ongoing modification or slip',
    icon: 'shield-checkmark',
    accent: '#16A34A',
    tint: '#F0FDF4',
    route: '/(app)/nin-services/tracking',
    category: 'desk',
    badge: 'ASSISTED DESK',
    tagLabel: 'Free',
    defaultPrice: 0,
  },
];

const formatNaira = (val: number | string | null | undefined): string => {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '0.00';
  try {
    return num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
};

function NINServicesContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: winHeight } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isWebDesktop = isWeb && windowWidth >= 768;
  const hasBottomTabBar = !isWebDesktop;
  const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;

  const [userBalance, setUserBalance] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [filterTab, setFilterTab] = useState<'all' | 'instant' | 'desk'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [serviceStatuses, setServiceStatuses] = useState<Record<string, { status: string; msg?: string }>>({});
  const [globalNINStatus, setGlobalNINStatus] = useState<'active' | 'maintenance' | 'hidden'>('active');
  const [globalNINMsg, setGlobalNINMsg] = useState('Gateway is undergoing maintenance. Services will resume shortly.');

  const [alertConfig, setAlertConfig] = useState<BrandAlertState>({
    visible: false,
    title: '',
    message: '',
    type: 'info',
    buttonText: 'OK',
  });

  // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine ──
  type NinTourKey = 'wallet' | 'hero' | 'grid' | 'history' | 'support';
  type SpotRect = { x: number; y: number; width: number; height: number };
  const [showTour, setShowTour] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
  const [tooltipHeight, setTooltipHeight] = useState<number>(232);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const scrollOffsetRef = useRef<number>(0);
  const headerBottomRef = useRef<number>(175);
  const targetRefs = useRef<Partial<Record<NinTourKey, any>>>({});
  const sectionYRef = useRef<{ hero: number; grid: number; history: number; support: number }>({
    hero: 0,
    grid: 240,
    history: 600,
    support: 760,
  });

  // Motion & 3D Spring Animations
  const spotlightScale = useRef(new Animated.Value(1)).current;
  const spotX = useRef(new Animated.Value(16)).current;
  const spotY = useRef(new Animated.Value(60)).current;
  const spotW = useRef(new Animated.Value(140)).current;
  const spotH = useRef(new Animated.Value(60)).current;
  const radarScale = useRef(new Animated.Value(1)).current;
  const radarOpacity = useRef(new Animated.Value(0)).current;
  const tooltipSlide = useRef(new Animated.Value(22)).current;
  const tooltipScale = useRef(new Animated.Value(0.92)).current;
  const tooltipFade = useRef(new Animated.Value(0)).current;
  const glintAnim = useRef(new Animated.Value(-140)).current;
  const arrowBounce = useRef(new Animated.Value(0)).current;
  const hasMeasuredOnceRef = useRef(false);

  const headerShimmer = useRef(new Animated.Value(-1)).current;
  const heroFlipAnim = useRef(new Animated.Value(0)).current;
  const heroSheen = useRef(new Animated.Value(-160)).current;
  const staticOne = useRef(new Animated.Value(1)).current;
  const enter1 = useRef(new Animated.Value(0)).current;
  const enter2 = useRef(new Animated.Value(0)).current;
  const enter3 = useRef(new Animated.Value(0)).current;

  // Staggered 3D cascade entrance on screen open
  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    Animated.stagger(80, [
      Animated.spring(enter1, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
      Animated.spring(enter2, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
      Animated.spring(enter3, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
    ]).start();
    setTimeout(() => {
      Animated.timing(heroSheen, { toValue: 480, duration: 920, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }).start();
    }, 420);
  }, [enter1, enter2, enter3, heroSheen]);

  // Native-only diagonal header sheen
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const shimmer = Animated.loop(
      Animated.sequence([
        Animated.timing(headerShimmer, { toValue: 1.5, duration: 2800, useNativeDriver: true }),
        Animated.delay(2400),
        Animated.timing(headerShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
      ])
    );
    shimmer.start();
    return () => shimmer.stop();
  }, [headerShimmer]);

  const handleFlipHeroCard = () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const next = !isCardFlipped;
    setIsCardFlipped(next);
    const useNative = Platform.OS !== 'web';
    heroSheen.setValue(-160);
    Animated.parallel([
      Animated.spring(heroFlipAnim, { toValue: next ? 1 : 0, friction: 7, tension: 65, useNativeDriver: useNative }),
      Animated.timing(heroSheen, { toValue: 480, duration: 760, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
    ]).start();
  };

  const fetchWalletAndRecent = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await Promise.allSettled([
        supabase
          .from('profiles')
          .select('balance')
          .eq('id', user.id)
          .maybeSingle()
          .then(({ data }) => {
            if (data) setUserBalance(Number(data.balance || 0));
          }),
        supabase
          .from('transactions')
          .select('id, type, amount, reference, description, status, created_at')
          .eq('user_id', user.id)
          .or('type.ilike.%nin%,description.ilike.%NIN%,description.ilike.%IPE%,description.ilike.%VNIN%')
          .order('created_at', { ascending: false })
          .limit(4)
          .then(({ data }) => {
            if (data && Array.isArray(data)) setRecentOrders(data);
          }),
      ]);
    } catch (e) {
      console.warn('Failed to load wallet balance', e);
    }
  }, []);

  const fetchPricesAndStatuses = useCallback(async () => {
    try {
      const map: Record<string, { status: string; msg?: string }> = {};
      const priceMap: Record<string, number> = {};

      const { data: configData } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['nin_service_controls', 'nin_global_status', 'nin_global_maintenance_msg']);

      if (configData && configData.length > 0) {
        configData.forEach(row => {
          if (row.key === 'nin_global_status' && typeof row.value === 'string') {
            setGlobalNINStatus(row.value as any);
          } else if (row.key === 'nin_global_maintenance_msg' && typeof row.value === 'string') {
            setGlobalNINMsg(row.value);
          } else if (row.key === 'nin_service_controls' && row.value) {
            try {
              const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
              if (parsed?.global_status) setGlobalNINStatus(parsed.global_status);
              if (parsed?.global_maintenance_msg) setGlobalNINMsg(parsed.global_maintenance_msg);
              if (parsed?.services && typeof parsed.services === 'object') {
                for (const [k, v] of Object.entries(parsed.services as Record<string, any>)) {
                  map[k] = {
                    status: v.status || 'active',
                    msg: v.maintenance_msg || v.maintenance_message || 'Service is temporarily under maintenance.',
                  };
                }
              }
            } catch (_) {}
          }
        });
      }

      const { data: priceData } = await supabase
        .from('service_pricing')
        .select('id, cost_price, markup_price, status, maintenance_msg')
        .eq('service_category', 'nin');

      if (priceData && Array.isArray(priceData)) {
        for (const item of priceData) {
          const cost = parseFloat(item.cost_price?.toString() || '0');
          const markup = parseFloat(item.markup_price?.toString() || '0');
          priceMap[item.id] = cost + markup;

          const st = item.status || 'active';
          map[item.id] = {
            status: st,
            msg: item.maintenance_msg || (st === 'maintenance' ? 'Service is temporarily under maintenance.' : undefined),
          };
        }
      }

      setServiceStatuses(map);
      setPrices(priceMap);
    } catch (e) {
      console.warn('Error fetching prices and statuses', e);
    }
  }, []);

  useEffect(() => {
    fetchWalletAndRecent();
    fetchPricesAndStatuses();
  }, [fetchWalletAndRecent, fetchPricesAndStatuses]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchWalletAndRecent(), fetchPricesAndStatuses()]);
    setRefreshing(false);
  }, [fetchWalletAndRecent, fetchPricesAndStatuses]);

  const showAlert = (
    title: string,
    message: string,
    type: AlertType = 'info',
    buttonText: string = 'OK',
    onConfirm?: () => void,
    showCancel: boolean = false,
    cancelText: string = 'Cancel'
  ) => {
    try {
      if (type === 'warning' || type === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setAlertConfig({ visible: true, title, message, type, buttonText, onConfirm, showCancel, cancelText });
  };

  const handleServicePress = (service: ServiceItem) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}

    if (globalNINStatus === 'maintenance') {
      showAlert('Gateway Maintenance', globalNINMsg, 'warning');
      return;
    }

    const statusObj = serviceStatuses[service.pricingId] || serviceStatuses[service.id];
    if (statusObj && (statusObj.status === 'maintenance' || statusObj.status === 'inactive')) {
      showAlert(
        `${service.title} - Maintenance`,
        statusObj.msg || 'This service is currently undergoing routine maintenance. Please try again shortly.',
        'warning'
      );
      return;
    }

    const price = prices[service.pricingId] !== undefined ? prices[service.pricingId] : service.defaultPrice;
    if (userBalance !== null && userBalance < price && price > 0) {
      showAlert(
        'Insufficient Wallet Balance',
        `This service requires ₦${price.toLocaleString()}. Your current wallet balance is ₦${formatNaira(userBalance)}. Please top up your wallet.`,
        'warning',
        'Top Up Wallet',
        () => router.push('/(app)/wallet'),
        true,
        'Cancel'
      );
      return;
    }

    router.push(service.route as any);
  };

  const isVisible = useCallback(
    (service: ServiceItem) => {
      if (globalNINStatus === 'hidden') return false;
      const s = serviceStatuses[service.pricingId] || serviceStatuses[service.id];
      if (s?.status === 'hidden') return false;
      return true;
    },
    [globalNINStatus, serviceStatuses]
  );

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_SERVICES.filter(service => {
      if (!isVisible(service)) return false;
      if (filterTab === 'instant' && service.category !== 'instant') return false;
      if (filterTab === 'desk' && service.category !== 'desk') return false;
      if (q && !service.title.toLowerCase().includes(q) && !service.shortTitle.toLowerCase().includes(q) && !service.desc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [isVisible, filterTab, searchQuery]);

  const heroService = ALL_SERVICES[0];
  const heroMaint = serviceStatuses[heroService.pricingId]?.status === 'maintenance';

  // 3D Hero Flip Interpolations
  const flipRotateY = heroFlipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '90deg', '0deg'],
  });
  const flipScale = heroFlipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.94, 1],
  });

  // ── 5-STEP LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ──
  const NIN_TOUR_STEPS = useMemo(
    () => [
      {
        key: 'wallet' as NinTourKey,
        icon: 'wallet' as const,
        accent: ['#F5A623', '#D4890E'] as [string, string],
        accentColor: '#D97706',
        tag: 'NIMC GATEWAY',
        title: 'Live Wallet & NIMC Status',
        desc: 'Monitor your live wallet balance, check official NIMC gateway status, and jump straight to your NIN slip history anytime.',
      },
      {
        key: 'hero' as NinTourKey,
        icon: 'finger-print' as const,
        accent: ['#10B981', '#047857'] as [string, string],
        accentColor: '#059669',
        tag: '3D DIGITAL ID CARD',
        title: 'Verify & Print Official Slips',
        desc: 'Tap "Flip 3D" to preview slip guarantees, or tap "Verify Now" to generate Premium Plastic Card, Improved, Standard & Regular PDF/PNG slips!',
      },
      {
        key: 'grid' as NinTourKey,
        icon: 'grid' as const,
        accent: ['#0EA5E9', '#0369A1'] as [string, string],
        accentColor: '#0284C7',
        tag: 'ALL 9 NIN SERVICES',
        title: 'Instant API & Assisted Desk',
        desc: 'Filter between Instant API lookups (Slip Print, NIN by Phone, VNIN Link) and Assisted NIMC Desk (Modification, Validation, Delink, IPE & Tracking).',
      },
      {
        key: 'history' as NinTourKey,
        icon: 'albums' as const,
        accent: ['#8B5CF6', '#6D28D9'] as [string, string],
        accentColor: '#7C3AED',
        tag: 'SLIPS & REQUESTS',
        title: 'My NIN History & Vault',
        desc: 'Access previously verified NIN slips, re-download HD PDFs, or track ongoing modification and IPE clearance requests in 1 tap.',
      },
      {
        key: 'support' as NinTourKey,
        icon: 'headset' as const,
        accent: ['#0D1B3E', '#2563EB'] as [string, string],
        accentColor: '#2563EB',
        tag: '24/7 IDENTITY DESK',
        title: 'Auto-Refund & Live Support',
        desc: 'Every NIN request is backed by Auto-Refund protection if a record fails, plus 24/7 live specialist support right from this hub.',
      },
    ],
    []
  );

  const measureTarget = useCallback(
    (key: NinTourKey, rawForScroll = false): Promise<SpotRect | null> => {
      return new Promise((resolve) => {
        const node = targetRefs.current[key];
        if (!node) {
          resolve(null);
          return;
        }

        const pad = 6;
        const isScrollSection = key !== 'wallet';
        const minTopEdge = isScrollSection ? Math.max(headerBottomRef.current - 2, 145) : 6;
        const maxBottomEdge = isScrollSection
          ? Math.max(minTopEdge + 80, winHeight - (hasBottomTabBar ? 95 : 24))
          : winHeight - 6;

        const clampRect = (rx: number, ry: number, rw: number, rh: number): SpotRect | null => {
          if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 4 || rh <= 4) return null;
          if (rawForScroll) {
            return { x: rx, y: ry, width: rw, height: rh };
          }
          const x = Math.max(4, Math.min(windowWidth - 28, rx - pad));
          const visibleTop = Math.max(minTopEdge, Math.min(winHeight - 40, ry - pad));
          const visibleBottom = Math.min(maxBottomEdge, ry + rh + pad);
          const w = Math.min(windowWidth - x - 4, rw + pad * 2);
          const rawH = Math.max(32, visibleBottom - visibleTop);
          const maxCapH = isScrollSection ? Math.round(winHeight * 0.38) : Math.round(winHeight * 0.44);
          const h = Math.min(rawH, Math.max(76, maxCapH));
          return { x, y: visibleTop, width: Math.max(24, w), height: Math.max(28, h) };
        };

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
    [winHeight, windowWidth, hasBottomTabBar]
  );

  useEffect(() => {
    if (!showTour) {
      spotlightScale.setValue(1);
      hasMeasuredOnceRef.current = false;
      setSpotRect(null);
      return;
    }

    let cancelled = false;
    const safeIdx = Math.min(tourStep, Math.max(0, NIN_TOUR_STEPS.length - 1));
    const activeStep = NIN_TOUR_STEPS[safeIdx];
    const activeKey = activeStep?.key;

    const isTopOrFixed = activeKey === 'wallet' || activeKey === 'hero';
    const scrollTargetIntoView = async () => {
      if (isTopOrFixed) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (!activeKey) return;
      const desiredTop = Math.max(headerBottomRef.current, 165) + 12;
      const preMeasured = await measureTarget(activeKey, true);
      if (preMeasured) {
        const nextY = Math.max(0, scrollOffsetRef.current + (preMeasured.y - desiredTop));
        scrollViewRef.current?.scrollTo({ y: nextY, animated: true });
      } else if (sectionYRef.current[activeKey] !== undefined) {
        const fallbackY = Math.max(0, sectionYRef.current[activeKey] - 12);
        scrollViewRef.current?.scrollTo({ y: fallbackY, animated: true });
      }
    };
    scrollTargetIntoView();

    const runStepLockAndAnimate = async () => {
      if (cancelled || !activeKey) return;
      const measured = await measureTarget(activeKey, false);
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
          Animated.parallel([
            Animated.spring(spotX, { toValue: measured.x, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotY, { toValue: measured.y, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotW, { toValue: measured.width, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotH, { toValue: measured.height, friction: 8, tension: 72, useNativeDriver: false }),
          ]).start();
        }
      }

      spotlightScale.setValue(0.96);
      tooltipSlide.setValue(14);
      tooltipScale.setValue(0.95);
      tooltipFade.setValue(0.9);
      glintAnim.setValue(-140);
      arrowBounce.setValue(0);

      Animated.parallel([
        Animated.spring(spotlightScale, { toValue: 1.022, friction: 5.5, tension: 82, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(tooltipSlide, { toValue: 0, friction: 7, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(tooltipScale, { toValue: 1, friction: 6.5, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(tooltipFade, { toValue: 1, duration: 240, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(glintAnim, { toValue: 480, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
        Animated.sequence([
          ...[0, 1, 2].map(() =>
            Animated.sequence([
              Animated.parallel([
                Animated.timing(radarScale, { toValue: 1.01, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0.75, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
              ]),
              Animated.parallel([
                Animated.timing(radarScale, { toValue: 1.08, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
              ]),
            ])
          ),
        ]),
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

    const delayMs = isTopOrFixed ? 100 : 320;
    const t1 = setTimeout(runStepLockAndAnimate, delayMs);
    const t2 = !isTopOrFixed
      ? setTimeout(async () => {
          if (cancelled || !activeKey) return;
          const recheck = await measureTarget(activeKey, false);
          if (cancelled || !recheck) return;
          setSpotRect(recheck);
          Animated.parallel([
            Animated.spring(spotX, { toValue: recheck.x, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotY, { toValue: recheck.y, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotW, { toValue: recheck.width, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotH, { toValue: recheck.height, friction: 9, tension: 80, useNativeDriver: false }),
          ]).start();
        }, 620)
      : null;

    return () => {
      cancelled = true;
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [showTour, tourStep, NIN_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

  useEffect(() => {
    AsyncStorage.getItem('@nin_spotlight_tour_v1')
      .then((val) => {
        if (!val) {
          setTimeout(() => setShowTour(true), 850);
        }
      })
      .catch(() => {});
  }, []);

  const closeTour = () => {
    setShowTour(false);
    setSpotRect(null);
    hasMeasuredOnceRef.current = false;
    spotlightScale.setValue(1);
    AsyncStorage.setItem('@nin_spotlight_tour_v1', '1').catch(() => {});
  };

  const getSpotlightAnimStyle = (key: NinTourKey, enterAnim?: Animated.Value) => {
    const activeKey = NIN_TOUR_STEPS[Math.min(tourStep, NIN_TOUR_STEPS.length - 1)]?.key;
    const isCurrent = showTour && activeKey === key;
    const transformList: any[] = [];
    if (enterAnim) {
      transformList.push({
        translateY: enterAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [18, 0],
        }),
      });
    }
    transformList.push({ scale: isCurrent ? spotlightScale : staticOne });

    if (!showTour) {
      return {
        ...(enterAnim ? { opacity: enterAnim } : {}),
        transform: transformList,
      } as any;
    }
    if (isCurrent) {
      return {
        opacity: 1,
        transform: transformList,
        zIndex: 45,
      } as any;
    }
    return {
      ...(enterAnim ? { opacity: enterAnim } : {}),
      transform: transformList,
    } as any;
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* ── 1. FLAGSHIP 3D MOTION NAVY HEADER ── */}
      <LinearGradient
        onLayout={(e) => {
          headerBottomRef.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
        }}
        colors={['#040A1C', '#0D1B3E', '#19357A']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          {
            paddingTop: headerTopPadding,
            paddingBottom: 14,
            paddingHorizontal: 16,
            borderBottomLeftRadius: 28,
            borderBottomRightRadius: 28,
            borderBottomWidth: 3,
            borderBottomColor: 'rgba(245, 166, 35, 0.42)',
            overflow: 'hidden',
            shadowColor: '#040A1C',
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.28,
            shadowRadius: 16,
            elevation: 10,
          },
          isWeb && styles.webPageContainer,
        ]}
      >
        <View pointerEvents="none" style={{ position: 'absolute', right: -28, top: -26, width: 132, height: 132, borderRadius: 66, borderWidth: 14, borderColor: 'rgba(245, 166, 35, 0.12)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: -34, bottom: -36, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(16, 185, 129, 0.10)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 24, right: 24, height: 1.5, backgroundColor: 'rgba(255, 255, 255, 0.16)' }} />
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -40,
            bottom: -40,
            width: 68,
            backgroundColor: 'rgba(255, 255, 255, 0.07)',
            transform: [
              { translateX: headerShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-220, 420] }) },
              { rotate: '22deg' },
            ],
          }}
        />

        {/* Top Row: 3D Back • Title & Live Wallet Pill • 3D Guide Button */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={{
              width: 40,
              height: 40,
              borderRadius: 13,
              backgroundColor: 'rgba(255,255,255,0.11)',
              borderWidth: 1,
              borderBottomWidth: 3,
              borderColor: 'rgba(255,255,255,0.20)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={19} color="#FFFFFF" />
          </TouchableOpacity>

          <Animated.View
            ref={(el) => { targetRefs.current.wallet = el; }}
            collapsable={false}
            style={[{ alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2 }, getSpotlightAnimStyle('wallet')]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="finger-print" size={15} color="#F5A623" />
              <Text style={{ fontSize: 17, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 }}>
                NIN Services
              </Text>
              <View
                style={{
                  backgroundColor: globalNINStatus === 'maintenance' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(34, 197, 94, 0.22)',
                  borderWidth: 1,
                  borderColor: globalNINStatus === 'maintenance' ? 'rgba(248, 113, 113, 0.5)' : 'rgba(74, 222, 128, 0.45)',
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 7,
                }}
              >
                <Text style={{ fontSize: 8.5, fontWeight: '900', color: globalNINStatus === 'maintenance' ? '#FCA5A5' : '#4ADE80', letterSpacing: 0.5 }}>
                  {globalNINStatus === 'maintenance' ? 'MAINT' : 'NIMC'}
                </Text>
              </View>
            </View>

            {userBalance !== null && (
              <TouchableOpacity
                onPress={() => router.push('/(app)/wallet')}
                activeOpacity={0.82}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: 4,
                  backgroundColor: 'rgba(245, 166, 35, 0.18)',
                  paddingHorizontal: 11,
                  paddingVertical: 3,
                  borderRadius: 13,
                  borderWidth: 1,
                  borderBottomWidth: 2,
                  borderColor: 'rgba(245, 166, 35, 0.45)',
                }}
              >
                <Ionicons name="wallet" size={11.5} color="#F5A623" style={{ marginRight: 5 }} />
                <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#FDE68A', letterSpacing: 0.2 }}>
                  ₦{formatNaira(userBalance)}
                </Text>
              </TouchableOpacity>
            )}
          </Animated.View>

          <TouchableOpacity
            onPress={() => {
              setTourStep(0);
              setShowTour(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 38,
              paddingHorizontal: 10,
              borderRadius: 13,
              backgroundColor: 'rgba(245, 166, 35, 0.20)',
              borderWidth: 1,
              borderBottomWidth: 3,
              borderColor: 'rgba(245, 166, 35, 0.52)',
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="sparkles" size={14} color="#FDE047" />
            <Text style={{ fontSize: 11, fontWeight: '900', color: '#FDE68A' }}>Guide</Text>
          </TouchableOpacity>
        </View>

        {/* Sub-Bar: Official NIMC Live Indicator + Quick Slips History Pill */}
        <View
          style={{
            marginTop: 11,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(255,255,255,0.08)',
            borderRadius: 14,
            paddingVertical: 7,
            paddingHorizontal: 11,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: globalNINStatus === 'maintenance' ? '#EF4444' : '#4ADE80' }} />
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#E2E8F0' }}>
              {globalNINStatus === 'maintenance' ? 'NIMC Gateway Maintenance' : 'Official NIMC Gateway • Online'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(app)/nin-services/history' as any)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245, 166, 35, 0.22)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)' }}
            activeOpacity={0.8}
          >
            <Ionicons name="time-outline" size={12} color="#FDE047" />
            <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FDE68A' }}>My Slips</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* ── MAIN SCROLL CONTENT ── */}
      <ScrollView
        ref={scrollViewRef}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
        style={{ flex: 1 }}
        contentContainerStyle={[
          { paddingHorizontal: 15, paddingTop: 14, paddingBottom: hasBottomTabBar ? 125 : 48 },
          isWeb && styles.webPageContainer,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0D1B3E" />}
      >
        <DynamicBanners placement="nin" />

        {/* Global Maintenance Banner */}
        {globalNINStatus === 'maintenance' && (
          <View style={styles.globalMaintBanner}>
            <Ionicons name="construct-outline" size={18} color="#D97706" />
            <View style={{ flex: 1 }}>
              <Text style={styles.globalMaintTitle}>Gateway Maintenance</Text>
              <Text style={styles.globalMaintDesc}>{globalNINMsg}</Text>
            </View>
          </View>
        )}

        {/* ── 2. FLAGSHIP 3D FLIPPABLE DIGITAL NIMC IDENTITY CARD ── */}
        {isVisible(heroService) && (
          <Animated.View
            ref={(el) => { targetRefs.current.hero = el; }}
            collapsable={false}
            onLayout={(e) => {
              sectionYRef.current.hero = e.nativeEvent.layout.y;
            }}
            style={[{ marginBottom: 14 }, getSpotlightAnimStyle('hero', enter1)]}
          >
            <Animated.View
              style={{
                transform: [
                  { perspective: 1100 },
                  { scale: flipScale },
                  { rotateY: flipRotateY },
                ],
              }}
            >
              <View
                style={{
                  borderRadius: 24,
                  overflow: 'hidden',
                  borderWidth: 1.5,
                  borderBottomWidth: 5.5,
                  borderColor: 'rgba(245, 166, 35, 0.58)',
                  shadowColor: '#064E3B',
                  shadowOffset: { width: 0, height: 12 },
                  shadowOpacity: 0.28,
                  shadowRadius: 18,
                  elevation: 10,
                }}
              >
                <LinearGradient
                  colors={['#064E3B', '#0D1B3E', '#050B1D']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ padding: 17, minHeight: 196, justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}
                >
                  {/* 3D Decorative Security Rings & Specular Glint Sweep */}
                  <View pointerEvents="none" style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: 70, borderWidth: 15, borderColor: 'rgba(245, 166, 35, 0.10)' }} />
                  <View pointerEvents="none" style={{ position: 'absolute', left: -24, bottom: -32, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(16, 185, 129, 0.14)' }} />
                  <Animated.View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: -45,
                      bottom: -45,
                      width: 64,
                      backgroundColor: 'rgba(255, 255, 255, 0.16)',
                      transform: [{ translateX: heroSheen }, { rotate: '22deg' }],
                    }}
                  />

                  {!isCardFlipped ? (
                    <>
                      {/* Front Top Row */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(245, 166, 35, 0.18)', borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.4)', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 8 }}>
                          <Ionicons name="flash" size={10.5} color="#FDE047" />
                          <Text style={{ fontSize: 9, fontWeight: '900', color: '#FDE68A', letterSpacing: 0.6 }}>INSTANT API • OFFICIAL NIMC</Text>
                        </View>

                        <TouchableOpacity
                          onPress={handleFlipHeroCard}
                          activeOpacity={0.8}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 8.5, paddingVertical: 3.5, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}
                        >
                          <Ionicons name="sync" size={11} color="#FDE047" />
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#FFFFFF' }}>Flip 3D</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Front Middle */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                        <LinearGradient
                          colors={['#FDE68A', '#F5A623', '#B45309']}
                          style={{ width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#FEF08A' }}
                        >
                          <Ionicons name="finger-print" size={28} color="#060D21" />
                        </LinearGradient>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 16.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.2 }}>
                            {heroService.title}
                          </Text>
                          <Text style={{ fontSize: 11, color: '#CBD5E1', marginTop: 2, lineHeight: 15 }}>
                            {heroService.desc}
                          </Text>
                          {/* 4 Official Slip Formats Chips */}
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4.5, marginTop: 7 }}>
                            {['Premium ID', 'Improved', 'Standard', 'PDF & PNG'].map((tag) => (
                              <View key={tag} style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6.5, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}>
                                <Text style={{ fontSize: 8.5, fontWeight: '800', color: '#E2E8F0' }}>{tag}</Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      </View>

                      {/* Front Footer CTA */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Ionicons name="shield-checkmark" size={14} color="#4ADE80" />
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#86EFAC' }}>
                            {heroMaint ? 'Under Maintenance' : '100% Auto-Refund Safe'}
                          </Text>
                        </View>

                        <TouchableOpacity
                          onPress={() => handleServicePress(heroService)}
                          activeOpacity={0.85}
                          style={{ borderRadius: 11, overflow: 'hidden', borderBottomWidth: 2.5, borderBottomColor: '#B45309' }}
                        >
                          <LinearGradient
                            colors={['#FCD34D', '#F5A623']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, paddingVertical: 7 }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#060D21' }}>Verify Now</Text>
                            <Ionicons name="arrow-forward" size={13} color="#060D21" />
                          </LinearGradient>
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : (
                    <>
                      {/* Back Face: Official Slip Guarantees & Speed Specs */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="shield-checkmark" size={15} color="#4ADE80" />
                          <Text style={{ fontSize: 11, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.6 }}>
                            NIMC IDENTITY GUARANTEE
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={handleFlipHeroCard}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245,166,35,0.22)', paddingHorizontal: 8.5, paddingVertical: 3.5, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(245,166,35,0.45)' }}
                        >
                          <Ionicons name="sync" size={11} color="#FDE047" />
                          <Text style={{ fontSize: 9, fontWeight: '900', color: '#FDE68A' }}>Front</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                        <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 12, padding: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
                          <Text style={{ fontSize: 8.5, fontWeight: '800', color: '#FDE68A' }}>VERIFICATION SPEED</Text>
                          <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#FFFFFF', marginTop: 2 }}>{'< 3 Seconds'}</Text>
                          <Text style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Direct NIMC lookup</Text>
                        </View>
                        <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 12, padding: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
                          <Text style={{ fontSize: 8.5, fontWeight: '800', color: '#86EFAC' }}>PRINT QUALITY</Text>
                          <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#FFFFFF', marginTop: 2 }}>HD PDF & PNG</Text>
                          <Text style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Bank & PVC Ready</Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: 9 }}>
                        <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#E2E8F0' }}>
                          🛡️ Failed lookups never debit your wallet
                        </Text>
                        <TouchableOpacity
                          onPress={() => handleServicePress(heroService)}
                          style={{ backgroundColor: '#F5A623', paddingHorizontal: 11, paddingVertical: 6, borderRadius: 9 }}
                        >
                          <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#060D21' }}>Start →</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                </LinearGradient>
              </View>
            </Animated.View>
          </Animated.View>
        )}

        {/* ── 3. ALL 9 NIN SERVICES: SEARCH + 3D FILTER TABS + 3D FLOATING GRID ── */}
        <Animated.View
          ref={(el) => { targetRefs.current.grid = el; }}
          collapsable={false}
          onLayout={(e) => {
            sectionYRef.current.grid = e.nativeEvent.layout.y;
          }}
          style={[{ marginBottom: 14 }, getSpotlightAnimStyle('grid', enter2)]}
        >
          {/* Header + Segmented 3D Filter Tabs */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="grid" size={12} color="#FDE047" />
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                All NIN Services ({filteredServices.length})
              </Text>
            </View>

            <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 10, padding: 2.5 }}>
              {([
                { id: 'all', label: 'All' },
                { id: 'instant', label: 'Instant' },
                { id: 'desk', label: 'Desk' },
              ] as const).map(tab => {
                const active = filterTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => {
                      try { Haptics.selectionAsync(); } catch {}
                      setFilterTab(tab.id);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4.5,
                      borderRadius: 7.5,
                      backgroundColor: active ? '#0D1B3E' : 'transparent',
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: active ? '900' : '700', color: active ? '#FDE047' : '#475569' }}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Compact Service Search Bar */}
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 13, paddingHorizontal: 11, height: 39, marginBottom: 11, borderWidth: 1, borderColor: '#E2E8F0' }}>
            <Ionicons name="search-outline" size={15} color="#94A3B8" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search NIN service (e.g. Slip, Phone, Modification, Delink)..."
              placeholderTextColor="#94A3B8"
              style={{ flex: 1, marginLeft: 7, fontSize: 12, fontWeight: '600', color: '#0F172A' }}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={15} color="#CBD5E1" />
              </TouchableOpacity>
            )}
          </View>

          {/* 3-Column 3D Floating Beveled Service Cards Grid (NO Cluttered Prices on Front!) */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {filteredServices.map(service => {
              const isMaint = serviceStatuses[service.pricingId]?.status === 'maintenance';
              return (
                <TouchableOpacity
                  key={service.id}
                  onPress={() => handleServicePress(service)}
                  activeOpacity={0.8}
                  style={{
                    width: '31.5%',
                    borderRadius: 18,
                    overflow: 'hidden',
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderBottomWidth: 4,
                    borderColor: isMaint ? '#FECACA' : '#CBD5E1',
                    shadowColor: '#0D1B3E',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.08,
                    shadowRadius: 7,
                    elevation: 3,
                    opacity: isMaint ? 0.65 : 1,
                  }}
                >
                  {/* Top Category Accent Strip */}
                  <View style={{ height: 3, backgroundColor: isMaint ? '#EF4444' : service.accent }} />
                  <LinearGradient
                    colors={['#FFFFFF', '#F8FAFC']}
                    style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 6, minHeight: 114 }}
                  >
                    {/* Live Status Micro-Pill */}
                    <View style={{ position: 'absolute', top: 7, right: 7 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isMaint ? '#EF4444' : '#22C55E' }} />
                    </View>

                    {/* 3D Sculpted Icon Medallion */}
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 15,
                        backgroundColor: service.tint,
                        borderWidth: 1.5,
                        borderBottomWidth: 3,
                        borderColor: service.accent + '45',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 8,
                      }}
                    >
                      <Ionicons name={service.icon} size={21} color={service.accent} />
                    </View>

                    <Text style={{ fontSize: 11, fontWeight: '900', color: '#0F172A', textAlign: 'center', lineHeight: 14 }} numberOfLines={2}>
                      {service.shortTitle}
                    </Text>

                    <View
                      style={{
                        marginTop: 5,
                        paddingHorizontal: 6,
                        paddingVertical: 1.5,
                        borderRadius: 6,
                        backgroundColor: isMaint ? '#FEF2F2' : service.category === 'instant' ? '#ECFDF5' : '#FEF3C7',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 7.5,
                          fontWeight: '900',
                          color: isMaint ? '#DC2626' : service.category === 'instant' ? '#047857' : '#B45309',
                        }}
                      >
                        {isMaint ? 'MAINT' : service.tagLabel.toUpperCase()}
                      </Text>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>

        {/* ── 4. RECENT NIN REQUESTS VAULT OR 3-STEP HOW IT WORKS CARD ── */}
        <Animated.View
          ref={(el) => { targetRefs.current.history = el; }}
          collapsable={false}
          onLayout={(e) => {
            sectionYRef.current.history = e.nativeEvent.layout.y;
          }}
          style={[{ marginBottom: 14 }, getSpotlightAnimStyle('history', enter3)]}
        >
          {recentOrders.length > 0 ? (
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 19, padding: 13, borderWidth: 1, borderBottomWidth: 3.5, borderColor: '#CBD5E1' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="albums" size={15} color="#0D1B3E" />
                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A' }}>Recent NIN Slips & Orders</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/(app)/nin-services/history' as any)}>
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#2563EB' }}>View All →</Text>
                </TouchableOpacity>
              </View>
              {recentOrders.slice(0, 3).map((tx, idx) => (
                <TouchableOpacity
                  key={tx.id || idx}
                  onPress={() => router.push('/(app)/nin-services/history' as any)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 7.5,
                    borderTopWidth: idx > 0 ? 1 : 0,
                    borderTopColor: '#F1F5F9',
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                      {tx.description || 'NIN Identity Request'}
                    </Text>
                    <Text style={{ fontSize: 9.5, color: '#64748B', marginTop: 1 }}>{tx.reference}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#0D1B3E' }}>
                      ₦{Number(tx.amount || 0).toLocaleString()}
                    </Text>
                    <Text style={{ fontSize: 8.5, fontWeight: '800', color: tx.status === 'success' ? '#16A34A' : '#D97706', textTransform: 'uppercase' }}>
                      {tx.status || 'Done'}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 19, padding: 13, borderWidth: 1, borderBottomWidth: 3.5, borderColor: '#CBD5E1' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A' }}>
                  How Official NIMC Slips Work
                </Text>
                <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 }}>
                  <Text style={{ fontSize: 9, fontWeight: '900', color: '#059669' }}>3 EASY STEPS</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 7 }}>
                {[
                  { n: '1', title: 'Choose Service', desc: 'Pick Print Slip, Phone Lookup or Desk' },
                  { n: '2', title: 'Enter Details', desc: 'Provide 11-digit NIN or mobile line' },
                  { n: '3', title: 'Download HD', desc: 'Instant PDF/PNG ID card & slip' },
                ].map((st) => (
                  <View key={st.n} style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 12, padding: 9, borderWidth: 1, borderColor: '#E2E8F0' }}>
                    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center', marginBottom: 5 }}>
                      <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>{st.n}</Text>
                    </View>
                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#0F172A' }}>{st.title}</Text>
                    <Text style={{ fontSize: 9, color: '#64748B', marginTop: 2, lineHeight: 12.5 }}>{st.desc}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </Animated.View>

        {/* ── 5. 3D EXECUTIVE SUPPORT & TRACKING STRIP ── */}
        <Animated.View
          ref={(el) => { targetRefs.current.support = el; }}
          collapsable={false}
          onLayout={(e) => {
            sectionYRef.current.support = e.nativeEvent.layout.y;
          }}
          style={[getSpotlightAnimStyle('support')]}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 19,
              padding: 13,
              borderWidth: 1,
              borderBottomWidth: 3.5,
              borderColor: '#CBD5E1',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
              <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="headset" size={20} color="#0D1B3E" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>24/7 NIN Support Desk</Text>
                <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 1 }}>Track modifications or chat with an agent</Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => router.push('/(app)/support' as any)}
              activeOpacity={0.82}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: '#0D1B3E',
                paddingHorizontal: 12,
                paddingVertical: 8.5,
                borderRadius: 11,
                borderBottomWidth: 2.5,
                borderBottomColor: '#F5A623',
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '900', color: '#FFFFFF' }}>Support</Text>
              <Ionicons name="chevron-forward" size={12} color="#FDE047" />
            </TouchableOpacity>
          </View>
        </Animated.View>
      </ScrollView>

      {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + LUMINOUS 3D FROSTED LIGHT-GLASS GUIDE ── */}
      {showTour && NIN_TOUR_STEPS[Math.min(tourStep, NIN_TOUR_STEPS.length - 1)] && (() => {
        const safeStep = Math.min(tourStep, NIN_TOUR_STEPS.length - 1);
        const totalSteps = NIN_TOUR_STEPS.length;
        const activeInfo = NIN_TOUR_STEPS[safeStep];
        const progressPct = `${Math.round(((safeStep + 1) / totalSteps) * 100)}%`;

        const cardW = Math.min(windowWidth - 24, 420);
        const cardLeft = Math.round((windowWidth - cardW) / 2);
        const measuredCardH = Math.max(195, Math.min(tooltipHeight, winHeight - 100));

        const rect = spotRect || {
          x: Math.round(windowWidth / 2 - 90),
          y: 110,
          width: 180,
          height: 60,
        };
        const targetCenterX = rect.x + rect.width / 2;
        const isWalletStep = activeInfo.key === 'wallet';
        const safeBottomDock = isWebDesktop ? 26 : Math.max(insets.bottom, 14) + 18;
        const maxTop = Math.max(72, winHeight - safeBottomDock - measuredCardH);

        const useTopPosition = isWalletStep && (rect.y + rect.height + 16) <= maxTop;
        const anchoredTop = Math.max(72, Math.min(maxTop, rect.y + rect.height + 16));
        const arrowLeft = Math.max(24, Math.min(cardW - 42, Math.round(targetCenterX - cardLeft - 9)));

        return (
          <Modal visible={showTour} transparent animationType="none" statusBarTranslucent onRequestClose={closeTour}>
            <View pointerEvents="box-none" style={{ flex: 1, position: 'relative' }}>
              {spotRect && (
                <>
                  <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, spotRect.y), backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                  <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y + spotRect.height, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                  <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: 0, width: Math.max(0, spotRect.x), height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                  <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: spotRect.x + spotRect.width, right: 0, height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                </>
              )}

              {spotRect && (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: spotX,
                    top: spotY,
                    width: spotW,
                    height: spotH,
                    borderRadius: 20,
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
                  <Animated.View
                    style={{
                      position: 'absolute',
                      top: -6,
                      left: -6,
                      right: -6,
                      bottom: -6,
                      borderRadius: 26,
                      borderWidth: 3,
                      borderColor: activeInfo.accentColor,
                      opacity: radarOpacity,
                      transform: [{ scale: radarScale }],
                    }}
                  />

                  <View style={{ position: 'absolute', top: -3, left: -3, width: 16, height: 16, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderTopLeftRadius: 8 }} />
                  <View style={{ position: 'absolute', top: -3, right: -3, width: 16, height: 16, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderTopRightRadius: 8 }} />
                  <View style={{ position: 'absolute', bottom: -3, left: -3, width: 16, height: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderBottomLeftRadius: 8 }} />
                  <View style={{ position: 'absolute', bottom: -3, right: -3, width: 16, height: 16, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderBottomRightRadius: 8 }} />

                  <View
                    style={{
                      position: 'absolute',
                      top: spotRect.y > 32 ? -13 : undefined,
                      bottom: spotRect.y <= 32 ? -13 : undefined,
                      left: 12,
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

              <Animated.View
                onLayout={(e) => {
                  const h = Math.ceil(e.nativeEvent.layout.height);
                  if (h > 80 && Math.abs(h - tooltipHeight) > 4) setTooltipHeight(h);
                }}
                style={[
                  {
                    position: 'absolute',
                    left: cardLeft,
                    ...(useTopPosition ? { top: anchoredTop } : { bottom: safeBottomDock }),
                    width: cardW,
                    zIndex: 105,
                    elevation: 26,
                    opacity: tooltipFade,
                    transform: [{ translateY: tooltipSlide }, { scale: tooltipScale }],
                  },
                ]}
              >
                <Animated.View style={{ marginLeft: arrowLeft, marginBottom: -8, zIndex: 4, transform: [{ translateY: arrowBounce }] }}>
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
                  <View pointerEvents="none" style={{ position: 'absolute', top: -28, right: -24, width: 112, height: 112, borderRadius: 56, backgroundColor: activeInfo.accentColor + '16' }} />
                  <View pointerEvents="none" style={{ position: 'absolute', bottom: -34, left: -20, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(245, 166, 35, 0.13)' }} />

                  <View style={{ height: 4.5, borderRadius: 4, backgroundColor: 'rgba(13, 27, 62, 0.08)', marginBottom: 12, overflow: 'hidden' }}>
                    <LinearGradient colors={activeInfo.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: progressPct as any, height: '100%', borderRadius: 4 }} />
                  </View>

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
                          <View style={{ backgroundColor: activeInfo.accentColor + '18', borderWidth: 1, borderColor: activeInfo.accentColor + '38', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 }}>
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
                      style={{ backgroundColor: 'rgba(13, 27, 62, 0.06)', borderWidth: 1, borderColor: 'rgba(13, 27, 62, 0.1)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginLeft: 6 }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569' }}>Skip</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 19, fontWeight: '500', marginBottom: 14 }}>
                    {activeInfo.desc}
                  </Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                      {NIN_TOUR_STEPS.map((stItem, idx) => {
                        const isDotActive = safeStep === idx;
                        return (
                          <TouchableOpacity
                            key={stItem.key}
                            onPress={() => setTourStep(idx)}
                            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                            style={{ width: isDotActive ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: isDotActive ? activeInfo.accentColor : 'rgba(13, 27, 62, 0.16)' }}
                          />
                        );
                      })}
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {safeStep > 0 && (
                        <TouchableOpacity
                          onPress={() => setTourStep((st) => Math.max(0, st - 1))}
                          activeOpacity={0.82}
                          style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, backgroundColor: 'rgba(255, 255, 255, 0.9)', borderWidth: 1, borderBottomWidth: 3, borderColor: '#CBD5E1' }}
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
                        style={{ borderRadius: 13, overflow: 'hidden', borderBottomWidth: 3, borderBottomColor: '#B45309', shadowColor: '#F5A623', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.34, shadowRadius: 10, elevation: 6 }}
                      >
                        <LinearGradient
                          colors={['#FCD34D', '#F5A623', '#D97706']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={{ paddingHorizontal: 15, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '900', color: '#0A1633' }}>
                            {safeStep < totalSteps - 1 ? 'Next' : 'Got It'}
                          </Text>
                          <Ionicons name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'} size={14} color="#0A1633" />
                        </LinearGradient>
                      </TouchableOpacity>
                    </View>
                  </View>
                </LinearGradient>
              </Animated.View>
            </View>
          </Modal>
        );
      })()}

      <BrandAlertModal
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        type={alertConfig.type}
        buttonText={alertConfig.buttonText || 'OK'}
        onClose={() => {
          const cb = alertConfig.onConfirm;
          setAlertConfig(prev => ({ ...prev, visible: false }));
          if (cb) cb();
        }}
        showCancel={alertConfig.showCancel}
        cancelText={alertConfig.cancelText}
        onCancel={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
      />
    </View>
  );
}

export default function NINServicesScreen() {
  return (
    <ErrorBoundary
      fallbackTitle="Unable to Load NIN Services"
      fallbackSubtitle="An unexpected error occurred while loading the National Identity Hub. Tap below to retry."
    >
      <NINServicesContent />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FC',
  },
  webPageContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  globalMaintBanner: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F59E0B',
    marginBottom: 13,
  },
  globalMaintTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: '#92400E',
  },
  globalMaintDesc: {
    fontSize: 11,
    color: '#78350F',
    marginTop: 2,
    lineHeight: 15,
  },
});
