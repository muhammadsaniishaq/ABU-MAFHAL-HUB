import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Image,
  Share,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Platform,
  useWindowDimensions,
  Linking,
  Modal,
  Animated,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { supabase } from '../../services/supabase';
import { useAppSettings } from '../../hooks/useAppSettings';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

interface Referral {
  id: string;
  referee_id: string;
  status: string;
  reward_amount: number;
  created_at: string;
  profiles?: {
    full_name?: string;
    username?: string;
    avatar_url?: string;
  } | null;
}

const L = {
  bg: '#F4F7FB',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  navy: '#0A1628',
  navyMid: '#132645',
  navyDeep: '#060E1B',
  gold: '#D4A017',
  goldAmber: '#F59E0B',
  goldDk: '#92400E',
  goldLight: '#FEF3C7',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldDk: '#065F46',
  sky: '#0284C7',
  skyBg: '#E0F2FE',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

const REFERRAL_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'INSTANT CREDIT',
    title: 'Main Wallet Balance',
    desc: 'Every referral reward you withdraw lands directly into your main wallet balance here — ready for Data, Airtime, or Transfers.',
  },
  {
    key: 'pass',
    icon: 'ribbon',
    accent: ['#F59E0B', '#D97706'],
    accentColor: '#F59E0B',
    tag: 'TAP TO FLIP',
    title: '3D Ambassador VIP Pass',
    desc: 'Track your available referral bonus, rank progress, and invited friends. Tap Flip for QR on the card for your live scannable Referral QR Code!',
  },
  {
    key: 'share',
    icon: 'share-social',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'PLAY STORE & WEB',
    title: 'Smart Share Studio',
    desc: 'Copy your unique referral code, Play Store tracking link, or Web signup link. Pick a ready-made message template and share to WhatsApp or Telegram in one tap.',
  },
  {
    key: 'history',
    icon: 'people',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'LIVE TRACKING',
    title: 'Network & Commission History',
    desc: 'See every friend who joined with your code, filter between Paid and Pending rewards, and track your path to the Monthly Ambassador Cash Contest.',
    finishLabel: 'Start Referring!',
  },
];

const copyStringSafely = async (text: string): Promise<boolean> => {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to expo-clipboard below
  }
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
};

const triggerTapHaptic = () => {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
};

