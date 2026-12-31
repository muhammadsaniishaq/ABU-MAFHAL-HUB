import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
    View,
    Text,
    SectionList,
    TouchableOpacity,
    StyleSheet,
    Platform,
    TextInput,
    Modal,
    ScrollView,
    Alert,
    ActivityIndicator,
    Animated,
    RefreshControl,
} from 'react-native';
import { Stack, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../../services/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppSettings } from '../../hooks/useAppSettings';
import { ReceiptData } from '../../services/receiptGenerator';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
    useNinSpotlightGuide,
    NinSpotlightGuideOverlay,
    NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

// Executive Color Tokens
const L = {
    bg: '#F8FAFC',
    card: '#FFFFFF',
    cardBorder: '#CBD5E1',
    navyHeader: '#0D1B3E',
    navyMid: '#19357A',
    gold: '#F5A623',
    goldDk: '#B45309',
    goldAmber: '#D97706',
    goldLight: '#FEF3C7',
    emerald: '#059669',
    emeraldBg: '#ECFDF5',
    emeraldBorder: '#A7F3D0',
    sky: '#0284C7',
    skyBg: '#F0F9FF',
    coral: '#DC2626',
    coralBg: '#FEF2F2',
    purple: '#7C3AED',
    purpleBg: '#F5F3FF',
    pink: '#DB2777',
    pinkBg: '#FDF2F8',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
};

const FILTER_TABS: { id: string; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: 'All', label: 'All', icon: 'apps' },
    { id: 'Telecom', label: 'Data & Airtime', icon: 'wifi' },
    { id: 'Deposits', label: 'Deposits', icon: 'arrow-down-circle' },
    { id: 'Transfers', label: 'Transfers', icon: 'paper-plane' },
    { id: 'Bills', label: 'Utilities', icon: 'flash' },
    { id: 'Verification', label: 'NIN / BVN / CAC', icon: 'document-text' },
    { id: 'Boost', label: 'Social', icon: 'rocket' },
    { id: 'Pending', label: 'Pending', icon: 'time' },
];

const HISTORY_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#0D1B3E', '#1E3A8A'],
        accentColor: '#F59E0B',
        tag: 'STEP 1 • LIVE WALLET & SEARCH',
        title: 'Instant Search & Live Balance',
        desc: 'Your wallet balance stays synced at the top, and you can search any receipt instantly by phone number, reference, service name, or amount.',
    },
    {
        key: 'ledgerPass',
        icon: 'stats-chart',
        accent: ['#065F46', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 2 • 3D FLIPPABLE LEDGER PASS',
        title: 'Tap Card for Live Analytics',
        desc: 'See Money In vs Money Out on the front. Tap the 3D metallic card to flip for your live Success Rate, Completed count, and Total Volume.',
    },
    {
        key: 'filters',
        icon: 'funnel',
        accent: ['#92400E', '#D97706'],
        accentColor: '#F59E0B',
        tag: 'STEP 3 • SMART FILTERS & RECEIPTS',
        title: 'Filter & Export PDF / PNG Receipts',
        desc: 'Filter by Data, Deposits, Transfers, Bills or NIN/BVN in 1 tap. Tap any 3D card to copy the reference or download an official PDF/PNG receipt.',
        finishLabel: 'Explore History 🚀',
    },
];

const CACHE_VERSION_PREFIX = '@user_tx_history_v9_';
const PAGE_CHUNK = 30;

