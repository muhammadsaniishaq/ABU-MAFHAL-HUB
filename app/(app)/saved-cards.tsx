import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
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
  coral: '#EF4444',
  coralBg: '#FFF1F2',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

interface SavedCard {
  id: string;
  provider?: string | null;
  last_four?: string | null;
  expiry_month?: string | number | null;
  expiry_year?: string | number | null;
  bank?: string | null;
  created_at?: string | null;
}

const getCardGradient = (provider?: string | null): [string, string, string] => {
  const p = String(provider || '').toLowerCase();
  if (p.includes('visa')) return ['#0B2352', '#1D4ED8', '#0A193A'];
  if (p.includes('master')) return ['#1C1917', '#7C2D12', '#0F172A'];
  if (p.includes('verve')) return ['#064E3B', '#047857', '#022C22'];
  return ['#0A1628', '#152C52', '#0B1B36'];
};

const SAVED_CARDS_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'INSTANT FUNDING',
    title: 'Direct Wallet Top-Up',
    desc: 'Saved bank cards allow fast 1-tap wallet funding via Paystack or Flutterwave — credited straight into your balance here.',
  },
  {
    key: 'pass',
    icon: 'shield-checkmark',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'PCI-DSS TOKENIZED',
    title: '3D Encrypted Card Vault',
    desc: 'Abu Mafhal never stores raw card numbers or CVVs. Flip this pass for quick links to Fund Wallet or Virtual USD Cards.',
  },
  {
    key: 'cards',
    icon: 'card',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'MANAGE CARDS',
    title: 'View or Remove Linked Cards',
    desc: 'See all saved debit cards linked during checkout, top up with one tap, or safely unlink any expired card anytime.',
    finishLabel: 'Manage Vault',
  },
];

