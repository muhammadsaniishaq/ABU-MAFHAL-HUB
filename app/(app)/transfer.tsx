import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    TextInput,
    ScrollView,
    Alert,
    ActivityIndicator,
    Platform,
    StyleSheet,
    Modal,
    Share,
    KeyboardAvoidingView,
    Image,
    FlatList,
    Animated,
    RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Contacts from 'expo-contacts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';

import { supabase } from '../../services/supabase';
import { useAppSettings } from '../../hooks/useAppSettings';
import SecurityModal from '../../components/SecurityModal';
import Device2FAModal from '../../components/Device2FAModal';
import TransferActivationModal from '../../components/TransferActivationModal';
import DynamicBanners from '../../components/DynamicBanners';
import { createAppNotification } from '../../services/notificationsHelper';
import { ReceiptData, shareReceiptFile } from '../../services/receiptGenerator';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import { ratingService } from '../../services/ratingService';
import ViewShot from 'react-native-view-shot';
import { ABU_MAFHAL_LOGO_B64 } from '../../assets/images/logoB64';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
    useNinSpotlightGuide,
    NinSpotlightGuideOverlay,
    NinTourStep,
    cleanNigerianDigits,
} from '../../components/nin/NinSpotlightGuide';

// ─── Design Tokens (Royal Navy + Luxury Gold + Clean Light Surface) ──────────
const T = {
    bg: '#F4F7FB',
    card: '#FFFFFF',
    cardBorder: '#CBD5E1',
    navyDark: '#050C1F',
    navy: '#0D1B3E',
    navyMid: '#162C63',
    gold: '#F5A623',
    goldDark: '#D97706',
    goldDeep: '#92400E',
    goldSoft: '#FEF3C7',
    goldBorder: '#FDE68A',
    emerald: '#10B981',
    emeraldDark: '#059669',
    emeraldSoft: '#ECFDF5',
    sky: '#0284C7',
    skySoft: '#E0F2FE',
    indigo: '#4F46E5',
    indigoSoft: '#EEF2FF',
    danger: '#DC2626',
    dangerSoft: '#FEF2F2',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    borderLight: '#E2E8F0',
    surfaceMuted: '#F8FAFC',
};

const TRANSFER_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#0D1B3E', '#1E3A8A'],
        accentColor: '#F59E0B',
        tag: 'STEP 1 • LIVE WALLET SYNC',
        title: 'Live Transferable Balance',
        desc: 'Your ABU MAFHAL balance updates automatically before and after every Bank or Member transfer. Tap anytime to top up your wallet.',
    },
    {
        key: 'pass',
        icon: 'shield-checkmark',
        accent: ['#065F46', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 2 • 3D FLIPPABLE PASS',
        title: 'Flip 3D for Fees & Daily Limits',
        desc: 'Front shows your live wallet, clearance status & quick shortcuts (Fund, QR Pay, Beneficiaries). Tap Flip 3D to check NIBSS fees & your live 24-hour transfer limit meter.',
    },
    {
        key: 'modeTabs',
        icon: 'swap-horizontal',
        accent: ['#1E3A8A', '#2563EB'],
        accentColor: '#3B82F6',
        tag: 'STEP 3 • DUAL CHANNELS',
        title: 'NIBSS Bank or ₦0 Member P2P',
        desc: 'Send instantly to any Nigerian bank via NIBSS, or switch to "To Member" for 100% FREE instant wallet-to-wallet transfers using phone, email, or contacts.',
    },
    {
        key: 'form',
        icon: 'paper-plane',
        accent: ['#92400E', '#D97706'],
        accentColor: '#F59E0B',
        tag: 'STEP 4 • SMART PASTE & 1-TAP REPEAT',
        title: 'Auto-Detect Bank, Cloud Favorites & Receipts',
        desc: 'Tap Smart Paste to auto-detect both 10-digit account & bank name, star recipients to your cloud Beneficiaries Vault, repeat past transfers in 1 tap, and share PDF/PNG receipts.',
        finishLabel: 'Start Transfer 🚀',
    },
];

export interface BankItem {
    id: string;
    code: string;
    name: string;
    slug?: string;
    logo?: string;
    color?: string;
}

export interface RecentBeneficiary {
    accountNumber: string;
    accountName: string;
    bankCode: string;
    bankName: string;
    lastUsed: number;
    isCloudSaved?: boolean;
    cloudId?: string;
}

interface RecentP2PContact {
    id: string;
    full_name: string;
    identifier: string;
    lastUsed: number;
}

const VERIFIED_BANK_LOGOS: Record<string, string> = {
    '999992': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/paycom.png',
    '100004': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/paycom.png',
    '999991': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/palmpay.png',
    '100033': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/palmpay.png',
    '50515': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/moniepoint-mfb-ng.png',
    '090405': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/moniepoint-mfb-ng.png',
    '50211': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/kuda-bank.png',
    '090267': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/kuda-bank.png',
    '058': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/guaranty-trust-bank.png',
    '057': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/zenith-bank.png',
    '044': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/access-bank.png',
    '063': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/access-bank-diamond.png',
    '011': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/first-bank-of-nigeria.png',
    '033': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/united-bank-for-africa.png',
    '232': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/sterling-bank.png',
    '035': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/wema-bank.png',
    '035A': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/alat-by-wema.png',
    '070': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/fidelity-bank.png',
    '214': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/first-city-monument-bank.png',
    '032': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/union-bank-of-nigeria.png',
    '221': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/stanbic-ibtc-bank.png',
    '076': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/polaris-bank.png',
    '302': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/taj-bank.png',
    '050': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/ecobank-nigeria.png',
    '082': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/keystone-bank.png',
    '303': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/lotus-bank.png',
    '301': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/jaiz-bank.png',
    '00103': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/globus-bank.png',
    '327': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/paga.png',
    '401': 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/asosavings.png',
};

const DEFAULT_BANKS: BankItem[] = [
    { id: '171', code: '999992', name: 'OPay Digital Services (OPay)', logo: VERIFIED_BANK_LOGOS['999992'], color: '#00B050' },
    { id: '169', code: '999991', name: 'PalmPay', logo: VERIFIED_BANK_LOGOS['999991'], color: '#662D91' },
    { id: '688', code: '50515', name: 'Moniepoint MFB', logo: VERIFIED_BANK_LOGOS['50515'], color: '#0056D2' },
    { id: '168', code: '50211', name: 'Kuda Bank', logo: VERIFIED_BANK_LOGOS['50211'], color: '#40196D' },
    { id: '9', code: '058', name: 'Guaranty Trust Bank (GTBank)', logo: VERIFIED_BANK_LOGOS['058'], color: '#E03C31' },
    { id: '21', code: '057', name: 'Zenith Bank', logo: VERIFIED_BANK_LOGOS['057'], color: '#D42E12' },
    { id: '1', code: '044', name: 'Access Bank', logo: VERIFIED_BANK_LOGOS['044'], color: '#0033A1' },
    { id: '7', code: '011', name: 'First Bank of Nigeria', logo: VERIFIED_BANK_LOGOS['011'], color: '#003B70' },
    { id: '20', code: '033', name: 'United Bank for Africa (UBA)', logo: VERIFIED_BANK_LOGOS['033'], color: '#C8102E' },
    { id: '17', code: '232', name: 'Sterling Bank', logo: VERIFIED_BANK_LOGOS['232'], color: '#E31B23' },
    { id: '19', code: '035', name: 'Wema Bank (ALAT)', logo: VERIFIED_BANK_LOGOS['035'], color: '#781848' },
    { id: '6', code: '070', name: 'Fidelity Bank', logo: VERIFIED_BANK_LOGOS['070'], color: '#1B365D' },
    { id: '8', code: '214', name: 'First City Monument Bank (FCMB)', logo: VERIFIED_BANK_LOGOS['214'], color: '#5B2C82' },
    { id: '18', code: '032', name: 'Union Bank of Nigeria', logo: VERIFIED_BANK_LOGOS['032'], color: '#009FE3' },
    { id: '16', code: '221', name: 'Stanbic IBTC Bank', logo: VERIFIED_BANK_LOGOS['221'], color: '#0033A0' },
    { id: '14', code: '076', name: 'Polaris Bank', logo: VERIFIED_BANK_LOGOS['076'], color: '#5C2D91' },
    { id: '166', code: '302', name: 'TAJ Bank', logo: VERIFIED_BANK_LOGOS['302'], color: '#C41230' },
    { id: '167', code: '301', name: 'Jaiz Bank', logo: VERIFIED_BANK_LOGOS['301'], color: '#047857' },
    { id: '5', code: '050', name: 'Ecobank Nigeria', logo: VERIFIED_BANK_LOGOS['050'], color: '#005C8A' },
    { id: '11', code: '082', name: 'Keystone Bank', logo: VERIFIED_BANK_LOGOS['082'], color: '#002B49' },
    { id: '303', code: '303', name: 'Lotus Bank', logo: VERIFIED_BANK_LOGOS['303'], color: '#0A3B32' },
];

const BANK_KEYWORD_HINTS: Array<{ keywords: string[]; code: string }> = [
    { keywords: ['opay', 'paycom'], code: '999992' },
    { keywords: ['palmpay', 'palm pay'], code: '999991' },
    { keywords: ['moniepoint', 'monie point'], code: '50515' },
    { keywords: ['kuda'], code: '50211' },
    { keywords: ['gtb', 'gtbank', 'guaranty'], code: '058' },
    { keywords: ['zenith'], code: '057' },
    { keywords: ['access', 'diamond'], code: '044' },
    { keywords: ['first bank', 'firstbank', 'fbn'], code: '011' },
    { keywords: ['uba', 'united bank'], code: '033' },
    { keywords: ['sterling'], code: '232' },
    { keywords: ['wema', 'alat'], code: '035' },
    { keywords: ['fidelity'], code: '070' },
    { keywords: ['fcmb', 'first city'], code: '214' },
    { keywords: ['union bank', 'unionbank'], code: '032' },
    { keywords: ['stanbic', 'ibtc'], code: '221' },
    { keywords: ['polaris', 'skye'], code: '076' },
    { keywords: ['taj', 'tajbank'], code: '302' },
    { keywords: ['jaiz'], code: '301' },
    { keywords: ['ecobank'], code: '050' },
    { keywords: ['keystone'], code: '082' },
    { keywords: ['lotus'], code: '303' },
];

export const MIN_TRANSFER_AMOUNT = 100;
const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000, 20000, 50000];
const NARRATION_PRESETS = ['Support', 'Payment', 'Bill', 'Business', 'Family', 'Gift'];

// Safe cross-platform clipboard helpers
async function safeCopyText(text: string): Promise<boolean> {
    if (!text) return false;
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
}

async function safeReadClipboard(): Promise<string> {
    try {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
            return (await navigator.clipboard.readText()) || '';
        }
    } catch {}
    try {
        return (await Clipboard.getStringAsync()) || '';
    } catch {
        return '';
    }
}

// Safe Bank Logo Component
function BankLogoBadge({ bank, size = 26 }: { bank: BankItem; size?: number }) {
    const [imgFailed, setImgFailed] = useState(false);
    const logoUri = VERIFIED_BANK_LOGOS[bank.code] || bank.logo;

    useEffect(() => {
        setImgFailed(false);
    }, [bank.code, bank.logo]);

    if (!logoUri || imgFailed) {
        const initial = (bank.name || 'B').charAt(0).toUpperCase();
        const bg = bank.color || T.navy;
        return (
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    backgroundColor: bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: 'rgba(245, 166, 35, 0.45)',
                }}
            >
                <Text style={{ color: '#FFFFFF', fontSize: size * 0.44, fontWeight: '900' }}>{initial}</Text>
            </View>
        );
    }

    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: '#E2E8F0',
            }}
        >
            <Image
                source={{ uri: logoUri }}
                style={{ width: size * 0.84, height: size * 0.84, resizeMode: 'contain' }}
                onError={() => setImgFailed(true)}
            />
        </View>
    );
}

// Convert Transfer details to official ReceiptData for PDF & PNG download
const buildExportReceiptData = (tx: any, senderName?: string): ReceiptData => {
    const isP2P = tx.type === 'p2p';
    const amountVal = Number(tx.amount || 0);
    const feeVal = Number(tx.fee || 0);
    const totalDebitVal = Number(tx.totalDebit || (amountVal + feeVal));
    return {
        reference: tx.reference || `TXN-${Date.now()}`,
        type: isP2P ? 'P2P Wallet Transfer' : 'Bank Account Settlement',
        description: tx.narration || `Transfer to ${tx.recipient} (${tx.bankName || 'Abu Mafhal Wallet'})`,
        amount: totalDebitVal || amountVal,
        transferAmount: amountVal,
        fee: feeVal,
        totalDebit: totalDebitVal,
        recipientName: tx.recipient,
        bankName: tx.bankName,
        accountNumber: tx.accountNumber,
        sessionId: tx.sessionId,
        status: tx.status || 'SUCCESSFUL',
        date: tx.date || new Date().toLocaleString(),
        beneficiary: `${tx.recipient}${tx.accountNumber ? ' • ' + tx.accountNumber : ''} (${tx.bankName || (isP2P ? 'Member' : 'Bank')})`,
        senderName: senderName || 'Abu Mafhal User',
        paymentMethod: isP2P ? 'Abu Mafhal Wallet (P2P)' : 'Direct Bank Settlement (NIBSS Network)',
        notes: tx.narration || undefined,
    };
};

// Formats dates to crisp executive format: "Monday, January 20th | 7:53 PM"
export function formatMoniepointDate(rawDate?: any): string {
    if (!rawDate) return 'Today';
    let d = new Date(rawDate);
    if (isNaN(d.getTime())) d = new Date();

    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
    ];

    const dayName = days[d.getDay()];
    const monthName = months[d.getMonth()];
    const dateNum = d.getDate();

    const suffix = (n: number) => {
        if (n >= 11 && n <= 13) return `${n}th`;
        switch (n % 10) {
            case 1: return `${n}st`;
            case 2: return `${n}nd`;
            case 3: return `${n}rd`;
            default: return `${n}th`;
        }
    };

    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minStr = minutes < 10 ? `0${minutes}` : `${minutes}`;

    return `${dayName}, ${monthName} ${suffix(dateNum)} | ${hours}:${minStr} ${ampm}`;
}

