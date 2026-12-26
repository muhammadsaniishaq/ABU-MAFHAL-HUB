import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TextInput,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../../services/supabase';
import BrandAlertModal, { AlertType } from '../../../components/BrandAlertModal';
import DynamicBanners from '../../../components/DynamicBanners';
import ErrorBoundary from '../../../components/ErrorBoundary';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../../components/nin/NinSpotlightGuide';

interface BVNServiceItem {
  id: string;
  pricingId: string;
  title: string;
  shortTitle: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  tint: string;
  route: string;
  category: 'instant' | 'retrieval' | 'modification';
  badge: string;
  defaultPrice: number;
}

const BVN_SERVICES: BVNServiceItem[] = [
  {
    id: 'verify',
    pricingId: 'bvn_num_advanced',
    title: 'BVN Verification',
    shortTitle: 'Verify BVN',
    desc: 'Biometric verification & HD printable card',
    icon: 'finger-print',
    accent: '#059669',
    tint: '#ECFDF5',
    route: '/(app)/bvn-services/verify',
    category: 'instant',
    badge: 'INSTANT API',
    defaultPrice: 150,
  },
  {
    id: 'premium-slip',
    pricingId: 'bvn_premium_slip',
    title: 'BVN Premium Slip',
    shortTitle: 'Print Slip',
    desc: 'Official electronic printable PDF slip',
    icon: 'document-text',
    accent: '#2563EB',
    tint: '#EFF6FF',
    route: '/(app)/bvn-services/premium-slip',
    category: 'instant',
    badge: 'INSTANT API',
    defaultPrice: 150,
  },
  {
    id: 'retrieval',
    pricingId: 'bvn_retrieval_phone',
    title: 'Phone Retrieval',
    shortTitle: 'By Phone',
    desc: 'Recover lost BVN using linked mobile number',
    icon: 'call',
    accent: '#0284C7',
    tint: '#F0F9FF',
    route: '/(app)/bvn-services/retrieval',
    category: 'retrieval',
    badge: 'RETRIEVAL',
    defaultPrice: 1000,
  },
  {
    id: 'central-risk',
    pricingId: 'bvn_retrieval_crm',
    title: 'CRM Retrieval',
    shortTitle: 'CRM Ticket',
    desc: 'Central Risk Management ticket search',
    icon: 'search',
    accent: '#4F46E5',
    tint: '#EEF2FF',
    route: '/(app)/bvn-services/retrieval',
    category: 'retrieval',
    badge: 'RETRIEVAL',
    defaultPrice: 700,
  },
  {
    id: 'vnin-to-nibss',
    pricingId: 'vnin_to_nibss',
    title: 'VNIN to NIBSS',
    shortTitle: 'NIBSS Link',
    desc: 'Link VNIN directly to NIBSS database',
    icon: 'link',
    accent: '#7C3AED',
    tint: '#F5F3FF',
    route: '/(app)/bvn-services/vnin-to-nibss',
    category: 'retrieval',
    badge: 'NIBSS SYNC',
    defaultPrice: 700,
  },
  {
    id: 'modification',
    pricingId: 'bvn_mod_name',
    title: 'BVN Modification',
    shortTitle: 'Modification',
    desc: 'Official correction of Name, DOB or Phone',
    icon: 'create',
    accent: '#D97706',
    tint: '#FFFBEB',
    route: '/(app)/bvn-services/modification',
    category: 'modification',
    badge: 'ASSISTED DESK',
    defaultPrice: 7000,
  },
  {
    id: 'enrollment',
    pricingId: 'bvn_enrollment',
    title: 'User Enrollment',
    shortTitle: 'Enrollment',
    desc: 'Assisted new BVN holder biometric setup',
    icon: 'person-add',
    accent: '#0D9488',
    tint: '#F0FDFA',
    route: '/(app)/bvn-services/enrollment',
    category: 'modification',
    badge: 'ASSISTED DESK',
    defaultPrice: 2000,
  },
  {
    id: 'track',
    pricingId: 'track_status',
    title: 'Track Request',
    shortTitle: 'Track Status',
    desc: 'Live query on ongoing request progress',
    icon: 'shield-checkmark',
    accent: '#16A34A',
    tint: '#F0FDF4',
    route: '/(app)/bvn-services/retrieval',
    category: 'retrieval',
    badge: 'LIVE TRACK',
    defaultPrice: 0,
  },
  {
    id: 'history',
    pricingId: 'history',
    title: 'History & Logs',
    shortTitle: 'Reprints',
    desc: 'Past searches & free instant reprints',
    icon: 'time',
    accent: '#DC2626',
    tint: '#FEF2F2',
    route: '/(app)/bvn-services/history',
    category: 'instant',
    badge: 'FREE VAULT',
    defaultPrice: 0,
  },
];

