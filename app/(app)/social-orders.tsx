import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  TextInput,
  RefreshControl,
  Animated,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../services/supabase';
import { api } from '../../services/api';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

const T = {
  primary: '#ec4899',
  navy: '#0d1b3e',
  white: '#ffffff',
  gray: '#F1F5F9',
  text: '#0F172A',
  textLight: '#64748b',
  border: '#CBD5E1',
  gold: '#f5a623',
};

interface OrderTx {
  id: string;
  amount: number;
  reference: string;
  status: string;
  created_at: string;
  description: string;
}

const SOCIAL_ORDERS_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#F5A623', '#D97706'],
    accentColor: '#F5A623',
    tag: 'STEP 1 • LIVE ORDER VAULT',
    title: 'Balance & Instant New Boost',
    desc: 'Check your wallet balance, refresh live progress, or tap New Boost anytime to launch another campaign.',
  },
  {
    key: 'search',
    icon: 'search',
    accent: ['#2563EB', '#1D4ED8'],
    accentColor: '#2563EB',
    tag: 'STEP 2 • SEARCH & LIVE STATUS',
    title: 'Track Every Order Real-Time',
    desc: 'Search by Order ID or service name, filter by status, and tap Check Live Status on any card for real-time Remains & Start Count.',
    finishLabel: 'Track Orders',
  },
];

