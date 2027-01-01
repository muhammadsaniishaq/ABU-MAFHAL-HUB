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
    Easing,
    RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Rect, Defs, LinearGradient as SvgLinearGradient, Stop, Polygon, G } from 'react-native-svg';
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

// ─── 2026 Flagship Neo-Bank Design System ────────────────────────────────────
const T = {
    bg: '#F1F5FA',
    surface: '#FFFFFF',
    surfaceSoft: '#F8FAFC',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    obsidian: '#050B18',
    navy: '#0B1736',
    royal: '#152C6B',
    sapphire: '#2563EB',
    gold: '#F5A623',
    goldBright: '#FBBF24',
    goldDark: '#D97706',
    goldDeep: '#92400E',
    goldSoft: '#FFFBEB',
    goldBorder: '#FDE68A',
    emerald: '#10B981',
    emeraldDark: '#059669',
    emeraldSoft: '#ECFDF5',
    sky: '#0EA5E9',
    skySoft: '#E0F2FE',
    indigo: '#4F46E5',
    indigoSoft: '#EEF2FF',
    violet: '#7C3AED',
    violetSoft: '#F5F3FF',
    danger: '#EF4444',
    dangerDark: '#DC2626',
    dangerSoft: '#FEF2F2',
    ink: '#0A1328',
    inkSub: '#475569',
    inkMuted: '#64748B',
};

const TRANSFER_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#0B1736', '#1D4ED8'],
        accentColor: '#F5A623',
        tag: 'STEP 1 • LIVE WALLET SYNC',
        title: 'Real-Time Wallet Balance',
        desc: 'Your balance stays synced automatically before and after every Bank or Member transfer. Tap anytime to top up.',
    },
    {
        key: 'pass',
        icon: 'sparkles',
        accent: ['#065F46', '#10B981'],
        accentColor: '#10B981',
        tag: 'STEP 2 • 3D HOLOGRAPHIC PASS',
        title: 'Flip 3D Card & Quick Dock',
        desc: 'Tap your 3D metallic card to reveal live NIBSS transfer fees and your real-time 24-hour spending limit meter. Use the 4 glowing dock icons below for 1-tap shortcuts.',
    },
    {
        key: 'modeTabs',
        icon: 'swap-horizontal',
        accent: ['#1E3A8A', '#3B82F6'],
        accentColor: '#3B82F6',
        tag: 'STEP 3 • SLIDING CHANNEL PILL',
        title: 'Bank Transfer or ₦0 Member P2P',
        desc: 'Glide seamlessly between instant NIBSS Nigerian bank settlements and 100% FREE member-to-member wallet transfers.',
    },
    {
        key: 'form',
        icon: 'paper-plane',
        accent: ['#92400E', '#F59E0B'],
        accentColor: '#F59E0B',
        tag: 'STEP 4 • SMART BANK VISUAL GRID',
        title: 'Smart Paste, Visual Banks & 1-Tap Repeat',
        desc: 'Paste any account text to auto-detect both NUBAN & bank name, pick popular banks from the icon grid, star cloud favorites, and download official PDF/PNG receipts.',
        finishLabel: 'Start Sending ⚡',
    },
];

export interface BankItem {
    id: string;
    code: string;
    name: string;
    shortName?: string;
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
    { id: '171', code: '999992', name: 'OPay Digital Services (OPay)', shortName: 'OPay', logo: VERIFIED_BANK_LOGOS['999992'], color: '#00B050' },
    { id: '169', code: '999991', name: 'PalmPay', shortName: 'PalmPay', logo: VERIFIED_BANK_LOGOS['999991'], color: '#662D91' },
    { id: '688', code: '50515', name: 'Moniepoint MFB', shortName: 'Moniepoint', logo: VERIFIED_BANK_LOGOS['50515'], color: '#0056D2' },
    { id: '168', code: '50211', name: 'Kuda Bank', shortName: 'Kuda', logo: VERIFIED_BANK_LOGOS['50211'], color: '#40196D' },
    { id: '9', code: '058', name: 'Guaranty Trust Bank (GTBank)', shortName: 'GTBank', logo: VERIFIED_BANK_LOGOS['058'], color: '#E03C31' },
    { id: '21', code: '057', name: 'Zenith Bank', shortName: 'Zenith', logo: VERIFIED_BANK_LOGOS['057'], color: '#D42E12' },
    { id: '1', code: '044', name: 'Access Bank', shortName: 'Access', logo: VERIFIED_BANK_LOGOS['044'], color: '#0033A1' },
    { id: '20', code: '033', name: 'United Bank for Africa (UBA)', shortName: 'UBA', logo: VERIFIED_BANK_LOGOS['033'], color: '#C8102E' },
    { id: '7', code: '011', name: 'First Bank of Nigeria', shortName: 'FirstBank', logo: VERIFIED_BANK_LOGOS['011'], color: '#003B70' },
    { id: '17', code: '232', name: 'Sterling Bank', shortName: 'Sterling', logo: VERIFIED_BANK_LOGOS['232'], color: '#E31B23' },
    { id: '19', code: '035', name: 'Wema Bank (ALAT)', shortName: 'Wema', logo: VERIFIED_BANK_LOGOS['035'], color: '#781848' },
    { id: '6', code: '070', name: 'Fidelity Bank', shortName: 'Fidelity', logo: VERIFIED_BANK_LOGOS['070'], color: '#1B365D' },
    { id: '8', code: '214', name: 'First City Monument Bank (FCMB)', shortName: 'FCMB', logo: VERIFIED_BANK_LOGOS['214'], color: '#5B2C82' },
    { id: '18', code: '032', name: 'Union Bank of Nigeria', shortName: 'Union', logo: VERIFIED_BANK_LOGOS['032'], color: '#009FE3' },
    { id: '16', code: '221', name: 'Stanbic IBTC Bank', shortName: 'Stanbic', logo: VERIFIED_BANK_LOGOS['221'], color: '#0033A0' },
    { id: '14', code: '076', name: 'Polaris Bank', shortName: 'Polaris', logo: VERIFIED_BANK_LOGOS['076'], color: '#5C2D91' },
    { id: '166', code: '302', name: 'TAJ Bank', shortName: 'TAJ', logo: VERIFIED_BANK_LOGOS['302'], color: '#C41230' },
    { id: '167', code: '301', name: 'Jaiz Bank', shortName: 'Jaiz', logo: VERIFIED_BANK_LOGOS['301'], color: '#047857' },
    { id: '5', code: '050', name: 'Ecobank Nigeria', shortName: 'Ecobank', logo: VERIFIED_BANK_LOGOS['050'], color: '#005C8A' },
    { id: '11', code: '082', name: 'Keystone Bank', shortName: 'Keystone', logo: VERIFIED_BANK_LOGOS['082'], color: '#002B49' },
    { id: '303', code: '303', name: 'Lotus Bank', shortName: 'Lotus', logo: VERIFIED_BANK_LOGOS['303'], color: '#0A3B32' },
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
const QUICK_AMOUNTS = [1000, 2000, 5000, 10000, 20000, 50000, 100000];
const NARRATION_PRESETS = [
    { label: 'Support', icon: 'heart-outline' as const },
    { label: 'Payment', icon: 'card-outline' as const },
    { label: 'Business', icon: 'briefcase-outline' as const },
    { label: 'Family', icon: 'home-outline' as const },
    { label: 'Bill', icon: 'receipt-outline' as const },
    { label: 'Gift', icon: 'gift-outline' as const },
];

// ─── Ultra-Modern 3D Glossy Gradient Squircle Icon Badge (Memoized for 60fps) ─
const Glass3DIcon = React.memo(function Glass3DIcon({
    name,
    colors,
    size = 40,
    iconSize = 19,
    iconColor = '#FFFFFF',
    glowColor,
}: {
    name: keyof typeof Ionicons.glyphMap;
    colors: [string, string];
    size?: number;
    iconSize?: number;
    iconColor?: string;
    glowColor?: string;
}) {
    const radius = Math.round(size * 0.34);
    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: radius,
                shadowColor: glowColor || colors[0],
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.28,
                shadowRadius: 10,
                elevation: 5,
            }}
        >
            <LinearGradient
                colors={colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                    flex: 1,
                    borderRadius: radius,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.32)',
                    overflow: 'hidden',
                }}
            >
                {/* Specular glass top highlight */}
                <View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: '44%',
                        backgroundColor: 'rgba(255,255,255,0.18)',
                        borderTopLeftRadius: radius,
                        borderTopRightRadius: radius,
                    }}
                />
                <Ionicons name={name} size={iconSize} color={iconColor} />
            </LinearGradient>
        </View>
    );
});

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