export default function ReferralsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;
  const { settings } = useAppSettings();

  const [loading, setLoading] = useState(true);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [mainBalance, setMainBalance] = useState<number>(0);
  const [stats, setStats] = useState({
    totalEarnings: 0,
    pendingEarnings: 0,
    referralCount: 0,
    balance: 0,
    code: '',
    fullName: '',
    baseUrl: 'https://abumafhal.com.ng',
  });
  const [withdrawing, setWithdrawing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPlayLink, setCopiedPlayLink] = useState(false);
  const [calcCount, setCalcCount] = useState(20);
  const [showQrModal, setShowQrModal] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<number>(1);
  const [rewardAmount, setRewardAmount] = useState<number>(500);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 3D Flippable VIP Ambassador Pass animation state
  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide (always before any early returns)
  const guide = useNinSpotlightGuide('@referrals_hub_spotlight_v1', REFERRAL_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2600);
  }, []);

  useEffect(() => {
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
    triggerTapHaptic();
    const toVal = isFlipped ? 0 : 1;
    setIsFlipped(!isFlipped);
    Animated.spring(flipAnim, {
      toValue: toVal,
      friction: 7,
      tension: 55,
      useNativeDriver: true,
    }).start();
  };

  const frontRotateY = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const backRotateY = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['180deg', '360deg'],
  });
  const frontOpacity = flipAnim.interpolate({
    inputRange: [0, 0.45, 0.55, 1],
    outputRange: [1, 1, 0, 0],
  });
  const backOpacity = flipAnim.interpolate({
    inputRange: [0, 0.45, 0.55, 1],
    outputRange: [0, 0, 1, 1],
  });

  const fetchReferralData = useCallback(async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      // 0. Fetch Dynamic Referral Settings (URL & Reward Amount from Admin app_settings)
      const { data: settingsList } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['referral_url', 'referral_reward']);

      let dynamicUrl = 'https://abumafhal.com.ng';
      let configuredReward = 500;

      settingsList?.forEach((item) => {
        if (item.key === 'referral_url' && item.value) {
          let raw = '';
          if (typeof item.value === 'string') {
            raw = item.value;
          } else if (typeof item.value === 'object' && item.value.url) {
            raw = String(item.value.url);
          }
          if (raw) {
            dynamicUrl = raw
              .trim()
              .replace(/\/\(app\)/gi, '')
              .replace(/\/\(auth\)/gi, '')
              .replace(/\/referrals\/?$/gi, '')
              .replace(/\/signup\/?$/gi, '')
              .replace(/\/+$/, '');
          }
        }
        if (item.key === 'referral_reward' && item.value !== undefined && item.value !== null) {
          if (typeof item.value === 'object' && item.value.amount !== undefined) {
            configuredReward = Number(item.value.amount);
          } else if (typeof item.value === 'number') {
            configuredReward = item.value;
          } else if (typeof item.value === 'string') {
            configuredReward = Number(item.value);
          }
        }
      });

      if (isNaN(configuredReward)) configuredReward = 0;
      setRewardAmount(configuredReward);

      dynamicUrl = dynamicUrl
        .replace(/\/\(app\)/gi, '')
        .replace(/\/\(auth\)/gi, '')
        .replace(/\/referrals\/?$/gi, '')
        .replace(/\/signup\/?$/gi, '')
        .replace(/\/+$/, '');

      if (!dynamicUrl.startsWith('http://') && !dynamicUrl.startsWith('https://')) {
        dynamicUrl = 'https://' + dynamicUrl;
      }

      // 1. Get User Profile for Code, Referral Balance & Main Wallet Balance
      const { data: profile } = await supabase
        .from('profiles')
        .select('balance, referral_balance, referral_code, username, full_name')
        .eq('id', user.id)
        .single();

      setMainBalance(Number(profile?.balance || 0));

      // 2. Get Referrals List with multiple fallbacks
      let fetchedReferrals: Referral[] = [];

      const { data: refsWithJoin, error: joinErr } = await supabase
        .from('referrals')
        .select(
          `
          id,
          status,
          reward_amount,
          created_at,
          referee_id,
          referee:referee_id (full_name, username, avatar_url)
        `
        )
        .eq('referrer_id', user.id)
        .order('created_at', { ascending: false });

      if (!joinErr && refsWithJoin && refsWithJoin.length > 0) {
        fetchedReferrals = refsWithJoin.map((r: any) => ({
          id: r.id,
          referee_id: r.referee_id,
          status: r.status || 'paid',
          reward_amount: Number(r.reward_amount || 0),
          created_at: r.created_at,
          profiles: r.referee || r.profiles || null,
        }));
      } else {
        const { data: plainRefs } = await supabase
          .from('referrals')
          .select('id, referee_id, status, reward_amount, created_at')
          .eq('referrer_id', user.id)
          .order('created_at', { ascending: false });

        if (plainRefs && plainRefs.length > 0) {
          const refereeIds = plainRefs.map((r) => r.referee_id).filter(Boolean);
          const profileMap: Record<string, any> = {};

          if (refereeIds.length > 0) {
            const { data: profs } = await supabase
              .from('profiles')
              .select('id, full_name, username, avatar_url')
              .in('id', refereeIds);

            profs?.forEach((p: any) => {
              profileMap[p.id] = p;
            });
          }

          fetchedReferrals = plainRefs.map((r: any) => ({
            id: r.id,
            referee_id: r.referee_id,
            status: r.status || 'paid',
            reward_amount: Number(r.reward_amount || 0),
            created_at: r.created_at,
            profiles: profileMap[r.referee_id] || null,
          }));
        }
      }

      // Third fallback: check profiles table directly where referrer_id = user.id
      const { data: directProfiles } = await supabase
        .from('profiles')
        .select('id, full_name, username, avatar_url, created_at')
        .eq('referrer_id', user.id)
        .order('created_at', { ascending: false });

      if (directProfiles && directProfiles.length > 0) {
        const existingRefereeIds = new Set(fetchedReferrals.map((r) => r.referee_id));
        directProfiles.forEach((dp) => {
          if (!existingRefereeIds.has(dp.id)) {
            fetchedReferrals.push({
              id: `direct-${dp.id}`,
              referee_id: dp.id,
              status: 'paid',
              reward_amount: configuredReward || 500,
              created_at: dp.created_at || new Date().toISOString(),
              profiles: {
                full_name: dp.full_name,
                username: dp.username,
                avatar_url: dp.avatar_url,
              },
            });
          }
        });
      }

      const total = fetchedReferrals.reduce(
        (acc, curr) => acc + (curr.status === 'paid' ? curr.reward_amount || 0 : 0),
        0
      );
      const pending = fetchedReferrals.reduce(
        (acc, curr) => acc + (curr.status === 'pending' ? curr.reward_amount || 0 : 0),
        0
      );
      const userCode = profile?.referral_code || profile?.username || user.id.substring(0, 8);

      setReferrals(fetchedReferrals);
      setStats({
        totalEarnings: total,
        pendingEarnings: pending,
        referralCount: fetchedReferrals.length,
        balance: Number(profile?.referral_balance || 0),
        code: userCode,
        fullName: profile?.full_name || profile?.username || 'Ambassador',
        baseUrl: dynamicUrl,
      });
    } catch (error) {
      console.error('Fetch referral data error:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReferralData();
  }, [fetchReferralData]);

  const activeCode = stats.code || 'USER';
  const referralLink = `${stats.baseUrl}/signup?ref=${encodeURIComponent(activeCode)}`;
  const playStoreBase =
    settings?.play_store_url ||
    'https://play.google.com/store/apps/details?id=com.muhammmadsaniishaq.abumafhalsub';
  const playStoreReferralLink = `${playStoreBase}&referrer=ref%3D${encodeURIComponent(activeCode)}`;

  const copyToClipboard = async () => {
    triggerTapHaptic();
    const ok = await copyStringSafely(activeCode);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
      showToast(`Referral code "${activeCode}" copied!`);
    }
  };

  const copyLinkToClipboard = async () => {
    triggerTapHaptic();
    const ok = await copyStringSafely(referralLink);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
      showToast('Web signup link copied to clipboard!');
    }
  };

  const copyPlayLinkToClipboard = async () => {
    triggerTapHaptic();
    const ok = await copyStringSafely(playStoreReferralLink);
    if (ok) {
      setCopiedPlayLink(true);
      setTimeout(() => setCopiedPlayLink(false), 2500);
      showToast('Google Play Store referral link copied!');
    }
  };

  const getShareMessage = () => {
    if (selectedTemplate === 2) {
      return rewardAmount > 0
        ? `🎁 CLAIM YOUR ₦${rewardAmount.toLocaleString()} WELCOME BONUS!\n\nSign up on Abu Mafhal Sub for the cheapest MTN, Airtel, Glo & 9mobile data & airtime in Nigeria!\n\n📲 Download Android App (Google Play):\n${playStoreReferralLink}\n\n🌐 Or Register on Website:\n${referralLink}\n\n🔑 Referral Code: "${activeCode}" ⚡`
        : `🎁 REGISTER NOW ON ABU MAFHAL SUB!\n\nSign up on Abu Mafhal Sub for the cheapest MTN, Airtel, Glo & 9mobile data & airtime in Nigeria!\n\n📲 Download Android App (Google Play):\n${playStoreReferralLink}\n\n🌐 Or Register on Website:\n${referralLink}\n\n🔑 Referral Code: "${activeCode}" ⚡`;
    }
    if (selectedTemplate === 3) {
      return rewardAmount > 0
        ? `💼 START YOUR VTU DATA RESELLING BUSINESS TODAY!\n\nEarn ₦${rewardAmount.toLocaleString()} cash per referral + 0.5% lifetime commissions on data purchases on Abu Mafhal Sub.\n\n📲 Download Android App (Google Play):\n${playStoreReferralLink}\n\n🌐 Or Register on Website:\n${referralLink}\n\n🔑 Referral Code: "${activeCode}" 🚀`
        : `💼 START YOUR VTU DATA RESELLING BUSINESS TODAY!\n\nStart your VTU reselling business on Abu Mafhal Sub & earn lifetime commissions!\n\n📲 Download Android App (Google Play):\n${playStoreReferralLink}\n\n🌐 Or Register on Website:\n${referralLink}\n\n🔑 Referral Code: "${activeCode}" 🚀`;
    }
    return `🚀 Join me on Abu Mafhal Sub for cheap data, airtime, VTU services & instant cashbacks!\n\n📲 Download Android App (Google Play):\n${playStoreReferralLink}\n\n🌐 Or Sign Up on Website:\n${referralLink}\n\n🔑 Referral Code: "${activeCode}" 🎉`;
  };

  const shareNative = async () => {
    triggerTapHaptic();
    try {
      if (Platform.OS === 'web') {
        await copyStringSafely(getShareMessage());
        showToast('Invite message copied — paste anywhere to share!');
        return;
      }
      await Share.share({ message: getShareMessage() });
    } catch (error) {
      console.log('Share error:', error);
    }
  };

  const shareWhatsApp = () => {
    triggerTapHaptic();
    const url = `https://wa.me/?text=${encodeURIComponent(getShareMessage())}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank');
    } else {
      Linking.openURL(url).catch(() => shareNative());
    }
  };

  const shareTelegram = () => {
    triggerTapHaptic();
    const url = `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent(getShareMessage())}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank');
    } else {
      Linking.openURL(url).catch(() => shareNative());
    }
  };

  const handleWithdraw = async () => {
    triggerTapHaptic();
    if (stats.balance < 100) {
      Alert.alert('Minimum Withdrawal', 'You need at least ₦100 in referral earnings to withdraw to your main wallet.');
      return;
    }

    setWithdrawing(true);
    let success = false;
    let errDetail = '';
    const amountToWithdraw = stats.balance;

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Authentication required');

      // Attempt 1: Call Supabase RPC
      try {
        const { error: rpcError } = await supabase.rpc('withdraw_referral_earnings', {
          amount: amountToWithdraw,
        });
        if (!rpcError) {
          success = true;
        } else {
          errDetail = rpcError.message || '';
        }
      } catch (rpcErr: any) {
        errDetail = rpcErr?.message || '';
      }

      // Attempt 2: Fallback direct profile balance update if RPC isn't deployed
      if (!success) {
        const { data: userProfile } = await supabase
          .from('profiles')
          .select('balance, referral_balance')
          .eq('id', user.id)
          .single();

        if (userProfile && Number(userProfile.referral_balance || 0) >= 100) {
          const transferAmount = Number(userProfile.referral_balance);
          const newMainBalance = Number(userProfile.balance || 0) + transferAmount;

          const { error: updateErr } = await supabase
            .from('profiles')
            .update({
              balance: newMainBalance,
              referral_balance: 0,
            })
            .eq('id', user.id);

          if (!updateErr) {
            await supabase.from('transactions').insert({
              user_id: user.id,
              amount: transferAmount,
              type: 'referral_bonus',
              status: 'completed',
              description: 'Referral earnings transferred to main wallet',
              reference: 'REF-WITHDRAW-' + Date.now(),
            });
            success = true;
          } else {
            errDetail = updateErr.message || errDetail;
          }
        }
      }

      if (success) {
        showToast(`₦${amountToWithdraw.toLocaleString()} credited to Main Wallet!`);
        Alert.alert(
          'Withdrawal Successful! 🎉',
          `₦${amountToWithdraw.toLocaleString()} has been transferred instantly to your main wallet.`
        );
      } else {
        Alert.alert(
          'Withdrawal Could Not Complete',
          errDetail || 'Unable to process referral withdrawal right now. Please try again or contact support.'
        );
      }
      await fetchReferralData();
    } catch (e: any) {
      Alert.alert('Withdrawal Error', e?.message || 'Unable to withdraw referral balance right now.');
    } finally {
      setWithdrawing(false);
    }
  };

  const getRankTier = (count: number) => {
    if (count >= 50) {
      return {
        title: 'Royal Platinum',
        shortBadge: 'PLATINUM VIP',
        emoji: '👑',
        color: '#F59E0B',
        badgeBg: 'rgba(245, 158, 11, 0.22)',
        nextTarget: 50,
        nextTitle: 'Max Rank Achieved',
        remaining: 0,
        percent: 100,
      };
    }
    if (count >= 15) {
      return {
        title: 'Gold Ambassador',
        shortBadge: 'GOLD TIER',
        emoji: '🥇',
        color: '#FACC15',
        badgeBg: 'rgba(250, 204, 21, 0.20)',
        nextTarget: 50,
        nextTitle: 'Royal Platinum 👑',
        remaining: 50 - count,
        percent: Math.min(100, Math.round((count / 50) * 100)),
      };
    }
    if (count >= 5) {
      return {
        title: 'Silver Partner',
        shortBadge: 'SILVER TIER',
        emoji: '🥈',
        color: '#CBD5E1',
        badgeBg: 'rgba(203, 213, 225, 0.20)',
        nextTarget: 15,
        nextTitle: 'Gold Ambassador 🥇',
        remaining: 15 - count,
        percent: Math.min(100, Math.round((count / 15) * 100)),
      };
    }
    return {
      title: 'Bronze Ambassador',
      shortBadge: 'AMBASSADOR',
      emoji: '🥉',
      color: '#F59E0B',
      badgeBg: 'rgba(245, 158, 11, 0.18)',
      nextTarget: 5,
      nextTitle: 'Silver Partner 🥈',
      remaining: 5 - count,
      percent: Math.min(100, Math.max(8, Math.round((count / 5) * 100))),
    };
  };

  const currentRank = getRankTier(stats.referralCount);
  const paidCount = referrals.filter((r) => r.status === 'paid').length;
  const pendingCount = referrals.filter((r) => r.status === 'pending').length;

  const filteredReferrals = referrals.filter((r) => {
    if (historyFilter === 'paid') return r.status === 'paid';
    if (historyFilter === 'pending') return r.status === 'pending';
    return true;
  });

  const canWithdraw = stats.balance >= 100;
  const rewardLabel = rewardAmount > 0 ? `₦${rewardAmount.toLocaleString()}` : 'Cash Rewards';

  const headerSteps = [
    { n: '1', label: 'Share Link', done: true, active: stats.referralCount === 0 },
    { n: '2', label: 'Invite Friends', done: stats.referralCount > 0, active: stats.referralCount > 0 && stats.totalEarnings === 0 },
    { n: '3', label: 'Cash Out', done: stats.totalEarnings > 0, active: canWithdraw },
  ];
  const progressRatio = stats.totalEarnings > 0 ? 1 : stats.referralCount > 0 ? 0.66 : 0.33;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Refer & Earn"
        badge={currentRank.shortBadge}
        badgeColor="#FDE047"
        icon="gift"
        balance={mainBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/dashboard'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        steps={headerSteps}
        progressRatio={progressRatio}
        progressComplete={stats.totalEarnings > 0}
        subBar={
          <View style={styles.headerSubBar}>
            <TouchableOpacity
              onPress={copyToClipboard}
              activeOpacity={0.85}
              style={styles.headerCodeChip}
            >
              <Ionicons
                name={copiedCode ? 'checkmark-circle' : 'copy-outline'}
                size={13}
                color={copiedCode ? '#4ADE80' : '#FDE047'}
              />
              <Text style={styles.headerCodeText} numberOfLines={1}>
                {copiedCode ? 'COPIED!' : `CODE: ${activeCode}`}
              </Text>
            </TouchableOpacity>

            <View style={styles.headerRightPills}>
              {rewardAmount > 0 && (
                <View style={styles.headerRewardPill}>
                  <Text style={styles.headerRewardPillText}>+₦{rewardAmount.toLocaleString()}/invite</Text>
                </View>
              )}
              <TouchableOpacity
                onPress={() => {
                  triggerTapHaptic();
                  setShowQrModal(true);
                }}
                activeOpacity={0.85}
                style={styles.headerQrPill}
              >
                <Ionicons name="qr-code" size={13} color="#0A1628" />
                <Text style={styles.headerQrText}>QR</Text>
              </TouchableOpacity>
            </View>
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
            onRefresh={fetchReferralData}
            tintColor={L.goldAmber}
            colors={[L.goldAmber, L.navy]}
          />
        }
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
          {/* 1. 3D FLIPPABLE METALLIC AMBASSADOR VIP PASS */}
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
                colors={['#0A1628', '#152C52', '#0D1E3B']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.passGradient}
              >
                {/* Metallic Gold Ambient Accents */}
                <View style={styles.goldOrbTop} />
                <View style={styles.goldOrbBottom} />
                <View style={styles.goldTopHairline} />

                {/* Top Row: Rank Badge + Flip Trigger */}
                <View style={styles.passTopRow}>
                  <View
                    style={[
                      styles.rankPill,
                      {
                        backgroundColor: currentRank.badgeBg,
                        borderColor: currentRank.color,
                      },
                    ]}
                  >
                    <Text style={styles.rankEmoji}>{currentRank.emoji}</Text>
                    <Text style={[styles.rankPillText, { color: currentRank.color }]}>
                      {currentRank.title.toUpperCase()}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipPillBtn}
                  >
                    <Ionicons name="sync" size={13} color="#FDE68A" />
                    <Text style={styles.flipPillText}>Flip for QR</Text>
                  </TouchableOpacity>
                </View>

                {/* Balance Focal Block */}
                <View style={styles.balanceHeroRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.balanceEyebrow}>AVAILABLE REFERRAL BONUS</Text>
                    <Text style={styles.balanceValue}>
                      ₦{stats.balance.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                  </View>
                  <View style={styles.vipChipEmblem}>
                    <Ionicons name="sparkles" size={20} color="#FDE047" />
                  </View>
                </View>

                {/* Rank Progress Meter */}
                <View style={styles.tierBox}>
                  <View style={styles.tierHeaderRow}>
                    <Text style={styles.tierNextLabel}>Next: {currentRank.nextTitle}</Text>
                    <Text style={styles.tierMetaLabel}>
                      {currentRank.remaining === 0
                        ? '100% Top Tier'
                        : `${currentRank.remaining} more invite${currentRank.remaining === 1 ? '' : 's'}`}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${currentRank.percent}%`, backgroundColor: currentRank.color },
                      ]}
                    />
                  </View>
                </View>

                {/* 3-Column Metrics Strip */}
                <View style={styles.metricsStrip}>
                  <View style={styles.metricCell}>
                    <Text style={styles.metricTitle}>TOTAL EARNED</Text>
                    <Text style={styles.metricNumber}>₦{stats.totalEarnings.toLocaleString()}</Text>
                  </View>
                  <View style={styles.metricSep} />
                  <View style={styles.metricCell}>
                    <Text style={styles.metricTitle}>INVITED</Text>
                    <Text style={styles.metricNumber}>{stats.referralCount}</Text>
                  </View>
                  <View style={styles.metricSep} />
                  <View style={styles.metricCell}>
                    <Text style={styles.metricTitle}>PENDING</Text>
                    <Text style={[styles.metricNumber, { color: '#FDE68A' }]}>
                      ₦{stats.pendingEarnings.toLocaleString()}
                    </Text>
                  </View>
                </View>

                {/* 3D Tactile Withdraw CTA */}
                <TouchableOpacity
                  onPress={handleWithdraw}
                  disabled={withdrawing || !canWithdraw}
                  activeOpacity={0.86}
                  style={[
                    styles.withdrawCta,
                    canWithdraw ? styles.withdrawCtaActive : styles.withdrawCtaDisabled,
                  ]}
                >
                  {withdrawing ? (
                    <ActivityIndicator color={L.navy} size="small" />
                  ) : (
                    <View style={styles.withdrawCtaInner}>
                      <Ionicons
                        name={canWithdraw ? 'arrow-down-circle' : 'lock-closed-outline'}
                        size={17}
                        color={canWithdraw ? L.navy : '#94A3B8'}
                      />
                      <Text
                        style={[
                          styles.withdrawCtaText,
                          { color: canWithdraw ? L.navy : '#94A3B8' },
                        ]}
                      >
                        {canWithdraw
                          ? `Withdraw ₦${stats.balance.toLocaleString()} to Main Wallet`
                          : 'Min ₦100 Referral Bonus to Withdraw'}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE — INSTANT SCANNABLE QR PASS */}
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
                  <View style={styles.backTitleBadge}>
                    <Ionicons name="qr-code-outline" size={13} color="#FDE047" />
                    <Text style={styles.backTitleText}>VIP INVITE QR PASS</Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipPillBtn}
                  >
                    <Ionicons name="sync" size={13} color="#FDE68A" />
                    <Text style={styles.flipPillText}>Flip to Balance</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.backQrCenterRow}>
                  <View style={styles.backQrPlaque}>
                    <QRCode
                      value={referralLink}
                      size={112}
                      color={L.navy}
                      backgroundColor="#FFFFFF"
                    />
                  </View>

                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.backAmbassadorName} numberOfLines={1}>
                      {stats.fullName}
                    </Text>
                    <Text style={styles.backCodeLabel}>AMBASSADOR CODE</Text>
                    <View style={styles.backCodeChip}>
                      <Text style={styles.backCodeValue} numberOfLines={1}>
                        {activeCode}
                      </Text>
                    </View>
                    <Text style={styles.backHint}>
                      Let friends scan directly with their phone camera to join under you & unlock {rewardLabel}.
                    </Text>
                  </View>
                </View>

                <View style={styles.backActionsRow}>
                  <TouchableOpacity
                    onPress={copyToClipboard}
                    activeOpacity={0.85}
                    style={styles.backGoldBtn}
                  >
                    <Ionicons name={copiedCode ? 'checkmark-circle' : 'copy'} size={14} color={L.navy} />
                    <Text style={styles.backGoldBtnText}>{copiedCode ? 'Code Copied' : 'Copy Code'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      triggerTapHaptic();
                      setShowQrModal(true);
                    }}
                    activeOpacity={0.85}
                    style={styles.backOutlineBtn}
                  >
                    <Ionicons name="expand-outline" size={14} color="#FDE68A" />
                    <Text style={styles.backOutlineBtnText}>Full Screen QR</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. 3D SMART SHARE STUDIO */}
          <Animated.View
            ref={guide.registerTarget('share')}
            onLayout={guide.registerLayoutY('share')}
            style={[styles.card3D, guide.getSpotlightAnimStyle('share')]}
          >
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardTitleGroup}>
                <View style={[styles.cardIconTile, { backgroundColor: L.goldLight, borderColor: '#F59E0B' }]}>
                  <Ionicons name="share-social" size={16} color={L.goldDk} />
                </View>
                <View>
                  <Text style={styles.cardTitle}>Smart Share Studio</Text>
                  <Text style={styles.cardSub}>
                    Earn instant {rewardLabel} per active verified invite
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={() => {
                  triggerTapHaptic();
                  setShowQrModal(true);
                }}
                activeOpacity={0.82}
                style={styles.qrMiniPill}
              >
                <Ionicons name="qr-code" size={13} color={L.goldDk} />
                <Text style={styles.qrMiniPillText}>QR Pass</Text>
              </TouchableOpacity>
            </View>

            {/* Tap-to-Copy VIP Code Plaque */}
            <Text style={styles.fieldEyebrow}>YOUR UNIQUE REFERRAL CODE</Text>
            <TouchableOpacity
              onPress={copyToClipboard}
              activeOpacity={0.84}
              style={[
                styles.codePlaque3D,
                copiedCode && { backgroundColor: L.emeraldBg, borderColor: L.emerald },
              ]}
            >
              <Text
                style={[
                  styles.codePlaqueValue,
                  copiedCode && { color: L.emeraldDk },
                ]}
              >
                {activeCode}
              </Text>
              <View
                style={[
                  styles.codeCopyBadge,
                  copiedCode && { backgroundColor: L.emerald },
                ]}
              >
                <Ionicons
                  name={copiedCode ? 'checkmark' : 'copy-outline'}
                  size={14}
                  color={copiedCode ? '#FFFFFF' : L.navy}
                />
                <Text
                  style={[
                    styles.codeCopyBadgeText,
                    copiedCode && { color: '#FFFFFF' },
                  ]}
                >
                  {copiedCode ? 'COPIED' : 'COPY'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Play Store Link vs Web Link 3D Tiles */}
            <View style={styles.dualLinkRow}>
              <TouchableOpacity
                onPress={copyPlayLinkToClipboard}
                activeOpacity={0.85}
                style={[
                  styles.linkBtn3D,
                  {
                    backgroundColor: copiedPlayLink ? L.emeraldBg : L.skyBg,
                    borderColor: copiedPlayLink ? L.emerald : '#38BDF8',
                    borderBottomColor: copiedPlayLink ? '#059669' : L.sky,
                  },
                ]}
              >
                <Ionicons
                  name={copiedPlayLink ? 'checkmark-circle' : 'logo-google-playstore'}
                  size={15}
                  color={copiedPlayLink ? L.emerald : L.sky}
                />
                <Text
                  style={[
                    styles.linkBtnText,
                    { color: copiedPlayLink ? L.emeraldDk : '#0369A1' },
                  ]}
                  numberOfLines={1}
                >
                  {copiedPlayLink ? 'Copied!' : 'Play Store Link'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={copyLinkToClipboard}
                activeOpacity={0.85}
                style={[
                  styles.linkBtn3D,
                  {
                    backgroundColor: copiedLink ? L.emeraldBg : '#F1F5F9',
                    borderColor: copiedLink ? L.emerald : '#CBD5E1',
                    borderBottomColor: copiedLink ? '#059669' : '#94A3B8',
                  },
                ]}
              >
                <Ionicons
                  name={copiedLink ? 'checkmark-circle' : 'globe-outline'}
                  size={15}
                  color={copiedLink ? L.emerald : L.navy}
                />
                <Text
                  style={[
                    styles.linkBtnText,
                    { color: copiedLink ? L.emeraldDk : L.navy },
                  ]}
                  numberOfLines={1}
                >
                  {copiedLink ? 'Copied!' : 'Web Signup Link'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Play Store Attribution Guarantee Pill */}
            <View style={styles.trackingBanner}>
              <Ionicons name="shield-checkmark" size={15} color={L.emerald} />
              <Text style={styles.trackingBannerText}>
                Google Play Attribution Active: Friends downloading via your link or entering{' '}
                <Text style={{ fontWeight: '900', color: L.emeraldDk }}>{activeCode}</Text> credit your account {rewardLabel} automatically.
              </Text>
            </View>

            {/* Viral Invite Template Selector */}
            <Text style={styles.fieldEyebrow}>MESSAGE TEMPLATE</Text>
            <View style={styles.templateRow}>
              {[
                { id: 1, label: 'Standard', icon: 'rocket-outline' as const },
                {
                  id: 2,
                  label: rewardAmount > 0 ? `₦${rewardAmount} Bonus` : 'VIP Bonus',
                  icon: 'gift-outline' as const,
                },
                { id: 3, label: 'VTU Business', icon: 'briefcase-outline' as const },
              ].map((tmpl) => {
                const active = selectedTemplate === tmpl.id;
                return (
                  <TouchableOpacity
                    key={tmpl.id}
                    onPress={() => {
                      triggerTapHaptic();
                      setSelectedTemplate(tmpl.id);
                    }}
                    activeOpacity={0.82}
                    style={[styles.templateChip3D, active && styles.templateChipActive]}
                  >
                    <Ionicons
                      name={tmpl.icon}
                      size={13}
                      color={active ? '#FDE047' : L.textSecondary}
                    />
                    <Text
                      style={[styles.templateChipTxt, active && styles.templateChipTxtActive]}
                      numberOfLines={1}
                    >
                      {tmpl.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Compact Live Preview of Selected Message */}
            <View style={styles.previewBox}>
              <Text style={styles.previewText} numberOfLines={3}>
                {getShareMessage()}
              </Text>
            </View>

            {/* 3D Social Blast Dock */}
            <View style={styles.shareDockRow}>
              <TouchableOpacity
                onPress={shareWhatsApp}
                activeOpacity={0.85}
                style={[styles.shareDockBtn, styles.waBtn]}
              >
                <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                <Text style={styles.shareDockWhiteTxt}>WhatsApp</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={shareTelegram}
                activeOpacity={0.85}
                style={[styles.shareDockBtn, styles.tgBtn]}
              >
                <Ionicons name="paper-plane" size={15} color="#FFFFFF" />
                <Text style={styles.shareDockWhiteTxt}>Telegram</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={shareNative}
                activeOpacity={0.85}
                style={[styles.shareDockBtn, styles.moreBtn]}
              >
                <Ionicons name="share-outline" size={16} color={L.navy} />
                <Text style={styles.shareDockNavyTxt}>More</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          {/* 3. MONTHLY AMBASSADOR CONTEST PODIUM */}
          <View style={styles.card3D}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardTitleGroup}>
                <View style={[styles.cardIconTile, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                  <Ionicons name="trophy" size={16} color="#B45309" />
                </View>
                <View>
                  <Text style={styles.cardTitle}>Monthly Ambassador Contest</Text>
                  <Text style={styles.cardSub}>Top 3 referrers win cash bonuses every month</Text>
                </View>
              </View>
            </View>

            <View style={styles.podiumRow}>
              <View style={[styles.podiumCard, styles.podiumSilver]}>
                <Text style={styles.podiumMedal}>🥈</Text>
                <Text style={styles.podiumPos}>2nd Place</Text>
                <Text style={styles.podiumPrize}>₦25,000</Text>
              </View>

              <View style={[styles.podiumCard, styles.podiumGold]}>
                <View style={styles.podiumCrownPill}>
                  <Text style={styles.podiumCrownTxt}>TOP PRIZE</Text>
                </View>
                <Text style={[styles.podiumMedal, { fontSize: 24 }]}>🥇</Text>
                <Text style={[styles.podiumPos, { color: L.goldDk }]}>1st Place</Text>
                <Text style={[styles.podiumPrize, { fontSize: 15, color: '#B45309' }]}>₦50,000</Text>
              </View>

              <View style={[styles.podiumCard, styles.podiumBronze]}>
                <Text style={styles.podiumMedal}>🥉</Text>
                <Text style={styles.podiumPos}>3rd Place</Text>
                <Text style={styles.podiumPrize}>₦10,000</Text>
              </View>
            </View>
          </View>

          {/* 4. INTERACTIVE 3D EARNINGS CALCULATOR */}
          <View style={styles.card3D}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardTitleGroup}>
                <View style={[styles.cardIconTile, { backgroundColor: L.emeraldBg, borderColor: L.emerald }]}>
                  <Ionicons name="calculator" size={16} color={L.emeraldDk} />
                </View>
                <View>
                  <Text style={styles.cardTitle}>Income Simulator</Text>
                  <Text style={styles.cardSub}>Tap to estimate your monthly referral payout</Text>
                </View>
              </View>
            </View>

            <View style={styles.calcChipRow}>
              {[5, 20, 50, 100].map((cnt) => {
                const selected = calcCount === cnt;
                return (
                  <TouchableOpacity
                    key={cnt}
                    onPress={() => {
                      triggerTapHaptic();
                      setCalcCount(cnt);
                    }}
                    activeOpacity={0.82}
                    style={[styles.calcChip3D, selected && styles.calcChipActive]}
                  >
                    <Text style={[styles.calcChipTxt, selected && styles.calcChipTxtActive]}>
                      {cnt} Friends
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <LinearGradient
              colors={['#ECFDF5', '#D1FAE5']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.calcPayoutBox}
            >
              <Text style={styles.calcPayoutLabel}>
                Estimated Cash Bonus for {calcCount} Active Invites
              </Text>
              <Text style={styles.calcPayoutValue}>
                ₦{(calcCount * rewardAmount).toLocaleString()}
              </Text>
              <Text style={styles.calcPayoutFoot}>
                + recurring lifetime VTU commissions on every top-up they make
              </Text>
            </LinearGradient>
          </View>

          {/* 5. HOW IT WORKS — COMPACT 3-STEP FLOW */}
          <View style={styles.card3D}>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>How It Works in 3 Steps</Text>

            {[
              {
                n: '1',
                title: 'Share Your Code or Link',
                desc: 'Send your Play Store or Web invite link on WhatsApp, Telegram, or SMS.',
                accent: L.navy,
                txt: '#FDE047',
              },
              {
                n: '2',
                title: 'Friend Registers & Funds Wallet',
                desc: 'Your friend signs up with your code and completes their first wallet deposit.',
                accent: L.sky,
                txt: '#FFFFFF',
              },
              {
                n: '3',
                title: 'Earn Instant Cash Bonus',
                desc:
                  rewardAmount > 0
                    ? `₦${rewardAmount.toLocaleString()} credits immediately to your Referral Vault — withdraw anytime from ₦100.`
                    : 'Your invited friend appears immediately in your verified Ambassador network.',
                accent: L.goldAmber,
                txt: L.navy,
              },
            ].map((step, idx) => (
              <View
                key={step.n}
                style={[styles.howStepRow, idx === 2 && { marginBottom: 0 }]}
              >
                <View style={[styles.howStepOrb, { backgroundColor: step.accent }]}>
                  <Text style={[styles.howStepNum, { color: step.txt }]}>{step.n}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.howStepTitle}>{step.title}</Text>
                  <Text style={styles.howStepDesc}>{step.desc}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* 6. REFERRAL NETWORK HISTORY */}
          <Animated.View
            ref={guide.registerTarget('history')}
            onLayout={guide.registerLayoutY('history')}
            style={guide.getSpotlightAnimStyle('history')}
          >
            <View style={styles.historyHeaderRow}>
              <Text style={styles.historySectionTitle}>MY REFERRAL NETWORK</Text>
              <View style={styles.filterPillsRow}>
                {[
                  { key: 'all' as const, label: `All (${referrals.length})` },
                  { key: 'paid' as const, label: `Paid (${paidCount})` },
                  { key: 'pending' as const, label: `Pending (${pendingCount})` },
                ].map((tab) => {
                  const active = historyFilter === tab.key;
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      onPress={() => {
                        triggerTapHaptic();
                        setHistoryFilter(tab.key);
                      }}
                      activeOpacity={0.82}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {filteredReferrals.length === 0 ? (
              <View style={styles.emptyCard3D}>
                <View style={styles.emptyIconHalo}>
                  <Ionicons name="people-outline" size={30} color={L.goldDk} />
                </View>
                <Text style={styles.emptyTitle}>
                  No {historyFilter !== 'all' ? historyFilter : ''} referrals yet
                </Text>
                <Text style={styles.emptyDesc}>
                  {rewardAmount > 0
                    ? `Share your VIP link with friends now and earn ₦${rewardAmount.toLocaleString()} instant bonus per active invite.`
                    : 'Share your VIP link with friends to start building your Ambassador network.'}
                </Text>
                <TouchableOpacity
                  onPress={shareWhatsApp}
                  activeOpacity={0.85}
                  style={styles.emptyCta3D}
                >
                  <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                  <Text style={styles.emptyCtaText}>Invite Friends on WhatsApp</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.historyList3D}>
                {filteredReferrals.map((item, index) => {
                  const fullName = item.profiles?.full_name;
                  const username = item.profiles?.username;
                  const displayName = fullName
                    ? username
                      ? `${fullName} (@${username})`
                      : fullName
                    : username
                      ? `@${username}`
                      : 'Referred Member';
                  const initial = (fullName || username || 'U').charAt(0).toUpperCase();
                  const isPaid = item.status === 'paid';
                  const rewardVal = item.reward_amount ?? 0;

                  return (
                    <View
                      key={item.id || index}
                      style={[
                        styles.historyRow,
                        index !== filteredReferrals.length - 1 && styles.historyRowDivider,
                      ]}
                    >
                      <View style={styles.historyLeft}>
                        <View style={styles.avatarRing}>
                          {item.profiles?.avatar_url ? (
                            <Image source={{ uri: item.profiles.avatar_url }} style={styles.avatarImg} />
                          ) : (
                            <Text style={styles.avatarLetter}>{initial}</Text>
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.historyName} numberOfLines={1}>
                            {displayName}
                          </Text>
                          <Text style={styles.historyDate}>
                            Joined {new Date(item.created_at).toLocaleDateString()}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.historyRight}>
                        <Text
                          style={[
                            styles.historyAmount,
                            { color: isPaid ? L.emerald : L.goldDk },
                          ]}
                        >
                          +₦{rewardVal.toLocaleString()}
                        </Text>
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: isPaid ? L.emeraldBg : L.goldLight },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeTxt,
                              { color: isPaid ? L.emeraldDk : L.goldDk },
                            ]}
                          >
                            {item.status.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {/* Non-blocking Floating Copy / Success Toast */}
      {toastMsg && (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Ionicons name="checkmark-circle" size={16} color="#4ADE80" />
            <Text style={styles.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      {/* Fullscreen Scannable Referral QR Modal */}
      <Modal
        visible={showQrModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowQrModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard3D}>
            <View style={styles.modalTopRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[styles.cardIconTile, { backgroundColor: L.goldLight, borderColor: '#F59E0B' }]}>
                  <Ionicons name="qr-code" size={16} color={L.goldDk} />
                </View>
                <Text style={styles.modalTitle}>Ambassador QR Pass</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowQrModal(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={18} color={L.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSubtitle}>
              Scan with any phone camera to sign up directly under code{' '}
              <Text style={{ fontWeight: '900', color: L.goldDk }}>{activeCode}</Text>
            </Text>

            <View style={styles.modalQrFrame}>
              <QRCode
                value={referralLink}
                size={196}
                color={L.navy}
                backgroundColor="#FFFFFF"
              />
            </View>

            <View style={styles.modalUrlPill}>
              <Ionicons name="globe-outline" size={14} color={L.goldAmber} />
              <Text style={styles.modalUrlText} numberOfLines={1}>
                {referralLink}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <TouchableOpacity
                onPress={copyLinkToClipboard}
                activeOpacity={0.85}
                style={[styles.modalActionGold, { flex: 1 }]}
              >
                <Ionicons name={copiedLink ? 'checkmark-circle' : 'copy-outline'} size={15} color={L.navy} />
                <Text style={styles.modalActionGoldTxt}>
                  {copiedLink ? 'Link Copied!' : 'Copy Signup Link'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={shareWhatsApp}
                activeOpacity={0.85}
                style={styles.modalActionWa}
              >
                <Ionicons name="logo-whatsapp" size={17} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Luminous 3D Frosted Light-Glass Spotlight Guide Overlay */}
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
  headerCodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
    maxWidth: '55%',
  },
  headerCodeText: {
    color: '#FDE047',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  headerRightPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerRewardPill: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.45)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  headerRewardPillText: {
    color: '#86EFAC',
    fontSize: 10,
    fontWeight: '900',
  },
  headerQrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE047',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 10,
  },
  headerQrText: {
    color: L.navy,
    fontSize: 10.5,
    fontWeight: '900',
  },

  // 3D Flippable Pass
  passWrapper: {
    marginBottom: 16,
    minHeight: 282,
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
    minHeight: 278,
    position: 'relative',
  },
  goldOrbTop: {
    position: 'absolute',
    top: -36,
    right: -28,
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldOrbBottom: {
    position: 'absolute',
    bottom: -44,
    left: -32,
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  goldTopHairline: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    backgroundColor: 'rgba(253, 224, 71, 0.55)',
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  rankPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  rankEmoji: {
    fontSize: 12,
  },
  rankPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  flipPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  flipPillText: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },
  balanceHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  balanceEyebrow: {
    color: '#94A3B8',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 3,
  },
  balanceValue: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  vipChipEmblem: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  tierHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  tierNextLabel: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  tierMetaLabel: {
    color: '#CBD5E1',
    fontSize: 9.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricTitle: {
    color: '#94A3B8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  metricNumber: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
  },
  metricSep: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  withdrawCta: {
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
  },
  withdrawCtaActive: {
    backgroundColor: '#F59E0B',
    borderBottomColor: '#B45309',
  },
  withdrawCtaDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  withdrawCtaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  withdrawCtaText: {
    fontSize: 12.5,
    fontWeight: '900',
  },

  // Back Face
  backTitleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(253, 224, 71, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 11,
  },
  backTitleText: {
    color: '#FDE047',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  backQrCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginVertical: 8,
  },
  backQrPlaque: {
    padding: 9,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  backAmbassadorName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  backCodeLabel: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  backCodeChip: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  backCodeValue: {
    color: '#FDE047',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  backHint: {
    color: '#CBD5E1',
    fontSize: 10.5,
    lineHeight: 14.5,
  },
  backActionsRow: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 6,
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
  backGoldBtnText: {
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
  backOutlineBtnText: {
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
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
    gap: 8,
  },
  cardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  cardIconTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: L.textPrimary,
    fontSize: 14.5,
    fontWeight: '900',
  },
  cardSub: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  qrMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
  },
  qrMiniPillText: {
    color: L.goldDk,
    fontSize: 10.5,
    fontWeight: '900',
  },

  // Share Studio
  fieldEyebrow: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  codePlaque3D: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F59E0B',
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  codePlaqueValue: {
    color: L.goldDk,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 2,
  },
  codeCopyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  codeCopyBadgeText: {
    color: L.navy,
    fontSize: 10.5,
    fontWeight: '900',
  },
  dualLinkRow: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 11,
  },
  linkBtn3D: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    borderWidth: 1,
    borderBottomWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  linkBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
  },
  trackingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: L.emeraldBg,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 13,
  },
  trackingBannerText: {
    flex: 1,
    color: L.emeraldDk,
    fontSize: 10.5,
    fontWeight: '700',
    lineHeight: 15,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 10,
  },
  templateChip3D: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  templateChipActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  templateChipTxt: {
    color: L.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  templateChipTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  previewBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  previewText: {
    color: L.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  shareDockRow: {
    flexDirection: 'row',
    gap: 8,
  },
  shareDockBtn: {
    flex: 1,
    height: 42,
    borderRadius: 13,
    borderBottomWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  waBtn: {
    backgroundColor: '#25D366',
    borderBottomColor: '#16A34A',
  },
  tgBtn: {
    backgroundColor: '#0088CC',
    borderBottomColor: '#0369A1',
  },
  moreBtn: {
    backgroundColor: '#F59E0B',
    borderBottomColor: '#B45309',
  },
  shareDockWhiteTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  shareDockNavyTxt: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '900',
  },

  // Monthly Contest Podium
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  podiumCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 4,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  podiumGold: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
    borderBottomColor: '#D97706',
    paddingVertical: 15,
  },
  podiumSilver: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderBottomColor: '#94A3B8',
  },
  podiumBronze: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FDBA74',
    borderBottomColor: '#EA580C',
  },
  podiumCrownPill: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginBottom: 4,
  },
  podiumCrownTxt: {
    color: L.navy,
    fontSize: 7.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  podiumMedal: {
    fontSize: 20,
    marginBottom: 2,
  },
  podiumPos: {
    color: L.textPrimary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  podiumPrize: {
    color: L.goldDk,
    fontSize: 13,
    fontWeight: '900',
    marginTop: 2,
  },

  // Earnings Calculator
  calcChipRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 11,
  },
  calcChip3D: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calcChipActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  calcChipTxt: {
    color: L.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  calcChipTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  calcPayoutBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  calcPayoutLabel: {
    color: L.emeraldDk,
    fontSize: 11,
    fontWeight: '800',
  },
  calcPayoutValue: {
    color: '#047857',
    fontSize: 28,
    fontWeight: '900',
    marginVertical: 3,
    letterSpacing: -0.5,
  },
  calcPayoutFoot: {
    color: '#065F46',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },

  // How It Works
  howStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    marginBottom: 12,
  },
  howStepOrb: {
    width: 26,
    height: 26,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  howStepNum: {
    fontSize: 11.5,
    fontWeight: '900',
  },
  howStepTitle: {
    color: L.textPrimary,
    fontSize: 12.5,
    fontWeight: '900',
    marginBottom: 2,
  },
  howStepDesc: {
    color: L.textSecondary,
    fontSize: 11,
    lineHeight: 15.5,
  },

  // Network History
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
    flexWrap: 'wrap',
    gap: 8,
  },
  historySectionTitle: {
    color: L.textPrimary,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: L.cardBorder,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  filterPillActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  filterPillText: {
    color: L.textSecondary,
    fontSize: 10,
    fontWeight: '800',
  },
  filterPillTextActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  emptyCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 24,
    alignItems: 'center',
  },
  emptyIconHalo: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    color: L.textPrimary,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 5,
  },
  emptyDesc: {
    color: L.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    marginBottom: 16,
  },
  emptyCta3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#25D366',
    borderBottomWidth: 3,
    borderBottomColor: '#16A34A',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
  },
  historyList3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    overflow: 'hidden',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 13,
    gap: 10,
  },
  historyRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  historyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatarRing: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarLetter: {
    color: L.navy,
    fontSize: 15,
    fontWeight: '900',
  },
  historyName: {
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  historyDate: {
    color: L.textMuted,
    fontSize: 10.5,
    marginTop: 2,
  },
  historyRight: {
    alignItems: 'flex-end',
  },
  historyAmount: {
    fontSize: 13.5,
    fontWeight: '900',
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    marginTop: 3,
  },
  statusBadgeTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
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
    gap: 8,
    backgroundColor: L.navy,
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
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

  // Full QR Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 14, 27, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard3D: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomWidth: 5,
    borderBottomColor: '#CBD5E1',
    padding: 20,
    alignItems: 'center',
  },
  modalTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    color: L.textPrimary,
    fontSize: 15.5,
    fontWeight: '900',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubtitle: {
    color: L.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    marginBottom: 16,
  },
  modalQrFrame: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#F59E0B',
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
    marginBottom: 14,
  },
  modalUrlPill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  modalUrlText: {
    flex: 1,
    color: L.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  modalActionGold: {
    height: 42,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalActionGoldTxt: {
    color: L.navy,
    fontSize: 12.5,
    fontWeight: '900',
  },
  modalActionWa: {
    width: 44,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#25D366',
    borderBottomWidth: 3,
    borderBottomColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
