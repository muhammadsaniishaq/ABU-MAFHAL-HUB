import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    RefreshControl,
    Alert,
    Image,
    StyleSheet,
    TextInput,
    Platform,
    Modal,
    ActivityIndicator,
    Animated,
} from 'react-native';
import { Stack, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../../services/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { useAppSettings } from '../../hooks/useAppSettings';
import DynamicBanners from '../../components/DynamicBanners';
import PaystackPayment from '../../components/PaystackPayment';
import * as Haptics from 'expo-haptics';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
    useNinSpotlightGuide,
    NinSpotlightGuideOverlay,
    NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

const WALLET_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#0D1B3E', '#1E3A8A'],
        accentColor: '#F59E0B',
        tag: 'STEP 1 • REALTIME LIVE SYNC',
        title: 'Instant Auto-Crediting Wallet',
        desc: 'Your ABU MAFHAL wallet updates in real time the instant any bank transfer or Paystack card payment arrives — zero refresh needed.',
    },
    {
        key: 'atmCard',
        icon: 'card',
        accent: ['#0B1736', '#1D4ED8'],
        accentColor: '#3B82F6',
        tag: 'STEP 2 • 3D METALLIC ATM PASS',
        title: 'Tap to Flip Your 3D Wallet Card',
        desc: 'Fund your wallet or start a transfer on the front. Tap the 3D ATM card to flip for your live Total Deposits, Total Spent & fee rules.',
    },
    {
        key: 'accounts',
        icon: 'business',
        accent: ['#065F46', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 3 • 1-CLICK BANK ACCOUNTS',
        title: 'Dedicated Automated Accounts',
        desc: 'Tap Copy once on any of your dedicated bank accounts and transfer from any Nigerian bank app to credit your wallet automatically.',
    },
    {
        key: 'activity',
        icon: 'receipt',
        accent: ['#92400E', '#D97706'],
        accentColor: '#F59E0B',
        tag: 'STEP 4 • LIVE FINANCIAL INSIGHTS',
        title: 'Deposits, Spend & Receipts',
        desc: 'Track your live cashflow KPIs and tap any recent transaction to inspect or export your official receipt in History.',
        finishLabel: 'Manage My Wallet 💳',
    },
];