// Crisp Bank Logo Tile with Colored Fallback Ring (Memoized for 60fps)
const BankLogoBadge = React.memo(function BankLogoBadge({ bank, size = 30 }: { bank: BankItem; size?: number }) {
    const [imgFailed, setImgFailed] = useState(false);
    const logoUri = VERIFIED_BANK_LOGOS[bank.code] || bank.logo;

    useEffect(() => {
        setImgFailed(false);
    }, [bank.code, bank.logo]);

    if (!logoUri || imgFailed) {
        const initial = (bank.shortName || bank.name || 'B').charAt(0).toUpperCase();
        const bg = bank.color || T.navy;
        return (
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: Math.round(size * 0.36),
                    backgroundColor: bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1.5,
                    borderColor: 'rgba(255,255,255,0.5)',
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
                borderRadius: Math.round(size * 0.36),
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
                style={{ width: size * 0.78, height: size * 0.78, resizeMode: 'contain' }}
                onError={() => setImgFailed(true)}
            />
        </View>
    );
});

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

// ─── Ultra-Fast Module-Level Scoped Memory Cache (0ms Instant Page Opens!) ───
// Strictly keyed by userId — auto-wiped immediately if account changes or signs out.
const BANKS_CACHE_KEY = '@cached_nigerian_banks_v1';
const BANKS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let _cachedBanksList: BankItem[] | null = null;
let _cachedBanksFetchedAt = 0;

interface TransferMemCache {
    userId: string;
    userEmail: string;
    userName: string;
    balance: number;
    kycTier: number;
    status: string;
    role: string;
    transferStatus: string;
    transferApproved: boolean;
    transferUnlockAt: string | null;
    transferRejectionReason: string | null;
    deviceVerified: boolean | null;
    cloudBeneficiaries: RecentBeneficiary[];
    localBeneficiaries: RecentBeneficiary[];
    recentP2P: RecentP2PContact[];
    history: any[];
    usedLast24h: number;
    privacyHide: boolean;
    lastSyncAt: number;
}

let _transferCache: TransferMemCache | null = null;

function clearTransferMemCache() {
    _transferCache = null;
}

// 3D Floating Smartphone + Bank + Orbiting 24K Gold Paper Plane & Shield SVG Illustration
function TransferHero3DArt({ accent = '#F5B82E', accentBright = '#FDE047' }: { accent?: string; accentBright?: string }) {
    return (
        <Svg width={136} height={116} viewBox="0 0 150 128">
            <Defs>
                <SvgLinearGradient id="phoneBody" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#2563EB" />
                    <Stop offset="0.55" stopColor="#102C7A" />
                    <Stop offset="1" stopColor="#051033" />
                </SvgLinearGradient>
                <SvgLinearGradient id="goldRibbon" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={accentBright} />
                    <Stop offset="0.55" stopColor={accent} />
                    <Stop offset="1" stopColor="#B45309" />
                </SvgLinearGradient>
                <SvgLinearGradient id="shieldFill" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#1E3A8A" />
                    <Stop offset="1" stopColor="#061238" />
                </SvgLinearGradient>
            </Defs>
            {/* Back Gold Orbital Sweep */}
            <Path d="M18 84 C6 68, 28 44, 72 34 C112 25, 144 36, 136 56" fill="none" stroke="url(#goldRibbon)" strokeWidth="5.5" strokeLinecap="round" opacity="0.65" />
            {/* Tilted 3D Smartphone Frame */}
            <G transform="rotate(14 82 62)">
                <Rect x="48" y="10" width="66" height="104" rx="14" fill="#CBD5E1" opacity="0.88" />
                <Rect x="51" y="13" width="60" height="98" rx="11" fill="url(#phoneBody)" />
                {/* Phone Notch */}
                <Rect x="72" y="17" width="18" height="3.5" rx="2" fill="#041036" opacity="0.65" />
                {/* White 3D Bank Pillars Icon inside Screen */}
                <Path d="M62 46 L81 35 L100 46 Z" fill="#FFFFFF" />
                <Rect x="64" y="48" width="34" height="3" rx="1.5" fill="#E2E8F0" />
                <Rect x="67" y="53" width="4.5" height="13" rx="1.2" fill="#FFFFFF" />
                <Rect x="75" y="53" width="4.5" height="13" rx="1.2" fill="#FFFFFF" />
                <Rect x="83" y="53" width="4.5" height="13" rx="1.2" fill="#FFFFFF" />
                <Rect x="91" y="53" width="4.5" height="13" rx="1.2" fill="#FFFFFF" />
                <Rect x="63" y="68" width="36" height="4" rx="1.5" fill="#E2E8F0" />
            </G>
            {/* Front Gold Orbital Ribbon */}
            <Path d="M136 56 C128 74, 92 92, 52 94 C26 95, 16 90, 18 84" fill="none" stroke="url(#goldRibbon)" strokeWidth="6" strokeLinecap="round" />
            {/* 3D Golden Paper Plane */}
            <G transform="translate(22, 62)">
                <Polygon points="2,18 46,2 28,34 20,22" fill="url(#goldRibbon)" stroke="#FEF08A" strokeWidth="1.2" />
                <Polygon points="20,22 46,2 26,25" fill="#B45309" opacity="0.55" />
            </G>
            {/* 3D Gold-Trimmed Navy Security Shield with Checkmark */}
            <G transform="translate(94, 68)">
                <Path d="M20 2 L38 9 V23 C38 34 29 42 20 46 C11 42 2 34 2 23 V9 Z" fill="url(#shieldFill)" stroke="url(#goldRibbon)" strokeWidth="3.2" />
                <Path d="M13 24 L18 29 L28 18" fill="none" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
            </G>
        </Svg>
    );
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

    // Flagship 3D Spotlight Guide & Motion Values (strictly above early returns)
    const guide = useNinSpotlightGuide('@transfer_hub_spotlight_v3', TRANSFER_TOUR_STEPS);
    const hasWarmCache = Boolean(_transferCache?.userId);
    const [passFlipped, setPassFlipped] = useState(false);
    const passFlipAnim = useRef(new Animated.Value(0)).current;
    const entranceAnim = useRef(new Animated.Value(hasWarmCache ? 1 : 0.96)).current;
    const shimmerAnim = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const tabSlideAnim = useRef(new Animated.Value(0)).current;
    const [segmentWidth, setSegmentWidth] = useState(0);
    const [refreshing, setRefreshing] = useState(false);

    // Floating Toast Banner
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const showToast = useCallback((msg: string) => {
        setToastMsg(msg);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
    }, []);

    // Lightweight GPU-only animations (skip infinite loops on web for 0% CPU idle!)
    useEffect(() => {
        if (!hasWarmCache) {
            Animated.timing(entranceAnim, {
                toValue: 1,
                duration: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        }

        let shimmerLoop: Animated.CompositeAnimation | null = null;
        let pulseLoop: Animated.CompositeAnimation | null = null;

        if (Platform.OS !== 'web') {
            shimmerLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(shimmerAnim, {
                        toValue: 1,
                        duration: 2800,
                        easing: Easing.inOut(Easing.ease),
                        useNativeDriver: true,
                    }),
                    Animated.delay(3200),
                    Animated.timing(shimmerAnim, {
                        toValue: 0,
                        duration: 0,
                        useNativeDriver: true,
                    }),
                ])
            );
            shimmerLoop.start();

            pulseLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.28, duration: 950, useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 950, useNativeDriver: true }),
                ])
            );
            pulseLoop.start();
        }

        return () => {
            shimmerLoop?.stop();
            pulseLoop?.stop();
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
    }, [entranceAnim, shimmerAnim, pulseAnim, hasWarmCache]);

    const handleTogglePassFlip = useCallback(() => {
        if (Platform.OS !== 'web') {
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        }
        const next = !passFlipped;
        setPassFlipped(next);
        Animated.spring(passFlipAnim, {
            toValue: next ? 1 : 0,
            friction: 7,
            tension: 56,
            useNativeDriver: true,
        }).start();
    }, [passFlipped, passFlipAnim]);

    const passFrontRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
    const passBackRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
    const passFrontOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
    const passBackOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });
    const shimmerTranslate = shimmerAnim.interpolate({ inputRange: [0, 1], outputRange: [-260, 420] });

    // Mode: 'bank' = Bank Account Settlement | 'p2p' = Member-to-Member
    const [activeTab, setActiveTab] = useState<'bank' | 'p2p'>('bank');

    const switchTab = useCallback((nextTab: 'bank' | 'p2p') => {
        setActiveTab(nextTab);
        setTransferError(null);
        Animated.spring(tabSlideAnim, {
            toValue: nextTab === 'bank' ? 0 : 1,
            friction: 8,
            tension: 75,
            useNativeDriver: true,
        }).start();
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, [tabSlideAnim]);

    // User & Wallet States (Hydrated instantaneously from scoped memory cache; Privacy Hide Mode ON by default!)
    const [currentUserId, setCurrentUserId] = useState<string>(() => _transferCache?.userId || '');
    const [currentUserName, setCurrentUserName] = useState<string>(() => _transferCache?.userName || '');
    const [currentUserEmail, setCurrentUserEmail] = useState<string>(() => _transferCache?.userEmail || '');
    const [userBalance, setUserBalance] = useState<number>(() => _transferCache?.balance || 0);
    const [showBalance, setShowBalance] = useState<boolean>(() => (_transferCache ? !_transferCache.privacyHide : false));
    const [loadingBalance, setLoadingBalance] = useState(false);

    // Collapsible UI Sections for Clean Neo-Bank Focus
    const [showBankGrid, setShowBankGrid] = useState(false);
    const [showRecentActivity, setShowRecentActivity] = useState(false);

    // In-flight & throttle refs to eliminate duplicate fetches & cascading reloads
    const isFetchingRef = useRef(false);
    const lastFetchAtRef = useRef<number>(_transferCache?.lastSyncAt || 0);
    const historyLoadedRef = useRef<boolean>(Boolean(_transferCache?.history?.length));
    const skipNextResolveRef = useRef<boolean>(false);

    const toggleShowBalance = useCallback(() => {
        setShowBalance((prev) => {
            const next = !prev;
            if (_transferCache) _transferCache.privacyHide = !next;
            AsyncStorage.setItem('@transfer_privacy_hide', next ? 'false' : 'true').catch(() => {});
            showToast(next ? 'Balance visible' : 'Privacy Hide Mode active 🛡️');
            return next;
        });
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, [showToast]);

    const handleLockTransferHub = useCallback(async () => {
        if (!currentUserId) return;
        const key = `@device_transfer_verified_${currentUserId}`;
        if (_transferCache) {
            _transferCache.deviceVerified = false;
            _transferCache.privacyHide = true;
        }
        await AsyncStorage.removeItem(key).catch(() => {});
        if (Platform.OS !== 'web') {
            await SecureStore.deleteItemAsync(key).catch(() => {});
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }
        setShowBalance(false);
        setIsDeviceVerified(false);
        setShowDevice2FAModal(true);
    }, [currentUserId]);

    // ── 4 Switchable 2026 Luxury Transfer Themes (Persisted in AsyncStorage) ──
    type TransferThemeKey = 'royal' | 'emerald' | 'sapphire' | 'amethyst';
    const TRANSFER_THEMES: Record<TransferThemeKey, {
        label: string;
        headerGrad: [string, string, string];
        accent: string;
        accentBright: string;
        btnGrad: [string, string, string];
        btnText: string;
        pageBg: string;
        glow: string;
        dot: string;
    }> = {
        royal: {
            label: 'Royal Gold',
            headerGrad: ['#030C29', '#081A4B', '#112B6E'],
            accent: '#F5B82E',
            accentBright: '#FDE047',
            btnGrad: ['#FDE047', '#F5B82E', '#D97706'],
            btnText: '#041036',
            pageBg: '#F3F6FB',
            glow: 'rgba(245, 184, 46, 0.16)',
            dot: '#F5B82E',
        },
        emerald: {
            label: 'Emerald',
            headerGrad: ['#021C16', '#043A2C', '#065F46'],
            accent: '#34D399',
            accentBright: '#A7F3D0',
            btnGrad: ['#6EE7B7', '#10B981', '#059669'],
            btnText: '#022C22',
            pageBg: '#F0FDF8',
            glow: 'rgba(52, 211, 153, 0.18)',
            dot: '#10B981',
        },
        sapphire: {
            label: 'Sapphire',
            headerGrad: ['#091024', '#132454', '#1D4ED8'],
            accent: '#38BDF8',
            accentBright: '#BAE6FD',
            btnGrad: ['#7DD3FC', '#38BDF8', '#0284C7'],
            btnText: '#082F49',
            pageBg: '#F1F6FF',
            glow: 'rgba(56, 189, 248, 0.18)',
            dot: '#38BDF8',
        },
        amethyst: {
            label: 'Imperial',
            headerGrad: ['#170B2E', '#2E1065', '#5B21B6'],
            accent: '#F472B6',
            accentBright: '#FBCFE8',
            btnGrad: ['#FBCFE8', '#F472B6', '#DB2777'],
            btnText: '#3B0764',
            pageBg: '#FAF5FF',
            glow: 'rgba(244, 114, 182, 0.18)',
            dot: '#EC4899',
        },
    };
    const [themeKey, setThemeKey] = useState<TransferThemeKey>('royal');
    const [showThemePicker, setShowThemePicker] = useState(false);
    const activeTheme = TRANSFER_THEMES[themeKey];
    const cardFloatAnim = useRef(new Animated.Value(0)).current;

    const selectTransferTheme = useCallback((key: TransferThemeKey) => {
        setThemeKey(key);
        AsyncStorage.setItem('@transfer_luxury_theme_v1', key).catch(() => {});
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, []);

    useEffect(() => {
        AsyncStorage.getItem('@transfer_luxury_theme_v1')
            .then((saved) => {
                if (saved && (saved === 'royal' || saved === 'emerald' || saved === 'sapphire' || saved === 'amethyst')) {
                    setThemeKey(saved);
                }
            })
            .catch(() => {});
        if (Platform.OS !== 'web') {
            const floatLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(cardFloatAnim, { toValue: -3.5, duration: 2100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                    Animated.timing(cardFloatAnim, { toValue: 0, duration: 2100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                ])
            );
            floatLoop.start();
            return () => floatLoop.stop();
        }
    }, [cardFloatAnim]);

    useEffect(() => {
        AsyncStorage.getItem('@transfer_privacy_hide')
            .then((val) => {
                const nextHide = val !== 'false';
                if (_transferCache) _transferCache.privacyHide = nextHide;
                setShowBalance(!nextHide);
            })
            .catch(() => {});
    }, []);

    // Nigerian Banks State (Cached in memory + AsyncStorage for 24h!)
    const [banksList, setBanksList] = useState<BankItem[]>(() => _cachedBanksList || DEFAULT_BANKS);
    const banksListRef = useRef<BankItem[]>(_cachedBanksList || DEFAULT_BANKS);
    useEffect(() => {
        banksListRef.current = banksList;
    }, [banksList]);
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
    const [localRecentBeneficiaries, setLocalRecentBeneficiaries] = useState<RecentBeneficiary[]>(() => _transferCache?.localBeneficiaries || []);
    const [cloudBankBeneficiaries, setCloudBankBeneficiaries] = useState<RecentBeneficiary[]>(() => _transferCache?.cloudBeneficiaries || []);
    const [recentP2PContacts, setRecentP2PContacts] = useState<RecentP2PContact[]>(() => _transferCache?.recentP2P || []);

    // Transfer History & 24h Limit Tracking
    const [transferHistory, setTransferHistory] = useState<any[]>(() => _transferCache?.history || []);
    const [historyFilter, setHistoryFilter] = useState<'all' | 'bank' | 'p2p'>('all');
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [usedLast24h, setUsedLast24h] = useState<number>(() => _transferCache?.usedLast24h || 0);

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

    // KYC Tier & Compliance States (Hydrated immediately from cache; null only on true cold first load!)
    const [userKycTier, setUserKycTier] = useState<number | null>(() => (_transferCache ? _transferCache.kycTier : null));
    const [userStatus, setUserStatus] = useState<string>(() => _transferCache?.status || 'active');
    const [userRole, setUserRole] = useState<string>(() => _transferCache?.role || 'user');
    const [transferStatus, setTransferStatus] = useState<string>(() => _transferCache?.transferStatus || 'not_applied');
    const [transferApproved, setTransferApproved] = useState<boolean>(() => Boolean(_transferCache?.transferApproved));
    const [transferUnlockAt, setTransferUnlockAt] = useState<string | null>(() => _transferCache?.transferUnlockAt || null);
    const [transferRejectionReason, setTransferRejectionReason] = useState<string | null>(() => _transferCache?.transferRejectionReason || null);
    const [showActivationModal, setShowActivationModal] = useState<boolean>(false);
    const [cooldownRemainingSeconds, setCooldownRemainingSeconds] = useState<number>(0);

    // Device 2FA Authorization Guard (Hydrated immediately from cache for 0ms open!)
    const [isDeviceVerified, setIsDeviceVerified] = useState<boolean | null>(() => (_transferCache ? _transferCache.deviceVerified : null));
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

    // Match a bank object by code or fuzzy name (stable ref — NEVER triggers reload cascades!)
    const findBankMatch = useCallback((bankNameOrCode?: string, fallbackCode?: string): BankItem | null => {
        if (!bankNameOrCode && !fallbackCode) return null;
        const list = banksListRef.current;
        if (fallbackCode) {
            const byCode = list.find((b) => b.code === fallbackCode);
            if (byCode) return byCode;
        }
        const raw = String(bankNameOrCode || '').trim().toLowerCase();
        if (!raw) return null;

        const direct = list.find(
            (b) => b.name.toLowerCase() === raw || b.name.toLowerCase().includes(raw) || raw.includes(b.name.toLowerCase().split(' ')[0])
        );
        if (direct) return direct;

        for (const hint of BANK_KEYWORD_HINTS) {
            if (hint.keywords.some((kw) => raw.includes(kw))) {
                const found = list.find((b) => b.code === hint.code) || DEFAULT_BANKS.find((b) => b.code === hint.code);
                if (found) return found;
            }
        }
        return null;
    }, []);

    // Deep-link params (e.g. from Beneficiaries Vault -> Pay)
    const appliedParamsRef = useRef<string>('');
    useEffect(() => {
        const key = `${params.tab || ''}|${params.accountNumber || ''}|${params.bankName || ''}|${params.bankCode || ''}|${params.recipient || ''}|${params.amount || ''}`;
        if (!key.replace(/\|/g, '') || appliedParamsRef.current === key) return;
        appliedParamsRef.current = key;

        if (params.tab === 'p2p' || params.recipient) {
            switchTab('p2p');
            if (params.recipient) setRecipientQuery(String(params.recipient));
        } else if (params.accountNumber) {
            switchTab('bank');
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
    }, [params, findBankMatch, showToast, switchTab]);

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
        for (const c of cloudBankBeneficiaries) {
            if (c.accountNumber && !seen.has(c.accountNumber)) {
                seen.add(c.accountNumber);
                out.push(c);
            }
        }
        for (const l of localRecentBeneficiaries) {
            if (l.accountNumber && !seen.has(l.accountNumber)) {
                seen.add(l.accountNumber);
                out.push(l);
            }
        }
        return out.slice(0, 12);
    }, [cloudBankBeneficiaries, localRecentBeneficiaries]);

    const matchingCloudBeneficiary = useMemo(() => {
        const cleanAcc = accountNumber.trim();
        if (cleanAcc.length !== 10) return null;
        return cloudBankBeneficiaries.find((b) => b.accountNumber === cleanAcc) || null;
    }, [accountNumber, cloudBankBeneficiaries]);

    const isSavedFavorite = Boolean(matchingCloudBeneficiary);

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
            const parsedBank: RecentBeneficiary[] = bankRaw ? JSON.parse(bankRaw) : [];
            const parsedP2P: RecentP2PContact[] = p2pRaw ? JSON.parse(p2pRaw) : [];
            setLocalRecentBeneficiaries(parsedBank);
            setRecentP2PContacts(parsedP2P);
            if (_transferCache && _transferCache.userId === userId) {
                _transferCache.localBeneficiaries = parsedBank;
                _transferCache.recentP2P = parsedP2P;
            }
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
        if (!userId) return false;
        try {
            const key = `@device_transfer_verified_${userId}`;
            let verified = await AsyncStorage.getItem(key);
            if (verified !== 'true' && Platform.OS !== 'web') {
                verified = await SecureStore.getItemAsync(key).catch(() => null);
            }
            const ok = verified === 'true';
            if (_transferCache && _transferCache.userId === userId) {
                _transferCache.deviceVerified = ok;
            }
            setIsDeviceVerified(ok);
            setShowDevice2FAModal(!ok);
            return ok;
        } catch {
            setIsDeviceVerified(false);
            setShowDevice2FAModal(true);
            return false;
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
                if (_transferCache && _transferCache.userId === userId) {
                    _transferCache.cloudBeneficiaries = bankOnly;
                }
            }
        } catch {}
    }, [findBankMatch]);

    const fetchTransferHistory = useCallback(async (userId: string, includeRows = true) => {
        if (!userId) return;
        if (includeRows) setLoadingHistory(true);
        try {
            const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            const limitPromise = supabase
                .from('transactions')
                .select('amount, status')
                .eq('user_id', userId)
                .in('type', ['withdrawal', 'transfer'])
                .in('status', ['success', 'successful', 'completed', 'pending', 'processing'])
                .gte('created_at', since24h);

            if (!includeRows) {
                const { data: recent24h } = await limitPromise;
                if (Array.isArray(recent24h)) {
                    const total24h = recent24h.reduce((sum: number, row: any) => sum + (Number(row.amount) || 0), 0);
                    setUsedLast24h(total24h);
                    if (_transferCache && _transferCache.userId === userId) _transferCache.usedLast24h = total24h;
                }
                return;
            }

            const [{ data, error }, { data: recent24h }] = await Promise.all([
                supabase
                    .from('transactions')
                    .select('*')
                    .eq('user_id', userId)
                    .in('type', ['withdrawal', 'transfer'])
                    .order('created_at', { ascending: false })
                    .limit(15),
                limitPromise,
            ]);

            if (!error && data) {
                historyLoadedRef.current = true;
                setTransferHistory(data);
                if (_transferCache && _transferCache.userId === userId) _transferCache.history = data;
            }
            if (Array.isArray(recent24h)) {
                const total24h = recent24h.reduce((sum: number, row: any) => sum + (Number(row.amount) || 0), 0);
                setUsedLast24h(total24h);
                if (_transferCache && _transferCache.userId === userId) _transferCache.usedLast24h = total24h;
            }
        } catch {} finally {
            if (includeRows) setLoadingHistory(false);
        }
    }, []);

    // Ultra-Fast Parallel User Data Sync (Local getSession ~1ms + In-flight lock + 12s Focus Throttle!)
    const fetchUserData = useCallback(async (force = false) => {
        if (isFetchingRef.current) return;
        const now = Date.now();
        if (!force && _transferCache?.userId && now - lastFetchAtRef.current < 12000) {
            return;
        }
        isFetchingRef.current = true;
        setLoadingBalance(true);

        try {
            // Instant local session read (1ms vs 400-1500ms remote getUser()!)
            const { data: sessionData } = await supabase.auth.getSession();
            let user = sessionData?.session?.user || null;
            if (!user) {
                const { data: userRes } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
                user = userRes?.user || null;
            }

            if (user) {
                // 🛡️ Cross-account isolation: wipe cache instantly if user switched accounts
                if (_transferCache && _transferCache.userId !== user.id) {
                    clearTransferMemCache();
                    setUserKycTier(null);
                    setIsDeviceVerified(null);
                    setTransferHistory([]);
                    setCloudBankBeneficiaries([]);
                    setLocalRecentBeneficiaries([]);
                    setRecentP2PContacts([]);
                    setUsedLast24h(0);
                    historyLoadedRef.current = false;
                }

                setCurrentUserId(user.id);
                if (user.email) setCurrentUserEmail(user.email);

                // Run local device check + local recents + profile query + 24h limit + beneficiaries ALL IN PARALLEL!
                const [, , profRes] = await Promise.all([
                    checkDeviceVerification(user.id),
                    loadLocalRecents(user.id),
                    supabase
                        .from('profiles')
                        .select('balance, full_name, kyc_tier, status, role, transfer_status, transfer_approved, transfer_approved_at, transfer_unlock_at, transfer_rejection_reason')
                        .eq('id', user.id)
                        .single(),
                    fetchTransferHistory(user.id, force || historyLoadedRef.current),
                    fetchCloudBankBeneficiaries(user.id),
                ]);

                const data = profRes?.data;
                const nextBalance = data ? (Number(data.balance) || 0) : 0;
                const nextName = data?.full_name || '';
                const nextTier = data ? (Number(data.kyc_tier) || 1) : 1;
                const nextStatus = data?.status || 'active';
                const nextRole = data?.role || 'user';
                const nextTrfStatus = data?.transfer_status || 'not_applied';
                const nextTrfApproved = Boolean(data?.transfer_approved);
                const nextUnlockAt = data?.transfer_unlock_at || null;
                const nextRejectReason = data?.transfer_rejection_reason || null;

                setUserBalance(nextBalance);
                if (nextName) setCurrentUserName(nextName);
                setUserKycTier(nextTier);
                setUserStatus(nextStatus);
                setUserRole(nextRole);
                setTransferStatus(nextTrfStatus);
                setTransferApproved(nextTrfApproved);
                setTransferUnlockAt(nextUnlockAt);
                setTransferRejectionReason(nextRejectReason);

                lastFetchAtRef.current = Date.now();
                _transferCache = {
                    userId: user.id,
                    userEmail: user.email || _transferCache?.userEmail || '',
                    userName: nextName || _transferCache?.userName || '',
                    balance: nextBalance,
                    kycTier: nextTier,
                    status: nextStatus,
                    role: nextRole,
                    transferStatus: nextTrfStatus,
                    transferApproved: nextTrfApproved,
                    transferUnlockAt: nextUnlockAt,
                    transferRejectionReason: nextRejectReason,
                    deviceVerified: _transferCache?.deviceVerified ?? null,
                    cloudBeneficiaries: _transferCache?.cloudBeneficiaries || [],
                    localBeneficiaries: _transferCache?.localBeneficiaries || [],
                    recentP2P: _transferCache?.recentP2P || [],
                    history: _transferCache?.history || [],
                    usedLast24h: _transferCache?.usedLast24h || 0,
                    privacyHide: _transferCache?.privacyHide ?? true,
                    lastSyncAt: lastFetchAtRef.current,
                };
            } else {
                clearTransferMemCache();
                setCurrentUserId('');
                setCurrentUserEmail('');
                setIsDeviceVerified(false);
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
            setIsDeviceVerified((prev) => (prev === null ? false : prev));
        } finally {
            isFetchingRef.current = false;
            setLoadingBalance(false);
        }
    }, [checkDeviceVerification, loadLocalRecents, fetchTransferHistory, fetchCloudBankBeneficiaries]);

    // Single focus-driven sync (eliminates duplicate double-fetching on mount!)
    useFocusEffect(
        useCallback(() => {
            fetchUserData(false);
        }, [fetchUserData])
    );

    // Load Connected Nigerian Banks ONCE per 24h (memory + AsyncStorage cache!)
    useEffect(() => {
        let isMounted = true;
        const loadBanksCached = async () => {
            if (_cachedBanksList && Date.now() - _cachedBanksFetchedAt < BANKS_CACHE_TTL_MS) {
                return;
            }
            try {
                const raw = await AsyncStorage.getItem(BANKS_CACHE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed?.banks) && parsed.banks.length > 0) {
                        _cachedBanksList = parsed.banks;
                        _cachedBanksFetchedAt = Number(parsed.fetchedAt || 0);
                        if (isMounted) setBanksList(parsed.banks);
                        if (Date.now() - _cachedBanksFetchedAt < BANKS_CACHE_TTL_MS) return;
                    }
                }
            } catch {}
            try {
                const { data, error } = await supabase.functions.invoke('payment-webhook', {
                    body: { action: 'get_banks' },
                });
                if (!error && data?.banks && Array.isArray(data.banks) && data.banks.length > 0) {
                    _cachedBanksList = data.banks;
                    _cachedBanksFetchedAt = Date.now();
                    if (isMounted) setBanksList(data.banks);
                    AsyncStorage.setItem(BANKS_CACHE_KEY, JSON.stringify({ banks: data.banks, fetchedAt: _cachedBanksFetchedAt })).catch(() => {});
                }
            } catch {}
        };
        loadBanksCached();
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
        if (activeTab === 'p2p') return !!matchedUser;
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

    // Smart Paste for Bank Account (auto-detects BOTH 10-digit NUBAN & bank name!)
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

        const detectedBank = findBankMatch(raw);
        if (detectedBank) {
            setSelectedBank(detectedBank);
            showToast(`Auto-detected ${cleaned} • ${detectedBank.shortName || detectedBank.name.split(' ')[0]} ⚡`);
        } else {
            showToast(`Pasted ${cleaned}`);
        }
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    // Smart Paste for P2P Member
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

    // Native Phone Contacts Picker for P2P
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

    // Cloud-Synced Favorite Beneficiary Toggle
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
                showToast('Removed from Cloud Vault');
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
                    showToast('Saved to Beneficiaries Vault ★');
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

    // Debounced Bank Account Name Lookup (skips redundant re-lookup for verified Saved Beneficiaries!)
    useEffect(() => {
        const cleanAcc = accountNumber.trim();
        if (cleanAcc.length !== 10 || !selectedBank) {
            setAccountName('');
            setResolveError(null);
            setIsResolvingAccount(false);
            return;
        }
        if (skipNextResolveRef.current) {
            skipNextResolveRef.current = false;
            return;
        }
        const timer = setTimeout(() => {
            handleVerifyBeneficiary();
        }, 280);
        return () => clearTimeout(timer);
    }, [accountNumber, selectedBank, handleVerifyBeneficiary]);

    // Debounced Search for P2P Member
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

    const handleSelectRecentBeneficiary = (b: RecentBeneficiary) => {
        const bankMatch = findBankMatch(b.bankName, b.bankCode) || {
            id: b.bankCode || b.bankName,
            code: b.bankCode,
            name: b.bankName,
            logo: VERIFIED_BANK_LOGOS[b.bankCode],
        };
        skipNextResolveRef.current = Boolean(b.accountName && b.accountNumber);
        switchTab('bank');
        setSelectedBank(bankMatch);
        setAccountNumber(b.accountNumber);
        setAccountName(b.accountName);
        setResolveError(null);
        showToast(`Selected ${b.accountName.split(' ')[0]}`);
    };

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
            switchTab('p2p');
            if (info.accountName) setRecipientQuery(info.accountName);
        } else {
            switchTab('bank');
            const bankMatch = findBankMatch(info.bankName, info.bankCode);
            if (bankMatch && info.accountName && info.accountNumber) {
                skipNextResolveRef.current = true;
            }
            if (bankMatch) setSelectedBank(bankMatch);
            if (info.accountNumber && info.accountNumber.replace(/\D/g, '').length === 10) {
                setAccountNumber(info.accountNumber.replace(/\D/g, ''));
            }
            if (info.accountName && bankMatch) setAccountName(info.accountName);
        }
        if (info.amount && info.amount >= MIN_TRANSFER_AMOUNT) {
            setAmount(String(Math.round(info.amount)));
        }
        guide.scrollViewRef.current?.scrollTo({ y: 240, animated: true });
        showToast('Transfer details loaded ⚡');
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    };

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

    // Initiate Transfer
    const handleInitiateTransfer = () => {
        if (isDeviceVerified !== true) {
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
                'Transfer Feature Locked: Fund transfers require a Tier 3 Verified Account (Advanced Identity & Proof of Address).',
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
                'Your Transfer Activation Application is currently being audited by our Compliance Team. Once approved, a 24-hour security cooldown begins before transfers unlock.',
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

    // Execute Confirmed Transfer via Edge Function / RPC
    const handleExecuteConfirmedTransfer = async (authPin?: string) => {
        setIsSubmitting(true);
        setTransferError(null);

        try {
            if (isKycLoading || !isTier3Qualified) throw new Error('Transfer Feature Locked: Fund transfers require a Tier 3 Verified Account.');
            if (isTransferNotApplied) throw new Error('Transfer Activation Required: Please submit your Transfer Activation Application.');
            if (isTransferPending) throw new Error('Application Under Review: Your Transfer Activation Application is currently being audited.');
            if (isTransferCooldownActive) throw new Error(`Security Cooldown Active: Transfers will unlock in ${formatRemainingTime(cooldownRemainingSeconds)}.`);
            if (!isTransferUnlocked) throw new Error('Transfer Locked: Your account has not yet unlocked transfer privileges.');
            if (userStatus && userStatus !== 'active') throw new Error('Your account is currently restricted. Transfers are disabled.');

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
                    if (prof && prof.balance !== undefined && prof.balance !== null) setUserBalance(Number(prof.balance));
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

                if (error) throw new Error(error.message || 'Bank settlement connection failed. No funds were debited from your wallet.');
                if (!data || data.success !== true || !data.dispatched) {
                    const baseErr = data?.message || 'Bank transfer was not accepted by the payment gateway. Your wallet was NOT charged.';
                    if (data?.admin_diagnostic) {
                        setTransferError(`${baseErr}\n\n[Admin]: ${data.admin_diagnostic}`);
                        setIsSubmitting(false);
                        return;
                    }
                    throw new Error(baseErr);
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
                    if (prof && prof.balance !== undefined && prof.balance !== null) setUserBalance(Number(prof.balance));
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
                    if (prof && prof.balance !== undefined && prof.balance !== null) setUserBalance(Number(prof.balance));
                } catch {}
            }

            setTimeout(() => showTransferNotice(notice.title, notice.message, notice.isUserBalance), 150);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Direct PDF or PNG Share (Works on BOTH Mobile & Web)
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

    const popularBankGrid = useMemo(() => {
        // Guarantee top 8 iconic Nigerian banks with crisp logos & short names
        return DEFAULT_BANKS.slice(0, 8).map((def) => {
            const live = banksList.find((b) => b.code === def.code);
            return live ? { ...live, shortName: def.shortName, logo: def.logo, color: def.color } : def;
        });
    }, [banksList]);

    const filteredHistory = useMemo(() => {
        if (historyFilter === 'all') return transferHistory;
        if (historyFilter === 'p2p') return transferHistory.filter((tx) => tx.type === 'transfer');
        return transferHistory.filter((tx) => tx.type !== 'transfer');
    }, [transferHistory, historyFilter]);

    // ─── Compliance Gate Renderer ─────────────────────────────────────────────
    const renderTransferComplianceGate = () => {
        if (isKycLoading) {
            return (
                <View style={[s.gateCard, { borderColor: T.border, backgroundColor: T.surfaceSoft, alignItems: 'center' }]}>
                    <ActivityIndicator size="small" color={T.goldDark} />
                    <Text style={[s.gateSub, { marginTop: 8, textAlign: 'center', color: T.inkMuted }]}>
                        Verifying Transfer Security Clearance...
                    </Text>
                </View>
            );
        }

        if (!isTier3Qualified) {
            return (
                <View style={[s.gateCard, { backgroundColor: '#FFF5F5', borderColor: '#FECACA', borderBottomColor: T.danger }]}>
                    <View style={s.gateHeaderRow}>
                        <Glass3DIcon name="lock-closed" colors={['#EF4444', '#B91C1C']} size={42} iconSize={20} />
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: '#991B1B' }]}>Transfer Privilege Locked</Text>
                                <View style={[s.gatePill, { backgroundColor: T.dangerDark }]}>
                                    <Text style={s.gatePillText}>TIER {userKycTier || 1}</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#7F1D1D' }]}>
                                Fund transfers require a Tier 3 Verified Account (Advanced Identity &amp; Proof of Address). Upgrade now to unlock transfers.
                            </Text>
                        </View>
                    </View>
                    <TouchableOpacity onPress={() => router.push('/(app)/kyc' as any)} activeOpacity={0.86} style={{ marginTop: 14 }}>
                        <LinearGradient colors={['#F59E0B', '#D97706']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.gateActionGrad}>
                            <Ionicons name="shield-checkmark" size={16} color={T.obsidian} />
                            <Text style={s.gateGoldBtnText}>UPGRADE TO TIER 3 NOW</Text>
                            <Ionicons name="arrow-forward" size={15} color={T.obsidian} />
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferNotApplied) {
            return (
                <View style={[s.gateCard, { backgroundColor: T.goldSoft, borderColor: T.goldBorder, borderBottomColor: T.goldDark }]}>
                    <View style={s.gateHeaderRow}>
                        <Glass3DIcon name="document-text" colors={['#F59E0B', '#B45309']} size={42} iconSize={20} />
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
                    <TouchableOpacity onPress={() => setShowActivationModal(true)} activeOpacity={0.86} style={{ marginTop: 14 }}>
                        <LinearGradient colors={[T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.gateActionGrad}>
                            <Ionicons name="create-outline" size={16} color={T.gold} />
                            <Text style={[s.gateGoldBtnText, { color: '#FFFFFF' }]}>APPLY FOR TRANSFER ACTIVATION</Text>
                            <Ionicons name="arrow-forward" size={15} color={T.gold} />
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferPending) {
            return (
                <View style={[s.gateCard, { backgroundColor: T.emeraldSoft, borderColor: '#BBF7D0', borderBottomColor: T.emerald }]}>
                    <View style={s.gateHeaderRow}>
                        <Glass3DIcon name="hourglass-outline" colors={['#10B981', '#047857']} size={42} iconSize={20} />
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
                <View style={[s.gateCard, { backgroundColor: T.dangerSoft, borderColor: '#FCA5A5', borderBottomColor: T.dangerDark }]}>
                    <View style={s.gateHeaderRow}>
                        <Glass3DIcon name="close-circle" colors={['#EF4444', '#991B1B']} size={42} iconSize={20} />
                        <View style={{ flex: 1 }}>
                            <Text style={[s.gateTitle, { color: '#991B1B' }]}>Activation Declined</Text>
                            <Text style={[s.gateSub, { color: '#7F1D1D' }]}>
                                {transferRejectionReason ? `Reason: ${transferRejectionReason}` : 'Please review your compliance details and submit a fresh application.'}
                            </Text>
                        </View>
                    </View>
                    <TouchableOpacity onPress={() => setShowActivationModal(true)} activeOpacity={0.86} style={{ marginTop: 14 }}>
                        <LinearGradient colors={['#EF4444', '#B91C1C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.gateActionGrad}>
                            <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
                            <Text style={[s.gateGoldBtnText, { color: '#FFFFFF' }]}>RE-APPLY FOR ACTIVATION</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            );
        }

        if (isTransferCooldownActive) {
            return (
                <View style={[s.gateCard, { backgroundColor: T.goldSoft, borderColor: T.gold, borderBottomColor: T.goldDark }]}>
                    <View style={s.gateHeaderRow}>
                        <Glass3DIcon name="shield-checkmark" colors={['#F59E0B', '#D97706']} size={42} iconSize={20} />
                        <View style={{ flex: 1 }}>
                            <View style={s.gateTitleRow}>
                                <Text style={[s.gateTitle, { color: T.goldDeep }]}>Approved • 24h Buffer</Text>
                                <View style={[s.gatePill, { backgroundColor: T.goldDark }]}>
                                    <Text style={s.gatePillText}>COOLDOWN</Text>
                                </View>
                            </View>
                            <Text style={[s.gateSub, { color: '#78350F' }]}>
                                Your transfer privilege is approved! Anti-theft maturation countdown active:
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

    // ─── Luxury 3D Gradient Submit CTA Button ─────────────────────────────────
    const renderSubmitButton = (tabType: 'bank' | 'p2p') => {
        const isBank = tabType === 'bank';

        if (isSubmitting) {
            return (
                <View style={s.submitWrap}>
                    <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.submitGrad}>
                        <ActivityIndicator color={T.gold} size="small" />
                        <Text style={s.submitBtnText}>ROUTING ENCRYPTED TRANSFER...</Text>
                    </LinearGradient>
                </View>
            );
        }
        if (isKycLoading) {
            return (
                <View style={[s.submitDisabledBox]}>
                    <ActivityIndicator color={T.inkMuted} size="small" />
                    <Text style={s.submitBtnTextDisabled}>CHECKING CLEARANCE...</Text>
                </View>
            );
        }
        if (!isTier3Qualified) {
            return (
                <TouchableOpacity onPress={() => router.push('/(app)/kyc' as any)} activeOpacity={0.86} style={s.submitWrap}>
                    <LinearGradient colors={['#D97706', '#B45309']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.submitGrad}>
                        <Ionicons name="lock-closed" size={17} color="#FFFFFF" />
                        <Text style={s.submitBtnText}>UPGRADE TO TIER 3 TO TRANSFER</Text>
                    </LinearGradient>
                </TouchableOpacity>
            );
        }
        if (isTransferNotApplied) {
            return (
                <TouchableOpacity onPress={() => setShowActivationModal(true)} activeOpacity={0.86} style={s.submitWrap}>
                    <LinearGradient colors={['#F59E0B', '#D97706']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.submitGrad}>
                        <Ionicons name="document-text" size={17} color={T.obsidian} />
                        <Text style={[s.submitBtnText, { color: T.obsidian }]}>APPLY FOR TRANSFER ACTIVATION</Text>
                    </LinearGradient>
                </TouchableOpacity>
            );
        }
        if (isTransferPending) {
            return (
                <View style={[s.submitDisabledBox, { backgroundColor: '#475569' }]}>
                    <Ionicons name="hourglass-outline" size={17} color="#FFFFFF" />
                    <Text style={s.submitBtnText}>APPLICATION UNDER REVIEW</Text>
                </View>
            );
        }
        if (isTransferRejected) {
            return (
                <TouchableOpacity onPress={() => setShowActivationModal(true)} activeOpacity={0.86} style={s.submitWrap}>
                    <LinearGradient colors={['#EF4444', '#B91C1C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.submitGrad}>
                        <Ionicons name="refresh-circle" size={18} color="#FFFFFF" />
                        <Text style={s.submitBtnText}>RE-APPLY FOR TRANSFER ACTIVATION</Text>
                    </LinearGradient>
                </TouchableOpacity>
            );
        }
        if (isTransferCooldownActive) {
            return (
                <View style={[s.submitDisabledBox, { backgroundColor: T.goldSoft, borderWidth: 1.5, borderColor: T.gold }]}>
                    <Ionicons name="timer-outline" size={17} color={T.goldDark} />
                    <Text style={[s.submitBtnText, { color: T.goldDeep }]}>
                        UNLOCKS IN {formatRemainingTime(cooldownRemainingSeconds)}
                    </Text>
                </View>
            );
        }

        const btnLabel =
            numAmount > 0 && numAmount < MIN_TRANSFER_AMOUNT
                ? `Minimum Transfer is ₦${MIN_TRANSFER_AMOUNT}`
                : exceedsSingleLimit
                ? `Max Single Limit ₦${maxSingleLimit.toLocaleString()}`
                : exceedsDailyLimit
                ? 'Exceeds Remaining Daily Limit'
                : insufficientBalance
                ? 'Insufficient Wallet Balance'
                : isFormValid
                ? 'Transfer Now'
                : 'Transfer Now';

        if (!isFormValid) {
            return (
                <TouchableOpacity onPress={handleInitiateTransfer} activeOpacity={0.85} style={[s.submitWrap, { borderRadius: 999, overflow: 'hidden', opacity: 0.72 }]}>
                    <LinearGradient
                        colors={['#061542', '#0D2569', '#9E7420']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 15, borderRadius: 999 }}
                    >
                        <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '900' }}>{btnLabel}</Text>
                    </LinearGradient>
                </TouchableOpacity>
            );
        }

        return (
            <TouchableOpacity onPress={handleInitiateTransfer} activeOpacity={0.88} style={[s.submitWrap, { borderRadius: 999, overflow: 'hidden' }]}>
                <LinearGradient
                    colors={isBank ? ['#051238', '#0D276E', '#C98A1A'] : ['#043A2C', '#059669', '#D97706']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 15, borderRadius: 999, overflow: 'hidden' }}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            s.btnShimmerBeam,
                            { transform: [{ translateX: shimmerTranslate }, { skewX: '-22deg' }] },
                        ]}
                    />
                    <Ionicons name={isBank ? 'paper-plane-outline' : 'flash'} size={19} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontSize: 15.5, fontWeight: '900', letterSpacing: 0.2 }}>
                        {isBank
                            ? `Transfer ₦${numAmount.toLocaleString('en-NG')} Now`
                            : `Send ₦${numAmount.toLocaleString('en-NG')} • FREE`}
                    </Text>
                </LinearGradient>
            </TouchableOpacity>
        );
    };

    // ─── Clean Mobile-First Amount & Remark Section (Exact Mockup Styling) ───
    const renderAmountAndNarrationStudio = () => (
        <View style={s.amountStudioWrap}>
            <View style={s.fieldTopRow}>
                <Text style={s.fieldLabel}>Amount (₦)</Text>
                <Text style={{ fontSize: 12, fontWeight: '800', color: activeTab === 'p2p' ? T.emerald : T.inkSub }}>
                    Transfer Fee:{' '}
                    <Text style={{ color: activeTab === 'p2p' ? T.emerald : T.goldDark, fontWeight: '900' }}>
                        {activeTab === 'p2p' ? '₦0' : `₦${transferFee}`}
                    </Text>
                </Text>
            </View>

            {/* Clean Rounded Amount Input with Gold MAX Pill */}
            <View
                style={[
                    {
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: '#F5F7FB',
                        borderRadius: 14,
                        borderWidth: 1.2,
                        borderColor: '#E2E8F0',
                        height: 52,
                        paddingHorizontal: 13,
                    },
                    numAmount >= MIN_TRANSFER_AMOUNT && !insufficientBalance && !exceedsSingleLimit && !exceedsDailyLimit && { borderColor: activeTheme.accent, backgroundColor: '#FFFDF7' },
                    (insufficientBalance || exceedsSingleLimit || exceedsDailyLimit) && { borderColor: T.danger, backgroundColor: '#FFF5F5' },
                ]}
            >
                <Text style={{ fontSize: 19, fontWeight: '900', color: T.obsidian, marginRight: 10 }}>₦</Text>
                <TextInput
                    style={{ flex: 1, fontSize: 16.5, fontWeight: '800', color: T.obsidian, paddingVertical: 0 }}
                    placeholder="Enter amount"
                    placeholderTextColor="#94A3B8"
                    value={amount}
                    onChangeText={(t) => {
                        setAmount(t.replace(/[^0-9.]/g, ''));
                        setTransferError(null);
                    }}
                    keyboardType="decimal-pad"
                />
                {amount ? (
                    <TouchableOpacity onPress={() => setAmount('')} style={{ marginRight: 6 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                    onPress={() => handleQuickAmountSelect('max')}
                    activeOpacity={0.8}
                    style={{
                        backgroundColor: '#FFFBEB',
                        paddingHorizontal: 11,
                        paddingVertical: 5,
                        borderRadius: 999,
                        borderWidth: 1.2,
                        borderColor: '#F5B82E',
                    }}
                >
                    <Text style={{ fontSize: 11, fontWeight: '900', color: '#92400E' }}>MAX</Text>
                </TouchableOpacity>
            </View>

            {/* Validation Warnings */}
            {numAmount > 0 && numAmount < MIN_TRANSFER_AMOUNT && (
                <View style={s.inlineWarnPill}>
                    <Ionicons name="alert-circle" size={14} color={T.dangerDark} />
                    <Text style={s.inlineWarnTxt}>Minimum transfer amount is ₦{MIN_TRANSFER_AMOUNT}.00</Text>
                </View>
            )}

            {exceedsSingleLimit && (
                <View style={s.inlineWarnPill}>
                    <Ionicons name="shield-outline" size={14} color={T.dangerDark} />
                    <Text style={s.inlineWarnTxt}>
                        Single transfer cap for Tier {effectiveTier} is ₦{maxSingleLimit.toLocaleString('en-NG')}.
                    </Text>
                </View>
            )}

            {!exceedsSingleLimit && exceedsDailyLimit && (
                <View style={s.inlineWarnPill}>
                    <Ionicons name="speedometer-outline" size={14} color={T.dangerDark} />
                    <Text style={s.inlineWarnTxt}>
                        Exceeds your remaining 24h limit of ₦{remainingDailyLimit.toLocaleString('en-NG')}.
                    </Text>
                </View>
            )}

            {insufficientBalance && (
                <View style={s.insufficientCard}>
                    <Ionicons name="wallet" size={18} color={T.dangerDark} />
                    <View style={{ flex: 1 }}>
                        <Text style={s.insufficientTitle}>Insufficient Balance</Text>
                        <Text style={s.insufficientText}>
                            Need ₦{totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })} • Have ₦{userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={s.topupSmallBtn}
                        onPress={() => router.push('/(app)/wallet' as any)}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="add" size={14} color={T.obsidian} />
                        <Text style={s.topupSmallBtnText}>Fund</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* 5 Crisp Rounded Quick Amount Pills (Active turns gleaming 24K Gold!) */}
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                {[1000, 2000, 5000, 10000, 20000].map((amt) => {
                    const active = amount === String(amt);
                    return (
                        <TouchableOpacity
                            key={amt}
                            onPress={() => handleQuickAmountSelect(amt)}
                            style={{ flex: 1, borderRadius: 999, overflow: 'hidden' }}
                            activeOpacity={0.78}
                        >
                            {active ? (
                                <LinearGradient
                                    colors={activeTheme.btnGrad}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={{ paddingVertical: 8, alignItems: 'center', borderRadius: 999 }}
                                >
                                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: activeTheme.btnText }} numberOfLines={1}>
                                        ₦{amt.toLocaleString()}
                                    </Text>
                                </LinearGradient>
                            ) : (
                                <View
                                    style={{
                                        paddingVertical: 8,
                                        alignItems: 'center',
                                        borderRadius: 999,
                                        backgroundColor: '#FFFFFF',
                                        borderWidth: 1,
                                        borderColor: '#E2E8F0',
                                    }}
                                >
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: T.ink }} numberOfLines={1}>
                                        ₦{amt.toLocaleString()}
                                    </Text>
                                </View>
                            )}
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Clean Remark / Narration Input with 0/100 Counter */}
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#F5F7FB',
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    height: 46,
                    paddingHorizontal: 13,
                    marginTop: 11,
                }}
            >
                <Ionicons name="chatbubble-ellipses-outline" size={16} color={T.inkSub} style={{ marginRight: 9 }} />
                <TextInput
                    style={{ flex: 1, fontSize: 13, fontWeight: '600', color: T.obsidian, paddingVertical: 0 }}
                    placeholder="Remark / Narration  (Optional)"
                    placeholderTextColor="#94A3B8"
                    value={note}
                    onChangeText={setNote}
                    maxLength={100}
                />
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#94A3B8', marginLeft: 6 }}>
                    {note.length}/100
                </Text>
            </View>

            {/* Live Luxury 3D Debit & Balance-After Preview Strip */}
            {numAmount >= MIN_TRANSFER_AMOUNT && !insufficientBalance && !exceedsSingleLimit && !exceedsDailyLimit && (
                <LinearGradient
                    colors={['#F8FAFC', '#FFFBEB']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{
                        marginTop: 11,
                        borderRadius: 14,
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderWidth: 1,
                        borderColor: `${activeTheme.accent}66`,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                    }}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                        <Ionicons name="checkmark-circle" size={16} color={T.emerald} />
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: T.obsidian }}>
                            Total Debit:{' '}
                            <Text style={{ color: T.navy, fontWeight: '900' }}>
                                ₦{totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </Text>
                        </Text>
                    </View>
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: T.emeraldDark }}>
                        Left: {showBalance ? `₦${remainingAfterDebit.toLocaleString('en-NG', { maximumFractionDigits: 0 })}` : '₦ ••••'}
                    </Text>
                </LinearGradient>
            )}
        </View>
    );

    // ─── Luxury Bright Pearl & 24K Gold Device 2FA Security Gate (Zero Dark Flash!) ───
    // Note: While `isDeviceVerified === null` (~10ms local storage check), we render the bright
    // luxury Transfer Hub directly with zero dark loading screen; transfers remain strictly locked
    // until `isDeviceVerified === true`.
    if (isDeviceVerified === false) {
        return (
            <LinearGradient colors={['#F8FAFC', '#EEF2F8', '#FEF9EC']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.luxuryAuthScreenWrap}>
                <StatusBar style="dark" />
                {/* Subtle Luxury Champagne & Sky Ambient Glows */}
                <View pointerEvents="none" style={s.luxuryOrbTop} />
                <View pointerEvents="none" style={s.luxuryOrbBot} />

                {currentUserId ? (
                    <Device2FAModal
                        visible={true}
                        inline={true}
                        userId={currentUserId}
                        userEmail={currentUserEmail}
                        onVerified={() => {
                            if (_transferCache && _transferCache.userId === currentUserId) {
                                _transferCache.deviceVerified = true;
                            }
                            setIsDeviceVerified(true);
                            setShowDevice2FAModal(false);
                        }}
                        onCancel={() => {
                            setShowDevice2FAModal(false);
                            router.replace('/(app)/dashboard');
                        }}
                    />
                ) : (
                    <View style={s.luxuryAuthPlaceholderCard}>
                        <LinearGradient colors={['#FCD34D', '#F59E0B', '#D97706']} style={s.luxuryPlaceholderOrb}>
                            <ActivityIndicator size="small" color="#050B18" />
                        </LinearGradient>
                        <Text style={s.luxuryPlaceholderTitle}>Preparing Executive Vault</Text>
                        <Text style={s.luxuryPlaceholderSub}>Verifying encrypted transfer session...</Text>
                        <TouchableOpacity onPress={() => router.replace('/(app)/dashboard')} style={s.luxuryPlaceholderBackBtn} activeOpacity={0.8}>
                            <Ionicons name="arrow-back" size={14} color="#0F172A" />
                            <Text style={s.luxuryPlaceholderBackTxt}>Return to Dashboard</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </LinearGradient>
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
                    outputRange: [16, 0],
                }),
            },
        ],
    };

    const slidingThumbTranslate = tabSlideAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, Math.max(0, (segmentWidth - 8) / 2)],
    });

    return (
        <View style={[s.container, { backgroundColor: activeTheme.pageBg }]}>
            <StatusBar style="light" />

            {/* ── LUXURY 2027 HERO HEADER WITH 3D FLOATING SMARTPHONE & GLASS BALANCE CARD ── */}
            <LinearGradient
                colors={activeTheme.headerGrad}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                    paddingTop: Math.max(insets.top + 8, 16),
                    paddingBottom: 16,
                    paddingHorizontal: 16,
                    borderBottomLeftRadius: 28,
                    borderBottomRightRadius: 28,
                    overflow: 'hidden',
                }}
            >
                {/* Ambient 3D Spotlight Orbs */}
                <View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: -30,
                        right: -20,
                        width: 170,
                        height: 170,
                        borderRadius: 85,
                        backgroundColor: activeTheme.glow,
                    }}
                />

                {/* Row 1: Top Nav Bar (Back | ABU MAFHAL SUB Logo | QR + Theme + Lock) */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <TouchableOpacity
                        onPress={() => router.back()}
                        style={{
                            width: 38,
                            height: 38,
                            borderRadius: 19,
                            backgroundColor: 'rgba(255,255,255,0.10)',
                            borderWidth: 1,
                            borderColor: 'rgba(255,255,255,0.22)',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                        activeOpacity={0.8}
                    >
                        <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
                    </TouchableOpacity>

                    <Image
                        source={require('../../assets/images/abumafhal_sub_3d.png')}
                        style={{ width: 148, height: 36 }}
                        resizeMode="contain"
                    />

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                            onPress={guide.openGuide}
                            style={{
                                width: 34,
                                height: 34,
                                borderRadius: 17,
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                borderWidth: 1,
                                borderColor: 'rgba(255,255,255,0.22)',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="help-circle-outline" size={18} color={activeTheme.accentBright} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/qr-pay' as any)}
                            style={{
                                width: 34,
                                height: 34,
                                borderRadius: 17,
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                borderWidth: 1,
                                borderColor: 'rgba(255,255,255,0.20)',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="scan-outline" size={16} color="#FFFFFF" />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => setShowThemePicker((v) => !v)}
                            style={{
                                width: 34,
                                height: 34,
                                borderRadius: 17,
                                backgroundColor: showThemePicker ? `${activeTheme.accent}35` : 'rgba(255,255,255,0.10)',
                                borderWidth: 1,
                                borderColor: showThemePicker ? activeTheme.accent : 'rgba(255,255,255,0.20)',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="color-palette-outline" size={16} color={activeTheme.accentBright} />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Collapsible 1-Line 3D Theme Switcher Bar */}
                {showThemePicker && (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 7, marginBottom: 10 }}
                    >
                        {(['royal', 'emerald', 'sapphire', 'amethyst'] as const).map((k) => {
                            const th = TRANSFER_THEMES[k];
                            const selected = themeKey === k;
                            return (
                                <TouchableOpacity
                                    key={k}
                                    onPress={() => selectTransferTheme(k)}
                                    activeOpacity={0.82}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 6,
                                        paddingHorizontal: 11,
                                        paddingVertical: 5,
                                        borderRadius: 999,
                                        backgroundColor: selected ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)',
                                        borderWidth: 1.2,
                                        borderColor: selected ? th.accentBright : 'rgba(255,255,255,0.16)',
                                    }}
                                >
                                    <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: th.dot, borderWidth: 1, borderColor: '#FFFFFF' }} />
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: selected ? '#FFFFFF' : '#CBD5E1' }}>
                                        {th.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                        <TouchableOpacity
                            onPress={handleLockTransferHub}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 999,
                                backgroundColor: 'rgba(239, 68, 68, 0.2)',
                                borderWidth: 1,
                                borderColor: 'rgba(248, 113, 113, 0.45)',
                            }}
                        >
                            <Ionicons name="lock-closed" size={11} color="#FCA5A5" />
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#FCA5A5' }}>Lock Hub</Text>
                        </TouchableOpacity>
                    </ScrollView>
                )}

                {/* Row 2: Hero Split (Left Title & Badge | Right Floating 3D Smartphone SVG) */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <View style={{ flex: 1, paddingRight: 6 }}>
                        <Text style={{ fontSize: 25, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.4 }}>
                            Transfer <Text style={{ color: activeTheme.accent }}>Money</Text>
                        </Text>
                        <Text style={{ fontSize: 12, color: '#CBD5E1', lineHeight: 17, marginTop: 4, fontWeight: '500' }}>
                            {activeTab === 'p2p'
                                ? 'Send money instantly to any Abu Mafhal member (₦0 Free)'
                                : 'Send money instantly to any Nigerian bank (NIBSS)'}
                        </Text>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                alignSelf: 'flex-start',
                                gap: 6,
                                marginTop: 9,
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                borderWidth: 1,
                                borderColor: 'rgba(255,255,255,0.16)',
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 999,
                            }}
                        >
                            <Ionicons name="shield-checkmark" size={13} color="#4ADE80" />
                            <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' }}>Instant • Secure • 24/7</Text>
                        </View>
                    </View>

                    <Animated.View
                        style={{
                            position: 'relative',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transform: [
                                { translateY: cardFloatAnim },
                                {
                                    rotate: cardFloatAnim.interpolate({
                                        inputRange: [-3.5, 0],
                                        outputRange: ['-2deg', '1deg'],
                                    }),
                                },
                            ],
                        }}
                    >
                        <Animated.View
                            pointerEvents="none"
                            style={{
                                position: 'absolute',
                                width: 108,
                                height: 108,
                                borderRadius: 54,
                                backgroundColor: activeTheme.glow,
                                transform: [{ scale: pulseAnim }],
                            }}
                        />
                        <TransferHero3DArt accent={activeTheme.accent} accentBright={activeTheme.accentBright} />
                    </Animated.View>
                </View>

                {/* Row 3: Frosted Glass Wallet Balance Card with Gold Bottom Glow */}
                <LinearGradient
                    colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.07)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderRadius: 18,
                        paddingHorizontal: 15,
                        paddingVertical: 12,
                        borderWidth: 1,
                        borderBottomWidth: 2.5,
                        borderColor: `${activeTheme.accent}88`,
                        overflow: 'hidden',
                    }}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            s.cardShimmerBeam,
                            { transform: [{ translateX: shimmerTranslate }, { skewX: '-25deg' }] },
                        ]}
                    />

                    <TouchableOpacity onPress={toggleShowBalance} activeOpacity={0.8} style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Wallet Balance</Text>
                            <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={15} color="#FFFFFF" />
                        </View>
                        <Text style={{ color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 2, letterSpacing: -0.5 }}>
                            {showBalance
                                ? `₦${userBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                                : '₦ ••••••••'}
                        </Text>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                alignSelf: 'flex-start',
                                gap: 5,
                                marginTop: 5,
                                backgroundColor: 'rgba(4, 16, 54, 0.45)',
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 999,
                            }}
                        >
                            <Ionicons name="stats-chart" size={10} color={activeTheme.accent} />
                            <Text style={{ color: '#E2E8F0', fontSize: 10, fontWeight: '700' }}>
                                Daily Limit: ₦{(dailyLimit / 1000000).toFixed(1)}M  |  Tier {effectiveTier}
                            </Text>
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() => router.push('/(app)/wallet' as any)}
                        activeOpacity={0.86}
                        style={{ borderRadius: 999, overflow: 'hidden', borderBottomWidth: 2, borderColor: 'rgba(0,0,0,0.22)' }}
                    >
                        <LinearGradient
                            colors={activeTheme.btnGrad}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                                paddingHorizontal: 14,
                                paddingVertical: 10,
                            }}
                        >
                            <Ionicons name="add-circle" size={16} color={activeTheme.btnText} />
                            <Text style={{ color: activeTheme.btnText, fontSize: 12.5, fontWeight: '900' }}>Fund Wallet</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </LinearGradient>
            </LinearGradient>

            {/* ── MAIN SCROLLABLE CLEAN MOBILE BODY ── */}
            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                style={s.scrollArea}
                contentContainerStyle={[
                    s.scrollContent,
                    Platform.OS === 'web' && s.webContainer,
                    { paddingTop: 12, paddingBottom: Math.max(insets.bottom + 110, 125) },
                ]}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={async () => {
                            setRefreshing(true);
                            await fetchUserData(true);
                            setRefreshing(false);
                        }}
                        tintColor={T.navy}
                    />
                }
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <Animated.View style={entranceStyle}>
                    {/* ── ANIMATED SLIDING PILL CHANNEL SWITCHER ── */}
                    <Animated.View
                        ref={guide.registerTarget('modeTabs')}
                        collapsable={false}
                        onLayout={(e) => {
                            setSegmentWidth(e.nativeEvent.layout.width);
                            guide.registerLayoutY('modeTabs')(e);
                        }}
                        style={[s.segmentRail, { marginTop: 0, marginBottom: 12 }, guide.getSpotlightAnimStyle('modeTabs')]}
                    >
                        {segmentWidth > 0 && (
                            <Animated.View
                                pointerEvents="none"
                                style={[
                                    s.segmentActiveThumb,
                                    {
                                        width: (segmentWidth - 8) / 2,
                                        transform: [{ translateX: slidingThumbTranslate }],
                                    },
                                ]}
                            >
                                <LinearGradient
                                    colors={activeTheme.headerGrad}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={s.segmentThumbGrad}
                                />
                            </Animated.View>
                        )}

                        <TouchableOpacity onPress={() => switchTab('bank')} style={s.segmentBtn} activeOpacity={0.85}>
                            <View style={[s.segmentIconDot, activeTab === 'bank' && s.segmentIconDotActive]}>
                                <Ionicons name="business" size={14} color={activeTab === 'bank' ? T.obsidian : T.inkSub} />
                            </View>
                            <Text style={[s.segmentTxt, activeTab === 'bank' && s.segmentTxtActive]}>To Bank</Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => switchTab('p2p')} style={s.segmentBtn} activeOpacity={0.85}>
                            <View style={[s.segmentIconDot, activeTab === 'p2p' && s.segmentIconDotEmerald]}>
                                <Ionicons name="flash" size={14} color={activeTab === 'p2p' ? '#FFFFFF' : T.inkSub} />
                            </View>
                            <Text style={[s.segmentTxt, activeTab === 'p2p' && s.segmentTxtActive]}>To Member</Text>
                            <View style={[s.segmentBadgeFree, activeTab === 'p2p' && s.segmentBadgeEmerald]}>
                                <Text style={[s.segmentBadgeFreeTxt, activeTab === 'p2p' && { color: '#FFFFFF' }]}>₦0</Text>
                            </View>
                        </TouchableOpacity>
                    </Animated.View>

                    {/* ── MAIN TRANSFER CARD (IMMEDIATELY VISIBLE ON MOBILE!) ── */}
                    <Animated.View
                        ref={guide.registerTarget('form')}
                        collapsable={false}
                        onLayout={guide.registerLayoutY('form')}
                        style={guide.getSpotlightAnimStyle('form')}
                    >
                        {activeTab === 'bank' ? (
                            <>
                            <View style={s.studioCard}>
                                <Text style={{ fontSize: 16, fontWeight: '900', color: T.obsidian, marginBottom: 12 }}>
                                    Recipient Details
                                </Text>

                                {!isTransferUnlocked ? (
                                    renderTransferComplianceGate()
                                ) : (
                                    <>
                                        {transferError ? (
                                            <View style={s.inlineErrorBanner}>
                                                <Ionicons name="alert-circle" size={17} color={T.dangerDark} />
                                                <Text style={s.inlineErrorTxt}>{transferError}</Text>
                                                <TouchableOpacity onPress={() => setTransferError(null)}>
                                                    <Ionicons name="close" size={16} color="#991B1B" />
                                                </TouchableOpacity>
                                            </View>
                                        ) : null}

                                        {/* Cloud Saved & Recent Beneficiaries Avatar Strip */}
                                        {mergedBankBeneficiaries.length > 0 && (
                                            <View style={s.recentStripWrap}>
                                                <View style={s.recentHeaderRow}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                        <Ionicons name="sparkles" size={12} color={T.goldDark} />
                                                        <Text style={s.recentHeaderTxt}>Quick Send</Text>
                                                    </View>
                                                    <TouchableOpacity onPress={() => router.push('/(app)/beneficiaries' as any)}>
                                                        <Text style={s.recentManageTxt}>All Saved →</Text>
                                                    </TouchableOpacity>
                                                </View>
                                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recentAvatarRow}>
                                                    {mergedBankBeneficiaries.map((b, idx) => {
                                                        const active = accountNumber === b.accountNumber;
                                                        return (
                                                            <TouchableOpacity
                                                                key={`${b.accountNumber}_${idx}`}
                                                                onPress={() => handleSelectRecentBeneficiary(b)}
                                                                style={[s.recentPersonTile, active && s.recentPersonTileActive]}
                                                                activeOpacity={0.78}
                                                            >
                                                                <View style={{ position: 'relative' }}>
                                                                    <BankLogoBadge
                                                                        bank={{ id: b.bankCode || String(idx), code: b.bankCode, name: b.bankName }}
                                                                        size={36}
                                                                    />
                                                                    {b.isCloudSaved && (
                                                                        <View style={s.recentStarDot}>
                                                                            <Ionicons name="star" size={8} color={T.obsidian} />
                                                                        </View>
                                                                    )}
                                                                </View>
                                                                <Text style={s.recentPersonName} numberOfLines={1}>
                                                                    {b.accountName.split(' ')[0]}
                                                                </Text>
                                                                <Text style={s.recentPersonSub} numberOfLines={1}>
                                                                    {b.accountNumber.slice(-4)}
                                                                </Text>
                                                            </TouchableOpacity>
                                                        );
                                                    })}
                                                </ScrollView>
                                            </View>
                                        )}

                                        {/* 1. Modern NUBAN Input with Smart Paste Auto-Bank Detect */}
                                        <View style={s.fieldTopRow}>
                                            <Text style={s.fieldLabel}>Account Number (10 Digits)</Text>
                                            <View style={[s.digitCountPill, accountNumber.length === 10 && s.digitCountPillOk]}>
                                                <Text style={[s.digitCountTxt, accountNumber.length === 10 && { color: T.emeraldDark }]}>
                                                    {accountNumber.length}/10
                                                </Text>
                                            </View>
                                        </View>
                                        <View style={[s.modernInputBox, accountNumber.length === 10 && s.modernInputBoxFocused]}>
                                            <View style={s.inputLeadingIcon}>
                                                <Ionicons name="keypad-outline" size={17} color={accountNumber.length === 10 ? T.navy : T.inkMuted} />
                                            </View>
                                            <TextInput
                                                style={[s.textInput, s.monoInput]}
                                                placeholder="0123456789"
                                                placeholderTextColor="#94A3B8"
                                                value={accountNumber}
                                                onChangeText={(t) => setAccountNumber(t.replace(/\D/g, '').slice(0, 10))}
                                                keyboardType="number-pad"
                                                maxLength={10}
                                            />
                                            {isResolvingAccount ? (
                                                <ActivityIndicator size="small" color={T.goldDark} />
                                            ) : accountName ? (
                                                <Ionicons name="checkmark-circle" size={21} color={T.emerald} />
                                            ) : (
                                                <TouchableOpacity onPress={handleSmartPasteBank} style={s.smartPasteBtn} activeOpacity={0.8}>
                                                    <Ionicons name="clipboard" size={12} color={T.obsidian} />
                                                    <Text style={s.smartPasteTxt}>Smart Paste</Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>

                                        {/* 2. Modern Destination Bank Selector + Collapsible 4×2 Visual Icon Grid */}
                                        <View style={[s.fieldTopRow, { marginTop: 14 }]}>
                                            <Text style={s.fieldLabel}>Destination Bank</Text>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                                <TouchableOpacity onPress={() => setShowBankGrid((v) => !v)}>
                                                    <Text style={s.toggleMiniLink}>{showBankGrid ? 'Hide Grid' : 'Show Grid'}</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity onPress={() => setBankModalVisible(true)}>
                                                    <Text style={s.seeAllBanksLink}>All {banksList.length} →</Text>
                                                </TouchableOpacity>
                                            </View>
                                        </View>

                                        <TouchableOpacity
                                            onPress={() => setBankModalVisible(true)}
                                            style={[s.bankSelectTrigger, selectedBank && s.bankSelectTriggerActive]}
                                            activeOpacity={0.82}
                                        >
                                            {selectedBank ? (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
                                                    <BankLogoBadge bank={selectedBank} size={30} />
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={s.selectedBankTitle} numberOfLines={1}>{selectedBank.name}</Text>
                                                        <Text style={s.selectedBankHint}>Tap to change bank</Text>
                                                    </View>
                                                </View>
                                            ) : (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
                                                    <View style={s.emptyBankSquircle}>
                                                        <Ionicons name="business" size={16} color={T.goldDark} />
                                                    </View>
                                                    <Text style={s.bankPlaceholder}>Choose recipient bank...</Text>
                                                </View>
                                            )}
                                            <View style={s.chevronPill}>
                                                <Ionicons name="chevron-down" size={15} color={T.navy} />
                                            </View>
                                        </TouchableOpacity>

                                        {/* Exact 5-Column Crisp Square Bank Tiles Row: OPay | PalmPay | Moniepoint | Kuda | More */}
                                        {!accountName && (
                                            <View style={{ flexDirection: 'row', gap: 7, marginTop: 10 }}>
                                                {popularBankGrid.slice(0, 4).map((pb) => {
                                                    const active = selectedBank?.code === pb.code;
                                                    return (
                                                        <TouchableOpacity
                                                            key={pb.code}
                                                            onPress={() => {
                                                                setSelectedBank(pb);
                                                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                            }}
                                                            style={{
                                                                flex: 1,
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                paddingVertical: 9,
                                                                paddingHorizontal: 3,
                                                                borderRadius: 13,
                                                                backgroundColor: active ? '#EFF6FF' : '#FFFFFF',
                                                                borderWidth: active ? 1.5 : 1,
                                                                borderColor: active ? activeTheme.accent : '#E2E8F0',
                                                                shadowColor: '#0A1C4E',
                                                                shadowOffset: { width: 0, height: 2 },
                                                                shadowOpacity: 0.04,
                                                                shadowRadius: 4,
                                                                elevation: 1,
                                                            }}
                                                            activeOpacity={0.78}
                                                        >
                                                            <BankLogoBadge bank={pb} size={26} />
                                                            <Text
                                                                style={{
                                                                    fontSize: 9.5,
                                                                    fontWeight: '800',
                                                                    color: T.obsidian,
                                                                    marginTop: 5,
                                                                }}
                                                                numberOfLines={1}
                                                            >
                                                                {pb.shortName || pb.name.split(' ')[0]}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                                <TouchableOpacity
                                                    onPress={() => setBankModalVisible(true)}
                                                    style={{
                                                        flex: 1,
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        paddingVertical: 9,
                                                        paddingHorizontal: 3,
                                                        borderRadius: 13,
                                                        backgroundColor: '#FFFFFF',
                                                        borderWidth: 1,
                                                        borderColor: '#E2E8F0',
                                                    }}
                                                    activeOpacity={0.78}
                                                >
                                                    <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
                                                        <Ionicons name="ellipsis-horizontal" size={20} color={T.obsidian} />
                                                    </View>
                                                    <Text style={{ fontSize: 9.5, fontWeight: '800', color: T.obsidian, marginTop: 5 }}>
                                                        More
                                                    </Text>
                                                </TouchableOpacity>
                                            </View>
                                        )}

                                        {/* Resolving / Error / Executive Verified Recipient Card */}
                                        {isResolvingAccount && (
                                            <View style={s.resolvingBox}>
                                                <ActivityIndicator size="small" color={T.goldDark} />
                                                <View style={{ flex: 1, marginLeft: 10 }}>
                                                    <Text style={s.resolvingTitle}>Verifying via NIBSS...</Text>
                                                    <Text style={s.resolvingSub}>Confirming official recipient on {selectedBank?.name}</Text>
                                                </View>
                                            </View>
                                        )}

                                        {resolveError && (
                                            <View style={s.resolveErrBox}>
                                                <Ionicons name="alert-circle" size={19} color={T.dangerDark} />
                                                <View style={{ flex: 1, marginLeft: 9 }}>
                                                    <Text style={s.resolveErrTitle}>Verification Failed</Text>
                                                    <Text style={s.resolveErrSub}>{resolveError}</Text>
                                                </View>
                                                <TouchableOpacity onPress={handleVerifyBeneficiary} style={s.retryBtn} activeOpacity={0.78}>
                                                    <Ionicons name="refresh" size={12} color={T.dangerDark} />
                                                    <Text style={s.retryBtnTxt}>Retry</Text>
                                                </TouchableOpacity>
                                            </View>
                                        )}

                                        {accountName ? (
                                            <LinearGradient colors={['#F0FDF4', '#FFFFFF']} style={s.verifiedCard}>
                                                <View style={s.verifiedTopRow}>
                                                    <View style={s.verifiedBadgePill}>
                                                        <View style={[s.liveDotSmall, { backgroundColor: T.emerald }]} />
                                                        <Text style={s.verifiedBadgeTxt}>NIBSS VERIFIED</Text>
                                                    </View>
                                                    <View style={s.verifiedIconTools}>
                                                        <TouchableOpacity
                                                            onPress={handleToggleFavoriteBeneficiary}
                                                            style={[s.toolBtn, isSavedFavorite && s.toolBtnStarred]}
                                                            disabled={savingFavorite}
                                                        >
                                                            <Ionicons name={isSavedFavorite ? 'star' : 'star-outline'} size={14} color={isSavedFavorite ? T.goldDark : T.inkSub} />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => handleShareBeneficiaryDetails(accountNumber, selectedBank?.name || 'Bank', accountName)}
                                                            style={s.toolBtn}
                                                        >
                                                            <Ionicons name="share-social-outline" size={14} color={T.inkSub} />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => {
                                                                setAccountNumber('');
                                                                setAccountName('');
                                                                setResolveError(null);
                                                            }}
                                                            style={[s.toolBtn, { backgroundColor: T.dangerSoft, borderColor: '#FECACA' }]}
                                                        >
                                                            <Ionicons name="close" size={14} color={T.dangerDark} />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>

                                                <View style={s.verifiedMainRow}>
                                                    <View style={{ position: 'relative' }}>
                                                        <BankLogoBadge bank={selectedBank!} size={42} />
                                                        <View style={s.verifiedTickCircle}>
                                                            <Ionicons name="checkmark" size={10} color="#FFFFFF" />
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
                                                            <Ionicons name={copiedAcc ? 'checkmark-circle' : 'copy-outline'} size={11} color={copiedAcc ? T.emeraldDark : T.goldDark} />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>
                                            </LinearGradient>
                                        ) : null}

                                        {/* Hero Amount Studio + Narration */}
                                        {renderAmountAndNarrationStudio()}

                                        {/* Gradient 3D Send CTA */}
                                        {renderSubmitButton('bank')}
                                    </>
                                )}
                            </View>

                            {/* 3-Column Interactive 3D Bottom Trust & Feature Cards */}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                                {[
                                    { icon: 'flash' as const, title: 'Instant Transfer', sub: 'NIBSS Settlement', onTap: guide.openGuide },
                                    { icon: 'shield-checkmark-outline' as const, title: 'Bank-Level Security', sub: 'Your money is safe', onTap: () => showToast('256-Bit Encrypted • Device 2FA Active 🛡️') },
                                    { icon: 'layers-outline' as const, title: 'All Nigerian Banks', sub: 'Commercial & MFBs', onTap: () => setBankModalVisible(true) },
                                ].map((f) => (
                                    <TouchableOpacity
                                        key={f.title}
                                        onPress={f.onTap}
                                        activeOpacity={0.82}
                                        style={{
                                            flex: 1,
                                            backgroundColor: '#FFFFFF',
                                            borderRadius: 16,
                                            paddingVertical: 12,
                                            paddingHorizontal: 6,
                                            alignItems: 'center',
                                            borderWidth: 1,
                                            borderBottomWidth: 3,
                                            borderColor: '#E2E8F0',
                                            borderBottomColor: `${activeTheme.accent}66`,
                                            shadowColor: '#0A1C4E',
                                            shadowOffset: { width: 0, height: 4 },
                                            shadowOpacity: 0.06,
                                            shadowRadius: 8,
                                            elevation: 2,
                                        }}
                                    >
                                        <View
                                            style={{
                                                width: 34,
                                                height: 34,
                                                borderRadius: 11,
                                                backgroundColor: `${activeTheme.accent}1A`,
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                            }}
                                        >
                                            <Ionicons name={f.icon} size={19} color={activeTheme.accent} />
                                        </View>
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: T.obsidian, marginTop: 6, textAlign: 'center' }} numberOfLines={1}>
                                            {f.title}
                                        </Text>
                                        <Text style={{ fontSize: 9, color: T.inkMuted, marginTop: 2, textAlign: 'center', fontWeight: '600' }} numberOfLines={1}>
                                            {f.sub}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                            </>
                        ) : (
                            /* ── MODE 2: P2P MEMBER TRANSFER (₦0 FREE) ── */
                            <View style={s.studioCard}>
                                <View style={s.studioHeader}>
                                    <Glass3DIcon name="flash" colors={['#10B981', '#059669']} size={40} iconSize={20} iconColor="#FFFFFF" glowColor="#10B981" />
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.studioTitle}>Send to Mafhal Member</Text>
                                        <Text style={s.studioSub}>100% FREE instant wallet-to-wallet transfer</Text>
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/qr-pay' as any)}
                                        style={s.scanQrBadgeBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="qr-code" size={14} color={T.obsidian} />
                                        <Text style={s.scanQrBadgeTxt}>QR</Text>
                                    </TouchableOpacity>
                                </View>

                                {!isTransferUnlocked ? (
                                    renderTransferComplianceGate()
                                ) : (
                                    <>
                                        {transferError ? (
                                            <View style={s.inlineErrorBanner}>
                                                <Ionicons name="alert-circle" size={17} color={T.dangerDark} />
                                                <Text style={s.inlineErrorTxt}>{transferError}</Text>
                                                <TouchableOpacity onPress={() => setTransferError(null)}>
                                                    <Ionicons name="close" size={16} color="#991B1B" />
                                                </TouchableOpacity>
                                            </View>
                                        ) : null}

                                        {/* Recent P2P Members Avatar Row */}
                                        {recentP2PContacts.length > 0 && (
                                            <View style={s.recentStripWrap}>
                                                <View style={s.recentHeaderRow}>
                                                    <Text style={s.recentHeaderTxt}>Recent Members</Text>
                                                    <Text style={[s.recentManageTxt, { color: T.emeraldDark }]}>₦0 Fee</Text>
                                                </View>
                                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recentAvatarRow}>
                                                    {recentP2PContacts.map((c, idx) => (
                                                        <TouchableOpacity
                                                            key={`${c.id}_${idx}`}
                                                            onPress={() => {
                                                                setRecipientQuery(c.identifier);
                                                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                            }}
                                                            style={s.recentPersonTile}
                                                            activeOpacity={0.78}
                                                        >
                                                            <LinearGradient colors={[T.navy, T.indigo]} style={s.p2pMiniAvatar}>
                                                                <Text style={s.p2pMiniAvatarTxt}>
                                                                    {(c.full_name || 'M').charAt(0).toUpperCase()}
                                                                </Text>
                                                            </LinearGradient>
                                                            <Text style={s.recentPersonName} numberOfLines={1}>{c.full_name.split(' ')[0]}</Text>
                                                            <Text style={s.recentPersonSub} numberOfLines={1}>{c.identifier.slice(-4)}</Text>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        )}

                                        {/* Member Identifier Input */}
                                        <Text style={s.fieldLabel}>Member Phone, Email, or @Username</Text>
                                        <View style={[s.modernInputBox, matchedUser && s.modernInputBoxFocused]}>
                                            <View style={s.inputLeadingIcon}>
                                                <Ionicons name="search" size={17} color={T.indigo} />
                                            </View>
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
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    {Platform.OS !== 'web' && (
                                                        <TouchableOpacity onPress={handlePickPhoneContact} style={s.contactPickBtn} activeOpacity={0.78}>
                                                            <Ionicons name="person-add" size={14} color={T.indigo} />
                                                        </TouchableOpacity>
                                                    )}
                                                    <TouchableOpacity onPress={handleSmartPasteP2P} style={s.smartPasteBtn} activeOpacity={0.8}>
                                                        <Ionicons name="clipboard" size={12} color={T.obsidian} />
                                                        <Text style={s.smartPasteTxt}>Paste</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            )}
                                        </View>

                                        {userSearchError && (
                                            <View style={s.resolveErrBox}>
                                                <Ionicons name="alert-circle" size={17} color={T.dangerDark} />
                                                <Text style={[s.resolveErrSub, { marginLeft: 8, flex: 1 }]}>{userSearchError}</Text>
                                            </View>
                                        )}

                                        {/* High-Contrast Verified Member Card */}
                                        {matchedUser && (
                                            <LinearGradient colors={['#EEF2FF', '#FFFFFF']} style={[s.verifiedCard, { borderColor: '#C7D2FE' }]}>
                                                <View style={s.verifiedTopRow}>
                                                    <View style={[s.verifiedBadgePill, { backgroundColor: T.indigoSoft }]}>
                                                        <View style={[s.liveDotSmall, { backgroundColor: T.emerald }]} />
                                                        <Text style={[s.verifiedBadgeTxt, { color: T.indigo }]}>VERIFIED MEMBER • ₦0 FEE</Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => {
                                                            setMatchedUser(null);
                                                            setRecipientQuery('');
                                                            setUserSearchError(null);
                                                        }}
                                                        style={[s.toolBtn, { backgroundColor: T.dangerSoft, borderColor: '#FECACA' }]}
                                                    >
                                                        <Ionicons name="close" size={14} color={T.dangerDark} />
                                                    </TouchableOpacity>
                                                </View>

                                                <View style={s.verifiedMainRow}>
                                                    <View style={{ position: 'relative' }}>
                                                        <LinearGradient colors={[T.navy, T.indigo]} style={s.p2pAvatarBig}>
                                                            <Text style={s.p2pAvatarBigTxt}>
                                                                {(matchedUser.full_name || 'M').charAt(0).toUpperCase()}
                                                            </Text>
                                                        </LinearGradient>
                                                        <View style={[s.verifiedTickCircle, { backgroundColor: T.sky }]}>
                                                            <Ionicons name="checkmark" size={10} color="#FFFFFF" />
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
                                                            <Ionicons name={copiedAcc ? 'checkmark-circle' : 'copy-outline'} size={11} color={copiedAcc ? T.emeraldDark : T.indigo} />
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>
                                            </LinearGradient>
                                        )}

                                        {/* Hero Amount Studio + Narration */}
                                        {renderAmountAndNarrationStudio()}

                                        {/* P2P Gradient Send CTA */}
                                        {renderSubmitButton('p2p')}
                                    </>
                                )}
                            </View>
                        )}
                    </Animated.View>

                    {/* ── COLLAPSIBLE RECENT TRANSFERS ACTIVITY CARD (OPENS HIDDEN FOR CLEAN PRIVACY) ── */}
                    <View style={[s.studioCard, { marginTop: 14 }]}>
                        <TouchableOpacity
                            onPress={() => {
                                setShowRecentActivity((v) => {
                                    const next = !v;
                                    if (next && !historyLoadedRef.current && currentUserId) {
                                        fetchTransferHistory(currentUserId, true);
                                    }
                                    return next;
                                });
                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            }}
                            style={[s.studioHeader, !showRecentActivity && { marginBottom: 0, paddingBottom: 0, borderBottomWidth: 0 }]}
                            activeOpacity={0.8}
                        >
                            <Glass3DIcon name="time" colors={['#0F172A', '#334155']} size={38} iconSize={18} iconColor={T.goldBright} glowColor="#0F172A" />
                            <View style={{ flex: 1 }}>
                                <Text style={s.studioTitle}>Recent Activity ({transferHistory.length})</Text>
                                <Text style={s.studioSub}>
                                    {showRecentActivity ? 'Tap any item for receipt or 1-tap resend' : 'Hidden for privacy • Tap to reveal'}
                                </Text>
                            </View>
                            <View style={s.collapsePill}>
                                <Ionicons name={showRecentActivity ? 'eye-off-outline' : 'eye-outline'} size={13} color={T.navy} />
                                <Text style={s.collapsePillTxt}>{showRecentActivity ? 'Hide' : 'Show'}</Text>
                            </View>
                        </TouchableOpacity>

                        {showRecentActivity && (
                            <>
                                {/* Sleek Filter Pills + View All */}
                                <View style={s.historyFilterRow}>
                                    {([
                                        { id: 'all', label: 'All', icon: 'layers-outline' },
                                        { id: 'bank', label: 'Bank', icon: 'business-outline' },
                                        { id: 'p2p', label: 'Member', icon: 'people-outline' },
                                    ] as const).map((f) => {
                                        const active = historyFilter === f.id;
                                        return (
                                            <TouchableOpacity
                                                key={f.id}
                                                onPress={() => setHistoryFilter(f.id)}
                                                style={[s.historyFilterPill, active && s.historyFilterPillActive]}
                                                activeOpacity={0.78}
                                            >
                                                <Ionicons name={f.icon} size={12} color={active ? T.gold : T.inkSub} />
                                                <Text style={[s.historyFilterTxt, active && s.historyFilterTxtActive]}>{f.label}</Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/history' as any)}
                                        style={[s.viewAllChip, { marginLeft: 'auto' }]}
                                        activeOpacity={0.78}
                                    >
                                        <Text style={s.viewAllChipTxt}>All →</Text>
                                    </TouchableOpacity>
                                </View>

                                {loadingHistory && <ActivityIndicator size="small" color={T.goldDark} style={{ marginBottom: 8 }} />}

                                {filteredHistory.length === 0 ? (
                                    <View style={s.emptyHistoryBox}>
                                        <Glass3DIcon name="receipt-outline" colors={['#CBD5E1', '#94A3B8']} size={46} iconSize={22} />
                                        <Text style={s.emptyHistoryTitle}>No Transfers Yet</Text>
                                        <Text style={s.emptyHistorySub}>Your Bank &amp; Member receipts will appear here automatically.</Text>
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
                                            <TouchableOpacity
                                                key={tx.id || idx}
                                                onPress={() => handleOpenHistoryReceipt(tx)}
                                                style={s.historyRowCard}
                                                activeOpacity={0.78}
                                            >
                                                <Glass3DIcon
                                                    name={info.isP2P ? 'swap-horizontal' : 'arrow-up'}
                                                    colors={info.isP2P ? ['#6366F1', '#4338CA'] : ['#0B1736', '#1D4ED8']}
                                                    size={38}
                                                    iconSize={17}
                                                    iconColor={info.isP2P ? '#FFFFFF' : T.goldBright}
                                                />
                                                <View style={{ flex: 1, marginLeft: 11 }}>
                                                    <Text style={s.historyName} numberOfLines={1}>{info.accountName}</Text>
                                                    <Text style={s.historyMeta} numberOfLines={1}>
                                                        {info.bankName}{info.accountNumber ? ` • ${info.accountNumber}` : ''}
                                                    </Text>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                                                        <Text style={s.historyDate}>{dateStr}</Text>
                                                        <View style={[s.statusPill, { backgroundColor: info.isSuccessful ? '#DCFCE7' : T.dangerSoft }]}>
                                                            <Text style={[s.statusPillTxt, { color: info.isSuccessful ? '#15803D' : T.dangerDark }]}>
                                                                {info.isSuccessful ? 'SUCCESS' : info.statusLabel}
                                                            </Text>
                                                        </View>
                                                    </View>
                                                </View>
                                                <View style={{ alignItems: 'flex-end' }}>
                                                    <Text style={s.historyAmt}>
                                                        {showBalance ? `-₦${info.transferAmt.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '-₦ ••••'}
                                                    </Text>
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
                                                            style={s.repeatPill}
                                                            activeOpacity={0.78}
                                                        >
                                                            <Ionicons name="refresh" size={10.5} color={T.obsidian} />
                                                            <Text style={s.repeatPillTxt}>Send Again</Text>
                                                        </TouchableOpacity>
                                                    )}
                                                </View>
                                            </TouchableOpacity>
                                        );
                                    })
                                )}
                            </>
                        )}
                    </View>
                </Animated.View>
            </ScrollView>

            {/* ── FLOATING TOAST FEEDBACK ── */}
            {toastMsg ? (
                <View pointerEvents="none" style={[s.toastWrap, { bottom: Math.max(insets.bottom + 84, 96) }]}>
                    <View style={s.toastPill}>
                        <Ionicons name="checkmark-circle" size={16} color={T.gold} />
                        <Text style={s.toastTxt}>{toastMsg}</Text>
                    </View>
                </View>
            ) : null}

            {/* ── SEARCHABLE BANK PICKER MODAL ── */}
            <Modal visible={bankModalVisible} animationType="slide" transparent onRequestClose={() => setBankModalVisible(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalBackdrop}>
                    <View style={s.bankModalCard}>
                        <View style={s.modalDragBar} />
                        <View style={s.modalHeaderRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <Glass3DIcon name="business" colors={[T.navy, T.sapphire]} size={36} iconSize={17} iconColor={T.goldBright} />
                                <View>
                                    <Text style={s.modalTitle}>Select Destination Bank</Text>
                                    <Text style={s.modalSubtitle}>{banksList.length} NIBSS Connected Institutions</Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setBankModalVisible(false)} style={s.modalCloseBtn} activeOpacity={0.75}>
                                <Ionicons name="close" size={18} color={T.inkSub} />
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
                                        <BankLogoBadge bank={item} size={32} />
                                        <Text style={[s.bankItemName, isSelected && s.bankItemNameActive]} numberOfLines={1}>
                                            {item.name}
                                        </Text>
                                        {isSelected && <Ionicons name="checkmark-circle" size={19} color={T.goldDark} />}
                                    </TouchableOpacity>
                                );
                            }}
                            ListEmptyComponent={() => (
                                <View style={s.emptyHistoryBox}>
                                    <Ionicons name="search-outline" size={28} color="#94A3B8" />
                                    <Text style={s.emptyHistoryTitle}>No Bank Found</Text>
                                    <Text style={s.emptyHistorySub}>Check spelling or search by bank short name.</Text>
                                </View>
                            )}
                        />
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* ── EXECUTIVE TRANSFER CONFIRMATION MODAL ── */}
            <Modal visible={confirmModalVisible} animationType="fade" transparent onRequestClose={() => setConfirmModalVisible(false)}>
                <View style={s.modalBackdropCenter}>
                    <View style={s.confirmCard}>
                        <LinearGradient colors={[T.obsidian, T.navy, T.royal]} style={s.confirmHero}>
                            <Glass3DIcon name="shield-checkmark" colors={['#F59E0B', '#D97706']} size={48} iconSize={23} iconColor={T.obsidian} />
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
                                <Text style={[s.confirmLabel, { fontWeight: '900', color: T.ink }]}>Total Debit</Text>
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
                                <Text style={s.cancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => {
                                    setConfirmModalVisible(false);
                                    setTimeout(() => setSecurityModalVisible(true), 220);
                                }}
                                style={{ flex: 1.5 }}
                                activeOpacity={0.86}
                            >
                                <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.proceedBtn}>
                                    <Ionicons name="keypad" size={15} color={T.gold} />
                                    <Text style={s.proceedBtnText}>Authorize PIN</Text>
                                </LinearGradient>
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
                    <LinearGradient colors={[T.obsidian, T.navy]} style={s.processingCard}>
                        <ActivityIndicator size="large" color={T.gold} />
                        <Text style={s.processingTitle}>Processing Settlement</Text>
                        <Text style={s.processingSub}>
                            Encrypting and routing via Nigerian Banking Network. Please do not close the app...
                        </Text>
                    </LinearGradient>
                </View>
            </Modal>

            {/* ── IN-APP ERROR / NOTICE MODAL ── */}
            <Modal visible={!!errorModalMessage} transparent animationType="fade" onRequestClose={() => setErrorModalMessage(null)}>
                <View style={s.modalBackdropCenter}>
                    <View style={s.errorModalCard}>
                        <Glass3DIcon
                            name={isUserInsufficientBalance ? 'wallet' : 'shield-checkmark'}
                            colors={isUserInsufficientBalance ? ['#EF4444', '#B91C1C'] : ['#F59E0B', '#D97706']}
                            size={56}
                            iconSize={26}
                        />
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
                                        style={[s.errorModalBtn, { backgroundColor: '#F1F5F9', borderColor: T.border, borderWidth: 1 }]}
                                        activeOpacity={0.85}
                                    >
                                        <Text style={[s.errorModalBtnText, { color: T.inkSub }]}>CLOSE</Text>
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
                                <Ionicons name="close" size={18} color={T.ink} />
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
                                            <View style={[s.liveDotSmall, { backgroundColor: T.emerald }]} />
                                            <Text style={s.receiptVerifiedSealTxt}>VERIFIED</Text>
                                        </View>
                                    </View>

                                    <LinearGradient colors={[T.obsidian, T.navy, T.royal]} style={s.receiptHeroCard}>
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

                                <View style={{ gap: 9, marginTop: 14 }}>
                                    <TouchableOpacity onPress={handleOpenExportModal} activeOpacity={0.86}>
                                        <LinearGradient colors={['#FBBF24', '#F59E0B', '#D97706']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.receiptPrimaryBtn}>
                                            <Ionicons name="download-outline" size={17} color={T.obsidian} />
                                            <Text style={s.receiptPrimaryBtnTxt}>Download Official Receipt (PDF / PNG)</Text>
                                        </LinearGradient>
                                    </TouchableOpacity>

                                    <View style={{ flexDirection: 'row', gap: 9 }}>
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
                                            fetchUserData(true);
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
                    fetchUserData(true);
                }}
            />

            {/* ── INTERACTIVE 3D FROSTED-GLASS SPOTLIGHT GUIDE ── */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: T.bg },
    scrollArea: { flex: 1 },
    scrollContent: { paddingHorizontal: 15, paddingTop: 14 },
    webContainer: { alignSelf: 'center', width: '100%', maxWidth: 660 },

    // Luxury Bright Pearl & 24K Gold Security Gate Backdrop (Replaces Dark Splash!)
    luxuryAuthScreenWrap: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative',
        overflow: 'hidden',
    },
    luxuryOrbTop: {
        position: 'absolute',
        top: -90,
        right: -70,
        width: 260,
        height: 260,
        borderRadius: 130,
        backgroundColor: 'rgba(245, 166, 35, 0.14)',
    },
    luxuryOrbBot: {
        position: 'absolute',
        bottom: -95,
        left: -75,
        width: 280,
        height: 280,
        borderRadius: 140,
        backgroundColor: 'rgba(37, 99, 235, 0.09)',
    },
    luxuryAuthPlaceholderCard: {
        width: '88%',
        maxWidth: 380,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        paddingVertical: 28,
        paddingHorizontal: 22,
        alignItems: 'center',
        borderWidth: 1.4,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.10,
        shadowRadius: 24,
        elevation: 8,
    },
    luxuryPlaceholderOrb: {
        width: 56,
        height: 56,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    luxuryPlaceholderTitle: {
        color: '#0B1536',
        fontSize: 17,
        fontWeight: '900',
        letterSpacing: 0.2,
    },
    luxuryPlaceholderSub: {
        color: '#64748B',
        fontSize: 12,
        fontWeight: '600',
        marginTop: 4,
        textAlign: 'center',
    },
    luxuryPlaceholderBackBtn: {
        marginTop: 18,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 12,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    luxuryPlaceholderBackTxt: {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '800',
    },

    liveDotSmall: { width: 7, height: 7, borderRadius: 3.5 },

    // Header Sub-bar
    headerSubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerSubLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    headerSubText: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
    headerSyncPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        paddingHorizontal: 10,
        paddingVertical: 4.5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.2)',
    },
    headerSyncPillTxt: { color: '#F8FAFC', fontSize: 10.5, fontWeight: '800' },

    // 3D Holographic Metallic Neo-Bank Card
    transferPassOuter: { height: 178, marginBottom: 14, position: 'relative' },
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
        borderRadius: 26,
        padding: 18,
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: T.obsidian,
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
        elevation: 9,
    },
    transferPassBackGrad: {
        flex: 1,
        borderRadius: 26,
        padding: 18,
        borderWidth: 1.5,
        borderColor: 'rgba(52, 211, 153, 0.48)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: '#041A2B',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
        elevation: 9,
    },
    cardShimmerBeam: {
        position: 'absolute',
        top: -30,
        bottom: -30,
        width: 72,
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
    },
    passOrbTopRight: {
        position: 'absolute',
        right: -34,
        top: -34,
        width: 132,
        height: 132,
        borderRadius: 66,
        borderWidth: 14,
        borderColor: 'rgba(245, 166, 35, 0.14)',
    },
    passOrbBottomLeft: {
        position: 'absolute',
        left: -28,
        bottom: -38,
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: 'rgba(56, 189, 248, 0.12)',
    },
    emvChip: {
        width: 32,
        height: 23,
        borderRadius: 6,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        borderWidth: 0.8,
        borderColor: 'rgba(255,255,255,0.5)',
    },
    emvLineH: { width: '100%', height: 1, backgroundColor: 'rgba(113, 63, 18, 0.45)' },
    emvLineV: { position: 'absolute', width: 1, height: '100%', backgroundColor: 'rgba(113, 63, 18, 0.45)' },
    passTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    passStatusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    passStatusText: { color: '#E2E8F0', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
    passEyeBtn: {
        width: 30,
        height: 30,
        borderRadius: 11,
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
        backgroundColor: 'rgba(245, 166, 35, 0.2)',
        paddingHorizontal: 9,
        paddingVertical: 5.5,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    passFlipChipTxt: { color: '#FDE68A', fontSize: 10, fontWeight: '900' },
    passLabel: { color: '#94A3B8', fontSize: 9.5, fontWeight: '800', letterSpacing: 1 },
    passBalanceMain: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.6, marginTop: 2 },
    passFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    passHolderTxt: { color: '#E2E8F0', fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
    passLimitBadge: {
        backgroundColor: 'rgba(16, 185, 129, 0.18)',
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.4)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 9,
    },
    passLimitBadgeTxt: { color: '#A7F3D0', fontSize: 9.5, fontWeight: '800' },
    passFeesGrid: { flexDirection: 'row', gap: 9 },
    passFeeTile: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        borderRadius: 13,
        paddingVertical: 8,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
        alignItems: 'center',
    },
    passFeeTileLbl: { color: '#94A3B8', fontSize: 9, fontWeight: '800' },
    passFeeTileVal: { color: '#FDE68A', fontSize: 14, fontWeight: '900', marginTop: 2 },
    limitMeterWrap: { gap: 5 },
    limitMeterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    limitMeterLbl: { color: '#E2E8F0', fontSize: 10, fontWeight: '800' },
    limitMeterCap: { color: '#A7F3D0', fontSize: 10, fontWeight: '800' },
    limitTrack: { height: 7, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.16)', overflow: 'hidden' },
    limitFill: { height: '100%', borderRadius: 4 },

    // 4-Icon Glowing Quick Action Dock
    quickDockCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: T.surface,
        borderRadius: 22,
        paddingVertical: 14,
        paddingHorizontal: 10,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: T.border,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06,
        shadowRadius: 14,
        elevation: 3,
    },
    dockItem: { flex: 1, alignItems: 'center', gap: 7 },
    dockLabel: { color: T.ink, fontSize: 11, fontWeight: '800' },

    // Animated Sliding Segmented Pill Switcher
    segmentRail: {
        flexDirection: 'row',
        backgroundColor: '#E8EEF7',
        borderRadius: 20,
        padding: 4,
        marginBottom: 14,
        position: 'relative',
        borderWidth: 1,
        borderColor: '#DCE5F2',
    },
    segmentActiveThumb: {
        position: 'absolute',
        top: 4,
        bottom: 4,
        left: 4,
        borderRadius: 16,
        overflow: 'hidden',
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.22,
        shadowRadius: 8,
        elevation: 4,
    },
    segmentThumbGrad: { flex: 1, borderRadius: 16 },
    segmentBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        gap: 6,
        zIndex: 2,
    },
    segmentIconDot: {
        width: 24,
        height: 24,
        borderRadius: 8,
        backgroundColor: 'rgba(255,255,255,0.85)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    segmentIconDotActive: { backgroundColor: T.gold },
    segmentIconDotEmerald: { backgroundColor: T.emerald },
    segmentTxt: { color: T.inkSub, fontSize: 12.5, fontWeight: '800' },
    segmentTxtActive: { color: '#FFFFFF', fontWeight: '900' },
    segmentBadge: { backgroundColor: 'rgba(15, 23, 42, 0.08)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1.5 },
    segmentBadgeGold: { backgroundColor: T.gold },
    segmentBadgeTxt: { color: T.inkSub, fontSize: 8.5, fontWeight: '900' },
    segmentBadgeFree: { backgroundColor: '#DCFCE7', borderRadius: 6, paddingHorizontal: 5.5, paddingVertical: 1.5 },
    segmentBadgeEmerald: { backgroundColor: T.emerald },
    segmentBadgeFreeTxt: { color: '#15803D', fontSize: 9, fontWeight: '900' },

    // Main Modern Studio Card
    studioCard: {
        backgroundColor: T.surface,
        borderRadius: 26,
        padding: 18,
        borderWidth: 1,
        borderColor: T.border,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.06,
        shadowRadius: 16,
        elevation: 4,
    },
    studioHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 16,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderColor: '#F1F5F9',
    },
    studioTitle: { color: T.ink, fontSize: 15.5, fontWeight: '900', letterSpacing: -0.2 },
    studioSub: { color: T.inkMuted, fontSize: 11.5, fontWeight: '600', marginTop: 2 },
    scanQrBadgeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.gold,
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 12,
    },
    scanQrBadgeTxt: { color: T.obsidian, fontSize: 11, fontWeight: '900' },
    viewAllChip: {
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 11,
    },
    viewAllChipTxt: { color: T.navy, fontSize: 11.5, fontWeight: '900' },

    // Compliance Gate Cards
    gateCard: { borderRadius: 20, padding: 16, borderWidth: 1, borderBottomWidth: 3.5 },
    gateHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    gateTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    gateTitle: { fontSize: 14.5, fontWeight: '900' },
    gatePill: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6 },
    gatePillText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
    gateSub: { fontSize: 12, lineHeight: 17.5, marginTop: 4, fontWeight: '500' },
    gateActionGrad: {
        height: 46,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    gateGoldBtnText: { color: T.obsidian, fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
    cooldownClockBox: {
        marginTop: 14,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 15,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: T.goldBorder,
    },
    cooldownClockLbl: { color: '#B45309', fontSize: 10, fontWeight: '900', letterSpacing: 0.9 },
    cooldownClockVal: {
        color: T.goldDark,
        fontSize: 28,
        fontWeight: '900',
        marginTop: 4,
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    cooldownClockDate: { color: T.inkMuted, fontSize: 11, fontWeight: '600', marginTop: 4 },

    // Inline Errors
    inlineErrorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: T.dangerSoft,
        borderWidth: 1,
        borderColor: '#FCA5A5',
        borderRadius: 14,
        padding: 11,
        marginBottom: 14,
    },
    inlineErrorTxt: { flex: 1, color: '#991B1B', fontSize: 11.5, fontWeight: '700' },

    // Quick Send Avatar Strip
    recentStripWrap: { marginBottom: 16 },
    recentHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    recentHeaderTxt: { color: T.ink, fontSize: 12, fontWeight: '900' },
    recentManageTxt: { color: T.goldDark, fontSize: 11.5, fontWeight: '800' },
    recentAvatarRow: { flexDirection: 'row', gap: 10 },
    recentPersonTile: {
        width: 74,
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
        borderRadius: 16,
        paddingVertical: 10,
        paddingHorizontal: 6,
        gap: 4,
    },
    recentPersonTileActive: { backgroundColor: T.goldSoft, borderColor: T.gold, borderWidth: 1.5 },
    recentStarDot: {
        position: 'absolute',
        right: -3,
        top: -3,
        width: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: T.gold,
        borderWidth: 2,
        borderColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    recentPersonName: { color: T.ink, fontSize: 11, fontWeight: '800', marginTop: 2 },
    recentPersonSub: { color: T.inkMuted, fontSize: 9.5, fontWeight: '700' },
    p2pMiniAvatar: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    p2pMiniAvatarTxt: { color: T.goldBright, fontSize: 15, fontWeight: '900' },

    // Modern Inputs & Smart Paste
    fieldTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 },
    fieldLabel: { color: T.ink, fontSize: 12.5, fontWeight: '800', marginBottom: 6 },
    digitCountPill: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8 },
    digitCountPillOk: { backgroundColor: T.emeraldSoft },
    digitCountTxt: { color: T.inkMuted, fontSize: 10.5, fontWeight: '900' },
    modernInputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.5,
        borderColor: T.border,
        borderRadius: 16,
        height: 54,
        paddingHorizontal: 12,
        gap: 9,
    },
    modernInputBoxFocused: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    inputLeadingIcon: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    textInput: { flex: 1, color: T.ink, fontSize: 14, fontWeight: '700' },
    monoInput: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 1.4, fontSize: 15.5, fontWeight: '800' },
    smartPasteBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.gold,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 10,
    },
    smartPasteTxt: { color: T.obsidian, fontSize: 11, fontWeight: '900' },
    contactPickBtn: {
        width: 34,
        height: 32,
        borderRadius: 10,
        backgroundColor: T.indigoSoft,
        borderWidth: 1,
        borderColor: '#C7D2FE',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Destination Bank Trigger + 4×2 Iconic Visual Bank Grid
    seeAllBanksLink: { color: T.sapphire, fontSize: 11.5, fontWeight: '800' },
    bankSelectTrigger: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.5,
        borderColor: T.border,
        borderRadius: 16,
        height: 56,
        paddingHorizontal: 12,
    },
    bankSelectTriggerActive: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    emptyBankSquircle: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: T.goldSoft,
        borderWidth: 1,
        borderColor: T.goldBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bankPlaceholder: { color: T.inkMuted, fontSize: 13.5, fontWeight: '600' },
    selectedBankTitle: { color: T.ink, fontSize: 13.5, fontWeight: '900' },
    selectedBankHint: { color: T.inkMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },
    chevronPill: {
        width: 28,
        height: 28,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    popularBankGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    bankGridTile: {
        width: '23%',
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.border,
        borderRadius: 16,
        paddingVertical: 10,
        paddingHorizontal: 4,
        gap: 6,
        position: 'relative',
    },
    bankGridTileActive: {
        backgroundColor: '#FFFFFF',
        borderColor: T.gold,
        borderWidth: 1.8,
        shadowColor: T.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 3,
    },
    bankGridName: { color: T.inkSub, fontSize: 10, fontWeight: '800' },
    bankGridNameActive: { color: T.navy, fontWeight: '900' },
    bankGridCheck: {
        position: 'absolute',
        top: 5,
        right: 5,
        width: 15,
        height: 15,
        borderRadius: 7.5,
        backgroundColor: T.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Resolving / Verified Cards
    resolvingBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.goldSoft,
        borderWidth: 1.2,
        borderColor: T.goldBorder,
        borderRadius: 16,
        padding: 13,
        marginTop: 12,
    },
    resolvingTitle: { color: T.goldDeep, fontSize: 12.5, fontWeight: '900' },
    resolvingSub: { color: '#B45309', fontSize: 11, fontWeight: '600', marginTop: 1 },
    resolveErrBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.dangerSoft,
        borderWidth: 1.2,
        borderColor: '#FECACA',
        borderRadius: 16,
        padding: 12,
        marginTop: 12,
    },
    resolveErrTitle: { color: T.dangerDark, fontSize: 12.5, fontWeight: '900' },
    resolveErrSub: { color: '#991B1B', fontSize: 11, fontWeight: '600', marginTop: 1 },
    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#FEE2E2',
        borderWidth: 1,
        borderColor: '#FCA5A5',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 10,
        marginLeft: 8,
    },
    retryBtnTxt: { color: T.dangerDark, fontSize: 11, fontWeight: '900' },

    verifiedCard: {
        marginTop: 14,
        borderRadius: 20,
        padding: 14,
        borderWidth: 1.4,
        borderColor: '#A7F3D0',
        shadowColor: T.emerald,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
        elevation: 2,
    },
    verifiedTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    verifiedBadgePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#DCFCE7',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
    },
    verifiedBadgeTxt: { color: '#065F46', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
    verifiedIconTools: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    toolBtn: {
        width: 30,
        height: 30,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    toolBtnStarred: { backgroundColor: T.goldSoft, borderColor: T.gold },
    verifiedMainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    verifiedTickCircle: {
        position: 'absolute',
        right: -3,
        bottom: -3,
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: T.emerald,
        borderWidth: 2,
        borderColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    p2pAvatarBig: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    p2pAvatarBigTxt: { color: T.goldBright, fontSize: 18, fontWeight: '900' },
    verifiedName: { color: T.ink, fontSize: 15, fontWeight: '900' },
    verifiedBank: { color: T.inkSub, fontSize: 11.5, fontWeight: '600', marginTop: 1 },
    accChip: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        borderRadius: 9,
        paddingHorizontal: 9,
        paddingVertical: 4,
        marginTop: 6,
    },
    accChipCopied: { backgroundColor: T.emeraldSoft, borderColor: '#A7F3D0' },
    accChipTxt: {
        color: T.ink,
        fontSize: 11.5,
        fontWeight: '800',
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },

    // Revolut / Neo-Bank Centered Hero Amount Studio
    amountStudioWrap: { marginTop: 18 },
    sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    sectionTitleTxt: { color: T.ink, fontSize: 13.5, fontWeight: '900' },
    availMiniPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.emeraldSoft,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
    },
    availMiniTxt: { color: '#065F46', fontSize: 10.5, fontWeight: '800' },
    heroAmountCanvas: {
        borderRadius: 22,
        paddingVertical: 18,
        paddingHorizontal: 14,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: T.border,
    },
    heroAmountCanvasActive: { borderColor: T.gold },
    heroAmountCanvasErr: { borderColor: T.danger },
    heroAmountTopLabel: { color: T.inkMuted, fontSize: 9.5, fontWeight: '900', letterSpacing: 1.1 },
    heroAmountCenterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        marginVertical: 6,
    },
    heroNairaSymbol: { color: '#94A3B8', fontSize: 28, fontWeight: '900', marginRight: 4 },
    heroBigInput: {
        minWidth: 130,
        maxWidth: '78%',
        color: T.ink,
        fontSize: 34,
        fontWeight: '900',
        letterSpacing: -0.8,
        paddingVertical: 2,
    },
    heroClearBtn: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#E2E8F0',
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 6,
    },
    heroLiveStatusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 12,
    },
    heroLiveStatusTxt: { color: '#065F46', fontSize: 11, fontWeight: '800' },
    heroSubCaption: { color: T.inkMuted, fontSize: 11, fontWeight: '600' },

    inlineWarnPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: T.dangerSoft,
        borderRadius: 11,
        paddingHorizontal: 10,
        paddingVertical: 7,
        marginTop: 8,
    },
    inlineWarnTxt: { color: T.dangerDark, fontSize: 11.5, fontWeight: '800', flex: 1 },
    insufficientCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: T.dangerSoft,
        borderWidth: 1,
        borderColor: '#FECACA',
        borderRadius: 16,
        padding: 11,
        marginTop: 10,
    },
    insufficientTitle: { color: '#991B1B', fontSize: 12, fontWeight: '900' },
    insufficientText: { color: '#B91C1C', fontSize: 10.5, fontWeight: '600', marginTop: 1 },
    topupSmallBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: T.gold,
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderRadius: 11,
    },
    topupSmallBtnText: { color: T.obsidian, fontSize: 11.5, fontWeight: '900' },

    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    quickPill: {
        width: '23%',
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.border,
        borderRadius: 14,
    },
    quickPillActive: {
        backgroundColor: T.navy,
        borderColor: T.gold,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.18,
        shadowRadius: 8,
        elevation: 3,
    },
    quickPillTxt: { color: T.ink, fontSize: 12, fontWeight: '800' },
    quickPillTxtActive: { color: T.goldBright, fontWeight: '900' },
    quickPillMax: { backgroundColor: T.goldSoft, borderColor: T.gold },
    quickPillMaxTxt: { color: T.goldDeep, fontSize: 12, fontWeight: '900' },

    presetScrollRow: { flexDirection: 'row', gap: 7, marginTop: 10, paddingBottom: 2 },
    presetChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 18,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
    },
    presetChipActive: { backgroundColor: T.navy, borderColor: T.gold },
    presetChipTxt: { color: T.inkSub, fontSize: 11.5, fontWeight: '700' },
    presetChipTxtActive: { color: '#FFFFFF', fontWeight: '900' },

    summaryCard: {
        marginTop: 14,
        backgroundColor: T.surfaceSoft,
        borderRadius: 18,
        padding: 14,
        borderWidth: 1,
        borderColor: T.border,
        gap: 7,
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLbl: { color: T.inkSub, fontSize: 12, fontWeight: '600' },
    summaryVal: { color: T.ink, fontSize: 12.5, fontWeight: '800' },
    summaryDivider: { height: 1, backgroundColor: T.border, marginVertical: 3 },
    summaryTotalLbl: { color: T.ink, fontSize: 13, fontWeight: '900' },
    summaryTotalVal: { color: T.navy, fontSize: 16, fontWeight: '900' },

    // Luxury 3D Gradient Submit Button
    submitWrap: { marginTop: 16, borderRadius: 18, overflow: 'hidden' },
    submitGrad: {
        height: 56,
        borderRadius: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
    },
    submitGradActive: {
        height: 58,
        borderRadius: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.5)',
        overflow: 'hidden',
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 14,
        elevation: 6,
    },
    btnShimmerBeam: {
        position: 'absolute',
        top: -20,
        bottom: -20,
        width: 60,
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    submitIconOrb: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: T.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitArrowOrb: {
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.15)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitDisabledBox: {
        marginTop: 16,
        height: 54,
        borderRadius: 18,
        backgroundColor: '#E2E8F0',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.2 },
    submitBtnTextDisabled: { color: T.inkMuted, fontSize: 13, fontWeight: '800' },

    // Recent Activity
    historyFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 12 },
    historyFilterPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 16,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
    },
    historyFilterPillActive: { backgroundColor: T.navy, borderColor: T.gold },
    historyFilterTxt: { color: T.inkSub, fontSize: 11.5, fontWeight: '800' },
    historyFilterTxtActive: { color: '#FFFFFF' },
    emptyHistoryBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 28, gap: 8 },
    emptyHistoryTitle: { color: T.ink, fontSize: 14, fontWeight: '900' },
    emptyHistorySub: { color: T.inkMuted, fontSize: 11.5, textAlign: 'center', maxWidth: 260 },
    historyRowCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: T.border,
        padding: 12,
        marginBottom: 9,
    },
    historyName: { color: T.ink, fontSize: 13, fontWeight: '900' },
    historyMeta: { color: T.inkSub, fontSize: 11, fontWeight: '600', marginTop: 1 },
    historyDate: { color: T.inkMuted, fontSize: 10, fontWeight: '600' },
    statusPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    statusPillTxt: { fontSize: 8.5, fontWeight: '900' },
    historyAmt: { color: T.ink, fontSize: 13.5, fontWeight: '900' },
    repeatPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: T.gold,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        marginTop: 6,
    },
    repeatPillTxt: { color: T.obsidian, fontSize: 9.5, fontWeight: '900' },

    // Floating Toast
    toastWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 99 },
    toastPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: T.obsidian,
        borderWidth: 1.2,
        borderColor: T.gold,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 14,
        elevation: 8,
    },
    toastTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },

    // Device 2FA Lock Fortress Screen
    lockScreenWrap: { flex: 1, backgroundColor: T.obsidian, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    lockHeroCard: {
        width: '100%',
        maxWidth: 380,
        borderRadius: 28,
        padding: 26,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    lockShieldWrap: {
        width: 72,
        height: 72,
        borderRadius: 24,
        backgroundColor: 'rgba(245, 166, 35, 0.14)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    lockBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
        paddingHorizontal: 11,
        paddingVertical: 4.5,
        borderRadius: 12,
        marginTop: 14,
        marginBottom: 10,
    },
    lockBadgeTxt: { color: T.gold, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.9 },
    lockTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center' },
    lockSub: { color: '#CBD5E1', fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8, marginBottom: 22 },
    lockPrimaryBtn: {
        width: '100%',
        height: 52,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    lockPrimaryBtnTxt: { color: T.obsidian, fontSize: 13.5, fontWeight: '900', letterSpacing: 0.4 },
    lockSecondaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 14 },
    lockSecondaryBtnTxt: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },

    // Modals
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(5, 11, 24, 0.65)', justifyContent: 'flex-end' },
    modalBackdropCenter: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 24, 0.72)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
    },
    modalDragBar: { width: 44, height: 4.5, borderRadius: 3, backgroundColor: '#CBD5E1', alignSelf: 'center', marginBottom: 14 },
    modalHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    modalTitle: { color: T.ink, fontSize: 16.5, fontWeight: '900' },
    modalSubtitle: { color: T.inkMuted, fontSize: 11, fontWeight: '600', marginTop: 1 },
    modalCloseBtn: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },

    // Bank Picker Modal
    bankModalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, maxHeight: '84%' },
    bankSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.borderStrong,
        borderRadius: 15,
        height: 48,
        paddingHorizontal: 13,
        marginBottom: 12,
    },
    bankSearchInput: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '600' },
    bankRowItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14, gap: 12, marginBottom: 4 },
    bankRowItemActive: { backgroundColor: T.goldSoft, borderWidth: 1, borderColor: T.goldBorder },
    bankItemName: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '700' },
    bankItemNameActive: { fontWeight: '900', color: T.navy },

    // Confirmation Modal
    confirmCard: { width: '100%', maxWidth: 400, backgroundColor: '#FFFFFF', borderRadius: 26, overflow: 'hidden' },
    confirmHero: { padding: 20, alignItems: 'center' },
    confirmHeroLbl: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 10 },
    confirmHeroAmt: { color: '#FFFFFF', fontSize: 29, fontWeight: '900', marginTop: 2 },
    confirmHeroSub: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '600', marginTop: 2 },
    confirmDetailsBox: { padding: 18, gap: 9 },
    confirmRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    confirmLabel: { color: T.inkMuted, fontSize: 12.5, fontWeight: '600' },
    confirmValue: { color: T.ink, fontSize: 12.5, fontWeight: '700', flex: 1, textAlign: 'right' },
    confirmTotalVal: { color: T.navy, fontSize: 16, fontWeight: '900' },
    confirmActionRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingBottom: 18 },
    cancelBtn: { flex: 1, height: 48, borderRadius: 15, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
    cancelBtnText: { color: T.inkSub, fontSize: 13, fontWeight: '900' },
    proceedBtn: { height: 48, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
    proceedBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },

    // Processing & Error Modals
    processingCard: {
        width: '100%',
        maxWidth: 320,
        borderRadius: 24,
        padding: 26,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    processingTitle: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '900', marginTop: 14 },
    processingSub: { color: '#CBD5E1', fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 6 },
    errorModalCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 26, padding: 24, alignItems: 'center' },
    errorModalTitle: { color: T.ink, fontSize: 17, fontWeight: '900', textAlign: 'center', marginTop: 14 },
    errorModalMessage: { color: T.inkSub, fontSize: 13, textAlign: 'center', lineHeight: 19.5, marginTop: 8, marginBottom: 14 },
    safeGuaranteePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 11,
        marginBottom: 14,
    },
    safeGuaranteeText: { color: '#065F46', fontSize: 11, fontWeight: '800' },
    errorModalBtn: { height: 48, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    errorModalBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },

    // Receipt Modal
    receiptSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, maxHeight: '90%' },
    receiptCaptureWrap: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: T.border },
    receiptHeaderBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    receiptBrandLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    receiptLogoImg: { width: 34, height: 34, borderRadius: 10 },
    receiptBrandTitle: { color: T.navy, fontSize: 13.5, fontWeight: '900' },
    receiptBrandSub: { color: T.inkMuted, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.6 },
    receiptVerifiedSeal: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
    },
    receiptVerifiedSealTxt: { color: '#065F46', fontSize: 9, fontWeight: '900' },
    receiptHeroCard: { borderRadius: 18, padding: 16, marginBottom: 12 },
    receiptHeroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    debitPill: { backgroundColor: 'rgba(245, 166, 35, 0.22)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
    debitPillTxt: { color: '#FDE68A', fontSize: 9.5, fontWeight: '900' },
    successPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    successPillTxt: { color: '#4ADE80', fontSize: 10.5, fontWeight: '900' },
    receiptHeroAmt: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
    receiptHeroMeta: { color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginTop: 3 },
    receiptInfoCard: { backgroundColor: T.surfaceSoft, borderRadius: 16, padding: 13, borderWidth: 1, borderColor: T.border },
    receiptRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 7.5,
        borderBottomWidth: 1,
        borderColor: T.border,
    },
    receiptLbl: { color: T.inkMuted, fontSize: 11.5, fontWeight: '700' },
    receiptVal: { color: T.ink, fontSize: 12, fontWeight: '800', flex: 1, textAlign: 'right' },
    refCopyPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.goldBorder,
        paddingHorizontal: 9,
        paddingVertical: 4.5,
        borderRadius: 9,
        maxWidth: '68%',
    },
    refCopyTxt: { color: T.navy, fontSize: 10.5, fontWeight: '800', flexShrink: 1 },
    securityFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 10 },
    securityFooterTxt: { color: T.inkMuted, fontSize: 10.5, fontWeight: '700' },
    receiptPrimaryBtn: { height: 48, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    receiptPrimaryBtnTxt: { color: T.obsidian, fontSize: 13, fontWeight: '900' },
    receiptSplitBtn: { flex: 1, height: 46, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    receiptSplitBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
    receiptOutlineBtn: {
        height: 46,
        borderRadius: 15,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.borderStrong,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    receiptOutlineBtnTxt: { color: T.navy, fontSize: 12.5, fontWeight: '800' },
    receiptCloseBtn: { height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    receiptCloseBtnTxt: { color: T.inkMuted, fontSize: 13, fontWeight: '800' },

    // Privacy Hide Mode, Security Ribbon & Inline Lock Orbs
    headerLockPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(239, 68, 68, 0.18)',
        paddingHorizontal: 9,
        paddingVertical: 4.5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(252, 165, 165, 0.35)',
    },
    headerLockPillTxt: { color: '#FECACA', fontSize: 10, fontWeight: '900' },
    passPrivacyBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.13)',
        paddingHorizontal: 9,
        paddingVertical: 5.5,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.22)',
    },
    passPrivacyTxt: { color: '#FDE68A', fontSize: 10, fontWeight: '900' },
    trustRibbon: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        borderRadius: 14,
        paddingVertical: 8,
        paddingHorizontal: 10,
        marginBottom: 14,
    },
    trustRibbonItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    trustRibbonTxt: { color: T.inkSub, fontSize: 10.5, fontWeight: '800' },
    trustRibbonDot: { width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: '#CBD5E1' },
    toggleMiniLink: { color: T.inkMuted, fontSize: 11, fontWeight: '800' },
    collapsePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.borderStrong,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 11,
    },
    collapsePillTxt: { color: T.navy, fontSize: 11, fontWeight: '900' },
    lockAmbientOrbTop: {
        position: 'absolute',
        top: -80,
        right: -60,
        width: 240,
        height: 240,
        borderRadius: 120,
        backgroundColor: 'rgba(245, 166, 35, 0.12)',
    },
    lockAmbientOrbBot: {
        position: 'absolute',
        bottom: -90,
        left: -60,
        width: 260,
        height: 260,
        borderRadius: 130,
        backgroundColor: 'rgba(37, 99, 235, 0.16)',
    },
});
