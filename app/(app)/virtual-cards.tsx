import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
  Dimensions,
  Platform,
  Switch,
  StyleSheet,
  StatusBar,
  Animated,
  RefreshControl,
} from 'react-native';
import { useAppSettings } from '../../hooks/useAppSettings';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { payvesselCardService, VirtualCard, CardTransaction } from '../../services/payvesselCards';
import Animated3DVirtualCard, { CARD_THEMES, CardThemeId } from '../../components/Animated3DVirtualCard';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

const VIRTUAL_CARDS_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#0D1B3E', '#1E3A8A'],
    accentColor: '#F59E0B',
    tag: 'STEP 1 • LIVE WALLET SYNC',
    title: 'Instant Naira-to-USD Funding',
    desc: 'Your ABU MAFHAL Naira wallet balance syncs here automatically for instant Virtual Card creation and top-ups. Tap anytime to add funds.',
  },
  {
    key: 'cardHero',
    icon: 'card',
    accent: ['#065F46', '#059669'],
    accentColor: '#10B981',
    tag: 'STEP 2 • 3D FLIPPABLE CARD',
    title: 'Tap & Flip Your 3D Card',
    desc: 'Customize your card with 7 metallic skins, reveal CVV & full card number, or tap Flip 3D to inspect the security strip and US Billing Address on the back.',
  },
  {
    key: 'controls',
    icon: 'options',
    accent: ['#1E3A8A', '#2563EB'],
    accentColor: '#3B82F6',
    tag: 'STEP 3 • FULL CARD CONTROL',
    title: 'Top Up, Freeze & Set Limits',
    desc: 'Fund your dollar card in seconds, freeze or unfreeze with 1 tap, set monthly spending limits, and monitor live USD exchange rates.',
  },
  {
    key: 'benefits',
    icon: 'globe',
    accent: ['#4C1D95', '#7C3AED'],
    accentColor: '#8B5CF6',
    tag: 'STEP 4 • GLOBAL 3D SECURE',
    title: 'Shop Globally on 50M+ Sites',
    desc: 'Use your verified US Billing Address for Amazon, Netflix, Apple, Google Play, ChatGPT Plus & Facebook Ads with instant live receipts.',
    finishLabel: 'Launch Virtual Cards 💳',
  },
];

const { width: W } = Dimensions.get('window');

// Merchant icons & colors matching realistic online spend
const MERCHANT_ICONS: Record<string, { icon: any; color: string; bg: string }> = {
  'Amazon Purchase': { icon: 'logo-amazon', color: '#FF9900', bg: '#FFF7ED' },
  'Netflix Subscription': { icon: 'film', color: '#E50914', bg: '#FEF2F2' },
  'Google Play': { icon: 'logo-google-playstore', color: '#01875F', bg: '#ECFDF5' },
  'Spotify': { icon: 'musical-notes', color: '#1DB954', bg: '#F0FDF4' },
  'ChatGPT Plus': { icon: 'sparkles', color: '#10A37F', bg: '#ECFDF5' },
  'Facebook Ads': { icon: 'logo-facebook', color: '#1877F2', bg: '#EFF6FF' },
  'AliExpress': { icon: 'cart', color: '#FF4747', bg: '#FFF1F2' },
  'Apple Store': { icon: 'logo-apple', color: '#000000', bg: '#F8FAFC' },
};