export default function SocialOrdersScreen() {
  const insets = useSafeAreaInsets();
  const guide = useNinSpotlightGuide('@social_orders_spotlight_v1', SOCIAL_ORDERS_TOUR_STEPS);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [orders, setOrders] = useState<OrderTx[]>([]);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [liveStatusMap, setLiveStatusMap] = useState<Record<string, any>>({});
  const [checkingMap, setCheckingMap] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'processing' | 'pending' | 'cancelled'>('all');

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const [ordersRes, profRes] = await Promise.all([
        supabase
          .from('transactions')
          .select('*')
          .eq('user_id', session.user.id)
          .like('reference', 'SMM-%')
          .order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('balance')
          .eq('id', session.user.id)
          .maybeSingle(),
      ]);

      if (profRes.data) setWalletBalance(Number(profRes.data.balance || 0));
      if (ordersRes.error) throw ordersRes.error;
      const fetchedOrders = ordersRes.data || [];
      setOrders(fetchedOrders);

      fetchedOrders.slice(0, 12).forEach((order) => {
        checkStatus(order.id, order.reference, true);
      });
    } catch (error: any) {
      console.error(error);
      Alert.alert('Error', 'Failed to load orders');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchOrders();
  }, []);

  const checkStatus = async (orderIdKey: string, reference: string, silent = false) => {
    try {
      setCheckingMap((prev) => ({ ...prev, [orderIdKey]: true }));
      const parts = reference.split('-');
      if (parts.length < 2) return;
      const orderId = parts[1];

      if (orderId === 'undefined' || !orderId) {
        if (!silent) throw new Error('This order encountered a processing issue and has no valid ID.');
        return;
      }

      const data = await api.smm.invoke({ action: 'status', orderId });
      setLiveStatusMap((prev) => ({
        ...prev,
        [orderIdKey]: data,
      }));
    } catch (error: any) {
      if (!silent) Alert.alert('Error', error.message || 'Failed to check status');
    } finally {
      setCheckingMap((prev) => ({ ...prev, [orderIdKey]: false }));
    }
  };

  const getStatusStyle = (status: string) => {
    const st = String(status || '').toLowerCase();
    if (st.includes('completed') || st.includes('success'))
      return { key: 'completed', bg: '#dcfce7', txt: '#15803d', label: 'Completed' };
    if (st.includes('in progress') || st.includes('processing'))
      return { key: 'processing', bg: '#dbeafe', txt: '#1d4ed8', label: 'Processing' };
    if (st.includes('pending'))
      return { key: 'pending', bg: '#fef3c7', txt: '#b45309', label: 'Pending' };
    if (st.includes('cancel') || st.includes('partial') || st.includes('fail'))
      return { key: 'cancelled', bg: '#fee2e2', txt: '#991b1b', label: 'Cancelled' };
    return { key: 'pending', bg: '#f1f5f9', txt: '#475569', label: status || 'Placed' };
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      const liveData = liveStatusMap[order.id];
      const stInfo = getStatusStyle(liveData ? liveData.status : 'Placed');
      if (statusFilter !== 'all' && stInfo.key !== statusFilter) return false;
      if (!q) return true;
      return (
        String(order.description || '').toLowerCase().includes(q) ||
        String(order.reference || '').toLowerCase().includes(q)
      );
    });
  }, [orders, liveStatusMap, searchQuery, statusFilter]);

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      <NinFlagshipHeader
        title="Social Orders"
        badge="LIVE TRACKER"
        icon="receipt"
        balance={walletBalance}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(y) => {
          guide.headerBottomRef.current = y;
        }}
        subBar={
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="pulse" size={13} color="#4ADE80" />
              <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '700' }}>
                {orders.length} Total Boost Order{orders.length === 1 ? '' : 's'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/social-boost' as any)}
              activeOpacity={0.84}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5A623', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 10 }}
            >
              <Ionicons name="rocket" size={12} color="#060D21" />
              <Text style={{ color: '#060D21', fontSize: 10.5, fontWeight: '900' }}>New Boost</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.content,
          { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60 },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.navy} />}
      >
        {/* Search & Filter Pills */}
        <Animated.View
          ref={guide.registerTarget('search')}
          onLayout={guide.registerLayoutY('search')}
          collapsable={false}
          style={guide.getSpotlightAnimStyle('search')}
        >
          <View style={s.searchBox}>
            <Ionicons name="search" size={16} color={T.textLight} style={{ marginRight: 8 }} />
            <TextInput
              style={s.searchInput}
              placeholder="Search by Order ID or service..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={17} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingBottom: 14 }}>
            {[
              { id: 'all', label: 'All' },
              { id: 'completed', label: 'Completed' },
              { id: 'processing', label: 'Processing' },
              { id: 'pending', label: 'Pending' },
              { id: 'cancelled', label: 'Cancelled' },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setStatusFilter(tab.id as any)}
                  activeOpacity={0.8}
                  style={[s.filterPill, active && s.filterPillActive]}
                >
                  <Text style={[s.filterPillTxt, active && s.filterPillTxtActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Animated.View>

        {loading ? (
          <View style={s.center}>
            <ActivityIndicator size="large" color={T.navy} />
          </View>
        ) : filteredOrders.length === 0 ? (
          <View style={s.emptyCard}>
            <View style={s.emptyIconBg}>
              <Ionicons name="receipt-outline" size={40} color={T.navy} />
            </View>
            <Text style={s.emptyTitle}>No Orders Found</Text>
            <Text style={s.emptyTxt}>
              {orders.length === 0
                ? 'You have not placed any social media boost order yet.'
                : 'No orders match your current filter or search.'}
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/(app)/social-boost' as any)}
              activeOpacity={0.85}
              style={{ marginTop: 16, borderRadius: 14, overflow: 'hidden', borderBottomWidth: 3, borderBottomColor: '#F5A623' }}
            >
              <LinearGradient colors={['#060F29', '#0D1B3E', '#1D3E8A']} style={{ paddingHorizontal: 18, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="rocket" size={14} color="#F5A623" />
                <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' }}>Launch First Boost</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        ) : (
          filteredOrders.map((order) => {
            const liveData = liveStatusMap[order.id];
            const displayStatus = liveData ? liveData.status : 'Placed';
            const stStyle = getStatusStyle(displayStatus);
            const orderNum = order.reference.replace('SMM-', '');

            return (
              <View key={order.id} style={s.card}>
                <View style={s.cardHeader}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={s.cardTitle} numberOfLines={2}>
                      {order.description}
                    </Text>
                    <TouchableOpacity
                      onPress={async () => {
                        await Clipboard.setStringAsync(orderNum);
                        Alert.alert('Copied', `Order ID ${orderNum} copied to clipboard!`);
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
                    >
                      <Text style={{ fontSize: 10.5, color: T.textLight, fontWeight: '800' }}>ID: #{orderNum}</Text>
                      <Ionicons name="copy-outline" size={11.5} color="#1D4ED8" style={{ marginLeft: 5 }} />
                    </TouchableOpacity>
                  </View>
                  <Text style={s.cardAmount}>
                    ₦{Number(order.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </Text>
                </View>

                <View style={s.cardRow}>
                  <View style={s.dateBox}>
                    <Ionicons name="calendar-outline" size={12} color={T.textLight} />
                    <Text style={s.dateTxt}>
                      {new Date(order.created_at).toLocaleDateString()}{' '}
                      {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: stStyle.bg }]}>
                    <Text style={[s.badgeTxt, { color: stStyle.txt }]}>{stStyle.label}</Text>
                  </View>
                </View>

                {liveData && liveData.remains !== undefined && (
                  <View style={{ backgroundColor: '#F8FAFC', padding: 9, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0', flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 10.5, color: T.textLight, fontWeight: '700' }}>
                      Remains: <Text style={{ color: T.navy, fontWeight: '900' }}>{liveData.remains}</Text>
                    </Text>
                    <Text style={{ fontSize: 10.5, color: T.navy, fontWeight: '800' }}>
                      {liveData.start_count !== undefined ? `Start Count: ${liveData.start_count}` : ''}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  style={s.checkBtn}
                  onPress={() => checkStatus(order.id, order.reference)}
                  activeOpacity={0.82}
                  disabled={checkingMap[order.id]}
                >
                  {checkingMap[order.id] ? (
                    <ActivityIndicator size="small" color="#F5A623" />
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="refresh" size={13} color="#F5A623" />
                      <Text style={s.checkBtnTxt}>Check Live Status</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>

      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.gray },
  content: { padding: 14 },
  center: { paddingVertical: 60, alignItems: 'center', justifyContent: 'center' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 12,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  searchInput: { flex: 1, fontSize: 13, fontWeight: '700', color: T.navy },
  filterPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 7.5,
    borderRadius: 13,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#CBD5E1',
  },
  filterPillActive: {
    backgroundColor: '#0D1B3E',
    borderColor: '#F5A623',
  },
  filterPillTxt: { fontSize: 11.5, fontWeight: '800', color: '#475569' },
  filterPillTxtActive: { color: '#FFFFFF' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    marginTop: 8,
  },
  emptyIconBg: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 15.5, fontWeight: '900', color: T.navy },
  emptyTxt: { fontSize: 12, color: T.textLight, fontWeight: '600', textAlign: 'center', marginTop: 4, lineHeight: 17 },
  card: {
    backgroundColor: T.white,
    borderRadius: 20,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  cardTitle: { fontSize: 13, fontWeight: '800', color: T.text, flex: 1, marginRight: 10, lineHeight: 18 },
  cardAmount: { fontSize: 14.5, fontWeight: '900', color: T.navy },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  dateBox: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dateTxt: { fontSize: 11, color: T.textLight, fontWeight: '600' },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  badgeTxt: { fontSize: 9.5, fontWeight: '900', textTransform: 'uppercase' },
  checkBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0D1B3E',
    borderBottomWidth: 3,
    borderBottomColor: '#F5A623',
    paddingVertical: 10,
    borderRadius: 12,
  },
  checkBtnTxt: { fontSize: 12, fontWeight: '900', color: '#FFFFFF' },
});
