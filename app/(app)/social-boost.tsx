import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Modal, FlatList, StyleSheet, Dimensions, Animated, Easing } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DynamicBanners from '../../components/DynamicBanners';
import { api } from '../../services/api';
import * as Clipboard from 'expo-clipboard';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import { createAppNotification } from '../../services/notificationsHelper';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import { useNinSpotlightGuide, NinSpotlightGuideOverlay, NinTourStep } from '../../components/nin/NinSpotlightGuide';

const SOCIAL_BOOST_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#F5A623', '#D97706'],
    accentColor: '#F5A623',
    tag: 'STEP 1 • WALLET & ORDERS',
    title: 'Live Balance & Order History',
    desc: 'Check your wallet balance right at the top and jump to your live Order History tracker anytime in one tap.',
  },
  {
    key: 'hero',
    icon: 'rocket',
    accent: ['#EC4899', '#8B5CF6'],
    accentColor: '#EC4899',
    tag: 'STEP 2 • 3D GROWTH PASS',
    title: 'Interactive 3D Boost Preview',
    desc: 'Watch your selected platform, target quantity, and live cost update in 3D! Tap Flip anytime to inspect safe boost guidelines.',
  },
  {
    key: 'platforms',
    icon: 'sparkles',
    accent: ['#2563EB', '#1D4ED8'],
    accentColor: '#2563EB',
    tag: 'STEP 3 • PLATFORM & CATEGORY',
    title: 'Pick Platform & Category',
    desc: 'Filter Instagram, TikTok, YouTube, Facebook, X, Telegram, or Spotify and pick any category to open the Boost Order Builder.',
    finishLabel: 'Start Boosting',
  },
];

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Executive Light Background Design System Tokens
const T = {
  bgLight: '#F8FAFC',
  cardBg: '#FFFFFF',
  navyDark: '#0F172A',
  navyMid: '#1E293B',
  gold: '#F59E0B',
  goldLightBg: '#FEF3C7',
  goldBorder: 'rgba(245, 158, 11, 0.4)',
  textMain: '#0F172A',
  textSub: '#64748B',
  border: '#E2E8F0',
  success: '#10B981',
  successBg: '#D1FAE5',
  danger: '#EF4444',
  dangerBg: '#FEE2E2',
  info: '#3B82F6',
  infoBg: '#DBEAFE',
};

interface SMMService {
  service: string | number;
  name: string;
  category: string;
  rate: string;
  min: string | number;
  max: string | number;
}