const BVN_HUB_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#F5A623', '#D97706'],
    accentColor: '#F5A623',
    tag: 'STEP 1 • WALLET BALANCE',
    title: 'Live NIBSS Wallet Pill',
    desc: 'Monitor your balance right at the top before launching any BVN verification or modification. Tap the pill anytime to fund your wallet.',
  },
  {
    key: 'hero',
    icon: 'finger-print',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'STEP 2 • 3D DIGITAL BVN CARD',
    title: 'Interactive 3D NIBSS Pass',
    desc: 'Tap Flip to inspect our NIBSS security & auto-refund guarantee on the reverse side, or tap Verify Now to print an official BVN card in seconds.',
  },
  {
    key: 'grid',
    icon: 'grid',
    accent: ['#2563EB', '#1D4ED8'],
    accentColor: '#2563EB',
    tag: 'STEP 3 • ALL BVN TOOLS',
    title: 'Search, Filter & Launch',
    desc: 'Filter by Instant, Retrieval, or Modification — or search any tool by name. Every card connects directly to our live BVN gateway.',
  },
  {
    key: 'history',
    icon: 'time',
    accent: ['#8B5CF6', '#6D28D9'],
    accentColor: '#8B5CF6',
    tag: 'STEP 4 • RECENT VAULT',
    title: 'Recent BVN Slips & Logs',
    desc: 'Re-open your recent BVN verifications, print slips, and check logs here without paying twice.',
  },
  {
    key: 'support',
    icon: 'headset',
    accent: ['#F59E0B', '#B45309'],
    accentColor: '#D97706',
    tag: 'STEP 5 • 24/7 NIBSS DESK',
    title: 'Dedicated BVN Support',
    desc: 'Need help with CRM tickets, VNIN linking, or modifications? Reach our identity desk 24/7 in one tap.',
    finishLabel: 'Explore BVN Hub',
  },
];

function BVNServicesContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const guide = useNinSpotlightGuide('@bvn_hub_spotlight_v1', BVN_HUB_TOUR_STEPS);

  const [userBalance, setUserBalance] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [filterCategory, setFilterCategory] = useState<'all' | 'instant' | 'retrieval' | 'modification'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [serviceStatuses, setServiceStatuses] = useState<Record<string, { status: string; msg?: string }>>({});
  const [globalBVNStatus, setGlobalBVNStatus] = useState<'active' | 'maintenance' | 'hidden'>('active');
  const [globalBVNMsg, setGlobalBVNMsg] = useState(
    'Gateway is undergoing maintenance. Services will resume shortly.'
  );

  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: AlertType;
  }>({
    visible: false,
    title: '',
    message: '',
    type: 'info',
  });

  // 3D Cascade Entrance & Flippable Card Springs
  const enter1 = useRef(new Animated.Value(0)).current;
  const enter2 = useRef(new Animated.Value(0)).current;
  const enter3 = useRef(new Animated.Value(0)).current;
  const heroFlipAnim = useRef(new Animated.Value(0)).current;
  const heroSheen = useRef(new Animated.Value(-160)).current;

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    Animated.stagger(80, [
      Animated.spring(enter1, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
      Animated.spring(enter2, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
      Animated.spring(enter3, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
    ]).start();
    const timer = setTimeout(() => {
      Animated.timing(heroSheen, {
        toValue: 480,
        duration: 920,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }).start();
    }, 380);
    return () => clearTimeout(timer);
  }, [enter1, enter2, enter3, heroSheen]);

  const handleFlipHeroCard = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    const next = !isCardFlipped;
    setIsCardFlipped(next);
    const useNative = Platform.OS !== 'web';
    heroSheen.setValue(-160);
    Animated.parallel([
      Animated.spring(heroFlipAnim, { toValue: next ? 1 : 0, friction: 7, tension: 65, useNativeDriver: useNative }),
      Animated.timing(heroSheen, {
        toValue: 480,
        duration: 760,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
    ]).start();
  };

  const fetchWalletAndRecent = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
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
          .or('type.ilike.%bvn%,description.ilike.%BVN%,description.ilike.%NIBSS%,description.ilike.%VNIN%')
          .order('created_at', { ascending: false })
          .limit(5)
          .then(({ data }) => {
            if (data) setRecentOrders(data);
          }),
      ]);
    } catch (e) {
      console.warn('Failed to load BVN wallet & recent logs', e);
    }
  }, []);

  const fetchServiceVisibilityAndPrices = useCallback(async () => {
    try {
      const map: Record<string, { status: string; msg?: string }> = {};
      const priceMap: Record<string, number> = {};

      // 1. Fetch saved controls from app_settings
      const { data: configData } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['bvn_service_controls', 'bvn_global_status', 'bvn_global_maintenance_msg']);

      if (configData && configData.length > 0) {
        configData.forEach((row) => {
          if (row.key === 'bvn_global_status' && typeof row.value === 'string') {
            setGlobalBVNStatus(row.value as any);
          } else if (row.key === 'bvn_global_maintenance_msg' && typeof row.value === 'string') {
            setGlobalBVNMsg(row.value);
          } else if (row.key === 'bvn_service_controls' && row.value) {
            try {
              const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
              if (parsed?.global_status) setGlobalBVNStatus(parsed.global_status);
              if (parsed?.global_maintenance_msg) setGlobalBVNMsg(parsed.global_maintenance_msg);
              if (parsed?.services) {
                Object.entries(parsed.services).forEach(([id, svc]: [string, any]) => {
                  map[id] = {
                    status: svc.status || 'active',
                    msg: svc.maintenance_msg,
                  };
                });
              }
            } catch (_) {}
          }
        });
      }

      // 2. Fetch live status & prices from service_pricing table
      const { data: pricingData } = await supabase
        .from('service_pricing')
        .select('id, cost_price, markup_price, status, maintenance_msg')
        .eq('service_category', 'bvn');

      if (pricingData) {
        pricingData.forEach((row: any) => {
          const st = row.status || 'active';
          map[row.id] = {
            status: st,
            msg: row.maintenance_msg || (st === 'maintenance' ? 'Service is temporarily under maintenance.' : undefined),
          };
          const total = Number(row.cost_price || 0) + Number(row.markup_price || 0);
          if (total > 0) {
            priceMap[row.id] = total;
          }
        });
      }

      // Alias synchronizations
      if (map['bvn_retrieval_crm']) {
        map['bvn_central_risk'] = map['bvn_retrieval_crm'];
      }
      if (map['bvn_retrieval_phone']) {
        map['retrieval'] = map['bvn_retrieval_phone'];
      }
      if (map['bvn_num_advanced']) {
        map['verify'] = map['bvn_num_advanced'];
      }

      setServiceStatuses(map);
      setPrices(priceMap);
    } catch (e) {
      console.warn('Failed to load BVN service statuses and prices', e);
    }
  }, []);

  const loadData = useCallback(async () => {
    await Promise.all([fetchWalletAndRecent(), fetchServiceVisibilityAndPrices()]);
  }, [fetchWalletAndRecent, fetchServiceVisibilityAndPrices]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const handleServicePress = (service: BVNServiceItem) => {
    try {
      Haptics.selectionAsync();
    } catch {}

    // 1. Global maintenance check
    if (globalBVNStatus === 'maintenance') {
      setAlertConfig({
        visible: true,
        title: 'Gateway Maintenance',
        message: globalBVNMsg,
        type: 'warning',
      });
      return;
    }

    // 2. Individual service maintenance check
    const currentStatusObj = serviceStatuses[service.pricingId] || serviceStatuses[service.id];
    if (currentStatusObj && currentStatusObj.status === 'maintenance') {
      setAlertConfig({
        visible: true,
        title: `${service.title} - Maintenance`,
        message: currentStatusObj.msg || `${service.title} is currently paused for routine optimization.`,
        type: 'warning',
      });
      return;
    }

    // 3. Strict Balance Validation before launching service
    const price = prices[service.pricingId] || service.defaultPrice;
    if (userBalance !== null && userBalance < price && price > 0) {
      setAlertConfig({
        visible: true,
        title: 'Insufficient Balance',
        message: `This service requires ₦${price.toLocaleString()}. Your current wallet balance is ₦${userBalance.toLocaleString()}. Please top up your wallet.`,
        type: 'warning',
      });
      return;
    }

    router.push(service.route as any);
  };

  const isVisible = useCallback(
    (service: BVNServiceItem) => {
      if (globalBVNStatus === 'hidden') return false;
      const statusById = serviceStatuses[service.id]?.status;
      const statusByPricingId = serviceStatuses[service.pricingId]?.status;
      return statusById !== 'hidden' && statusByPricingId !== 'hidden';
    },
    [globalBVNStatus, serviceStatuses]
  );

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BVN_SERVICES.filter((service) => {
      if (!isVisible(service)) return false;
      if (filterCategory !== 'all' && service.category !== filterCategory) return false;
      if (!q) return true;
      return (
        service.title.toLowerCase().includes(q) ||
        service.shortTitle.toLowerCase().includes(q) ||
        service.desc.toLowerCase().includes(q)
      );
    });
  }, [isVisible, filterCategory, searchQuery]);

  const heroService = BVN_SERVICES[0];
  const slipService = BVN_SERVICES[1];
  const heroMaint = serviceStatuses[heroService.pricingId]?.status === 'maintenance';

  const cardTilt = heroFlipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '4deg', '0deg'],
  });
  const cardScale = heroFlipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.96, 1],
  });

  const makeCascadeStyle = (val: Animated.Value) => ({
    opacity: val,
    transform: [
      {
        translateY: val.interpolate({
          inputRange: [0, 1],
          outputRange: [18, 0],
        }),
      },
    ],
  });

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="BVN Services Hub"
        badge={globalBVNStatus === 'maintenance' ? 'MAINT' : 'NIBSS LIVE'}
        badgeColor={globalBVNStatus === 'maintenance' ? '#FCD34D' : '#4ADE80'}
        icon="finger-print"
        balance={userBalance}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(y) => {
          guide.headerBottomRef.current = y;
        }}
        subBar={
          <View style={styles.headerSubRow}>
            <View style={styles.liveChip}>
              <View
                style={[
                  styles.livePulseDot,
                  { backgroundColor: globalBVNStatus === 'maintenance' ? '#F59E0B' : '#4ADE80' },
                ]}
              />
              <Text style={styles.liveChipTxt}>
                {globalBVNStatus === 'maintenance' ? 'NIBSS Maintenance Mode' : 'Official NIBSS Biometric Gateway'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/bvn-services/history' as any)}
              activeOpacity={0.8}
              style={styles.headerVaultBtn}
            >
              <Ionicons name="time-outline" size={12.5} color="#FDE68A" />
              <Text style={styles.headerVaultTxt}>Reprints</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        style={styles.content}
        contentContainerStyle={[
          styles.scrollContent,
          isWeb && windowWidth >= 680 ? { width: '100%', maxWidth: 680, alignSelf: 'center' } : {},
          { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0D1B3E" />}
      >
        <DynamicBanners placement="bvn" />

        {/* Global Maintenance Banner */}
        {globalBVNStatus === 'maintenance' && (
          <View style={styles.globalMaintBanner}>
            <View style={styles.globalMaintIcon}>
              <Ionicons name="construct" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.globalMaintTitle}>NIBSS Gateway Maintenance</Text>
              <Text style={styles.globalMaintDesc}>{globalBVNMsg}</Text>
            </View>
          </View>
        )}

        {/* 🌟 3D FLIPPABLE DIGITAL NIBSS BVN CARD 🌟 */}
        {isVisible(heroService) && (
          <Animated.View
            ref={guide.registerTarget('hero')}
            onLayout={guide.registerLayoutY('hero')}
            collapsable={false}
            style={[makeCascadeStyle(enter1), guide.getSpotlightAnimStyle('hero'), { marginBottom: 14 }]}
          >
            <Animated.View style={{ transform: [{ scale: cardScale }, { rotate: cardTilt }] }}>
              <LinearGradient
                colors={
                  isCardFlipped
                    ? ['#0B2920', '#0F3D2E', '#062019']
                    : ['#050C24', '#0D1F4D', '#183B8C']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroCard3D}
              >
                {/* Decorative Metallic Rings & Diagonal Sheen */}
                <View pointerEvents="none" style={styles.heroOrbGold} />
                <View pointerEvents="none" style={styles.heroOrbEmerald} />
                <View pointerEvents="none" style={styles.heroTopHighlight} />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.heroSheenBeam,
                    { transform: [{ translateX: heroSheen }, { rotate: '22deg' }] },
                  ]}
                />

                {!isCardFlipped ? (
                  <>
                    {/* FRONT SIDE: OFFICIAL 3D DIGITAL BVN PASS */}
                    <View style={styles.heroTopRow}>
                      <View style={styles.heroChipRow}>
                        {/* 3D Gold EMV Chip */}
                        <LinearGradient
                          colors={['#FDE68A', '#F5A623', '#B45309']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.emvChip}
                        >
                          <View style={styles.emvLineH} />
                          <View style={styles.emvLineV} />
                        </LinearGradient>
                        <View>
                          <Text style={styles.heroBankEyebrow}>NIBSS • BANK VERIFICATION</Text>
                          <Text style={styles.heroCardTitle}>Digital BVN Identity Pass</Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        onPress={handleFlipHeroCard}
                        activeOpacity={0.82}
                        style={styles.flipPill}
                      >
                        <Ionicons name="sync" size={12} color="#FDE68A" />
                        <Text style={styles.flipPillTxt}>Flip</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.heroMidRow}>
                      <View style={styles.heroFingerprintBox}>
                        <Ionicons name="finger-print" size={28} color="#F5A623" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.heroNumberMask}>22•• •••• ••9</Text>
                        <Text style={styles.heroDesc}>
                          Instant biometric BVN lookup, HD printable digital ID card & official NIBSS slip.
                        </Text>
                      </View>
                    </View>

                    <View style={styles.heroBottomRow}>
                      <View style={styles.heroStatusBadge}>
                        <Ionicons
                          name={heroMaint ? 'construct' : 'shield-checkmark'}
                          size={12}
                          color={heroMaint ? '#FCD34D' : '#4ADE80'}
                        />
                        <Text style={[styles.heroStatusTxt, heroMaint && { color: '#FDE68A' }]}>
                          {heroMaint ? 'MAINTENANCE' : 'INSTANT API'}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          onPress={() => handleServicePress(slipService)}
                          activeOpacity={0.84}
                          style={styles.heroSecondaryBtn}
                        >
                          <Ionicons name="document-text-outline" size={13} color="#FFFFFF" />
                          <Text style={styles.heroSecondaryTxt}>Slip</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleServicePress(heroService)}
                          activeOpacity={0.86}
                          style={styles.heroPrimaryBtnWrap}
                        >
                          <LinearGradient
                            colors={['#FDE047', '#F5A623', '#D97706']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.heroPrimaryBtn}
                          >
                            <Text style={styles.heroPrimaryTxt}>Verify BVN</Text>
                            <Ionicons name="arrow-forward" size={13} color="#060D21" />
                          </LinearGradient>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                ) : (
                  <>
                    {/* BACK SIDE: NIBSS SECURITY & AUTO-REFUND GUARANTEE */}
                    <View style={styles.heroTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                        <Ionicons name="shield-checkmark" size={17} color="#4ADE80" />
                        <Text style={styles.heroCardTitle}>NIBSS Protection Guarantee</Text>
                      </View>
                      <TouchableOpacity
                        onPress={handleFlipHeroCard}
                        activeOpacity={0.82}
                        style={styles.flipPill}
                      >
                        <Ionicons name="return-up-back" size={12} color="#FDE68A" />
                        <Text style={styles.flipPillTxt}>Front</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.backStripRow}>
                      <View style={styles.backSpecBox}>
                        <Ionicons name="flash" size={15} color="#FDE047" />
                        <Text style={styles.backSpecTitle}>Direct API</Text>
                        <Text style={styles.backSpecSub}>Instant NIBSS response</Text>
                      </View>
                      <View style={styles.backSpecBox}>
                        <Ionicons name="refresh-circle" size={15} color="#4ADE80" />
                        <Text style={styles.backSpecTitle}>Auto-Refund</Text>
                        <Text style={styles.backSpecSub}>Failed calls refunded</Text>
                      </View>
                      <View style={styles.backSpecBox}>
                        <Ionicons name="print" size={15} color="#60A5FA" />
                        <Text style={styles.backSpecTitle}>HD Slips</Text>
                        <Text style={styles.backSpecSub}>Free vault reprints</Text>
                      </View>
                    </View>

                    <View style={styles.heroBottomRow}>
                      <Text style={{ color: '#A7F3D0', fontSize: 11, fontWeight: '700' }}>
                        Encrypted • Zero Hidden Charges
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleServicePress(heroService)}
                        activeOpacity={0.86}
                        style={styles.heroPrimaryBtnWrap}
                      >
                        <LinearGradient
                          colors={['#FDE047', '#F5A623', '#D97706']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.heroPrimaryBtn}
                        >
                          <Text style={styles.heroPrimaryTxt}>Launch Now</Text>
                          <Ionicons name="arrow-forward" size={13} color="#060D21" />
                        </LinearGradient>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </LinearGradient>
            </Animated.View>
          </Animated.View>
        )}

        {/* 3D Search & Category Filter Card + 3D Service Grid */}
        <Animated.View
          ref={guide.registerTarget('grid')}
          onLayout={guide.registerLayoutY('grid')}
          collapsable={false}
          style={[makeCascadeStyle(enter2), guide.getSpotlightAnimStyle('grid')]}
        >
          {/* Search Input */}
          <View style={styles.searchCard}>
            <Ionicons name="search" size={16} color="#64748B" style={{ marginRight: 8 }} />
            <TextInput
              placeholder="Search BVN verification, slip, CRM, VNIN..."
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={17} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Category Filter Pills */}
          <View style={styles.sectionHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={styles.sectionBadgeIcon}>
                <Ionicons name="grid" size={12} color="#F5A623" />
              </View>
              <Text style={styles.sectionTitle}>ALL BVN SERVICES</Text>
            </View>
            <Text style={styles.sectionCount}>{filteredServices.length} Tools</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
          >
            {[
              { id: 'all', label: 'All Services', icon: 'apps' as const },
              { id: 'instant', label: 'Instant API', icon: 'flash' as const },
              { id: 'retrieval', label: 'Retrieval & Link', icon: 'search' as const },
              { id: 'modification', label: 'Mods & Enroll', icon: 'create' as const },
            ].map((tab) => {
              const active = filterCategory === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setFilterCategory(tab.id as any)}
                  activeOpacity={0.82}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={12.5}
                    color={active ? '#F5A623' : '#64748B'}
                  />
                  <Text style={[styles.filterPillTxt, active && styles.filterPillTxtActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 3-Column 3D Floating Service Grid */}
          {filteredServices.length === 0 ? (
            <View style={styles.emptySearchBox}>
              <Ionicons name="search-outline" size={26} color="#94A3B8" />
              <Text style={styles.emptySearchTxt}>No BVN tool matches "{searchQuery}"</Text>
            </View>
          ) : (
            <View style={styles.gridContainer}>
              {filteredServices.map((service) => {
                const isMaint =
                  serviceStatuses[service.pricingId]?.status === 'maintenance' ||
                  serviceStatuses[service.id]?.status === 'maintenance';
                return (
                  <TouchableOpacity
                    key={service.id}
                    onPress={() => handleServicePress(service)}
                    style={[styles.gridCard, isMaint && styles.gridCardMaint]}
                    activeOpacity={0.82}
                  >
                    <View style={styles.gridCardTopRow}>
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: isMaint ? '#F59E0B' : '#10B981' },
                        ]}
                      />
                      {isMaint && <Text style={styles.maintMiniTxt}>PAUSED</Text>}
                    </View>

                    <View style={[styles.gridIconFrame, { backgroundColor: service.tint, borderColor: service.accent + '35' }]}>
                      <Ionicons name={service.icon} size={22} color={service.accent} />
                    </View>

                    <Text style={styles.gridCardTitle} numberOfLines={2}>
                      {service.shortTitle}
                    </Text>
                    <Text style={styles.gridCardSub} numberOfLines={1}>
                      {service.badge}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Animated.View>

        {/* 🌟 RECENT BVN SLIPS & LOGS VAULT 🌟 */}
        <Animated.View
          ref={guide.registerTarget('history')}
          onLayout={guide.registerLayoutY('history')}
          collapsable={false}
          style={[makeCascadeStyle(enter3), guide.getSpotlightAnimStyle('history'), styles.vaultCard]}
        >
          <View style={styles.vaultHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.vaultIconBox}>
                <Ionicons name="time" size={16} color="#F5A623" />
              </View>
              <View>
                <Text style={styles.vaultTitle}>Recent BVN Slips & Logs</Text>
                <Text style={styles.vaultSub}>Instant access to past verifications</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/bvn-services/history' as any)}
              style={styles.vaultViewAllBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.vaultViewAllTxt}>Open Vault</Text>
              <Ionicons name="chevron-forward" size={12} color="#0D1B3E" />
            </TouchableOpacity>
          </View>

          {recentOrders.length === 0 ? (
            <View style={styles.vaultEmptyRow}>
              <Ionicons name="document-text-outline" size={18} color="#94A3B8" />
              <Text style={styles.vaultEmptyTxt}>
                Your completed BVN verifications & slips will appear here for free reprint.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 8, marginTop: 10 }}>
              {recentOrders.slice(0, 3).map((tx) => {
                const st = String(tx.status || 'completed').toLowerCase();
                const isOk = st.includes('success') || st.includes('complete');
                return (
                  <TouchableOpacity
                    key={tx.id}
                    onPress={() => router.push('/(app)/bvn-services/history' as any)}
                    activeOpacity={0.82}
                    style={styles.vaultItemRow}
                  >
                    <View style={[styles.vaultDot, { backgroundColor: isOk ? '#10B981' : '#F59E0B' }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.vaultItemTitle} numberOfLines={1}>
                        {tx.description || tx.type || 'BVN Service'}
                      </Text>
                      <Text style={styles.vaultItemDate} numberOfLines={1}>
                        {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent'}
                      </Text>
                    </View>
                    <Text style={styles.vaultItemAmount}>
                      ₦{Number(tx.amount || 0).toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Animated.View>

        {/* 24/7 BVN Support Desk Card */}
        <Animated.View
          ref={guide.registerTarget('support')}
          onLayout={guide.registerLayoutY('support')}
          collapsable={false}
          style={[styles.supportBanner, guide.getSpotlightAnimStyle('support')]}
        >
          <View style={styles.supportLeft}>
            <View style={styles.supportIconWrap}>
              <Ionicons name="headset" size={19} color="#F5A623" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.supportTitle}>24/7 BVN & NIBSS Desk</Text>
              <Text style={styles.supportDesc}>Instant help for CRM, VNIN & Modifications</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.supportButton}
            activeOpacity={0.84}
            onPress={() => router.push('/(app)/support' as any)}
          >
            <Text style={styles.supportBtnTxt}>Chat Now</Text>
            <Ionicons name="chevron-forward" size={12} color="#060D21" />
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>

      <NinSpotlightGuideOverlay {...guide.overlayProps} />

      <BrandAlertModal
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        type={alertConfig.type}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
}

export default function BVNServicesGatewayScreen() {
  return (
    <ErrorBoundary>
      <BVNServicesContent />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  livePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveChipTxt: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '700',
  },
  headerVaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 166, 35, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
  },
  headerVaultTxt: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '800',
  },
  globalMaintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF3C7',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#F59E0B',
    marginBottom: 14,
  },
  globalMaintIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  globalMaintTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#92400E',
  },
  globalMaintDesc: {
    fontSize: 11,
    color: '#78350F',
    marginTop: 2,
    lineHeight: 15,
  },

  // 3D Flippable Digital BVN Card
  heroCard3D: {
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    borderBottomWidth: 5,
    borderBottomColor: '#D97706',
    shadowColor: '#040A1C',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 10,
  },
  heroOrbGold: {
    position: 'absolute',
    right: -30,
    top: -30,
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 16,
    borderColor: 'rgba(245, 166, 35, 0.12)',
  },
  heroOrbEmerald: {
    position: 'absolute',
    left: -34,
    bottom: -36,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  heroTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  heroSheenBeam: {
    position: 'absolute',
    top: -50,
    bottom: -50,
    width: 72,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  heroChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  emvChip: {
    width: 34,
    height: 25,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  emvLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(120, 53, 15, 0.45)',
  },
  emvLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(120, 53, 15, 0.45)',
  },
  heroBankEyebrow: {
    color: '#FDE68A',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  heroCardTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 1,
  },
  flipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 11,
  },
  flipPillTxt: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '800',
  },
  heroMidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  heroFingerprintBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 166, 35, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroNumberMask: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  heroDesc: {
    color: '#CBD5E1',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
    fontWeight: '500',
  },
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    gap: 8,
  },
  heroStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.4)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  heroStatusTxt: {
    color: '#4ADE80',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
  },
  heroSecondaryTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  heroPrimaryBtnWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    borderBottomWidth: 3,
    borderBottomColor: '#92400E',
  },
  heroPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  heroPrimaryTxt: {
    color: '#060D21',
    fontSize: 11.5,
    fontWeight: '900',
  },
  backStripRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  backSpecBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
  },
  backSpecTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 5,
  },
  backSpecSub: {
    color: '#A7F3D0',
    fontSize: 9.5,
    textAlign: 'center',
    marginTop: 2,
    fontWeight: '600',
  },

  // Search & Filters
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 14,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  searchInput: {
    flex: 1,
    color: '#0D1B3E',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionBadgeIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: '#0D1B3E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    color: '#0D1B3E',
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  sectionCount: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '800',
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#CBD5E1',
  },
  filterPillActive: {
    backgroundColor: '#0D1B3E',
    borderColor: '#F5A623',
  },
  filterPillTxt: {
    color: '#475569',
    fontSize: 11.5,
    fontWeight: '800',
  },
  filterPillTxtActive: {
    color: '#FFFFFF',
  },

  // 3D Service Grid
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  gridCard: {
    width: '31.2%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 13,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 4,
  },
  gridCardMaint: {
    opacity: 0.72,
    borderColor: '#F59E0B',
  },
  gridCardTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  maintMiniTxt: {
    fontSize: 7.5,
    fontWeight: '900',
    color: '#D97706',
  },
  gridIconFrame: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginBottom: 9,
  },
  gridCardTitle: {
    color: '#0D1B3E',
    fontSize: 11.5,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 15,
  },
  gridCardSub: {
    color: '#64748B',
    fontSize: 8.5,
    fontWeight: '800',
    marginTop: 3,
    letterSpacing: 0.3,
  },
  emptySearchBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    marginBottom: 16,
  },
  emptySearchTxt: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 8,
  },

  // Recent BVN Vault Card
  vaultCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 4,
    marginBottom: 14,
  },
  vaultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vaultIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#0D1B3E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultTitle: {
    color: '#0D1B3E',
    fontSize: 13.5,
    fontWeight: '900',
  },
  vaultSub: {
    color: '#64748B',
    fontSize: 10.5,
    fontWeight: '600',
  },
  vaultViewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  vaultViewAllTxt: {
    color: '#0D1B3E',
    fontSize: 10.5,
    fontWeight: '900',
  },
  vaultEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  vaultEmptyTxt: {
    flex: 1,
    color: '#64748B',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  vaultItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  vaultDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  vaultItemTitle: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '800',
  },
  vaultItemDate: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  vaultItemAmount: {
    color: '#0D1B3E',
    fontSize: 12.5,
    fontWeight: '900',
  },

  // Support Card
  supportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0D1B3E',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#F5A623',
    shadowColor: '#040A1C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 5,
  },
  supportLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  supportIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 166, 35, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  supportDesc: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 1,
  },
  supportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F5A623',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  supportBtnTxt: {
    color: '#060D21',
    fontSize: 11,
    fontWeight: '900',
  },
});