export default function WalletScreen() {
    const router = useRouter();
    const guide = useNinSpotlightGuide('@wallet_hub_spotlight_v1', WALLET_TOUR_STEPS);
    const [atmFlipped, setAtmFlipped] = useState(false);
    const atmFlipAnim = useRef(new Animated.Value(0)).current;
    const [copiedAcct, setCopiedAcct] = useState<string | null>(null);

    const handleToggleAtmFlip = useCallback(() => {
        if (Platform.OS !== 'web') {
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        }
        const next = !atmFlipped;
        setAtmFlipped(next);
        Animated.spring(atmFlipAnim, {
            toValue: next ? 1 : 0,
            friction: 7,
            tension: 58,
            useNativeDriver: true,
        }).start();
    }, [atmFlipped, atmFlipAnim]);

    const atmFrontRotate = atmFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
    const atmBackRotate = atmFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
    const atmFrontOpacity = atmFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
    const atmBackOpacity = atmFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });

    const [balance, setBalance] = useState(0);
    const [virtualAccount, setVirtualAccount] = useState<any>(null);
    const [virtualAccounts, setVirtualAccounts] = useState<any[]>([]);
    const [userBvn, setUserBvn] = useState<string | null>(null);
    const [totalIn, setTotalIn] = useState(0);
    const [totalOut, setTotalOut] = useState(0);
    const [recentTransactions, setRecentTransactions] = useState<any[]>([]);
    
    // Dynamic Fee Thresholds
    const [feeThreshold, setFeeThreshold] = useState(5000);
    const [feeUnder, setFeeUnder] = useState(50);
    const [feeAbove, setFeeAbove] = useState(1);

    const [refreshing, setRefreshing] = useState(false);
    const { settings, loading: settingsLoading } = useAppSettings();
    const [showBalance, setShowBalance] = useState(!settings?.hide_user_balances);
    const [fundModalVisible, setFundModalVisible] = useState(false);
    const [fundMethod, setFundMethod] = useState<'transfer' | 'card'>('transfer');

    // Paystack States
    const [fundAmount, setFundAmount] = useState('');
    const [paystackVisible, setPaystackVisible] = useState(false);
    const [paystackAuthUrl, setPaystackAuthUrl] = useState('');
    const [paystackRef, setPaystackRef] = useState('');
    const [isInitializingPaystack, setIsInitializingPaystack] = useState(false);
    const [showVerifyModal, setShowVerifyModal] = useState(false);
    const [manualRefInput, setManualRefInput] = useState('');
    const [isVerifyingManual, setIsVerifyingManual] = useState(false);
    const [paystackKey, setPaystackKey] = useState('');
    const [userEmail, setUserEmail] = useState('');
    const [currentUserId, setCurrentUserId] = useState('');
    const [verifyingPayment, setVerifyingPayment] = useState(false);
    const [verifyStatusText, setVerifyStatusText] = useState('Verifying payment...');

    // Verified Success Confirmation Modal
    const [cardSuccessModalVisible, setCardSuccessModalVisible] = useState(false);
    const [cardSuccessDetails, setCardSuccessDetails] = useState<{
        amount: number;
        grossAmount?: number;
        fee?: number;
        newBalance: number;
        reference: string;
        date: string;
    } | null>(null);

    useEffect(() => {
        if (!settingsLoading) {
            setShowBalance(!settings.hide_user_balances);
        }
    }, [settingsLoading, settings.hide_user_balances]);

    // Live Realtime Postgres Listener for Instant Wallet Balance & Transactions Update
    useEffect(() => {
        let profileChannel: any = null;
        let isMounted = true;

        supabase.auth.getUser().then(({ data: { user } }) => {
            if (user && isMounted) {
                profileChannel = supabase.channel(`wallet-realtime-${user.id}`)
                    .on('postgres_changes', {
                        event: 'UPDATE',
                        schema: 'public',
                        table: 'profiles',
                        filter: `id=eq.${user.id}`
                    }, (payload: any) => {
                        if (payload.new && payload.new.balance !== undefined) {
                            const newBal = parseFloat(String(payload.new.balance));
                            console.log('[Wallet Live] Instant balance update:', newBal);
                            setBalance(newBal);
                            if (Platform.OS !== 'web') {
                                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            }
                        }
                    })
                    .on('postgres_changes', {
                        event: 'INSERT',
                        schema: 'public',
                        table: 'transactions',
                        filter: `user_id=eq.${user.id}`
                    }, (payload: any) => {
                        if (payload.new) {
                            console.log('[Wallet Live] Instant transaction detected:', payload.new);
                            setRecentTransactions(prev => [payload.new, ...prev.filter(t => t.id !== payload.new.id).slice(0, 3)]);
                            if (payload.new.type === 'deposit') {
                                setTotalIn(prev => prev + (parseFloat(payload.new.amount) || 0));
                                if (Platform.OS !== 'web') {
                                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                                }
                            }
                        }
                    })
                    .subscribe();
            }
        });

        return () => {
            isMounted = false;
            if (profileChannel) {
                supabase.removeChannel(profileChannel);
            }
        };
    }, []);

    useFocusEffect(
        useCallback(() => {
            fetchWalletData();
        }, [])
    );

    const fetchWalletData = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            setCurrentUserId(user.id);

            const [profileRes, vAccountsRes, statsRes, recentRes, settingsRes] = await Promise.all([
                supabase.from('profiles').select('balance, bvn, kyc_tier').eq('id', user.id).single(),
                supabase.from('virtual_accounts').select('id, bank_name, account_number, account_name, created_at').eq('user_id', user.id).order('created_at', { ascending: true }),
                supabase.from('transactions').select('amount, type').eq('user_id', user.id).eq('status', 'success').order('created_at', { ascending: false }).limit(200),
                supabase.from('transactions').select('id, amount, type, status, description, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(4),
                supabase.from('app_settings').select('key, value').in('key', ['funding_fee_fixed_threshold', 'funding_fee_under_threshold', 'funding_fee_above_threshold'])
            ]);

            const fallbackEmail = user.email || (user.phone ? `${user.phone.replace(/\D/g, '')}@abumafhal.com.ng` : 'customer@abumafhal.com.ng');
            setUserEmail(fallbackEmail);

            let finalKey = '';
            // 1. Try system_secrets (works for admins)
            const { data: paystackDbKey } = await supabase.from('system_secrets').select('value').eq('key', 'PAYSTACK_PUBLIC_KEY').maybeSingle();

            if (paystackDbKey && paystackDbKey.value && paystackDbKey.value.length > 10) {
                finalKey = paystackDbKey.value.trim();
            } else {
                // 2. Try app_settings (publicly accessible by all authenticated users)
                const { data: appKey } = await supabase.from('app_settings').select('value').in('key', ['paystack_public_key', 'PAYSTACK_PUBLIC_KEY']).maybeSingle();
                if (appKey && appKey.value && appKey.value.length > 10) {
                    finalKey = appKey.value.trim();
                }
            }

            if (!finalKey) {
                // 3. Try envKey
                const envKey = process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY;
                if (envKey && envKey.length > 10 && !envKey.includes('...')) {
                    finalKey = envKey.trim();
                }
            }

            if (!finalKey) {
                // 4. Try edge function payment-webhook get_paystack_public_key (bypasses RLS)
                try {
                    const { data: edgeKeyRes } = await supabase.functions.invoke('payment-webhook', {
                        body: { action: 'get_paystack_public_key' }
                    });
                    if (edgeKeyRes?.publicKey && edgeKeyRes.publicKey.length > 10) {
                        finalKey = edgeKeyRes.publicKey.trim();
                    }
                } catch (e) {
                    console.warn('[Wallet] Public key fetch edge error:', e);
                }
            }

            if (finalKey) setPaystackKey(finalKey);

            if (profileRes.data) {
                setBalance(profileRes.data.balance || 0);
                setUserBvn(profileRes.data.bvn || null);
            }

            const accounts = vAccountsRes.data || [];
            setVirtualAccounts(accounts);
            setVirtualAccount(accounts[0] || null);

            // Auto-trigger creation if user has no virtual account
            if (accounts.length === 0) {
                supabase.functions.invoke('create-virtual-account', { body: { userId: user.id } })
                    .then(async (res) => {
                        if (res.data?.accounts && res.data.accounts.length > 0) {
                            setVirtualAccounts(res.data.accounts);
                            setVirtualAccount(res.data.accounts[0]);
                        } else {
                            const { data: refreshed } = await supabase.from('virtual_accounts').select('id, bank_name, account_number, account_name, created_at').eq('user_id', user.id).order('created_at', { ascending: true });
                            if (refreshed && refreshed.length > 0) {
                                setVirtualAccounts(refreshed);
                                setVirtualAccount(refreshed[0]);
                            }
                        }
                    })
                    .catch(console.error);
            } else if (accounts.length === 1 && profileRes.data?.bvn) {
                // If user has BVN and only 1 account, trigger 2nd account generation
                supabase.functions.invoke('create-virtual-account', { body: { userId: user.id, bvn: profileRes.data.bvn, forceSecondAccount: true } })
                    .then(async (res) => {
                        if (res.data?.accounts && res.data.accounts.length > 1) {
                            setVirtualAccounts(res.data.accounts);
                        }
                    })
                    .catch(console.error);
            }

            const transactions = statsRes.data;
            if (transactions) {
                let income = 0;
                let expenses = 0;
                for (let i = 0; i < transactions.length; i++) {
                    const tx = transactions[i];
                    const amt = parseFloat(tx.amount);
                    if (tx.type === 'deposit') {
                        income += amt;
                    } else {
                        expenses += amt;
                    }
                }
                setTotalIn(income);
                setTotalOut(expenses);
            } else {
                setTotalIn(0);
                setTotalOut(0);
            }

            setRecentTransactions(recentRes.data || []);

            if (settingsRes.data) {
                const tSet = settingsRes.data.find(s => s.key === 'funding_fee_fixed_threshold');
                if (tSet && !isNaN(parseFloat(tSet.value))) setFeeThreshold(parseFloat(tSet.value));

                const uSet = settingsRes.data.find(s => s.key === 'funding_fee_under_threshold');
                if (uSet && !isNaN(parseFloat(uSet.value))) setFeeUnder(parseFloat(uSet.value));

                const aSet = settingsRes.data.find(s => s.key === 'funding_fee_above_threshold');
                if (aSet && !isNaN(parseFloat(aSet.value))) setFeeAbove(parseFloat(aSet.value));
            }
        } catch (error) {
            console.error("Error fetching wallet data:", error);
        } finally {
            setRefreshing(false);
        }
    };

    const handleRefresh = () => {
        setRefreshing(true);
        if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        fetchWalletData();
    };

    const copyToClipboard = async (text: string) => {
        if (!text) return;
        try {
            if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                await Clipboard.setStringAsync(text);
            }
        } catch {
            try { await Clipboard.setStringAsync(text); } catch {}
        }
        if (Platform.OS !== 'web') {
            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
        }
        setCopiedAcct(text);
        setTimeout(() => {
            setCopiedAcct((prev) => (prev === text ? null : prev));
        }, 2400);
    };

    const formatCurrency = (val?: number | string) => {
        if (val === undefined || val === null) return ['0', '00'];
        const num = typeof val === 'string' ? parseFloat(val) : val;
        if (isNaN(num)) return ['0', '00'];
        const formatted = num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return formatted.split('.');
    };

    const formatTxDate = (dateStr: string) => {
        const date = new Date(dateStr);
        const now = new Date();
        const diffTime = Math.abs(now.getTime() - date.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays <= 1 && date.getDate() === now.getDate()) {
            return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
        } else if (diffDays <= 2 && date.getDate() === now.getDate() - 1) {
            return 'Yesterday';
        } else {
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }
    };

    const getTransactionIcon = (type: string) => {
        switch (type) {
            case 'deposit':
                return { name: 'arrow-down-circle', color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)' };
            case 'withdrawal':
            case 'transfer':
                return { name: 'arrow-up-circle', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)' };
            default:
                return { name: 'receipt', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)' };
        }
    };

    const getTransactionLabel = (tx: any) => {
        if (tx.description) return tx.description;
        switch (tx.type) {
            case 'deposit':
                return 'Wallet Funding';
            case 'withdrawal':
                return 'Wallet Withdrawal';
            case 'transfer':
                return 'Fund Transfer';
            default:
                return 'Service Purchase';
        }
    };

        const handleManualVerify = async () => {
        if (!manualRefInput.trim()) {
            Alert.alert('Input Required', 'Please enter a transaction reference from your receipt or bank.');
            return;
        }
        setIsVerifyingManual(true);
        try {
            const { data, error } = await supabase.functions.invoke('payment-webhook', {
                body: {
                    action: 'verify_paystack',
                    reference: manualRefInput.trim(),
                    userId: currentUserId,
                }
            });
            if (error) throw error;
            if (data?.success) {
                Alert.alert('Payment Verified! 🎉', 'Your wallet balance has been updated.');
                setShowVerifyModal(false);
                setManualRefInput('');
                await fetchWalletData();
            } else {
                Alert.alert('Notice', data?.message || 'Transaction could not be verified. If you transferred to your bank account, please refresh in 30-60 seconds.');
            }
        } catch (e: any) {
            Alert.alert('Notice', e.message || 'Could not complete verification. Please check your reference.');
        } finally {
            setIsVerifyingManual(false);
        }
    };

    const handlePaystackSuccess = async (response: any) => {
        try {
            setPaystackVisible(false);
            setPaystackAuthUrl('');
            setPaystackRef('');
            setVerifyingPayment(true);
            setVerifyStatusText('Verifying payment with Paystack...');

            const reference = response?.reference || response?.trxref || response?.transaction;
            console.log('[Paystack] Payment client success callback, reference:', reference);

            if (!reference) {
                Alert.alert("Notice", "Payment completed. Please check your wallet balance in a few moments.");
                await fetchWalletData();
                return;
            }

            // Call edge function verify_paystack directly for immediate crediting
            const { data, error } = await supabase.functions.invoke('payment-webhook', {
                body: {
                    action: 'verify_paystack',
                    reference: reference,
                    userId: currentUserId,
                    amount: Number(fundAmount) || 0,
                }
            });

            console.log('[Paystack] Verification invoke result:', data, error);

            if (error) {
                console.error('[Paystack] Verification invoke error:', error);
                Alert.alert(
                    "Processing Payment",
                    "Your payment has been received from your bank. Your wallet will be credited automatically.",
                    [{ text: "OK", onPress: () => fetchWalletData() }]
                );
                return;
            }

            if (data?.success) {
                if (Platform.OS !== 'web') {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
                const creditedAmount = data.amount !== undefined ? Number(data.amount) : (Number(fundAmount) || 0);
                const grossAmt = data.gross_amount !== undefined ? Number(data.gross_amount) : (Number(fundAmount) || 0);
                const feeVal = data.fee !== undefined ? Number(data.fee) : 0;
                const finalBal = data.new_balance !== undefined ? Number(data.new_balance) : (balance + creditedAmount);

                setCardSuccessDetails({
                    amount: creditedAmount,
                    grossAmount: grossAmt,
                    fee: feeVal,
                    newBalance: finalBal,
                    reference: String(data.reference || reference),
                    date: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
                });
                setCardSuccessModalVisible(true);
                setFundAmount('');
                await fetchWalletData();
            } else {
                Alert.alert(
                    "Payment Notice",
                    data?.message || "Payment verification is pending. If your account was debited, your wallet will be credited automatically.",
                    [{ text: "OK", onPress: () => fetchWalletData() }]
                );
            }
        } catch (err: any) {
            console.error('[Paystack] Verification catch error:', err);
            Alert.alert(
                "Payment Notice",
                "Payment received. Your wallet balance will be updated automatically in a few moments.",
                [{ text: "OK", onPress: () => fetchWalletData() }]
            );
            await fetchWalletData();
        } finally {
            setVerifyingPayment(false);
        }
    };

    const [balanceWhole, balanceDecimal] = formatCurrency(balance);

    return (
        <View style={s.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER */}
            <NinFlagshipHeader
                title="My Wallet"
                badge="LIVE SYNC"
                badgeColor="#4ADE80"
                icon="wallet"
                balance={balance}
                onBack={() => router.replace('/(app)/dashboard')}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(bottomY) => {
                    guide.headerBottomRef.current = bottomY;
                }}
                subBar={
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.headerUtilityStrip}>
                        <TouchableOpacity
                            onPress={() => setShowVerifyModal(true)}
                            style={s.headerUtilityPill}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="receipt-outline" size={13} color="#FDE68A" />
                            <Text style={s.headerUtilityText}>Reconcile Ref</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/history')}
                            style={s.headerUtilityPill}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="time-outline" size={13} color="#93C5FD" />
                            <Text style={s.headerUtilityText}>History</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/notifications')}
                            style={s.headerUtilityPill}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="notifications-outline" size={13} color="#FCA5A5" />
                            <Text style={s.headerUtilityText}>Alerts</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/profile')}
                            style={s.headerUtilityPill}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="person-outline" size={13} color="#6EE7B7" />
                            <Text style={s.headerUtilityText}>Profile</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={handleRefresh}
                            style={s.headerUtilityPill}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="reload" size={12.5} color="#E2E8F0" />
                            <Text style={s.headerUtilityText}>Sync</Text>
                        </TouchableOpacity>
                    </ScrollView>
                }
            />

            {/* Scrollable 3D Content Body */}
            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                style={s.scrollBody}
                contentContainerStyle={[s.scrollContentPadding, Platform.OS === 'web' && s.webContainer]}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#0D1B3E" />
                }
            >
                {/* ── 3D FLIPPABLE METALLIC ATM WALLET CARD ── */}
                <Animated.View
                    ref={guide.registerTarget('atmCard')}
                    collapsable={false}
                    onLayout={guide.registerLayoutY('atmCard')}
                    style={[s.atmOuter, guide.getSpotlightAnimStyle('atmCard')]}
                >
                    {/* FRONT FACE: METALLIC NAVY & GOLD ATM CARD */}
                    <Animated.View
                        pointerEvents={atmFlipped ? 'none' : 'auto'}
                        style={[
                            s.atmFace,
                            {
                                opacity: atmFrontOpacity,
                                transform: [{ perspective: 1100 }, { rotateY: atmFrontRotate }],
                            },
                        ]}
                    >
                        <TouchableOpacity activeOpacity={0.95} onPress={handleToggleAtmFlip} style={{ flex: 1 }}>
                            <LinearGradient
                                colors={['#050C1F', '#0F2254', '#1B3880']}
                                style={s.balanceCard}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                            >
                                <View pointerEvents="none" style={s.ambientGlowCircle} />
                                <View pointerEvents="none" style={s.atmOrbBottomLeft} />

                                <View style={s.cardTopRow}>
                                    <View style={s.balanceTitleRow}>
                                        <LinearGradient
                                            colors={['#FDE68A', '#D97706', '#FCD34D']}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 1 }}
                                            style={s.emvChipMini}
                                        />
                                        <Text style={s.balanceTitleText}>AVAILABLE BALANCE</Text>
                                        <TouchableOpacity onPress={() => setShowBalance(!showBalance)} activeOpacity={0.7} style={s.eyeBtn}>
                                            <Ionicons name={showBalance ? "eye-outline" : "eye-off-outline"} size={14} color="#FDE68A" />
                                        </TouchableOpacity>
                                    </View>

                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <View style={s.statusPill}>
                                            <View style={s.statusDot} />
                                            <Text style={s.statusPillText}>Active</Text>
                                        </View>
                                        <View style={s.atmFlipChip}>
                                            <Ionicons name="sync" size={10.5} color="#FDE68A" />
                                            <Text style={s.atmFlipChipTxt}>3D</Text>
                                        </View>
                                    </View>
                                </View>

                                {/* Numeric Balance Display */}
                                <View style={s.balanceAmountRow}>
                                    <Text style={s.currencySymbol}>₦</Text>
                                    {showBalance ? (
                                        <View style={s.balanceValueRow}>
                                            <Text style={s.balanceMainText}>{balanceWhole}</Text>
                                            <Text style={s.balanceDecText}>.{balanceDecimal}</Text>
                                        </View>
                                    ) : (
                                        <Text style={s.balanceMainText}>••••••••</Text>
                                    )}
                                </View>

                                {/* Quick Action Buttons — Fund Wallet & Transfer (NO Withdraw) */}
                                <View style={s.actionButtonsRow}>
                                    <TouchableOpacity
                                        onPress={() => setFundModalVisible(true)}
                                        style={s.fundWalletBtn}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="add-circle" size={16} color="#020617" />
                                        <Text style={s.fundWalletBtnText}>Fund Wallet</Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/transfer')}
                                        style={s.transferGhostBtn}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="paper-plane" size={14} color="#FDE68A" />
                                        <Text style={s.transferGhostBtnText}>Transfer</Text>
                                    </TouchableOpacity>
                                </View>
                            </LinearGradient>
                        </TouchableOpacity>
                    </Animated.View>

                    {/* BACK FACE: LIVE INFLOW/OUTFLOW & AUTOMATED DEPOSIT FEE RULES */}
                    <Animated.View
                        pointerEvents={atmFlipped ? 'auto' : 'none'}
                        style={[
                            s.atmFace,
                            s.atmFaceBack,
                            {
                                opacity: atmBackOpacity,
                                transform: [{ perspective: 1100 }, { rotateY: atmBackRotate }],
                            },
                        ]}
                    >
                        <TouchableOpacity activeOpacity={0.95} onPress={handleToggleAtmFlip} style={{ flex: 1 }}>
                            <LinearGradient
                                colors={['#061A2C', '#0A2E47', '#064E3B']}
                                style={s.atmBackGrad}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                            >
                                <View style={s.cardTopRow}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <Ionicons name="stats-chart" size={13} color="#34D399" />
                                        <Text style={[s.balanceTitleText, { color: '#A7F3D0' }]}>CASHFLOW &amp; DEPOSIT FEES</Text>
                                    </View>
                                    <View style={s.atmFlipChip}>
                                        <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                                        <Text style={[s.atmFlipChipTxt, { color: '#A7F3D0' }]}>Return</Text>
                                    </View>
                                </View>

                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    <View style={s.atmBackStatBox}>
                                        <Text style={s.atmBackStatLbl}>TOTAL INFLOW</Text>
                                        <Text style={[s.atmBackStatVal, { color: '#6EE7B7' }]} numberOfLines={1}>
                                            ₦{totalIn.toLocaleString('en-NG', { minimumFractionDigits: 0 })}
                                        </Text>
                                    </View>
                                    <View style={s.atmBackStatBox}>
                                        <Text style={s.atmBackStatLbl}>TOTAL SPENT</Text>
                                        <Text style={[s.atmBackStatVal, { color: '#FDE68A' }]} numberOfLines={1}>
                                            ₦{totalOut.toLocaleString('en-NG', { minimumFractionDigits: 0 })}
                                        </Text>
                                    </View>
                                </View>

                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={{ color: '#CBD5E1', fontSize: 10, fontWeight: '700' }}>
                                        Fee: &lt;₦{feeThreshold.toLocaleString()} = ₦{feeUnder} • ₦{feeThreshold.toLocaleString()}+ = {feeAbove}%
                                    </Text>
                                    <Text style={{ color: '#4ADE80', fontSize: 9.5, fontWeight: '900' }}>AUTO-CREDIT ⚡</Text>
                                </View>
                            </LinearGradient>
                        </TouchableOpacity>
                    </Animated.View>
                </Animated.View>

                {/* Dynamic Banners */}
                <DynamicBanners placement="wallet" />

                {/* Automated Dedicated Bank Accounts (Dual / Multi Bank Support) */}
                <Animated.View
                    ref={guide.registerTarget('accounts')}
                    collapsable={false}
                    onLayout={guide.registerLayoutY('accounts')}
                    style={[s.sectionBox, guide.getSpotlightAnimStyle('accounts')]}
                >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <Text style={s.sectionHeaderTitle}>
                            Automated Dedicated Bank Account{virtualAccounts.length > 1 ? 's' : ''}
                        </Text>
                        {virtualAccounts.length > 1 && (
                            <View style={[s.instantDepositTag, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                                <Text style={[s.instantDepositText, { color: '#047857' }]}>{virtualAccounts.length} Active Accounts</Text>
                            </View>
                        )}
                    </View>

                    {virtualAccounts.length > 0 ? (
                        <View style={{ gap: 10 }}>
                            {virtualAccounts.map((va, idx) => {
                                const isCopied = copiedAcct === va.account_number;
                                return (
                                <View key={va.id || idx} style={s.virtualBankCard}>
                                    <View style={s.vCardTopRow}>
                                        <View style={s.bankNamePill}>
                                            <Ionicons name="business-outline" size={11} color="#F59E0B" style={{ marginRight: 4 }} />
                                            <Text style={s.bankNameText}>
                                                {va.bank_name} {idx === 0 ? '(Account 1)' : idx === 1 ? '(Account 2)' : ''}
                                            </Text>
                                        </View>

                                        <View style={s.instantDepositTag}>
                                            <View style={s.greenLiveDot} />
                                            <Text style={s.instantDepositText}>Instant Auto-Credit</Text>
                                        </View>
                                    </View>

                                    <View style={s.acctNumRowCompact}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.acctNumLabel}>ACCOUNT NUMBER</Text>
                                            <Text style={s.acctNumTextCompact}>
                                                {va.account_number ? va.account_number.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3') : '•••• •••• ••'}
                                            </Text>
                                            <Text style={s.acctHolderNameSub} numberOfLines={1}>
                                                Holder: {va.account_name || 'ABU MAFHAL SUB'}
                                            </Text>
                                        </View>

                                        <TouchableOpacity
                                            onPress={() => copyToClipboard(va.account_number)}
                                            style={[
                                                s.copyPillBtn,
                                                isCopied && { backgroundColor: 'rgba(16, 185, 129, 0.24)', borderColor: '#34D399' }
                                            ]}
                                            activeOpacity={0.75}
                                        >
                                            <Ionicons
                                                name={isCopied ? "checkmark-circle" : "copy-outline"}
                                                size={12}
                                                color={isCopied ? "#34D399" : "#F59E0B"}
                                                style={{ marginRight: 4 }}
                                            />
                                            <Text style={[s.copyPillBtnText, isCopied && { color: '#6EE7B7' }]}>
                                                {isCopied ? 'Copied!' : 'Copy'}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                                );
                            })}

                            {/* Prompt to unlock 2nd account if user only has 1 account and no BVN yet */}
                            {virtualAccounts.length === 1 && !userBvn && (
                                <TouchableOpacity
                                    onPress={() => router.push('/kyc')}
                                    style={s.bvnUnlockCard}
                                    activeOpacity={0.85}
                                >
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <View style={s.bvnIconBadge}>
                                            <Ionicons name="sparkles" size={14} color="#D97706" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.bvnUnlockTitle}>Unlock 2nd Bank Account (PalmPay / 9PSB)</Text>
                                            <Text style={s.bvnUnlockSub}>
                                                Verify your BVN in KYC to instantly generate your 2nd dedicated account number!
                                            </Text>
                                        </View>
                                        <Ionicons name="chevron-forward" size={16} color="#D97706" />
                                    </View>
                                </TouchableOpacity>
                            )}
                        </View>
                    ) : (
                        <View style={s.noVirtualAcctCard}>
                            <View style={s.noAcctIconBox}>
                                <Ionicons name="shield-checkmark" size={20} color="#64748B" />
                            </View>
                            <Text style={s.noAcctTitle}>Generating Dedicated Virtual Account...</Text>
                            <Text style={s.noAcctSubtitle}>
                                Your dedicated automated funding bank account is being provisioned. Tap below to verify KYC or refresh.
                            </Text>
                            <TouchableOpacity
                                onPress={() => router.push('/kyc')}
                                style={s.verifyKycBtn}
                                activeOpacity={0.85}
                            >
                                <Text style={s.verifyKycBtnText}>Verify Identity (KYC)</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Deposit Fee Structure Callout */}
                    <View style={s.depositFeeBox}>
                        <Ionicons name="information-circle" size={16} color="#D97706" style={{ marginTop: 1 }} />
                        <View style={{ flex: 1 }}>
                            <Text style={s.feeBoxHeader}>Automated Deposit Fee Rule:</Text>
                            <Text style={s.feeBoxText}>
                                • Under <Text style={{ fontWeight: 'bold' }}>₦{feeThreshold.toLocaleString()}</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>₦{feeUnder} fee</Text> | <Text style={{ fontWeight: 'bold' }}>₦{feeThreshold.toLocaleString()}+</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>{feeAbove}% fee</Text>
                            </Text>
                        </View>
                    </View>
                </Animated.View>

                {/* Compact Financial KPI Summary & Recent Activity (Spotlight Target: activity) */}
                <Animated.View
                    ref={guide.registerTarget('activity')}
                    collapsable={false}
                    onLayout={guide.registerLayoutY('activity')}
                    style={guide.getSpotlightAnimStyle('activity')}
                >
                <View style={s.kpiGridRow}>
                    <View style={[s.kpiCard, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                        <View style={[s.kpiIconCircle, { backgroundColor: '#10B981' }]}>
                            <Ionicons name="arrow-down" size={14} color="#FFFFFF" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.kpiLabel}>Total Deposits</Text>
                            <Text style={[s.kpiValue, { color: '#047857' }]} numberOfLines={1}>
                                ₦{totalIn.toLocaleString('en-NG', { minimumFractionDigits: 0 })}
                            </Text>
                        </View>
                    </View>

                    <View style={[s.kpiCard, { backgroundColor: '#FEF2F2', borderColor: '#FECDD3' }]}>
                        <View style={[s.kpiIconCircle, { backgroundColor: '#EF4444' }]}>
                            <Ionicons name="arrow-up" size={14} color="#FFFFFF" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.kpiLabel}>Total Spent</Text>
                            <Text style={[s.kpiValue, { color: '#B91C1C' }]} numberOfLines={1}>
                                ₦{totalOut.toLocaleString('en-NG', { minimumFractionDigits: 0 })}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Recent Transactions Section */}
                <View style={s.sectionBox}>
                    <View style={s.recentHeaderRow}>
                        <Text style={s.sectionHeaderTitle}>Recent Transactions</Text>
                        <TouchableOpacity onPress={() => router.push('/history')} activeOpacity={0.7}>
                            <Text style={s.seeAllLinkText}>See All ›</Text>
                        </TouchableOpacity>
                    </View>

                    {recentTransactions.length > 0 ? (
                        <View style={s.txListCard}>
                            {recentTransactions.map((tx: any, index: number) => {
                                const isDeposit = tx.type === 'deposit';
                                const iconConfig = getTransactionIcon(tx.type);

                                return (
                                    <TouchableOpacity
                                        key={tx.id || index}
                                        onPress={() => router.push('/(app)/history')}
                                        activeOpacity={0.75}
                                        style={[
                                            s.txItemRow,
                                            index === recentTransactions.length - 1 && { borderBottomWidth: 0 },
                                        ]}
                                    >
                                        <View style={s.txLeftCol}>
                                            <View style={[s.txIconCircle, { backgroundColor: iconConfig.bg }]}>
                                                <Ionicons name={iconConfig.name as any} size={15} color={iconConfig.color} />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.txTitleText} numberOfLines={1}>
                                                    {getTransactionLabel(tx)}
                                                </Text>
                                                <Text style={s.txDateText} numberOfLines={1}>
                                                    {formatTxDate(tx.created_at)}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={s.txRightCol}>
                                            <Text style={[s.txAmountText, { color: isDeposit ? '#10B981' : '#0F172A' }]}>
                                                {isDeposit ? '+' : '-'} ₦{parseFloat(tx.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                            </Text>

                                            <View style={[s.txStatusPill, { backgroundColor: tx.status === 'success' ? '#ECFDF5' : tx.status === 'failed' ? '#FEF2F2' : '#FEF3C7' }]}>
                                                <Text style={[s.txStatusPillText, { color: tx.status === 'success' ? '#047857' : tx.status === 'failed' ? '#B91C1C' : '#B45309' }]}>
                                                    {tx.status}
                                                </Text>
                                            </View>
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    ) : (
                        <View style={s.emptyTxBox}>
                            <Ionicons name="receipt-outline" size={24} color="#94A3B8" />
                            <Text style={s.emptyTxTitle}>No Recent Transactions</Text>
                            <Text style={s.emptyTxSub}>Your recent transactions will appear here.</Text>
                        </View>
                    )}
                </View>
                </Animated.View>
            </ScrollView>

            {/* FUND WALLET INTERACTIVE MODAL OVERLAY */}
            <Modal
                visible={fundModalVisible}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setFundModalVisible(false)}
            >
                <View style={s.modalBackdrop}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => setFundModalVisible(false)} activeOpacity={1} />

                    <View style={s.modalSheetContainer}>
                        <View style={s.modalDragBar} />

                        <View style={s.modalHeaderRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Text style={s.modalTitleText}>Fund Wallet</Text>
                                <TouchableOpacity
                                    onPress={() => setShowVerifyModal(true)}
                                    style={s.reconcileMiniBtn}
                                    activeOpacity={0.7}
                                >
                                    <Ionicons name="receipt-outline" size={11} color="#B45309" />
                                    <Text style={s.reconcileMiniBtnText}>Reconcile Ref</Text>
                                </TouchableOpacity>
                            </View>
                            <TouchableOpacity onPress={() => setFundModalVisible(false)} style={s.modalCloseIconBtn}>
                                <Ionicons name="close" size={18} color="#64748B" />
                            </TouchableOpacity>
                        </View>

                        {/* Method Selector Tabs */}
                        <View style={s.modalMethodTabs}>
                            <TouchableOpacity
                                onPress={() => setFundMethod('transfer')}
                                style={[s.modalMethodTab, fundMethod === 'transfer' && s.modalMethodTabActive]}
                            >
                                <Ionicons name="business" size={14} color={fundMethod === 'transfer' ? '#0F172A' : '#64748B'} />
                                <Text style={[s.modalMethodTabText, fundMethod === 'transfer' && s.modalMethodTabTextActive]}>Bank Transfer</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => setFundMethod('card')}
                                style={[s.modalMethodTab, fundMethod === 'card' && s.modalMethodTabActive]}
                            >
                                <Ionicons name="card" size={14} color={fundMethod === 'card' ? '#0F172A' : '#64748B'} />
                                <Text style={[s.modalMethodTabText, fundMethod === 'card' && s.modalMethodTabTextActive]}>Card / Paystack</Text>
                            </TouchableOpacity>
                        </View>

                        {fundMethod === 'transfer' ? (
                            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                                <Text style={s.modalInstructionText}>
                                    Transfer directly to any of your dedicated automated accounts below. Wallet credits instantly!
                                </Text>

                                {virtualAccounts.length > 0 ? (
                                    <View style={{ gap: 12, marginBottom: 12 }}>
                                        {virtualAccounts.map((va, idx) => (
                                            <View key={va.id || idx} style={s.modalBankCard}>
                                                <View style={s.mBankPill}>
                                                    <Text style={s.mBankPillText}>
                                                        {va.bank_name} {idx === 0 ? '(Account 1)' : idx === 1 ? '(Account 2)' : ''}
                                                    </Text>
                                                </View>

                                                <View style={{ marginBottom: 10 }}>
                                                    <Text style={s.mLabelText}>ACCOUNT NUMBER</Text>
                                                    <View style={s.mNumRow}>
                                                        <Text style={s.mNumText}>
                                                            {va.account_number ? va.account_number.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3') : '•••• •••• ••'}
                                                        </Text>
                                                        <TouchableOpacity onPress={() => copyToClipboard(va.account_number)} style={s.mCopyBtn}>
                                                            <Ionicons name="copy-outline" size={15} color="#F59E0B" />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>

                                                <View>
                                                    <Text style={s.mLabelText}>ACCOUNT NAME</Text>
                                                    <Text style={s.mNameText}>{va.account_name || 'ABU MAFHAL SUB'}</Text>
                                                </View>
                                            </View>
                                        ))}
                                    </View>
                                ) : virtualAccount ? (
                                    <View style={s.modalBankCard}>
                                        <View style={s.mBankPill}>
                                            <Text style={s.mBankPillText}>{virtualAccount.bank_name}</Text>
                                        </View>

                                        <View style={{ marginBottom: 10 }}>
                                            <Text style={s.mLabelText}>ACCOUNT NUMBER</Text>
                                            <View style={s.mNumRow}>
                                                <Text style={s.mNumText}>
                                                    {virtualAccount.account_number.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3')}
                                                </Text>
                                                <TouchableOpacity onPress={() => copyToClipboard(virtualAccount.account_number)} style={s.mCopyBtn}>
                                                    <Ionicons name="copy-outline" size={15} color="#F59E0B" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>

                                        <View>
                                            <Text style={s.mLabelText}>ACCOUNT NAME</Text>
                                            <Text style={s.mNameText}>{virtualAccount.account_name}</Text>
                                        </View>
                                    </View>
                                ) : (
                                    <View style={s.modalNoAcctBox}>
                                        <Text style={s.modalNoAcctTitle}>Generating Dedicated Account...</Text>
                                        <Text style={s.modalNoAcctSub}>Please complete your identity verification to generate a bank account.</Text>
                                    </View>
                                )}

                                <View style={s.depositFeeBox}>
                                    <Ionicons name="information-circle" size={16} color="#D97706" style={{ marginTop: 1 }} />
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.feeBoxHeader}>Automated Deposit Fee Rule:</Text>
                                        <Text style={s.feeBoxText}>
                                            • Under <Text style={{ fontWeight: 'bold' }}>₦{feeThreshold.toLocaleString()}</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>₦{feeUnder} fee</Text> | <Text style={{ fontWeight: 'bold' }}>₦{feeThreshold.toLocaleString()}+</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>{feeAbove}% fee</Text>
                                        </Text>
                                    </View>
                                </View>

                            </ScrollView>
                        ) : (
                            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
                                {/* Channel & Gateway Trust Banner */}
                                <View style={s.cardTrustBanner}>
                                    <View style={s.cardTrustLeft}>
                                        <View style={s.paystackLogoBadge}>
                                            <Ionicons name="card" size={13} color="#00C3F7" />
                                            <Text style={s.paystackLogoBadgeTxt}>PAYSTACK CHECKOUT</Text>
                                        </View>
                                        <Text style={s.cardTrustSub}>Automated Realtime Funding</Text>
                                    </View>
                                    <View style={s.cardChannelPillsRow}>
                                        <View style={s.channelPill}>
                                            <Text style={s.channelPillTxt}>Mastercard</Text>
                                        </View>
                                        <View style={s.channelPill}>
                                            <Text style={s.channelPillTxt}>Visa</Text>
                                        </View>
                                        <View style={s.channelPill}>
                                            <Text style={s.channelPillTxt}>Verve</Text>
                                        </View>
                                    </View>
                                </View>

                                {/* Modernized Clean Amount Card */}
                                <View style={s.modernAmountCardElevated}>
                                    <View style={s.modernAmountCardTop}>
                                        <Text style={s.modernFieldHeaderSmall}>ENTER RECHARGE AMOUNT</Text>
                                        <View style={s.minDepositBadge}>
                                            <Text style={s.minDepositTag}>Min ₦100</Text>
                                        </View>
                                    </View>
                                    <View style={s.modernAmountInputRow}>
                                        <View style={s.modernCurrencyPill}>
                                            <Text style={s.modernCurrencyPillTxt}>₦</Text>
                                        </View>
                                        <TextInput
                                            value={fundAmount}
                                            onChangeText={setFundAmount}
                                            keyboardType="numeric"
                                            placeholder="5000"
                                            placeholderTextColor="#94A3B8"
                                            style={s.modernAmountLargeInput}
                                        />
                                        {fundAmount.length > 0 && (
                                            <TouchableOpacity onPress={() => setFundAmount('')} style={s.clearInputBtn} activeOpacity={0.7}>
                                                <Ionicons name="close-circle" size={18} color="#94A3B8" />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </View>

                                {/* Quick Amount Preset Chips */}
                                <View style={s.modernPresetContainer}>
                                    <Text style={s.modernPresetHeader}>SELECT QUICK AMOUNT</Text>
                                    <View style={s.modernPresetGrid}>
                                        {['1000', '2500', '5000', '10000', '25000', '50000'].map(val => (
                                            <TouchableOpacity
                                                key={val}
                                                style={[s.modernPresetChip, fundAmount === val && s.modernPresetChipActive]}
                                                onPress={() => setFundAmount(val)}
                                                activeOpacity={0.75}
                                            >
                                                <Text style={[s.modernPresetChipTxt, fundAmount === val && s.modernPresetChipTxtActive]}>
                                                    ₦{Number(val).toLocaleString()}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>

                                {/* Realtime Financial Summary Breakdown */}
                                {parseFloat(fundAmount) > 0 && (
                                    <View style={s.modernSettlementCard}>
                                        <View style={s.settlementCardHeader}>
                                            <Ionicons name="receipt-outline" size={12} color="#0F172A" />
                                            <Text style={s.settlementCardTitle}>Deposit Breakdown</Text>
                                        </View>
                                        <View style={s.settlementRow}>
                                            <Text style={s.settlementLabel}>Gross Deposit:</Text>
                                            <Text style={s.settlementValue}>₦{parseFloat(fundAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                                        </View>
                                        <View style={s.settlementRow}>
                                            <Text style={s.settlementLabel}>
                                                Processing Fee ({parseFloat(fundAmount) < feeThreshold ? `Fixed ₦${feeUnder}` : `${feeAbove}%`}):
                                            </Text>
                                            <Text style={s.settlementFeeVal}>
                                                -₦{(parseFloat(fundAmount) < feeThreshold ? feeUnder : parseFloat(fundAmount) * (feeAbove / 100)).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                            </Text>
                                        </View>
                                        <View style={s.settlementDivider} />
                                        <View style={s.settlementNetRow}>
                                            <View>
                                                <Text style={s.settlementNetLabel}>Net Amount to Wallet:</Text>
                                                <Text style={s.settlementSpeedTag}>⚡ Instant Automated Credit</Text>
                                            </View>
                                            <Text style={s.settlementNetValue}>
                                                ₦{Math.max(0, parseFloat(fundAmount) - (parseFloat(fundAmount) < feeThreshold ? feeUnder : parseFloat(fundAmount) * (feeAbove / 100))).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                            </Text>
                                        </View>
                                    </View>
                                )}

                                {/* Security Trust Footnote */}
                                <View style={s.cardSecuritySealRow}>
                                    <Ionicons name="shield-checkmark" size={13} color="#10B981" />
                                    <Text style={s.cardSecuritySealTxt}>256-Bit SSL Encrypted • Card details are never stored</Text>
                                </View>

                                {/* Executive Action Button */}
                                <TouchableOpacity
                                    onPress={async () => {
                                        const numAmt = parseFloat(fundAmount);
                                        if (!fundAmount || isNaN(numAmt) || numAmt < 100) {
                                            Alert.alert("Invalid Amount", "Please enter an amount of at least ₦100.");
                                            return;
                                        }

                                        setIsInitializingPaystack(true);
                                        try {
                                            // 1. Try server-side standard checkout initialization (most reliable on mobile & Play Store)
                                            const { data: initRes, error: initErr } = await supabase.functions.invoke('payment-webhook', {
                                                body: {
                                                    action: 'initialize_paystack',
                                                    amount: numAmt,
                                                    email: userEmail || 'customer@abumafhal.com.ng',
                                                    userId: currentUserId
                                                }
                                            });

                                            if (!initErr && initRes?.success && initRes?.authorization_url) {
                                                setPaystackAuthUrl(initRes.authorization_url);
                                                setPaystackRef(initRes.reference || '');
                                                setFundModalVisible(false);
                                                setPaystackVisible(true);
                                                return;
                                            }

                                            // 2. Fallback to inline popup if standard checkout had an issue but public key exists
                                            if (paystackKey) {
                                                setPaystackAuthUrl('');
                                                setPaystackRef('');
                                                setFundModalVisible(false);
                                                setPaystackVisible(true);
                                                return;
                                            }

                                            // 3. Fallback: attempt to fetch public key if not yet loaded
                                            const { data: edgeRes } = await supabase.functions.invoke('payment-webhook', {
                                                body: { action: 'get_paystack_public_key' }
                                            });
                                            if (edgeRes?.publicKey && edgeRes.publicKey.length > 10) {
                                                setPaystackKey(edgeRes.publicKey.trim());
                                                setPaystackAuthUrl('');
                                                setPaystackRef('');
                                                setFundModalVisible(false);
                                                setPaystackVisible(true);
                                                return;
                                            }

                                            const errorMsg = initRes?.error || "Paystack card payment gateway is currently unavailable. Please try again shortly or use direct bank transfer.";
                                            Alert.alert("Payment Gateway Notice", errorMsg);
                                        } catch (e: any) {
                                            console.error('[Wallet] Paystack initialization error:', e);
                                            Alert.alert("Connection Error", "Could not connect to payment gateway. Please check your internet connection and try again.");
                                        } finally {
                                            setIsInitializingPaystack(false);
                                        }
                                    }}
                                    style={[s.modernPayBtn, isInitializingPaystack && { opacity: 0.8 }]}
                                    activeOpacity={0.85}
                                    disabled={isInitializingPaystack}
                                >
                                    {isInitializingPaystack ? (
                                        <View style={s.modernPayBtnContent}>
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                            <Text style={s.modernPayBtnText}>Opening Secure Gateway...</Text>
                                        </View>
                                    ) : (
                                        <View style={s.modernPayBtnContent}>
                                            <Ionicons name="lock-closed" size={14} color="#FFFFFF" />
                                            <Text style={s.modernPayBtnText}>
                                                Pay with Card • ₦{fundAmount ? Number(fundAmount).toLocaleString() : '0.00'}
                                            </Text>
                                        </View>
                                    )}
                                </TouchableOpacity>
                            </ScrollView>
                        )}
                    </View>
                </View>
            </Modal>

            
            {/* MANUAL REFERENCE VERIFICATION MODAL */}
            <Modal
                visible={showVerifyModal}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setShowVerifyModal(false)}
            >
                <View style={s.modalOverlayDim}>
                    <View style={[s.modalCard, { maxHeight: 380 }]}>
                        <View style={s.modalDragBar} />
                        <View style={s.modalHeaderFlex}>
                            <View>
                                <Text style={s.modalTitleText}>Verify Reference</Text>
                                <Text style={s.modalSubText}>Reconcile un-credited payment or bank transfer</Text>
                            </View>
                            <TouchableOpacity onPress={() => setShowVerifyModal(false)} style={s.modalCloseCircle}>
                                <Ionicons name="close" size={16} color="#64748B" />
                            </TouchableOpacity>
                        </View>

                        <Text style={s.modernFieldHeader}>TRANSACTION REFERENCE</Text>
                        <View style={s.modernAmountCard}>
                            <TextInput
                                value={manualRefInput}
                                onChangeText={setManualRefInput}
                                placeholder="e.g. PAY_... or FLW-..."
                                placeholderTextColor="#94A3B8"
                                style={[s.modernAmountInput, { fontSize: 15 }]}
                                autoCapitalize="none"
                            />
                        </View>

                        <TouchableOpacity
                            onPress={handleManualVerify}
                            disabled={isVerifyingManual}
                            style={[s.submitPayBtn, isVerifyingManual && { opacity: 0.7 }]}
                            activeOpacity={0.85}
                        >
                            {isVerifyingManual ? (
                                <ActivityIndicator color="#020617" />
                            ) : (
                                <Text style={s.submitPayBtnText}>Verify & Credit Balance</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Paystack Modal Handler */}
            {paystackVisible && (paystackAuthUrl || paystackKey) && (
                <PaystackPayment
                    visible={paystackVisible}
                    amount={Number(fundAmount)}
                    email={userEmail || 'customer@abumafhal.com.ng'}
                    userId={currentUserId}
                    publicKey={paystackKey}
                    authorizationUrl={paystackAuthUrl}
                    reference={paystackRef}
                    onSuccess={handlePaystackSuccess}
                    onCancel={() => {
                        setPaystackVisible(false);
                        setPaystackAuthUrl('');
                        setPaystackRef('');
                        Alert.alert("Payment Cancelled", "You cancelled the payment. Your account was not charged.");
                    }}
                    onClose={() => {
                        setPaystackVisible(false);
                        setPaystackAuthUrl('');
                        setPaystackRef('');
                    }}
                />
            )}

            {/* Payment Verifying Loading Modal */}
            <Modal
                visible={verifyingPayment}
                transparent={true}
                animationType="fade"
            >
                <View style={s.verifyModalBackdrop}>
                    <View style={s.verifyModalCard}>
                        <View style={s.verifyIconCircle}>
                            <ActivityIndicator size="large" color="#F59E0B" />
                        </View>
                        <Text style={s.verifyTitle}>Verifying Payment...</Text>
                        <Text style={s.verifySub}>
                            {verifyStatusText || 'Verifying your payment with Paystack and crediting your wallet instantly...'}
                        </Text>
                        <View style={s.verifyWarningBadge}>
                            <Ionicons name="shield-checkmark" size={15} color="#10B981" />
                            <Text style={s.verifyWarningText}>Please do not close the app while verification is in progress</Text>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── HIGH DEFINITION CARD SUCCESS RECEIPT MODAL ───────── */}
            <Modal
                visible={cardSuccessModalVisible}
                animationType="fade"
                transparent={true}
                onRequestClose={() => setCardSuccessModalVisible(false)}
            >
                <View style={s.verifyModalBackdrop}>
                    <View style={[s.verifyModalCard, { maxWidth: 360, padding: 22, backgroundColor: '#FFFFFF', borderColor: '#10B981', borderWidth: 2 }]}>
                        {/* Success Icon Circle */}
                        <View style={{
                            width: 68,
                            height: 68,
                            borderRadius: 34,
                            backgroundColor: 'rgba(16, 185, 129, 0.12)',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 12,
                            borderWidth: 2,
                            borderColor: '#10B981'
                        }}>
                            <Ionicons name="checkmark-circle" size={44} color="#10B981" />
                        </View>

                        {/* Title & Badge */}
                        <Text style={{ fontSize: 18, fontWeight: '900', color: '#0F172A', textAlign: 'center' }}>
                            Wallet Credited Successfully! 🎉
                        </Text>
                        <View style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            backgroundColor: 'rgba(16, 185, 129, 0.1)',
                            paddingHorizontal: 10,
                            paddingVertical: 3,
                            borderRadius: 12,
                            marginTop: 6,
                            marginBottom: 12
                        }}>
                            <Ionicons name="shield-checkmark" size={13} color="#10B981" />
                            <Text style={{ color: '#10B981', fontSize: 10.5, fontWeight: '800' }}>
                                Payment Verified
                            </Text>
                        </View>

                        {/* Amount Banner */}
                        <View style={{
                            width: '100%',
                            backgroundColor: '#F8FAFC',
                            borderRadius: 14,
                            padding: 12,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            alignItems: 'center',
                            marginBottom: 12
                        }}>
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                Net Amount Credited
                            </Text>
                            <Text style={{ fontSize: 24, fontWeight: '900', color: '#10B981', marginTop: 2 }}>
                                ₦{Number(cardSuccessDetails?.amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </Text>
                        </View>

                        {/* Transaction Receipt Breakdown Table */}
                        <View style={{ width: '100%', backgroundColor: '#F8FAFC', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14 }}>
                            {cardSuccessDetails?.grossAmount && cardSuccessDetails.grossAmount > (cardSuccessDetails.amount || 0) && (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                    <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>Total Amount Paid:</Text>
                                    <Text style={{ fontSize: 10.5, color: '#0F172A', fontWeight: '800' }}>₦{Number(cardSuccessDetails.grossAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                                </View>
                            )}
                            {cardSuccessDetails?.fee !== undefined && cardSuccessDetails.fee > 0 && (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                    <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>Deposit Fee:</Text>
                                    <Text style={{ fontSize: 10.5, color: '#EF4444', fontWeight: '800' }}>-₦{Number(cardSuccessDetails.fee).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                                </View>
                            )}
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>New Wallet Balance:</Text>
                                <Text style={{ fontSize: 10.5, color: '#0F172A', fontWeight: '800' }}>₦{Number(cardSuccessDetails?.newBalance || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>Transaction Reference:</Text>
                                <Text style={{ fontSize: 10, color: '#0F172A', fontWeight: '700' }} numberOfLines={1}>{cardSuccessDetails?.reference || 'N/A'}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '600' }}>Date:</Text>
                                <Text style={{ fontSize: 10, color: '#0F172A', fontWeight: '700' }}>{cardSuccessDetails?.date || new Date().toLocaleDateString()}</Text>
                            </View>
                        </View>

                        {/* Action Buttons */}
                        <TouchableOpacity
                            onPress={() => setCardSuccessModalVisible(false)}
                            style={{
                                width: '100%',
                                height: 42,
                                backgroundColor: '#10B981',
                                borderRadius: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                marginBottom: 6
                            }}
                            activeOpacity={0.85}
                        >
                            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '900' }}>Done</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => {
                                setCardSuccessModalVisible(false);
                                router.push('/(app)/history');
                            }}
                            style={{ paddingVertical: 6 }}
                        >
                            <Text style={{ color: '#64748B', fontSize: 11, fontWeight: '700' }}>View Transaction History</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ── */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8FAFC',
    },
    topGoldLine: {
        height: 2.5,
        backgroundColor: '#F59E0B',
    },
    headerContainer: {
        paddingTop: Platform.OS === 'android' ? 32 : 42,
        paddingBottom: 24,
        paddingHorizontal: 16,
        borderBottomLeftRadius: 22,
        borderBottomRightRadius: 22,
        borderBottomWidth: 1,
        borderColor: 'rgba(245, 158, 11, 0.3)',
    },
    headerNavRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    brandCol: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    headerLogo: {
        width: 24,
        height: 24,
    },
    brandTitle: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    brandSub: {
        color: '#F59E0B',
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 0.8,
    },
    headerIconsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    iconBadgeBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        borderColor: 'rgba(255, 255, 255, 0.15)',
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
    },
    badgeDot: {
        position: 'absolute',
        top: 5,
        right: 5,
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#F59E0B',
    },
    screenTitle: {
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: '900',
        letterSpacing: -0.3,
    },
    balanceCardWrapper: {
        paddingHorizontal: 16,
        marginTop: -18,
        marginBottom: 12,
        shadowColor: '#020617',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 12,
        elevation: 6,
        zIndex: 30,
    },
    headerUtilityStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingVertical: 2,
    },
    headerUtilityPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.11)',
        paddingHorizontal: 10,
        paddingVertical: 5.5,
        borderRadius: 11,
        borderWidth: 1,
        borderBottomWidth: 2,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    headerUtilityText: {
        color: '#F8FAFC',
        fontSize: 10.5,
        fontWeight: '800',
    },
    webContainer: {
        alignSelf: 'center',
        width: '100%',
        maxWidth: 680,
    },
    atmOuter: {
        height: 178,
        marginTop: 12,
        marginBottom: 14,
        position: 'relative',
    },
    atmFace: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backfaceVisibility: 'hidden',
    },
    atmFaceBack: {
        zIndex: 2,
    },
    balanceCard: {
        flex: 1,
        borderRadius: 22,
        padding: 16,
        borderColor: 'rgba(245, 166, 35, 0.56)',
        borderWidth: 1.5,
        borderBottomWidth: 4,
        position: 'relative',
        overflow: 'hidden',
        justifyContent: 'space-between',
        shadowColor: '#050C1F',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.24,
        shadowRadius: 14,
        elevation: 8,
    },
    atmBackGrad: {
        flex: 1,
        borderRadius: 22,
        padding: 16,
        borderColor: 'rgba(52, 211, 153, 0.52)',
        borderWidth: 1.5,
        borderBottomWidth: 4,
        position: 'relative',
        overflow: 'hidden',
        justifyContent: 'space-between',
        shadowColor: '#061A2C',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.24,
        shadowRadius: 14,
        elevation: 8,
    },
    atmOrbBottomLeft: {
        position: 'absolute',
        left: -28,
        bottom: -36,
        width: 96,
        height: 96,
        borderRadius: 48,
        backgroundColor: 'rgba(16, 185, 129, 0.11)',
    },
    emvChipMini: {
        width: 24,
        height: 17,
        borderRadius: 4,
        borderWidth: 0.8,
        borderColor: 'rgba(255, 255, 255, 0.45)',
    },
    atmFlipChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: 'rgba(245, 166, 35, 0.18)',
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    atmFlipChipTxt: {
        color: '#FDE68A',
        fontSize: 9,
        fontWeight: '900',
    },
    atmBackStatBox: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
        borderRadius: 12,
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    atmBackStatLbl: {
        color: '#94A3B8',
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    atmBackStatVal: {
        fontSize: 15,
        fontWeight: '900',
        marginTop: 2,
    },
    transferGhostBtn: {
        flex: 0.85,
        height: 40,
        borderRadius: 13,
        backgroundColor: 'rgba(255, 255, 255, 0.10)',
        borderColor: 'rgba(245, 166, 35, 0.45)',
        borderWidth: 1,
        borderBottomWidth: 3,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    transferGhostBtnText: {
        color: '#FDE68A',
        fontSize: 12,
        fontWeight: '900',
    },
    ambientGlowCircle: {
        position: 'absolute',
        top: -40,
        right: -40,
        width: 120,
        height: 120,
        borderRadius: 60,
        backgroundColor: 'rgba(245, 158, 11, 0.08)',
    },
    cardTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    balanceTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    goldCoinBadge: {
        width: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        borderColor: '#F59E0B',
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    goldCoinBadgeText: {
        color: '#F59E0B',
        fontSize: 9,
        fontWeight: '900',
    },
    balanceTitleText: {
        color: 'rgba(255, 255, 255, 0.7)',
        fontSize: 9,
        fontWeight: '800',
        letterSpacing: 0.6,
    },
    eyeBtn: {
        padding: 2,
    },
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.15)',
        borderColor: 'rgba(16, 185, 129, 0.35)',
        borderWidth: 1,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 10,
    },
    statusDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: '#10B981',
    },
    statusPillText: {
        color: '#10B981',
        fontSize: 8.5,
        fontWeight: '800',
    },
    balanceAmountRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        marginBottom: 12,
    },
    currencySymbol: {
        color: '#F59E0B',
        fontSize: 18,
        fontWeight: '900',
        marginRight: 3,
    },
    balanceValueRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
    },
    balanceMainText: {
        color: '#FFFFFF',
        fontSize: 24,
        fontWeight: '900',
        letterSpacing: -0.4,
    },
    balanceDecText: {
        color: 'rgba(255, 255, 255, 0.8)',
        fontSize: 15,
        fontWeight: '800',
    },
    actionButtonsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    fundWalletBtn: {
        flex: 1.25,
        height: 40,
        borderRadius: 13,
        backgroundColor: '#F59E0B',
        borderBottomWidth: 3.5,
        borderBottomColor: '#B45309',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        shadowColor: '#F59E0B',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
        elevation: 3,
    },
    fundWalletBtnText: {
        color: '#020617',
        fontSize: 12,
        fontWeight: '900',
    },
    withdrawBtn: {
        flex: 1,
        height: 38,
        borderRadius: 11,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        borderColor: 'rgba(255, 255, 255, 0.18)',
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    withdrawBtnText: {
        color: '#FFFFFF',
        fontSize: 11.5,
        fontWeight: '800',
    },
    scrollBody: {
        flex: 1,
    },
    scrollContentPadding: {
        paddingHorizontal: 16,
        paddingBottom: 120,
    },
    sectionBox: {
        marginBottom: 14,
    },
    sectionHeaderTitle: {
        color: '#0F172A',
        fontSize: 13,
        fontWeight: '900',
        marginBottom: 8,
        letterSpacing: -0.2,
    },
    virtualBankCard: {
        backgroundColor: '#0B1736',
        borderRadius: 20,
        padding: 14,
        borderWidth: 1.2,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.48)',
        shadowColor: '#050C1F',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.14,
        shadowRadius: 10,
        elevation: 4,
    },
    vCardTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    bankNamePill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(245, 158, 11, 0.15)',
        borderColor: 'rgba(245, 158, 11, 0.35)',
        borderWidth: 1,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
    },
    bankNameText: {
        color: '#F59E0B',
        fontSize: 9.5,
        fontWeight: '900',
        letterSpacing: 0.5,
        textTransform: 'uppercase',
    },
    instantDepositTag: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
    },
    greenLiveDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: '#10B981',
    },
    instantDepositText: {
        color: '#10B981',
        fontSize: 8.5,
        fontWeight: '800',
    },
    acctNumRowCompact: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
        padding: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
    },
    acctNumLabel: {
        color: '#94A3B8',
        fontSize: 8,
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 1,
    },
    acctNumTextCompact: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '900',
        letterSpacing: 0.8,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    acctHolderNameSub: {
        color: '#94A3B8',
        fontSize: 9.5,
        fontWeight: '700',
        marginTop: 2,
    },
    copyPillBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        borderColor: 'rgba(245, 158, 11, 0.4)',
        borderWidth: 1,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    copyPillBtnText: {
        color: '#F59E0B',
        fontSize: 10,
        fontWeight: '900',
    },

    bvnUnlockCard: {
        backgroundColor: '#FFFBEB',
        borderColor: '#FDE68A',
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        marginTop: 4,
    },
    bvnIconBadge: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#FEF3C7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    bvnUnlockTitle: {
        fontSize: 12,
        fontWeight: '800',
        color: '#B45309',
    },
    bvnUnlockSub: {
        fontSize: 10,
        color: '#92400E',
        marginTop: 1,
        lineHeight: 14,
    },

    noVirtualAcctCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 16,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderStyle: 'dashed',
        alignItems: 'center',
    },
    noAcctIconBox: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    noAcctTitle: {
        color: '#0F172A',
        fontSize: 12.5,
        fontWeight: '800',
        marginBottom: 2,
    },
    noAcctSubtitle: {
        color: '#64748B',
        fontSize: 10.5,
        textAlign: 'center',
        marginBottom: 10,
        lineHeight: 15,
    },
    verifyKycBtn: {
        backgroundColor: '#0F172A',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 10,
    },
    verifyKycBtnText: {
        color: '#FFFFFF',
        fontSize: 10.5,
        fontWeight: '800',
    },
    depositFeeBox: {
        backgroundColor: '#FEF3C7',
        borderColor: '#FDE68A',
        borderWidth: 1,
        borderRadius: 12,
        padding: 10,
        marginTop: 8,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
    },
    feeBoxHeader: {
        color: '#B45309',
        fontSize: 10.5,
        fontWeight: '800',
        marginBottom: 1,
    },
    feeBoxText: {
        color: '#92400E',
        fontSize: 10.5,
        lineHeight: 15,
    },
    kpiGridRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 12,
    },
    kpiCard: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderBottomWidth: 4,
    },
    kpiIconCircle: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    kpiLabel: {
        color: '#64748B',
        fontSize: 8.5,
        fontWeight: '700',
        textTransform: 'uppercase',
    },
    kpiValue: {
        fontSize: 12,
        fontWeight: '900',
        marginTop: 0.5,
    },
    recentHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    seeAllLinkText: {
        color: '#F59E0B',
        fontSize: 11,
        fontWeight: '800',
    },
    txListCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 6,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: '#CBD5E1',
        shadowColor: '#0D1B3E',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
        elevation: 2,
    },
    txItemRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    txLeftCol: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        gap: 8,
    },
    txIconCircle: {
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
    },
    txTitleText: {
        color: '#0F172A',
        fontSize: 11.5,
        fontWeight: '800',
    },
    txDateText: {
        color: '#94A3B8',
        fontSize: 9.5,
        fontWeight: '600',
        marginTop: 1,
    },
    txRightCol: {
        alignItems: 'flex-end',
    },
    txAmountText: {
        fontSize: 11.5,
        fontWeight: '900',
    },
    txStatusPill: {
        paddingHorizontal: 5,
        paddingVertical: 1.5,
        borderRadius: 5,
        marginTop: 1.5,
    },
    txStatusPillText: {
        fontSize: 8,
        fontWeight: '800',
        textTransform: 'uppercase',
    },
    emptyTxBox: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 22,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: '#CBD5E1',
    },
    emptyTxTitle: {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '800',
        marginTop: 4,
    },
    emptyTxSub: {
        color: '#94A3B8',
        fontSize: 10.5,
        marginTop: 1,
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(2, 6, 23, 0.65)',
        justifyContent: 'flex-end',
    },
    modalSheetContainer: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        padding: 16,
        borderTopWidth: 2.5,
        borderColor: '#F59E0B',
        maxHeight: '80%',
    },
    modalDragBar: {
        width: 36,
        height: 4,
        backgroundColor: '#CBD5E1',
        borderRadius: 2,
        alignSelf: 'center',
        marginBottom: 12,
    },
    modalHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    modalTitleText: {
        color: '#0F172A',
        fontSize: 16,
        fontWeight: '900',
    },
    modalCloseIconBtn: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalMethodTabs: {
        flexDirection: 'row',
        backgroundColor: '#F1F5F9',
        padding: 3,
        borderRadius: 12,
        marginBottom: 12,
        gap: 4,
    },
    modalMethodTab: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 8,
        borderRadius: 9,
    },
    modalMethodTabActive: {
        backgroundColor: '#FFFFFF',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
        elevation: 1,
    },
    modalMethodTabText: {
        color: '#64748B',
        fontSize: 11,
        fontWeight: '700',
    },
    modalMethodTabTextActive: {
        color: '#0F172A',
        fontWeight: '900',
    },
    modalInstructionText: {
        color: '#64748B',
        fontSize: 10.5,
        lineHeight: 15,
        marginBottom: 12,
        textAlign: 'center',
    },
    modalBankCard: {
        backgroundColor: '#0F172A',
        borderRadius: 14,
        padding: 12,
        marginBottom: 12,
    },
    mBankPill: {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        alignSelf: 'flex-start',
        paddingHorizontal: 7,
        paddingVertical: 2.5,
        borderRadius: 6,
        marginBottom: 8,
    },
    mBankPillText: {
        color: '#F59E0B',
        fontSize: 8.5,
        fontWeight: '900',
    },
    mLabelText: {
        color: '#94A3B8',
        fontSize: 8,
        fontWeight: '700',
        textTransform: 'uppercase',
    },
    mNumRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    mNumText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '900',
        letterSpacing: 0.8,
    },
    mCopyBtn: {
        padding: 3,
    },
    mNameText: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '800',
    },
    modalNoAcctBox: {
        padding: 16,
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        alignItems: 'center',
        marginBottom: 12,
    },
    modalNoAcctTitle: {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '800',
    },
    modalNoAcctSub: {
        color: '#64748B',
        fontSize: 10,
        textAlign: 'center',
        marginTop: 2,
    },
    
    fundWalletBtnFull: {
        flex: 1,
        height: 44,
        borderRadius: 13,
        backgroundColor: '#F59E0B',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        shadowColor: '#F59E0B',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 4,
    },
    fundWalletBtnFullText: {
        color: '#020617',
        fontSize: 13,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    modernFieldHeader: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#64748B',
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        marginBottom: 6,
    },
    modernAmountCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12,
    },
    modernCurrencyTag: {
        backgroundColor: '#FEF3C7',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        marginRight: 10,
        borderWidth: 1,
        borderColor: '#FDE68A',
    },
    modernCurrencyTagText: {
        color: '#B45309',
        fontSize: 11,
        fontWeight: '900',
    },
    modernAmountInput: {
        flex: 1,
        fontSize: 20,
        fontWeight: '900',
        color: '#0F172A',
        padding: 0,
    },
    modernPresetHeader: {
        fontSize: 9,
        fontWeight: '800',
        color: '#94A3B8',
        letterSpacing: 0.5,
        textTransform: 'uppercase',
        marginBottom: 6,
    },
    modernPresetGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: 12,
    },
    modernPresetChip: {
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: 8,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    modernPresetChipActive: {
        backgroundColor: '#FFFBEB',
        borderColor: '#F59E0B',
    },
    modernPresetChipTxt: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#64748B',
    },
    modernPresetChipTxtActive: {
        color: '#D97706',
        fontWeight: '900',
    },

    amountInputContainer: {
        backgroundColor: '#F8FAFC',
        borderColor: '#CBD5E1',
        borderWidth: 1,
        borderRadius: 14,
        padding: 12,
        marginBottom: 12,
    },
    amountInputHeader: {
        color: '#64748B',
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 0.8,
        marginBottom: 4,
    },
    amountInputFlexRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    currencyPrefix: {
        color: '#0F172A',
        fontSize: 18,
        fontWeight: '900',
        marginRight: 3,
    },
    amountInputField: {
        flex: 1,
        color: '#0F172A',
        fontSize: 18,
        fontWeight: '900',
    },
    liveCalcCard: {
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        padding: 10,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 14,
    },
    liveCalcRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 3,
    },
    liveCalcLabel: {
        color: '#64748B',
        fontSize: 10.5,
        fontWeight: '600',
    },
    liveCalcVal: {
        color: '#0F172A',
        fontSize: 10.5,
        fontWeight: '700',
    },
    liveCalcDivider: {
        height: 1,
        backgroundColor: '#E2E8F0',
        marginVertical: 3,
    },
    liveCalcNetLabel: {
        color: '#0F172A',
        fontSize: 11,
        fontWeight: '800',
    },
    liveCalcNetVal: {
        color: '#10B981',
        fontSize: 11,
        fontWeight: '900',
    },
    submitPayBtn: {
        backgroundColor: '#0F172A',
        borderColor: '#F59E0B',
        borderWidth: 1.2,
        height: 42,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitPayBtnText: {
        color: '#F59E0B',
        fontSize: 11.5,
        fontWeight: '900',
        textTransform: 'uppercase',
    },
    reconcileMiniBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3.5,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 12,
        backgroundColor: '#FEF3C7',
        borderWidth: 1,
        borderColor: '#FDE68A',
    },
    reconcileMiniBtnText: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#B45309',
    },
    cardTrustBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 9,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    cardTrustLeft: {
        flexDirection: 'column',
    },
    paystackLogoBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    paystackLogoBadgeTxt: {
        fontSize: 10.5,
        fontWeight: '900',
        color: '#0F172A',
        letterSpacing: 0.6,
    },
    cardTrustSub: {
        fontSize: 9,
        color: '#64748B',
        fontWeight: '600',
        marginTop: 1,
    },
    cardChannelPillsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    channelPill: {
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 6,
        paddingVertical: 2.5,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    channelPillTxt: {
        fontSize: 8.5,
        fontWeight: '800',
        color: '#475569',
    },
    modernAmountCardElevated: {
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#F59E0B',
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginBottom: 12,
        shadowColor: '#F59E0B',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 2,
    },
    modernAmountCardTop: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    modernFieldHeaderSmall: {
        fontSize: 9,
        fontWeight: '800',
        color: '#64748B',
        letterSpacing: 0.6,
    },
    minDepositBadge: {
        backgroundColor: '#ECFDF5',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: '#A7F3D0',
    },
    minDepositTag: {
        fontSize: 9,
        fontWeight: '700',
        color: '#059669',
    },
    modernAmountInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    modernCurrencyPill: {
        width: 34,
        height: 34,
        borderRadius: 8,
        backgroundColor: '#FEF3C7',
        borderWidth: 1,
        borderColor: '#FDE68A',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    modernCurrencyPillTxt: {
        color: '#B45309',
        fontSize: 18,
        fontWeight: '900',
    },
    modernAmountLargeInput: {
        flex: 1,
        fontSize: 22,
        fontWeight: '900',
        color: '#0F172A',
        padding: 0,
    },
    clearInputBtn: {
        padding: 4,
    },
    modernPresetContainer: {
        marginBottom: 12,
    },
    modernSettlementCard: {
        backgroundColor: '#F8FAFC',
        borderRadius: 13,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 14,
    },
    settlementCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginBottom: 8,
    },
    settlementCardTitle: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#475569',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    settlementRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    settlementLabel: {
        fontSize: 10.5,
        color: '#64748B',
        fontWeight: '500',
    },
    settlementValue: {
        fontSize: 11,
        color: '#0F172A',
        fontWeight: '700',
    },
    settlementFeeVal: {
        fontSize: 11,
        color: '#EF4444',
        fontWeight: '700',
    },
    settlementDivider: {
        height: 1,
        backgroundColor: '#E2E8F0',
        marginVertical: 6,
    },
    settlementNetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    settlementNetLabel: {
        fontSize: 11,
        color: '#0F172A',
        fontWeight: '800',
    },
    settlementSpeedTag: {
        fontSize: 9,
        color: '#059669',
        fontWeight: '700',
        marginTop: 1,
    },
    settlementNetValue: {
        fontSize: 14,
        color: '#059669',
        fontWeight: '900',
    },
    cardSecuritySealRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        marginBottom: 14,
    },
    cardSecuritySealTxt: {
        fontSize: 10,
        color: '#64748B',
        fontWeight: '600',
    },
    modernPayBtn: {
        backgroundColor: '#0F172A',
        borderRadius: 14,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: '#F59E0B',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 4,
    },
    modernPayBtnContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    modernPayBtnText: {
        color: '#FFFFFF',
        fontSize: 13,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    verifyModalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(2, 6, 23, 0.78)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    verifyModalCard: {
        width: '100%',
        maxWidth: 340,
        backgroundColor: '#0F172A',
        borderRadius: 22,
        padding: 26,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 158, 11, 0.4)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 10,
    },
    verifyIconCircle: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: 'rgba(245, 158, 11, 0.12)',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 158, 11, 0.3)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    verifyTitle: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: '900',
        marginBottom: 8,
        letterSpacing: -0.2,
        textAlign: 'center',
    },
    verifySub: {
        color: '#94A3B8',
        fontSize: 12.5,
        textAlign: 'center',
        lineHeight: 18,
        marginBottom: 18,
    },
    verifyWarningBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(16, 185, 129, 0.25)',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 20,
    },
    verifyWarningText: {
        color: '#10B981',
        fontSize: 11,
        fontWeight: '700',
    },
    modalOverlayDim: {
        flex: 1,
        backgroundColor: 'rgba(2, 6, 23, 0.85)',
        justifyContent: 'flex-end',
    },
    modalCard: {
        backgroundColor: '#0F172A',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        padding: 20,
        borderTopWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    modalHeaderFlex: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    modalSubText: {
        color: '#94A3B8',
        fontSize: 11,
        marginTop: 2,
    },
    modalCloseCircle: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        alignItems: 'center',
        justifyContent: 'center',
    },
});