export default function SocialBoostScreen() {
  const guide = useNinSpotlightGuide('@social_boost_spotlight_v1', SOCIAL_BOOST_TOUR_STEPS);
  const [isPassFlipped, setIsPassFlipped] = useState(false);
  const passFlipAnim = useRef(new Animated.Value(0)).current;
  const passSheen = useRef(new Animated.Value(-160)).current;

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    const t = setTimeout(() => {
      Animated.timing(passSheen, {
        toValue: 480,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }).start();
    }, 380);
    return () => clearTimeout(t);
  }, [passSheen]);

  const handleFlipPass = () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const next = !isPassFlipped;
    setIsPassFlipped(next);
    const useNative = Platform.OS !== 'web';
    passSheen.setValue(-160);
    Animated.parallel([
      Animated.spring(passFlipAnim, { toValue: next ? 1 : 0, friction: 7, tension: 65, useNativeDriver: useNative }),
      Animated.timing(passSheen, { toValue: 480, duration: 760, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
    ]).start();
  };

  const passTilt = passFlipAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '3.5deg', '0deg'] });
  const passScale = passFlipAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.96, 1] });

  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<SMMService[]>([]);
  
  // Form State
  const [platformFilter, setPlatformFilter] = useState<string>('All');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<SMMService | null>(null);
  const [link, setLink] = useState('');
  const [quantity, setQuantity] = useState('');

  // New Features State: Drip-Feed, Favorites, & Live Orders Drawer
  const [isDripFeed, setIsDripFeed] = useState(false);
  const [dripRuns, setDripRuns] = useState('5');
  const [dripInterval, setDripInterval] = useState('60');
  const [favoriteServices, setFavoriteServices] = useState<string[]>([]);
  const [recentOrdersModal, setRecentOrdersModal] = useState(false);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  
  // UI State
  const [serviceModal, setServiceModal] = useState(false);
  const [confirmModal, setConfirmModal] = useState(false);
  const [modalSearchQuery, setModalSearchQuery] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);

  // Custom Decorated Alert Modal State
  const [lastReceiptData, setLastReceiptData] = useState<any | null>(null);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [alertModal, setAlertModal] = useState<{
    visible: boolean;
    type: 'success' | 'error' | 'info';
    title: string;
    message: string;
    orderId?: string;
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: ''
  });

  const showAlert = (title: string, message: string, type: 'success' | 'error' | 'info' = 'info', orderId?: string) => {
    setAlertModal({ visible: true, type, title, message, orderId });
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text && text.trim()) {
        setLink(text.trim());
      } else {
        showAlert("Clipboard Empty", "No text link found in your clipboard.", "info");
      }
    } catch (err) {
      console.error("Paste error:", err);
    }
  };

  const insets = useSafeAreaInsets();

  const fetchUserBalance = async (): Promise<number> => {
    try {
      // 1. Instant Cache Fallback from @dashboard_cache
      const cachedDashboard = await AsyncStorage.getItem('@dashboard_cache');
      if (cachedDashboard) {
        try {
          const parsed = JSON.parse(cachedDashboard);
          const cachedBal = parsed?.userData?.balance ?? parsed?.userData?.credit_balance;
          if (cachedBal != null) {
            const numBal = parseFloat(String(cachedBal)) || 0;
            setWalletBalance(numBal);
          }
        } catch (e) {}
      }

      // 2. Fetch active authenticated user
      const { data: { user } } = await supabase.auth.getUser();
      let userId = user?.id;
      if (!userId) {
        const { data: { session } } = await supabase.auth.getSession();
        userId = session?.user?.id;
      }
      if (!userId) return 0;

      // 3. Query profiles table with select('*') to prevent missing column errors
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profile) {
        const rawBal = profile.balance ?? profile.credit_balance ?? profile.wallet_balance ?? 0;
        const parsedBal = parseFloat(String(rawBal)) || 0;
        setWalletBalance(parsedBal);
        
        // Keep @dashboard_cache updated
        try {
          const currentCacheStr = await AsyncStorage.getItem('@dashboard_cache');
          const currentCache = currentCacheStr ? JSON.parse(currentCacheStr) : {};
          const newCache = { 
            ...currentCache, 
            userData: { ...(currentCache.userData || {}), balance: parsedBal },
            updatedAt: Date.now() 
          };
          await AsyncStorage.setItem('@dashboard_cache', JSON.stringify(newCache));
        } catch (e) {}

        return parsedBal;
      } else if (error) {
        console.error("Profile query error:", error);
      }
    } catch (e) {
      console.error("Balance fetch error:", e);
    }
    return 0;
  };

  useEffect(() => {
    fetchUserBalance();
    fetchData();
    loadFavorites();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        fetchUserBalance();
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const loadFavorites = async () => {
    try {
      const favStr = await AsyncStorage.getItem('@smm_favorites');
      if (favStr) setFavoriteServices(JSON.parse(favStr));
    } catch (e) {}
  };

  const toggleFavorite = async (serviceId: string | number) => {
    const sId = String(serviceId);
    let updated = [...favoriteServices];
    if (updated.includes(sId)) {
      updated = updated.filter(id => id !== sId);
      showAlert("Removed from Favorites", "Package removed from your favorites list", "info");
    } else {
      updated.push(sId);
      showAlert("Added to Favorites ⭐", "Package saved for quick 1-tap re-ordering!", "success");
    }
    setFavoriteServices(updated);
    await AsyncStorage.setItem('@smm_favorites', JSON.stringify(updated));
  };

  const fetchRecentOrders = async () => {
    setLoadingOrders(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('smm_orders')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);
      setRecentOrders(data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchData = async () => {
    try {
      // Load from cache for instant display
      const cachedServices = await AsyncStorage.getItem('smm_services_cache');
      if (cachedServices) {
        setServices(JSON.parse(cachedServices));
        setLoading(false);
      }

      await fetchUserBalance();

      // Fetch Services from Edge Function in background to get latest prices
      const data = await api.smm.invoke({ action: 'services' });

      if (data && data.services && data.services.length > 0) {
        setServices(data.services);
        await AsyncStorage.setItem('smm_services_cache', JSON.stringify(data.services));
      }
    } catch (error: any) {
      console.error("Error fetching services:", error);
      if (services.length === 0) {
        Alert.alert("Error", error.message || "Failed to load services");
      }
    } finally {
      setLoading(false);
    }
  };

  // Filter categories by platform filter & category search query
  const categories = useMemo(() => {
    let cats = Array.from(new Set(services.map(s => s.category.trim())));
    if (platformFilter !== 'All') {
      cats = cats.filter(c => c.toLowerCase().includes(platformFilter.toLowerCase()));
    }
    if (categorySearchQuery.trim()) {
      const q = categorySearchQuery.toLowerCase().trim();
      cats = cats.filter(c => c.toLowerCase().includes(q));
    }
    return cats.sort();
  }, [services, platformFilter, categorySearchQuery]);

  const filteredServices = useMemo(() => {
    let list = services;
    if (selectedCategory) {
      list = list.filter(s => s.category.trim() === selectedCategory);
    }
    if (modalSearchQuery.trim()) {
      const q = modalSearchQuery.toLowerCase().trim();
      list = list.filter(s => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q));
    }
    return list;
  }, [services, selectedCategory, modalSearchQuery]);

  const calculatePrice = () => {
    if (!selectedService || !quantity) return 0;
    const q = parseInt(quantity);
    if (isNaN(q)) return 0;
    const rate = parseFloat(selectedService.rate);
    return (rate / 1000) * q;
  };

  const totalPrice = calculatePrice();

  // Link Platform Detector
  const linkDetector = useMemo(() => {
    if (!link.trim()) return null;
    const l = link.toLowerCase();
    if (l.includes('instagram.com') || l.includes('instagr.am')) return { platform: 'Instagram', icon: 'logo-instagram', color: '#E1306C', example: 'https://instagram.com/p/username' };
    if (l.includes('tiktok.com')) return { platform: 'TikTok', icon: 'logo-tiktok', color: '#000000', example: 'https://tiktok.com/@username/video/123' };
    if (l.includes('youtube.com') || l.includes('youtu.be')) return { platform: 'YouTube', icon: 'logo-youtube', color: '#FF0000', example: 'https://youtube.com/watch?v=abc' };
    if (l.includes('facebook.com') || l.includes('fb.watch')) return { platform: 'Facebook', icon: 'logo-facebook', color: '#1877F2', example: 'https://facebook.com/posts/123' };
    if (l.includes('twitter.com') || l.includes('x.com')) return { platform: 'Twitter/X', icon: 'logo-twitter', color: '#1DA1F2', example: 'https://x.com/username/status/123' };
    if (l.includes('t.me') || l.includes('telegram.org')) return { platform: 'Telegram', icon: 'paper-plane', color: '#0088CC', example: 'https://t.me/channel/123' };
    if (l.includes('spotify.com')) return { platform: 'Spotify', icon: 'musical-notes', color: '#1DB954', example: 'https://open.spotify.com/track/123' };
    return { platform: 'Web Link', icon: 'link-outline', color: T.navyDark, example: 'https://example.com' };
  }, [link]);

  const handleSubmit = async () => {
    if (!selectedService) {
      showAlert("Service Required", "Please select a boost service type before proceeding.", "info");
      return;
    }
    if (!link.trim()) {
      showAlert("Target Link Required", "Please enter or paste a valid post or profile link.", "info");
      return;
    }
    
    const q = parseInt(quantity);
    if (isNaN(q) || q < parseInt(String(selectedService.min)) || q > parseInt(String(selectedService.max))) {
      showAlert("Invalid Quantity", `Quantity must be between ${selectedService.min} and ${selectedService.max}`, "info");
      return;
    }

    // Re-verify balance from DB before client check
    const freshBal = await fetchUserBalance();
    const effectiveBal = Math.max(walletBalance, freshBal);

    if (effectiveBal < totalPrice) {
      showAlert(
        "Insufficient Wallet Balance", 
        `Your current wallet balance is ₦${effectiveBal.toLocaleString(undefined, { minimumFractionDigits: 2 })}, but this order costs ₦${totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}. Please fund your wallet.`, 
        "error"
      );
      return;
    }

    setConfirmModal(true);
  };

  const placeOrder = async () => {
    try {
      setIsSubmitting(true);
      const data = await api.smm.invoke({
        action: 'place_order',
        serviceId: selectedService?.service,
        link: link.trim(),
        quantity: quantity,
        expectedPrice: totalPrice
      });

      if (data && data.error) {
        throw new Error(data.error);
      }

      const orderRef = data.reference || `SMM-${data.order || Date.now()}`;
      const chargedPrice = data.price !== undefined ? parseFloat(data.price) : totalPrice;
      const newBal = data.newBalance !== undefined ? parseFloat(data.newBalance) : Math.max(0, walletBalance - chargedPrice);
      setWalletBalance(newBal);

      // 1. Optimistic Cache Sync
      try {
        const cachedStr = await AsyncStorage.getItem('@dashboard_data_v2');
        if (cachedStr) {
          const cached = JSON.parse(cachedStr);
          if (cached.userData) {
            cached.userData.balance = newBal;
            await AsyncStorage.setItem('@dashboard_data_v2', JSON.stringify(cached));
          }
        }
      } catch (_) {}

      // 2. Notification
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await createAppNotification(
          user.id,
          "Social Boost Order Launched",
          `Order #${data.order || 'SUCCESS'} for ${selectedService?.name} (${quantity} units) has been confirmed and placed on the network.`,
          "service",
          "normal",
          { route: "/(app)/history" }
        );
      }

      setLastReceiptData({
        reference: orderRef,
        type: 'Social Boost',
        description: `${selectedService?.name} (${quantity} units)`,
        amount: chargedPrice,
        status: 'SUCCESSFUL',
        date: new Date(),
        beneficiary: link.trim(),
        paymentMethod: 'Wallet Balance'
      });

      showAlert(
        "Boost Order Launched! 🚀", 
        `Order #${data.order || 'SUCCESS'} has been placed successfully.\nTotal charged: ₦${chargedPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}`, 
        "success", 
        String(data.order || '')
      );
      
      setLink('');
      setQuantity('');
      setSelectedService(null);
      await fetchUserBalance();
    } catch (error: any) {
      const msg = error.message || "Could not place order";
      showAlert("Order Failed ❌", `${msg}\n\nNote: Your wallet balance was NOT charged.`, "error");
    } finally {
      setIsSubmitting(false);
      setConfirmModal(false);
    }
  };

  const getPlatformIcon = (cat: string) => {
    const l = cat.toLowerCase();
    if (l.includes('instagram') || l.includes('ig')) return { name: 'logo-instagram', color: '#E1306C', bg: '#FCE7F3' };
    if (l.includes('facebook') || l.includes('fb')) return { name: 'logo-facebook', color: '#1877F2', bg: '#DBEAFE' };
    if (l.includes('youtube') || l.includes('yt')) return { name: 'logo-youtube', color: '#FF0000', bg: '#FEE2E2' };
    if (l.includes('tiktok') || l.includes('tik')) return { name: 'logo-tiktok', color: '#000000', bg: '#F1F5F9' };
    if (l.includes('twitter') || l.includes('x')) return { name: 'logo-twitter', color: '#1DA1F2', bg: '#E0F2FE' };
    if (l.includes('telegram') || l.includes('tg')) return { name: 'paper-plane', color: '#0088CC', bg: '#E0F2FE' };
    if (l.includes('spotify')) return { name: 'musical-notes', color: '#1DB954', bg: '#DCFCE7' };
    if (l.includes('linkedin')) return { name: 'logo-linkedin', color: '#0A66C2', bg: '#DBEAFE' };
    return { name: 'sparkles', color: T.navyDark, bg: '#F1F5F9' };
  };

  if (loading) {
    return (
      <View style={s.loadingContainer}>
        <ActivityIndicator size="large" color={T.gold} />
        <Text style={s.loadingText}>Loading Social Boost Hub...</Text>
      </View>
    );
  }

  const platformGradient: [string, string, string] =
    platformFilter === 'instagram'
      ? ['#4C1D95', '#BE185D', '#DB2777']
      : platformFilter === 'tiktok'
      ? ['#09090B', '#18181B', '#0E7490']
      : platformFilter === 'youtube'
      ? ['#450A0A', '#991B1B', '#DC2626']
      : platformFilter === 'facebook'
      ? ['#0C1E4E', '#1D4ED8', '#2563EB']
      : platformFilter === 'telegram'
      ? ['#082F49', '#0369A1', '#0284C7']
      : platformFilter === 'spotify'
      ? ['#052E16', '#15803D', '#16A34A']
      : ['#050C24', '#1E1B4B', '#6D28D9'];

  const stepProgress = selectedService && link.trim() && quantity ? 1 : selectedCategory ? 0.66 : 0.33;

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Social Boost Hub"
        badge="INSTANT SMM"
        icon="rocket"
        balance={walletBalance}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
        steps={[
          { n: '1', label: 'Platform', done: Boolean(selectedCategory), active: !selectedCategory },
          { n: '2', label: 'Package', done: Boolean(selectedService), active: Boolean(selectedCategory && !selectedService) },
          { n: '3', label: 'Launch', done: false, active: Boolean(selectedService) },
        ]}
        progressRatio={stepProgress}
        progressComplete={stepProgress === 1}
        subBar={
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="flash" size={12} color="#FDE047" />
              <Text style={{ color: '#CBD5E1', fontSize: 10.5, fontWeight: '700' }}>
                2-15m Start • 30-Day Refill • Non-Drop
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/social-orders' as any)}
              activeOpacity={0.82}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245, 166, 35, 0.2)', borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9 }}
            >
              <Ionicons name="receipt-outline" size={12} color="#FDE68A" />
              <Text style={{ color: '#FDE68A', fontSize: 10.5, fontWeight: '800' }}>Orders</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          ref={guide.scrollViewRef}
          onScroll={guide.handleScroll}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          contentContainerStyle={[
            s.scrollContent,
            { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 80 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Dynamic Promotional Banners */}
          <DynamicBanners placement="social_boost" />

          {/* 🌟 3D FLIPPABLE SOCIAL GROWTH STUDIO PASS 🌟 */}
          <Animated.View
            ref={guide.registerTarget('hero')}
            onLayout={guide.registerLayoutY('hero')}
            collapsable={false}
            style={[{ marginBottom: 14 }, guide.getSpotlightAnimStyle('hero')]}
          >
            <Animated.View style={{ transform: [{ scale: passScale }, { rotate: passTilt }] }}>
              <LinearGradient
                colors={isPassFlipped ? ['#050C24', '#0D1F4D', '#183B8C'] : platformGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.growthCard3D}
              >
                <View pointerEvents="none" style={s.growthOrbGold} />
                <View pointerEvents="none" style={s.growthTopGlint} />
                <Animated.View
                  pointerEvents="none"
                  style={[s.growthSheenBeam, { transform: [{ translateX: passSheen }, { rotate: '22deg' }] }]}
                />

                {!isPassFlipped ? (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 }}>
                        <View style={s.growthIconBadge}>
                          <Ionicons name="rocket" size={18} color="#FDE047" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#FDE68A', fontSize: 8.5, fontWeight: '900', letterSpacing: 1 }}>
                            CREATOR GROWTH STUDIO • {platformFilter.toUpperCase()}
                          </Text>
                          <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginTop: 1 }} numberOfLines={1}>
                            {selectedCategory || 'Viral Followers, Likes & Views'}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity onPress={handleFlipPass} activeOpacity={0.82} style={s.growthFlipBtn}>
                        <Ionicons name="sync" size={11.5} color="#FDE68A" />
                        <Text style={s.growthFlipBtnTxt}>Flip</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={s.growthPreviewPlate}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={{ color: '#E2E8F0', fontSize: 8.5, fontWeight: '800', letterSpacing: 0.7 }}>
                          LIVE BOOST ORDER
                        </Text>
                        <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900', marginTop: 2 }} numberOfLines={1}>
                          {selectedService ? selectedService.name : 'Pick a Category Below to Start'}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: '#FDE68A', fontSize: 15, fontWeight: '900' }}>
                          ₦{totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </Text>
                        <Text style={{ color: '#CBD5E1', fontSize: 9.5, fontWeight: '700' }}>
                          {quantity ? `${parseInt(quantity).toLocaleString()} qty` : 'Ready'}
                        </Text>
                      </View>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                        <Ionicons name="shield-checkmark" size={16} color="#4ADE80" />
                        <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' }}>Safe Boost Guidelines</Text>
                      </View>
                      <TouchableOpacity onPress={handleFlipPass} activeOpacity={0.82} style={s.growthFlipBtn}>
                        <Ionicons name="return-up-back" size={11.5} color="#FDE68A" />
                        <Text style={s.growthFlipBtnTxt}>Front</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={s.growthBackBox}>
                        <Ionicons name="lock-open" size={15} color="#FDE047" />
                        <Text style={s.growthBackTitle}>Public Profile</Text>
                        <Text style={s.growthBackSub}>Set account public</Text>
                      </View>
                      <View style={s.growthBackBox}>
                        <Ionicons name="shield-checkmark" size={15} color="#4ADE80" />
                        <Text style={s.growthBackTitle}>No Password</Text>
                        <Text style={s.growthBackSub}>100% link-only</Text>
                      </View>
                      <View style={s.growthBackBox}>
                        <Ionicons name="refresh-circle" size={15} color="#60A5FA" />
                        <Text style={s.growthBackTitle}>30d Refill</Text>
                        <Text style={s.growthBackSub}>Live order tracking</Text>
                      </View>
                    </View>
                  </>
                )}
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* VIP Platform Filter Carousel & Category Search */}
          <Animated.View
            ref={guide.registerTarget('platforms')}
            onLayout={guide.registerLayoutY('platforms')}
            collapsable={false}
            style={guide.getSpotlightAnimStyle('platforms')}
          >
          <Text style={s.sectionLabel}>Select Platform</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterRow}>
            {[
              { id: 'All', name: 'All Platforms', icon: 'sparkles' },
              { id: 'instagram', name: 'Instagram', icon: 'logo-instagram' },
              { id: 'tiktok', name: 'TikTok', icon: 'logo-tiktok' },
              { id: 'youtube', name: 'YouTube', icon: 'logo-youtube' },
              { id: 'facebook', name: 'Facebook', icon: 'logo-facebook' },
              { id: 'twitter', name: 'Twitter / X', icon: 'logo-twitter' },
              { id: 'telegram', name: 'Telegram', icon: 'paper-plane' },
              { id: 'spotify', name: 'Spotify', icon: 'musical-notes' },
            ].map((tab) => {
              const isActive = platformFilter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => {
                    setPlatformFilter(tab.id);
                    setSelectedCategory(null);
                    setSelectedService(null);
                  }}
                  activeOpacity={0.8}
                  style={[s.filterPill, isActive ? s.filterPillActive : null]}
                >
                  <Ionicons name={tab.icon as any} size={12} color={isActive ? T.gold : T.textSub} />
                  <Text style={[s.filterPillText, isActive ? s.filterPillTextActive : null]}>{tab.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Direct Category Search Bar */}
          <View style={s.searchBarRow}>
            <Ionicons name="search" size={14} color={T.textSub} style={{ marginRight: 6 }} />
            <TextInput
              style={s.searchBarInput}
              placeholder="Search category (e.g. Followers, Likes, Views)..."
              placeholderTextColor={T.textSub}
              value={categorySearchQuery}
              onChangeText={setCategorySearchQuery}
              autoCapitalize="none"
            />
            {categorySearchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setCategorySearchQuery('')}>
                <Ionicons name="close-circle" size={14} color={T.textSub} />
              </TouchableOpacity>
            )}
          </View>

          <View style={s.sectionHeaderRow}>
            <Text style={s.sectionLabel}>Service Categories ({categories.length})</Text>
            {selectedCategory && (
              <TouchableOpacity onPress={() => { setSelectedCategory(null); setSelectedService(null); }}>
                <Text style={s.clearCategoryText}>Clear Selection</Text>
              </TouchableOpacity>
            )}
          </View>
          
          {/* Category Cards Grid with Crisp Light Cards */}
          <View style={s.catGrid}>
            {categories.map((cat, i) => {
              const isSelected = selectedCategory === cat;
              const icon = getPlatformIcon(cat);
              return (
                <TouchableOpacity 
                  key={i} 
                  onPress={() => {
                    setSelectedCategory(cat);
                    setSelectedService(null);
                  }}
                  activeOpacity={0.7}
                  style={[s.catCard, isSelected ? s.catCardActive : null]}
                >
                  <View style={[s.catIconBox, isSelected ? s.catIconBoxActive : { backgroundColor: icon.bg }]}>
                    <Ionicons name={icon.name as any} size={16} color={isSelected ? '#FFFFFF' : icon.color} />
                  </View>
                  <Text style={[s.catCardText, isSelected ? s.catCardTextActive : null]} numberOfLines={2}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          </Animated.View>

          {/* Service & Order Form Section */}
          {selectedCategory && (
            <View style={s.formCard}>
              <View style={s.formHeaderRow}>
                <Text style={s.formHeading}>Boost Order Builder</Text>
                <View style={s.categoryTagPill}>
                  <Text style={s.categoryTagPillText}>{selectedCategory}</Text>
                </View>
              </View>
              
              <View style={s.fieldGroup}>
                <Text style={s.fieldLabel}>1. Select Package Type</Text>
                <TouchableOpacity 
                  onPress={() => setServiceModal(true)}
                  style={s.selectBtn}
                  activeOpacity={0.8}
                >
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[s.selectBtnText, selectedService ? s.selectBtnTextFilled : null]} numberOfLines={2}>
                      {selectedService ? selectedService.name : "Choose a boost package..."}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down-circle" size={18} color={T.gold} />
                </TouchableOpacity>
              </View>

              {selectedService && (
                <>
                  <View style={s.rateInfoBox}>
                    <View>
                      <Text style={s.rateInfoLabel}>Rate per 1,000</Text>
                      <Text style={s.rateInfoValue}>₦{parseFloat(selectedService.rate).toLocaleString()}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={s.rateInfoSubLabel}>Min / Max Limits</Text>
                      <Text style={s.rateInfoSubValue}>{selectedService.min} - {selectedService.max} • ⚡ Instant</Text>
                    </View>
                  </View>

                  <View style={s.fieldGroup}>
                    <View style={s.fieldHeaderRow}>
                      <Text style={s.fieldLabel}>2. Target Link / Username</Text>
                      {linkDetector && (
                        <View style={s.detectedChip}>
                          <Ionicons name={linkDetector.icon as any} size={10} color={linkDetector.color} />
                          <Text style={s.detectedChipText}>{linkDetector.platform} Detected</Text>
                        </View>
                      )}
                    </View>

                    <View style={s.inputWithBtnContainer}>
                      <TextInput
                        style={s.inputWithBtn}
                        placeholder={linkDetector ? `e.g. ${linkDetector.example}` : "Paste link e.g. https://instagram.com/p/..."}
                        placeholderTextColor={T.textSub}
                        value={link}
                        onChangeText={setLink}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <TouchableOpacity 
                        onPress={pasteFromClipboard}
                        activeOpacity={0.7}
                        style={s.pasteBtn}
                      >
                        <Ionicons name="clipboard-outline" size={12} color={T.gold} />
                        <Text style={s.pasteBtnText}>Paste</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={s.fieldGroup}>
                    <Text style={s.fieldLabel}>3. Select Quantity</Text>
                    <TextInput
                      style={s.standardInput}
                      placeholder={`Min: ${selectedService.min} • Max: ${selectedService.max}`}
                      placeholderTextColor={T.textSub}
                      value={quantity}
                      onChangeText={setQuantity}
                      keyboardType="numeric"
                    />
                    
                    {/* Quick Quantity Selector Chips */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.qtyChipsRow}>
                      {['100', '500', '1000', '2500', '5000', '10000', '25000', '50000'].map((val) => (
                        <TouchableOpacity
                          key={val}
                          onPress={() => setQuantity(val)}
                          activeOpacity={0.7}
                          style={[s.qtyChip, quantity === val ? s.qtyChipActive : null]}
                        >
                          <Text style={[s.qtyChipText, quantity === val ? { color: '#FFFFFF' } : null]}>+{parseInt(val).toLocaleString()}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>

                  {/* Feature: Drip-Feed Organic Speed Controls */}
                  <View style={{ backgroundColor: '#F8FAFC', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14 }}>
                    <TouchableOpacity 
                      onPress={() => setIsDripFeed(!isDripFeed)} 
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="time" size={14} color={T.gold} />
                        <View>
                          <Text style={{ fontSize: 11, fontWeight: '900', color: T.navyDark }}>Natural Drip-Feed Delivery</Text>
                          <Text style={{ fontSize: 9, color: T.textSub }}>Deliver in gradual organic batches over time</Text>
                        </View>
                      </View>
                      <View style={{ backgroundColor: isDripFeed ? T.gold : '#CBD5E1', width: 34, height: 18, borderRadius: 9, padding: 2, alignItems: isDripFeed ? 'flex-end' : 'flex-start' }}>
                        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#FFFFFF' }} />
                      </View>
                    </TouchableOpacity>

                    {isDripFeed && (
                      <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderColor: '#E2E8F0', flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 8, fontWeight: 'bold', color: T.textSub, marginBottom: 2 }}>Runs (Times):</Text>
                          <TextInput
                            value={dripRuns}
                            onChangeText={setDripRuns}
                            keyboardType="numeric"
                            style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 8, height: 32, fontSize: 11, fontWeight: 'bold', color: T.navyDark }}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 8, fontWeight: 'bold', color: T.textSub, marginBottom: 2 }}>Interval (Mins):</Text>
                          <TextInput
                            value={dripInterval}
                            onChangeText={setDripInterval}
                            keyboardType="numeric"
                            style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 8, height: 32, fontSize: 11, fontWeight: 'bold', color: T.navyDark }}
                          />
                        </View>
                      </View>
                    )}
                  </View>

                  {/* Executive Dark Navy & Gold Summary Breakdown */}
                  <View style={s.summaryCard}>
                    <View style={s.summaryHeaderRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Ionicons name="receipt" size={14} color={T.gold} />
                        <Text style={s.summaryHeadingText}>Order Summary</Text>
                      </View>
                      <View style={s.deliveryBadge}>
                        <Text style={s.deliveryBadgeText}>⚡ 2-15 Mins Start</Text>
                      </View>
                    </View>

                    <View style={s.summaryItemRow}>
                      <Text style={s.summaryItemLabel}>Service Rate (per 1k)</Text>
                      <Text style={s.summaryItemValue}>₦{parseFloat(selectedService.rate).toLocaleString()}</Text>
                    </View>

                    <View style={s.summaryItemRow}>
                      <Text style={s.summaryItemLabel}>Target Quantity</Text>
                      <Text style={s.summaryItemValue}>{quantity ? parseInt(quantity).toLocaleString() : '0'}</Text>
                    </View>

                    <View style={s.summaryTotalRow}>
                      <Text style={s.summaryTotalLabel}>Total Charge</Text>
                      <Text style={s.summaryTotalValue}>₦{totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text>
                    </View>
                  </View>

                  {/* Wallet Balance Verification Banner */}
                  <View style={[
                    s.balanceCheckCard,
                    walletBalance >= totalPrice ? s.balanceCheckCardOk : s.balanceCheckCardLow
                  ]}>
                    <Ionicons 
                      name={walletBalance >= totalPrice ? "checkmark-circle" : "warning"} 
                      size={14} 
                      color={walletBalance >= totalPrice ? T.success : T.danger} 
                    />
                    <Text style={[
                      s.balanceCheckText,
                      walletBalance >= totalPrice ? { color: T.success } : { color: T.danger }
                    ]}>
                      {walletBalance >= totalPrice 
                        ? `Available Balance: ₦${walletBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                        : `Insufficient Balance (₦${walletBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })})`
                      }
                    </Text>
                    {walletBalance < totalPrice && (
                      <TouchableOpacity onPress={() => router.push('/(app)/wallet')} style={s.fundShortcutBtn}>
                        <Text style={s.fundShortcutBtnText}>Fund Wallet</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Glowing Submit Button */}
                  <TouchableOpacity 
                    onPress={handleSubmit}
                    disabled={isSubmitting}
                    activeOpacity={0.85}
                    style={[s.submitBtn, isSubmitting ? { backgroundColor: T.navyMid } : null]}
                  >
                    {isSubmitting ? (
                      <View style={s.submittingRow}>
                        <ActivityIndicator size="small" color={T.gold} />
                        <Text style={s.submittingText}>Launching Order...</Text>
                      </View>
                    ) : (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <View style={s.submitIconBox}>
                            <Ionicons name="rocket" size={16} color={T.gold} />
                          </View>
                          <View>
                            <Text style={s.submitBtnTitle}>Submit Order Now</Text>
                            <Text style={s.submitBtnSub}>Instant Delivery • Safe & Refill Guaranteed</Text>
                          </View>
                        </View>
                        <View style={s.submitPricePill}>
                          <Text style={s.submitPricePillText}>₦{totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text>
                        </View>
                      </>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Service Selection Modal */}
      <Modal visible={serviceModal} animationType="slide" transparent={true}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHandle} />
            
            <View style={s.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={s.modalHeaderIconBox}>
                  <Ionicons name="sparkles" size={14} color={T.gold} />
                </View>
                <Text style={s.modalHeaderTitle}>Select Boost Package</Text>
              </View>
              <TouchableOpacity onPress={() => setServiceModal(false)} style={s.modalCloseBtn}>
                <Ionicons name="close" size={16} color={T.textSub} />
              </TouchableOpacity>
            </View>

            {/* Modal Search Bar */}
            <View style={s.modalSearchBox}>
              <Ionicons name="search" size={14} color={T.textSub} />
              <TextInput 
                style={s.modalSearchInput}
                placeholder="Search packages (e.g. Real Followers, Likes, Views)..."
                placeholderTextColor={T.textSub}
                value={modalSearchQuery}
                onChangeText={setModalSearchQuery}
                autoCapitalize="none"
              />
              {modalSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setModalSearchQuery('')}>
                  <Ionicons name="close-circle" size={14} color={T.textSub} />
                </TouchableOpacity>
              )}
            </View>

            {selectedCategory && (
              <View style={s.categoryBadgePill}>
                <Text style={s.categoryBadgePillText}>{selectedCategory}</Text>
              </View>
            )}

            <FlatList 
              data={filteredServices}
              keyExtractor={(item, index) => item.service.toString() + index.toString()}
              initialNumToRender={15}
              maxToRenderPerBatch={10}
              windowSize={5}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 24 }}
              ListEmptyComponent={() => (
                <View style={s.emptyBox}>
                  <Ionicons name="search-outline" size={32} color={T.border} />
                  <Text style={s.emptyText}>No matching services found</Text>
                </View>
              )}
              renderItem={({ item }) => {
                const isSelected = selectedService?.service === item.service;
                return (
                  <TouchableOpacity 
                    activeOpacity={0.8}
                    style={[s.serviceOptionItem, isSelected ? s.serviceOptionItemActive : null]}
                    onPress={() => {
                      setSelectedService(item);
                      setServiceModal(false);
                    }}
                  >
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={[s.serviceOptionName, isSelected ? { color: '#FFFFFF' } : null]}>{item.name}</Text>
                      <View style={s.serviceOptionMetaRow}>
                        <View style={s.instantBadge}>
                          <Text style={s.instantBadgeText}>⚡ Instant</Text>
                        </View>
                        <Text style={[s.serviceOptionLimits, isSelected ? { color: '#94A3B8' } : null]}>
                          Min: {item.min} • Max: {item.max}
                        </Text>
                      </View>
                    </View>
                    
                    <View style={{ alignItems: 'flex-end' }}>
                      <View style={s.serviceRateTag}>
                        <Text style={s.serviceRateTagText}>₦{parseFloat(item.rate).toLocaleString()}</Text>
                      </View>
                      <Text style={[s.serviceRateSub, isSelected ? { color: T.gold } : null]}>
                        {isSelected ? '✓ Selected' : 'per 1,000'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Order Confirmation Modal */}
      <Modal visible={confirmModal} animationType="fade" transparent={true}>
        <View style={s.modalOverlayCenter}>
          <View style={s.confirmModalCard}>
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <View style={s.confirmHeaderIconBox}>
                <Ionicons name={linkDetector?.icon as any || "flash"} size={22} color={T.gold} />
              </View>
              <Text style={s.confirmModalTitle}>Confirm Social Boost</Text>
              <Text style={s.confirmModalSub}>Review your order details before launching</Text>
            </View>

            <View style={s.confirmReceiptCard}>
              <View style={{ marginBottom: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#334155' }}>
                <Text style={s.receiptItemLabel}>Selected Package</Text>
                <Text style={s.receiptItemValueTitle}>{selectedService?.name}</Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Target Link</Text>
                <Text style={s.receiptValText} numberOfLines={1}>{link}</Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Quantity</Text>
                <Text style={s.receiptValText}>{quantity ? parseInt(quantity).toLocaleString() : '0'}</Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Delivery Speed</Text>
                <Text style={s.speedText}>⚡ 2 - 15 Mins Start</Text>
              </View>

              <View style={s.receiptTotalRow}>
                <Text style={s.receiptTotalLabel}>Total Payable</Text>
                <Text style={s.receiptTotalVal}>₦{totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text>
              </View>
            </View>

            <View style={s.balanceCheckPill}>
              <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '600' }}>Wallet After Order:</Text>
              <Text style={{ color: '#F8FAFC', fontSize: 11, fontWeight: '800' }}>₦{(walletBalance - totalPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text>
            </View>

            <View style={s.modalBtnRow}>
              <TouchableOpacity 
                onPress={() => setConfirmModal(false)}
                disabled={isSubmitting}
                style={s.cancelBtn}
              >
                <Text style={s.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                onPress={placeOrder}
                disabled={isSubmitting}
                activeOpacity={0.8}
                style={s.confirmSubmitBtn}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={T.navyDark} />
                ) : (
                  <>
                    <Ionicons name="rocket" size={14} color={T.navyDark} style={{ marginRight: 4 }} />
                    <Text style={s.confirmSubmitBtnText}>Confirm & Launch</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Custom Decorated Alert Modal */}
      <Modal visible={alertModal.visible} animationType="fade" transparent={true}>
        <View style={s.modalOverlayCenter}>
          <View style={s.alertModalCard}>
            <View style={[
              s.alertIconBox,
              alertModal.type === 'success' ? { backgroundColor: '#D1FAE5', borderColor: '#34D399' } :
              alertModal.type === 'error' ? { backgroundColor: '#FEE2E2', borderColor: '#F87171' } : { backgroundColor: '#FEF3C7', borderColor: '#FBBF24' }
            ]}>
              <Ionicons 
                name={
                  alertModal.type === 'success' ? 'checkmark-circle' :
                  alertModal.type === 'error' ? 'alert-circle' : 'information-circle'
                } 
                size={28} 
                color={
                  alertModal.type === 'success' ? T.success :
                  alertModal.type === 'error' ? T.danger : T.gold
                } 
              />
            </View>

            <Text style={s.alertModalTitle}>{alertModal.title}</Text>
            <Text style={s.alertModalMessage}>{alertModal.message}</Text>

            {alertModal.orderId && (
              <View style={s.orderIdBox}>
                <Text style={s.orderIdText}>Order ID: #{alertModal.orderId}</Text>
                <TouchableOpacity 
                  onPress={async () => {
                    if (alertModal.orderId) {
                      await Clipboard.setStringAsync(alertModal.orderId);
                      showAlert("Copied!", "Order ID copied to clipboard.", "success");
                    }
                  }}
                  style={s.copyBtn}
                >
                  <Ionicons name="copy-outline" size={11} color={T.gold} />
                  <Text style={s.copyBtnText}>Copy</Text>
                </TouchableOpacity>
              </View>
            )}

            {alertModal.type === 'success' && lastReceiptData && (
              <TouchableOpacity
                onPress={() => setExportModalVisible(true)}
                style={{
                  backgroundColor: T.gold,
                  width: '100%',
                  height: 38,
                  borderRadius: 8,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10,
                  gap: 6
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="download-outline" size={15} color={T.navyDark} />
                <Text style={{ color: T.navyDark, fontSize: 11, fontWeight: '900' }}>Download Receipt (PDF / PNG)</Text>
              </TouchableOpacity>
            )}

            <View style={s.alertBtnRow}>
              {alertModal.type === 'success' ? (
                <>
                  <TouchableOpacity 
                    onPress={() => setAlertModal(prev => ({ ...prev, visible: false }))}
                    style={s.alertCloseBtn}
                  >
                    <Text style={s.alertCloseBtnText}>Close</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    onPress={() => {
                      setAlertModal(prev => ({ ...prev, visible: false }));
                      router.push('/social-orders');
                    }}
                    style={s.alertViewOrdersBtn}
                  >
                    <Ionicons name="receipt" size={12} color={T.navyDark} style={{ marginRight: 3 }} />
                    <Text style={s.alertViewOrdersBtnText}>View Orders</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity 
                  onPress={() => setAlertModal(prev => ({ ...prev, visible: false }))}
                  style={s.alertOkBtn}
                >
                  <Text style={s.alertOkBtnText}>OK, Got It</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* DUAL FORMAT RECEIPT EXPORT MODAL (PDF / PNG) */}
      <ReceiptExportModal
        visible={exportModalVisible}
        onClose={() => setExportModalVisible(false)}
        receiptData={lastReceiptData}
      />

      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  growthCard3D: {
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    borderBottomWidth: 5,
    borderBottomColor: '#D97706',
    shadowColor: '#040A1C',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  growthOrbGold: {
    position: 'absolute',
    right: -28,
    top: -28,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 14,
    borderColor: 'rgba(245, 166, 35, 0.14)',
  },
  growthTopGlint: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  growthSheenBeam: {
    position: 'absolute',
    top: -45,
    bottom: -45,
    width: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  growthIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  growthFlipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  growthFlipBtnTxt: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },
  growthPreviewPlate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  growthBackBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderRadius: 13,
    padding: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
  },
  growthBackTitle: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
    marginTop: 4,
  },
  growthBackSub: {
    color: '#CBD5E1',
    fontSize: 9,
    textAlign: 'center',
    marginTop: 1,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: T.bgLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: T.textSub,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 10,
  },
  header: {
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  headerTitleCol: {
    alignItems: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  balanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 16,
    marginTop: 3,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  balanceChipText: {
    color: T.gold,
    fontSize: 10,
    fontWeight: '800',
    marginLeft: 3,
  },
  topFeatureBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  topFeaturePill: {
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  topFeaturePillText: {
    fontSize: 8.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 100,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    marginTop: 6,
  },
  sectionLabel: {
    color: T.textMain,
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
    marginLeft: 2,
  },
  clearCategoryText: {
    color: T.gold,
    fontSize: 10,
    fontWeight: '700',
  },
  filterRow: {
    marginBottom: 12,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: T.border,
  },
  filterPillActive: {
    backgroundColor: T.navyDark,
    borderColor: T.navyDark,
  },
  filterPillText: {
    color: T.textSub,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 5,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    marginBottom: 14,
  },
  searchBarInput: {
    flex: 1,
    fontSize: 11,
    color: T.textMain,
    fontWeight: '600',
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 16,
  },
  catCard: {
    width: (SCREEN_WIDTH - 52) / 4,
    aspectRatio: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  catCardActive: {
    backgroundColor: T.navyDark,
    borderColor: T.gold,
  },
  catIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  catIconBoxActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  catCardText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: T.textSub,
    textAlign: 'center',
    lineHeight: 11,
  },
  catCardTextActive: {
    color: T.gold,
  },
  formCard: {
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
    marginBottom: 20,
  },
  formHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  formHeading: {
    fontSize: 11,
    fontWeight: '900',
    color: T.textMain,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  categoryTagPill: {
    backgroundColor: T.navyDark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryTagPillText: {
    color: T.gold,
    fontSize: 9,
    fontWeight: '800',
  },
  fieldGroup: {
    marginBottom: 12,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  fieldLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: T.textSub,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  selectBtn: {
    backgroundColor: T.bgLight,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: T.border,
  },
  selectBtnText: {
    fontSize: 11,
    color: T.textSub,
    fontWeight: '600',
  },
  selectBtnTextFilled: {
    color: T.textMain,
    fontWeight: '800',
  },
  rateInfoBox: {
    backgroundColor: T.infoBg,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rateInfoLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#1E40AF',
  },
  rateInfoValue: {
    fontSize: 13,
    fontWeight: '900',
    color: '#1E3A8A',
    marginTop: 1,
  },
  rateInfoSubLabel: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#2563EB',
  },
  rateInfoSubValue: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#1E40AF',
    marginTop: 1,
  },
  detectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.successBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  detectedChipText: {
    color: '#065F46',
    fontSize: 8.5,
    fontWeight: '800',
    marginLeft: 3,
  },
  inputWithBtnContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.bgLight,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: T.border,
  },
  inputWithBtn: {
    flex: 1,
    paddingVertical: 6,
    fontSize: 11,
    color: T.textMain,
    fontWeight: '600',
  },
  pasteBtn: {
    backgroundColor: T.navyDark,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pasteBtnText: {
    color: T.gold,
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginLeft: 3,
  },
  standardInput: {
    backgroundColor: T.bgLight,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 11,
    color: T.textMain,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: T.border,
  },
  qtyChipsRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  qtyChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    marginRight: 5,
    borderWidth: 1,
    borderColor: T.border,
  },
  qtyChipActive: {
    backgroundColor: T.navyDark,
    borderColor: T.navyDark,
  },
  qtyChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: T.textMain,
  },
  summaryCard: {
    backgroundColor: T.navyDark,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 10,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    marginBottom: 8,
  },
  summaryHeadingText: {
    color: '#CBD5E1',
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginLeft: 5,
  },
  deliveryBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  deliveryBadgeText: {
    color: T.gold,
    fontSize: 8.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  summaryItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  summaryItemLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '600',
  },
  summaryItemValue: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '800',
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#334155',
    marginTop: 4,
  },
  summaryTotalLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  summaryTotalValue: {
    color: T.gold,
    fontSize: 16,
    fontWeight: '900',
  },
  balanceCheckCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  balanceCheckCardOk: {
    backgroundColor: T.successBg,
    borderColor: '#A7F3D0',
  },
  balanceCheckCardLow: {
    backgroundColor: T.dangerBg,
    borderColor: '#FCA5A5',
  },
  balanceCheckText: {
    fontSize: 10,
    fontWeight: '800',
    flex: 1,
    marginLeft: 5,
  },
  fundShortcutBtn: {
    backgroundColor: T.danger,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  fundShortcutBtnText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  submitBtn: {
    backgroundColor: T.navyDark,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: T.gold,
    shadowColor: T.gold,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  submittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  submittingText: {
    color: T.gold,
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 6,
    textTransform: 'uppercase',
  },
  submitIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  submitBtnTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  submitBtnSub: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '600',
  },
  submitPricePill: {
    backgroundColor: T.gold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  submitPricePillText: {
    color: T.navyDark,
    fontSize: 11,
    fontWeight: '900',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    maxHeight: '82%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: T.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalHeaderIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  modalHeaderTitle: {
    color: T.navyDark,
    fontSize: 14,
    fontWeight: '900',
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: T.bgLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.bgLight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: T.border,
    marginBottom: 10,
  },
  modalSearchInput: {
    flex: 1,
    marginLeft: 6,
    fontSize: 11,
    color: T.textMain,
    fontWeight: '600',
  },
  categoryBadgePill: {
    alignSelf: 'flex-start',
    backgroundColor: T.navyDark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    marginBottom: 8,
  },
  categoryBadgePillText: {
    color: T.gold,
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  emptyBox: {
    paddingVertical: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: T.textSub,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 6,
  },
  serviceOptionItem: {
    backgroundColor: T.bgLight,
    borderRadius: 12,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: T.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  serviceOptionItemActive: {
    backgroundColor: T.navyDark,
    borderColor: T.gold,
  },
  serviceOptionName: {
    fontSize: 11,
    fontWeight: '800',
    color: T.textMain,
    lineHeight: 16,
  },
  serviceOptionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  instantBadge: {
    backgroundColor: T.successBg,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  instantBadgeText: {
    color: '#047857',
    fontSize: 8.5,
    fontWeight: '800',
  },
  serviceOptionLimits: {
    fontSize: 9,
    fontWeight: '600',
    color: T.textSub,
  },
  serviceRateTag: {
    backgroundColor: T.navyDark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  serviceRateTagText: {
    color: T.gold,
    fontSize: 11,
    fontWeight: '900',
  },
  serviceRateSub: {
    fontSize: 7.5,
    fontWeight: '800',
    color: T.textSub,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  confirmModalCard: {
    backgroundColor: T.navyDark,
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  confirmHeaderIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  confirmModalTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  confirmModalSub: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  confirmReceiptCard: {
    backgroundColor: '#020617',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 12,
  },
  receiptItemLabel: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  receiptItemValueTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 16,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  receiptLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '600',
  },
  receiptValText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '800',
    maxWidth: 150,
  },
  speedText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '800',
  },
  receiptTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    marginTop: 4,
  },
  receiptTotalLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  receiptTotalVal: {
    color: T.gold,
    fontSize: 15,
    fontWeight: '900',
  },
  balanceCheckPill: {
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  cancelBtnText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  confirmSubmitBtn: {
    flex: 2,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: T.gold,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  confirmSubmitBtnText: {
    color: T.navyDark,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  alertModalCard: {
    backgroundColor: T.navyDark,
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  alertIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 1,
  },
  alertModalTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 4,
  },
  alertModalMessage: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 16,
  },
  orderIdBox: {
    backgroundColor: '#020617',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 14,
  },
  orderIdText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
  },
  copyBtnText: {
    color: T.gold,
    fontSize: 8.5,
    fontWeight: '800',
    marginLeft: 2,
  },
  alertBtnRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  alertCloseBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  alertCloseBtnText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  alertViewOrdersBtn: {
    flex: 1.5,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: T.gold,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  alertViewOrdersBtnText: {
    color: T.navyDark,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  alertOkBtn: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: T.navyDark,
    borderWidth: 1,
    borderColor: T.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertOkBtnText: {
    color: T.gold,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
});