export default function SavedCardsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('Card Holder');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@saved_cards_spotlight_v1', SAVED_CARDS_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const fetchCards = useCallback(async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const [{ data: profile }, { data: cardRows }] = await Promise.all([
        supabase.from('profiles').select('full_name, balance').eq('id', user.id).maybeSingle(),
        supabase
          .from('payment_methods')
          .select('*')
          .eq('user_id', user.id)
          .eq('type', 'card'),
      ]);

      if (profile) {
        setFullName(profile.full_name || 'Card Holder');
        setWalletBalance(Number(profile.balance || 0));
      }
      if (cardRows) setCards(cardRows as SavedCard[]);
    } catch (e) {
      console.warn('fetchCards error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCards();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchCards, entranceAnim]);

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

  const executeDelete = async (id: string) => {
    const { error } = await supabase.from('payment_methods').delete().eq('id', id);
    if (!error) {
      setCards((prev) => prev.filter((c) => c.id !== id));
      setPendingDeleteId(null);
      showToast('Card unlinked securely');
    } else {
      Alert.alert('Error', error.message);
    }
  };

  const handleDelete = (id: string) => {
    if (Platform.OS === 'web') {
      if (pendingDeleteId === id) {
        executeDelete(id);
      } else {
        setPendingDeleteId(id);
        showToast('Tap remove again to unlink this card');
        setTimeout(() => setPendingDeleteId((cur) => (cur === id ? null : cur)), 3500);
      }
      return;
    }

    Alert.alert('Remove Saved Card', 'Are you sure you want to unlink this debit card?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => executeDelete(id) },
    ]);
  };

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Saved Cards"
        badge={`${cards.length} LINKED`}
        badgeColor="#4ADE80"
        icon="card"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/wallet'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={s.headerSubBar}>
            <View style={s.pciPill}>
              <Ionicons name="lock-closed" size={12} color="#4ADE80" />
              <Text style={s.pciPillTxt}>PCI-DSS Level 1 Encrypted</Text>
            </View>

            <TouchableOpacity
              onPress={() => router.push('/(app)/virtual-cards' as any)}
              activeOpacity={0.85}
              style={s.headerUsdPill}
            >
              <Ionicons name="globe-outline" size={12.5} color={L.navy} />
              <Text style={s.headerUsdTxt}>USD Cards</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={fetchCards}
            tintColor={L.goldAmber}
            colors={[L.goldAmber, L.navy]}
          />
        }
        contentContainerStyle={[s.scrollContent, isTabletOrDesktop && s.desktopScrollContent]}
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
          {/* 1. 3D FLIPPABLE METALLIC CARD VAULT PASS */}
          <Animated.View
            ref={guide.registerTarget('pass')}
            onLayout={guide.registerLayoutY('pass')}
            style={[s.passWrapper, guide.getSpotlightAnimStyle('pass')]}
          >
            {/* FRONT FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[
                s.passFace,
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
                style={s.passGradient}
              >
                <View style={s.goldOrbTop} />
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.vaultBadge}>
                    <Ionicons name="shield-checkmark" size={12} color="#4ADE80" />
                    <Text style={s.vaultBadgeTxt}>TOKENIZED CARD VAULT</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Quick Actions</Text>
                  </TouchableOpacity>
                </View>

                <Text style={s.passHeadline}>
                  {cards.length === 0
                    ? 'Ready for 1-Tap Card Top-Ups'
                    : `${cards.length} Verified Payment Card${cards.length === 1 ? '' : 's'}`}
                </Text>
                <Text style={s.passDesc}>
                  Cards used during Paystack or Flutterwave checkout are tokenized securely so you never re-type card digits.
                </Text>

                <TouchableOpacity
                  onPress={() => router.push('/(app)/wallet' as any)}
                  activeOpacity={0.86}
                  style={s.passGoldCta}
                >
                  <Ionicons name="add-circle" size={16} color={L.navy} />
                  <Text style={s.passGoldCtaTxt}>Fund Wallet & Link Card</Text>
                </TouchableOpacity>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[
                s.passFace,
                s.passBackFace,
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
                style={[s.passGradient, { justifyContent: 'space-between' }]}
              >
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.vaultBadge}>
                    <Ionicons name="flash" size={12} color="#FDE047" />
                    <Text style={[s.vaultBadgeTxt, { color: '#FDE047' }]}>CARD & FUNDING HUB</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Vault Info</Text>
                  </TouchableOpacity>
                </View>

                <Text style={s.passDesc}>
                  Need a Virtual USD Visa/Mastercard for Netflix, Apple, or Facebook Ads? Or want to fund your Naira Wallet via Bank Transfer?
                </Text>

                <View style={{ flexDirection: 'row', gap: 9 }}>
                  <TouchableOpacity
                    onPress={() => router.push('/(app)/virtual-cards' as any)}
                    activeOpacity={0.85}
                    style={[s.passGoldCta, { flex: 1 }]}
                  >
                    <Ionicons name="card" size={15} color={L.navy} />
                    <Text style={s.passGoldCtaTxt}>Virtual USD</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push('/(app)/wallet' as any)}
                    activeOpacity={0.85}
                    style={s.backOutlineBtn}
                  >
                    <Ionicons name="wallet-outline" size={15} color="#FDE68A" />
                    <Text style={s.backOutlineBtnTxt}>Open Wallet</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. SAVED DEBIT CARDS DECK */}
          <Animated.View
            ref={guide.registerTarget('cards')}
            onLayout={guide.registerLayoutY('cards')}
            style={guide.getSpotlightAnimStyle('cards')}
          >
            <Text style={s.sectionHeading}>YOUR LINKED PAYMENT CARDS</Text>

            {loading && cards.length === 0 ? (
              <View style={s.loadingBox}>
                <ActivityIndicator size="small" color={L.goldAmber} />
                <Text style={s.loadingText}>Loading encrypted card vault...</Text>
              </View>
            ) : cards.length === 0 ? (
              <View style={s.emptyCard3D}>
                <View style={s.emptyIconHalo}>
                  <Ionicons name="card-outline" size={28} color={L.goldDk} />
                </View>
                <Text style={s.emptyTitle}>No Saved Debit Cards Yet</Text>
                <Text style={s.emptyDesc}>
                  For maximum security, cards are saved automatically via bank-grade tokenization when you fund your wallet with a debit card.
                </Text>
                <TouchableOpacity
                  onPress={() => router.push('/(app)/wallet' as any)}
                  activeOpacity={0.85}
                  style={s.emptyCta3D}
                >
                  <Ionicons name="wallet" size={15} color={L.navy} />
                  <Text style={s.emptyCtaTxt}>Fund Wallet to Link Card</Text>
                </TouchableOpacity>
              </View>
            ) : (
              cards.map((item) => {
                const grad = getCardGradient(item.provider);
                const expM = String(item.expiry_month || '12').padStart(2, '0');
                const expY = String(item.expiry_year || '28').slice(-2);
                const isConfirmDelete = pendingDeleteId === item.id;

                return (
                  <View key={item.id} style={s.bankCardWrap3D}>
                    <LinearGradient
                      colors={grad}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.bankCardGrad}
                    >
                      <View style={s.cardOrbRight} />
                      <View style={s.cardTopRow}>
                        <View style={s.chipEmblem}>
                          <Ionicons name="hardware-chip-outline" size={18} color="#FDE047" />
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={s.cardProviderTxt}>
                            {(item.provider || 'DEBIT CARD').toUpperCase()}
                          </Text>
                          <TouchableOpacity
                            onPress={() => handleDelete(item.id)}
                            activeOpacity={0.8}
                            style={[
                              s.cardDelBtn,
                              isConfirmDelete && { backgroundColor: L.coral, borderColor: '#FFFFFF' },
                            ]}
                          >
                            <Ionicons
                              name={isConfirmDelete ? 'checkmark' : 'trash-outline'}
                              size={15}
                              color="#FFFFFF"
                            />
                          </TouchableOpacity>
                        </View>
                      </View>

                      <Text style={s.cardDigits}>
                        ••••  ••••  ••••  {item.last_four || '0000'}
                      </Text>

                      <View style={s.cardBottomRow}>
                        <View>
                          <Text style={s.cardMicroLabel}>CARD HOLDER</Text>
                          <Text style={s.cardHolderName} numberOfLines={1}>
                            {fullName.toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={s.cardMicroLabel}>EXPIRES</Text>
                          <Text style={s.cardExpVal}>
                            {expM}/{expY}
                          </Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </View>
                );
              })
            )}

            {/* Security Notice Card */}
            <View style={s.secCard3D}>
              <View style={s.secIconTile}>
                <Ionicons name="lock-closed" size={17} color={L.emeraldDk} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.secTitle}>Zero Raw Card Storage</Text>
                <Text style={s.secDesc}>
                  All debit cards are processed exclusively by licensed CBN/PCI-DSS payment gateways. Only the masked last 4 digits appear here.
                </Text>
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {toastMsg && (
        <View pointerEvents="none" style={s.toastWrap}>
          <View style={s.toastPill}>
            <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />
            <Text style={s.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: L.bg },
  scrollContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 124 },
  desktopScrollContent: { maxWidth: 680, alignSelf: 'center', width: '100%' },

  headerSubBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  pciPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  pciPillTxt: { color: '#86EFAC', fontSize: 10, fontWeight: '900' },
  headerUsdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: '#FDE047',
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerUsdTxt: { color: L.navy, fontSize: 10.5, fontWeight: '900' },

  passWrapper: { marginBottom: 16, minHeight: 196, position: 'relative' },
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
  passBackFace: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  passGradient: { padding: 17, minHeight: 192, position: 'relative' },
  goldOrbTop: {
    position: 'absolute',
    top: -36,
    right: -28,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldTopHairline: { position: 'absolute', top: 0, left: 24, right: 24, height: 2, backgroundColor: 'rgba(253, 224, 71, 0.55)' },
  passTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  vaultBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  vaultBadgeTxt: { color: '#86EFAC', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  flipBtnTxt: { color: '#FDE68A', fontSize: 10, fontWeight: '800' },
  passHeadline: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginBottom: 5 },
  passDesc: { color: '#CBD5E1', fontSize: 11.5, lineHeight: 16.5, marginBottom: 13 },
  passGoldCta: {
    height: 41,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  passGoldCtaTxt: { color: L.navy, fontSize: 12, fontWeight: '900' },
  backOutlineBtn: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backOutlineBtnTxt: { color: '#FDE68A', fontSize: 12, fontWeight: '800' },

  sectionHeading: { color: L.textPrimary, fontSize: 12, fontWeight: '900', letterSpacing: 0.7, marginBottom: 10, paddingHorizontal: 2 },
  loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 8 },
  loadingText: { color: L.textMuted, fontSize: 12, fontWeight: '600' },

  emptyCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 24,
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyIconHalo: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  emptyTitle: { color: L.textPrimary, fontSize: 15, fontWeight: '900', marginBottom: 5 },
  emptyDesc: { color: L.textSecondary, fontSize: 12, textAlign: 'center', lineHeight: 17, marginBottom: 16 },
  emptyCta3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  emptyCtaTxt: { color: L.navy, fontSize: 12.5, fontWeight: '900' },

  bankCardWrap3D: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 160, 23, 0.42)',
    borderBottomWidth: 5,
    borderBottomColor: '#92400E',
    marginBottom: 14,
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  bankCardGrad: { padding: 18, position: 'relative' },
  cardOrbRight: {
    position: 'absolute',
    top: -30,
    right: -26,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  chipEmblem: {
    width: 36,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(253, 224, 71, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardProviderTxt: { color: '#FDE047', fontSize: 12.5, fontWeight: '900', fontStyle: 'italic', letterSpacing: 1 },
  cardDelBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(254, 205, 211, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDigits: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: 2.2, marginBottom: 18 },
  cardBottomRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  cardMicroLabel: { color: 'rgba(226, 232, 240, 0.65)', fontSize: 8.5, fontWeight: '800', letterSpacing: 0.8 },
  cardHolderName: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', marginTop: 2, maxWidth: 200 },
  cardExpVal: { color: '#FDE047', fontSize: 13.5, fontWeight: '900', marginTop: 2 },

  secCard3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: L.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: '#CBD5E1',
    padding: 14,
  },
  secIconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: L.emeraldBg,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secTitle: { color: L.textPrimary, fontSize: 13, fontWeight: '900', marginBottom: 2 },
  secDesc: { color: L.textSecondary, fontSize: 11, lineHeight: 15.5 },

  toastWrap: { position: 'absolute', left: 16, right: 16, bottom: 94, alignItems: 'center', zIndex: 80 },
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
    elevation: 8,
  },
  toastText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