const toSafeDate = (d: any): Date => {
    if (d instanceof Date && !isNaN(d.getTime())) return d;
    if (typeof d === 'string' || typeof d === 'number') {
        const parsed = new Date(d);
        if (!isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
};

const getTransactionAmount = (tx: any): number => {
    if (!tx) return 0;
    if (tx.amount !== undefined && tx.amount !== null && tx.amount !== '') {
        const parsed = typeof tx.amount === 'number' ? tx.amount : parseFloat(String(tx.amount).replace(/[^0-9.-]+/g, ''));
        if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    const nested = tx.details || tx.metadata;
    if (nested && typeof nested === 'object') {
        for (const k of ['amount', 'price', 'amount_paid', 'fee', 'cost', 'rawAmount']) {
            if (nested[k] !== undefined && nested[k] !== null && nested[k] !== '') {
                const parsed = typeof nested[k] === 'number' ? nested[k] : parseFloat(String(nested[k]).replace(/[^0-9.-]+/g, ''));
                if (!isNaN(parsed) && parsed > 0) return parsed;
            }
        }
    }
    for (const key of ['price', 'amount_paid', 'cost', 'fee', 'total_amount', 'rawAmount']) {
        if (tx[key] !== undefined && tx[key] !== null && tx[key] !== '') {
            const parsed = typeof tx[key] === 'number' ? tx[key] : parseFloat(String(tx[key]).replace(/[^0-9.-]+/g, ''));
            if (!isNaN(parsed) && parsed > 0) return parsed;
        }
    }
    return 0;
};

const getCategoryDetails = (typeStr: string, descStr: string, isIncome: boolean) => {
    if (typeStr === 'transfer') return { icon: 'paper-plane' as const, color: '#2563EB', bg: '#EFF6FF', category: 'Transfers', tag: 'TRANSFER' };
    if (typeStr === 'withdrawal') return { icon: 'arrow-up-circle' as const, color: '#DC2626', bg: '#FEF2F2', category: 'Transfers', tag: 'PAYOUT' };
    if (isIncome) return { icon: 'arrow-down-circle' as const, color: '#059669', bg: '#ECFDF5', category: 'Deposits', tag: 'DEPOSIT' };
    if (descStr.includes('airtime') || typeStr === 'airtime') return { icon: 'call' as const, color: '#059669', bg: '#ECFDF5', category: 'Telecom', tag: 'AIRTIME' };
    if (descStr.includes('data') || typeStr === 'data') return { icon: 'wifi' as const, color: '#2563EB', bg: '#EFF6FF', category: 'Telecom', tag: 'DATA' };
    if (
        descStr.includes('nin') ||
        descStr.includes('bvn') ||
        descStr.includes('cac') ||
        descStr.includes('tin') ||
        descStr.includes('slip') ||
        descStr.includes('verification') ||
        typeStr.includes('nin') ||
        typeStr.includes('bvn') ||
        typeStr.includes('cac')
    ) {
        return { icon: 'document-text' as const, color: '#7C3AED', bg: '#F5F3FF', category: 'Verification', tag: 'IDENTITY' };
    }
    if (
        typeStr === 'electricity' ||
        typeStr === 'tv' ||
        typeStr === 'cable' ||
        typeStr === 'bills' ||
        typeStr === 'education' ||
        descStr.includes('cable') ||
        descStr.includes('dstv') ||
        descStr.includes('gotv') ||
        descStr.includes('startimes') ||
        descStr.includes('showmax') ||
        descStr.includes('electricity') ||
        descStr.includes('meter') ||
        descStr.includes('disco') ||
        descStr.includes('phcn') ||
        descStr.includes('bill') ||
        descStr.includes('waec') ||
        descStr.includes('neco') ||
        descStr.includes('jamb')
    ) {
        return { icon: 'flash' as const, color: '#D97706', bg: '#FFFBEB', category: 'Bills', tag: typeStr === 'electricity' || descStr.includes('electricity') ? 'ELECTRICITY' : 'UTILITY' };
    }
    if (descStr.includes('boost') || typeStr.includes('boost') || typeStr.includes('smm')) {
        return { icon: 'rocket' as const, color: '#DB2777', bg: '#FDF2F8', category: 'Boost', tag: 'SOCIAL' };
    }
    return { icon: 'receipt' as const, color: '#D97706', bg: '#FFFBEB', category: 'Services', tag: 'SERVICE' };
};

// Strips giant base64 / raw result_data blobs so memory + AsyncStorage stay tiny (<15KB) and 0ms fast
const buildLightMetadata = (rawMeta: any) => {
    if (!rawMeta || typeof rawMeta !== 'object') return {};
    const out: Record<string, any> = {};
    const safeKeys = [
        'slip_url',
        'pdf_url',
        'download_url',
        'certificate_url',
        'status_document_url',
        'service_type',
        'identifier',
        'phone',
        'phone_number',
        'mobile_number',
        'recipient_phone',
        'account_number',
        'accountNumber',
        'link',
        'quantity',
        'service_name',
        'registration_type',
        'bank_name',
        'bankName',
        'recipient_bank',
        'destination_bank',
        'bank_code',
        'account_name',
        'accountName',
        'recipient_name',
        'recipient',
        'fee',
        'transfer_fee',
        'service_fee',
        'transfer_amount',
        'total_debit',
        'flw_reference',
        'paystack_code',
        'session_id',
        'provider',
        'provider_logo',
        'logo',
        'network',
        'plan_name',
        'package',
        'token',
        'units',
        'meter_number',
        'meter_type',
        'disco',
        'smartcard',
        'customer_name',
        'customer_address',
        'address',
        'platform',
        'iccid',
        'sim_serial',
        'country',
        'card_type',
        'brand',
        'last4',
        'card_last4',
    ];
    for (const k of safeKeys) {
        const val = rawMeta[k];
        if (typeof val === 'string' && val.length < 400 && !val.startsWith('data:image')) {
            out[k] = val;
        } else if (typeof val === 'number') {
            out[k] = val;
        }
    }
    return out;
};

interface MappedTx {
    id: string;
    type: string;
    status: string;
    statusNormalized: string;
    statusKey: 'success' | 'pending' | 'failed';
    description: string;
    reference: string;
    shortRef: string;
    created_at: string;
    timestampMs: number;
    timeLabel: string;
    payment_method?: string;
    rawAmount: number;
    displayAmount: string;
    isIncome: boolean;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    bg: string;
    category: string;
    tag: string;
    searchBlob: string;
    metadata: Record<string, any>;
}

const mapTransactionRecord = (tx: any): MappedTx => {
    let desc = String(tx.description || tx.type || 'Transaction');
    const rawMeta = tx.metadata || tx.details || {};
    let rawAmount = getTransactionAmount(tx);

    if (desc.trim().startsWith('{') && desc.trim().endsWith('}')) {
        try {
            const parsed = JSON.parse(desc);
            if (parsed.holder_name || parsed.name || parsed.search_number || parsed.service_type) {
                desc = `${(parsed.service_type || parsed.service_category || 'Verification').toUpperCase()}: ${parsed.holder_name || parsed.name || parsed.search_number}`;
            }
            if (rawAmount === 0) rawAmount = getTransactionAmount(parsed);
        } catch (_) {}
    }

    if (rawAmount === 0 && rawMeta) {
        rawAmount = getTransactionAmount(rawMeta);
    }

    const typeStr = String(tx.type || rawMeta.service_type || '').toLowerCase();
    const descStr = desc.toLowerCase();
    const isIncome =
        typeStr === 'deposit' ||
        typeStr === 'credit' ||
        typeStr === 'topup' ||
        typeStr === 'refund' ||
        descStr.includes('deposit') ||
        descStr.includes('funded') ||
        descStr.includes('credit');

    const cat = getCategoryDetails(typeStr, descStr, isIncome);
    const dateObj = toSafeDate(tx.created_at || tx.timestampMs);
    const statusNorm = String(tx.status || 'success').toLowerCase();
    const statusKey: 'success' | 'pending' | 'failed' =
        statusNorm === 'success' || statusNorm === 'completed' || statusNorm === 'successful'
            ? 'success'
            : statusNorm === 'pending' || statusNorm === 'processing'
                ? 'pending'
                : 'failed';

    const refStr = String(tx.reference || tx.id || '');
    const shortRef = refStr.length > 8 ? refStr.slice(-8) : refStr;
    let timeLabel = '';
    try {
        timeLabel = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
        timeLabel = '';
    }

    return {
        id: String(tx.id || refStr || `tx-${dateObj.getTime()}`),
        type: String(tx.type || cat.category),
        status: String(tx.status || 'completed'),
        statusNormalized: statusNorm,
        statusKey,
        description: desc,
        reference: refStr,
        shortRef,
        created_at: dateObj.toISOString(),
        timestampMs: dateObj.getTime(),
        timeLabel,
        payment_method: tx.payment_method,
        rawAmount,
        displayAmount: `${isIncome ? '+' : '-'}₦${rawAmount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        isIncome,
        icon: cat.icon,
        color: cat.color,
        bg: cat.bg,
        category: cat.category,
        tag: cat.tag,
        searchBlob: `${descStr} ${refStr.toLowerCase()} ${rawAmount} ${typeStr} ${cat.tag.toLowerCase()}`,
        metadata: buildLightMetadata(rawMeta),
    };
};

// Module-level in-memory cache for 0.00ms instant tab switches
let _memoryTxCache: MappedTx[] = [];
let _cachedUserId = '';
let _cachedBalance = 0;

// ── Memoized Modern 3D Transaction Card (Zero Unnecessary Re-Renders) ──────────
const TxCardRow = React.memo(
    ({ item, onPress }: { item: MappedTx; onPress: (tx: MappedTx) => void }) => {
        const isSuccess = item.statusKey === 'success';
        const isPending = item.statusKey === 'pending';

        return (
            <TouchableOpacity
                onPress={() => onPress(item)}
                style={s.txItemCard}
                activeOpacity={0.78}
            >
                {/* Left Colored Category Accent Strip */}
                <View style={[s.txAccentStrip, { backgroundColor: item.color }]} />

                {/* 3D Tactile Icon Pod */}
                <View style={[s.txIconBox, { backgroundColor: item.bg, borderColor: `${item.color}38` }]}>
                    <Ionicons name={item.icon} size={19} color={item.color} />
                </View>

                {/* Title, Category Chip & Time/Ref */}
                <View style={s.txMainCol}>
                    <Text style={s.txTitle} numberOfLines={1}>
                        {item.description}
                    </Text>
                    <View style={s.txMetaRow}>
                        <View style={[s.txTagChip, { backgroundColor: item.bg }]}>
                            <Text style={[s.txTagTxt, { color: item.color }]}>{item.tag}</Text>
                        </View>
                        <Text style={s.txDateText} numberOfLines={1}>
                            {item.timeLabel} • #{item.shortRef}
                        </Text>
                    </View>
                </View>

                {/* Amount & Crisp Status Badge */}
                <View style={s.txAmountCol}>
                    <Text
                        style={[
                            s.txAmountText,
                            { color: item.isIncome ? L.emerald : L.navyHeader },
                        ]}
                        numberOfLines={1}
                    >
                        {item.displayAmount}
                    </Text>
                    <View style={s.txStatusRow}>
                        <View
                            style={[
                                s.statusBadge,
                                isSuccess ? s.statusSuccess : isPending ? s.statusPending : s.statusFailed,
                            ]}
                        >
                            <View
                                style={[
                                    s.statusDot,
                                    { backgroundColor: isSuccess ? L.emerald : isPending ? L.goldAmber : L.coral },
                                ]}
                            />
                            <Text
                                style={[
                                    s.statusBadgeText,
                                    { color: isSuccess ? L.emerald : isPending ? L.goldDk : L.coral },
                                ]}
                            >
                                {isSuccess ? 'SUCCESS' : isPending ? 'PENDING' : 'FAILED'}
                            </Text>
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    }
);

export default function HistoryScreen() {
    const router = useRouter();
    const { settings } = useAppSettings();
    const guide = useNinSpotlightGuide('@history_hub_spotlight_v1', HISTORY_TOUR_STEPS);

    const [history, setHistory] = useState<MappedTx[]>(_memoryTxCache);
    const [walletBalance, setWalletBalance] = useState<number>(_cachedBalance);
    const [loading, setLoading] = useState(_memoryTxCache.length === 0);
    const [refreshing, setRefreshing] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [fetchLimit, setFetchLimit] = useState<number>(500);
    const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_CHUNK);
    const [hasOlderOnServer, setHasOlderOnServer] = useState<boolean>(false);

    const [filter, setFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedTx, setSelectedTx] = useState<MappedTx | null>(null);
    const [copiedRef, setCopiedRef] = useState(false);
    const [exportModalVisible, setExportModalVisible] = useState(false);
    const [exportReceiptData, setExportReceiptData] = useState<ReceiptData | null>(null);

    // 3D Flippable Cashflow Pass State
    const [passFlipped, setPassFlipped] = useState(false);
    const passFlipAnim = useRef(new Animated.Value(0)).current;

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

    const currentUserIdRef = useRef(_cachedUserId);
    const isFetchingRef = useRef(false);
    const lastFetchAtRef = useRef(0);
    const realtimeSubRef = useRef<any>(null);

    useEffect(() => {
        initHistory();
        return () => {
            if (realtimeSubRef.current) {
                supabase.removeChannel(realtimeSubRef.current);
                realtimeSubRef.current = null;
            }
        };
    }, []);

    // Fast 3-second throttle on focus so newly completed bills & transfers appear immediately
    useFocusEffect(
        useCallback(() => {
            const now = Date.now();
            if (currentUserIdRef.current) {
                if (now - lastFetchAtRef.current > 3000) {
                    fetchLiveHistory(currentUserIdRef.current, true, fetchLimit);
                }
            } else {
                initHistory();
            }
        }, [fetchLimit])
    );

    const initHistory = async () => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            let userId = session?.user?.id;
            if (!userId) {
                const { data: { user } } = await supabase.auth.getUser();
                userId = user?.id;
            }

            if (userId) {
                currentUserIdRef.current = userId;
                _cachedUserId = userId;

                if (_memoryTxCache.length === 0) {
                    await loadCachedHistory(userId);
                }

                fetchLiveHistory(userId, true, 500);
                setupRealtimeListener(userId);
            } else {
                setLoading(false);
            }
        } catch (e) {
            console.warn('History init error:', e);
            setLoading(false);
        }
    };

    const loadCachedHistory = async (userId: string) => {
        try {
            const cachedStr = await AsyncStorage.getItem(`${CACHE_VERSION_PREFIX}${userId}`);
            if (cachedStr) {
                const parsed = JSON.parse(cachedStr);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    _memoryTxCache = parsed;
                    setHistory(parsed);
                    setLoading(false);
                }
            }
        } catch (_) {}
    };

    const saveCachedHistory = (userId: string, data: MappedTx[]) => {
        try {
            _memoryTxCache = data;
            // Cache newest 120 lightweight stripped records (zero base64 blobs -> instant startup!)
            const leanSlice = data.slice(0, 120);
            AsyncStorage.setItem(`${CACHE_VERSION_PREFIX}${userId}`, JSON.stringify(leanSlice)).catch(() => {});
        } catch (_) {}
    };

    const fetchLiveHistory = async (userId: string, isSilent = false, txCap = 500) => {
        if (!userId || isFetchingRef.current) return;
        isFetchingRef.current = true;
        lastFetchAtRef.current = Date.now();

        if (!isSilent && _memoryTxCache.length === 0) {
            setLoading(true);
        }

        try {
            const verifCap = Math.max(250, Math.floor(txCap / 2));
            const smmCap = Math.max(150, Math.floor(txCap / 3));
            const cacCap = 100;

            // Use .select('*') on every ledger table so schema variations (e.g. details vs metadata) NEVER silently drop rows!
            const [profRes, txRes, verifRes, smmRes, cacRes] = await Promise.allSettled([
                supabase.from('profiles').select('balance').eq('id', userId).maybeSingle(),
                supabase
                    .from('transactions')
                    .select('*')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(txCap),
                supabase
                    .from('verification_history')
                    .select('*')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(verifCap),
                supabase
                    .from('smm_orders')
                    .select('*')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(smmCap),
                supabase
                    .from('cac_requests')
                    .select('*')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(cacCap),
            ]);

            if (profRes.status === 'fulfilled' && profRes.value.data?.balance !== undefined) {
                const bal = Number(profRes.value.data.balance) || 0;
                _cachedBalance = bal;
                setWalletBalance(bal);
            }

            if (txRes.status === 'fulfilled' && txRes.value.error) {
                console.warn('[History] transactions query notice:', txRes.value.error.message);
            }
            if (verifRes.status === 'fulfilled' && verifRes.value.error) {
                console.warn('[History] verification_history query notice:', verifRes.value.error.message);
            }

            const standardTxList: any[] = txRes.status === 'fulfilled' && txRes.value.data ? txRes.value.data : [];
            const verifTxList: any[] = verifRes.status === 'fulfilled' && verifRes.value.data ? verifRes.value.data : [];
            const smmOrdersList: any[] = smmRes.status === 'fulfilled' && smmRes.value.data ? smmRes.value.data : [];
            const cacList: any[] = cacRes.status === 'fulfilled' && cacRes.value.data ? cacRes.value.data : [];

            setHasOlderOnServer(standardTxList.length >= txCap);

            const mappedVerif = verifTxList.map(v => {
                const d = v.details || {};
                const exactAmount = d.amount ?? d.price ?? d.fee ?? d.amount_paid ?? v.amount_paid ?? v.price ?? v.amount ?? 0;
                const desc =
                    d.description ||
                    (v.holder_name
                        ? `${(v.service_type || v.service_category || 'Verification').toUpperCase()}: ${v.holder_name}`
                        : `${(v.service_type || 'Verification').toUpperCase()}: ${v.search_number || v.identifier || 'Search'}`);
                const ref = d.reference || v.reference || v.search_number || v.id;
                const type = (d.type || v.service_type || v.service_category || 'verification').toLowerCase();

                return {
                    _sourceKey: `verif:${v.id}`,
                    _explicitRef: d.reference || v.reference || '',
                    id: v.id || `verif-${ref || Date.now()}`,
                    type,
                    amount: exactAmount,
                    status: d.status || 'completed',
                    description: desc,
                    reference: ref,
                    created_at: v.created_at,
                    metadata: {
                        slip_url: d.slip_url || d.pdf_url || d.download_url,
                        service_type: v.service_type,
                        identifier: v.search_number,
                    },
                };
            });

            const mappedSmm = smmOrdersList.map(s => ({
                _sourceKey: `smm:${s.id || s.order_id}`,
                _explicitRef: s.order_id ? `SMM-${s.order_id}` : '',
                id: s.id || `smm-${s.order_id || Date.now()}`,
                type: 'social_boost',
                amount: Number(s.price || 0),
                status: (s.status || 'pending').toLowerCase(),
                description: `Social Boost #${s.order_id || s.id}: ${s.service_name || 'Boost Service'}${s.quantity ? ` (${s.quantity})` : ''}`,
                reference: s.order_id ? `SMM-${s.order_id}` : `SMM-${s.id}`,
                created_at: s.created_at,
                metadata: {
                    link: s.link,
                    quantity: s.quantity,
                    service_name: s.service_name,
                },
            }));

            const mappedCac = cacList.map(c => {
                const pNames = c.proposed_names || [];
                const firstName =
                    Array.isArray(pNames) && pNames.length > 0
                        ? pNames[0]?.name || pNames[0]
                        : pNames?.name1 || 'CAC Registration';
                return {
                    _sourceKey: `cac:${c.id}`,
                    _explicitRef: `CAC-${String(c.id).slice(0, 8)}`,
                    id: c.id || `cac-${Date.now()}`,
                    type: 'verification',
                    amount: Number(c.cost_charged || 0),
                    status: (c.status || 'pending').toLowerCase(),
                    description: `CAC: ${c.registration_type || 'Business Reg'} (${firstName})`,
                    reference: `CAC-${String(c.id).slice(0, 8)}`,
                    created_at: c.created_at,
                    metadata: {
                        slip_url: c.certificate_url || c.status_document_url,
                        registration_type: c.registration_type,
                    },
                };
            });

            // Lossless multi-source merge: EVERY transaction row is kept by its unique row ID,
            // and secondary tables only deduplicate when an explicit transaction reference matches!
            const seenRowKeys = new Set<string>();
            const txRefs = new Set<string>();
            const deduped: MappedTx[] = [];

            for (const rawTx of standardTxList) {
                const rowKey = `tx:${rawTx.id || rawTx.reference}`;
                if (seenRowKeys.has(rowKey)) continue;
                seenRowKeys.add(rowKey);
                if (rawTx.reference) txRefs.add(String(rawTx.reference));
                deduped.push(mapTransactionRecord(rawTx));
            }

            for (const extra of [...mappedVerif, ...mappedSmm, ...mappedCac]) {
                const rowKey = extra._sourceKey;
                if (seenRowKeys.has(rowKey)) continue;
                if (extra._explicitRef && txRefs.has(String(extra._explicitRef))) continue;
                seenRowKeys.add(rowKey);
                deduped.push(mapTransactionRecord(extra));
            }

            // Cumulative retention: preserve any previously loaded older entries not in current page
            for (const prevItem of _memoryTxCache) {
                const prevKey = prevItem.id;
                const alreadyExists = deduped.some(
                    (d) => d.id === prevKey || (d.reference && prevItem.reference && d.reference === prevItem.reference && d.timestampMs === prevItem.timestampMs)
                );
                if (!alreadyExists && deduped.length < txCap + 300) {
                    deduped.push(prevItem);
                }
            }

            deduped.sort((a, b) => b.timestampMs - a.timestampMs);

            setHistory(deduped);
            saveCachedHistory(userId, deduped);
        } catch (error) {
            console.error('Error fetching live history:', error);
        } finally {
            isFetchingRef.current = false;
            setRefreshing(false);
            setLoading(false);
            setLoadingMore(false);
        }
    };

    const setupRealtimeListener = (userId: string) => {
        if (realtimeSubRef.current) return;
        const channel = supabase
            .channel(`user_tx_sync_${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` }, () => {
                fetchLiveHistory(userId, true, fetchLimit);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'verification_history', filter: `user_id=eq.${userId}` }, () => {
                fetchLiveHistory(userId, true, fetchLimit);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'smm_orders', filter: `user_id=eq.${userId}` }, () => {
                fetchLiveHistory(userId, true, fetchLimit);
            })
            .subscribe();

        realtimeSubRef.current = channel;
    };

    const handleRefresh = useCallback(() => {
        setRefreshing(true);
        if (Platform.OS !== 'web') {
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        }
        if (currentUserIdRef.current) {
            fetchLiveHistory(currentUserIdRef.current, false, fetchLimit);
        } else {
            initHistory();
        }
    }, [fetchLimit]);

    const handleLoadOlderFromServer = useCallback(() => {
        if (!currentUserIdRef.current || loadingMore || isFetchingRef.current) return;
        const nextCap = fetchLimit + 100;
        setLoadingMore(true);
        setFetchLimit(nextCap);
        setVisibleLimit(prev => prev + 40);
        fetchLiveHistory(currentUserIdRef.current, true, nextCap);
    }, [fetchLimit, loadingMore]);

    const copyToClipboard = useCallback(async (text: string) => {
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
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2200);
    }, []);

    const contactSupport = useCallback((tx: MappedTx) => {
        const supportPhone = settings?.support_whatsapp || '2348000000000';
        const cleanPhone = supportPhone.replace(/[^0-9]/g, '');
        const dateString = toSafeDate(tx.created_at).toLocaleString();
        const message = `Hello Support, I need assistance regarding my Transaction:\n\n• Type: ${tx.type}\n• Amount: ${tx.displayAmount}\n• Reference: ${tx.reference || tx.id}\n• Status: ${tx.status}\n• Date: ${dateString}`;
        const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
        Linking.openURL(url).catch(() => {
            Alert.alert('Error', 'Could not launch WhatsApp. Please try again.');
        });
    }, [settings?.support_whatsapp]);

    // Ultra-Fast Single-Pass Filtering
    const filteredHistory = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return history.filter(tx => {
            if (filter === 'Telecom' && tx.category !== 'Telecom') return false;
            else if (filter === 'Boost' && tx.category !== 'Boost') return false;
            else if (filter === 'Verification' && tx.category !== 'Verification') return false;
            else if (filter === 'Deposits' && tx.category !== 'Deposits') return false;
            else if (filter === 'Transfers' && tx.category !== 'Transfers') return false;
            else if (filter === 'Bills' && tx.category !== 'Bills') return false;
            else if (filter === 'Pending' && tx.statusKey !== 'pending') return false;

            if (q && !tx.searchBlob.includes(q)) return false;
            return true;
        });
    }, [history, filter, searchQuery]);

    // Reset rendered chunk size cleanly when switching filter/search
    useEffect(() => {
        setVisibleLimit(PAGE_CHUNK);
    }, [filter, searchQuery]);

    // Live Cashflow Metrics
    const metrics = useMemo(() => {
        let totalIn = 0;
        let totalOut = 0;
        let successCount = 0;
        let pendingCount = 0;
        for (let i = 0; i < filteredHistory.length; i++) {
            const tx = filteredHistory[i];
            if (tx.isIncome) totalIn += tx.rawAmount;
            else totalOut += tx.rawAmount;
            if (tx.statusKey === 'success') successCount++;
            else if (tx.statusKey === 'pending') pendingCount++;
        }
        const totalVol = totalIn + totalOut;
        const successRate = filteredHistory.length > 0 ? Math.round((successCount / filteredHistory.length) * 100) : 100;
        return { totalIn, totalOut, totalVol, successCount, pendingCount, successRate };
    }, [filteredHistory]);

    // Group only the currently visible window for instant O(25) rendering
    const sections = useMemo(() => {
        const visibleSlice = filteredHistory.slice(0, visibleLimit);
        const groups: Record<string, MappedTx[]> = {};
        const now = new Date();
        const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const yesterdayMs = todayMs - 86400000;

        for (let i = 0; i < visibleSlice.length; i++) {
            const tx = visibleSlice[i];
            const d = new Date(tx.timestampMs);
            const txDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
            let title = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            if (txDay === todayMs) title = 'Today';
            else if (txDay === yesterdayMs) title = 'Yesterday';

            if (!groups[title]) groups[title] = [];
            groups[title].push(tx);
        }

        return Object.keys(groups).map(title => ({
            title,
            count: groups[title].length,
            data: groups[title],
        }));
    }, [filteredHistory, visibleLimit]);

    const handleSelectTx = useCallback((tx: MappedTx) => {
        setCopiedRef(false);
        setSelectedTx(tx);
    }, []);

    const renderItem = useCallback(
        ({ item }: { item: MappedTx }) => <TxCardRow item={item} onPress={handleSelectTx} />,
        [handleSelectTx]
    );

    const renderSectionHeader = useCallback(
        ({ section }: { section: { title: string; count: number } }) => (
            <View style={s.sectionHeader}>
                <View style={s.sectionHeaderPill}>
                    <Ionicons name="calendar-outline" size={11} color="#0D1B3E" />
                    <Text style={s.sectionHeaderText}>{section.title}</Text>
                </View>
                <Text style={s.sectionCountText}>
                    {section.count} {section.count === 1 ? 'item' : 'items'}
                </Text>
            </View>
        ),
        []
    );

    const handleEndReached = useCallback(() => {
        if (visibleLimit < filteredHistory.length) {
            setVisibleLimit(prev => prev + PAGE_CHUNK);
        }
    }, [visibleLimit, filteredHistory.length]);

    const listHeader = (
        <View style={{ marginBottom: 4 }}>
            {/* ── 3D FLIPPABLE METALLIC CASHFLOW LEDGER PASS ── */}
            <Animated.View
                ref={guide.registerTarget('ledgerPass')}
                collapsable={false}
                onLayout={guide.registerLayoutY('ledgerPass')}
                style={[s.ledgerPassOuter, guide.getSpotlightAnimStyle('ledgerPass')]}
            >
                {/* FRONT FACE */}
                <Animated.View
                    pointerEvents={passFlipped ? 'none' : 'auto'}
                    style={[
                        s.ledgerPassFace,
                        {
                            opacity: passFrontOpacity,
                            transform: [{ perspective: 1100 }, { rotateY: passFrontRotate }],
                        },
                    ]}
                >
                    <TouchableOpacity activeOpacity={0.95} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                        <LinearGradient
                            colors={['#050C1F', '#0F2254', '#1B3880']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={s.ledgerPassFrontGrad}
                        >
                            <View pointerEvents="none" style={s.passOrbTopRight} />
                            <View pointerEvents="none" style={s.passOrbBottomLeft} />

                            <View style={s.passTopRow}>
                                <View style={s.passLiveChip}>
                                    <View style={s.passLiveDot} />
                                    <Text style={s.passLiveTxt}>
                                        {filteredHistory.length} RECORD{filteredHistory.length === 1 ? '' : 'S'} • REALTIME
                                    </Text>
                                </View>
                                <View style={s.passFlipChip}>
                                    <Ionicons name="sync" size={11} color="#FDE68A" />
                                    <Text style={s.passFlipTxt}>Stats 3D</Text>
                                </View>
                            </View>

                            <View style={s.cashflowGrid}>
                                <View style={s.cashflowPill}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                        <Ionicons name="arrow-down-circle" size={12} color="#4ADE80" />
                                        <Text style={s.cashflowLbl}>MONEY IN</Text>
                                    </View>
                                    <Text style={[s.cashflowVal, { color: '#6EE7B7' }]} numberOfLines={1}>
                                        +₦{metrics.totalIn.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
                                    </Text>
                                </View>

                                <View style={s.cashflowPill}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                        <Ionicons name="arrow-up-circle" size={12} color="#FDE68A" />
                                        <Text style={s.cashflowLbl}>MONEY OUT</Text>
                                    </View>
                                    <Text style={[s.cashflowVal, { color: '#FFFFFF' }]} numberOfLines={1}>
                                        -₦{metrics.totalOut.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
                                    </Text>
                                </View>
                            </View>
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>

                {/* BACK FACE: ANALYTICS & RECEIPT EXPORT GUARANTEE */}
                <Animated.View
                    pointerEvents={passFlipped ? 'auto' : 'none'}
                    style={[
                        s.ledgerPassFace,
                        s.ledgerPassFaceBack,
                        {
                            opacity: passBackOpacity,
                            transform: [{ perspective: 1100 }, { rotateY: passBackRotate }],
                        },
                    ]}
                >
                    <TouchableOpacity activeOpacity={0.95} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                        <LinearGradient
                            colors={['#061A2C', '#0A2E47', '#064E3B']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={s.ledgerPassBackGrad}
                        >
                            <View style={s.passTopRow}>
                                <Text style={[s.passLiveTxt, { color: '#A7F3D0' }]}>LEDGER ANALYTICS &amp; HEALTH</Text>
                                <View style={s.passFlipChip}>
                                    <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                                    <Text style={[s.passFlipTxt, { color: '#A7F3D0' }]}>Return</Text>
                                </View>
                            </View>

                            <View style={s.backStatsRow}>
                                <View style={s.backStatBox}>
                                    <Text style={s.backStatLbl}>SUCCESS</Text>
                                    <Text style={[s.backStatVal, { color: '#6EE7B7' }]}>{metrics.successRate}%</Text>
                                </View>
                                <View style={s.backStatBox}>
                                    <Text style={s.backStatLbl}>PENDING</Text>
                                    <Text style={[s.backStatVal, { color: '#FDE68A' }]}>{metrics.pendingCount}</Text>
                                </View>
                                <View style={s.backStatBox}>
                                    <Text style={s.backStatLbl}>VOLUME</Text>
                                    <Text style={s.backStatVal} numberOfLines={1}>
                                        ₦{metrics.totalVol >= 1000000 ? `${(metrics.totalVol / 1000000).toFixed(1)}M` : metrics.totalVol.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
                                    </Text>
                                </View>
                            </View>
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>
            </Animated.View>

            {/* ── 3D BEVELED CATEGORY FILTER CHIPS ── */}
            <Animated.View
                ref={guide.registerTarget('filters')}
                collapsable={false}
                onLayout={guide.registerLayoutY('filters')}
                style={guide.getSpotlightAnimStyle('filters')}
            >
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterTabsScroll}>
                    {FILTER_TABS.map(tab => {
                        const isSelected = filter === tab.id;
                        return (
                            <TouchableOpacity
                                key={tab.id}
                                onPress={() => {
                                    setFilter(tab.id);
                                    if (Platform.OS !== 'web') {
                                        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                    }
                                }}
                                style={[s.filterTabBtn, isSelected && s.filterTabBtnActive]}
                                activeOpacity={0.8}
                            >
                                <Ionicons
                                    name={tab.icon}
                                    size={13}
                                    color={isSelected ? '#FDE68A' : '#475569'}
                                />
                                <Text style={[s.filterTabBtnText, isSelected && s.filterTabBtnTextActive]}>
                                    {tab.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </Animated.View>
        </View>
    );

    const listFooter = (
        <View style={{ paddingTop: 10, alignItems: 'center' }}>
            {visibleLimit < filteredHistory.length ? (
                <TouchableOpacity
                    onPress={() => setVisibleLimit(prev => prev + PAGE_CHUNK)}
                    style={s.loadMoreBtn}
                    activeOpacity={0.8}
                >
                    <Text style={s.loadMoreTxt}>
                        Show More ({filteredHistory.length - visibleLimit} ready)
                    </Text>
                    <Ionicons name="chevron-down" size={14} color="#0D1B3E" />
                </TouchableOpacity>
            ) : hasOlderOnServer && filteredHistory.length > 0 ? (
                <TouchableOpacity
                    onPress={handleLoadOlderFromServer}
                    disabled={loadingMore}
                    style={s.loadMoreBtn}
                    activeOpacity={0.8}
                >
                    {loadingMore ? (
                        <ActivityIndicator size="small" color="#0D1B3E" />
                    ) : (
                        <>
                            <Ionicons name="cloud-download-outline" size={14} color="#0D1B3E" />
                            <Text style={s.loadMoreTxt}>Load Older Records</Text>
                        </>
                    )}
                </TouchableOpacity>
            ) : null}
        </View>
    );

    return (
        <View style={s.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* ── FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER ── */}
            <NinFlagshipHeader
                title="History & Receipts"
                badge="FAST LEDGER"
                badgeColor="#4ADE80"
                icon="receipt"
                balance={walletBalance}
                onBack={() => router.replace('/(app)/dashboard')}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(bottomY) => {
                    guide.headerBottomRef.current = bottomY;
                }}
                subBar={
                    <View style={s.headerSearchRow}>
                        <View style={s.searchBarWrap}>
                            <Ionicons name="search-outline" size={15} color="#94A3B8" />
                            <TextInput
                                style={s.searchInput}
                                placeholder="Search ref, service, phone, amount..."
                                placeholderTextColor="#94A3B8"
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                returnKeyType="search"
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>
                        <TouchableOpacity onPress={handleRefresh} style={s.headerRefreshBtn} activeOpacity={0.8}>
                            <Ionicons name="reload" size={15} color="#FDE68A" />
                        </TouchableOpacity>
                    </View>
                }
            />

            {/* ── ULTRA-FAST VIRTUALIZED 3D LEDGER LIST ── */}
            {loading && history.length === 0 ? (
                <ScrollView contentContainerStyle={s.listContent} showsVerticalScrollIndicator={false}>
                    {listHeader}
                    {[1, 2, 3, 4, 5].map(idx => (
                        <View key={idx} style={s.skeletonCard}>
                            <View style={s.skeletonIcon} />
                            <View style={{ flex: 1, gap: 6 }}>
                                <View style={[s.skeletonLine, { width: '68%' }]} />
                                <View style={[s.skeletonLine, { width: '42%', height: 9 }]} />
                            </View>
                            <View style={{ alignItems: 'flex-end', gap: 6 }}>
                                <View style={[s.skeletonLine, { width: 64 }]} />
                                <View style={[s.skeletonLine, { width: 44, height: 9 }]} />
                            </View>
                        </View>
                    ))}
                </ScrollView>
            ) : (
                <SectionList
                    sections={sections}
                    keyExtractor={(item, index) => `${item.id}_${index}`}
                    renderItem={renderItem}
                    renderSectionHeader={renderSectionHeader}
                    ListHeaderComponent={listHeader}
                    ListFooterComponent={listFooter}
                    ListEmptyComponent={
                        <View style={s.emptyBox}>
                            <View style={s.emptyIconCircle}>
                                <Ionicons name="receipt-outline" size={32} color={L.goldAmber} />
                            </View>
                            <Text style={s.emptyTitle}>No Transactions Found</Text>
                            <Text style={s.emptySub}>
                                {searchQuery
                                    ? `No records match "${searchQuery}". Try another reference or filter.`
                                    : 'All your recharge, bill payments, transfers & receipts will appear here instantly.'}
                            </Text>
                        </View>
                    }
                    contentContainerStyle={s.listContent}
                    stickySectionHeadersEnabled={false}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#0D1B3E" />
                    }
                    showsVerticalScrollIndicator={false}
                    onScroll={guide.handleScroll}
                    scrollEventThrottle={16}
                    onEndReached={handleEndReached}
                    onEndReachedThreshold={0.4}
                    initialNumToRender={12}
                    maxToRenderPerBatch={12}
                    windowSize={5}
                    removeClippedSubviews={Platform.OS !== 'web'}
                />
            )}

            {/* ── MODERN 3D TRANSACTION RECEIPT MODAL SHEET ── */}
            <Modal visible={!!selectedTx} transparent animationType="slide" onRequestClose={() => setSelectedTx(null)}>
                <TouchableOpacity style={s.modalBackdrop} activeOpacity={1} onPress={() => setSelectedTx(null)}>
                    <TouchableOpacity activeOpacity={1} style={s.modalSheet}>
                        <View style={s.modalDragBar} />

                        <View style={s.modalHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                <Ionicons name="receipt" size={16} color={L.navyHeader} />
                                <Text style={s.modalHeaderTitle}>Official Transaction Receipt</Text>
                            </View>
                            <TouchableOpacity onPress={() => setSelectedTx(null)} style={s.modalCloseBtn}>
                                <Ionicons name="close" size={17} color={L.navyHeader} />
                            </TouchableOpacity>
                        </View>

                        {selectedTx && (
                            <ScrollView showsVerticalScrollIndicator={false}>
                                {/* Metallic Amount Summary Card */}
                                <LinearGradient
                                    colors={['#050C1F', '#0F2254', '#1B3880']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.detailAmountCard}
                                >
                                    <Text style={{ color: '#CBD5E1', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7 }}>
                                        {selectedTx.tag} RECEIPT
                                    </Text>
                                    <Text style={[s.detailAmountText, { color: selectedTx.isIncome ? '#6EE7B7' : '#FFFFFF' }]}>
                                        {selectedTx.displayAmount}
                                    </Text>
                                    <View
                                        style={[
                                            s.detailStatusPill,
                                            selectedTx.statusKey === 'success'
                                                ? { backgroundColor: 'rgba(16, 185, 129, 0.22)', borderColor: '#34D399' }
                                                : selectedTx.statusKey === 'pending'
                                                    ? { backgroundColor: 'rgba(245, 166, 35, 0.22)', borderColor: '#FDE68A' }
                                                    : { backgroundColor: 'rgba(239, 68, 68, 0.22)', borderColor: '#FCA5A5' },
                                        ]}
                                    >
                                        <Ionicons
                                            name={
                                                selectedTx.statusKey === 'success'
                                                    ? 'checkmark-circle'
                                                    : selectedTx.statusKey === 'pending'
                                                        ? 'time'
                                                        : 'alert-circle'
                                            }
                                            size={12}
                                            color={
                                                selectedTx.statusKey === 'success'
                                                    ? '#4ADE80'
                                                    : selectedTx.statusKey === 'pending'
                                                        ? '#FDE68A'
                                                        : '#FCA5A5'
                                            }
                                        />
                                        <Text
                                            style={[
                                                s.detailStatusPillText,
                                                {
                                                    color:
                                                        selectedTx.statusKey === 'success'
                                                            ? '#A7F3D0'
                                                            : selectedTx.statusKey === 'pending'
                                                                ? '#FDE68A'
                                                                : '#FCA5A5',
                                                },
                                            ]}
                                        >
                                            {(selectedTx.status || 'COMPLETED').toUpperCase()}
                                        </Text>
                                    </View>
                                </LinearGradient>

                                {/* 3D Beveled Info Details Card */}
                                <View style={s.detailInfoCard}>
                                    <View style={s.infoRow}>
                                        <Text style={s.infoLabel}>Description</Text>
                                        <Text style={s.infoValue}>{selectedTx.description}</Text>
                                    </View>

                                    <View style={s.infoRow}>
                                        <Text style={s.infoLabel}>Category</Text>
                                        <Text style={s.infoValue}>{selectedTx.category}</Text>
                                    </View>

                                    <View style={s.infoRow}>
                                        <Text style={s.infoLabel}>Date &amp; Time</Text>
                                        <Text style={s.infoValue}>{toSafeDate(selectedTx.created_at).toLocaleString()}</Text>
                                    </View>

                                    <View style={[s.infoRow, { borderBottomWidth: 0 }]}>
                                        <Text style={s.infoLabel}>Reference Code</Text>
                                        <TouchableOpacity
                                            onPress={() => copyToClipboard(selectedTx.reference || selectedTx.id)}
                                            style={s.refCopyRow}
                                            activeOpacity={0.75}
                                        >
                                            <Text style={s.refText} numberOfLines={1}>
                                                {selectedTx.reference || selectedTx.id}
                                            </Text>
                                            <Ionicons
                                                name={copiedRef ? 'checkmark-circle' : 'copy-outline'}
                                                size={14}
                                                color={copiedRef ? L.emerald : L.goldAmber}
                                            />
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                {/* Slip Download Button (For NIN / BVN / CAC) */}
                                {selectedTx.metadata?.slip_url && (
                                    <TouchableOpacity
                                        onPress={() => Linking.openURL(selectedTx.metadata.slip_url)}
                                        style={s.slipDownloadBtn}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="document-text-outline" size={16} color="#0D1B3E" />
                                        <Text style={s.slipDownloadBtnText}>Download Verification Slip (PDF)</Text>
                                    </TouchableOpacity>
                                )}

                                {/* 3D Action Buttons */}
                                <View style={s.modalActionsCol}>
                                    <TouchableOpacity
                                        onPress={() => {
                                            const m = selectedTx.metadata || {};
                                            const txTypeLower = String(selectedTx.type || selectedTx.category || '').toLowerCase();
                                            const descText = String(selectedTx.description || '');
                                            const parsedBankName =
                                                m.bank_name ||
                                                m.bankName ||
                                                m.recipient_bank ||
                                                m.destination_bank ||
                                                (txTypeLower === 'transfer' || txTypeLower === 'withdrawal'
                                                    ? (descText.match(/\(([^()0-9]{2,40})\)/)?.[1]?.trim() || m.provider)
                                                    : undefined);
                                            const parsedAcctNum =
                                                m.account_number ||
                                                m.accountNumber ||
                                                m.meter_number ||
                                                m.smartcard ||
                                                (txTypeLower === 'transfer' || txTypeLower === 'withdrawal'
                                                    ? descText.match(/\b(\d{10})\b/)?.[1]
                                                    : undefined);
                                            const parsedRecipient =
                                                m.account_name ||
                                                m.accountName ||
                                                m.recipient_name ||
                                                m.recipient ||
                                                m.customer_name ||
                                                (txTypeLower === 'transfer' || txTypeLower === 'withdrawal'
                                                    ? descText
                                                          .replace(/^(Bank\s+)?Transfer\s+(to|from)\s+/i, '')
                                                          .split(/\s*[-•(]/)[0]
                                                          .trim()
                                                    : undefined);
                                            const parsedFee = m.fee ?? m.transfer_fee ?? m.service_fee ?? 0;

                                            setExportReceiptData({
                                                reference: selectedTx.reference || selectedTx.id,
                                                type: selectedTx.type || selectedTx.category || 'Transaction',
                                                description: selectedTx.description,
                                                amount: m.transfer_amount ?? selectedTx.rawAmount,
                                                transferAmount: m.transfer_amount,
                                                fee: parsedFee,
                                                totalDebit: m.total_debit ?? (m.transfer_amount ? Number(m.transfer_amount) + Number(parsedFee || 0) : undefined),
                                                status: selectedTx.statusNormalized || selectedTx.status || 'SUCCESSFUL',
                                                date: toSafeDate(selectedTx.created_at),
                                                paymentMethod: selectedTx.payment_method || 'Wallet Balance',
                                                bankName: parsedBankName,
                                                accountNumber: parsedAcctNum,
                                                recipientName: parsedRecipient,
                                                customerName: m.customer_name || parsedRecipient,
                                                customerAddress: m.customer_address || m.address,
                                                providerLogo: m.provider_logo || m.logo,
                                                sessionId: m.session_id || m.flw_reference || m.paystack_code,
                                                token: m.token,
                                                units: m.units,
                                                meterNumber: m.meter_number,
                                                meterType: m.meter_type,
                                                providerName: m.network
                                                    ? `${String(m.network).toUpperCase()} Nigeria`
                                                    : (txTypeLower === 'data' || txTypeLower === 'airtime'
                                                        ? undefined
                                                        : (txTypeLower === 'transfer' || txTypeLower === 'withdrawal'
                                                            ? parsedBankName
                                                            : (m.disco || m.provider))),
                                                customerPhone:
                                                    m.phone ||
                                                    m.phone_number ||
                                                    m.mobile_number ||
                                                    m.recipient_phone ||
                                                    (descText.replace(/[\s-]/g, '').match(/(?:\+?234|0)[789][01]\d{8}/)?.[0]),
                                                packageName: m.plan_name || m.package || m.service_name,
                                                serviceName: m.service_name,
                                                businessType: m.registration_type,
                                                platform: m.platform,
                                                quantity: m.quantity ?? m.qty ?? m.count,
                                                iccid: m.iccid || m.sim_serial,
                                                country: m.country,
                                                cardType: m.card_type || m.brand,
                                                cardLast4: m.last4 || m.card_last4,
                                                beneficiary:
                                                    parsedRecipient ||
                                                    m.identifier ||
                                                    m.phone ||
                                                    parsedAcctNum ||
                                                    m.link,
                                            });
                                            setExportModalVisible(true);
                                        }}
                                        style={s.pdfReceiptBtn}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="download-outline" size={16} color="#0D1B3E" />
                                        <Text style={s.pdfReceiptBtnText}>Download Official Receipt (PDF / PNG)</Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => copyToClipboard(selectedTx.reference || selectedTx.id)}
                                        style={[s.copyRefBtn, copiedRef && { backgroundColor: L.emeraldBg, borderColor: L.emeraldBorder }]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons
                                            name={copiedRef ? 'checkmark-circle' : 'copy-outline'}
                                            size={15}
                                            color={copiedRef ? L.emerald : L.navyHeader}
                                        />
                                        <Text style={[s.copyRefBtnText, copiedRef && { color: L.emerald }]}>
                                            {copiedRef ? 'Reference Copied to Clipboard ✓' : 'Copy Transaction Reference'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => contactSupport(selectedTx)}
                                        style={s.whatsappSupportBtn}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="logo-whatsapp" size={16} color="#25D366" />
                                        <Text style={s.whatsappSupportBtnText}>Get Help on WhatsApp</Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        )}
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* DUAL FORMAT RECEIPT EXPORT MODAL (PDF / PNG) */}
            <ReceiptExportModal
                visible={exportModalVisible}
                onClose={() => setExportModalVisible(false)}
                receiptData={exportReceiptData}
            />

            {/* LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: L.bg,
    },
    headerSearchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    searchBarWrap: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.11)',
        borderRadius: 12,
        paddingHorizontal: 11,
        height: 38,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    searchInput: {
        flex: 1,
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '600',
        marginLeft: 7,
    },
    headerRefreshBtn: {
        width: 38,
        height: 38,
        borderRadius: 12,
        backgroundColor: 'rgba(245, 166, 35, 0.18)',
        borderWidth: 1,
        borderBottomWidth: 2.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // 3D Flippable Cashflow Pass
    ledgerPassOuter: {
        height: 132,
        marginTop: 6,
        marginBottom: 12,
        position: 'relative',
    },
    ledgerPassFace: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backfaceVisibility: 'hidden',
    },
    ledgerPassFaceBack: {
        zIndex: 2,
    },
    ledgerPassFrontGrad: {
        flex: 1,
        borderRadius: 20,
        padding: 14,
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.54)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: '#050C1F',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 10,
        elevation: 6,
    },
    ledgerPassBackGrad: {
        flex: 1,
        borderRadius: 20,
        padding: 14,
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(52, 211, 153, 0.52)',
        justifyContent: 'space-between',
        overflow: 'hidden',
        shadowColor: '#061A2C',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 10,
        elevation: 6,
    },
    passOrbTopRight: {
        position: 'absolute',
        right: -24,
        top: -26,
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 10,
        borderColor: 'rgba(245, 166, 35, 0.13)',
    },
    passOrbBottomLeft: {
        position: 'absolute',
        left: -24,
        bottom: -28,
        width: 82,
        height: 82,
        borderRadius: 41,
        backgroundColor: 'rgba(16, 185, 129, 0.10)',
    },
    passTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    passLiveChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.10)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    passLiveDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#4ADE80',
    },
    passLiveTxt: {
        color: '#E2E8F0',
        fontSize: 8.5,
        fontWeight: '900',
        letterSpacing: 0.6,
    },
    passFlipChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(245, 166, 35, 0.18)',
        paddingHorizontal: 8,
        paddingVertical: 3.5,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.42)',
    },
    passFlipTxt: {
        color: '#FDE68A',
        fontSize: 9.5,
        fontWeight: '900',
    },
    cashflowGrid: {
        flexDirection: 'row',
        gap: 10,
    },
    cashflowPill: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
        borderRadius: 13,
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.15)',
    },
    cashflowLbl: {
        color: '#94A3B8',
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    cashflowVal: {
        fontSize: 16,
        fontWeight: '900',
        marginTop: 2,
    },
    backStatsRow: {
        flexDirection: 'row',
        gap: 8,
    },
    backStatBox: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
        borderRadius: 12,
        paddingVertical: 8,
        paddingHorizontal: 6,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.15)',
    },
    backStatLbl: {
        color: '#94A3B8',
        fontSize: 8,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    backStatVal: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '900',
        marginTop: 2,
    },

    // Filter Tabs
    filterTabsScroll: {
        flexDirection: 'row',
        gap: 7,
        paddingVertical: 4,
    },
    filterTabBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 13,
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: '#CBD5E1',
    },
    filterTabBtnActive: {
        backgroundColor: '#0D1B3E',
        borderColor: '#0D1B3E',
        borderBottomColor: '#F5A623',
    },
    filterTabBtnText: {
        color: '#334155',
        fontSize: 11,
        fontWeight: '800',
    },
    filterTabBtnTextActive: {
        color: '#FFFFFF',
        fontWeight: '900',
    },

    // List & Section Headers
    listContent: {
        paddingHorizontal: 14,
        paddingTop: 8,
        paddingBottom: 120,
        maxWidth: 680,
        width: '100%',
        alignSelf: 'center',
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 10,
        paddingBottom: 6,
    },
    sectionHeaderPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#E2E8F0',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
    },
    sectionHeaderText: {
        color: '#0D1B3E',
        fontWeight: '900',
        fontSize: 10.5,
        letterSpacing: 0.3,
    },
    sectionCountText: {
        color: '#64748B',
        fontSize: 10,
        fontWeight: '700',
    },

    // Modern 3D Beveled Transaction Card
    txItemCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: L.card,
        borderRadius: 18,
        paddingVertical: 12,
        paddingRight: 13,
        paddingLeft: 10,
        marginBottom: 9,
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderColor: '#CBD5E1',
        overflow: 'hidden',
        shadowColor: '#0D1B3E',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
        elevation: 2,
    },
    txAccentStrip: {
        width: 4,
        height: 38,
        borderRadius: 3,
        marginRight: 9,
    },
    txIconBox: {
        width: 42,
        height: 42,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    txMainCol: {
        flex: 1,
        marginLeft: 10,
        marginRight: 8,
    },
    txTitle: {
        color: L.navyHeader,
        fontWeight: '800',
        fontSize: 12.5,
    },
    txMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
    },
    txTagChip: {
        paddingHorizontal: 6,
        paddingVertical: 1.5,
        borderRadius: 6,
    },
    txTagTxt: {
        fontSize: 8.5,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    txDateText: {
        color: L.textMuted,
        fontSize: 10,
        fontWeight: '600',
        flex: 1,
    },
    txAmountCol: {
        alignItems: 'flex-end',
    },
    txAmountText: {
        fontWeight: '900',
        fontSize: 13,
        letterSpacing: -0.2,
    },
    txStatusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 7,
    },
    statusDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
    },
    statusSuccess: {
        backgroundColor: L.emeraldBg,
    },
    statusPending: {
        backgroundColor: L.goldLight,
    },
    statusFailed: {
        backgroundColor: L.coralBg,
    },
    statusBadgeText: {
        fontSize: 8.5,
        fontWeight: '900',
    },

    // Instant Skeleton Cards (zero layout jump)
    skeletonCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 14,
        marginBottom: 9,
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderColor: '#E2E8F0',
        gap: 10,
    },
    skeletonIcon: {
        width: 42,
        height: 42,
        borderRadius: 14,
        backgroundColor: '#E2E8F0',
    },
    skeletonLine: {
        height: 12,
        borderRadius: 6,
        backgroundColor: '#E2E8F0',
    },

    loadMoreBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderColor: '#CBD5E1',
    },
    loadMoreTxt: {
        color: '#0D1B3E',
        fontSize: 12,
        fontWeight: '900',
    },

    emptyBox: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: 28,
        marginTop: 14,
        backgroundColor: L.card,
        borderRadius: 20,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: '#CBD5E1',
        gap: 6,
    },
    emptyIconCircle: {
        width: 58,
        height: 58,
        borderRadius: 20,
        backgroundColor: '#FFFBEB',
        borderWidth: 1,
        borderColor: '#FDE68A',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 4,
    },
    emptyTitle: {
        color: L.navyHeader,
        fontWeight: '900',
        fontSize: 15,
    },
    emptySub: {
        color: L.textMuted,
        fontSize: 11.5,
        textAlign: 'center',
        lineHeight: 17,
    },

    // Receipt Modal Sheet
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 28, 0.65)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        padding: 18,
        borderTopWidth: 3,
        borderColor: L.gold,
        maxHeight: '85%',
        maxWidth: 560,
        width: '100%',
        alignSelf: 'center',
    },
    modalDragBar: {
        width: 36,
        height: 4,
        backgroundColor: '#CBD5E1',
        borderRadius: 2,
        alignSelf: 'center',
        marginBottom: 12,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    modalHeaderTitle: {
        color: L.navyHeader,
        fontSize: 15,
        fontWeight: '900',
    },
    modalCloseBtn: {
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    detailAmountCard: {
        borderRadius: 18,
        padding: 16,
        alignItems: 'center',
        borderWidth: 1.5,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.5)',
        marginBottom: 12,
    },
    detailAmountText: {
        fontSize: 26,
        fontWeight: '900',
        letterSpacing: -0.4,
        marginVertical: 4,
    },
    detailStatusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 3.5,
        borderRadius: 9,
        borderWidth: 1,
    },
    detailStatusPillText: {
        fontSize: 9.5,
        fontWeight: '900',
    },
    detailInfoCard: {
        backgroundColor: '#F8FAFC',
        borderColor: '#CBD5E1',
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderRadius: 16,
        paddingHorizontal: 13,
        marginBottom: 12,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
        gap: 10,
    },
    infoLabel: {
        color: '#64748B',
        fontSize: 11,
        fontWeight: '700',
    },
    infoValue: {
        color: L.navyHeader,
        fontSize: 11.5,
        fontWeight: '800',
        maxWidth: '62%',
        textAlign: 'right',
    },
    refCopyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        maxWidth: '62%',
    },
    refText: {
        color: L.navyHeader,
        fontSize: 11,
        fontWeight: '800',
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    slipDownloadBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FEF3C7',
        borderWidth: 1,
        borderBottomWidth: 3.5,
        borderColor: '#F59E0B',
        height: 44,
        borderRadius: 14,
        marginBottom: 8,
    },
    slipDownloadBtnText: {
        color: '#0D1B3E',
        fontWeight: '900',
        fontSize: 12,
    },
    modalActionsCol: {
        gap: 8,
        marginBottom: 10,
    },
    pdfReceiptBtn: {
        backgroundColor: L.gold,
        height: 46,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        borderBottomWidth: 4,
        borderBottomColor: L.goldDk,
    },
    pdfReceiptBtnText: {
        color: '#0D1B3E',
        fontSize: 12.5,
        fontWeight: '900',
    },
    copyRefBtn: {
        backgroundColor: '#F1F5F9',
        height: 44,
        borderRadius: 14,
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: '#CBD5E1',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    copyRefBtnText: {
        color: L.navyHeader,
        fontSize: 12,
        fontWeight: '800',
    },
    whatsappSupportBtn: {
        backgroundColor: '#0D1B3E',
        borderColor: '#25D366',
        borderWidth: 1,
        borderBottomWidth: 3.5,
        height: 44,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    whatsappSupportBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '900',
    },
});