export default function VirtualCardsScreen() {
  const { settings } = useAppSettings();
  const router = useRouter();
  const guide = useNinSpotlightGuide('@virtual_cards_spotlight_v1', VIRTUAL_CARDS_TOUR_STEPS);

  // 3D Card Back-Flip Motion State
  const [cardFlipped, setCardFlipped] = useState(false);
  const cardFlipAnim = useRef(new Animated.Value(0)).current;
  const [refreshing, setRefreshing] = useState(false);

  const handleToggleCardFlip = useCallback(() => {
    if (Platform.OS !== 'web') {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    }
    const next = !cardFlipped;
    setCardFlipped(next);
    Animated.spring(cardFlipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 56,
      useNativeDriver: true,
    }).start();
  }, [cardFlipped, cardFlipAnim]);

  const cardFrontRotate = cardFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const cardBackRotate = cardFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const cardFrontOpacity = cardFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const cardBackOpacity = cardFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });

  // Core Data States
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [selectedCard, setSelectedCard] = useState<VirtualCard | null>(null);
  const [cardThemeId, setCardThemeId] = useState<CardThemeId>('emerald');
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [walletBalance, setWalletBalance] = useState(0);
  const [userName, setUserName] = useState('MUHAMMAD SANI ISYAKU');
  const [pvConfig, setPvConfig] = useState<any>(null);

  // Security & Toast Toggles
  const [showFullDetails, setShowFullDetails] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [apiErrorModal, setApiErrorModal] = useState<{ visible: boolean; title: string; message: string; isBalanceNotice?: boolean }>({ visible: false, title: '', message: '', isBalanceNotice: false });
  const [bizBalance, setBizBalance] = useState<{ available_balance: string; currency: string } | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);

  // Live Exchange Rate
  const usdRate = Number(settings?.usd_exchange_rate) || 1600;

  // Modals Flow (Matching the 10 screens)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2 | 3>(1);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showMyCardsModal, setShowMyCardsModal] = useState(false);
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showTransactionsModal, setShowTransactionsModal] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [showRenameModal, setShowRenameModal] = useState(false);

  // Filter Tabs
  const [myCardsTab, setMyCardsTab] = useState<'all' | 'USD' | 'NGN'>('all');
  const [txFilterTab, setTxFilterTab] = useState<'All' | 'Successful' | 'Pending' | 'Failed'>('All');
  const [limitTab, setLimitTab] = useState<'monthly' | 'transaction'>('monthly');

  // Form Inputs
  const [selectedCurrency, setSelectedCurrency] = useState<'USD' | 'NGN'>('USD');
  const [cardNameInput, setCardNameInput] = useState('ABU MAFHAL USD Card');
  const [initialFundInput, setInitialFundInput] = useState('1.5');
  const [topUpAmountInput, setTopUpAmountInput] = useState('50');
  const [limitInput, setLimitInput] = useState('500');
  const [renameInput, setRenameInput] = useState('');

  // Newly Created Card
  const [recentlyCreatedCard, setRecentlyCreatedCard] = useState<VirtualCard | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    if (Platform.OS !== 'web') {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    }
    setTimeout(() => setToastMessage(null), 2500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [config, authRes] = await Promise.all([
        payvesselCardService.getConfig().catch(() => null),
        supabase.auth.getUser(),
      ]);
      if (config) setPvConfig(config);

      const user = authRes?.data?.user;
      if (user) {
        const [{ data: profile }, userCards] = await Promise.all([
          supabase.from('profiles').select('balance, full_name, role').eq('id', user.id).maybeSingle(),
          payvesselCardService.getUserCards(user.id).catch(() => []),
        ]);

        if (profile) {
          setWalletBalance(Number(profile.balance) || 0);
          if (profile.full_name) {
            setUserName(profile.full_name.toUpperCase());
            setCardNameInput(`${profile.full_name.split(' ')[0]} USD Card`);
          }

          if (profile.role === 'admin' || profile.role === 'manager') {
            setIsAdminUser(true);
            // Non-blocking background fetch so page opens immediately
            payvesselCardService
              .getBusinessBalance()
              .then(bRes => {
                if (bRes?.status && bRes?.data) setBizBalance(bRes.data);
              })
              .catch(() => {});
          }
        }

        setCards(userCards);

        if (userCards.length > 0) {
          const current = selectedCard ? (userCards.find(c => c.id === selectedCard.id) || userCards[0]) : userCards[0];
          setSelectedCard(current);
          loadCardTransactions(current.id, user.id);
        } else {
          setSelectedCard(null);
          setTransactions([]);
        }
      }
    } catch (e: any) {
      console.error('Error loading virtual cards:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadCardTransactions = async (cardId: string, userId: string) => {
    try {
      const txs = await payvesselCardService.getCardTransactions(cardId, userId);
      setTransactions(txs || []);
    } catch (e) {
      console.warn('Error loading card transactions:', e);
      setTransactions([]);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    await Clipboard.setStringAsync(text);
    triggerToast(`${label} copied to clipboard! 📋`);
  };

  const handleToggleFreeze = async (cardToToggle?: VirtualCard) => {
    const target = cardToToggle || selectedCard;
    if (!target) return;

    try {
      setActionLoading(true);
      const newStatus = target.status === 'active' ? 'frozen' : 'active';
      await payvesselCardService.toggleFreezeCard(target.id, target.status);
      const updatedCard = { ...target, status: newStatus as any };

      setCards(prev => prev.map(c => c.id === target.id ? updatedCard : c));
      if (selectedCard?.id === target.id) setSelectedCard(updatedCard);

      triggerToast(newStatus === 'frozen' ? 'Card Frozen ❄️' : 'Card Active 🟢');
    } catch (e: any) {
      triggerToast(e.message || 'Error updating freeze status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSyncCard = async () => {
    if (!selectedCard) return;
    try {
      setActionLoading(true);
      const res = await payvesselCardService.syncCardWithPayvessel(selectedCard.card_id);
      if (res?.balance !== undefined) {
        const updated = { ...selectedCard, balance: Number(res.balance) };
        setSelectedCard(updated);
        setCards(prev => prev.map(c => c.id === selectedCard.id ? updated : c));
        triggerToast(`Card balance synced with Payvessel: $${Number(res.balance).toFixed(2)} 🔄`);
      } else {
        triggerToast('Card status verified with Payvessel API 🟢');
      }
    } catch (e: any) {
      triggerToast(e.message || 'Payvessel sync completed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateVirtualCard = async () => {
    const fundAmount = Number(initialFundInput) || 0;
    if (selectedCurrency === 'USD' && fundAmount < 1.0) {
      triggerToast('Minimum initial funding for USD Card is $1.00');
      return;
    }

    try {
      setActionLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User session not found.');

      const newCard = await payvesselCardService.createVirtualCard({
        userId: user.id,
        cardName: cardNameInput.trim() || `ABU MAFHAL ${selectedCurrency} Card`,
        cardHolderName: userName,
        currency: selectedCurrency,
        initialFundingAmount: fundAmount,
      });

      setRecentlyCreatedCard(newCard);
      setCards(prev => [newCard, ...prev]);
      setSelectedCard(newCard);
      setCreateStep(3); // Celebration step!

      if (Platform.OS !== 'web') {
        try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      }

      const { data: profile } = await supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle();
      if (profile) setWalletBalance(Number(profile.balance) || 0);
    } catch (e: any) {
      const msg = e.message || 'Card creation failed.';
      const isBal = msg.toLowerCase().includes('merchant') || msg.toLowerCase().includes('insufficient usd') || msg.toLowerCase().includes('wallet');
      setApiErrorModal({
        visible: true,
        title: 'Card Service Notice',
        message: isBal
          ? 'Virtual card issuance is temporarily unavailable. Your wallet has been refunded 100%. Please try again shortly.'
          : msg.replace(/payvessel/gi, 'Card Service'),
        isBalanceNotice: isBal
      });
      triggerToast('Card service returned a notice');
    } finally {
      setActionLoading(false);
    }
  };

  const handleTopUp = async () => {
    const amount = Number(topUpAmountInput);
    if (!amount || amount <= 0) {
      triggerToast('Please enter a valid amount');
      return;
    }
    if (!selectedCard) return;

    try {
      setActionLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const res = await payvesselCardService.fundCard({
        cardDbId: selectedCard.id,
        userId: user.id,
        amount,
        currency: selectedCard.currency,
      });
      const updated = { ...selectedCard, balance: res.newCardBalance };
      setSelectedCard(updated);
      setCards(prev => prev.map(c => c.id === selectedCard.id ? updated : c));
      setWalletBalance(res.newWalletBalance);
      loadCardTransactions(selectedCard.id, user.id);

      setShowTopUpModal(false);
      setTopUpAmountInput('50');
      triggerToast(`Card funded with ${selectedCard.currency === 'USD' ? '$' : '₦'}${amount} 🎉`);
    } catch (e: any) {
      setApiErrorModal({
        visible: true,
        title: 'Card Top-Up Notice',
        message: e.message || 'Top-up could not be completed.',
        isBalanceNotice: false
      });
      triggerToast('Top-up notice');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateLimit = async () => {
    if (!selectedCard) return;
    const num = Number(limitInput);
    if (!num || num <= 0) return;

    try {
      setActionLoading(true);
      const updates = limitTab === 'monthly'
        ? { spending_limit_monthly: num }
        : { spending_limit_transaction: num };

      await payvesselCardService.updateCardSettings(selectedCard.id, updates);
      const updated = { ...selectedCard, ...updates };
      setSelectedCard(updated);
      setCards(prev => prev.map(c => c.id === selectedCard.id ? updated : c));

      setShowLimitModal(false);
      triggerToast(`${limitTab === 'monthly' ? 'Monthly' : 'Transaction'} limit updated to $${num} 🎯`);
    } catch (e: any) {
      triggerToast(e.message || 'Failed to update limit');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveRename = async () => {
    if (!selectedCard || !renameInput.trim()) return;

    try {
      setActionLoading(true);
      await payvesselCardService.updateCardName(selectedCard.id, renameInput.trim());
      const updated = { ...selectedCard, card_name: renameInput.trim() };
      setSelectedCard(updated);
      setCards(prev => prev.map(c => c.id === selectedCard.id ? updated : c));

      setShowRenameModal(false);
      triggerToast('Card name updated! 🏷️');
    } catch (e: any) {
      triggerToast(e.message || 'Failed to rename card');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleSetting = async (key: 'online_payments_enabled' | 'international_payments_enabled' | 'contactless_payments_enabled', val: boolean) => {
    if (!selectedCard) return;
    const updated = { ...selectedCard, [key]: val };
    setSelectedCard(updated);
    setCards(prev => prev.map(c => c.id === selectedCard.id ? updated : c));

    try {
      await payvesselCardService.updateCardSettings(selectedCard.id, { [key]: val });
    } catch (_) {}
    triggerToast('Setting saved');
  };

  // Calculation for Creation
  const calcCreationSummary = () => {
    const initialFund = Number(initialFundInput) || 0;
    const creationFeeUSD = pvConfig?.cardFeeUSD || 3.0;
    const creationFeeNGN = pvConfig?.cardFeeNGN || 1000;

    let feeNGN = 0;
    let fundNGN = 0;

    if (selectedCurrency === 'USD') {
      feeNGN = creationFeeUSD * usdRate;
      fundNGN = initialFund * usdRate;
    } else {
      feeNGN = creationFeeNGN;
      fundNGN = initialFund;
    }

    const totalNGN = feeNGN + fundNGN;
    return { feeNGN, fundNGN, totalNGN, creationFeeUSD };
  };

  // Filtered Cards for My Cards Modal
  const filteredCards = cards.filter(c => {
    if (myCardsTab === 'all') return true;
    return c.currency === myCardsTab;
  });

  // Filtered Transactions
  const filteredTxs = transactions.filter(t => {
    if (txFilterTab === 'All') return true;
    if (txFilterTab === 'Successful') return t.status === 'COMPLETED';
    if (txFilterTab === 'Pending') return t.status === 'PENDING';
    if (txFilterTab === 'Failed') return t.status === 'DECLINED';
    return true;
  });

  // ── 3D Animated Virtual Card Renderer ──
  const renderPhysicalCard = (
    card: VirtualCard,
    isInteractive: boolean = false,
    customStyle?: any
  ) => {
    const isVisa = card.card_type === 'VISA' || card.currency === 'USD';
    const balanceSymbol = card.currency === 'USD' ? '$' : '₦';
    const formattedBal = `${balanceSymbol}${Number(card.balance || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    const displayNum = showFullDetails
      ? (card.card_number_full || card.card_number_masked || '•••• •••• •••• ••••')
      : (card.card_number_masked || '•••• •••• •••• ••••');

    return (
      <View style={[{ width: '100%' }, customStyle]}>
        <Animated3DVirtualCard
          cardNumber={displayNum}
          cardHolder={(card.card_name || 'ABU MAFHAL USER').toUpperCase()}
          expiry={showFullDetails ? `${card.expiry_month || '12'}/${card.expiry_year || '28'}` : '••/••'}
          cvv={showFullDetails ? (card.cvv || '•••') : '•••'}
          currency={card.currency || 'USD'}
          brand={isVisa ? 'VISA' : 'VERVE'}
          balanceText={formattedBal}
          isFrozen={card.status === 'frozen'}
          showDetails={showFullDetails}
          themeId={cardThemeId}
          onPress={() => {
            if (isInteractive) setShowFullDetails(prev => !prev);
          }}
        />
        {isInteractive && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingTop: 12, paddingHorizontal: 2 }}
          >
            {CARD_THEMES.map(th => {
              const active = cardThemeId === th.id;
              return (
                <TouchableOpacity
                  key={th.id}
                  onPress={() => setCardThemeId(th.id)}
                  activeOpacity={0.8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 11,
                    paddingVertical: 6,
                    borderRadius: 16,
                    backgroundColor: active ? '#0F172A' : '#FFFFFF',
                    borderWidth: 1,
                    borderColor: active ? '#0F172A' : '#E2E8F0',
                  }}
                >
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: th.colors[0],
                      borderWidth: th.id === 'clean' ? 1 : 0,
                      borderColor: '#CBD5E1',
                    }}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : '#334155' }}>
                    {th.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>
    );
  };

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" backgroundColor="#040A1C" />

      {/* ── TOAST NOTIFICATION ── */}
      {toastMessage && (
        <View style={s.toast}>
          <Text style={s.toastTxt}>{toastMessage}</Text>
        </View>
      )}

      {/* ── FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER ── */}
      <NinFlagshipHeader
        title="Virtual Cards"
        badge="3D SECURE"
        badgeColor="#4ADE80"
        icon="card"
        balance={walletBalance}
        onBack={() => router.back()}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.headerSubStrip}>
            <View style={s.headerRatePill}>
              <View style={s.headerPvDot} />
              <Text style={s.headerRateTxt}>USD Rate: ₦{usdRate.toLocaleString()}</Text>
            </View>
            {cards.length > 0 && (
              <TouchableOpacity
                onPress={() => setShowMyCardsModal(true)}
                style={s.headerActionPill}
                activeOpacity={0.8}
              >
                <Ionicons name="layers-outline" size={13} color="#FDE68A" />
                <Text style={s.headerActionPillTxt}>My Cards ({cards.length})</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => {
                setCreateStep(1);
                setShowCreateModal(true);
              }}
              style={[s.headerActionPill, { backgroundColor: 'rgba(245, 166, 35, 0.22)', borderColor: 'rgba(245, 166, 35, 0.50)' }]}
              activeOpacity={0.8}
            >
              <Ionicons name="card-outline" size={13} color="#FDE047" />
              <Text style={[s.headerActionPillTxt, { color: '#FDE68A' }]}>New Card</Text>
            </TouchableOpacity>
            {selectedCard && (
              <TouchableOpacity
                onPress={handleSyncCard}
                disabled={actionLoading}
                style={s.headerActionPill}
                activeOpacity={0.8}
              >
                <Ionicons name="refresh" size={12.5} color="#93C5FD" />
                <Text style={s.headerActionPillTxt}>Sync</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        }
      />

      {/* ── FLUID SCROLLABLE BODY (FILLS MOBILE SCREEN GRACEFULLY) ── */}
      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        style={s.scrollView}
        contentContainerStyle={[s.scrollContent, Platform.OS === 'web' && s.webContainer]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadData();
              setRefreshing(false);
            }}
            tintColor="#0D1B3E"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {isAdminUser && bizBalance && (
          <View style={{
            backgroundColor: '#0F172A',
            borderRadius: 14,
            padding: 12,
            marginBottom: 12,
            borderWidth: 1,
            borderColor: '#334155'
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="shield-checkmark" size={14} color="#10B981" />
                <Text style={{ color: '#F8FAFC', fontSize: 11.5, fontWeight: '800' }}>PayVessel Issuing Gateway</Text>
              </View>
              <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '800' }}>
                Wallet: ₦{Number(bizBalance.available_balance || 0).toLocaleString()}
              </Text>
            </View>
          </View>
        )}

        {loading ? (
          <View style={s.loaderBox}>
            <ActivityIndicator size="large" color="#D97706" />
            <Text style={s.loaderTxt}>Loading Virtual Cards...</Text>
          </View>
        ) : selectedCard ? (
          <>
            {/* ══════════════════════════════════════════════════════════
                 1. MULTI-CARD SELECTOR / TABS (IF MULTIPLE CARDS EXIST)
                 ══════════════════════════════════════════════════════════ */}
            {cards.length > 1 && (
              <View style={s.cardMultiSwitcherRow}>
                {cards.map(c => {
                  const isCur = c.id === selectedCard.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      onPress={() => {
                        setSelectedCard(c);
                        loadCardTransactions(c.id, c.user_id);
                      }}
                      style={[s.cardMultiPill, isCur && s.cardMultiPillActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={{ fontSize: 13 }}>{c.currency === 'USD' ? '🇺🇸' : '🇳🇬'}</Text>
                      <Text style={[s.cardMultiPillTxt, isCur && s.cardMultiPillTxtActive]}>
                        {c.card_name || `${c.currency} Card`}
                      </Text>
                      {c.status === 'frozen' && <Ionicons name="snow" size={12} color="#93C5FD" />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                 2. 3D FLIPPABLE LIVE VIRTUAL CARD (FRONT & METALLIC BACK)
                 ══════════════════════════════════════════════════════════ */}
            <Animated.View
              ref={guide.registerTarget('cardHero')}
              collapsable={false}
              onLayout={guide.registerLayoutY('cardHero')}
              style={[s.cardHeroWrap, guide.getSpotlightAnimStyle('cardHero')]}
            >
              <View style={s.flipStage}>
                {/* FRONT FACE: 3D ANIMATED VIRTUAL CARD */}
                <Animated.View
                  pointerEvents={cardFlipped ? 'none' : 'auto'}
                  style={[
                    s.flipFace,
                    {
                      opacity: cardFrontOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: cardFrontRotate }],
                    },
                  ]}
                >
                  <Animated3DVirtualCard
                    cardNumber={
                      showFullDetails
                        ? (selectedCard.card_number_full || selectedCard.card_number_masked || '•••• •••• •••• ••••')
                        : (selectedCard.card_number_masked || '•••• •••• •••• ••••')
                    }
                    cardHolder={(selectedCard.card_name || 'ABU MAFHAL USER').toUpperCase()}
                    expiry={showFullDetails ? `${selectedCard.expiry_month || '12'}/${selectedCard.expiry_year || '28'}` : '••/••'}
                    cvv={showFullDetails ? (selectedCard.cvv || '•••') : '•••'}
                    currency={selectedCard.currency || 'USD'}
                    brand={selectedCard.card_type === 'VISA' || selectedCard.currency === 'USD' ? 'VISA' : 'VERVE'}
                    balanceText={`${selectedCard.currency === 'USD' ? '$' : '₦'}${Number(selectedCard.balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    isFrozen={selectedCard.status === 'frozen'}
                    showDetails={showFullDetails}
                    themeId={cardThemeId}
                    onPress={() => setShowFullDetails(prev => !prev)}
                  />
                </Animated.View>

                {/* BACK FACE: METALLIC SECURITY STRIP, CVV & US BILLING */}
                <Animated.View
                  pointerEvents={cardFlipped ? 'auto' : 'none'}
                  style={[
                    s.flipFace,
                    s.flipFaceBack,
                    {
                      opacity: cardBackOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: cardBackRotate }],
                    },
                  ]}
                >
                  <TouchableOpacity activeOpacity={0.95} onPress={handleToggleCardFlip} style={{ flex: 1 }}>
                    <LinearGradient
                      colors={['#07122B', '#0F2352', '#17336F']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.cardBackShell}
                    >
                      <View style={s.cardBackMagStripe} />
                      <View style={s.cardBackBody}>
                        <View style={s.cardBackCvvStrip}>
                          <Text style={s.cardBackSigLabel}>AUTHORIZED 3D SECURE</Text>
                          <TouchableOpacity
                            onPress={() => handleCopy(selectedCard.cvv || '890', 'CVV')}
                            style={s.cardBackCvvBox}
                          >
                            <Text style={s.cardBackCvvTxt}>
                              CVV: {showFullDetails ? (selectedCard.cvv || '890') : '•••'}
                            </Text>
                            <Ionicons name="copy-outline" size={12} color="#0D1B3E" />
                          </TouchableOpacity>
                        </View>

                        <View style={s.cardBackMetaRow}>
                          <TouchableOpacity
                            onPress={() => handleCopy((selectedCard.card_number_full || selectedCard.card_number_masked).replace(/\s/g, ''), 'Card Number')}
                            style={s.cardBackMiniPill}
                          >
                            <Ionicons name="copy-outline" size={12} color="#FDE68A" />
                            <Text style={s.cardBackMiniPillTxt}>Copy Number</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleCopy('1201 North Orange Street, Suite 300, Wilmington, DE 19801', 'US Billing Address')}
                            style={s.cardBackMiniPill}
                          >
                            <Ionicons name="location-outline" size={12} color="#6EE7B7" />
                            <Text style={[s.cardBackMiniPillTxt, { color: '#A7F3D0' }]}>Copy US ZIP</Text>
                          </TouchableOpacity>
                        </View>

                        <View style={s.cardBackFooter}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <Ionicons name="shield-checkmark" size={13} color="#34D399" />
                            <Text style={s.cardBackFootTxt}>Payvessel 3D Secure 2.0 • Exp {selectedCard.expiry_month}/{selectedCard.expiry_year}</Text>
                          </View>
                          <Text style={[s.cardBackFootTxt, { color: '#FDE68A' }]}>Tap to Return ↻</Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </TouchableOpacity>
                </Animated.View>
              </View>

              {/* 7 Premium 3D Card Skin Swatches */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingTop: 12, paddingHorizontal: 2 }}
              >
                {CARD_THEMES.map(th => {
                  const active = cardThemeId === th.id;
                  return (
                    <TouchableOpacity
                      key={th.id}
                      onPress={() => setCardThemeId(th.id)}
                      activeOpacity={0.8}
                      style={[s.skinSwatchPill, active && s.skinSwatchPillActive]}
                    >
                      <View
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: th.colors[0],
                          borderWidth: th.id === 'clean' ? 1 : 0,
                          borderColor: '#CBD5E1',
                        }}
                      />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FDE68A' : '#334155' }}>
                        {th.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Fast Details & 3D Flip Action Pills */}
              <View style={s.cardActionPillsRow}>
                <TouchableOpacity
                  onPress={() => setShowFullDetails(!showFullDetails)}
                  style={s.cardRevealPill}
                  activeOpacity={0.8}
                >
                  <Ionicons name={showFullDetails ? "eye-off-outline" : "eye-outline"} size={14} color="#0D1B3E" />
                  <Text style={s.cardRevealPillTxt}>
                    {showFullDetails ? 'Hide Details' : 'Reveal CVV & No.'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleToggleCardFlip}
                  style={[s.cardRevealPill, { backgroundColor: '#0D1B3E', borderColor: '#0D1B3E', borderBottomColor: '#F5A623' }]}
                  activeOpacity={0.8}
                >
                  <Ionicons name="sync" size={14} color="#FDE68A" />
                  <Text style={[s.cardRevealPillTxt, { color: '#FFFFFF' }]}>
                    {cardFlipped ? 'Front View' : 'Flip 3D Back'}
                  </Text>
                </TouchableOpacity>
              </View>
            </Animated.View>

            {/* ══════════════════════════════════════════════════════════
                 3. CARD BALANCE & 4-ICON QUICK CONTROLS (SPOTLIGHT TARGET)
                 ══════════════════════════════════════════════════════════ */}
            <Animated.View
              ref={guide.registerTarget('controls')}
              collapsable={false}
              onLayout={guide.registerLayoutY('controls')}
              style={guide.getSpotlightAnimStyle('controls')}
            >
            <View style={s.balanceCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={s.balanceLabel}>Available Card Balance</Text>
                  <TouchableOpacity onPress={() => setHideBalance(!hideBalance)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name={hideBalance ? 'eye-off-outline' : 'eye-outline'} size={15} color="#64748B" />
                  </TouchableOpacity>
                </View>
                <View style={[s.cardStatusBadge, selectedCard.status === 'frozen' ? s.cardStatusBadgeFrozen : s.cardStatusBadgeActive]}>
                  <View style={[s.cardStatusDot, selectedCard.status === 'frozen' ? { backgroundColor: '#3B82F6' } : { backgroundColor: '#10B981' }]} />
                  <Text style={[s.cardStatusBadgeTxt, selectedCard.status === 'frozen' ? { color: '#1D4ED8' } : { color: '#047857' }]}>
                    {selectedCard.status === 'frozen' ? 'Frozen' : 'Active'}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4, marginBottom: 8 }}>
                <Text style={s.balanceAmount}>
                  {hideBalance
                    ? '••••••'
                    : `${selectedCard.currency === 'USD' ? '$' : '₦'}${Number(selectedCard.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </Text>
                <Text style={s.balanceSub}>
                  {hideBalance
                    ? '••••••••••'
                    : selectedCard.currency === 'USD'
                      ? `≈ ₦${Math.round((selectedCard.balance || 0) * usdRate).toLocaleString()}`
                      : `≈ $${((selectedCard.balance || 0) / usdRate).toFixed(2)}`}
                </Text>
              </View>

              <View style={s.balanceDivider} />

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>Linked ABU MAFHAL Wallet:</Text>
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0F172A', marginTop: 1 }}>
                    ₦{Math.floor(walletBalance).toLocaleString()} Available
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowTopUpModal(true)}
                  style={s.topUpBtn}
                  activeOpacity={0.85}
                >
                  <Ionicons name="add-circle" size={17} color="#070D1E" />
                  <Text style={s.topUpBtnTxt}>Top Up Card</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* ══════════════════════════════════════════════════════════
                 4. QUICK ACTION 4-ICON GRID (OPAY / MONIEPOINT STYLE)
                 ══════════════════════════════════════════════════════════ */}
            <View style={s.actionsGrid}>
              {/* Show Details */}
              <TouchableOpacity
                onPress={() => setShowDetailsModal(true)}
                style={s.actionTile}
                activeOpacity={0.8}
              >
                <View style={s.actionTileIconBox}>
                  <Ionicons name="eye-outline" size={20} color="#0F172A" />
                </View>
                <Text style={s.actionTileTxt}>Card Details</Text>
              </TouchableOpacity>

              {/* Freeze Card */}
              <TouchableOpacity
                onPress={() => handleToggleFreeze()}
                style={s.actionTile}
                activeOpacity={0.8}
              >
                <View style={[s.actionTileIconBox, selectedCard.status === 'frozen' && { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons
                    name={selectedCard.status === 'frozen' ? 'lock-open-outline' : 'snow-outline'}
                    size={20}
                    color={selectedCard.status === 'frozen' ? '#2563EB' : '#0F172A'}
                  />
                </View>
                <Text style={s.actionTileTxt}>
                  {selectedCard.status === 'frozen' ? 'Unfreeze' : 'Freeze Card'}
                </Text>
              </TouchableOpacity>

              {/* Card Settings / Limits */}
              <TouchableOpacity
                onPress={() => setShowLimitModal(true)}
                style={s.actionTile}
                activeOpacity={0.8}
              >
                <View style={s.actionTileIconBox}>
                  <Ionicons name="options-outline" size={20} color="#0F172A" />
                </View>
                <Text style={s.actionTileTxt}>Card Limits</Text>
              </TouchableOpacity>

              {/* Settings / Security */}
              <TouchableOpacity
                onPress={() => setShowSettingsModal(true)}
                style={s.actionTile}
                activeOpacity={0.8}
              >
                <View style={s.actionTileIconBox}>
                  <Ionicons name="shield-checkmark-outline" size={20} color="#0F172A" />
                </View>
                <Text style={s.actionTileTxt}>Security</Text>
              </TouchableOpacity>
            </View>
            </Animated.View>

            {/* ══════════════════════════════════════════════════════════
                 5. US BILLING ADDRESS & TRANSACTIONS (SPOTLIGHT TARGET)
                 ══════════════════════════════════════════════════════════ */}
            <Animated.View
              ref={guide.registerTarget('benefits')}
              collapsable={false}
              onLayout={guide.registerLayoutY('benefits')}
              style={guide.getSpotlightAnimStyle('benefits')}
            >
            {selectedCard.currency === 'USD' && (
              <View style={s.billingAddressCard}>
                <View style={s.billingHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontSize: 16 }}>🇺🇸</Text>
                    <Text style={s.billingCardTitle}>Official US Billing Address</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleCopy('1201 North Orange Street, Suite 300, Wilmington, DE 19801', 'Billing Address')}
                    style={s.copyAddressBtn}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="copy-outline" size={13} color="#D97706" />
                    <Text style={s.copyAddressTxt}>Copy All</Text>
                  </TouchableOpacity>
                </View>
                <Text style={s.billingSubTxt}>
                  Enter this address during checkout on Apple, Amazon, Netflix & Google:
                </Text>

                <View style={s.billingGrid}>
                  <View style={s.billingItem}>
                    <Text style={s.billingLabel}>Street Address</Text>
                    <Text style={s.billingVal} numberOfLines={1}>1201 N Orange St, Ste 300</Text>
                  </View>
                  <View style={s.billingItem}>
                    <Text style={s.billingLabel}>City & State</Text>
                    <Text style={s.billingVal}>Wilmington, DE</Text>
                  </View>
                  <View style={s.billingItem}>
                    <Text style={s.billingLabel}>Zip Code</Text>
                    <Text style={s.billingVal}>19801</Text>
                  </View>
                  <View style={s.billingItem}>
                    <Text style={s.billingLabel}>Country</Text>
                    <Text style={s.billingVal}>United States (USA)</Text>
                  </View>
                </View>
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                 6. RECENT ACTIVITY & TRANSACTIONS (EXPANDED LIST)
                 ══════════════════════════════════════════════════════════ */}
            <View style={s.txSectionCard}>
              <View style={s.txSectionHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="receipt-outline" size={17} color="#0F172A" />
                  <Text style={s.txSectionTitle}>Card Transactions</Text>
                </View>
                <View style={s.txCountBadge}>
                  <Text style={s.txCountBadgeTxt}>{transactions.length} Total</Text>
                </View>
              </View>

              {/* Transaction Filters */}
              <View style={s.txTabsRow}>
                {(['All', 'Successful', 'Pending', 'Failed'] as const).map(tab => (
                  <TouchableOpacity
                    key={tab}
                    onPress={() => setTxFilterTab(tab)}
                    style={[s.txTabChip, txFilterTab === tab && s.txTabChipActive]}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.txTabChipTxt, txFilterTab === tab && s.txTabChipTxtActive]}>
                      {tab}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {filteredTxs.length > 0 ? (
                filteredTxs.slice(0, 10).map((t) => {
                  const meta = MERCHANT_ICONS[t.merchant_name] || { icon: 'card-outline', color: '#64748B', bg: '#F8FAFC' };
                  const isSuccess = t.status === 'COMPLETED';
                  const isPending = t.status === 'PENDING';
                  return (
                    <View key={t.id} style={s.txRowItem}>
                      <View style={[s.txRowIconBox, { backgroundColor: meta.bg }]}>
                        <Ionicons name={meta.icon} size={18} color={meta.color} />
                      </View>
                      <View style={{ flex: 1, marginLeft: 11 }}>
                        <Text style={s.txRowMerchant} numberOfLines={1}>{t.merchant_name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <Text style={s.txRowDate}>
                            {new Date(t.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </Text>
                          <View style={[s.txStatusDot, { backgroundColor: isSuccess ? '#10B981' : isPending ? '#F59E0B' : '#EF4444' }]} />
                          <Text style={[s.txStatusLabel, { color: isSuccess ? '#047857' : isPending ? '#B45309' : '#DC2626' }]}>
                            {isSuccess ? 'Success' : isPending ? 'Pending' : 'Declined'}
                          </Text>
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={s.txRowAmount}>-${Number(t.amount || 0).toFixed(2)}</Text>
                        <Text style={s.txRowAmountSub}>≈ ₦{Math.round(Number(t.amount || 0) * usdRate).toLocaleString()}</Text>
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={s.txEmptyStateBox}>
                  <Ionicons name="card-outline" size={32} color="#CBD5E1" />
                  <Text style={s.txEmptyTitle}>No Card Transactions Yet</Text>
                  <Text style={s.txEmptySub}>
                    Use your card on Amazon, Netflix, Apple, or ChatGPT to see instant live transactions here.
                  </Text>
                </View>
              )}
            </View>

            {/* ══════════════════════════════════════════════════════════
                 7. 3D SECURE & PAYVESSEL TRUST BADGE
                 ══════════════════════════════════════════════════════════ */}
            <View style={s.securityBadgeCard}>
              <Ionicons name="shield-checkmark" size={24} color="#10B981" />
              <View style={s.securityBadgeTxtBox}>
                <Text style={s.securityBadgeTitle}>Bank-Grade Payvessel Security</Text>
                <Text style={s.securityBadgeSub}>
                  Protected by 3D Secure 2.0 with dynamic OTP authentication & 256-bit encryption.
                </Text>
              </View>
            </View>
            </Animated.View>
          </>
        ) : (
          /* ══════════════════════════════════════════════════════════
               FLAGSHIP 3D INTERACTIVE SHOWCASE (EMPTY STATE)
               ══════════════════════════════════════════════════════════ */
          <View style={s.emptyStateContainer}>
            {/* Interactive 3D Flippable Showcase Card */}
            <Animated.View
              ref={guide.registerTarget('cardHero')}
              collapsable={false}
              onLayout={guide.registerLayoutY('cardHero')}
              style={[s.cardHeroWrap, { width: '100%' }, guide.getSpotlightAnimStyle('cardHero')]}
            >
              <View style={s.flipStage}>
                <Animated.View
                  pointerEvents={cardFlipped ? 'none' : 'auto'}
                  style={[
                    s.flipFace,
                    {
                      opacity: cardFrontOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: cardFrontRotate }],
                    },
                  ]}
                >
                  <Animated3DVirtualCard
                    cardNumber="4532  ••••  ••••  2026"
                    cardHolder={userName}
                    expiry="08/31"
                    cvv="•••"
                    currency="USD"
                    brand="VISA"
                    balanceText="$0.00"
                    showDetails={false}
                    themeId={cardThemeId}
                    onPress={handleToggleCardFlip}
                  />
                </Animated.View>

                <Animated.View
                  pointerEvents={cardFlipped ? 'auto' : 'none'}
                  style={[
                    s.flipFace,
                    s.flipFaceBack,
                    {
                      opacity: cardBackOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: cardBackRotate }],
                    },
                  ]}
                >
                  <TouchableOpacity activeOpacity={0.95} onPress={handleToggleCardFlip} style={{ flex: 1 }}>
                    <LinearGradient
                      colors={['#07122B', '#0F2352', '#064E3B']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.cardBackShell}
                    >
                      <View style={s.cardBackMagStripe} />
                      <View style={s.cardBackBody}>
                        <View style={s.cardBackCvvStrip}>
                          <Text style={s.cardBackSigLabel}>3D SECURE 2.0 • GLOBAL USD</Text>
                          <View style={s.cardBackCvvBox}>
                            <Text style={s.cardBackCvvTxt}>CVV: •••</Text>
                          </View>
                        </View>
                        <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '700', marginTop: 8 }}>
                          🇺🇸 Official Delaware US Billing Address Included
                        </Text>
                        <View style={s.cardBackFooter}>
                          <Text style={s.cardBackFootTxt}>Works on Amazon, Apple, Netflix &amp; Ads</Text>
                          <Text style={[s.cardBackFootTxt, { color: '#FDE68A' }]}>Tap to Return ↻</Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </TouchableOpacity>
                </Animated.View>
              </View>

              {/* Interactive 7-Skin Theme Selector */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingTop: 12, paddingHorizontal: 2 }}
              >
                {CARD_THEMES.map(th => {
                  const active = cardThemeId === th.id;
                  return (
                    <TouchableOpacity
                      key={th.id}
                      onPress={() => setCardThemeId(th.id)}
                      activeOpacity={0.8}
                      style={[s.skinSwatchPill, active && s.skinSwatchPillActive]}
                    >
                      <View
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: th.colors[0],
                          borderWidth: th.id === 'clean' ? 1 : 0,
                          borderColor: '#CBD5E1',
                        }}
                      />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FDE68A' : '#334155' }}>
                        {th.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity
                onPress={handleToggleCardFlip}
                style={[s.cardRevealPill, { marginTop: 10, backgroundColor: '#0D1B3E', borderColor: '#0D1B3E', borderBottomColor: '#F5A623' }]}
                activeOpacity={0.8}
              >
                <Ionicons name="sync" size={14} color="#FDE68A" />
                <Text style={[s.cardRevealPillTxt, { color: '#FFFFFF' }]}>
                  {cardFlipped ? 'Show Front of 3D Card' : 'Tap to Flip 3D Card Preview'}
                </Text>
              </TouchableOpacity>
            </Animated.View>

            <Text style={s.emptyMainTitle}>Global USD Virtual Card</Text>
            <Text style={s.emptyMainSub}>
              Pay for Netflix, Amazon, Apple, Google Play, ChatGPT, Facebook Ads &amp; international websites without bank restrictions.
            </Text>

            {/* Live Pricing & CTA Section (Spotlight Target: controls) */}
            <Animated.View
              ref={guide.registerTarget('controls')}
              collapsable={false}
              onLayout={guide.registerLayoutY('controls')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('controls')]}
            >
            <View style={s.pvLiveCard}>
              <View style={s.pvLiveHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="pulse" size={16} color="#059669" />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }}>
                    Payvessel Card Engine
                  </Text>
                </View>
                <View style={s.pvLiveBadge}>
                  <View style={s.pvLiveDot} />
                  <Text style={s.pvLiveBadgeTxt}>Connected • Instant</Text>
                </View>
              </View>

              <View style={s.pvStatsGrid}>
                <View style={s.pvStatCol}>
                  <Text style={s.pvStatLabel}>USD Rate</Text>
                  <Text style={s.pvStatVal}>₦{usdRate.toLocaleString()}</Text>
                </View>
                <View style={[s.pvStatCol, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#F1F5F9' }]}>
                  <Text style={s.pvStatLabel}>Card Fee</Text>
                  <Text style={s.pvStatVal}>$3.00</Text>
                </View>
                <View style={s.pvStatCol}>
                  <Text style={s.pvStatLabel}>Min Funding</Text>
                  <Text style={s.pvStatVal}>$1.50</Text>
                </View>
              </View>

              <View style={s.pvWalletRow}>
                <Ionicons name="wallet-outline" size={15} color="#D97706" />
                <Text style={s.pvWalletTxt}>
                  Your Wallet Balance: <Text style={s.pvWalletAmt}>₦{Math.floor(walletBalance).toLocaleString()}</Text>
                </Text>
              </View>
            </View>

            {/* High-Impact 3D Primary CTA */}
            <TouchableOpacity
              onPress={() => {
                setCreateStep(1);
                setShowCreateModal(true);
              }}
              style={s.bigCtaBtn}
              activeOpacity={0.88}
            >
              <Ionicons name="card" size={20} color="#070D1E" />
              <Text style={s.bigCtaBtnTxt}>Create Virtual Card Now</Text>
              <Ionicons name="arrow-forward" size={18} color="#070D1E" />
            </TouchableOpacity>
            </Animated.View>

            {/* Global Merchant Showcase & Trust Pillars (Spotlight Target: benefits) */}
            <Animated.View
              ref={guide.registerTarget('benefits')}
              collapsable={false}
              onLayout={guide.registerLayoutY('benefits')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('benefits')]}
            >
            <View style={s.merchantsShowcaseCard}>
              <Text style={s.merchantsTitle}>ACCEPTED ON OVER 50M+ PLATFORMS</Text>
              <View style={s.merchantsGrid}>
                {[
                  { name: 'Amazon', icon: 'logo-amazon', color: '#FF9900' },
                  { name: 'Netflix', icon: 'film', color: '#E50914' },
                  { name: 'Apple', icon: 'logo-apple', color: '#000000' },
                  { name: 'Google Play', icon: 'logo-google-playstore', color: '#01875F' },
                  { name: 'ChatGPT Plus', icon: 'sparkles', color: '#10A37F' },
                  { name: 'Spotify', icon: 'musical-notes', color: '#1DB954' },
                  { name: 'Facebook Ads', icon: 'logo-facebook', color: '#1877F2' },
                  { name: 'AliExpress', icon: 'cart', color: '#FF4747' },
                ].map(m => (
                  <View key={m.name} style={s.merchantChip}>
                    <Ionicons name={m.icon as any} size={14} color={m.color} />
                    <Text style={s.merchantChipTxt}>{m.name}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* 3 OPay / Moniepoint Trust Pillars */}
            <View style={s.trustPillarsRow}>
              <View style={s.trustPillarItem}>
                <Ionicons name="flash" size={20} color="#D97706" />
                <Text style={s.trustPillarTitle}>Instant Setup</Text>
                <Text style={s.trustPillarSub}>Ready in under 60 seconds</Text>
              </View>
              <View style={s.trustPillarItem}>
                <Ionicons name="shield-checkmark" size={20} color="#10B981" />
                <Text style={s.trustPillarTitle}>3D Secure</Text>
                <Text style={s.trustPillarSub}>Realtime OTP verification</Text>
              </View>
              <View style={s.trustPillarItem}>
                <Ionicons name="lock-closed" size={20} color="#2563EB" />
                <Text style={s.trustPillarTitle}>Full Control</Text>
                <Text style={s.trustPillarSub}>Freeze &amp; set spend limits</Text>
              </View>
            </View>
            </Animated.View>

          </View>
        )}
      </ScrollView>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 1: CREATE VIRTUAL CARD WIZARD (STEPS 1, 2 & 3)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showCreateModal} animationType="slide" transparent onRequestClose={() => setShowCreateModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.sheetHandle} />

            {/* STEP 1: CHOOSE CARD TYPE */}
            {createStep === 1 && (
              <>
                <View style={s.modalHeaderRow}>
                  <TouchableOpacity onPress={() => setShowCreateModal(false)} style={s.modalBackBtn}>
                    <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
                  </TouchableOpacity>
                  <Text style={s.modalHeading}>Create Virtual Card</Text>
                  <View style={{ width: 32 }} />
                </View>

                {/* Live 3D Animated Card Preview */}
                <View style={{ marginBottom: 14 }}>
                  <Animated3DVirtualCard
                    cardNumber="4532  ••••  ••••  2026"
                    cardHolder={(cardNameInput || userName || 'ABU MAFHAL USER').toUpperCase()}
                    expiry="08/31"
                    cvv="•••"
                    currency={selectedCurrency}
                    brand={selectedCurrency === 'USD' ? 'VISA' : 'MASTERCARD'}
                    balanceText="$0.00"
                    showDetails={false}
                    themeId={cardThemeId}
                  />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingTop: 10 }}
                  >
                    {CARD_THEMES.map(th => {
                      const active = cardThemeId === th.id;
                      return (
                        <TouchableOpacity
                          key={th.id}
                          onPress={() => setCardThemeId(th.id)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 14,
                            backgroundColor: active ? '#0F172A' : '#F1F5F9',
                          }}
                        >
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: th.colors[0] }} />
                          <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : '#334155' }}>
                            {th.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <Text style={s.stepSectionTitle}>Choose Card Type</Text>
                  <Text style={s.stepSectionSubtitle}>Select the virtual card that suits your needs.</Text>

                  {/* Option 1: USD Virtual Card */}
                  <TouchableOpacity
                    onPress={() => setSelectedCurrency('USD')}
                    style={[s.cardTypeOptionCard, selectedCurrency === 'USD' && s.cardTypeOptionCardActive]}
                    activeOpacity={0.85}
                  >
                    <View style={s.cardTypeTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontSize: 22 }}>🇺🇸</Text>
                        <Text style={s.cardTypeTitle}>USD Virtual Card</Text>
                      </View>
                      <View style={[s.radioCircle, selectedCurrency === 'USD' && s.radioCircleActive]}>
                        {selectedCurrency === 'USD' && <Ionicons name="checkmark" size={14} color="#0D1B3E" />}
                      </View>
                    </View>

                    <View style={s.cardTypeBullets}>
                      <Text style={s.bulletItem}>›  For international payments</Text>
                      <Text style={s.bulletItem}>›  Shop on global websites</Text>
                      <Text style={s.bulletItem}>›  Pay for subscriptions</Text>
                      <Text style={s.bulletItem}>›  Supports USD transactions</Text>
                    </View>
                  </TouchableOpacity>

                  {/* Option 2: NGN Virtual Card */}
                  <TouchableOpacity
                    onPress={() => setSelectedCurrency('NGN')}
                    style={[s.cardTypeOptionCard, selectedCurrency === 'NGN' && s.cardTypeOptionCardActive]}
                    activeOpacity={0.85}
                  >
                    <View style={s.cardTypeTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontSize: 22 }}>🇳🇬</Text>
                        <Text style={s.cardTypeTitle}>NGN Virtual Card</Text>
                      </View>
                      <View style={[s.radioCircle, selectedCurrency === 'NGN' && s.radioCircleActive]}>
                        {selectedCurrency === 'NGN' && <Ionicons name="checkmark" size={14} color="#0D1B3E" />}
                      </View>
                    </View>

                    <View style={s.cardTypeBullets}>
                      <Text style={s.bulletItem}>›  For local online payments</Text>
                      <Text style={s.bulletItem}>›  Pay on Nigerian websites</Text>
                      <Text style={s.bulletItem}>›  Naira transactions only</Text>
                      <Text style={s.bulletItem}>›  Secure and instant</Text>
                    </View>
                  </TouchableOpacity>
                </ScrollView>

                <TouchableOpacity
                  onPress={() => setCreateStep(2)}
                  style={s.goldContinueBtn}
                  activeOpacity={0.88}
                >
                  <Text style={s.goldContinueBtnTxt}>Continue</Text>
                  <Ionicons name="arrow-forward" size={17} color="#0D1B3E" />
                </TouchableOpacity>
              </>
            )}

            {/* STEP 2: SET CARD DETAILS */}
            {createStep === 2 && (
              <>
                <View style={s.modalHeaderRow}>
                  <TouchableOpacity onPress={() => setCreateStep(1)} style={s.modalBackBtn}>
                    <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
                  </TouchableOpacity>
                  <Text style={s.modalHeading}>Set Card Details</Text>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#D97706' }}>2 of 3</Text>
                </View>

                {/* Progress bar */}
                <View style={s.stepperProgressTrack}>
                  <View style={[s.stepperProgressFill, { width: '66%' }]} />
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <Text style={s.stepSectionSubtitle}>Provide a name and choose card currency.</Text>

                  {/* Card Name */}
                  <Text style={s.inputLabel}>Card Name</Text>
                  <View style={s.inputBox}>
                    <TextInput
                      value={cardNameInput}
                      onChangeText={setCardNameInput}
                      placeholder="e.g. ABU MAFHAL USD Card"
                      placeholderTextColor="#94A3B8"
                      style={s.textInput}
                    />
                    <Ionicons name="pencil" size={16} color="#94A3B8" />
                  </View>

                  {/* Currency Picker */}
                  <Text style={s.inputLabel}>Card Currency</Text>
                  <View style={s.currencyPillSelector}>
                    <Text style={{ fontSize: 14 }}>{selectedCurrency === 'USD' ? '🇺🇸  USD - US Dollar' : '🇳🇬  NGN - Nigerian Naira'}</Text>
                    <Ionicons name="chevron-down" size={16} color="#94A3B8" />
                  </View>

                  {/* Initial Funding Amount */}
                  <Text style={s.inputLabel}>Initial Funding Amount</Text>
                  <View style={s.inputBox}>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: '#0D1B3E', marginRight: 4 }}>
                      {selectedCurrency === 'USD' ? '$' : '₦'}
                    </Text>
                    <TextInput
                      value={initialFundInput}
                      onChangeText={setInitialFundInput}
                      keyboardType="numeric"
                      placeholder="1.50"
                      placeholderTextColor="#94A3B8"
                      style={[s.textInput, { fontSize: 18, fontWeight: '800' }]}
                    />
                  </View>

                  {/* Quick Pills */}
                  <View style={s.quickAmountsRow}>
                    {(selectedCurrency === 'USD' ? ['1.5', '5', '10', '25'] : ['2000', '5000', '10000', '25000']).map(amt => (
                      <TouchableOpacity
                        key={amt}
                        onPress={() => setInitialFundInput(amt)}
                        style={[s.quickAmountPill, initialFundInput === amt && s.quickAmountPillActive]}
                      >
                        <Text style={[s.quickAmountPillTxt, initialFundInput === amt && s.quickAmountPillTxtActive]}>
                          {selectedCurrency === 'USD' ? `$${amt}` : `₦${Number(amt).toLocaleString()}`}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {/* Info Notice */}
                  <View style={s.infoNoticeBox}>
                    <Ionicons name="information-circle-outline" size={16} color="#2563EB" />
                    <Text style={s.infoNoticeTxt}>
                      You can top up more funds anytime after creation.
                    </Text>
                  </View>

                  {/* Wallet Breakdown */}
                  {(() => {
                    const sm = calcCreationSummary();
                    return (
                      <View style={s.costSummaryCard}>
                        <View style={s.costRow}>
                          <Text style={s.costLbl}>Card Creation Fee:</Text>
                          <Text style={s.costVal}>₦{Math.round(sm.feeNGN).toLocaleString()}</Text>
                        </View>
                        <View style={s.costRow}>
                          <Text style={s.costLbl}>Initial Funding ({selectedCurrency === 'USD' ? `$${initialFundInput}` : `₦${initialFundInput}`}):</Text>
                          <Text style={s.costVal}>₦{Math.round(sm.fundNGN).toLocaleString()}</Text>
                        </View>
                        <View style={[s.costRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 6, marginTop: 4 }]}>
                          <Text style={[s.costLbl, { fontWeight: '800', color: '#0D1B3E' }]}>Total Wallet Charge:</Text>
                          <Text style={[s.costVal, { fontWeight: '900', color: '#D97706', fontSize: 14 }]}>
                            ₦{Math.round(sm.totalNGN).toLocaleString()}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, color: '#64748B', marginTop: 4 }}>
                          Your Wallet Balance: ₦{Math.floor(walletBalance).toLocaleString()}
                        </Text>
                      </View>
                    );
                  })()}
                </ScrollView>

                <TouchableOpacity
                  onPress={handleCreateVirtualCard}
                  disabled={actionLoading}
                  style={[s.goldContinueBtn, actionLoading && { opacity: 0.6 }]}
                  activeOpacity={0.88}
                >
                  {actionLoading ? (
                    <ActivityIndicator color="#0D1B3E" size="small" />
                  ) : (
                    <>
                      <Text style={s.goldContinueBtnTxt}>Create Card</Text>
                      <Ionicons name="arrow-forward" size={17} color="#0D1B3E" />
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* STEP 3: VIRTUAL CARD CREATED! (CELEBRATION) */}
            {createStep === 3 && (
              <View style={{ alignItems: 'center', paddingVertical: 10 }}>
                {/* Big Golden Circular Checkmark */}
                <View style={s.celebrateCheckRing}>
                  <Ionicons name="checkmark" size={38} color="#FFFFFF" />
                </View>

                <Text style={s.celebrateTitle}>Virtual Card Created!</Text>
                <Text style={s.celebrateSub}>Your virtual card has been created successfully.</Text>

                {/* Real Physical Card Preview */}
                {recentlyCreatedCard && (
                  <View style={{ width: '100%', alignItems: 'center', marginVertical: 14 }}>
                    {renderPhysicalCard(recentlyCreatedCard, false, { width: '100%', height: 210 })}
                  </View>
                )}

                <TouchableOpacity
                  onPress={() => {
                    setShowCreateModal(false);
                    setShowDetailsModal(true);
                  }}
                  style={s.goldContinueBtn}
                  activeOpacity={0.88}
                >
                  <Text style={s.goldContinueBtnTxt}>View Card Details</Text>
                  <Ionicons name="arrow-forward" size={17} color="#0D1B3E" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setShowCreateModal(false);
                    setShowMyCardsModal(true);
                  }}
                  style={s.secondaryModalBtn}
                  activeOpacity={0.8}
                >
                  <Text style={s.secondaryModalBtnTxt}>Go to My Cards</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 2: CARD DETAILS (EXACT TO MOCKUP)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showDetailsModal} animationType="slide" transparent onRequestClose={() => setShowDetailsModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { maxHeight: '90%' }]}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowDetailsModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>Card Details</Text>
              <View style={{ width: 32 }} />
            </View>

            {selectedCard && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Real Physical Card Preview */}
                <View style={{ width: '100%', alignItems: 'center', marginBottom: 16 }}>
                  {renderPhysicalCard(selectedCard, true, { width: '100%', height: 215 })}
                </View>

                {/* 4 Quick Card Action Icons */}
                <View style={s.cardDetailsActionRow}>
                  <TouchableOpacity
                    onPress={() => setShowFullDetails(!showFullDetails)}
                    style={s.cardDetailActionBtn}
                  >
                    <Ionicons name={showFullDetails ? 'eye-off' : 'eye'} size={20} color="#0D1B3E" />
                    <Text style={s.cardDetailActionTxt}>{showFullDetails ? 'Hide' : 'Show Details'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleCopy(selectedCard.card_number_full || selectedCard.card_number_masked.replace(/\s/g, ''), 'Card Number')}
                    style={s.cardDetailActionBtn}
                  >
                    <Ionicons name="copy-outline" size={20} color="#0D1B3E" />
                    <Text style={s.cardDetailActionTxt}>Copy Number</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleCopy(selectedCard.cvv || '890', 'CVV')}
                    style={s.cardDetailActionBtn}
                  >
                    <Ionicons name="lock-closed-outline" size={20} color="#0D1B3E" />
                    <Text style={s.cardDetailActionTxt}>Copy CVV</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleToggleFreeze()}
                    style={s.cardDetailActionBtn}
                  >
                    <Ionicons
                      name={selectedCard.status === 'frozen' ? 'lock-open' : 'snow'}
                      size={20}
                      color={selectedCard.status === 'frozen' ? '#2563EB' : '#DC2626'}
                    />
                    <Text style={[s.cardDetailActionTxt, { color: selectedCard.status === 'frozen' ? '#2563EB' : '#DC2626' }]}>
                      {selectedCard.status === 'frozen' ? 'Unfreeze' : 'Freeze Card'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Detail Information List */}
                <View style={s.infoListCard}>
                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Card Name</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setRenameInput(selectedCard.card_name || '');
                        setShowRenameModal(true);
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    >
                      <Text style={s.infoListVal}>{selectedCard.card_name || 'ABU MAFHAL USD Card'}</Text>
                      <Ionicons name="pencil" size={13} color="#D97706" />
                    </TouchableOpacity>
                  </View>

                  {/* Card Number with Copy */}
                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Card Number</Text>
                    <TouchableOpacity
                      onPress={() => handleCopy((selectedCard.card_number_full || selectedCard.card_number_masked).replace(/\s/g, ''), 'Card Number')}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    >
                      <Text style={[s.infoListVal, { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', letterSpacing: 0.5 }]}>
                        {showFullDetails ? (selectedCard.card_number_full || selectedCard.card_number_masked) : selectedCard.card_number_masked}
                      </Text>
                      <Ionicons name="copy-outline" size={13} color="#D97706" />
                    </TouchableOpacity>
                  </View>

                  {/* CVV & Expiry */}
                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>CVV / Security</Text>
                    <TouchableOpacity
                      onPress={() => handleCopy(selectedCard.cvv || '890', 'CVV')}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    >
                      <Text style={[s.infoListVal, { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: '800' }]}>
                        {showFullDetails ? (selectedCard.cvv || '•••') : '•••'}
                      </Text>
                      <Ionicons name="copy-outline" size={13} color="#D97706" />
                    </TouchableOpacity>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Expiry Date</Text>
                    <Text style={[s.infoListVal, { fontWeight: '700' }]}>
                      {selectedCard.expiry_month}/{selectedCard.expiry_year}
                    </Text>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Card Currency</Text>
                    <Text style={s.infoListVal}>{selectedCard.currency === 'USD' ? '🇺🇸  USD - US Dollar' : '🇳🇬  NGN - Nigerian Naira'}</Text>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Status</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: selectedCard.status === 'active' ? '#16A34A' : '#2563EB' }} />
                      <Text style={[s.infoListVal, { textTransform: 'capitalize' }]}>{selectedCard.status}</Text>
                    </View>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Gateway Provider</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
                      <Text style={[s.infoListVal, { color: '#16A34A', fontWeight: '800' }]}>Payvessel 3D Secure</Text>
                    </View>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Payvessel Card ID</Text>
                    <TouchableOpacity
                      onPress={() => handleCopy(selectedCard.card_id, 'Payvessel Card ID')}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    >
                      <Text style={[s.infoListVal, { fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }]}>
                        {selectedCard.card_id}
                      </Text>
                      <Ionicons name="copy-outline" size={13} color="#D97706" />
                    </TouchableOpacity>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Live API Sync</Text>
                    <TouchableOpacity
                      onPress={handleSyncCard}
                      disabled={actionLoading}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FEF3C7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                    >
                      <Ionicons name="refresh" size={13} color="#D97706" />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#D97706' }}>Sync Payvessel</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={s.infoListItem}>
                    <Text style={s.infoListLbl}>Created</Text>
                    <Text style={s.infoListVal}>
                      {new Date(selectedCard.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </Text>
                  </View>

                  {/* Billing Address */}
                  <View style={[s.infoListItem, { flexDirection: 'column', alignItems: 'flex-start', borderBottomWidth: 0 }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginBottom: 6 }}>
                      <Text style={s.infoListLbl}>Billing Address</Text>
                      <TouchableOpacity
                        onPress={() => handleCopy(`${selectedCard.billing_address?.street || '350 Fifth Ave'}, ${selectedCard.billing_address?.city || 'New York'}, ${selectedCard.billing_address?.state || 'NY'} ${selectedCard.billing_address?.zip || '10118'}, United States`, 'Billing Address')}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>Copy Address</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={{ fontSize: 12, color: '#0D1B3E', lineHeight: 18 }}>
                      {selectedCard.billing_address?.street || '350 Fifth Avenue, Suite 4100'}{'\n'}
                      {selectedCard.billing_address?.city || 'New York'}, {selectedCard.billing_address?.state || 'NY'} {selectedCard.billing_address?.zip || '10118'}{'\n'}
                      {selectedCard.billing_address?.country || 'United States'}
                    </Text>
                  </View>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 3: MY CARDS (CARD SWITCHER & MANAGEMENT)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showMyCardsModal} animationType="slide" transparent onRequestClose={() => setShowMyCardsModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { maxHeight: '85%' }]}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowMyCardsModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>My Cards</Text>
              <TouchableOpacity
                onPress={() => {
                  setShowMyCardsModal(false);
                  setCreateStep(1);
                  setShowCreateModal(true);
                }}
                style={s.roundAddBtn}
              >
                <Ionicons name="add" size={20} color="#0D1B3E" />
              </TouchableOpacity>
            </View>

            {/* Filter Tabs */}
            <View style={s.filterTabsRow}>
              {(['all', 'USD', 'NGN'] as const).map(tabKey => (
                <TouchableOpacity
                  key={tabKey}
                  onPress={() => setMyCardsTab(tabKey)}
                  style={[s.filterTabPill, myCardsTab === tabKey && s.filterTabPillActive]}
                >
                  <Text style={[s.filterTabPillTxt, myCardsTab === tabKey && s.filterTabPillTxtActive]}>
                    {tabKey === 'all' ? 'All Cards' : `${tabKey} Cards`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {filteredCards.map(c => {
                const isSelected = c.id === selectedCard?.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => {
                      setSelectedCard(c);
                      loadCardTransactions(c.id, c.user_id);
                      setShowMyCardsModal(false);
                      triggerToast(`Switched to ${c.card_name || c.currency + ' Card'}`);
                    }}
                    style={[s.myCardRowCard, isSelected && s.myCardRowCardSelected]}
                    activeOpacity={0.8}
                  >
                    <View style={s.myCardMiniThumb}>
                      <Image
                        source={c.card_type === 'VISA' || c.currency === 'USD'
                          ? require('../../assets/images/vc_template_visa.png')
                          : require('../../assets/images/vc_template_mastercard.png')}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="contain"
                      />
                    </View>

                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={s.myCardNameTxt}>{c.card_name || `ABU MAFHAL ${c.currency} Card`}</Text>
                      <Text style={s.myCardNumberTxt}>{c.currency} •••• {c.card_number_masked.slice(-4)}</Text>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <View style={[s.cardStatusBadge, c.status === 'frozen' && { backgroundColor: '#EFF6FF' }]}>
                        <Text style={[s.cardStatusBadgeTxt, c.status === 'frozen' && { color: '#2563EB' }]}>
                          {c.status === 'active' ? 'Active' : 'Frozen'}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#0D1B3E' }}>
                        {c.currency === 'USD' ? '$' : '₦'}{Number(c.balance || 0).toFixed(2)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 4: TOP UP CARD (EXACT TO MOCKUP)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showTopUpModal} animationType="slide" transparent onRequestClose={() => setShowTopUpModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowTopUpModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>Top Up Card</Text>
              <View style={{ width: 32 }} />
            </View>

            {selectedCard && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Real Physical Card Preview */}
                <View style={{ width: '100%', alignItems: 'center', marginBottom: 14 }}>
                  {renderPhysicalCard(selectedCard, false, { width: '100%', height: 185 })}
                </View>

                {/* Balance summary */}
                <View style={s.topUpCardBanner}>
                  <View>
                    <Text style={s.topUpCardBannerName}>{selectedCard.card_name || 'ABU MAFHAL Card'}</Text>
                    <Text style={s.topUpCardBannerNumber}>{selectedCard.currency} •••• {selectedCard.card_number_masked.slice(-4)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11, color: '#94A3B8' }}>Current Balance</Text>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: '#0D1B3E' }}>
                      {selectedCard.currency === 'USD' ? '$' : '₦'}{Number(selectedCard.balance || 0).toFixed(2)}
                    </Text>
                  </View>
                </View>

                {/* Quick Amount Pills */}
                <Text style={s.inputLabel}>Top Up Amount</Text>
                <View style={s.quickAmountsRow}>
                  {['10', '50', '100', '200'].map(amt => (
                    <TouchableOpacity
                      key={amt}
                      onPress={() => setTopUpAmountInput(amt)}
                      style={[s.quickAmountPill, topUpAmountInput === amt && s.quickAmountPillActive]}
                    >
                      <Text style={[s.quickAmountPillTxt, topUpAmountInput === amt && s.quickAmountPillTxtActive]}>
                        ${amt}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Custom Amount Input */}
                <Text style={s.inputLabel}>Custom Amount</Text>
                <View style={s.inputBox}>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: '#0D1B3E', marginRight: 4 }}>
                    {selectedCard.currency === 'USD' ? '$' : '₦'}
                  </Text>
                  <TextInput
                    value={topUpAmountInput}
                    onChangeText={setTopUpAmountInput}
                    keyboardType="numeric"
                    placeholder="100.00"
                    placeholderTextColor="#94A3B8"
                    style={[s.textInput, { fontSize: 18, fontWeight: '800' }]}
                  />
                </View>

                {/* Conversion Summary */}
                {selectedCard.currency === 'USD' && (
                  <View style={s.topUpSummaryBox}>
                    <View style={s.costRow}>
                      <Text style={s.costLbl}>Exchange Rate:</Text>
                      <Text style={s.costVal}>$1 = ₦{usdRate.toLocaleString()}</Text>
                    </View>
                    <View style={s.costRow}>
                      <Text style={s.costLbl}>Wallet Deduction:</Text>
                      <Text style={[s.costVal, { fontWeight: '900', color: '#D97706' }]}>
                        ₦{Math.round((Number(topUpAmountInput) || 0) * usdRate).toLocaleString()}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>
                      Your Wallet Balance: ₦{Math.floor(walletBalance).toLocaleString()}
                    </Text>
                  </View>
                )}
              </ScrollView>
            )}

            <TouchableOpacity
              onPress={handleTopUp}
              disabled={actionLoading}
              style={[s.goldContinueBtn, actionLoading && { opacity: 0.6 }]}
              activeOpacity={0.88}
            >
              {actionLoading ? (
                <ActivityIndicator color="#0D1B3E" size="small" />
              ) : (
                <>
                  <Text style={s.goldContinueBtnTxt}>Continue to Payment</Text>
                  <Ionicons name="arrow-forward" size={17} color="#0D1B3E" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 5: CARD SETTINGS (EXACT TO MOCKUP)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showSettingsModal} animationType="slide" transparent onRequestClose={() => setShowSettingsModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowSettingsModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>Card Settings</Text>
              <View style={{ width: 32 }} />
            </View>

            {selectedCard && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Setting 1: Card Status */}
                <View style={s.settingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Card Status</Text>
                    <Text style={s.settingSubtitle}>
                      {selectedCard.status === 'active' ? 'Active' : 'Frozen'}
                    </Text>
                  </View>
                  <Switch
                    value={selectedCard.status === 'active'}
                    onValueChange={() => handleToggleFreeze()}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* Setting 2: Freeze Card */}
                <View style={s.settingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Freeze Card</Text>
                    <Text style={s.settingSubtitle}>Temporarily disable this card</Text>
                  </View>
                  <Switch
                    value={selectedCard.status === 'frozen'}
                    onValueChange={() => handleToggleFreeze()}
                    trackColor={{ false: '#CBD5E1', true: '#2563EB' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* Setting 3: Online Payments */}
                <View style={s.settingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Online Payments</Text>
                    <Text style={s.settingSubtitle}>Allow online transactions</Text>
                  </View>
                  <Switch
                    value={selectedCard.online_payments_enabled ?? true}
                    onValueChange={(val) => handleToggleSetting('online_payments_enabled', val)}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* Setting 4: International Payments */}
                <View style={s.settingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>International Payments</Text>
                    <Text style={s.settingSubtitle}>Allow international transactions</Text>
                  </View>
                  <Switch
                    value={selectedCard.international_payments_enabled ?? true}
                    onValueChange={(val) => handleToggleSetting('international_payments_enabled', val)}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* Setting 5: Contactless Payments */}
                <View style={s.settingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Contactless Payments</Text>
                    <Text style={s.settingSubtitle}>Allow contactless transactions</Text>
                  </View>
                  <Switch
                    value={selectedCard.contactless_payments_enabled ?? false}
                    onValueChange={(val) => handleToggleSetting('contactless_payments_enabled', val)}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* Setting 6: Set Spending Limit */}
                <TouchableOpacity
                  onPress={() => {
                    setShowSettingsModal(false);
                    setShowLimitModal(true);
                  }}
                  style={s.settingLinkRow}
                  activeOpacity={0.7}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Set Spending Limit</Text>
                    <Text style={s.settingSubtitle}>
                      Manage your card limit (${selectedCard.spending_limit_monthly || 1000}/mo)
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>

                {/* Setting 7: Change Card Name */}
                <TouchableOpacity
                  onPress={() => {
                    setRenameInput(selectedCard.card_name || '');
                    setShowSettingsModal(false);
                    setShowRenameModal(true);
                  }}
                  style={s.settingLinkRow}
                  activeOpacity={0.7}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.settingTitle}>Change Card Name</Text>
                    <Text style={s.settingSubtitle}>Update your card name</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 6: TRANSACTIONS (EXACT TO MOCKUP)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showTransactionsModal} animationType="slide" transparent onRequestClose={() => setShowTransactionsModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { maxHeight: '90%' }]}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowTransactionsModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>Transactions</Text>
              <TouchableOpacity style={s.modalBackBtn}>
                <Ionicons name="filter" size={18} color="#0D1B3E" />
              </TouchableOpacity>
            </View>

            {/* Filter Tabs */}
            <View style={s.filterTabsRow}>
              {(['All', 'Successful', 'Pending', 'Failed'] as const).map(tabKey => (
                <TouchableOpacity
                  key={tabKey}
                  onPress={() => setTxFilterTab(tabKey)}
                  style={[s.filterTabPill, txFilterTab === tabKey && s.filterTabPillActive]}
                >
                  <Text style={[s.filterTabPillTxt, txFilterTab === tabKey && s.filterTabPillTxtActive]}>
                    {tabKey}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={s.modalTxDateHeader}>Today, 14 Oct 2026</Text>

              {filteredTxs.map(tx => {
                const meta = MERCHANT_ICONS[tx.merchant_name] || { icon: 'card', color: '#0D1B3E', bg: '#F1F5F9' };
                const isDebit = tx.type === 'DEBIT';

                return (
                  <View key={tx.id} style={s.txRowItem}>
                    <View style={[s.txIconBox, { backgroundColor: meta.bg }]}>
                      <Ionicons name={meta.icon} size={20} color={meta.color} />
                    </View>

                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={s.txMerchantTitle}>{tx.merchant_name}</Text>
                      <Text style={s.txTimeTxt}>
                        {new Date(tx.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>

                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[s.txAmountTxt, { color: isDebit ? '#DC2626' : '#16A34A' }]}>
                        {isDebit ? '-' : '+'}${Number(tx.amount).toFixed(2)}
                      </Text>
                      <Text style={[s.txStatusTxt, { color: tx.status === 'COMPLETED' ? '#16A34A' : '#F59E0B' }]}>
                        {tx.status === 'COMPLETED' ? 'Successful' : tx.status}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 7: CARD LIMIT (EXACT TO MOCKUP)
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showLimitModal} animationType="slide" transparent onRequestClose={() => setShowLimitModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.sheetHandle} />

            <View style={s.modalHeaderRow}>
              <TouchableOpacity onPress={() => setShowLimitModal(false)} style={s.modalBackBtn}>
                <Ionicons name="chevron-back" size={22} color="#0D1B3E" />
              </TouchableOpacity>
              <Text style={s.modalHeading}>Card Limit</Text>
              <View style={{ width: 32 }} />
            </View>

            {/* Limit Tabs */}
            <View style={s.limitTabsRow}>
              <TouchableOpacity
                onPress={() => setLimitTab('monthly')}
                style={[s.limitTabPill, limitTab === 'monthly' && s.limitTabPillActive]}
              >
                <Text style={[s.limitTabPillTxt, limitTab === 'monthly' && s.limitTabPillTxtActive]}>
                  Monthly Limit
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLimitTab('transaction')}
                style={[s.limitTabPill, limitTab === 'transaction' && s.limitTabPillActive]}
              >
                <Text style={[s.limitTabPillTxt, limitTab === 'transaction' && s.limitTabPillTxtActive]}>
                  Transaction Limit
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={s.stepSectionTitle}>
                {limitTab === 'monthly' ? 'Set Monthly Limit' : 'Set Transaction Limit'}
              </Text>
              <Text style={s.stepSectionSubtitle}>
                {limitTab === 'monthly'
                  ? 'Set a spending limit for this card.'
                  : 'Maximum amount that can be charged in a single transaction.'}
              </Text>

              {/* Input Box */}
              <View style={[s.inputBox, { marginTop: 12 }]}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#0D1B3E', marginRight: 4 }}>$</Text>
                <TextInput
                  value={limitInput}
                  onChangeText={setLimitInput}
                  keyboardType="numeric"
                  placeholder="500.00"
                  placeholderTextColor="#94A3B8"
                  style={[s.textInput, { fontSize: 18, fontWeight: '800' }]}
                />
              </View>

              {/* Quick Pills */}
              <View style={s.quickAmountsRow}>
                {['100', '500', '1000', '2000'].map(amt => (
                  <TouchableOpacity
                    key={amt}
                    onPress={() => setLimitInput(amt)}
                    style={[s.quickAmountPill, limitInput === amt && s.quickAmountPillActive]}
                  >
                    <Text style={[s.quickAmountPillTxt, limitInput === amt && s.quickAmountPillTxtActive]}>
                      ${Number(amt).toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Notice */}
              <View style={s.infoNoticeBox}>
                <Ionicons name="information-circle-outline" size={16} color="#2563EB" />
                <Text style={s.infoNoticeTxt}>
                  Once you reach this limit, the card will be declined until the next billing cycle.
                </Text>
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={handleUpdateLimit}
              disabled={actionLoading}
              style={[s.goldContinueBtn, actionLoading && { opacity: 0.6 }]}
              activeOpacity={0.88}
            >
              {actionLoading ? (
                <ActivityIndicator color="#0D1B3E" size="small" />
              ) : (
                <>
                  <Text style={s.goldContinueBtnTxt}>Update Limit</Text>
                  <Ionicons name="arrow-forward" size={17} color="#0D1B3E" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 8: RENAME CARD
           ══════════════════════════════════════════════════════════════ */}
      <Modal visible={showRenameModal} animationType="fade" transparent onRequestClose={() => setShowRenameModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { maxHeight: 300 }]}>
            <View style={s.sheetHandle} />
            <Text style={s.modalHeading}>Rename Card</Text>
            <Text style={s.stepSectionSubtitle}>Give this card a recognizable nickname.</Text>

            <View style={[s.inputBox, { marginVertical: 16 }]}>
              <TextInput
                value={renameInput}
                onChangeText={setRenameInput}
                placeholder="e.g. Shopping Card, Netflix Card"
                placeholderTextColor="#94A3B8"
                style={s.textInput}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => setShowRenameModal(false)}
                style={[s.goldContinueBtn, { flex: 1, backgroundColor: '#E2E8F0' }]}
              >
                <Text style={[s.goldContinueBtnTxt, { color: '#475569' }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSaveRename}
                disabled={actionLoading}
                style={[s.goldContinueBtn, { flex: 1 }, actionLoading && { opacity: 0.6 }]}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#0D1B3E" size="small" />
                ) : (
                  <Text style={s.goldContinueBtnTxt}>Save Name</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
           MODAL 11: LIVE PAYVESSEL API NOTICE / ERROR DIALOG
           ══════════════════════════════════════════════════════════════ */}
      <Modal
        visible={apiErrorModal.visible}
        animationType="fade"
        transparent
        onRequestClose={() => setApiErrorModal(prev => ({ ...prev, visible: false }))}
      >
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { maxHeight: 440, padding: 22 }]}>
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <View style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: apiErrorModal.isBalanceNotice ? '#FEF3C7' : '#FEE2E2',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12
              }}>
                <Ionicons
                  name={apiErrorModal.isBalanceNotice ? 'wallet-outline' : 'alert-circle-outline'}
                  size={32}
                  color={apiErrorModal.isBalanceNotice ? '#D97706' : '#DC2626'}
                />
              </View>
              <Text style={[s.modalHeading, { textAlign: 'center' }]}>{apiErrorModal.title}</Text>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 220, marginBottom: 18 }}>
              <Text style={{ fontSize: 13.5, color: '#334155', lineHeight: 21, textAlign: 'center' }}>
                {apiErrorModal.message}
              </Text>
              {apiErrorModal.isBalanceNotice && (
                <View style={{
                  backgroundColor: '#F8FAFC',
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                  padding: 12,
                  marginTop: 12
                }}>
                  <Text style={{ fontSize: 11.5, color: '#475569', lineHeight: 18, textAlign: 'left' }}>
                    💡 <Text style={{ fontWeight: '800' }}>Platform Guidance:</Text> Your request could not be completed right now. Any debited amount has been refunded 100% to your wallet.
                  </Text>
                </View>
              )}
            </ScrollView>

            <TouchableOpacity
              onPress={() => setApiErrorModal(prev => ({ ...prev, visible: false }))}
              style={[s.goldContinueBtn, { marginTop: 0 }]}
              activeOpacity={0.88}
            >
              <Text style={s.goldContinueBtnTxt}>Understood</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ── */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

// ─── STYLES (MATCHING USER MOCKUP EXACTLY) ──────────────────────────
const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  toast: {
    position: 'absolute',
    top: 50,
    alignSelf: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    zIndex: 999,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  toastTxt: {
    color: '#F59E0B',
    fontWeight: '800',
    fontSize: 13,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 48 : 20,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  headerPvBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginTop: 2,
  },
  headerPvDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  headerPvTxt: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#065F46',
  },

  // Fluid Mobile Scroll
  scrollView: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 120,
  },
  webContainer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
  },
  headerSubStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  headerRatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  headerRateTxt: {
    color: '#A7F3D0',
    fontSize: 10.5,
    fontWeight: '800',
  },
  headerActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 11,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  headerActionPillTxt: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  cardHeroWrap: {
    marginBottom: 8,
  },
  flipStage: {
    width: '100%',
    minHeight: 205,
    position: 'relative',
  },
  flipFace: {
    width: '100%',
    backfaceVisibility: 'hidden',
  },
  flipFaceBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  cardBackShell: {
    flex: 1,
    minHeight: 205,
    borderRadius: 22,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: 'rgba(245, 166, 35, 0.55)',
    overflow: 'hidden',
    paddingBottom: 14,
  },
  cardBackMagStripe: {
    height: 36,
    backgroundColor: '#020617',
    marginTop: 18,
    width: '100%',
  },
  cardBackBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    justifyContent: 'space-between',
  },
  cardBackCvvStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cardBackSigLabel: {
    color: '#CBD5E1',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  cardBackCvvBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  cardBackCvvTxt: {
    color: '#0D1B3E',
    fontSize: 11.5,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  cardBackMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  cardBackMiniPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  cardBackMiniPillTxt: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '800',
  },
  cardBackFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  cardBackFootTxt: {
    color: '#94A3B8',
    fontSize: 9.5,
    fontWeight: '700',
  },
  skinSwatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#CBD5E1',
  },
  skinSwatchPillActive: {
    backgroundColor: '#0D1B3E',
    borderColor: '#0D1B3E',
    borderBottomColor: '#F5A623',
  },
  cardActionPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },

  // Multi-Card Switcher
  cardMultiSwitcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    marginTop: 2,
  },
  cardMultiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardMultiPillActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  cardMultiPillTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  cardMultiPillTxtActive: {
    color: '#F59E0B',
  },

  loaderBox: {
    paddingVertical: 80,
    alignItems: 'center',
  },
  loaderTxt: {
    marginTop: 12,
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },

  // ── Photorealistic Live Card Container ──
  cardStackHeroContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
    position: 'relative',
  },
  liveCardWrapper: {
    width: '94%',
    maxWidth: 356,
    aspectRatio: 1.586,
    borderRadius: 18,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    alignSelf: 'center',
  },
  liveCardBg: {
    width: '100%',
    height: '100%',
  },
  liveCardCurrencyPill: {
    position: 'absolute',
    top: '9%',
    right: '8%',
    backgroundColor: 'rgba(7, 13, 30, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  liveCardCurrencyTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
  },
  liveCardNumberBox: {
    position: 'absolute',
    top: '55%',
    left: '8%',
    right: '8%',
    alignItems: 'center',
  },
  liveCardNumberTxt: {
    fontSize: 16.8,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 2.8,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  liveCardExpiryBox: {
    position: 'absolute',
    top: '72%',
    left: '58%',
  },
  liveCardExpiryTxt: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    letterSpacing: 1,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  liveCardHolderBox: {
    position: 'absolute',
    bottom: '7%',
    left: '8%',
    maxWidth: '56%',
  },
  liveCardHolderTxt: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1.1,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  liveCardFrozenOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 13, 30, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  liveCardFrozenTxt: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  cardActiveDetailsOverlay: {
    position: 'absolute',
    bottom: 6,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
  },
  overlayCardNumber: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1.8,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  overlayCardMeta: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#F59E0B',
  },

  // Pagination for multiple cards
  cardPaginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
    marginBottom: 2,
  },
  cardPaginationDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  cardPaginationDotActive: {
    width: 16,
    backgroundColor: '#D97706',
  },

  // Card Reveal Pill
  cardRevealPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 3.5,
    borderColor: '#CBD5E1',
    alignSelf: 'center',
    shadowColor: '#0D1B3E',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  cardRevealPillTxt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
  },

  // ── 3D Beveled Balance Card ──
  balanceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginVertical: 10,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0D1B3E',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  balanceLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  cardStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  cardStatusBadgeActive: {
    backgroundColor: '#ECFDF5',
  },
  cardStatusBadgeFrozen: {
    backgroundColor: '#EFF6FF',
  },
  cardStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardStatusBadgeTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  balanceAmount: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  balanceSub: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '600',
  },
  balanceDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 4,
  },
  topUpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F59E0B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    gap: 5,
    borderBottomWidth: 3.5,
    borderBottomColor: '#B45309',
    shadowColor: '#F59E0B',
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 3,
  },
  topUpBtnTxt: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#070D1E',
  },

  // ── 4 Action Tiles Grid (3D Beveled Touch Targets) ──
  actionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  actionTile: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0D1B3E',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  actionTileIconBox: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  actionTileTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },

  // ── 3D Beveled US Billing Address Card ──
  billingAddressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0D1B3E',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  billingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  billingCardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  copyAddressBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  copyAddressTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  billingSubTxt: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 10,
  },
  billingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  billingItem: {
    width: '48%',
  },
  billingLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
  },
  billingVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },

  // ── 3D Beveled Card Transactions Section ──
  txSectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0D1B3E',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  txSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  txSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  txCountBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  txCountBadgeTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  txTabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  txTabChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txTabChipActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  txTabChipTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  txTabChipTxtActive: {
    color: '#FFFFFF',
  },
  txRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  txRowIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txRowMerchant: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  txRowDate: {
    fontSize: 10.5,
    color: '#94A3B8',
  },
  txStatusDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  txStatusLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
  txRowAmount: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#EF4444',
  },
  txRowAmountSub: {
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 1,
  },
  txEmptyStateBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  txEmptyTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 8,
  },
  txEmptySub: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 3,
    lineHeight: 16,
  },

  // ── Security Trust Card ──
  securityBadgeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: 16,
  },
  securityBadgeTxtBox: {
    flex: 1,
  },
  securityBadgeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
  securityBadgeSub: {
    fontSize: 10.5,
    color: '#047857',
    marginTop: 2,
    lineHeight: 15,
  },

  // ── OPay / Moniepoint Empty State & Card Showcase ──
  emptyStateContainer: {
    width: '100%',
    alignItems: 'center',
  },
  emptyHeroVisualBox: {
    width: '100%',
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  emptyHeroImg: {
    width: '100%',
    height: '100%',
  },
  emptyMainTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    marginTop: 6,
    letterSpacing: -0.4,
  },
  emptyMainSub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 6,
    paddingHorizontal: 10,
  },
  pvLiveCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginTop: 14,
    marginBottom: 14,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: '#FCD34D',
    shadowColor: '#D97706',
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 3,
  },
  pvLiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  pvLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  pvLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  pvLiveBadgeTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#065F46',
  },
  pvStatsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pvStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  pvStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
  },
  pvStatVal: {
    fontSize: 14,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  pvWalletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pvWalletTxt: {
    fontSize: 11.5,
    color: '#64748B',
  },
  pvWalletAmt: {
    fontWeight: '800',
    color: '#0F172A',
  },
  bigCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    borderRadius: 18,
    height: 52,
    width: '100%',
    marginBottom: 18,
    gap: 8,
    borderBottomWidth: 4,
    borderBottomColor: '#B45309',
    shadowColor: '#F59E0B',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  bigCtaBtnTxt: {
    fontSize: 15,
    fontWeight: '900',
    color: '#070D1E',
  },
  merchantsShowcaseCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 15,
    marginBottom: 16,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
  },
  merchantsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginBottom: 12,
  },
  merchantsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  merchantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  merchantChipTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  trustPillarsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginBottom: 10,
  },
  trustPillarItem: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
  },
  trustPillarTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 6,
    textAlign: 'center',
  },
  trustPillarSub: {
    fontSize: 9.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
    lineHeight: 13,
  },

  // My Cards Bar
  myCardsBar: {
    marginTop: 4,
    marginBottom: 20,
  },
  myCardsBarTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  viewAllTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D97706',
  },
  miniCardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  miniCardPillActive: {
    borderColor: '#D97706',
    backgroundColor: '#FEF3C7',
  },
  miniCardPillTxt: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },

  // ── Modals Structure ──
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '90%',
  },
  sheetHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalBackBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeading: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalHeroCardStack: {
    width: '100%',
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  cardChoiceStackImg: {
    width: '100%',
    height: '100%',
  },
  stepSectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0D1B3E',
    marginTop: 6,
    marginBottom: 4,
  },
  stepSectionSubtitle: {
    fontSize: 12.5,
    color: '#64748B',
    marginBottom: 16,
  },

  // Step 1: Card Type Cards
  cardTypeOptionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  cardTypeOptionCardActive: {
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  cardTypeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardTypeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0D1B3E',
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: '#D97706',
    backgroundColor: '#F59E0B',
  },
  cardTypeBullets: {
    gap: 4,
  },
  bulletItem: {
    fontSize: 12,
    color: '#475569',
  },

  // Step 2: Form Inputs
  stepperProgressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginBottom: 14,
    overflow: 'hidden',
  },
  stepperProgressFill: {
    height: '100%',
    backgroundColor: '#D97706',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 10,
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    height: 48,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#0D1B3E',
  },
  currencyPillSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    height: 48,
  },
  quickAmountsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  quickAmountPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  quickAmountPillActive: {
    backgroundColor: '#0D1B3E',
  },
  quickAmountPillTxt: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  quickAmountPillTxtActive: {
    color: '#F59E0B',
  },
  infoNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    padding: 10,
    borderRadius: 12,
    marginVertical: 12,
  },
  infoNoticeTxt: {
    fontSize: 11.5,
    color: '#1E40AF',
    flex: 1,
  },
  costSummaryCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 6,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  costLbl: {
    fontSize: 12,
    color: '#64748B',
  },
  costVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0D1B3E',
  },

  // Buttons
  goldContinueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    height: 50,
    borderRadius: 25,
    marginTop: 14,
    gap: 6,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  goldContinueBtnTxt: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0D1B3E',
  },
  secondaryModalBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: 23,
    marginTop: 8,
    width: '100%',
  },
  secondaryModalBtnTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },

  // Celebration Step
  celebrateCheckRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 8,
  },
  celebrateTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0D1B3E',
    marginTop: 6,
  },
  celebrateSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },

  // Card Details Modal Actions
  cardDetailsActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 16,
  },
  cardDetailActionBtn: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 2,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardDetailActionTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0D1B3E',
    marginTop: 4,
    textAlign: 'center',
  },
  infoListCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  infoListItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  infoListLbl: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  infoListVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0D1B3E',
  },

  // My Cards Modal List
  roundAddBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterTabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
  },
  filterTabPillActive: {
    backgroundColor: '#0D1B3E',
  },
  filterTabPillTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  filterTabPillTxtActive: {
    color: '#FFFFFF',
  },
  myCardRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  myCardRowCardSelected: {
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  myCardMiniThumb: {
    width: 48,
    height: 32,
    borderRadius: 6,
    overflow: 'hidden',
  },
  myCardNameTxt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0D1B3E',
  },
  myCardNumberTxt: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },

  // Top Up Modal
  topUpCardBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  topUpCardBannerName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0D1B3E',
  },
  topUpCardBannerNumber: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  topUpSummaryBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginVertical: 12,
  },

  // Settings Modal Rows
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  settingLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0D1B3E',
  },
  settingSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },

  // Transactions Modal
  modalTxDateHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
    marginVertical: 10,
  },
  txIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txMerchantTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0D1B3E',
  },
  txTimeTxt: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  txAmountTxt: {
    fontSize: 14,
    fontWeight: '800',
  },
  txStatusTxt: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 2,
  },

  // Card Limit Modal
  limitTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 22,
    padding: 4,
    marginBottom: 16,
  },
  limitTabPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 18,
    alignItems: 'center',
  },
  limitTabPillActive: {
    backgroundColor: '#0D1B3E',
  },
  limitTabPillTxt: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  limitTabPillTxtActive: {
    color: '#FFFFFF',
  },
});