// User-Facing Error Sanitizer: Protects admin privacy, hides provider balances, guarantees banking tone
function formatUserFacingTransferError(
    rawMsg: string,
    totalDebit?: number,
    userBalance?: number
): { title: string; message: string; isUserBalance: boolean } {
    const lower = String(rawMsg || '').toLowerCase();

    if (
        lower.includes('flutterwave') ||
        lower.includes('paystack') ||
        lower.includes('payout balance') ||
        lower.includes('merchant payout') ||
        lower.includes('merchant balance') ||
        lower.includes('dashboard') ||
        lower.includes('whitelisting') ||
        lower.includes('whitelist') ||
        lower.includes('secret key') ||
        lower.includes('api key') ||
        lower.includes('settlement_channel_maintenance')
    ) {
        return {
            title: 'Interbank Network Notice',
            message: 'Interbank settlement service is temporarily undergoing routine channel maintenance. Please try again in a few moments. Your wallet was NOT charged.',
            isUserBalance: false,
        };
    }

    if (
        (lower.includes('insufficient') && (lower.includes('wallet') || lower.includes('you have') || lower.includes('you need'))) ||
        lower.includes('insufficient balance. available balance is ngn') ||
        lower.includes('insufficient wallet balance')
    ) {
        const debitStr = totalDebit !== undefined ? `₦${totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : 'the required amount';
        const balStr = userBalance !== undefined ? `₦${userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : 'your current balance';
        return {
            title: 'Insufficient Wallet Balance',
            message: `You need ${debitStr}, but you currently have ${balStr} in your wallet. Please top up your wallet to proceed with this transfer.`,
            isUserBalance: true,
        };
    }

    if (lower.includes('minimum transfer amount') || lower.includes('minimum transfer') || lower.includes('daily transfer limit') || lower.includes('single transfer limit')) {
        return {
            title: 'Transfer Limit Notice',
            message: rawMsg,
            isUserBalance: false,
        };
    }

    if (lower.includes('invalid transaction pin') || lower.includes('transaction pin')) {
        return {
            title: 'PIN Authorization Notice',
            message: rawMsg,
            isUserBalance: false,
        };
    }

    if (lower.includes('account') && (lower.includes('invalid') || lower.includes('not found') || lower.includes('validation') || lower.includes('validated') || lower.includes('recipient'))) {
        return {
            title: 'Account Verification Notice',
            message: 'Destination account could not be validated by recipient bank. Please check the account number and destination bank, then try again.',
            isUserBalance: false,
        };
    }

    return {
        title: 'Interbank Transfer Notice',
        message: rawMsg.length > 5 && !lower.includes('error') && !lower.includes('failed') && !lower.includes('rpc')
            ? rawMsg
            : 'Interbank settlement service is temporarily busy due to high network traffic. Please try again shortly. Your wallet was NOT charged.',
        isUserBalance: false,
    };
}

// Parse transaction row details cleanly (supports both JSONB `details` and legacy flat columns)
function extractHistoryTxInfo(tx: any) {
    const det = (tx?.details && typeof tx.details === 'object') ? tx.details : {};
    const isP2P = tx.type === 'transfer';
    const rawStatus = String(tx.status || 'pending').toLowerCase();
    const isSuccessful = rawStatus === 'success' || rawStatus === 'successful' || rawStatus === 'completed';

    const fee = Number(det.fee ?? tx.fee ?? 0);
    const totalDebit = Number(det.total_debit ?? tx.amount ?? 0);
    const transferAmt = isP2P
        ? Number(tx.amount || 0)
        : (det.total_debit && fee > 0 ? Math.max(0, Number(det.total_debit) - fee) : Number(tx.amount || 0));

    const bankName = isP2P
        ? 'Abu Mafhal Member'
        : (det.bank_name || tx.bank_name || 'Nigerian Bank');
    const accountNumber = det.account_number || tx.account_number || '';
    const accountName = det.account_name ||
        String(tx.description || '')
            .replace(/^(Transfer to|Transfer received from|Bank Transfer to)\s*/i, '')
            .split(' - ')[0]
            .trim() ||
        'Beneficiary';
    const sessionId = det.flw_reference || det.paystack_code || det.session_id || tx.session_id || tx.reference;

    return {
        isP2P,
        isSuccessful,
        statusLabel: isSuccessful ? 'SUCCESSFUL' : rawStatus.toUpperCase(),
        transferAmt,
        fee,
        totalDebit: totalDebit || (transferAmt + fee),
        bankName,
        accountNumber,
        accountName,
        sessionId,
        narration: tx.description || (isP2P ? 'Member Transfer' : 'Bank Settlement'),
    };
}

export default function TransferScreen() {
    const router = useRouter();
    const params = useLocalSearchParams<{
        tab?: string;
        accountNumber?: string;
        bankName?: string;
        bankCode?: string;
        recipientName?: string;
        recipient?: string;
        amount?: string;
    }>();
    const insets = useSafeAreaInsets();
    const { settings } = useAppSettings();

    // Flagship 3D Spotlight Guide & Entrance / Flip Animations (strictly above early returns)
    const guide = useNinSpotlightGuide('@transfer_hub_spotlight_v2', TRANSFER_TOUR_STEPS);
    const [passFlipped, setPassFlipped] = useState(false);
    const passFlipAnim = useRef(new Animated.Value(0)).current;
    const entranceAnim = useRef(new Animated.Value(0)).current;
    const [refreshing, setRefreshing] = useState(false);

    // Floating Toast Banner
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const showToast = useCallback((msg: string) => {
        setToastMsg(msg);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
    }, []);

    useEffect(() => {
        Animated.spring(entranceAnim, {
            toValue: 1,
            friction: 8,
            tension: 54,
            useNativeDriver: true,
        }).start();
        return () => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
    }, [entranceAnim]);

    const handleTogglePassFlip = useCallback(() => {
        if (Platform.OS !== 'web') {
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        }
        const next = !passFlipped;
        setPassFlipped(next);
        Animated.spring(passFlipAnim, {
            toValue: next ? 1 : 0,
            friction: 7,
            tension: 58,
            useNativeDriver: true,
        }).start();
    }, [passFlipped, passFlipAnim]);

    const passFrontRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
    const passBackRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
    const passFrontOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
    const passBackOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });

    // Mode: 'bank' = Bank Account Settlement | 'p2p' = Member-to-Member
    const [activeTab, setActiveTab] = useState<'bank' | 'p2p'>('bank');

    // User & Wallet States
    const [currentUserId, setCurrentUserId] = useState<string>('');
    const [currentUserName, setCurrentUserName] = useState<string>('');
    const [currentUserEmail, setCurrentUserEmail] = useState<string>('');
    const [userBalance, setUserBalance] = useState<number>(0);
    const [showBalance, setShowBalance] = useState(true);
    const [loadingBalance, setLoadingBalance] = useState(false);

    // Nigerian Banks State
    const [banksList, setBanksList] = useState<BankItem[]>(DEFAULT_BANKS);
    const [selectedBank, setSelectedBank] = useState<BankItem | null>(null);
    const [bankModalVisible, setBankModalVisible] = useState(false);
    const [bankSearchText, setBankSearchText] = useState('');

    // Bank Account & Auto-Resolution
    const [accountNumber, setAccountNumber] = useState('');
    const [accountName, setAccountName] = useState('');
    const [isResolvingAccount, setIsResolvingAccount] = useState(false);
    const [resolveError, setResolveError] = useState<string | null>(null);
    const [copiedAcc, setCopiedAcc] = useState(false);
    const [savingFavorite, setSavingFavorite] = useState(false);

    // Beneficiaries (Merged Local Recents + Cloud `beneficiaries` table) & Recent P2P
    const [localRecentBeneficiaries, setLocalRecentBeneficiaries] = useState<RecentBeneficiary[]>([]);
    const [cloudBankBeneficiaries, setCloudBankBeneficiaries] = useState<RecentBeneficiary[]>([]);
    const [recentP2PContacts, setRecentP2PContacts] = useState<RecentP2PContact[]>([]);

    // Transfer History & 24h Limit Tracking
    const [transferHistory, setTransferHistory] = useState<any[]>([]);
    const [historyFilter, setHistoryFilter] = useState<'all' | 'bank' | 'p2p'>('all');
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [usedLast24h, setUsedLast24h] = useState<number>(0);

    // P2P Recipient States
    const [recipientQuery, setRecipientQuery] = useState('');
    const [isSearchingUser, setIsSearchingUser] = useState(false);
    const [matchedUser, setMatchedUser] = useState<{
        id: string;
        full_name: string;
        email: string;
        phone?: string;
        username?: string;
    } | null>(null);
    const [userSearchError, setUserSearchError] = useState<string | null>(null);

    // Shared Form & Modals
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [securityModalVisible, setSecurityModalVisible] = useState(false);
    const [confirmModalVisible, setConfirmModalVisible] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [transferError, setTransferError] = useState<string | null>(null);
    const [copiedRef, setCopiedRef] = useState(false);

    // KYC Tier & Compliance States (null = loading, prevents false locked flash)
    const [userKycTier, setUserKycTier] = useState<number | null>(null);
    const [userStatus, setUserStatus] = useState<string>('active');
    const [userRole, setUserRole] = useState<string>('user');
    const [transferStatus, setTransferStatus] = useState<string>('not_applied');
    const [transferApproved, setTransferApproved] = useState<boolean>(false);
    const [transferUnlockAt, setTransferUnlockAt] = useState<string | null>(null);
    const [transferRejectionReason, setTransferRejectionReason] = useState<string | null>(null);
    const [showActivationModal, setShowActivationModal] = useState<boolean>(false);
    const [cooldownRemainingSeconds, setCooldownRemainingSeconds] = useState<number>(0);

    // Device 2FA Authorization Guard
    const [isDeviceVerified, setIsDeviceVerified] = useState<boolean | null>(null);
    const [showDevice2FAModal, setShowDevice2FAModal] = useState(false);

    // Receipt Modal & Export Modal
    const [successModalVisible, setSuccessModalVisible] = useState(false);
    const [lastTxDetails, setLastTxDetails] = useState<{
        reference: string;
        sessionId?: string;
        status: string;
        amount: number;
        fee?: number;
        totalDebit?: number;
        recipient: string;
        bankName?: string;
        bankCode?: string;
        accountNumber?: string;
        type: 'p2p' | 'bank';
        newBalance: number;
        date: string;
        narration?: string;
    } | null>(null);
    const [exportModalVisible, setExportModalVisible] = useState(false);
    const [exportReceiptData, setExportReceiptData] = useState<ReceiptData | null>(null);
    const [isSharingFile, setIsSharingFile] = useState(false);
    const receiptViewShotRef = useRef<any>(null);

    // Error / Notice Modal
    const [errorModalMessage, setErrorModalMessage] = useState<string | null>(null);
    const [errorModalTitle, setErrorModalTitle] = useState<string>('Transfer Notice');
    const [isUserInsufficientBalance, setIsUserInsufficientBalance] = useState<boolean>(false);

    const showTransferNotice = useCallback((title: string, message: string, isUserBal: boolean = false) => {
        setErrorModalTitle(title);
        setErrorModalMessage(message);
        setIsUserInsufficientBalance(isUserBal);
    }, []);

    // Helper: Match a bank object by code or fuzzy name
    const findBankMatch = useCallback((bankNameOrCode?: string, fallbackCode?: string): BankItem | null => {
        if (!bankNameOrCode && !fallbackCode) return null;
        if (fallbackCode) {
            const byCode = banksList.find((b) => b.code === fallbackCode);
            if (byCode) return byCode;
        }
        const raw = String(bankNameOrCode || '').trim().toLowerCase();
        if (!raw) return null;

        // Exact / partial match against banksList
        const direct = banksList.find(
            (b) => b.name.toLowerCase() === raw || b.name.toLowerCase().includes(raw) || raw.includes(b.name.toLowerCase().split(' ')[0])
        );
        if (direct) return direct;

        // Keyword hint detection (OPay, GTB, PalmPay, Moniepoint, etc.)
        for (const hint of BANK_KEYWORD_HINTS) {
            if (hint.keywords.some((kw) => raw.includes(kw))) {
                const found = banksList.find((b) => b.code === hint.code) || DEFAULT_BANKS.find((b) => b.code === hint.code);
                if (found) return found;
            }
        }
        return null;
    }, [banksList]);

    // Apply incoming deep-link params (e.g. from Beneficiaries Vault -> Pay)
    const appliedParamsRef = useRef<string>('');
    useEffect(() => {
        const key = `${params.tab || ''}|${params.accountNumber || ''}|${params.bankName || ''}|${params.bankCode || ''}|${params.recipient || ''}|${params.amount || ''}`;
        if (!key.replace(/\|/g, '') || appliedParamsRef.current === key) return;
        appliedParamsRef.current = key;

        if (params.tab === 'p2p' || params.recipient) {
            setActiveTab('p2p');
            if (params.recipient) setRecipientQuery(String(params.recipient));
        } else if (params.accountNumber) {
            setActiveTab('bank');
            const digits = String(params.accountNumber).replace(/\D/g, '').slice(0, 10);
            if (digits) setAccountNumber(digits);
            const matched = findBankMatch(params.bankName, params.bankCode);
            if (matched) setSelectedBank(matched);
            if (params.recipientName && matched) setAccountName(String(params.recipientName));
            showToast(`Pre-filled ${params.recipientName || digits}`);
        }
        if (params.amount) {
            setAmount(String(params.amount).replace(/[^0-9.]/g, ''));
        }
    }, [params, findBankMatch, showToast]);

    // 24-Hour Cooldown Countdown Timer
    useEffect(() => {
        if (!transferUnlockAt) {
            setCooldownRemainingSeconds(0);
            return;
        }
        const calculateRemaining = () => {
            const unlockTime = new Date(transferUnlockAt).getTime();
            const diffSeconds = Math.max(0, Math.ceil((unlockTime - Date.now()) / 1000));
            setCooldownRemainingSeconds(diffSeconds);
        };
        calculateRemaining();
        const interval = setInterval(calculateRemaining, 1000);
        return () => clearInterval(interval);
    }, [transferUnlockAt]);

    const formatRemainingTime = (totalSeconds: number) => {
        if (totalSeconds <= 0) return '00h 00m 00s';
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
        return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
    };

    // Derived KYC & Transfer Access States (100% Security Preserved)
    const isStaff = userRole === 'admin' || userRole === 'super_admin';
    const isKycLoading = userKycTier === null;
    const isTier3Qualified = (userKycTier !== null && userKycTier >= 3) || isStaff;
    const isTransferUnlocked = isTier3Qualified && transferStatus === 'approved' && transferApproved === true && cooldownRemainingSeconds <= 0;
    const isTransferCooldownActive = isTier3Qualified && transferStatus === 'approved' && cooldownRemainingSeconds > 0;
    const isTransferPending = isTier3Qualified && transferStatus === 'pending';
    const isTransferRejected = isTier3Qualified && transferStatus === 'rejected';
    const isTransferNotApplied = isTier3Qualified && !isTransferPending && !isTransferRejected && !isTransferCooldownActive && !isTransferUnlocked;

    // Limits matching backend `payment-webhook/index.ts`
    const effectiveTier = userKycTier || 1;
    const maxSingleLimit = effectiveTier >= 3 ? 5000000 : 500000;
    const dailyLimit = effectiveTier >= 3 ? 10000000 : 2000000;
    const remainingDailyLimit = Math.max(0, dailyLimit - usedLast24h);
    const dailyUsedPct = Math.min(100, Math.round((usedLast24h / dailyLimit) * 100));

    // Dynamic Fee Calculation
    const feeThreshold = parseFloat(settings?.transfer_fee_threshold || '10000');
    const feeBelow10k = parseFloat(settings?.transfer_fee_below_10k || '22');
    const feeAbove10k = parseFloat(settings?.transfer_fee_above_10k || '62');

    const numAmount = parseFloat(amount) || 0;
    const transferFee = activeTab === 'p2p' ? 0 : (numAmount <= 0 ? 0 : (numAmount < feeThreshold ? feeBelow10k : feeAbove10k));
    const totalDebit = numAmount + transferFee;
    const remainingAfterDebit = Math.max(0, userBalance - totalDebit);

    // Merged Beneficiaries (Cloud Favorites + Local Recents, deduplicated)
    const mergedBankBeneficiaries = useMemo(() => {
        const seen = new Set<string>();
        const out: RecentBeneficiary[] = [];
        // Cloud favorites first
        for (const c of cloudBankBeneficiaries) {
            const key = `${c.accountNumber}`;
            if (c.accountNumber && !seen.has(key)) {
                seen.add(key);
                out.push(c);
            }
        }
        // Local recents second
        for (const l of localRecentBeneficiaries) {
            const key = `${l.accountNumber}`;
            if (l.accountNumber && !seen.has(key)) {
                seen.add(key);
                out.push(l);
            }
        }
        return out.slice(0, 12);
    }, [cloudBankBeneficiaries, localRecentBeneficiaries]);

    // Check if current verified bank account is saved in Cloud Beneficiaries
    const matchingCloudBeneficiary = useMemo(() => {
        const cleanAcc = accountNumber.trim();
        if (cleanAcc.length !== 10) return null;
        return cloudBankBeneficiaries.find((b) => b.accountNumber === cleanAcc) || null;
    }, [accountNumber, cloudBankBeneficiaries]);

    const isSavedFavorite = Boolean(matchingCloudBeneficiary);

    // Load local scoped recents
    const getBeneficiaryKey = (userId: string) => `@recent_beneficiaries_${userId}`;
    const getP2PKey = (userId: string) => `@recent_p2p_${userId}`;

    const loadLocalRecents = useCallback(async (userId: string) => {
        if (!userId) return;
        try {
            AsyncStorage.removeItem('@recent_bank_beneficiaries').catch(() => {});
            const [bankRaw, p2pRaw] = await Promise.all([
                AsyncStorage.getItem(getBeneficiaryKey(userId)),
                AsyncStorage.getItem(getP2PKey(userId)),
            ]);
            setLocalRecentBeneficiaries(bankRaw ? JSON.parse(bankRaw) : []);
            setRecentP2PContacts(p2pRaw ? JSON.parse(p2pRaw) : []);
        } catch {}
    }, []);

    const saveRecentBeneficiary = useCallback(async (accNum: string, accName: string, bCode: string, bName: string) => {
        if (!currentUserId) return;
        try {
            const key = getBeneficiaryKey(currentUserId);
            const stored = await AsyncStorage.getItem(key);
            let list: RecentBeneficiary[] = stored ? JSON.parse(stored) : [];
            list = list.filter((b) => !(b.accountNumber === accNum && b.bankCode === bCode));
            list.unshift({
                accountNumber: accNum,
                accountName: accName,
                bankCode: bCode,
                bankName: bName,
                lastUsed: Date.now(),
            });
            list = list.slice(0, 10);
            await AsyncStorage.setItem(key, JSON.stringify(list));
            setLocalRecentBeneficiaries(list);
        } catch {}
    }, [currentUserId]);

    const saveRecentP2P = useCallback(async (id: string, full_name: string, identifier: string) => {
        if (!currentUserId || !identifier) return;
        try {
            const key = getP2PKey(currentUserId);
            const stored = await AsyncStorage.getItem(key);
            let list: RecentP2PContact[] = stored ? JSON.parse(stored) : [];
            list = list.filter((c) => c.id !== id && c.identifier !== identifier);
            list.unshift({ id, full_name, identifier, lastUsed: Date.now() });
            list = list.slice(0, 8);
            await AsyncStorage.setItem(key, JSON.stringify(list));
            setRecentP2PContacts(list);
        } catch {}
    }, [currentUserId]);

    const checkDeviceVerification = useCallback(async (userId: string) => {
        if (!userId) return;
        try {
            const key = `@device_transfer_verified_${userId}`;
            let verified = await AsyncStorage.getItem(key);
            if (verified !== 'true' && Platform.OS !== 'web') {
                verified = await SecureStore.getItemAsync(key).catch(() => null);
            }
            if (verified === 'true') {
                setIsDeviceVerified(true);
                setShowDevice2FAModal(false);
            } else {
                setIsDeviceVerified(false);
                setShowDevice2FAModal(true);
            }
        } catch {
            setIsDeviceVerified(false);
            setShowDevice2FAModal(true);
        }
    }, []);

    const fetchCloudBankBeneficiaries = useCallback(async (userId: string) => {
        if (!userId) return;
        try {
            const { data } = await supabase
                .from('beneficiaries')
                .select('id, name, bank_name, account_number, type, created_at')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(20);
            if (Array.isArray(data)) {
                const bankOnly: RecentBeneficiary[] = data
                    .filter((b: any) => {
                        const acc = String(b.account_number || '').replace(/\D/g, '');
                        const isMob = b.type === 'data' || b.type === 'airtime' || b.type === 'mobile' || /^(mtn|airtel|glo|9mobile)/i.test(String(b.bank_name || ''));
                        return !isMob && acc.length === 10;
                    })
                    .map((b: any) => {
                        const matched = findBankMatch(b.bank_name);
                        return {
                            accountNumber: String(b.account_number).replace(/\D/g, '').slice(0, 10),
                            accountName: String(b.name || 'Saved Beneficiary'),
                            bankCode: matched?.code || '',
                            bankName: matched?.name || String(b.bank_name || 'Bank'),
                            lastUsed: b.created_at ? new Date(b.created_at).getTime() : Date.now(),
                            isCloudSaved: true,
                            cloudId: b.id,
                        };
                    });
                setCloudBankBeneficiaries(bankOnly);
            }
        } catch {}
    }, [findBankMatch]);

    const fetchTransferHistory = useCallback(async (userId: string) => {
        if (!userId) return;
        setLoadingHistory(true);
        try {
            const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            const [{ data, error }, { data: recent24h }] = await Promise.all([
                supabase
                    .from('transactions')
                    .select('*')
                    .eq('user_id', userId)
                    .in('type', ['withdrawal', 'transfer'])
                    .order('created_at', { ascending: false })
                    .limit(15),
                supabase
                    .from('transactions')
                    .select('amount, status')
                    .eq('user_id', userId)
                    .in('type', ['withdrawal', 'transfer'])
                    .in('status', ['success', 'successful', 'completed', 'pending', 'processing'])
                    .gte('created_at', since24h),
            ]);

            if (!error && data) {
                setTransferHistory(data);
            }
            if (Array.isArray(recent24h)) {
                const total24h = recent24h.reduce((sum: number, row: any) => sum + (Number(row.amount) || 0), 0);
                setUsedLast24h(total24h);
            }
        } catch {} finally {
            setLoadingHistory(false);
        }
    }, []);

    // Fetch User Balance, Compliance, Cloud Beneficiaries & Transfer History
    const fetchUserData = useCallback(async () => {
        setLoadingBalance(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                setCurrentUserId(user.id);
                if (user.email) setCurrentUserEmail(user.email);
                checkDeviceVerification(user.id);
                loadLocalRecents(user.id);

                const { data } = await supabase
                    .from('profiles')
                    .select('balance, full_name, kyc_tier, status, role, transfer_status, transfer_approved, transfer_approved_at, transfer_unlock_at, transfer_rejection_reason')
                    .eq('id', user.id)
                    .single();

                if (data) {
                    setUserBalance(Number(data.balance) || 0);
                    if (data.full_name) setCurrentUserName(data.full_name);
                    setUserKycTier(Number(data.kyc_tier) || 1);
                    setUserStatus(data.status || 'active');
                    setUserRole(data.role || 'user');
                    setTransferStatus(data.transfer_status || 'not_applied');
                    setTransferApproved(Boolean(data.transfer_approved));
                    setTransferUnlockAt(data.transfer_unlock_at || null);
                    setTransferRejectionReason(data.transfer_rejection_reason || null);
                } else {
                    setUserKycTier(1);
                    setUserRole('user');
                    setTransferStatus('not_applied');
                    setTransferApproved(false);
                    setTransferUnlockAt(null);
                    setTransferRejectionReason(null);
                }

                await Promise.all([
                    fetchTransferHistory(user.id),
                    fetchCloudBankBeneficiaries(user.id),
                ]);
            } else {
                setCurrentUserId('');
                setCurrentUserEmail('');
                setIsDeviceVerified(null);
                setShowDevice2FAModal(false);
                setUserKycTier(1);
                setUserRole('user');
                setTransferStatus('not_applied');
                setTransferApproved(false);
                setTransferUnlockAt(null);
                setTransferRejectionReason(null);
                setLocalRecentBeneficiaries([]);
                setCloudBankBeneficiaries([]);
                setRecentP2PContacts([]);
                setTransferHistory([]);
                setUsedLast24h(0);
            }
        } catch (err) {
            console.warn('Balance fetch error:', err);
        } finally {
            setLoadingBalance(false);
        }
    }, [checkDeviceVerification, loadLocalRecents, fetchTransferHistory, fetchCloudBankBeneficiaries]);

    useFocusEffect(
        useCallback(() => {
            fetchUserData();
        }, [fetchUserData])
    );

    useEffect(() => {
        fetchUserData();
        const fallbackTimer = setTimeout(() => {
            setIsDeviceVerified((prev) => (prev === null ? false : prev));
        }, 2500);
        return () => clearTimeout(fallbackTimer);
    }, [fetchUserData]);

    // Load Connected Nigerian Banks on Mount
    useEffect(() => {
        let isMounted = true;
        const fetchBanks = async () => {
            try {
                const { data, error } = await supabase.functions.invoke('payment-webhook', {
                    body: { action: 'get_banks' },
                });
                if (!error && data?.banks && Array.isArray(data.banks) && data.banks.length > 0) {
                    if (isMounted) setBanksList(data.banks);
                }
            } catch {}
        };
        fetchBanks();
        return () => { isMounted = false; };
    }, []);

    // Form Validity
    const exceedsSingleLimit = numAmount > maxSingleLimit;
    const exceedsDailyLimit = numAmount > remainingDailyLimit;
    const insufficientBalance = numAmount > 0 && totalDebit > userBalance;

    const isFormValid = useMemo(() => {
        if (isDeviceVerified === false) return false;
        if (isKycLoading || !isTier3Qualified) return false;
        if (!isTransferUnlocked) return false;
        if (numAmount < MIN_TRANSFER_AMOUNT) return false;
        if (exceedsSingleLimit || exceedsDailyLimit) return false;
        if (totalDebit > userBalance) return false;
        if (activeTab === 'p2p') {
            return !!matchedUser;
        }
        return !!selectedBank && accountNumber.trim().length === 10 && !!accountName.trim();
    }, [
        isDeviceVerified, isKycLoading, isTier3Qualified, isTransferUnlocked,
        numAmount, exceedsSingleLimit, exceedsDailyLimit, totalDebit, userBalance,
        activeTab, matchedUser, selectedBank, accountNumber, accountName,
    ]);

    // Verify Bank Account Name (NIBSS via Flutterwave + Paystack fallback)
    const handleVerifyBeneficiary = useCallback(async () => {
        const cleanAcc = accountNumber.trim();
        if (cleanAcc.length !== 10) return;
        if (!selectedBank) {
            setBankModalVisible(true);
            return;
        }

        setIsResolvingAccount(true);
        setResolveError(null);
        setAccountName('');

        try {
            const { data, error } = await supabase.functions.invoke('payment-webhook', {
                body: {
                    action: 'resolve_bank_account',
                    account_number: cleanAcc,
                    bank_code: selectedBank.code,
                    provider: settings?.transfer_provider || 'flutterwave',
                },
            });

            if (error || !data?.success) {
                const errorMsg = data?.message || 'Could not find this bank account. Please check the 10-digit account number and selected bank.';
                setResolveError(errorMsg);
                setAccountName('');
                if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            } else if (data?.account_name) {
                setAccountName(data.account_name);
                setResolveError(null);
                if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
        } catch {
            setResolveError('Connection error resolving bank account. Please tap Retry.');
            setAccountName('');
        } finally {
            setIsResolvingAccount(false);
        }
    }, [accountNumber, selectedBank, settings?.transfer_provider]);

    // Smart Paste for Bank Account (detects BOTH 10-digit NUBAN & bank name from clipboard text!)
    const handleSmartPasteBank = async () => {
        const raw = await safeReadClipboard();
        if (!raw.trim()) {
            showToast('Clipboard is empty');
            return;
        }
        const compact = raw.replace(/[\s\-().]/g, '');
        const match10 = compact.match(/\d{10}/);
        const cleaned = match10 ? match10[0] : raw.replace(/\D/g, '').slice(0, 10);

        if (!cleaned) {
            showToast('No account digits found in clipboard');
            return;
        }
        setAccountNumber(cleaned);

        // Try auto-detecting bank name mentioned in pasted text!
        const detectedBank = findBankMatch(raw);
        if (detectedBank) {
            setSelectedBank(detectedBank);
            showToast(`Detected ${cleaned} • ${detectedBank.name.split(' ')[0]} ⚡`);
        } else {
            showToast(`Pasted ${cleaned}`);
        }
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // Smart Paste for P2P Member (cleans +234 / spaces / dashes for phones OR keeps email/username)
    const handleSmartPasteP2P = async () => {
        const raw = (await safeReadClipboard()).trim();
        if (!raw) {
            showToast('Clipboard is empty');
            return;
        }
        if (raw.includes('@')) {
            setRecipientQuery(raw.replace(/\s+/g, ''));
            showToast('Email pasted');
        } else {
            const digitsOnly = raw.replace(/\D/g, '');
            if (digitsOnly.length >= 10) {
                const cleanedPhone = cleanNigerianDigits(raw, 'phone');
                setRecipientQuery(cleanedPhone);
                showToast(`Cleaned phone: ${cleanedPhone}`);
            } else {
                setRecipientQuery(raw.replace(/^@/, ''));
                showToast('Username pasted');
            }
        }
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // Native Phone Contacts Picker for P2P Member Transfer
    const handlePickPhoneContact = async () => {
        if (Platform.OS === 'web') {
            showToast('Contacts picker is available on Android & iOS');
            return;
        }
        try {
            const { status } = await Contacts.requestPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert('Contacts Permission', 'Allow contacts access to quickly pick a member phone number.');
                return;
            }
            const contact = await Contacts.presentContactPickerAsync();
            const rawPhone = contact?.phoneNumbers?.[0]?.number;
            if (rawPhone) {
                const cleaned = cleanNigerianDigits(rawPhone, 'phone');
                setRecipientQuery(cleaned);
                showToast(`Selected ${contact?.name || cleaned}`);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }
        } catch {
            showToast('Could not open contacts');
        }
    };

    const handleCopyAccountNumber = async (acc: string) => {
        const ok = await safeCopyText(acc);
        if (ok) {
            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setCopiedAcc(true);
            showToast(`Copied ${acc}`);
            setTimeout(() => setCopiedAcc(false), 2000);
        }
    };

    // Cloud-Synced Favorite Beneficiary Toggle (syncs directly with Supabase `beneficiaries` table!)
    const handleToggleFavoriteBeneficiary = async () => {
        if (!accountNumber || !selectedBank || !accountName || !currentUserId || savingFavorite) return;
        setSavingFavorite(true);
        try {
            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            if (matchingCloudBeneficiary?.cloudId) {
                await supabase
                    .from('beneficiaries')
                    .delete()
                    .eq('id', matchingCloudBeneficiary.cloudId)
                    .eq('user_id', currentUserId);
                setCloudBankBeneficiaries((prev) => prev.filter((b) => b.cloudId !== matchingCloudBeneficiary.cloudId));
                showToast('Removed from Saved Beneficiaries');
            } else {
                const { data, error } = await supabase
                    .from('beneficiaries')
                    .insert({
                        user_id: currentUserId,
                        name: accountName.trim(),
                        bank_name: selectedBank.name,
                        account_number: accountNumber.trim(),
                        type: 'bank',
                    })
                    .select('id')
                    .single();
                if (!error && data) {
                    setCloudBankBeneficiaries((prev) => [
                        {
                            accountNumber: accountNumber.trim(),
                            accountName: accountName.trim(),
                            bankCode: selectedBank.code,
                            bankName: selectedBank.name,
                            lastUsed: Date.now(),
                            isCloudSaved: true,
                            cloudId: data.id,
                        },
                        ...prev,
                    ]);
                    await saveRecentBeneficiary(accountNumber.trim(), accountName.trim(), selectedBank.code, selectedBank.name);
                    showToast('Saved to Cloud Beneficiaries Vault ★');
                } else {
                    await saveRecentBeneficiary(accountNumber.trim(), accountName.trim(), selectedBank.code, selectedBank.name);
                    showToast('Saved to Recent Beneficiaries ★');
                }
            }
        } catch {
            showToast('Could not update favorite right now');
        } finally {
            setSavingFavorite(false);
        }
    };

    const handleShareBeneficiaryDetails = async (acc: string, bank: string, name: string) => {
        try {
            const text = `🏦 *Beneficiary Account Details*\n• Name: ${name}\n• Bank: ${bank}\n• Account Number: ${acc}\n• Network: NIBSS Instant Settlement\n• Via: ABU MAFHAL SUB`;
            if (Platform.OS === 'web') {
                await safeCopyText(text);
                showToast('Beneficiary details copied!');
            } else {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                await Share.share({ message: text, title: 'Beneficiary Account Details' });
            }
        } catch {}
    };

    const handleQuickAmountSelect = (val: number | 'max') => {
        if (val === 'max') {
            const feeForMax = activeTab === 'p2p' ? 0 : (userBalance < feeThreshold ? feeBelow10k : feeAbove10k);
            const cap = Math.min(Math.max(0, userBalance - feeForMax), maxSingleLimit, remainingDailyLimit);
            setAmount(cap > 0 ? String(Math.floor(cap)) : '0');
        } else {
            setAmount(String(val));
        }
        setTransferError(null);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // Debounced Bank Account Name Lookup
    useEffect(() => {
        const cleanAcc = accountNumber.trim();
        if (cleanAcc.length !== 10 || !selectedBank) {
            setAccountName('');
            setResolveError(null);
            setIsResolvingAccount(false);
            return;
        }
        const timer = setTimeout(() => {
            handleVerifyBeneficiary();
        }, 320);
        return () => clearTimeout(timer);
    }, [accountNumber, selectedBank, handleVerifyBeneficiary]);

    // Debounced Search for P2P Member (smart phone/email/username normalization)
    useEffect(() => {
        const raw = recipientQuery.trim();
        if (raw.length < 3) {
            setMatchedUser(null);
            setUserSearchError(null);
            return;
        }

        const timer = setTimeout(async () => {
            setIsSearchingUser(true);
            setUserSearchError(null);
            try {
                const cleanQuery = raw.replace(/^@/, '').replace(/\s+/g, '').toLowerCase();
                const cleanPhone = raw.replace(/\D/g, '');

                let filter = `email.ilike.${cleanQuery},username.ilike.${cleanQuery}`;
                if (cleanPhone.length >= 7) {
                    const last10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone.slice(-7);
                    filter += `,phone.ilike.%${last10}%`;
                }

                const { data, error } = await supabase
                    .from('profiles')
                    .select('id, full_name, email, phone, username')
                    .or(filter)
                    .limit(1)
                    .maybeSingle();

                if (error || !data) {
                    setUserSearchError('No Abu Mafhal member found with those details.');
                    setMatchedUser(null);
                } else if (data.id === currentUserId) {
                    setUserSearchError('You cannot transfer funds to your own wallet.');
                    setMatchedUser(null);
                } else {
                    setMatchedUser({
                        id: data.id,
                        full_name: data.full_name || 'Mafhal Member',
                        email: data.email || '',
                        phone: data.phone || '',
                        username: data.username || '',
                    });
                    setUserSearchError(null);
                    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                }
            } catch {
                setUserSearchError('Error searching member. Please retry.');
                setMatchedUser(null);
            } finally {
                setIsSearchingUser(false);
            }
        }, 340);

        return () => clearTimeout(timer);
    }, [recipientQuery, currentUserId]);

    // Quick Select Beneficiary Chip
    const handleSelectRecentBeneficiary = (b: RecentBeneficiary) => {
        const bankMatch = findBankMatch(b.bankName, b.bankCode) || {
            id: b.bankCode || b.bankName,
            code: b.bankCode,
            name: b.bankName,
            logo: VERIFIED_BANK_LOGOS[b.bankCode],
        };
        setActiveTab('bank');
        setSelectedBank(bankMatch);
        setAccountNumber(b.accountNumber);
        setAccountName(b.accountName);
        setResolveError(null);
        showToast(`Selected ${b.accountName.split(' ')[0]}`);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // 1-Tap Repeat Transfer ("Send Again") from History or Receipt Modal
    const handleRepeatTransfer = (info: {
        isP2P: boolean;
        accountNumber?: string;
        bankName?: string;
        bankCode?: string;
        accountName?: string;
        amount?: number;
    }) => {
        setSuccessModalVisible(false);
        if (info.isP2P) {
            setActiveTab('p2p');
            if (info.accountName) setRecipientQuery(info.accountName);
        } else {
            setActiveTab('bank');
            const bankMatch = findBankMatch(info.bankName, info.bankCode);
            if (bankMatch) setSelectedBank(bankMatch);
            if (info.accountNumber && info.accountNumber.replace(/\D/g, '').length === 10) {
                setAccountNumber(info.accountNumber.replace(/\D/g, ''));
            }
            if (info.accountName && bankMatch) setAccountName(info.accountName);
        }
        if (info.amount && info.amount >= MIN_TRANSFER_AMOUNT) {
            setAmount(String(Math.round(info.amount)));
        }
        guide.scrollViewRef.current?.scrollTo({ y: 200, animated: true });
        showToast('Transfer details loaded — confirm amount ⚡');
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    };

    // Open Past Receipt from History (uses real `tx.details`!)
    const handleOpenHistoryReceipt = (tx: any) => {
        const info = extractHistoryTxInfo(tx);
        setLastTxDetails({
            reference: tx.reference || `TXN-${tx.id}`,
            sessionId: info.sessionId,
            status: info.statusLabel,
            amount: info.transferAmt,
            fee: info.fee,
            totalDebit: info.totalDebit,
            recipient: info.accountName,
            bankName: info.bankName,
            accountNumber: info.accountNumber || ('••••' + (tx.reference ? String(tx.reference).slice(-4) : '0000')),
            type: info.isP2P ? 'p2p' : 'bank',
            newBalance: userBalance,
            date: new Date(tx.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
            narration: info.narration,
        });
        setSuccessModalVisible(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // Initiate Transfer (Opens Executive Confirmation Modal)
    const handleInitiateTransfer = () => {
        if (isDeviceVerified === false) {
            setShowDevice2FAModal(true);
            return;
        }
        if (isKycLoading) {
            showTransferNotice('Checking Account Status ⏳', 'Please wait a moment while your verification clearance loads.', false);
            return;
        }
        if (!isTier3Qualified) {
            showTransferNotice(
                'Tier 3 Verification Required 🔒',
                'Transfer Feature Locked: In compliance with financial security regulations, fund transfers require a Tier 3 Verified Account (Advanced Identity & Proof of Address).',
                false
            );
            return;
        }
        if (isTransferNotApplied) {
            showTransferNotice(
                'Transfer Activation Required 🛡️',
                'You are Tier 3 verified! Submit your Transfer Activation Application for Compliance Team approval.',
                false
            );
            return;
        }
        if (isTransferPending) {
            showTransferNotice(
                'Application Under Review ⏳',
                'Your Transfer Activation Application is currently being audited by our Compliance Team. Once approved, a mandatory 24-hour security cooldown begins before transfers unlock.',
                false
            );
            return;
        }
        if (isTransferRejected) {
            showTransferNotice(
                'Application Declined ❌',
                transferRejectionReason || 'Your Transfer Activation Application was declined. Please re-apply with corrected details.',
                false
            );
            return;
        }
        if (isTransferCooldownActive) {
            showTransferNotice(
                'Security Cooldown Active 🛡️',
                `Your transfer privilege has been approved! Transfers automatically unlock in ${formatRemainingTime(cooldownRemainingSeconds)}.`,
                false
            );
            return;
        }
        if (!isTransferUnlocked) {
            showTransferNotice('Transfer Locked 🔒', 'Transfers are currently locked for this account.', false);
            return;
        }
        if (userStatus && userStatus !== 'active') {
            showTransferNotice('Account Restricted ⚠️', 'Your account is currently restricted. Transfers are disabled. Please contact customer support.', false);
            return;
        }
        if (numAmount <= 0) {
            showTransferNotice('Amount Required', 'Please enter a valid transfer amount.', false);
            return;
        }
        if (numAmount < MIN_TRANSFER_AMOUNT) {
            showTransferNotice('Transfer Limit', `Minimum transfer amount is ₦${MIN_TRANSFER_AMOUNT.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.`, false);
            return;
        }
        if (exceedsSingleLimit) {
            showTransferNotice('Single Limit Exceeded', `Maximum single transfer limit for Tier ${effectiveTier} is ₦${maxSingleLimit.toLocaleString('en-NG')}.`, false);
            return;
        }
        if (exceedsDailyLimit) {
            showTransferNotice(
                'Daily Limit Exceeded',
                `Your remaining 24-hour transfer limit is ₦${remainingDailyLimit.toLocaleString('en-NG')} (Daily cap: ₦${dailyLimit.toLocaleString('en-NG')}).`,
                false
            );
            return;
        }
        if (totalDebit > userBalance) {
            showTransferNotice(
                'Insufficient Wallet Balance',
                `You need ₦${totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Transfer: ₦${numAmount.toLocaleString()} + Fee: ₦${transferFee.toLocaleString()}), but you have ₦${userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })} available.`,
                true
            );
            return;
        }
        if (activeTab === 'bank') {
            if (!selectedBank) {
                showTransferNotice('Select Bank', 'Please select the destination bank.', false);
                return;
            }
            if (accountNumber.trim().length !== 10) {
                showTransferNotice('Account Number', 'Please enter a valid 10-digit NUBAN account number.', false);
                return;
            }
            if (!accountName) {
                showTransferNotice('Verifying Account', 'Please wait for destination account name verification to complete.', false);
                return;
            }
        } else if (!matchedUser) {
            showTransferNotice('Recipient Required', 'Please enter recipient phone number, email, or username.', false);
            return;
        }

        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        setConfirmModalVisible(true);
    };

    // Execute Confirmed Transfer via Edge Function / RPC (100% Preserved Security Pipeline)
    const handleExecuteConfirmedTransfer = async (authPin?: string) => {
        setIsSubmitting(true);
        setTransferError(null);

        try {
            if (isKycLoading || !isTier3Qualified) {
                throw new Error('Transfer Feature Locked: Fund transfers require a Tier 3 Verified Account.');
            }
            if (isTransferNotApplied) {
                throw new Error('Transfer Activation Required: Please submit your Transfer Activation Application.');
            }
            if (isTransferPending) {
                throw new Error('Application Under Review: Your Transfer Activation Application is currently being audited.');
            }
            if (isTransferCooldownActive) {
                throw new Error(`Security Cooldown Active: Transfers will unlock in ${formatRemainingTime(cooldownRemainingSeconds)}.`);
            }
            if (!isTransferUnlocked) {
                throw new Error('Transfer Locked: Your account has not yet unlocked transfer privileges.');
            }
            if (userStatus && userStatus !== 'active') {
                throw new Error('Your account is currently restricted. Transfers are disabled.');
            }

            const currentTotalDebit = totalDebit;
            const currentAmount = numAmount;
            const currentNarration = note.trim();

            if (currentAmount < MIN_TRANSFER_AMOUNT) {
                throw new Error(`Minimum transfer amount is ₦${MIN_TRANSFER_AMOUNT.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.`);
            }

            if (activeTab === 'p2p') {
                let p2pResult = await supabase.rpc('execute_wallet_transfer', {
                    sender_id: currentUserId,
                    target_id: matchedUser!.id,
                    amount: currentAmount,
                    note: currentNarration || 'Wallet transfer via Abu Mafhal Hub',
                    p_pin: authPin || '',
                });

                if (p2pResult.error) {
                    p2pResult = await supabase.rpc('execute_p2p_transfer', {
                        target_id: matchedUser!.id,
                        amount: currentAmount,
                        note: currentNarration || 'Wallet transfer via Abu Mafhal Hub',
                        p_pin: authPin || '',
                    });
                }

                const { data, error } = p2pResult;
                if (error) throw new Error(error.message || 'P2P transfer failed.');
                if (data && data.success === false) throw new Error(data.message || 'P2P transfer failed.');

                const newBal = data?.new_balance ?? Math.max(0, userBalance - currentAmount);
                setUserBalance(newBal);
                const p2pRef = data?.reference || `TRF-P2P-${Date.now()}`;

                createAppNotification(
                    currentUserId,
                    `Debit Alert: ₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`,
                    `₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} transferred to ${matchedUser!.full_name}. Ref: ${p2pRef}`,
                    'transfer',
                    'high',
                    { type: 'p2p_debit', amount: currentAmount, recipient: matchedUser!.full_name, reference: p2pRef }
                );

                if (matchedUser?.id) {
                    createAppNotification(
                        matchedUser.id,
                        `Credit Alert: ₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`,
                        `You received ₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} from ${currentUserName || 'Abu Mafhal Hub User'}.`,
                        'transfer',
                        'high',
                        { type: 'p2p_credit', amount: currentAmount, sender: currentUserName, reference: p2pRef }
                    );
                }

                await saveRecentP2P(matchedUser!.id, matchedUser!.full_name, matchedUser!.phone || matchedUser!.email || matchedUser!.username || '');

                try {
                    const { data: prof } = await supabase.from('profiles').select('balance').eq('id', currentUserId).maybeSingle();
                    if (prof && prof.balance !== undefined && prof.balance !== null) {
                        setUserBalance(Number(prof.balance));
                    }
                } catch {}

                setLastTxDetails({
                    reference: p2pRef,
                    sessionId: data?.reference,
                    status: 'SUCCESSFUL',
                    amount: currentAmount,
                    fee: 0,
                    totalDebit: currentAmount,
                    recipient: matchedUser!.full_name,
                    bankName: 'Abu Mafhal Member',
                    accountNumber: matchedUser!.phone || matchedUser!.email,
                    type: 'p2p',
                    newBalance: newBal,
                    date: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
                    narration: currentNarration,
                });
            } else {
                const { data, error } = await supabase.functions.invoke('payment-webhook', {
                    body: {
                        action: 'execute_bank_transfer',
                        userId: currentUserId,
                        user_id: currentUserId,
                        bankCode: selectedBank!.code,
                        bank_code: selectedBank!.code,
                        bankName: selectedBank!.name,
                        bank_name: selectedBank!.name,
                        accountNumber: accountNumber.trim(),
                        account_number: accountNumber.trim(),
                        accountName: accountName.trim(),
                        account_name: accountName.trim(),
                        amount: currentAmount,
                        fee: transferFee,
                        totalDebit: currentTotalDebit,
                        total_debit: currentTotalDebit,
                        narration: currentNarration || `Transfer to ${accountName.trim()}`,
                        provider: settings?.transfer_provider || 'flutterwave',
                        pin: authPin || '',
                    },
                });

                if (error) {
                    throw new Error(error.message || 'Bank settlement connection failed. No funds were debited from your wallet.');
                }
                if (!data || data.success !== true || !data.dispatched) {
                    throw new Error(data?.message || 'Bank transfer was not accepted by the payment gateway. Your wallet was NOT charged.');
                }
                if (String(data.status || '').toUpperCase() === 'FAILED' || String(data.status || '').toUpperCase() === 'REJECTED') {
                    throw new Error(data?.message || 'Bank gateway rejected the transfer. Your wallet was NOT charged.');
                }

                const finalNewBal = data?.new_balance ?? Math.max(0, userBalance - currentTotalDebit);
                setUserBalance(finalNewBal);
                const bankTxRef = data?.reference || `WTH-${Date.now()}`;

                createAppNotification(
                    currentUserId,
                    `Debit Alert: ₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`,
                    `₦${currentAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} sent to ${accountName.trim()} (${selectedBank!.name}). Ref: ${bankTxRef}`,
                    'transfer',
                    'high',
                    {
                        type: 'bank_debit',
                        amount: currentAmount,
                        fee: transferFee,
                        totalDebit: currentTotalDebit,
                        recipient: accountName.trim(),
                        bank: selectedBank!.name,
                        accountNumber: accountNumber.trim(),
                        reference: bankTxRef,
                    }
                );

                try {
                    const { data: prof } = await supabase.from('profiles').select('balance').eq('id', currentUserId).maybeSingle();
                    if (prof && prof.balance !== undefined && prof.balance !== null) {
                        setUserBalance(Number(prof.balance));
                    }
                } catch {}

                await saveRecentBeneficiary(accountNumber.trim(), accountName.trim(), selectedBank!.code, selectedBank!.name);

                setLastTxDetails({
                    reference: bankTxRef,
                    sessionId: data?.session_id || data?.reference || undefined,
                    status: (data?.status || 'SUCCESSFUL').toUpperCase(),
                    amount: currentAmount,
                    fee: transferFee,
                    totalDebit: currentTotalDebit,
                    recipient: accountName.trim(),
                    bankName: selectedBank!.name,
                    bankCode: selectedBank!.code,
                    accountNumber: accountNumber.trim(),
                    type: 'bank',
                    newBalance: finalNewBal,
                    date: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
                    narration: currentNarration,
                });
            }

            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            if (currentUserId) fetchTransferHistory(currentUserId);

            // Reset form
            setAmount('');
            setNote('');
            setRecipientQuery('');
            setMatchedUser(null);
            setAccountNumber('');
            setAccountName('');
            setTransferError(null);
            setIsSubmitting(false);

            setTimeout(() => setSuccessModalVisible(true), 240);
        } catch (err: any) {
            console.error('Transfer execution error:', err);
            const rawMsg = err.message || 'Unable to complete transfer. Your wallet balance was NOT charged.';
            const notice = formatUserFacingTransferError(rawMsg, totalDebit, userBalance);
            setTransferError(notice.message);
            setIsSubmitting(false);

            if (currentUserId) {
                try {
                    const { data: prof } = await supabase.from('profiles').select('balance').eq('id', currentUserId).maybeSingle();
                    if (prof && prof.balance !== undefined && prof.balance !== null) {
                        setUserBalance(Number(prof.balance));
                    }
                } catch {}
            }

            setTimeout(() => showTransferNotice(notice.title, notice.message, notice.isUserBalance), 150);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Direct PDF or PNG Share (Works on BOTH Mobile & Web!)
    const handleShareReceiptFormat = async (format: 'pdf' | 'png') => {
        if (!lastTxDetails || isSharingFile) return;
        const exportData = buildExportReceiptData(lastTxDetails, currentUserName);
        if (Platform.OS === 'web') {
            setExportReceiptData(exportData);
            setExportModalVisible(true);
            return;
        }
        try {
            setIsSharingFile(true);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            let capturedUri: string | undefined;
            if (format === 'png' && receiptViewShotRef.current?.capture) {
                capturedUri = await receiptViewShotRef.current.capture();
            }
            await shareReceiptFile(exportData, format, capturedUri);
        } catch {
            showToast(`Could not prepare ${format.toUpperCase()} receipt`);
        } finally {
            setIsSharingFile(false);
        }
    };

    const handleOpenExportModal = () => {
        if (!lastTxDetails) return;
        setExportReceiptData(buildExportReceiptData(lastTxDetails, currentUserName));
        setExportModalVisible(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    const handleCopyReference = async (ref: string) => {
        const ok = await safeCopyText(ref);
        if (ok) {
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setCopiedRef(true);
            showToast('Reference copied!');
            setTimeout(() => setCopiedRef(false), 2000);
        }
    };

    const filteredBanks = useMemo(() => {
        const q = bankSearchText.trim().toLowerCase();
        if (!q) return banksList;
        return banksList.filter(
            (b) => b.name.toLowerCase().includes(q) || b.code.includes(q) || (b.slug && b.slug.toLowerCase().includes(q))
        );
    }, [banksList, bankSearchText]);

    const popularBanks = useMemo(() => banksList.slice(0, 8), [banksList]);

    const filteredHistory = useMemo(() => {
        if (historyFilter === 'all') return transferHistory;
        if (historyFilter === 'p2p') return transferHistory.filter((tx) => tx.type === 'transfer');
        return transferHistory.filter((tx) => tx.type !== 'transfer');
    }, [transferHistory, historyFilter]);

    // ─── Compliance Gate Renderer ─────────────────────────────────────────────
    const renderTransferComplianceGate = () => {
        if (isKycLoading) {
            return (
                <View style={[s.gateCard, { borderColor: T.borderLight, backgroundColor: T.surfaceMuted, alignItems: 'center' }]}>
                    <ActivityIndicator size="small" color={T.goldDark} />
                    <Text style={[s.gateSub, { marginTop: 8, textAlign: 'center', color: T.textMuted }]}>
                        Verifying Transfer Security Clearance...
                    </Text>
                </View>
            );
        }

        if (!isTier3Qualified) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#FFF5F5', borderColor: '#FECACA', borderBottomColor: '#EF4444' }]}>
                    <View style={s.gateHeaderRow}>
                        <View style={[s.gateIconCircle, { backgroundColor: '#FEE2E2' }]}>
                            <Ionicons name="lock-closed" size={18} color={T.danger} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: '#991B1B' }]}>Transfer Privilege Locked</Text>
                                <View style={[s.gatePill, { backgroundColor: T.danger }]}>
                                    <Text style={s.gatePillText}>TIER {userKycTier || 1}</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#7F1D1D' }]}>
                                Fund transfers require a Tier 3 Verified Account (Advanced Identity & Proof of Address). Upgrade now to unlock transfers.
                            </Text>
                        </View>
                    </View>
                    <TouchableOpacity onPress={() => router.push('/(app)/kyc' as any)} style={s.gateGoldBtn} activeOpacity={0.85}>
                        <Ionicons name="shield-checkmark" size={15} color={T.navyDark} />
                        <Text style={s.gateGoldBtnText}>UPGRADE TO TIER 3 NOW</Text>
                        <Ionicons name="arrow-forward" size={14} color={T.navyDark} />
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferNotApplied) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#FFFBEB', borderColor: T.goldBorder, borderBottomColor: T.goldDark }]}>
                    <View style={s.gateHeaderRow}>
                        <View style={[s.gateIconCircle, { backgroundColor: T.goldSoft }]}>
                            <Ionicons name="document-text" size={18} color={T.goldDark} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: T.goldDeep }]}>Activation Required</Text>
                                <View style={[s.gatePill, { backgroundColor: T.emerald }]}>
                                    <Text style={s.gatePillText}>TIER 3 READY</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#78350F' }]}>
                                You are Tier 3 verified! Submit your Transfer Activation Application for Compliance Team approval.
                            </Text>
                        </View>
                    </View>
                    <TouchableOpacity
                        onPress={() => setShowActivationModal(true)}
                        style={[s.gateGoldBtn, { backgroundColor: T.navy, borderColor: T.gold }]}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="create-outline" size={15} color={T.gold} />
                        <Text style={[s.gateGoldBtnText, { color: '#FFFFFF' }]}>APPLY FOR TRANSFER ACTIVATION</Text>
                        <Ionicons name="arrow-forward" size={14} color={T.gold} />
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferPending) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', borderBottomColor: T.emerald }]}>
                    <View style={s.gateHeaderRow}>
                        <View style={[s.gateIconCircle, { backgroundColor: '#DCFCE7' }]}>
                            <Ionicons name="hourglass-outline" size={18} color="#15803D" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: '#166534' }]}>Application Under Review</Text>
                                <View style={[s.gatePill, { backgroundColor: T.goldDark }]}>
                                    <Text style={s.gatePillText}>PENDING</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#14532D' }]}>
                                Our Compliance Team is auditing your application. Once approved, a mandatory 24-hour security cooldown begins before transfers unlock.
                            </Text>
                        </View>
                    </View>
                </View>
            );
        }

        if (isTransferRejected) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderBottomColor: T.danger }]}>
                    <View style={s.gateHeaderRow}>
                        <View style={[s.gateIconCircle, { backgroundColor: '#FEE2E2' }]}>
                            <Ionicons name="close-circle" size={18} color={T.danger} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[s.gateTitle, { color: '#991B1B' }]}>Activation Declined</Text>
                            <Text style={[s.gateSub, { color: '#7F1D1D' }]}>
                                {transferRejectionReason ? `Reason: ${transferRejectionReason}` : 'Please review your compliance details and submit a fresh application.'}
                            </Text>
                        </View>
                    </View>
                    <TouchableOpacity
                        onPress={() => setShowActivationModal(true)}
                        style={[s.gateGoldBtn, { backgroundColor: T.danger }]}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="refresh-outline" size={15} color="#FFFFFF" />
                        <Text style={[s.gateGoldBtnText, { color: '#FFFFFF' }]}>RE-APPLY FOR ACTIVATION</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferCooldownActive) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#FFFBEB', borderColor: T.gold, borderBottomColor: T.goldDark }]}>
                    <View style={s.gateHeaderRow}>
                        <View style={[s.gateIconCircle, { backgroundColor: T.goldSoft }]}>
                            <Ionicons name="shield-checkmark" size={20} color={T.goldDark} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: T.goldDeep }]}>Approved • Security Cooldown</Text>
                                <View style={[s.gatePill, { backgroundColor: T.goldDark }]}>
                                    <Text style={s.gatePillText}>24H BUFFER</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#78350F' }]}>
                                Your transfer privilege is approved! Mandatory anti-theft maturation timer active:
                            </Text>
                        </View>
                    </View>
                    <View style={s.cooldownClockBox}>
                        <Text style={s.cooldownClockLbl}>AUTOMATICALLY UNLOCKS IN</Text>
                        <Text style={s.cooldownClockVal}>{formatRemainingTime(cooldownRemainingSeconds)}</Text>
                        <Text style={s.cooldownClockDate}>
                            Unlock Time: {new Date(transferUnlockAt!).toLocaleString()}
                        </Text>
                    </View>
                </View>
            );
        }

        return null;
    };

    // ─── Primary Submit CTA Button ────────────────────────────────────────────
    const renderSubmitButton = (tabType: 'bank' | 'p2p') => {
        const isBank = tabType === 'bank';
        if (isSubmitting) {
            return (
                <TouchableOpacity style={[s.submitBtn, s.submitBtnActive]} disabled activeOpacity={1}>
                    <ActivityIndicator color={T.gold} size="small" />
                    <Text style={[s.submitBtnText, { marginLeft: 8 }]}>DISPATCHING TRANSFER...</Text>
                </TouchableOpacity>
            );
        }
        if (isKycLoading) {
            return (
                <TouchableOpacity style={[s.submitBtn, s.submitBtnDisabled]} disabled activeOpacity={1}>
                    <ActivityIndicator color={T.textMuted} size="small" />
                    <Text style={[s.submitBtnText, s.submitBtnTextDisabled, { marginLeft: 8 }]}>CHECKING CLEARANCE...</Text>
                </TouchableOpacity>
            );
        }
        if (!isTier3Qualified) {
            return (
                <TouchableOpacity onPress={() => router.push('/(app)/kyc' as any)} style={[s.submitBtn, { backgroundColor: '#B45309', borderBottomColor: '#78350F' }]} activeOpacity={0.85}>
                    <Ionicons name="lock-closed" size={16} color="#FFFFFF" />
                    <Text style={s.submitBtnText}>UPGRADE TO TIER 3 TO TRANSFER</Text>
                </TouchableOpacity>
            );
        }
        if (isTransferNotApplied) {
            return (
                <TouchableOpacity onPress={() => setShowActivationModal(true)} style={[s.submitBtn, { backgroundColor: T.goldDark, borderBottomColor: '#92400E' }]} activeOpacity={0.85}>
                    <Ionicons name="document-text" size={16} color="#FFFFFF" />
                    <Text style={s.submitBtnText}>APPLY FOR TRANSFER ACTIVATION</Text>
                </TouchableOpacity>
            );
        }
        if (isTransferPending) {
            return (
                <TouchableOpacity style={[s.submitBtn, { backgroundColor: '#475569', borderBottomColor: '#334155' }]} disabled activeOpacity={1}>
                    <Ionicons name="hourglass-outline" size={16} color="#FFFFFF" />
                    <Text style={s.submitBtnText}>APPLICATION UNDER REVIEW</Text>
                </TouchableOpacity>
            );
        }
        if (isTransferRejected) {
            return (
                <TouchableOpacity onPress={() => setShowActivationModal(true)} style={[s.submitBtn, { backgroundColor: T.danger, borderBottomColor: '#991B1B' }]} activeOpacity={0.85}>
                    <Ionicons name="refresh-circle" size={17} color="#FFFFFF" />
                    <Text style={s.submitBtnText}>RE-APPLY FOR TRANSFER ACTIVATION</Text>
                </TouchableOpacity>
            );
        }
        if (isTransferCooldownActive) {
            return (
                <TouchableOpacity style={[s.submitBtn, { backgroundColor: T.goldSoft, borderWidth: 1.5, borderColor: T.gold, borderBottomColor: T.goldDark }]} disabled activeOpacity={1}>
                    <Ionicons name="timer-outline" size={17} color={T.goldDark} />
                    <Text style={[s.submitBtnText, { color: T.goldDeep }]}>
                        UNLOCKS IN {formatRemainingTime(cooldownRemainingSeconds)}
                    </Text>
                </TouchableOpacity>
            );
        }

        const btnLabel =
            numAmount > 0 && numAmount < MIN_TRANSFER_AMOUNT
                ? `MINIMUM IS ₦${MIN_TRANSFER_AMOUNT}`
                : exceedsSingleLimit
                ? `MAX SINGLE LIMIT ₦${maxSingleLimit.toLocaleString()}`
                : exceedsDailyLimit
                ? 'EXCEEDS DAILY LIMIT'
                : insufficientBalance
                ? 'INSUFFICIENT WALLET BALANCE'
                : isFormValid
                ? (isBank
                    ? `SEND ₦${numAmount.toLocaleString('en-NG')} TO BANK`
                    : `SEND ₦${numAmount.toLocaleString('en-NG')} (₦0 FEE)`)
                : (isBank ? 'COMPLETE RECIPIENT & AMOUNT' : 'SELECT MEMBER & AMOUNT');

        return (
            <TouchableOpacity
                onPress={handleInitiateTransfer}
                style={[s.submitBtn, isFormValid ? s.submitBtnActive : s.submitBtnDisabled]}
                disabled={!isFormValid}
                activeOpacity={0.85}
            >
                <Ionicons
                    name={isBank ? 'paper-plane' : 'flash'}
                    size={17}
                    color={isFormValid ? T.gold : T.textMuted}
                />
                <Text style={[s.submitBtnText, !isFormValid && s.submitBtnTextDisabled]}>
                    {btnLabel}
                </Text>
                {isFormValid && <Ionicons name="arrow-forward-circle" size={18} color={T.gold} />}
            </TouchableOpacity>
        );
    };

    // ─── Shared Amount, Narration & Breakdown Studio ──────────────────────────
    const renderAmountAndNarrationStudio = () => (
        <View style={s.amountStudioWrap}>
            <View style={s.fieldHeaderRow}>
                <Text style={s.fieldLabel}>{activeTab === 'bank' ? '3. Transfer Amount (NGN)' : '2. Transfer Amount (NGN)'}</Text>
                <Text style={s.fieldLimitHint}>
                    Avail: ₦{userBalance.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
                </Text>
            </View>

            {/* Big Hero ₦ Input */}
            <View style={[
                s.heroAmountBox,
                numAmount >= MIN_TRANSFER_AMOUNT && !insufficientBalance && !exceedsSingleLimit && !exceedsDailyLimit && s.heroAmountBoxActive,
                (insufficientBalance || exceedsSingleLimit || exceedsDailyLimit) && s.heroAmountBoxError,
            ]}>
                <View style={s.heroCurrencyBadge}>
                    <Text style={s.heroCurrencyTxt}>₦</Text>
                </View>
                <TextInput
                    style={s.heroAmountInput}
                    placeholder="0.00"
                    placeholderTextColor="#94A3B8"
                    value={amount}
                    onChangeText={(t) => {
                        setAmount(t.replace(/[^0-9.]/g, ''));
                        setTransferError(null);
                    }}
                    keyboardType="decimal-pad"
                />
                {amount ? (
                    <TouchableOpacity onPress={() => setAmount('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                ) : null}
            </View>

            {/* Formatted Amount & Validation Notices */}
            {numAmount > 0 && numAmount < MIN_TRANSFER_AMOUNT && (
                <View style={s.inlineWarnRow}>
                    <Ionicons name="alert-circle" size={14} color={T.danger} />
                    <Text style={s.inlineWarnTxt}>Minimum transfer amount is ₦{MIN_TRANSFER_AMOUNT}.00</Text>
                </View>
            )}

            {exceedsSingleLimit && (
                <View style={s.inlineWarnRow}>
                    <Ionicons name="shield-outline" size={14} color={T.danger} />
                    <Text style={s.inlineWarnTxt}>
                        Single transfer cap for Tier {effectiveTier} is ₦{maxSingleLimit.toLocaleString('en-NG')}.
                    </Text>
                </View>
            )}

            {!exceedsSingleLimit && exceedsDailyLimit && (
                <View style={s.inlineWarnRow}>
                    <Ionicons name="speedometer-outline" size={14} color={T.danger} />
                    <Text style={s.inlineWarnTxt}>
                        Exceeds your remaining 24h limit of ₦{remainingDailyLimit.toLocaleString('en-NG')}.
                    </Text>
                </View>
            )}

            {insufficientBalance && (
                <View style={s.insufficientCard}>
                    <View style={s.insufficientIconWrap}>
                        <Ionicons name="wallet-outline" size={17} color={T.danger} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={s.insufficientTitle}>Insufficient Wallet Balance</Text>
                        <Text style={s.insufficientText}>
                            Need ₦{totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })} • Have ₦{userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={s.topupSmallBtn}
                        onPress={() => router.push('/(app)/wallet' as any)}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="add-circle" size={14} color={T.gold} />
                        <Text style={s.topupSmallBtnText}>Fund</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Single Clean 3D Quick-Amount Grid (NO duplicate rows!) */}
            <View style={s.quickGrid}>
                {QUICK_AMOUNTS.map((amt) => {
                    const active = amount === String(amt);
                    return (
                        <TouchableOpacity
                            key={amt}
                            onPress={() => handleQuickAmountSelect(amt)}
                            style={[s.quickPill, active && s.quickPillActive]}
                            activeOpacity={0.75}
                        >
                            <Text style={[s.quickPillTxt, active && s.quickPillTxtActive]}>
                                ₦{amt >= 1000 ? `${amt / 1000}k` : amt}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
                <TouchableOpacity
                    onPress={() => handleQuickAmountSelect('max')}
                    style={[s.quickPill, s.quickPillMax]}
                    activeOpacity={0.75}
                >
                    <Text style={s.quickPillMaxTxt}>MAX</Text>
                </TouchableOpacity>
            </View>

            {/* Narration + Presets */}
            <Text style={[s.fieldLabel, { marginTop: 12 }]}>Narration / Remark (Optional)</Text>
            <View style={s.inputBox}>
                <Ionicons name="chatbox-ellipses-outline" size={15} color={T.textMuted} style={{ marginRight: 8 }} />
                <TextInput
                    style={s.textInput}
                    placeholder="What is this transfer for?"
                    placeholderTextColor="#94A3B8"
                    value={note}
                    onChangeText={setNote}
                    maxLength={80}
                />
                {note ? (
                    <TouchableOpacity onPress={() => setNote('')}>
                        <Ionicons name="close-circle" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                ) : null}
            </View>

            <View style={s.presetRow}>
                {NARRATION_PRESETS.map((p) => {
                    const active = note === p;
                    return (
                        <TouchableOpacity
                            key={p}
                            onPress={() => {
                                setNote(p);
                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            }}
                            style={[s.presetChip, active && s.presetChipActive]}
                            activeOpacity={0.7}
                        >
                            <Text style={[s.presetChipTxt, active && s.presetChipTxtActive]}>{p}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Live Financial Summary & Remaining Balance Card */}
            {numAmount > 0 && (
                <View style={s.summaryCard}>
                    <View style={s.summaryRow}>
                        <Text style={s.summaryLbl}>Transfer Amount</Text>
                        <Text style={s.summaryVal}>₦{numAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                    </View>
                    <View style={s.summaryRow}>
                        <Text style={s.summaryLbl}>Settlement Fee</Text>
                        <Text style={[s.summaryVal, { color: activeTab === 'p2p' ? T.emeraldDark : T.goldDark, fontWeight: '900' }]}>
                            {activeTab === 'p2p' ? '₦0.00 (FREE)' : `₦${transferFee.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
                        </Text>
                    </View>
                    <View style={s.summaryDivider} />
                    <View style={s.summaryRow}>
                        <Text style={s.summaryTotalLbl}>Total Wallet Debit</Text>
                        <Text style={s.summaryTotalVal}>₦{totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</Text>
                    </View>
                    <View style={s.summaryBalanceAfterRow}>
                        <Ionicons
                            name={insufficientBalance ? 'alert-circle' : 'checkmark-circle'}
                            size={13}
                            color={insufficientBalance ? T.danger : T.emeraldDark}
                        />
                        <Text style={[s.summaryBalanceAfterTxt, { color: insufficientBalance ? T.danger : T.emeraldDark }]}>
                            {insufficientBalance
                                ? 'Top up wallet to cover total debit'
                                : `Balance after transfer: ₦${remainingAfterDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
                        </Text>
                    </View>
                </View>
            )}
        </View>
    );

    // ─── Device 2FA Loading Splash ────────────────────────────────────────────
    if (isDeviceVerified === null) {
        return (
            <View style={s.lockScreenWrap}>
                <StatusBar style="light" />
                <LinearGradient colors={[T.navyDark, T.navy, T.navyMid]} style={s.lockHeroCard}>
                    <View style={s.lockShieldWrap}>
                        <ActivityIndicator size="large" color={T.gold} />
                    </View>
                    <Text style={s.lockTitle}>Securing Transfer Channel</Text>
                    <Text style={s.lockSub}>Verifying Device 2FA & NIBSS Encryption...</Text>
                </LinearGradient>
            </View>
        );
    }

    // ─── Upgraded 3D Navy & Gold Device 2FA Fortress Screen ───────────────────
    if (isDeviceVerified === false) {
        return (
            <View style={s.lockScreenWrap}>
                <StatusBar style="light" />
                <LinearGradient colors={[T.navyDark, T.navy, T.navyMid]} style={s.lockHeroCard}>
                    <View style={s.lockShieldWrap}>
                        <Ionicons name="shield-checkmark" size={34} color={T.gold} />
                    </View>
                    <View style={s.lockBadge}>
                        <Ionicons name="lock-closed" size={10} color={T.gold} />
                        <Text style={s.lockBadgeTxt}>NEW DEVICE PROTECTION</Text>
                    </View>
                    <Text style={s.lockTitle}>Device Authorization Required</Text>
                    <Text style={s.lockSub}>
                        To protect your funds against unauthorized transfers, please complete a quick one-time security check for this device.
                    </Text>

                    <TouchableOpacity
                        onPress={() => setShowDevice2FAModal(true)}
                        style={s.lockPrimaryBtn}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="finger-print" size={18} color={T.navyDark} />
                        <Text style={s.lockPrimaryBtnTxt}>AUTHORIZE THIS DEVICE</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() => router.replace('/(app)/dashboard')}
                        style={s.lockSecondaryBtn}
                        activeOpacity={0.75}
                    >
                        <Ionicons name="arrow-back" size={14} color="#CBD5E1" />
                        <Text style={s.lockSecondaryBtnTxt}>Return to Dashboard</Text>
                    </TouchableOpacity>
                </LinearGradient>

                <Device2FAModal
                    visible={showDevice2FAModal && isDeviceVerified === false && !!currentUserId}
                    userId={currentUserId}
                    userEmail={currentUserEmail}
                    onVerified={() => {
                        setIsDeviceVerified(true);
                        setShowDevice2FAModal(false);
                    }}
                    onCancel={() => {
                        setShowDevice2FAModal(false);
                        router.replace('/(app)/dashboard');
                    }}
                />
            </View>
        );
    }

    const recipientReady = activeTab === 'bank' ? Boolean(selectedBank && accountName) : Boolean(matchedUser);
    const amountReady = numAmount >= MIN_TRANSFER_AMOUNT && !insufficientBalance && !exceedsSingleLimit && !exceedsDailyLimit;
    const headerProgressRatio = isFormValid ? 1 : amountReady ? 0.72 : recipientReady ? 0.5 : 0.25;

    const entranceStyle = {
        opacity: entranceAnim,
        transform: [
            {
                translateY: entranceAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [14, 0],
                }),
            },
        ],
    };

    return (
        <View style={s.container}>
            <StatusBar style="light" />

            {/* ── FLAGSHIP 3D ROYAL NAVY & GOLD HEADER ── */}
            <NinFlagshipHeader
                title="Transfer Funds"
                badge={activeTab === 'p2p' ? '₦0 P2P LIVE' : 'NIBSS LIVE'}
                badgeColor="#4ADE80"
                icon="paper-plane"
                balance={userBalance}
                onBack={() => router.back()}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(bottomY) => {
                    guide.headerBottomRef.current = bottomY;
                }}
                steps={[
                    { n: '1', label: 'Recipient', done: recipientReady, active: !recipientReady },
                    { n: '2', label: 'Amount', done: amountReady, active: recipientReady && !amountReady },
                    { n: '3', label: 'Authorize', done: isFormValid, active: recipientReady && amountReady },
                ]}
                progressRatio={headerProgressRatio}
                progressComplete={isFormValid}
                subBar={
                    <View style={s.headerSubRow}>
                        <View style={s.headerSubLeft}>
                            <Ionicons name="shield-checkmark" size={12} color="#4ADE80" />
                            <Text style={s.headerSubText}>256-Bit Bank Settlement • Instant</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {userBalance > 0 && isTransferUnlocked && (
                                <TouchableOpacity
                                    onPress={() => handleQuickAmountSelect('max')}
                                    style={s.headerMaxPill}
                                    activeOpacity={0.8}
                                >
                                    <Text style={s.headerMaxPillTxt}>MAX</Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity onPress={fetchUserData} style={s.headerSyncPill} activeOpacity={0.8}>
                                <Ionicons
                                    name="sync-outline"
                                    size={12.5}
                                    color="#FDE68A"
                                    style={loadingBalance ? { transform: [{ rotate: '45deg' }] } : undefined}
                                />
                                <Text style={s.headerSyncPillTxt}>Sync</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                }
            />

            {/* ── MAIN SCROLLABLE BODY ── */}
            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                style={s.scrollArea}
                contentContainerStyle={[
                    s.scrollContent,
                    Platform.OS === 'web' && s.webContainer,
                    { paddingBottom: Math.max(insets.bottom + 115, 130) },
                ]}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={async () => {
                            setRefreshing(true);
                            await fetchUserData();
                            setRefreshing(false);
                        }}
                        tintColor={T.navy}
                    />
                }
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <Animated.View style={entranceStyle}>
                    {/* ── 3D FLIPPABLE METALLIC NIBSS TRANSFER PASS ── */}
                    <Animated.View
                        ref={guide.registerTarget('pass')}
                        collapsable={false}
                        onLayout={guide.registerLayoutY('pass')}
                        style={[s.transferPassOuter, guide.getSpotlightAnimStyle('pass')]}
                    >
                        {/* FRONT FACE */}
                        <Animated.View
                            pointerEvents={passFlipped ? 'none' : 'auto'}
                            style={[
                                s.transferPassFace,
                                {
                                    opacity: passFrontOpacity,
                                    transform: [{ perspective: 1100 }, { rotateY: passFrontRotate }],
                                },
                            ]}
                        >
                            <TouchableOpacity activeOpacity={0.96} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                                <LinearGradient
                                    colors={[T.navyDark, '#0F2254', '#1B3A82']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.transferPassFrontGrad}
                                >
                                    <View pointerEvents="none" style={s.passOrbTopRight} />
                                    <View pointerEvents="none" style={s.passOrbBottomLeft} />

                                    <View style={s.passTopRow}>
                                        <View style={s.passStatusPill}>
                                            <View style={[s.passStatusDot, { backgroundColor: isTransferUnlocked ? '#4ADE80' : T.gold }]} />
                                            <Text style={s.passStatusText}>
                                                {isTransferUnlocked
                                                    ? 'NIBSS INSTANT ACTIVE'
                                                    : isTransferCooldownActive
                                                    ? '24H SECURITY BUFFER'
                                                    : isTransferPending
                                                    ? 'UNDER REVIEW'
                                                    : `TIER ${effectiveTier} GATE`}
                                            </Text>
                                        </View>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <TouchableOpacity
                                                onPress={() => setShowBalance(!showBalance)}
                                                style={s.passEyeBtn}
                                                activeOpacity={0.75}
                                            >
                                                <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={14} color="#FDE68A" />
                                            </TouchableOpacity>
                                            <TouchableOpacity onPress={handleTogglePassFlip} style={s.passFlipChip} activeOpacity={0.8}>
                                                <Ionicons name="sync" size={11} color="#FDE68A" />
                                                <Text style={s.passFlipChipTxt}>Limits 3D</Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>

                                    <View>
                                        <Text style={s.passLabel}>AVAILABLE TRANSFER WALLET</Text>
                                        <Text style={s.passBalanceMain}>
                                            {showBalance
                                                ? `₦${userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                                                : '₦ ••••••••'}
                                        </Text>
                                    </View>

                                    {/* Quick Action Bar directly on Pass */}
                                    <View style={s.passQuickActionRow}>
                                        <TouchableOpacity
                                            onPress={() => router.push('/(app)/wallet' as any)}
                                            style={s.passQuickPill}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="add-circle" size={13} color={T.gold} />
                                            <Text style={s.passQuickPillTxt}>Fund</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => router.push('/(app)/qr-pay' as any)}
                                            style={s.passQuickPill}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="qr-code" size={12.5} color="#38BDF8" />
                                            <Text style={s.passQuickPillTxt}>QR Pay</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => router.push('/(app)/beneficiaries' as any)}
                                            style={s.passQuickPill}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="people" size={12.5} color="#4ADE80" />
                                            <Text style={s.passQuickPillTxt}>Vault ({cloudBankBeneficiaries.length})</Text>
                                        </TouchableOpacity>
                                    </View>
                                </LinearGradient>
                            </TouchableOpacity>
                        </Animated.View>

                        {/* BACK FACE: LIVE FEE SCHEDULE + 24H DAILY LIMIT METER */}
                        <Animated.View
                            pointerEvents={passFlipped ? 'auto' : 'none'}
                            style={[
                                s.transferPassFace,
                                s.transferPassFaceBack,
                                {
                                    opacity: passBackOpacity,
                                    transform: [{ perspective: 1100 }, { rotateY: passBackRotate }],
                                },
                            ]}
                        >
                            <TouchableOpacity activeOpacity={0.96} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                                <LinearGradient
                                    colors={['#061A2C', '#0A2E47', '#064E3B']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.transferPassBackGrad}
                                >
                                    <View style={s.passTopRow}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                            <Ionicons name="speedometer" size={13} color="#34D399" />
                                            <Text style={[s.passStatusText, { color: '#A7F3D0' }]}>
                                                FEES &amp; TIER {effectiveTier} LIMITS
                                            </Text>
                                        </View>
                                        <View style={[s.passFlipChip, { borderColor: 'rgba(52, 211, 153, 0.5)' }]}>
                                            <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                                            <Text style={[s.passFlipChipTxt, { color: '#A7F3D0' }]}>Return</Text>
                                        </View>
                                    </View>

                                    <View style={s.passFeesGrid}>
                                        <View style={s.passFeeTile}>
                                            <Text style={s.passFeeTileLbl}>&lt; ₦{feeThreshold.toLocaleString()}</Text>
                                            <Text style={s.passFeeTileVal}>₦{feeBelow10k}</Text>
                                        </View>
                                        <View style={s.passFeeTile}>
                                            <Text style={s.passFeeTileLbl}>₦{feeThreshold.toLocaleString()}+</Text>
                                            <Text style={s.passFeeTileVal}>₦{feeAbove10k}</Text>
                                        </View>
                                        <View style={[s.passFeeTile, { borderColor: 'rgba(52, 211, 153, 0.45)' }]}>
                                            <Text style={s.passFeeTileLbl}>Member P2P</Text>
                                            <Text style={[s.passFeeTileVal, { color: '#6EE7B7' }]}>₦0 FREE</Text>
                                        </View>
                                    </View>

                                    {/* Live 24h Daily Limit Progress Bar */}
                                    <View style={s.limitMeterWrap}>
                                        <View style={s.limitMeterRow}>
                                            <Text style={s.limitMeterLbl}>
                                                24h Used: ₦{usedLast24h.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
                                            </Text>
                                            <Text style={s.limitMeterCap}>
                                                Cap: ₦{(dailyLimit / 1000000).toFixed(0)}M/day
                                            </Text>
                                        </View>
                                        <View style={s.limitTrack}>
                                            <View
                                                style={[
                                                    s.limitFill,
                                                    {
                                                        width: `${Math.max(4, dailyUsedPct)}%` as any,
                                                        backgroundColor: dailyUsedPct > 85 ? '#F87171' : '#34D399',
                                                    },
                                                ]}
                                            />
                                        </View>
                                    </View>
                                </LinearGradient>
                            </TouchableOpacity>
                        </Animated.View>
                    </Animated.View>

                    {/* ── 3D BEVELED DUAL CHANNEL TABS ── */}
                    <Animated.View
                        ref={guide.registerTarget('modeTabs')}
                        collapsable={false}
                        onLayout={guide.registerLayoutY('modeTabs')}
                        style={[s.tabsContainer, guide.getSpotlightAnimStyle('modeTabs')]}
                    >
                        <TouchableOpacity
                            onPress={() => {
                                setActiveTab('bank');
                                setTransferError(null);
                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            }}
                            style={[s.tabButton, activeTab === 'bank' && s.tabButtonActive]}
                            activeOpacity={0.82}
                        >
                            <Ionicons name="business" size={15} color={activeTab === 'bank' ? T.gold : T.textMuted} />
                            <Text style={[s.tabButtonText, activeTab === 'bank' && s.tabButtonTextActive]}>
                                To Bank
                            </Text>
                            <View style={[s.tabPill, activeTab === 'bank' && s.tabPillActive]}>
                                <Text style={[s.tabPillTxt, activeTab === 'bank' && s.tabPillTxtActive]}>NIBSS</Text>
                            </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => {
                                setActiveTab('p2p');
                                setTransferError(null);
                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            }}
                            style={[s.tabButton, activeTab === 'p2p' && s.tabButtonActive]}
                            activeOpacity={0.82}
                        >
                            <Ionicons name="people" size={15} color={activeTab === 'p2p' ? T.gold : T.textMuted} />
                            <Text style={[s.tabButtonText, activeTab === 'p2p' && s.tabButtonTextActive]}>
                                To Member
                            </Text>
                            <View style={[s.tabPillFree, activeTab === 'p2p' && s.tabPillActive]}>
                                <Text style={[s.tabPillFreeTxt, activeTab === 'p2p' && s.tabPillTxtActive]}>₦0 Fee</Text>
                            </View>
                        </TouchableOpacity>
                    </Animated.View>

                    <DynamicBanners placement="transfer" />

                    {/* ── MAIN TRANSFER STUDIO CARD ── */}
                    <Animated.View
                        ref={guide.registerTarget('form')}
                        collapsable={false}
                        onLayout={guide.registerLayoutY('form')}
                        style={guide.getSpotlightAnimStyle('form')}
                    >
                        {activeTab === 'bank' ? (
                            <View style={s.card}>
                                <View style={s.cardHeaderRow}>
                                    <View style={s.cardIconCircle}>
                                        <Ionicons name="business" size={16} color={T.goldDark} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.cardTitle}>Send to Nigerian Bank</Text>
                                        <Text style={s.cardSub}>Instant NIBSS settlement to all Commercial Banks &amp; MFBs</Text>
                                    </View>
                                </View>

                                {!isTransferUnlocked ? (
                                    renderTransferComplianceGate()
                                ) : (
                                    <>
                                        {/* Inline Error Banner */}
                                        {transferError ? (
                                            <View style={s.inlineErrorBanner}>
                                                <Ionicons name="alert-circle" size={16} color={T.danger} />
                                                <Text style={s.inlineErrorTxt}>{transferError}</Text>
                                                <TouchableOpacity onPress={() => setTransferError(null)}>
                                                    <Ionicons name="close" size={15} color="#991B1B" />
                                                </TouchableOpacity>
                                            </View>
                                        ) : null}

                                        {/* Cloud Saved & Recent Beneficiaries Strip */}
                                        {mergedBankBeneficiaries.length > 0 && (
                                            <View style={s.recentBox}>
                                                <View style={s.recentHeaderRow}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                        <Ionicons name="star" size={11} color={T.goldDark} />
                                                        <Text style={s.recentTitle}>SAVED &amp; RECENT BENEFICIARIES</Text>
                                                    </View>
                                                    <TouchableOpacity onPress={() => router.push('/(app)/beneficiaries' as any)}>
                                                        <Text style={s.recentManageTxt}>Manage Vault →</Text>
                                                    </TouchableOpacity>
                                                </View>
                                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recentRow}>
                                                    {mergedBankBeneficiaries.map((b, idx) => (
                                                        <TouchableOpacity
                                                            key={`${b.accountNumber}_${idx}`}
                                                            onPress={() => handleSelectRecentBeneficiary(b)}
                                                            style={[
                                                                s.recentChip,
                                                                accountNumber === b.accountNumber && s.recentChipActive,
                                                            ]}
                                                            activeOpacity={0.75}
                                                        >
                                                            <BankLogoBadge
                                                                bank={{ id: b.bankCode || String(idx), code: b.bankCode, name: b.bankName }}
                                                                size={24}
                                                            />
                                                            <View style={{ marginLeft: 7 }}>
                                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                                                    <Text style={s.recentName} numberOfLines={1}>
                                                                        {b.accountName.split(' ')[0]}
                                                                    </Text>
                                                                    {b.isCloudSaved && <Ionicons name="star" size={9} color={T.goldDark} />}
                                                                </View>
                                                                <Text style={s.recentBank} numberOfLines={1}>
                                                                    {b.bankName.split(' ')[0]} • {b.accountNumber.slice(-4)}
                                                                </Text>
                                                            </View>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        )}

                                        {/* Step 1: Account Number with Smart Bank Auto-Detect Paste */}
                                        <View style={s.fieldHeaderRow}>
                                            <Text style={s.fieldLabel}>1. Bank Account Number (10 Digits)</Text>
                                            <Text style={[s.counterTxt, accountNumber.length === 10 && s.counterTxtOk]}>
                                                {accountNumber.length}/10
                                            </Text>
                                        </View>
                                        <View style={[s.inputBox, accountNumber.length === 10 && s.inputBoxFocused]}>
                                            <Ionicons name="card-outline" size={16} color={T.textMuted} style={{ marginRight: 8 }} />
                                            <TextInput
                                                style={[s.textInput, s.monoInput]}
                                                placeholder="Enter or paste 10-digit NUBAN"
                                                placeholderTextColor="#94A3B8"
                                                value={accountNumber}
                                                onChangeText={(t) => setAccountNumber(t.replace(/\D/g, '').slice(0, 10))}
                                                keyboardType="number-pad"
                                                maxLength={10}
                                            />
                                            {isResolvingAccount ? (
                                                <ActivityIndicator size="small" color={T.goldDark} />
                                            ) : accountName ? (
                                                <Ionicons name="checkmark-circle" size={18} color={T.emerald} />
                                            ) : (
                                                <TouchableOpacity onPress={handleSmartPasteBank} style={s.smartPastePill} activeOpacity={0.78}>
                                                    <Ionicons name="clipboard-outline" size={11} color={T.navy} />
                                                    <Text style={s.smartPasteTxt}>Smart Paste</Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>

                                        {/* Step 2: Destination Bank Selector + Popular Chips */}
                                        <Text style={[s.fieldLabel, { marginTop: 12 }]}>2. Destination Bank</Text>
                                        <TouchableOpacity
                                            onPress={() => setBankModalVisible(true)}
                                            style={[s.bankTrigger, selectedBank && s.bankTriggerFilled]}
                                            activeOpacity={0.82}
                                        >
                                            {selectedBank ? (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 9 }}>
                                                    <BankLogoBadge bank={selectedBank} size={26} />
                                                    <Text style={s.selectedBankName} numberOfLines={1}>{selectedBank.name}</Text>
                                                </View>
                                            ) : (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 9 }}>
                                                    <View style={s.emptyBankCircle}>
                                                        <Ionicons name="business-outline" size={14} color={T.goldDark} />
                                                    </View>
                                                    <Text style={s.bankPlaceholder}>Tap to select destination bank...</Text>
                                                </View>
                                            )}
                                            <Ionicons name="chevron-down" size={16} color={T.goldDark} />
                                        </TouchableOpacity>

                                        {/* Popular Banks Quick-Select Strip */}
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.popularBanksRow}>
                                            {popularBanks.map((pb) => {
                                                const active = selectedBank?.code === pb.code;
                                                return (
                                                    <TouchableOpacity
                                                        key={pb.id}
                                                        onPress={() => {
                                                            setSelectedBank(pb);
                                                            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                        }}
                                                        style={[s.popularBankChip, active && s.popularBankChipActive]}
                                                        activeOpacity={0.75}
                                                    >
                                                        <BankLogoBadge bank={pb} size={17} />
                                                        <Text style={[s.popularBankTxt, active && s.popularBankTxtActive]} numberOfLines={1}>
                                                            {pb.name.split(' ')[0]}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </ScrollView>

                                        {/* Resolving / Error / Verified Bank Card */}
                                        {isResolvingAccount && (
                                            <View style={s.resolvingBox}>
                                                <ActivityIndicator size="small" color={T.goldDark} />
                                                <View style={{ flex: 1, marginLeft: 10 }}>
                                                    <Text style={s.resolvingTitle}>Verifying Account via NIBSS...</Text>
                                                    <Text style={s.resolvingSub}>Confirming official recipient name with {selectedBank?.name}</Text>
                                                </View>
                                            </View>
                                        )}

                                        {resolveError && (
                                            <View style={s.resolveErrBox}>
                                                <Ionicons name="alert-circle" size={18} color={T.danger} />
                                                <View style={{ flex: 1, marginLeft: 8 }}>
                                                    <Text style={s.resolveErrTitle}>Account Verification Failed</Text>
                                                    <Text style={s.resolveErrSub}>{resolveError}</Text>
                                                </View>
                                                <TouchableOpacity onPress={handleVerifyBeneficiary} style={s.retryBtn} activeOpacity={0.75}>
                                                    <Ionicons name="refresh" size={12} color={T.danger} />
                                                    <Text style={s.retryBtnTxt}>Retry</Text>
                                                </TouchableOpacity>
                                            </View>
                                        )}

                                        {accountName ? (
                                            <View style={s.verifiedCard}>
                                                <LinearGradient
                                                    colors={[T.goldDark, T.gold, '#38BDF8', T.emerald]}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={s.verifiedHairline}
                                                />
                                                <View style={s.verifiedTopStrip}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                        <View style={s.liveGreenDot} />
                                                        <Text style={s.verifiedTagTxt}>NIBSS VERIFIED RECIPIENT</Text>
                                                    </View>
                                                    <View style={s.verifiedActionBtns}>
                                                        <TouchableOpacity
                                                            onPress={handleToggleFavoriteBeneficiary}
                                                            style={[s.miniIconBtn, isSavedFavorite && s.miniIconBtnStarred]}
                                                            disabled={savingFavorite}
                                                        >
                                                            <Ionicons
                                                                name={isSavedFavorite ? 'star' : 'star-outline'}
                                                                size={13}
                                                                color={isSavedFavorite ? T.goldDark : T.textMuted}
                                                            />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => handleShareBeneficiaryDetails(accountNumber, selectedBank?.name || 'Bank', accountName)}
                                                            style={s.miniIconBtn}
                                                        >
                                                            <Ionicons name="share-social-outline" size={13} color={T.textMuted} />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => {
                                                                setAccountNumber('');
                                                                setAccountName('');
                                                                setResolveError(null);
                                                            }}
                                                            style={[s.miniIconBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                                                        >
                                                            <Ionicons name="close" size={13} color={T.danger} />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>

                                                <View style={s.verifiedBodyRow}>
                                                    <View style={s.verifiedAvatarBox}>
                                                        <BankLogoBadge bank={selectedBank!} size={38} />
                                                        <View style={s.verifiedBadgeDot}>
                                                            <Ionicons name="checkmark-sharp" size={9} color="#FFFFFF" />
                                                        </View>
                                                    </View>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={s.verifiedName} numberOfLines={1}>{accountName}</Text>
                                                        <Text style={s.verifiedBank} numberOfLines={1}>{selectedBank?.name}</Text>
                                                        <TouchableOpacity
                                                            onPress={() => handleCopyAccountNumber(accountNumber)}
                                                            style={[s.accChip, copiedAcc && s.accChipCopied]}
                                                            activeOpacity={0.75}
                                                        >
                                                            <Text style={[s.accChipTxt, copiedAcc && { color: T.emeraldDark }]}>{accountNumber}</Text>
                                                            <Ionicons
                                                                name={copiedAcc ? 'checkmark-circle' : 'copy-outline'}
                                                                size={11}
                                                                color={copiedAcc ? T.emeraldDark : T.goldDark}
                                                            />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>

                                                <View style={s.specsBar}>
                                                    <View style={s.specItem}>
                                                        <Ionicons name="flash" size={10} color={T.sky} />
                                                        <Text style={s.specTxt}>Instant (&lt;15s)</Text>
                                                    </View>
                                                    <View style={s.specDot} />
                                                    <View style={s.specItem}>
                                                        <Ionicons name="pricetag" size={10} color={T.goldDark} />
                                                        <Text style={s.specTxt}>Fee ₦{transferFee || feeBelow10k}</Text>
                                                    </View>
                                                    <View style={s.specDot} />
                                                    <View style={s.specItem}>
                                                        <Ionicons name="shield-checkmark" size={10} color={T.emerald} />
                                                        <Text style={s.specTxt}>Auto-Refund Guard</Text>
                                                    </View>
                                                </View>
                                            </View>
                                        ) : null}

                                        {/* Step 3: Hero Amount Studio + Narration + Breakdown */}
                                        {renderAmountAndNarrationStudio()}

                                        {/* Submit CTA */}
                                        {renderSubmitButton('bank')}
                                    </>
                                )}
                            </View>
                        ) : (
                            /* ── MODE 2: P2P MEMBER TRANSFER (₦0 FREE) ── */
                            <View style={s.card}>
                                <View style={s.cardHeaderRow}>
                                    <View style={[s.cardIconCircle, { backgroundColor: T.indigoSoft, borderColor: '#C7D2FE' }]}>
                                        <Ionicons name="people" size={16} color={T.indigo} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.cardTitle}>Send to Mafhal Member</Text>
                                        <Text style={s.cardSub}>100% FREE instant wallet-to-wallet transfer</Text>
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/qr-pay' as any)}
                                        style={s.qrQuickChip}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="qr-code-outline" size={13} color={T.navy} />
                                        <Text style={s.qrQuickChipTxt}>Scan QR</Text>
                                    </TouchableOpacity>
                                </View>

                                {!isTransferUnlocked ? (
                                    renderTransferComplianceGate()
                                ) : (
                                    <>
                                        {transferError ? (
                                            <View style={s.inlineErrorBanner}>
                                                <Ionicons name="alert-circle" size={16} color={T.danger} />
                                                <Text style={s.inlineErrorTxt}>{transferError}</Text>
                                                <TouchableOpacity onPress={() => setTransferError(null)}>
                                                    <Ionicons name="close" size={15} color="#991B1B" />
                                                </TouchableOpacity>
                                            </View>
                                        ) : null}

                                        {/* Recent P2P Members Strip */}
                                        {recentP2PContacts.length > 0 && (
                                            <View style={s.recentBox}>
                                                <View style={s.recentHeaderRow}>
                                                    <Text style={s.recentTitle}>RECENT MAFHAL MEMBERS</Text>
                                                    <Text style={[s.recentManageTxt, { color: T.emeraldDark }]}>₦0 Fee</Text>
                                                </View>
                                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recentRow}>
                                                    {recentP2PContacts.map((c, idx) => (
                                                        <TouchableOpacity
                                                            key={`${c.id}_${idx}`}
                                                            onPress={() => {
                                                                setRecipientQuery(c.identifier);
                                                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                            }}
                                                            style={s.recentChip}
                                                            activeOpacity={0.75}
                                                        >
                                                            <View style={s.p2pMiniAvatar}>
                                                                <Text style={s.p2pMiniAvatarTxt}>
                                                                    {(c.full_name || 'M').charAt(0).toUpperCase()}
                                                                </Text>
                                                            </View>
                                                            <View style={{ marginLeft: 7 }}>
                                                                <Text style={s.recentName} numberOfLines={1}>{c.full_name.split(' ')[0]}</Text>
                                                                <Text style={s.recentBank} numberOfLines={1}>{c.identifier}</Text>
                                                            </View>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        )}

                                        {/* Step 1: Member Identifier Input with Smart Paste & Contacts */}
                                        <Text style={s.fieldLabel}>1. Member Phone, Email, or @Username</Text>
                                        <View style={[s.inputBox, matchedUser && s.inputBoxFocused]}>
                                            <Ionicons name="search-outline" size={16} color={T.textMuted} style={{ marginRight: 8 }} />
                                            <TextInput
                                                style={s.textInput}
                                                placeholder="080..., email, or @username"
                                                placeholderTextColor="#94A3B8"
                                                value={recipientQuery}
                                                onChangeText={setRecipientQuery}
                                                autoCapitalize="none"
                                                keyboardType="email-address"
                                            />
                                            {isSearchingUser ? (
                                                <ActivityIndicator size="small" color={T.indigo} />
                                            ) : (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                    {Platform.OS !== 'web' && (
                                                        <TouchableOpacity onPress={handlePickPhoneContact} style={s.contactPickBtn} activeOpacity={0.75}>
                                                            <Ionicons name="person-add-outline" size={13} color={T.indigo} />
                                                        </TouchableOpacity>
                                                    )}
                                                    <TouchableOpacity onPress={handleSmartPasteP2P} style={s.smartPastePill} activeOpacity={0.78}>
                                                        <Ionicons name="clipboard-outline" size={11} color={T.navy} />
                                                        <Text style={s.smartPasteTxt}>Paste</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            )}
                                        </View>

                                        {userSearchError && (
                                            <View style={s.resolveErrBox}>
                                                <Ionicons name="alert-circle" size={16} color={T.danger} />
                                                <Text style={[s.resolveErrSub, { marginLeft: 8, flex: 1 }]}>{userSearchError}</Text>
                                            </View>
                                        )}

                                        {/* High-Contrast Verified Member Card */}
                                        {matchedUser && (
                                            <View style={s.verifiedCard}>
                                                <LinearGradient
                                                    colors={[T.indigo, '#38BDF8', T.emerald]}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={s.verifiedHairline}
                                                />
                                                <View style={s.verifiedTopStrip}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                        <View style={s.liveGreenDot} />
                                                        <Text style={[s.verifiedTagTxt, { color: T.indigo }]}>ABU MAFHAL MEMBER VERIFIED</Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => {
                                                            setMatchedUser(null);
                                                            setRecipientQuery('');
                                                            setUserSearchError(null);
                                                        }}
                                                        style={[s.miniIconBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                                                    >
                                                        <Ionicons name="close" size={13} color={T.danger} />
                                                    </TouchableOpacity>
                                                </View>

                                                <View style={s.verifiedBodyRow}>
                                                    <View style={s.verifiedAvatarBox}>
                                                        <LinearGradient colors={[T.navy, T.indigo]} style={s.p2pAvatarBig}>
                                                            <Text style={s.p2pAvatarBigTxt}>
                                                                {(matchedUser.full_name || 'M').charAt(0).toUpperCase()}
                                                            </Text>
                                                        </LinearGradient>
                                                        <View style={[s.verifiedBadgeDot, { backgroundColor: T.sky }]}>
                                                            <Ionicons name="checkmark-sharp" size={9} color="#FFFFFF" />
                                                        </View>
                                                    </View>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={s.verifiedName} numberOfLines={1}>{matchedUser.full_name}</Text>
                                                        <Text style={s.verifiedBank} numberOfLines={1}>
                                                            {matchedUser.username ? `@${matchedUser.username} • ` : ''}Abu Mafhal Wallet
                                                        </Text>
                                                        <TouchableOpacity
                                                            onPress={() => handleCopyAccountNumber(matchedUser.phone || matchedUser.email)}
                                                            style={[s.accChip, copiedAcc && s.accChipCopied]}
                                                            activeOpacity={0.75}
                                                        >
                                                            <Text style={[s.accChipTxt, copiedAcc && { color: T.emeraldDark }]}>
                                                                {matchedUser.phone || matchedUser.email}
                                                            </Text>
                                                            <Ionicons
                                                                name={copiedAcc ? 'checkmark-circle' : 'copy-outline'}
                                                                size={11}
                                                                color={copiedAcc ? T.emeraldDark : T.indigo}
                                                            />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>

                                                <View style={s.specsBar}>
                                                    <View style={s.specItem}>
                                                        <Ionicons name="flash" size={10} color={T.sky} />
                                                        <Text style={s.specTxt}>Real-Time 0s</Text>
                                                    </View>
                                                    <View style={s.specDot} />
                                                    <View style={s.specItem}>
                                                        <Ionicons name="sparkles" size={10} color={T.emerald} />
                                                        <Text style={[s.specTxt, { color: T.emeraldDark, fontWeight: '900' }]}>₦0.00 FREE</Text>
                                                    </View>
                                                    <View style={s.specDot} />
                                                    <View style={s.specItem}>
                                                        <Ionicons name="lock-closed" size={10} color={T.indigo} />
                                                        <Text style={s.specTxt}>Direct Wallet</Text>
                                                    </View>
                                                </View>
                                            </View>
                                        )}

                                        {/* Step 2: Hero Amount Studio + Narration + Breakdown */}
                                        {renderAmountAndNarrationStudio()}

                                        {/* P2P Submit CTA */}
                                        {renderSubmitButton('p2p')}
                                    </>
                                )}
                            </View>
                        )}
                    </Animated.View>

                    {/* ── RECENT TRANSFER HISTORY WITH FILTER & 1-TAP SEND AGAIN ── */}
                    <View style={[s.card, { marginTop: 14 }]}>
                        <View style={s.cardHeaderRow}>
                            <View style={[s.cardIconCircle, { backgroundColor: T.emeraldSoft, borderColor: '#A7F3D0' }]}>
                                <Ionicons name="receipt" size={15} color={T.emeraldDark} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={s.cardTitle}>Recent Transfers</Text>
                                <Text style={s.cardSub}>Tap any item for official receipt or repeat in 1 tap</Text>
                            </View>
                            <TouchableOpacity onPress={() => router.push('/(app)/history' as any)} activeOpacity={0.75}>
                                <Text style={s.viewAllLink}>View All →</Text>
                            </TouchableOpacity>
                        </View>

                        {/* History Filter Pills */}
                        <View style={s.historyFilterRow}>
                            {([
                                { id: 'all', label: 'All' },
                                { id: 'bank', label: 'Bank' },
                                { id: 'p2p', label: 'Member' },
                            ] as const).map((f) => (
                                <TouchableOpacity
                                    key={f.id}
                                    onPress={() => setHistoryFilter(f.id)}
                                    style={[s.historyFilterPill, historyFilter === f.id && s.historyFilterPillActive]}
                                    activeOpacity={0.75}
                                >
                                    <Text style={[s.historyFilterTxt, historyFilter === f.id && s.historyFilterTxtActive]}>
                                        {f.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                            {loadingHistory && <ActivityIndicator size="small" color={T.goldDark} style={{ marginLeft: 'auto' }} />}
                        </View>

                        {filteredHistory.length === 0 ? (
                            <View style={s.emptyHistoryBox}>
                                <Ionicons name="receipt-outline" size={28} color="#94A3B8" />
                                <Text style={s.emptyHistoryTitle}>No Transfers Yet</Text>
                                <Text style={s.emptyHistorySub}>Your completed Bank &amp; Member transfer receipts will appear here.</Text>
                            </View>
                        ) : (
                            filteredHistory.slice(0, 8).map((tx, idx) => {
                                const info = extractHistoryTxInfo(tx);
                                const dateStr = new Date(tx.created_at).toLocaleDateString('en-NG', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                });
                                return (
                                    <View key={tx.id || idx} style={s.historyItemCard}>
                                        <TouchableOpacity
                                            onPress={() => handleOpenHistoryReceipt(tx)}
                                            style={s.historyItemMain}
                                            activeOpacity={0.75}
                                        >
                                            <View style={[s.historyIconBox, { backgroundColor: info.isP2P ? T.indigoSoft : T.goldSoft }]}>
                                                <Ionicons
                                                    name={info.isP2P ? 'swap-horizontal' : 'business'}
                                                    size={16}
                                                    color={info.isP2P ? T.indigo : T.goldDark}
                                                />
                                            </View>
                                            <View style={{ flex: 1, marginLeft: 10 }}>
                                                <Text style={s.historyName} numberOfLines={1}>{info.accountName}</Text>
                                                <Text style={s.historyMeta} numberOfLines={1}>
                                                    {info.bankName}{info.accountNumber ? ` • ${info.accountNumber}` : ''}
                                                </Text>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                                                    <Text style={s.historyDate}>{dateStr}</Text>
                                                    <View style={[s.statusPill, { backgroundColor: info.isSuccessful ? '#DCFCE7' : '#FEF2F2' }]}>
                                                        <Text style={[s.statusPillTxt, { color: info.isSuccessful ? '#15803D' : T.danger }]}>
                                                            {info.isSuccessful ? 'SUCCESS' : info.statusLabel}
                                                        </Text>
                                                    </View>
                                                </View>
                                            </View>
                                            <View style={{ alignItems: 'flex-end' }}>
                                                <Text style={s.historyAmt}>
                                                    -₦{info.transferAmt.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                                </Text>
                                                <View style={s.historyMiniActions}>
                                                    <TouchableOpacity
                                                        onPress={() => handleOpenHistoryReceipt(tx)}
                                                        style={s.historyReceiptChip}
                                                        activeOpacity={0.75}
                                                    >
                                                        <Ionicons name="receipt-outline" size={10.5} color={T.navy} />
                                                        <Text style={s.historyReceiptChipTxt}>Receipt</Text>
                                                    </TouchableOpacity>
                                                    {isTransferUnlocked && (
                                                        <TouchableOpacity
                                                            onPress={() =>
                                                                handleRepeatTransfer({
                                                                    isP2P: info.isP2P,
                                                                    accountNumber: info.accountNumber,
                                                                    bankName: info.bankName,
                                                                    accountName: info.accountName,
                                                                    amount: info.transferAmt,
                                                                })
                                                            }
                                                            style={s.historyRepeatChip}
                                                            activeOpacity={0.75}
                                                        >
                                                            <Ionicons name="refresh" size={10.5} color={T.goldDeep} />
                                                            <Text style={s.historyRepeatChipTxt}>Again</Text>
                                                        </TouchableOpacity>
                                                    )}
                                                </View>
                                            </View>
                                        </TouchableOpacity>
                                    </View>
                                );
                            })
                        )}
                    </View>
                </Animated.View>
            </ScrollView>

            {/* ── FLOATING TOAST FEEDBACK ── */}
            {toastMsg ? (
                <View pointerEvents="none" style={[s.toastWrap, { bottom: Math.max(insets.bottom + 84, 96) }]}>
                    <View style={s.toastPill}>
                        <Ionicons name="checkmark-circle" size={15} color={T.gold} />
                        <Text style={s.toastTxt}>{toastMsg}</Text>
                    </View>
                </View>
            ) : null}

            {/* ── CATEGORIZED SEARCHABLE BANK PICKER MODAL ── */}
            <Modal
                visible={bankModalVisible}
                animationType="slide"
                transparent
                onRequestClose={() => setBankModalVisible(false)}
            >
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalBackdrop}>
                    <View style={s.bankModalCard}>
                        <View style={s.modalDragBar} />
                        <View style={s.modalHeaderRow}>
                            <View>
                                <Text style={s.modalTitle}>Select Destination Bank</Text>
                                <Text style={s.modalSubtitle}>{banksList.length} NIBSS Connected Institutions</Text>
                            </View>
                            <TouchableOpacity onPress={() => setBankModalVisible(false)} style={s.modalCloseBtn} activeOpacity={0.75}>
                                <Ionicons name="close" size={18} color={T.textSecondary} />
                            </TouchableOpacity>
                        </View>

                        <View style={s.bankSearchBox}>
                            <Ionicons name="search" size={16} color="#94A3B8" style={{ marginRight: 8 }} />
                            <TextInput
                                style={s.bankSearchInput}
                                placeholder="Search OPay, GTBank, Zenith, Moniepoint..."
                                placeholderTextColor="#94A3B8"
                                value={bankSearchText}
                                onChangeText={setBankSearchText}
                                autoCorrect={false}
                                autoCapitalize="none"
                            />
                            {bankSearchText ? (
                                <TouchableOpacity onPress={() => setBankSearchText('')}>
                                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                </TouchableOpacity>
                            ) : null}
                        </View>

                        <FlatList
                            data={filteredBanks}
                            keyExtractor={(item) => `${item.code}_${item.id}`}
                            style={{ maxHeight: 380 }}
                            showsVerticalScrollIndicator
                            keyboardShouldPersistTaps="handled"
                            renderItem={({ item }) => {
                                const isSelected = selectedBank?.code === item.code;
                                return (
                                    <TouchableOpacity
                                        onPress={() => {
                                            setSelectedBank(item);
                                            setBankModalVisible(false);
                                            setBankSearchText('');
                                            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                        }}
                                        style={[s.bankRowItem, isSelected && s.bankRowItemActive]}
                                        activeOpacity={0.75}
                                    >
                                        <BankLogoBadge bank={item} size={28} />
                                        <Text style={[s.bankItemName, isSelected && s.bankItemNameActive]} numberOfLines={1}>
                                            {item.name}
                                        </Text>
                                        {isSelected && <Ionicons name="checkmark-circle" size={18} color={T.goldDark} />}
                                    </TouchableOpacity>
                                );
                            }}
                            ListEmptyComponent={() => (
                                <View style={s.emptyHistoryBox}>
                                    <Ionicons name="search-outline" size={26} color="#94A3B8" />
                                    <Text style={s.emptyHistoryTitle}>No Bank Found</Text>
                                    <Text style={s.emptyHistorySub}>Check spelling or try searching by bank short name.</Text>
                                </View>
                            )}
                        />
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* ── EXECUTIVE TRANSFER CONFIRMATION MODAL ── */}
            <Modal
                visible={confirmModalVisible}
                animationType="fade"
                transparent
                onRequestClose={() => setConfirmModalVisible(false)}
            >
                <View style={s.modalBackdropCenter}>
                    <View style={s.confirmCard}>
                        <LinearGradient colors={[T.navyDark, T.navy]} style={s.confirmHero}>
                            <View style={s.confirmShieldBadge}>
                                <Ionicons name="shield-checkmark" size={22} color={T.gold} />
                            </View>
                            <Text style={s.confirmHeroLbl}>CONFIRM TRANSFER</Text>
                            <Text style={s.confirmHeroAmt}>
                                ₦{numAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </Text>
                            <Text style={s.confirmHeroSub}>
                                {activeTab === 'bank' ? 'NIBSS Direct Bank Settlement' : 'Abu Mafhal Instant P2P (₦0 Fee)'}
                            </Text>
                        </LinearGradient>

                        <View style={s.confirmDetailsBox}>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLabel}>Recipient</Text>
                                <Text style={[s.confirmValue, { fontWeight: '900' }]} numberOfLines={1}>
                                    {activeTab === 'bank' ? accountName : matchedUser?.full_name}
                                </Text>
                            </View>
                            {activeTab === 'bank' && selectedBank && (
                                <View style={s.confirmRow}>
                                    <Text style={s.confirmLabel}>Bank</Text>
                                    <Text style={s.confirmValue} numberOfLines={1}>{selectedBank.name}</Text>
                                </View>
                            )}
                            {activeTab === 'bank' && accountNumber ? (
                                <View style={s.confirmRow}>
                                    <Text style={s.confirmLabel}>Account No.</Text>
                                    <Text style={[s.confirmValue, { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }]}>
                                        {accountNumber}
                                    </Text>
                                </View>
                            ) : null}
                            {note.trim() ? (
                                <View style={s.confirmRow}>
                                    <Text style={s.confirmLabel}>Narration</Text>
                                    <Text style={s.confirmValue} numberOfLines={1}>{note.trim()}</Text>
                                </View>
                            ) : null}
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLabel}>Fee</Text>
                                <Text style={[s.confirmValue, { color: activeTab === 'p2p' ? T.emeraldDark : T.goldDark, fontWeight: '800' }]}>
                                    {activeTab === 'p2p' ? '₦0.00 (FREE)' : `₦${transferFee.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
                                </Text>
                            </View>
                            <View style={s.summaryDivider} />
                            <View style={s.confirmRow}>
                                <Text style={[s.confirmLabel, { fontWeight: '900', color: T.textPrimary }]}>Total Debit</Text>
                                <Text style={s.confirmTotalVal}>
                                    ₦{totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                </Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLabel}>Remaining Balance</Text>
                                <Text style={[s.confirmValue, { color: T.emeraldDark, fontWeight: '800' }]}>
                                    ₦{remainingAfterDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                </Text>
                            </View>
                        </View>

                        <View style={s.confirmActionRow}>
                            <TouchableOpacity onPress={() => setConfirmModalVisible(false)} style={s.cancelBtn} activeOpacity={0.75}>
                                <Text style={s.cancelBtnText}>CANCEL</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => {
                                    setConfirmModalVisible(false);
                                    setTimeout(() => setSecurityModalVisible(true), 220);
                                }}
                                style={s.proceedBtn}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="keypad" size={15} color={T.gold} />
                                <Text style={s.proceedBtnText}>ENTER PIN</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── SECURITY PIN MODAL ── */}
            <SecurityModal
                visible={securityModalVisible}
                onClose={() => setSecurityModalVisible(false)}
                skipMfa={true}
                onSuccess={(pin) => {
                    setSecurityModalVisible(false);
                    setTimeout(() => handleExecuteConfirmedTransfer(pin), 260);
                }}
                title="Authorize Transfer"
                description={`Enter your 4-digit PIN to authorize debit of ₦${totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
            />

            {/* ── PROCESSING OVERLAY MODAL ── */}
            <Modal visible={isSubmitting} transparent animationType="fade">
                <View style={s.modalBackdropCenter}>
                    <LinearGradient colors={[T.navyDark, T.navy]} style={s.processingCard}>
                        <ActivityIndicator size="large" color={T.gold} />
                        <Text style={s.processingTitle}>Processing Settlement</Text>
                        <Text style={s.processingSub}>
                            Encrypting and routing via Nigerian Banking Network. Please do not close the app...
                        </Text>
                    </LinearGradient>
                </View>
            </Modal>

            {/* ── IN-APP ERROR / NOTICE MODAL ── */}
            <Modal
                visible={!!errorModalMessage}
                transparent
                animationType="fade"
                onRequestClose={() => setErrorModalMessage(null)}
            >
                <View style={s.modalBackdropCenter}>
                    <View style={s.errorModalCard}>
                        <View
                            style={[
                                s.errorModalIconCircle,
                                isUserInsufficientBalance
                                    ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                                    : { backgroundColor: T.goldSoft, borderColor: T.goldBorder },
                            ]}
                        >
                            <Ionicons
                                name={isUserInsufficientBalance ? 'wallet-outline' : 'shield-outline'}
                                size={28}
                                color={isUserInsufficientBalance ? T.danger : T.goldDark}
                            />
                        </View>
                        <Text style={s.errorModalTitle}>{errorModalTitle}</Text>
                        <Text style={s.errorModalMessage}>{errorModalMessage}</Text>

                        {!isUserInsufficientBalance && (
                            <View style={s.safeGuaranteePill}>
                                <Ionicons name="shield-checkmark" size={14} color={T.emerald} />
                                <Text style={s.safeGuaranteeText}>Your wallet was NOT charged • Funds 100% safe</Text>
                            </View>
                        )}

                        <View style={{ width: '100%', gap: 8 }}>
                            {isUserInsufficientBalance ? (
                                <>
                                    <TouchableOpacity
                                        onPress={() => {
                                            setErrorModalMessage(null);
                                            router.push('/(app)/wallet' as any);
                                        }}
                                        style={[s.errorModalBtn, { backgroundColor: T.navy, borderColor: T.gold, borderWidth: 1 }]}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="card" size={15} color={T.gold} style={{ marginRight: 6 }} />
                                        <Text style={s.errorModalBtnText}>TOP UP / ADD MONEY</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => setErrorModalMessage(null)}
                                        style={[s.errorModalBtn, { backgroundColor: '#F1F5F9', borderColor: T.borderLight, borderWidth: 1 }]}
                                        activeOpacity={0.85}
                                    >
                                        <Text style={[s.errorModalBtnText, { color: T.textSecondary }]}>CLOSE</Text>
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <TouchableOpacity
                                    onPress={() => setErrorModalMessage(null)}
                                    style={[s.errorModalBtn, { backgroundColor: T.navy }]}
                                    activeOpacity={0.85}
                                >
                                    <Text style={s.errorModalBtnText}>OK, UNDERSTOOD</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── OFFICIAL EXECUTIVE RECEIPT MODAL ── */}
            <Modal
                visible={successModalVisible}
                animationType="slide"
                transparent
                onRequestClose={() => {
                    setSuccessModalVisible(false);
                    fetchUserData();
                }}
            >
                <TouchableOpacity
                    style={s.modalBackdrop}
                    activeOpacity={1}
                    onPress={() => {
                        setSuccessModalVisible(false);
                        fetchUserData();
                    }}
                >
                    <View style={s.receiptSheet} onStartShouldSetResponder={() => true}>
                        <View style={s.modalDragBar} />
                        <View style={s.modalHeaderRow}>
                            <Text style={s.modalTitle}>Transaction Receipt</Text>
                            <TouchableOpacity
                                onPress={() => {
                                    setSuccessModalVisible(false);
                                    fetchUserData();
                                }}
                                style={s.modalCloseBtn}
                            >
                                <Ionicons name="close" size={18} color={T.textPrimary} />
                            </TouchableOpacity>
                        </View>

                        {lastTxDetails && (
                            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                                <ViewShot
                                    ref={receiptViewShotRef}
                                    options={{ format: 'png', quality: 1.0, result: 'tmpfile' }}
                                    style={s.receiptCaptureWrap}
                                >
                                    <View style={s.receiptHeaderBrand}>
                                        <View style={s.receiptBrandLeft}>
                                            <Image source={{ uri: ABU_MAFHAL_LOGO_B64 }} style={s.receiptLogoImg} />
                                            <View>
                                                <Text style={s.receiptBrandTitle}>ABU MAFHAL HUB</Text>
                                                <Text style={s.receiptBrandSub}>VERIFIED BANKING RECEIPT</Text>
                                            </View>
                                        </View>
                                        <View style={s.receiptVerifiedSeal}>
                                            <View style={s.liveGreenDot} />
                                            <Text style={s.receiptVerifiedSealTxt}>VERIFIED</Text>
                                        </View>
                                    </View>

                                    <LinearGradient colors={[T.navyDark, T.navy, T.navyMid]} style={s.receiptHeroCard}>
                                        <View style={s.receiptHeroTop}>
                                            <View style={s.debitPill}>
                                                <Text style={s.debitPillTxt}>DEBIT</Text>
                                            </View>
                                            <View style={s.successPill}>
                                                <Ionicons name="checkmark-circle" size={12} color="#4ADE80" />
                                                <Text style={s.successPillTxt}>{lastTxDetails.status || 'SUCCESSFUL'}</Text>
                                            </View>
                                        </View>
                                        <Text style={s.receiptHeroAmt}>
                                            ₦{Number(lastTxDetails.amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                        </Text>
                                        <Text style={s.receiptHeroMeta}>
                                            Fee: ₦{Number(lastTxDetails.fee || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })} • Total: ₦{Number(lastTxDetails.totalDebit || lastTxDetails.amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                        </Text>
                                    </LinearGradient>

                                    <View style={s.receiptInfoCard}>
                                        {[
                                            { label: 'Channel', value: lastTxDetails.type === 'p2p' ? 'Abu Mafhal Wallet (P2P)' : 'Direct Bank Settlement (NIBSS)' },
                                            { label: 'Sender', value: currentUserName || 'Abu Mafhal User' },
                                            { label: 'Beneficiary', value: lastTxDetails.recipient.toUpperCase() },
                                            { label: 'Destination', value: `${lastTxDetails.bankName || 'Abu Mafhal Wallet'}${lastTxDetails.accountNumber ? ` • ${lastTxDetails.accountNumber}` : ''}` },
                                            { label: 'Date', value: formatMoniepointDate(lastTxDetails.date) },
                                            { label: 'Narration', value: lastTxDetails.narration || 'Instant Settlement' },
                                        ].map((item, i) => (
                                            <View key={i} style={s.receiptRow}>
                                                <Text style={s.receiptLbl}>{item.label}</Text>
                                                <Text style={s.receiptVal} numberOfLines={2}>{item.value}</Text>
                                            </View>
                                        ))}

                                        <View style={[s.receiptRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                                            <Text style={s.receiptLbl}>Reference</Text>
                                            <TouchableOpacity
                                                onPress={() => handleCopyReference(lastTxDetails.reference)}
                                                style={s.refCopyPill}
                                                activeOpacity={0.75}
                                            >
                                                <Text style={s.refCopyTxt} numberOfLines={1}>{lastTxDetails.reference}</Text>
                                                <Ionicons name={copiedRef ? 'checkmark-circle' : 'copy-outline'} size={13} color={T.goldDark} />
                                            </TouchableOpacity>
                                        </View>
                                    </View>

                                    <View style={s.securityFooter}>
                                        <Ionicons name="shield-checkmark" size={13} color={T.emerald} />
                                        <Text style={s.securityFooterTxt}>Audited Proof of Payment • ABU MAFHAL LTD (RC-8979939)</Text>
                                    </View>
                                </ViewShot>

                                {/* Cross-Platform Share & Repeat Action Buttons */}
                                <View style={{ gap: 9, marginTop: 12 }}>
                                    <TouchableOpacity onPress={handleOpenExportModal} style={s.receiptPrimaryBtn} activeOpacity={0.85}>
                                        <Ionicons name="download-outline" size={16} color={T.navyDark} />
                                        <Text style={s.receiptPrimaryBtnTxt}>Download Official Receipt (PDF / PNG)</Text>
                                    </TouchableOpacity>

                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        <TouchableOpacity
                                            onPress={() => handleShareReceiptFormat('pdf')}
                                            style={[s.receiptSplitBtn, { backgroundColor: '#15803D' }]}
                                            activeOpacity={0.85}
                                            disabled={isSharingFile}
                                        >
                                            {isSharingFile ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <>
                                                    <Ionicons name="logo-whatsapp" size={15} color="#FFFFFF" />
                                                    <Text style={s.receiptSplitBtnTxt}>Share PDF</Text>
                                                </>
                                            )}
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => handleShareReceiptFormat('png')}
                                            style={[s.receiptSplitBtn, { backgroundColor: T.navy }]}
                                            activeOpacity={0.85}
                                            disabled={isSharingFile}
                                        >
                                            <Ionicons name="image-outline" size={15} color={T.gold} />
                                            <Text style={s.receiptSplitBtnTxt}>Share Image</Text>
                                        </TouchableOpacity>
                                    </View>

                                    {isTransferUnlocked && (
                                        <TouchableOpacity
                                            onPress={() =>
                                                handleRepeatTransfer({
                                                    isP2P: lastTxDetails.type === 'p2p',
                                                    accountNumber: lastTxDetails.accountNumber,
                                                    bankName: lastTxDetails.bankName,
                                                    bankCode: lastTxDetails.bankCode,
                                                    accountName: lastTxDetails.recipient,
                                                    amount: lastTxDetails.amount,
                                                })
                                            }
                                            style={s.receiptOutlineBtn}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="refresh" size={15} color={T.navy} />
                                            <Text style={s.receiptOutlineBtnTxt}>Send Again to {lastTxDetails.recipient.split(' ')[0]}</Text>
                                        </TouchableOpacity>
                                    )}

                                    <TouchableOpacity
                                        onPress={() => {
                                            setSuccessModalVisible(false);
                                            fetchUserData();
                                            ratingService.recordSuccessfulAction('Bank Transfer');
                                        }}
                                        style={s.receiptCloseBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Text style={s.receiptCloseBtnTxt}>Done</Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        )}
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* ── DUAL-FORMAT RECEIPT EXPORT MODAL ── */}
            <ReceiptExportModal
                visible={exportModalVisible}
                onClose={() => setExportModalVisible(false)}
                receiptData={exportReceiptData}
            />

            {/* ── TRANSFER ACTIVATION MODAL ── */}
            <TransferActivationModal
                visible={showActivationModal}
                userId={currentUserId}
                initialName={currentUserName}
                initialEmail={currentUserEmail}
                onClose={() => setShowActivationModal(false)}
                onSubmitted={() => {
                    setShowActivationModal(false);
                    fetchUserData();
                }}
            />

            {/* ── LUMINOUS 3D FROSTED-GLASS SPOTLIGHT GUIDE ── */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: T.bg },
    scrollArea: { flex: 1 },
    scrollContent: { paddingHorizontal: 14, paddingTop: 12 },
    webContainer: { alignSelf: 'center', width: '100%', maxWidth: 680 },

    // Header Sub-bar
    headerSubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerSubLeft: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    headerSubText: { color: '#CBD5E1', fontSize: 10.5, fontWeight: '700' },
    headerMaxPill: {
        backgroundColor: 'rgba(245, 166, 35, 0.22)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.5)',
    },
    headerMaxPillTxt: { color: '#FDE68A', fontSize: 9.5, fontWeight: '900' },
    headerSyncPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.11)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.2)',
    },
    headerSyncPillTxt: { color: '#F8FAFC', fontSize: 10, fontWeight: '800' },

    // 3D Flippable Metallic Pass
    transferPassOuter: { height: 174, marginBottom: 12, position: 'relative' },
    transferPassFace: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backfaceVisibility: 'hidden',
    },
    transferPassFaceBack: { zIndex: 2 },
    transferPassFrontGrad: {
        flex: 1,
        borderRadius: 22,
        padding: 15,
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.55)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: T.navyDark,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
        elevation: 7,
    },
    transferPassBackGrad: {
        flex: 1,
        borderRadius: 22,
        padding: 15,
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(52, 211, 153, 0.52)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: '#061A2C',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
        elevation: 7,
    },
    passOrbTopRight: {
        position: 'absolute',
        right: -28,
        top: -28,
        width: 118,
        height: 118,
        borderRadius: 59,
        borderWidth: 12,
        borderColor: 'rgba(245, 166, 35, 0.14)',
    },
    passOrbBottomLeft: {
        position: 'absolute',
        left: -26,
        bottom: -32,
        width: 94,
        height: 94,
        borderRadius: 47,
        backgroundColor: 'rgba(16, 185, 129, 0.11)',
    },
    passTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    passStatusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.11)',
        paddingHorizontal: 8,
        paddingVertical: 3.5,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    passStatusDot: { width: 6, height: 6, borderRadius: 3 },
    passStatusText: { color: '#E2E8F0', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.6 },
    passEyeBtn: {
        width: 28,
        height: 28,
        borderRadius: 10,
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    passFlipChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(245, 166, 35, 0.18)',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.42)',
    },
    passFlipChipTxt: { color: '#FDE68A', fontSize: 9.5, fontWeight: '900' },
    passLabel: { color: '#CBD5E1', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
    passBalanceMain: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
    passQuickActionRow: { flexDirection: 'row', gap: 8 },
    passQuickPill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.11)',
        paddingVertical: 6.5,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.17)',
    },
    passQuickPillTxt: { color: '#F8FAFC', fontSize: 10.5, fontWeight: '800' },
    passFeesGrid: { flexDirection: 'row', gap: 8 },
    passFeeTile: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
        borderRadius: 11,
        paddingVertical: 7,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
        alignItems: 'center',
    },
    passFeeTileLbl: { color: '#94A3B8', fontSize: 8.5, fontWeight: '800' },
    passFeeTileVal: { color: '#FDE68A', fontSize: 13, fontWeight: '900', marginTop: 2 },
    limitMeterWrap: { gap: 4 },
    limitMeterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    limitMeterLbl: { color: '#E2E8F0', fontSize: 9.5, fontWeight: '800' },
    limitMeterCap: { color: '#A7F3D0', fontSize: 9.5, fontWeight: '800' },
    limitTrack: {
        height: 6,
        borderRadius: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        overflow: 'hidden',
    },
    limitFill: { height: '100%', borderRadius: 4 },

    // Dual Channel 3D Tabs
    tabsContainer: { flexDirection: 'row', gap: 9, marginBottom: 12 },
    tabButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        paddingHorizontal: 10,
        backgroundColor: T.card,
        borderRadius: 16,
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderColor: T.cardBorder,
        gap: 6,
    },
    tabButtonActive: {
        backgroundColor: T.navy,
        borderColor: T.navy,
        borderBottomColor: T.gold,
        borderBottomWidth: 4,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 4,
    },
    tabButtonText: { color: T.textMuted, fontSize: 12, fontWeight: '800' },
    tabButtonTextActive: { color: '#FFFFFF', fontWeight: '900' },
    tabPill: {
        backgroundColor: T.goldSoft,
        borderRadius: 6,
        paddingHorizontal: 5,
        paddingVertical: 1.5,
    },
    tabPillActive: { backgroundColor: T.gold },
    tabPillTxt: { color: T.goldDeep, fontSize: 8.5, fontWeight: '900' },
    tabPillTxtActive: { color: T.navyDark },
    tabPillFree: { backgroundColor: '#DCFCE7', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1.5 },
    tabPillFreeTxt: { color: '#15803D', fontSize: 8.5, fontWeight: '900' },

    // Main 3D Studio Card
    card: {
        backgroundColor: T.card,
        borderRadius: 22,
        padding: 16,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: T.cardBorder,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3,
    },
    cardHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderColor: '#F1F5F9',
    },
    cardIconCircle: {
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: T.goldSoft,
        borderWidth: 1,
        borderColor: T.goldBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardTitle: { color: T.textPrimary, fontSize: 14, fontWeight: '900' },
    cardSub: { color: T.textMuted, fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    qrQuickChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.goldSoft,
        borderWidth: 1,
        borderColor: T.goldBorder,
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 10,
    },
    qrQuickChipTxt: { color: T.navy, fontSize: 10.5, fontWeight: '900' },

    // Compliance Gate Cards
    gateCard: {
        borderRadius: 16,
        padding: 14,
        borderWidth: 1,
        borderBottomWidth: 3.5,
        marginTop: 4,
    },
    gateHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    gateIconCircle: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    gateTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    gateTitle: { fontSize: 13.5, fontWeight: '900' },
    gatePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
    gatePillText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
    gateSub: { fontSize: 11.5, lineHeight: 16.5, marginTop: 4, fontWeight: '500' },
    gateGoldBtn: {
        marginTop: 12,
        backgroundColor: T.gold,
        height: 42,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: T.goldDark,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    gateGoldBtnText: { color: T.navyDark, fontSize: 11.5, fontWeight: '900', letterSpacing: 0.3 },
    cooldownClockBox: {
        marginTop: 12,
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 14,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: T.goldBorder,
    },
    cooldownClockLbl: { color: '#B45309', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
    cooldownClockVal: {
        color: T.goldDark,
        fontSize: 26,
        fontWeight: '900',
        marginTop: 4,
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    cooldownClockDate: { color: T.textMuted, fontSize: 10.5, fontWeight: '600', marginTop: 4 },

    // Inline Errors
    inlineErrorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: T.dangerSoft,
        borderWidth: 1,
        borderColor: '#FCA5A5',
        borderRadius: 12,
        padding: 10,
        marginBottom: 10,
    },
    inlineErrorTxt: { flex: 1, color: '#991B1B', fontSize: 11, fontWeight: '700' },

    // Beneficiaries Strip
    recentBox: {
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
        borderRadius: 14,
        padding: 10,
        marginBottom: 12,
    },
    recentHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    recentTitle: { color: T.textSecondary, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
    recentManageTxt: { color: T.goldDark, fontSize: 10.5, fontWeight: '800' },
    recentRow: { flexDirection: 'row', gap: 8 },
    recentChip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderBottomWidth: 2.5,
        borderColor: T.cardBorder,
        borderRadius: 14,
        paddingHorizontal: 9,
        paddingVertical: 6,
    },
    recentChipActive: { borderColor: T.gold, backgroundColor: '#FFFBEB' },
    recentName: { fontSize: 11, fontWeight: '900', color: T.textPrimary, maxWidth: 88 },
    recentBank: { fontSize: 9, fontWeight: '600', color: T.textMuted, maxWidth: 88 },
    p2pMiniAvatar: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: T.navy,
        alignItems: 'center',
        justifyContent: 'center',
    },
    p2pMiniAvatarTxt: { color: T.gold, fontSize: 11, fontWeight: '900' },

    // Form Fields
    fieldHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    fieldLabel: { color: '#1E293B', fontSize: 11.5, fontWeight: '800', marginBottom: 5 },
    fieldLimitHint: { color: T.textMuted, fontSize: 10.5, fontWeight: '700' },
    counterTxt: { fontSize: 10, color: T.textMuted, fontWeight: '800' },
    counterTxtOk: { color: T.emeraldDark },
    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceMuted,
        borderWidth: 1.2,
        borderColor: T.cardBorder,
        borderRadius: 13,
        height: 48,
        paddingHorizontal: 12,
    },
    inputBoxFocused: { borderColor: T.gold, backgroundColor: '#FFFFFF' },
    textInput: { flex: 1, color: T.textPrimary, fontSize: 13, fontWeight: '700' },
    monoInput: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 1, fontSize: 14 },
    smartPastePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.goldSoft,
        borderWidth: 1,
        borderBottomWidth: 2,
        borderColor: T.gold,
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 9,
    },
    smartPasteTxt: { color: T.navy, fontSize: 10.5, fontWeight: '900' },
    contactPickBtn: {
        width: 30,
        height: 28,
        borderRadius: 9,
        backgroundColor: T.indigoSoft,
        borderWidth: 1,
        borderColor: '#C7D2FE',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Bank Selector & Popular Chips
    bankTrigger: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: T.surfaceMuted,
        borderWidth: 1.2,
        borderColor: T.cardBorder,
        borderRadius: 13,
        height: 48,
        paddingHorizontal: 12,
    },
    bankTriggerFilled: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    emptyBankCircle: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: T.goldSoft,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bankPlaceholder: { color: T.textMuted, fontSize: 12.5, fontWeight: '600' },
    selectedBankName: { color: T.textPrimary, fontSize: 13, fontWeight: '800', flex: 1 },
    popularBanksRow: { flexDirection: 'row', gap: 6, marginTop: 8, paddingBottom: 2 },
    popularBankChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
        borderRadius: 20,
        paddingHorizontal: 9,
        paddingVertical: 5,
    },
    popularBankChipActive: { backgroundColor: T.navy, borderColor: T.gold },
    popularBankTxt: { color: '#334155', fontSize: 10.5, fontWeight: '800', maxWidth: 78 },
    popularBankTxtActive: { color: '#FFFFFF' },

    // Resolving / Error / Verified Card
    resolvingBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFBEB',
        borderWidth: 1.2,
        borderColor: T.goldBorder,
        borderRadius: 13,
        padding: 11,
        marginTop: 10,
    },
    resolvingTitle: { color: T.goldDeep, fontSize: 12, fontWeight: '900' },
    resolvingSub: { color: '#B45309', fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    resolveErrBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.dangerSoft,
        borderWidth: 1.2,
        borderColor: '#FECACA',
        borderRadius: 13,
        padding: 11,
        marginTop: 10,
    },
    resolveErrTitle: { color: T.danger, fontSize: 12, fontWeight: '900' },
    resolveErrSub: { color: '#991B1B', fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#FEE2E2',
        borderWidth: 1,
        borderColor: '#FCA5A5',
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
        marginLeft: 8,
    },
    retryBtnTxt: { color: T.danger, fontSize: 10.5, fontWeight: '900' },

    verifiedCard: {
        marginTop: 12,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1.2,
        borderBottomWidth: 3.5,
        borderColor: '#CBD5E1',
        overflow: 'hidden',
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 2,
    },
    verifiedHairline: { height: 3.5, width: '100%' },
    verifiedTopStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        paddingTop: 9,
        paddingBottom: 6,
    },
    liveGreenDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: T.emerald },
    verifiedTagTxt: { color: T.emeraldDark, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
    verifiedActionBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    miniIconBtn: {
        width: 26,
        height: 26,
        borderRadius: 8,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    miniIconBtnStarred: { backgroundColor: T.goldSoft, borderColor: T.gold },
    verifiedBodyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 12,
        paddingBottom: 10,
    },
    verifiedAvatarBox: { position: 'relative' },
    verifiedBadgeDot: {
        position: 'absolute',
        right: -2,
        bottom: -2,
        width: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: T.emerald,
        borderWidth: 2,
        borderColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    p2pAvatarBig: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    p2pAvatarBigTxt: { color: T.gold, fontSize: 17, fontWeight: '900' },
    verifiedName: { color: T.textPrimary, fontSize: 14, fontWeight: '900' },
    verifiedBank: { color: T.textSecondary, fontSize: 11, fontWeight: '600', marginTop: 1 },
    accChip: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 3,
        marginTop: 5,
    },
    accChipCopied: { backgroundColor: T.emeraldSoft, borderColor: '#A7F3D0' },
    accChipTxt: {
        color: T.textPrimary,
        fontSize: 11,
        fontWeight: '800',
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    specsBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        backgroundColor: T.surfaceMuted,
        borderTopWidth: 1,
        borderColor: '#F1F5F9',
        paddingVertical: 7,
        paddingHorizontal: 8,
    },
    specItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    specTxt: { color: T.textSecondary, fontSize: 10, fontWeight: '800' },
    specDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#CBD5E1' },

    // Hero Amount Studio
    amountStudioWrap: { marginTop: 14 },
    heroAmountBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceMuted,
        borderWidth: 1.5,
        borderColor: T.cardBorder,
        borderRadius: 16,
        height: 58,
        paddingHorizontal: 12,
        gap: 10,
    },
    heroAmountBoxActive: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    heroAmountBoxError: { backgroundColor: '#FFF5F5', borderColor: T.danger },
    heroCurrencyBadge: {
        width: 34,
        height: 34,
        borderRadius: 10,
        backgroundColor: T.navy,
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroCurrencyTxt: { color: T.gold, fontSize: 18, fontWeight: '900' },
    heroAmountInput: { flex: 1, color: T.textPrimary, fontSize: 22, fontWeight: '900' },
    inlineWarnRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
    inlineWarnTxt: { color: T.danger, fontSize: 11.5, fontWeight: '700', flex: 1 },
    insufficientCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: T.dangerSoft,
        borderWidth: 1,
        borderColor: '#FECACA',
        borderRadius: 13,
        padding: 10,
        marginTop: 8,
    },
    insufficientIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#FEE2E2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    insufficientTitle: { color: '#991B1B', fontSize: 11.5, fontWeight: '900' },
    insufficientText: { color: '#B91C1C', fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    topupSmallBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.navy,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 10,
    },
    topupSmallBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
    quickPill: {
        width: '23%',
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 9,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderBottomWidth: 2.5,
        borderColor: T.cardBorder,
        borderRadius: 11,
    },
    quickPillActive: { backgroundColor: T.navy, borderColor: T.navy, borderBottomColor: T.gold },
    quickPillTxt: { color: T.textPrimary, fontSize: 11.5, fontWeight: '800' },
    quickPillTxtActive: { color: T.gold, fontWeight: '900' },
    quickPillMax: { backgroundColor: T.goldSoft, borderColor: T.gold, borderBottomColor: T.goldDark },
    quickPillMaxTxt: { color: T.navy, fontSize: 11.5, fontWeight: '900' },
    presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
    presetChip: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 16,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
    },
    presetChipActive: { backgroundColor: T.navy, borderColor: T.gold },
    presetChipTxt: { color: T.textSecondary, fontSize: 10.5, fontWeight: '700' },
    presetChipTxtActive: { color: T.gold, fontWeight: '900' },

    // Financial Breakdown Card
    summaryCard: {
        marginTop: 12,
        backgroundColor: T.surfaceMuted,
        borderRadius: 15,
        padding: 13,
        borderWidth: 1,
        borderColor: T.borderLight,
        gap: 6,
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLbl: { color: T.textSecondary, fontSize: 11.5, fontWeight: '600' },
    summaryVal: { color: T.textPrimary, fontSize: 12, fontWeight: '800' },
    summaryDivider: { height: 1, backgroundColor: T.borderLight, marginVertical: 3 },
    summaryTotalLbl: { color: T.textPrimary, fontSize: 12.5, fontWeight: '900' },
    summaryTotalVal: { color: T.navy, fontSize: 14.5, fontWeight: '900' },
    summaryBalanceAfterRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
    summaryBalanceAfterTxt: { fontSize: 10.5, fontWeight: '800' },

    // Submit Button
    submitBtn: {
        marginTop: 14,
        height: 52,
        borderRadius: 15,
        borderBottomWidth: 4,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    submitBtnActive: {
        backgroundColor: T.navy,
        borderBottomColor: T.gold,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
        elevation: 5,
    },
    submitBtnDisabled: { backgroundColor: '#E2E8F0', borderBottomColor: '#CBD5E1' },
    submitBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900', letterSpacing: 0.4 },
    submitBtnTextDisabled: { color: T.textMuted },

    // Recent History
    viewAllLink: { color: T.goldDark, fontSize: 11.5, fontWeight: '900' },
    historyFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
    historyFilterPill: {
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 14,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.borderLight,
    },
    historyFilterPillActive: { backgroundColor: T.navy, borderColor: T.gold },
    historyFilterTxt: { color: T.textSecondary, fontSize: 11, fontWeight: '800' },
    historyFilterTxtActive: { color: T.gold },
    emptyHistoryBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, gap: 5 },
    emptyHistoryTitle: { color: T.textPrimary, fontSize: 13, fontWeight: '800' },
    emptyHistorySub: { color: T.textMuted, fontSize: 11, textAlign: 'center', maxWidth: 260 },
    historyItemCard: {
        backgroundColor: T.surfaceMuted,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: T.borderLight,
        marginBottom: 8,
    },
    historyItemMain: { flexDirection: 'row', alignItems: 'center', padding: 11 },
    historyIconBox: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    historyName: { color: T.textPrimary, fontSize: 12.5, fontWeight: '800' },
    historyMeta: { color: T.textSecondary, fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    historyDate: { color: T.textMuted, fontSize: 9.5, fontWeight: '600' },
    statusPill: { paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5 },
    statusPillTxt: { fontSize: 8.5, fontWeight: '900' },
    historyAmt: { color: T.textPrimary, fontSize: 12.5, fontWeight: '900' },
    historyMiniActions: { flexDirection: 'row', gap: 5, marginTop: 5 },
    historyReceiptChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.cardBorder,
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 7,
    },
    historyReceiptChipTxt: { color: T.navy, fontSize: 9.5, fontWeight: '800' },
    historyRepeatChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: T.goldSoft,
        borderWidth: 1,
        borderColor: T.goldBorder,
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 7,
    },
    historyRepeatChipTxt: { color: T.goldDeep, fontSize: 9.5, fontWeight: '900' },

    // Floating Toast
    toastWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 99 },
    toastPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: T.navyDark,
        borderWidth: 1,
        borderColor: T.gold,
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
        elevation: 8,
    },
    toastTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

    // Device 2FA Lock Fortress Screen
    lockScreenWrap: {
        flex: 1,
        backgroundColor: T.navyDark,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    lockHeroCard: {
        width: '100%',
        maxWidth: 380,
        borderRadius: 26,
        padding: 24,
        alignItems: 'center',
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    lockShieldWrap: {
        width: 70,
        height: 70,
        borderRadius: 22,
        backgroundColor: 'rgba(245, 166, 35, 0.14)',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    lockBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(245, 166, 35, 0.15)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
        marginBottom: 10,
    },
    lockBadgeTxt: { color: T.gold, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.8 },
    lockTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', textAlign: 'center' },
    lockSub: { color: '#CBD5E1', fontSize: 12.5, textAlign: 'center', lineHeight: 19, marginTop: 8, marginBottom: 22 },
    lockPrimaryBtn: {
        width: '100%',
        height: 48,
        borderRadius: 14,
        backgroundColor: T.gold,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    lockPrimaryBtnTxt: { color: T.navyDark, fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
    lockSecondaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 14 },
    lockSecondaryBtnTxt: { color: '#CBD5E1', fontSize: 12.5, fontWeight: '700' },

    // Modals
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(5, 12, 31, 0.62)', justifyContent: 'flex-end' },
    modalBackdropCenter: {
        flex: 1,
        backgroundColor: 'rgba(5, 12, 31, 0.68)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
    },
    modalDragBar: {
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: '#CBD5E1',
        alignSelf: 'center',
        marginBottom: 12,
    },
    modalHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    modalTitle: { color: T.textPrimary, fontSize: 16, fontWeight: '900' },
    modalSubtitle: { color: T.textMuted, fontSize: 11, fontWeight: '600', marginTop: 2 },
    modalCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Bank Picker Modal
    bankModalCard: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        padding: 18,
        maxHeight: '82%',
    },
    bankSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceMuted,
        borderWidth: 1.2,
        borderColor: T.cardBorder,
        borderRadius: 13,
        height: 44,
        paddingHorizontal: 12,
        marginBottom: 12,
    },
    bankSearchInput: { flex: 1, color: T.textPrimary, fontSize: 13, fontWeight: '600' },
    bankRowItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 10,
        borderRadius: 12,
        gap: 10,
        marginBottom: 4,
    },
    bankRowItemActive: { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: T.goldBorder },
    bankItemName: { flex: 1, color: T.textPrimary, fontSize: 13, fontWeight: '700' },
    bankItemNameActive: { fontWeight: '900', color: T.navy },

    // Confirmation Modal
    confirmCard: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: T.cardBorder,
    },
    confirmHero: { padding: 18, alignItems: 'center' },
    confirmShieldBadge: {
        width: 44,
        height: 44,
        borderRadius: 15,
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    confirmHeroLbl: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
    confirmHeroAmt: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginTop: 2 },
    confirmHeroSub: { color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginTop: 2 },
    confirmDetailsBox: { padding: 16, gap: 8 },
    confirmRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    confirmLabel: { color: T.textMuted, fontSize: 12, fontWeight: '600' },
    confirmValue: { color: T.textPrimary, fontSize: 12, fontWeight: '700', flex: 1, textAlign: 'right' },
    confirmTotalVal: { color: T.navy, fontSize: 15, fontWeight: '900' },
    confirmActionRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
    cancelBtn: {
        flex: 1,
        height: 46,
        borderRadius: 13,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    cancelBtnText: { color: T.textSecondary, fontSize: 12, fontWeight: '900' },
    proceedBtn: {
        flex: 1.4,
        height: 46,
        borderRadius: 13,
        backgroundColor: T.navy,
        borderBottomWidth: 3,
        borderBottomColor: T.gold,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    proceedBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },

    // Processing & Error Modals
    processingCard: {
        width: '100%',
        maxWidth: 320,
        borderRadius: 22,
        padding: 24,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    processingTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', marginTop: 14 },
    processingSub: { color: '#CBD5E1', fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 6 },
    errorModalCard: {
        width: '100%',
        maxWidth: 360,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        padding: 22,
        alignItems: 'center',
    },
    errorModalIconCircle: {
        width: 58,
        height: 58,
        borderRadius: 20,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    errorModalTitle: { color: T.textPrimary, fontSize: 16, fontWeight: '900', textAlign: 'center' },
    errorModalMessage: { color: T.textSecondary, fontSize: 12.5, textAlign: 'center', lineHeight: 19, marginTop: 8, marginBottom: 14 },
    safeGuaranteePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
        marginBottom: 14,
    },
    safeGuaranteeText: { color: '#065F46', fontSize: 10.5, fontWeight: '800' },
    errorModalBtn: {
        height: 46,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    errorModalBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },

    // Receipt Modal
    receiptSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        padding: 18,
        maxHeight: '90%',
    },
    receiptCaptureWrap: {
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 14,
        borderWidth: 1,
        borderColor: T.borderLight,
    },
    receiptHeaderBrand: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    receiptBrandLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    receiptLogoImg: { width: 34, height: 34, borderRadius: 10 },
    receiptBrandTitle: { color: T.navy, fontSize: 13, fontWeight: '900' },
    receiptBrandSub: { color: T.textMuted, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.5 },
    receiptVerifiedSeal: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 10,
    },
    receiptVerifiedSealTxt: { color: '#065F46', fontSize: 9, fontWeight: '900' },
    receiptHeroCard: { borderRadius: 16, padding: 15, marginBottom: 12 },
    receiptHeroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    debitPill: { backgroundColor: 'rgba(245, 166, 35, 0.2)', paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 6 },
    debitPillTxt: { color: '#FDE68A', fontSize: 9.5, fontWeight: '900' },
    successPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    successPillTxt: { color: '#4ADE80', fontSize: 10, fontWeight: '900' },
    receiptHeroAmt: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
    receiptHeroMeta: { color: '#CBD5E1', fontSize: 10.5, fontWeight: '600', marginTop: 3 },
    receiptInfoCard: { backgroundColor: T.surfaceMuted, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: T.borderLight },
    receiptRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 7,
        borderBottomWidth: 1,
        borderColor: '#E2E8F0',
    },
    receiptLbl: { color: T.textMuted, fontSize: 11, fontWeight: '700' },
    receiptVal: { color: T.textPrimary, fontSize: 11.5, fontWeight: '800', flex: 1, textAlign: 'right' },
    refCopyPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.goldBorder,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        maxWidth: '68%',
    },
    refCopyTxt: { color: T.navy, fontSize: 10.5, fontWeight: '800', flexShrink: 1 },
    securityFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 10 },
    securityFooterTxt: { color: T.textMuted, fontSize: 10, fontWeight: '700' },
    receiptPrimaryBtn: {
        height: 46,
        borderRadius: 13,
        backgroundColor: T.gold,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
    },
    receiptPrimaryBtnTxt: { color: T.navyDark, fontSize: 12.5, fontWeight: '900' },
    receiptSplitBtn: {
        flex: 1,
        height: 44,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    receiptSplitBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
    receiptOutlineBtn: {
        height: 44,
        borderRadius: 13,
        backgroundColor: T.surfaceMuted,
        borderWidth: 1,
        borderColor: T.cardBorder,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    receiptOutlineBtnTxt: { color: T.navy, fontSize: 12, fontWeight: '800' },
    receiptCloseBtn: { height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    receiptCloseBtnTxt: { color: T.textMuted, fontSize: 12.5, fontWeight: '800' },
});
