import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    TextInput,
    ActivityIndicator,
    Modal,
    Share,
    Platform,
    StyleSheet,
    Image,
    Dimensions,
    Animated,
    RefreshControl
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { api } from '../../services/api';
import { supabase } from '../../services/supabase';
import { NETWORK_LOGOS_B64 } from '../../assets/images/networkLogosB64';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
    useNinSpotlightGuide,
    NinSpotlightGuideOverlay,
    NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

const RECHARGE_PIN_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#D4A017', '#F59E0B'],
        accentColor: '#D4A017',
        tag: 'STRICT BALANCE GUARD',
        title: 'Live Funded Wallet',
        desc: 'Every recharge PIN batch is checked against your real-time wallet balance before printing — zero accidental overdrafts or failed debits.',
    },
    {
        key: 'preview',
        icon: 'print',
        accent: ['#10B981', '#059669'],
        accentColor: '#10B981',
        tag: '4×10 A4 CUT-SHEET',
        title: 'Live 3D Print-Shop Preview',
        desc: 'See exactly how your branded recharge vouchers will print on A4 PDF sheets (40 cards/page), PNG images, or Bluetooth mini thermal printers.',
    },
    {
        key: 'network',
        icon: 'wifi',
        accent: ['#0284C7', '#0369A1'],
        accentColor: '#0284C7',
        tag: 'BIGISUB LIVE PINS',
        title: 'Pick Network, Size & Quantity',
        desc: 'Choose MTN, GLO, Airtel, or 9Mobile, pick denomination (₦100–₦1,000), set 1–50 cards, and enter your shop name to print instantly.',
        finishLabel: 'Start Printing',
    },
];

const { width: W } = Dimensions.get('window');
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

// Royal Navy & Liquid Gold Design System
const T = {
    navy: '#0A1633',
    navyMid: '#132652',
    navyDeep: '#060D21',
    gold: '#F5A623',
    goldBright: '#FCD34D',
    goldDk: '#C97B09',
    goldLight: '#FFFBEB',
    surface: '#F4F7FC',
    white: '#FFFFFF',
    text: '#0A1633',
    textSub: '#5A6B8C',
    border: '#E2E8F0',
    emerald: '#10B981',
    emeraldBg: '#ECFDF5',
    crimson: '#EF4444',
    crimsonBg: '#FEF2F2',
};

const NETWORK_LOGOS: Record<string, any> = {
    mtn: require('../../assets/images/mtn.png'),
    glo: require('../../assets/images/glo.png'),
    airtel: require('../../assets/images/airtel.png'),
    '9mobile': require('../../assets/images/9mobile.png'),
};

const NETWORK_THEMES: Record<
    string,
    {
        name: string;
        bg: string;
        bevel: string;
        grad: [string, string, string];
        dial: string;
        textOnBg: string;
    }
> = {
    mtn: {
        name: 'MTN',
        bg: '#FFCC00',
        bevel: '#CA8A04',
        grad: ['#1E293B', '#0F172A', '#422006'],
        dial: '*311*PIN#',
        textOnBg: '#0A1633',
    },
    glo: {
        name: 'GLO',
        bg: '#008751',
        bevel: '#065F46',
        grad: ['#064E3B', '#047857', '#022C22'],
        dial: '*311*PIN#',
        textOnBg: '#FFFFFF',
    },
    airtel: {
        name: 'Airtel',
        bg: '#E60000',
        bevel: '#991B1B',
        grad: ['#7F1D1D', '#B91C1C', '#450A0A'],
        dial: '*311*PIN#',
        textOnBg: '#FFFFFF',
    },
    '9mobile': {
        name: '9Mobile',
        bg: '#006837',
        bevel: '#14532D',
        grad: ['#14532D', '#15803D', '#052E16'],
        dial: '*311*PIN#',
        textOnBg: '#FFFFFF',
    },
};

const NETWORKS = [
    { id: 'mtn', name: 'MTN' },
    { id: 'glo', name: 'GLO' },
    { id: 'airtel', name: 'Airtel' },
    { id: '9mobile', name: '9Mobile' },
];

// Clean Authoritative Default Denominations (real IDs 1-4 matching backend)
const DEFAULT_DENOMS = [
    { id: 1, network: 1, networkName: 'mtn', size: '100', denomination: '₦100', price: 98.9 },
    { id: 2, network: 1, networkName: 'mtn', size: '200', denomination: '₦200', price: 197.8 },
    { id: 3, network: 1, networkName: 'mtn', size: '500', denomination: '₦500', price: 494.5 },
    { id: 4, network: 1, networkName: 'mtn', size: '1000', denomination: '₦1,000', price: 989 },
];

const QUICK_QUANTITIES = [1, 5, 10, 20, 40];

// Format voucher PIN in crisp Nigerian print-shop hyphenated groups (e.g. 17-digit: 7551-1749-5761-94851)
const formatVoucherPin = (raw: any): string => {
    const clean = String(raw || '').replace(/[^0-9A-Za-z]/g, '');
    if (!clean) return '----';
    if (clean.length === 17) {
        return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12)}`;
    }
    const parts = clean.match(/.{1,4}/g) || [clean];
    if (parts.length > 1 && parts[parts.length - 1].length === 1) {
        const last = parts.pop()!;
        parts[parts.length - 1] += last;
    }
    return parts.join('-');
};

// Format voucher timestamp cleanly: DD-MM-YY hh:mm am/pm (matches NetDivo A4 standard)
const formatVoucherDate = (dateInput?: any): string => {
    const d = dateInput ? new Date(dateInput) : new Date();
    const safe = isNaN(d.getTime()) ? new Date() : d;
    const dd = String(safe.getDate()).padStart(2, '0');
    const mm = String(safe.getMonth() + 1).padStart(2, '0');
    const yy = String(safe.getFullYear()).slice(-2);
    let hrs = safe.getHours();
    const ampm = hrs >= 12 ? 'pm' : 'am';
    hrs = hrs % 12 || 12;
    const hh = String(hrs).padStart(2, '0');
    const mins = String(safe.getMinutes()).padStart(2, '0');
    return `${dd}-${mm}-${yy} ${hh}:${mins} ${ampm}`;
};

const getShortBatchCode = (txRef?: string): string => {
    const clean = String(txRef || 'RCP01').replace(/[^A-Za-z0-9]/g, '');
    return clean.length > 6 ? clean.slice(-6) : clean;
};

const triggerHaptic = (style: 'light' | 'medium' | 'success' | 'warning' = 'light') => {
    if (Platform.OS === 'web') return;
    try {
        if (style === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else if (style === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        else if (style === 'medium') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (_) {}
};

export default function RechargePinScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const guide = useNinSpotlightGuide('@recharge_pin_spotlight_v1', RECHARGE_PIN_TOUR_STEPS);

    const [activeTab, setActiveTab] = useState<'buy' | 'history'>('buy');

    const [selectedNetwork, setSelectedNetwork] = useState<string>('mtn');
    const [allPlans, setAllPlans] = useState<any[]>([]);
    const [loadingPlans, setLoadingPlans] = useState<boolean>(true);
    const [selectedPlan, setSelectedPlan] = useState<any | null>(DEFAULT_DENOMS[0]);

    const [quantity, setQuantity] = useState<number>(1);
    const [nameOnCard, setNameOnCard] = useState<string>('');
    const [userEmail, setUserEmail] = useState<string>('');

    // Real-Time Wallet Security State (NEVER fake/hardcoded!)
    const [userBalance, setUserBalance] = useState<number>(0);
    const [loadingBalance, setLoadingBalance] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [accountActive, setAccountActive] = useState<boolean>(true);
    const [savedTransactionPin, setSavedTransactionPin] = useState<string | null>(null);

    const [purchasing, setPurchasing] = useState<boolean>(false);
    const [printLayout, setPrintLayout] = useState<'4col' | '3col'>('4col');
    const pendingIdemKeyRef = useRef<string>('');

    // Confirmation & 4-Digit PIN Modal State
    const [confirmModalVisible, setConfirmModalVisible] = useState<boolean>(false);
    const [enteredPin, setEnteredPin] = useState<string>('');
    const [pinError, setPinError] = useState<string>('');

    // History State
    const [historyList, setHistoryList] = useState<any[]>([]);
    const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

    // Alert Popup Modal
    const [alertModal, setAlertModal] = useState<{
        visible: boolean;
        title: string;
        message: string;
        type: 'success' | 'error' | 'warning';
        showFundAction?: boolean;
    }>({
        visible: false,
        title: '',
        message: '',
        type: 'warning',
        showFundAction: false,
    });

    // Success / Reprint Voucher Modal
    const [successModal, setSuccessModal] = useState<{
        visible: boolean;
        txData: any | null;
    }>({
        visible: false,
        txData: null,
    });

    // Bluetooth Printer Modal
    const [btSearchingModal, setBtSearchingModal] = useState<{
        visible: boolean;
        title: string;
        message: string;
    }>({
        visible: false,
        title: '',
        message: '',
    });

    // Lightweight One-Shot Staggered Entrance Animations (Web-safe, zero infinite loops)
    const heroFade = useRef(new Animated.Value(0)).current;
    const heroSlide = useRef(new Animated.Value(16)).current;
    const cardScale = useRef(new Animated.Value(0.95)).current;
    const bodyFade = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(heroFade, {
                toValue: 1,
                duration: 380,
                useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.spring(heroSlide, {
                toValue: 0,
                tension: 65,
                friction: 10,
                useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.spring(cardScale, {
                toValue: 1,
                tension: 60,
                friction: 9,
                useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(bodyFade, {
                toValue: 1,
                duration: 460,
                useNativeDriver: USE_NATIVE_DRIVER,
            }),
        ]).start();
    }, []);

    const showAlert = (
        title: string,
        message: string,
        type: 'success' | 'error' | 'warning' = 'warning',
        showFundAction = false
    ) => {
        setAlertModal({ visible: true, title, message, type, showFundAction });
    };

    const fetchUserData = useCallback(async (silent = false) => {
        if (!silent) setLoadingBalance(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setUserBalance(0);
                setLoadingBalance(false);
                return;
            }
            if (user.email) setUserEmail(user.email);

            const { data: profile } = await supabase
                .from('profiles')
                .select('balance, full_name, email, status, is_banned, transaction_pin')
                .eq('id', user.id)
                .single();

            if (profile) {
                const liveBal = parseFloat(String(profile.balance ?? 0));
                setUserBalance(Number.isFinite(liveBal) ? liveBal : 0);
                setAccountActive(
                    profile.is_banned !== true &&
                    String(profile.status || 'active').toLowerCase() === 'active'
                );
                const pinStr = profile.transaction_pin ? String(profile.transaction_pin).trim() : null;
                setSavedTransactionPin(pinStr && pinStr.length === 4 ? pinStr : null);

                const resolvedEmail = profile.email || user.email || '';
                setUserEmail(resolvedEmail);
                setNameOnCard(prev => prev || profile.full_name || 'ABU MAFHAL VTU');
            }
        } catch (_) {
            setUserBalance(0);
        } finally {
            setLoadingBalance(false);
        }
    }, []);

    const isPlanMatchNetwork = (plan: any, netId: string) => {
        const netLower = netId.toLowerCase();
        const planNetName = (plan.networkName || plan.network_name || '').toLowerCase();
        if (planNetName === netLower) return true;
        if (netLower === 'mtn' && (plan.network === 1 || plan.network === '1')) return true;
        if (netLower === 'glo' && (plan.network === 2 || plan.network === '2')) return true;
        if (netLower === 'airtel' && (plan.network === 3 || plan.network === '3')) return true;
        if (netLower === '9mobile' && (plan.network === 4 || plan.network === '4')) return true;
        return false;
    };

    const loadRechargePlans = useCallback(async () => {
        setLoadingPlans(true);
        try {
            const plans = await api.rechargePin.getPlans();
            const safePlans = Array.isArray(plans) && plans.length > 0 ? plans : DEFAULT_DENOMS;
            setAllPlans(safePlans);
            const mtnPlans = safePlans.filter((p: any) => isPlanMatchNetwork(p, 'mtn'));
            setSelectedPlan(mtnPlans.length > 0 ? mtnPlans[0] : safePlans[0]);
        } catch (_) {
            setAllPlans(DEFAULT_DENOMS);
            setSelectedPlan(DEFAULT_DENOMS[0]);
        } finally {
            setLoadingPlans(false);
        }
    }, []);

    const loadHistory = useCallback(async () => {
        setLoadingHistory(true);
        try {
            const history = await api.rechargePin.getHistory();
            setHistoryList(Array.isArray(history) ? history : []);
        } catch (_) {
        } finally {
            setLoadingHistory(false);
        }
    }, []);

    useEffect(() => {
        fetchUserData();
        loadRechargePlans();
        loadHistory();
    }, [fetchUserData, loadRechargePlans, loadHistory]);

    // Auto-refresh live balance whenever user returns from Fund Wallet screen
    useFocusEffect(
        useCallback(() => {
            fetchUserData(true);
        }, [fetchUserData])
    );

    const onRefresh = async () => {
        setRefreshing(true);
        await Promise.all([fetchUserData(true), loadRechargePlans(), loadHistory()]);
        setRefreshing(false);
    };

    const matchedPlans = allPlans.filter((p: any) => isPlanMatchNetwork(p, selectedNetwork));
    const activePlansToDisplay = matchedPlans.length > 0 ? matchedPlans : DEFAULT_DENOMS;
    const netTheme = NETWORK_THEMES[selectedNetwork] || NETWORK_THEMES.mtn;

    const handleSelectNetwork = (netId: string) => {
        triggerHaptic('light');
        setSelectedNetwork(netId);
        const filtered = allPlans.filter((p: any) => isPlanMatchNetwork(p, netId));
        if (filtered.length > 0) {
            setSelectedPlan(filtered[0]);
        } else {
            setSelectedPlan(null);
        }
    };

    const updateQuantity = (nextQty: number) => {
        const clamped = Math.max(1, Math.min(50, Math.floor(nextQty)));
        triggerHaptic('light');
        setQuantity(clamped);
    };

    // Strict Pricing & Balance Calculations
    const qtyNumber = Math.max(1, Math.min(50, Math.floor(quantity)));
    const faceValueNum = selectedPlan ? parseFloat(String(selectedPlan.size || '100')) : 100;
    const unitPrice = selectedPlan
        ? Number(selectedPlan.price || selectedPlan.regularPrice || faceValueNum)
        : 98.9;
    const totalFaceValue = faceValueNum * qtyNumber;
    const totalCost = Math.round(unitPrice * qtyNumber * 100) / 100;
    const totalSavings = Math.max(0, Math.round((totalFaceValue - totalCost) * 100) / 100);

    // 🛡️ STRICT ZERO-BYPASS BALANCE GATE
    const hasEnoughBalance =
        !loadingBalance &&
        accountActive &&
        Boolean(selectedPlan) &&
        Number.isFinite(userBalance) &&
        userBalance > 0 &&
        totalCost > 0 &&
        userBalance >= totalCost;

    const shortfall = Math.max(0, Math.round((totalCost - userBalance) * 100) / 100);
    const balanceAfterOrder = Math.max(0, Math.round((userBalance - totalCost) * 100) / 100);

    // Step 1 of Checkout: Open Confirmation Sheet (NEVER opens if balance < totalCost!)
    const handleOpenConfirm = () => {
        if (!accountActive) {
            triggerHaptic('warning');
            showAlert(
                'Account Restricted 🔒',
                'Your account is currently suspended or restricted. Please contact support.',
                'error'
            );
            return;
        }
        if (!selectedPlan) {
            triggerHaptic('warning');
            showAlert(
                'Plan Unavailable ⚠️',
                `No active recharge card plans are currently available for ${netTheme.name}. Please choose another network.`,
                'warning'
            );
            return;
        }
        if (loadingBalance) return;

        if (userBalance <= 0 || userBalance < totalCost) {
            triggerHaptic('warning');
            showAlert(
                'Insufficient Wallet Balance 🔒',
                `You need ₦${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })} to print ${qtyNumber}× ${netTheme.name} ${selectedPlan.denomination || `₦${selectedPlan.size}`}, but your live balance is ₦${userBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}.\n\nFund ₦${shortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })} more to continue.`,
                'warning',
                true
            );
            return;
        }

        triggerHaptic('medium');
        pendingIdemKeyRef.current = `RCP${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        setEnteredPin('');
        setPinError('');
        setConfirmModalVisible(true);
    };

    // Step 2 of Checkout: Live Server Re-Verification + PIN Check + Authoritative Purchase
    const handleConfirmPurchase = async () => {
        if (purchasing || !selectedPlan) return;

        // Verify 4-digit Transaction PIN if configured on user profile
        if (savedTransactionPin) {
            if (enteredPin.trim().length !== 4) {
                setPinError('Please enter your 4-digit Transaction PIN.');
                triggerHaptic('warning');
                return;
            }
            if (enteredPin.trim() !== savedTransactionPin) {
                setPinError('Incorrect Transaction PIN. Please try again.');
                triggerHaptic('warning');
                return;
            }
        }

        setPurchasing(true);
        setPinError('');

        try {
            // 🛡️ Live server-side balance re-check right before calling purchase endpoint
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setConfirmModalVisible(false);
                showAlert('Session Expired', 'Please sign in again to continue.', 'error');
                return;
            }

            const { data: freshProfile } = await supabase
                .from('profiles')
                .select('balance, status, is_banned')
                .eq('id', user.id)
                .single();

            const liveBalance = parseFloat(String(freshProfile?.balance ?? 0));
            const liveActive =
                freshProfile?.is_banned !== true &&
                String(freshProfile?.status || 'active').toLowerCase() === 'active';

            setUserBalance(Number.isFinite(liveBalance) ? liveBalance : 0);
            setAccountActive(liveActive);

            if (!liveActive) {
                setConfirmModalVisible(false);
                showAlert('Account Restricted 🔒', 'Your account is not active for transactions.', 'error');
                return;
            }

            if (!Number.isFinite(liveBalance) || liveBalance <= 0 || liveBalance < totalCost) {
                setConfirmModalVisible(false);
                const liveShortfall = Math.max(0, Math.round((totalCost - Math.max(0, liveBalance)) * 100) / 100);
                showAlert(
                    'Insufficient Wallet Balance 🔒',
                    `Your live wallet balance (₦${Math.max(0, liveBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}) cannot cover ₦${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}. Please fund ₦${liveShortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })} more to proceed.`,
                    'warning',
                    true
                );
                return;
            }

            // Execute authoritative server purchase with unique idempotencyKey (prevents accidental double-buy!)
            const res = await api.rechargePin.purchase({
                planId: selectedPlan.id,
                quantity: qtyNumber,
                businessName: nameOnCard.trim() || 'ABU MAFHAL VTU',
                idempotencyKey: pendingIdemKeyRef.current || undefined,
            });

            if (typeof res?.newBalance === 'number' && Number.isFinite(res.newBalance)) {
                setUserBalance(res.newBalance);
            } else {
                await fetchUserData(true);
            }

            triggerHaptic('success');
            setConfirmModalVisible(false);
            setEnteredPin('');
            setSuccessModal({
                visible: true,
                txData: {
                    ...res,
                    denomination: res.denomination || selectedPlan.denomination || `₦${selectedPlan.size || '100'}`,
                    network: (res.network || selectedNetwork || 'MTN').toUpperCase(),
                    nameOnCard: nameOnCard.trim() || 'ABU MAFHAL VTU',
                },
            });
            loadHistory();
        } catch (e: any) {
            setConfirmModalVisible(false);
            await fetchUserData(true);
            triggerHaptic('warning');
            const errMsg = e?.message || 'Could not complete recharge PIN purchase. Please try again.';
            const isBalanceErr = errMsg.toLowerCase().includes('insufficient');
            showAlert(
                isBalanceErr ? 'Insufficient Wallet Balance 🔒' : 'Transaction Notice',
                errMsg,
                isBalanceErr ? 'warning' : 'error',
                isBalanceErr
            );
        } finally {
            setPurchasing(false);
        }
    };

    const copyPinToClipboard = async (pinText: string) => {
        await Clipboard.setStringAsync(pinText);
        triggerHaptic('success');
        showAlert('Copied ✅', 'Recharge PIN copied to clipboard!', 'success');
    };

    const safeParsePins = (item: any): any[] => {
        if (!item) return [];
        const raw = item.pins;
        if (!raw) return [];
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string') {
            try {
                const p = JSON.parse(raw);
                return Array.isArray(p) ? p : [];
            } catch {
                return [];
            }
        }
        return [];
    };

    const handleCopyAllPins = async (customTxData?: any) => {
        const tx = customTxData || successModal.txData;
        const pins = safeParsePins(tx);
        if (pins.length === 0) return;

        const netName = (tx.network || selectedNetwork || 'MTN').toUpperCase();
        const denom = tx.denomination || '₦100';
        const formatted = pins
            .map(
                (p: any, idx: number) =>
                    `${idx + 1}. ${netName} ${denom} | PIN: ${p.pin} | S/N: ${p.serial || idx + 1} | Dial: ${p.load_code || tx.load_code || tx.loadCode || '*311*PIN#'}`
            )
            .join('\n');

        await Clipboard.setStringAsync(formatted);
        triggerHaptic('success');
        showAlert('All PINs Copied ✅', `${pins.length} recharge card PIN(s) copied cleanly to clipboard.`, 'success');
    };

    // ─── BLUETOOTH MINI THERMAL PRINTER ─────────────────────────────────
    const handleBluetoothPrint = async (customTxData?: any) => {
        const tx = customTxData || successModal.txData;
        if (!tx) return;
        const pins = safeParsePins(tx);
        if (pins.length === 0) {
            showAlert('No PINs', 'No PIN data found to print.', 'error');
            return;
        }

        if (Platform.OS !== 'web' || typeof (navigator as any).bluetooth === 'undefined') {
            showAlert(
                'Not Supported ⚠️',
                'Bluetooth printing is available on Chrome/Edge on Android or Desktop with Web Bluetooth enabled.',
                'warning'
            );
            return;
        }

        try {
            setBtSearchingModal({
                visible: true,
                title: 'Bluetooth Scanner',
                message: 'Auto-detecting active mini printer...',
            });
            const bt = (navigator as any).bluetooth;
            let device: any = null;

            if (typeof bt.getDevices === 'function') {
                try {
                    const pairedDevices = await bt.getDevices();
                    if (pairedDevices && pairedDevices.length > 0) {
                        for (const dev of pairedDevices) {
                            if (dev.gatt) {
                                try {
                                    setBtSearchingModal({
                                        visible: true,
                                        title: 'Connecting Printer',
                                        message: `Connecting to ${dev.name || 'mini printer'}...`,
                                    });
                                    if (!dev.gatt.connected) {
                                        await dev.gatt.connect();
                                    }
                                    device = dev;
                                    break;
                                } catch (_) {}
                            }
                        }
                    }
                } catch (_) {}
            }

            if (!device) {
                setBtSearchingModal({
                    visible: true,
                    title: 'Select Printer',
                    message: 'Please choose your mini Bluetooth printer...',
                });
                device = await bt.requestDevice({
                    filters: [
                        { services: ['000018f0-0000-1000-8000-00805f9b34fb'] },
                        { services: ['0000ff00-0000-1000-8000-00805f9b34fb'] },
                        { services: ['e7810a71-73ae-499d-8c15-faa9aef0c3f2'] },
                    ],
                    optionalServices: [
                        '000018f0-0000-1000-8000-00805f9b34fb',
                        '0000ff00-0000-1000-8000-00805f9b34fb',
                        'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
                        '49535343-fe7d-4ae5-8fa9-9fafd205e455',
                    ],
                });
            }

            const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
            let characteristic: any = null;
            const serviceUUIDs = [
                '000018f0-0000-1000-8000-00805f9b34fb',
                '0000ff00-0000-1000-8000-00805f9b34fb',
                'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
                '49535343-fe7d-4ae5-8fa9-9fafd205e455',
            ];
            const charUUIDs = [
                '00002af1-0000-1000-8000-00805f9b34fb',
                '0000ff02-0000-1000-8000-00805f9b34fb',
                'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
                '49535343-8841-43f4-a8d4-ecbe34729bb3',
            ];
            for (const svcId of serviceUUIDs) {
                try {
                    const svc = await server.getPrimaryService(svcId);
                    for (const chId of charUUIDs) {
                        try {
                            characteristic = await svc.getCharacteristic(chId);
                            break;
                        } catch {}
                    }
                    if (!characteristic) {
                        const chars = await svc.getCharacteristics();
                        for (const ch of chars) {
                            if (ch.properties.write || ch.properties.writeWithoutResponse) {
                                characteristic = ch;
                                break;
                            }
                        }
                    }
                    if (characteristic) break;
                } catch {}
            }

            if (!characteristic) {
                setBtSearchingModal({ visible: false, title: '', message: '' });
                showAlert(
                    'Printer Error ❌',
                    'Could not find a writable characteristic on this printer. Try a different Bluetooth printer.',
                    'error'
                );
                return;
            }

            const enc = new TextEncoder();
            const ESC = 0x1b;
            const GS = 0x1d;
            const LF = 0x0a;
            const initCmd = new Uint8Array([ESC, 0x40]);
            const centerCmd = new Uint8Array([ESC, 0x61, 0x01]);
            const leftCmd = new Uint8Array([ESC, 0x61, 0x00]);
            const boldOn = new Uint8Array([ESC, 0x45, 0x01]);
            const boldOff = new Uint8Array([ESC, 0x45, 0x00]);
            const dblHeight = new Uint8Array([ESC, 0x21, 0x10]);
            const normalSize = new Uint8Array([ESC, 0x21, 0x00]);
            const cutCmd = new Uint8Array([GS, 0x56, 0x41, 0x10]);

            const writeLine = async (text: string, cmd?: Uint8Array) => {
                if (cmd) await characteristic.writeValue(cmd);
                await characteristic.writeValue(enc.encode(text + '\n'));
            };

            const netName = (tx.network || selectedNetwork || 'MTN').toUpperCase();
            const denom = tx.denomination || '₦100';
            const bName = (
                tx.nameOnCard ||
                tx.business_name ||
                tx.businessName ||
                nameOnCard ||
                'ABU MAFHAL VTU'
            ).trim();
            const txRef = tx.transaction_id || tx.transactionId || 'RCP' + Date.now().toString(36).toUpperCase();
            const shortIdx = getShortBatchCode(txRef);
            const dateStr = formatVoucherDate(tx.created_at);

            await characteristic.writeValue(initCmd);
            await characteristic.writeValue(centerCmd);
            await writeLine('================================');
            await characteristic.writeValue(boldOn);
            await characteristic.writeValue(dblHeight);
            await writeLine(bName.length > 20 ? bName.slice(0, 18) + '..' : bName);
            await characteristic.writeValue(normalSize);
            await characteristic.writeValue(boldOff);
            await writeLine(`${netName} ${denom} RECHARGE CARDS`);
            await writeLine('================================');
            await characteristic.writeValue(leftCmd);

            for (let i = 0; i < pins.length; i++) {
                const p = pins[i];
                const formattedPin = formatVoucherPin(p.pin);
                const dialCode = p.load_code || tx.load_code || tx.loadCode || '*311*PIN#';

                await characteristic.writeValue(centerCmd);
                await characteristic.writeValue(boldOn);
                await writeLine(`${denom} | Index: ${shortIdx}-${i + 1}`);
                await characteristic.writeValue(boldOff);
                await characteristic.writeValue(leftCmd);
                await characteristic.writeValue(boldOn);
                await writeLine('PIN:  ' + formattedPin);
                await characteristic.writeValue(boldOff);
                await writeLine('S/N:  ' + (p.serial || i + 1));
                await writeLine('Date: ' + dateStr);
                await writeLine(`Dial ${dialCode} Send | Care: 300`);
                await writeLine('--------------------------------');
            }

            await characteristic.writeValue(centerCmd);
            await writeLine('Generated by ABU MAFHAL VTU');
            await writeLine('Keep receipt safe!');
            await characteristic.writeValue(new Uint8Array([LF, LF, LF]));
            await characteristic.writeValue(cutCmd);

            setBtSearchingModal({ visible: false, title: '', message: '' });
            showAlert(
                'Printed! ✅',
                `${pins.length} recharge card(s) sent to ${device.name || 'Bluetooth Printer'} successfully!`,
                'success'
            );
        } catch (err: any) {
            setBtSearchingModal({ visible: false, title: '', message: '' });
            if (err?.name === 'NotFoundError') {
                showAlert('Cancelled', 'No printer was selected.', 'warning');
            } else {
                showAlert(
                    'Bluetooth Error ❌',
                    err?.message || 'Could not connect to printer. Make sure it is turned on.',
                    'error'
                );
            }
        }
    };

    // ─── SAVE AS HD PNG CUT-SHEET (EXACT 4×10 NETDIVO / 3×8 LARGE STANDARD) ───────
    const handleSaveAsPNG = (customTxData?: any) => {
        const tx = customTxData || successModal.txData;
        if (!tx) return;
        const pins = safeParsePins(tx);
        if (pins.length === 0) {
            showAlert('No PINs', 'No PIN data to save.', 'error');
            return;
        }

        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            const netKey = (tx.network || selectedNetwork || 'mtn').toLowerCase();
            const netBg = (NETWORK_THEMES[netKey] || NETWORK_THEMES.mtn).bg;
            const netName = (tx.network || selectedNetwork || 'MTN').toUpperCase();
            const bName = (
                tx.nameOnCard ||
                tx.business_name ||
                tx.businessName ||
                nameOnCard ||
                'ABU MAFHAL VTU'
            ).trim();
            const denom = tx.denomination || '₦100';
            const dateStr = formatVoucherDate(tx.created_at);
            const txRef = tx.transaction_id || tx.transactionId || 'RCP' + Date.now().toString(36).toUpperCase();
            const shortIdx = getShortBatchCode(txRef);

            const is4Col = printLayout === '4col';
            const COLS = is4Col ? 4 : 3;
            const CW = is4Col ? 310 : 390;
            const CH = is4Col ? 152 : 178;
            const PAD = 20;
            const rows = Math.ceil(pins.length / COLS);
            const canvasW = COLS * CW + PAD * 2;
            const canvasH = rows * CH + PAD * 2;

            const drawAllCards = (logoImg: HTMLImageElement | null) => {
                const canvas = document.createElement('canvas');
                canvas.width = canvasW;
                canvas.height = canvasH;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                // Pure white crisp printable sheet background
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvasW, canvasH);

                pins.forEach((p: any, idx: number) => {
                    const col = idx % COLS;
                    const row = Math.floor(idx / COLS);
                    const X = PAD + col * CW;
                    const Y = PAD + row * CH;
                    const formattedPin = formatVoucherPin(p.pin);
                    const dialCode = p.load_code || tx.load_code || tx.loadCode || '*311*PIN#';

                    // Crisp card white fill
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(X, Y, CW, CH);

                    // Dashed scissor-cut border around every card
                    ctx.save();
                    ctx.setLineDash([5, 3]);
                    ctx.strokeStyle = '#111827';
                    ctx.lineWidth = 1.4;
                    ctx.strokeRect(X + 0.7, Y + 0.7, CW - 1.4, CH - 1.4);
                    ctx.restore();

                    // Top-Right Official Network Logo Badge
                    const LBW = is4Col ? 44 : 52;
                    const LBH = is4Col ? 36 : 42;
                    const LBX = X + CW - LBW - 8;
                    const LBY = Y + 8;
                    ctx.fillStyle = netBg;
                    ctx.beginPath();
                    ctx.roundRect(LBX, LBY, LBW, LBH, 4);
                    ctx.fill();

                    if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
                        const mxW = LBW - 6;
                        const mxH = LBH - 6;
                        const ar = logoImg.naturalWidth / Math.max(logoImg.naturalHeight, 1);
                        let iw = mxW;
                        let ih = mxW / ar;
                        if (ih > mxH) {
                            ih = mxH;
                            iw = mxH * ar;
                        }
                        ctx.drawImage(logoImg, LBX + (LBW - iw) / 2, LBY + (LBH - ih) / 2, iw, ih);
                    } else {
                        ctx.fillStyle = netKey === 'mtn' ? '#000000' : '#ffffff';
                        ctx.font = 'bold 12px Arial Black, Arial';
                        ctx.textAlign = 'center';
                        ctx.fillText(netName, LBX + LBW / 2, LBY + LBH / 2 + 4);
                    }

                    // Centered Business Name & Denomination | Index (left of logo)
                    const headerCenterX = X + (CW - LBW - 10) / 2;
                    ctx.fillStyle = '#0f172a';
                    ctx.font = is4Col ? 'bold 13px Arial, sans-serif' : 'bold 15px Arial, sans-serif';
                    ctx.textAlign = 'center';
                    const cleanBiz = bName.length > 22 ? bName.slice(0, 20) + '..' : bName;
                    ctx.fillText(cleanBiz, headerCenterX, Y + (is4Col ? 22 : 25));

                    ctx.font = is4Col ? 'bold 13px Arial, sans-serif' : 'bold 15px Arial, sans-serif';
                    ctx.fillText(`${denom} | Index: ${shortIdx}-${idx + 1}`, headerCenterX, Y + (is4Col ? 40 : 46));

                    // HERO BOLD HYPHENATED PIN LINE
                    ctx.textAlign = 'left';
                    ctx.fillStyle = '#000000';
                    ctx.font = is4Col ? 'bold 13px Arial, sans-serif' : 'bold 15px Arial, sans-serif';
                    ctx.fillText('PIN:', X + 9, Y + (is4Col ? 68 : 78));

                    ctx.font = is4Col ? '900 17.5px "Segoe UI", Arial, sans-serif' : '900 21px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(formattedPin, X + (is4Col ? 44 : 52), Y + (is4Col ? 68 : 78));

                    // Serial Number & Date
                    ctx.fillStyle = '#111827';
                    ctx.font = is4Col ? 'bold 12px Arial, sans-serif' : 'bold 13.5px Arial, sans-serif';
                    ctx.fillText('S/N:', X + 9, Y + (is4Col ? 91 : 104));
                    ctx.font = is4Col ? '12px Arial, sans-serif' : '13.5px Arial, sans-serif';
                    ctx.fillStyle = '#334155';
                    ctx.fillText(String(p.serial || idx + 1), X + (is4Col ? 44 : 52), Y + (is4Col ? 91 : 104));

                    ctx.fillStyle = '#111827';
                    ctx.font = is4Col ? 'bold 12px Arial, sans-serif' : 'bold 13.5px Arial, sans-serif';
                    ctx.fillText('Date:', X + 9, Y + (is4Col ? 111 : 126));
                    ctx.font = is4Col ? '12px Arial, sans-serif' : '13.5px Arial, sans-serif';
                    ctx.fillStyle = '#334155';
                    ctx.fillText(dateStr, X + (is4Col ? 48 : 56), Y + (is4Col ? 111 : 126));

                    // Hairline Footer Divider
                    ctx.strokeStyle = '#cbd5e1';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(X + 8, Y + CH - (is4Col ? 26 : 30));
                    ctx.lineTo(X + CW - 8, Y + CH - (is4Col ? 26 : 30));
                    ctx.stroke();

                    // Centered Micro-Footer Instruction
                    ctx.fillStyle = '#000000';
                    ctx.font = is4Col ? 'bold 10.5px Arial, sans-serif' : 'bold 12px Arial, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(`Dial ${dialCode} Send | Customer care: 300`, X + CW / 2, Y + CH - (is4Col ? 10 : 12));
                    ctx.textAlign = 'left';
                });

                const dataUrl = canvas.toDataURL('image/png', 1.0);
                const link = document.createElement('a');
                link.href = dataUrl;
                link.download = `RechargeCards_${printLayout}_${txRef}.png`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                showAlert(
                    'HD Cut-Sheet Saved ✅',
                    `${pins.length} voucher card(s) downloaded in ${is4Col ? '4×10 A4 Pro (40/page)' : '3-Column Large'} PNG cut-sheet format!`,
                    'success'
                );
            };

            const b64Data = NETWORK_LOGOS_B64[netKey] || NETWORK_LOGOS_B64.mtn;
            if (typeof document !== 'undefined') {
                const img = document.createElement('img') as HTMLImageElement;
                img.onload = () => drawAllCards(img);
                img.onerror = () => drawAllCards(null);
                img.src = b64Data;
            } else {
                drawAllCards(null);
            }
        } else {
            const textToShare = pins
                .map(
                    (p: any, idx: number) =>
                        `Card #${idx + 1} (${tx.denomination || '₦100'})\nPIN: ${formatVoucherPin(p.pin)}\nS/N: ${p.serial || idx + 1}\nDial: ${p.load_code || tx.load_code || tx.loadCode || '*311*PIN#'}`
                )
                .join('\n\n');
            Share.share({ message: textToShare }).catch(() => {});
        }
    };

    // ─── SAVE AS A4 PDF CUT-SHEET (EXACT 4×10 = 40 CARDS/PAGE NETDIVO STANDARD!) ───
    const handleSaveAsPDF = (customTxData?: any) => {
        const tx = customTxData || successModal.txData;
        if (!tx) return;
        const pins = safeParsePins(tx);
        if (pins.length === 0) {
            showAlert('No PINs', 'No PIN data to save.', 'error');
            return;
        }

        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            const netKey = (tx.network || selectedNetwork || 'mtn').toLowerCase();
            const netBg = (NETWORK_THEMES[netKey] || NETWORK_THEMES.mtn).bg;
            const bName = (
                tx.nameOnCard ||
                tx.business_name ||
                tx.businessName ||
                nameOnCard ||
                'ABU MAFHAL VTU'
            ).trim();
            const denom = tx.denomination || '₦100';
            const txRef = tx.transaction_id || tx.transactionId || 'RCP' + Date.now().toString(36).toUpperCase();
            const shortIdx = getShortBatchCode(txRef);
            const dateStr = formatVoucherDate(tx.created_at);
            const logoB64 = NETWORK_LOGOS_B64[netKey] || NETWORK_LOGOS_B64.mtn;
            const is4Col = printLayout === '4col';
            const cleanBiz = bName.length > 22 ? bName.slice(0, 20) + '..' : bName;

            const cardsHtml = pins
                .map((p: any, idx: number) => {
                    const formattedPin = formatVoucherPin(p.pin);
                    const dialCode = p.load_code || tx.load_code || tx.loadCode || '*311*PIN#';
                    return `
<div class="card">
  <div class="c-top">
    <div class="c-head-text">
      <div class="c-biz">${cleanBiz}</div>
      <div class="c-idx">${denom} | Index: ${shortIdx}-${idx + 1}</div>
    </div>
    <div class="c-logo" style="background:${netBg};">
      <img src="${logoB64}" />
    </div>
  </div>
  <div class="c-pin-row"><span class="c-lbl">PIN:</span> <span class="c-pin">${formattedPin}</span></div>
  <div class="c-meta"><span class="c-lbl">S/N:</span> ${p.serial || idx + 1}</div>
  <div class="c-meta"><span class="c-lbl">Date:</span> ${dateStr}</div>
  <div class="c-foot">Dial ${dialCode} Send | Customer care: 300</div>
</div>`;
                })
                .join('');

            const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>RechargeCards_${printLayout}_${txRef}</title>
<style>
  @page { size: A4 portrait; margin: 4mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .grid {
    display: grid;
    grid-template-columns: ${is4Col ? 'repeat(4, 50mm)' : 'repeat(3, 66.5mm)'};
    justify-content: center;
    width: ${is4Col ? '200mm' : '199.5mm'};
    margin: 0 auto;
    border-top: 1px dashed #111;
    border-left: 1px dashed #111;
  }
  .card {
    width: ${is4Col ? '50mm' : '66.5mm'};
    height: ${is4Col ? '28.5mm' : '35.5mm'};
    background: #ffffff;
    border-right: 1px dashed #111;
    border-bottom: 1px dashed #111;
    padding: ${is4Col ? '1.3mm 1.5mm 1mm 1.5mm' : '1.8mm 2.2mm 1.4mm 2.2mm'};
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-inside: avoid;
    break-inside: avoid;
    overflow: hidden;
  }
  .c-top { display: flex; align-items: center; justify-content: space-between; gap: 1mm; }
  .c-head-text { flex: 1; text-align: center; line-height: 1.15; }
  .c-biz { font-size: ${is4Col ? '6.8pt' : '8.5pt'}; font-weight: 800; color: #000; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .c-idx { font-size: ${is4Col ? '6.6pt' : '8pt'}; font-weight: 800; color: #000; margin-top: 0.3mm; }
  .c-logo { width: ${is4Col ? '8.5mm' : '10.5mm'}; height: ${is4Col ? '6.8mm' : '8.4mm'}; border-radius: 1mm; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 0.5mm; }
  .c-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .c-pin-row { font-size: ${is4Col ? '7.6pt' : '9.8pt'}; color: #000; white-space: nowrap; letter-spacing: -0.1px; margin-top: 0.4mm; }
  .c-lbl { font-weight: 700; font-size: ${is4Col ? '6.3pt' : '7.8pt'}; color: #111; }
  .c-pin { font-weight: 900; font-size: ${is4Col ? '8.2pt' : '10.6pt'}; color: #000; }
  .c-meta { font-size: ${is4Col ? '5.9pt' : '7.4pt'}; color: #222; line-height: 1.18; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .c-foot { border-top: 0.6px solid #bbb; padding-top: 0.6mm; margin-top: 0.5mm; text-align: center; font-size: ${is4Col ? '5.1pt' : '6.5pt'}; font-weight: 700; color: #000; white-space: nowrap; }
</style>
</head>
<body>
<div class="grid">${cardsHtml}</div>
</body>
</html>`;

            const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
            const blobUrl = URL.createObjectURL(blob);
            const iframe = document.createElement('iframe');
            iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:none;';
            document.body.appendChild(iframe);
            iframe.src = blobUrl;
            iframe.onload = () => {
                try {
                    iframe.contentWindow?.focus();
                    iframe.contentWindow?.print();
                } catch (_) {}
                setTimeout(() => {
                    try {
                        document.body.removeChild(iframe);
                    } catch (_) {}
                    URL.revokeObjectURL(blobUrl);
                }, 3000);
            };
            showAlert(
                'A4 Cut-Sheet Ready ✅',
                `Print dialog is opening in ${is4Col ? '4×10 A4 Pro (40 cards/page)' : '3-Column Large (24 cards/page)'} layout. Choose "Save as PDF" or select your printer.`,
                'success'
            );
        } else {
            handleSaveAsPNG(customTxData);
        }
    };

    const previewBusinessName = (nameOnCard.trim() || 'ABU MAFHAL VTU').toUpperCase();

    return (
        <View style={s.screen}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* ── FLAGSHIP 3D MOTION NAVY & GOLD HEADER ── */}
            <NinFlagshipHeader
                title="Recharge PIN Studio"
                badge={loadingBalance ? 'SYNCING' : hasEnoughBalance ? 'READY' : 'LOW BAL'}
                badgeColor={hasEnoughBalance ? '#4ADE80' : '#FDE047'}
                icon="print"
                balance={userBalance}
                onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/dashboard'))}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(bottomY) => {
                    guide.headerBottomRef.current = bottomY;
                }}
                subBar={
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                        <View
                            style={[
                                s.balanceStatusChip,
                                hasEnoughBalance ? s.statusChipOk : s.statusChipLow,
                            ]}
                        >
                            <View
                                style={[
                                    s.statusDot,
                                    { backgroundColor: hasEnoughBalance ? '#34D399' : '#F87171' },
                                ]}
                            />
                            <Text
                                style={[
                                    s.statusChipTxt,
                                    { color: hasEnoughBalance ? '#A7F3D0' : '#FECACA' },
                                ]}
                            >
                                {loadingBalance
                                    ? 'Checking Balance...'
                                    : hasEnoughBalance
                                    ? 'Wallet Ready • A4 PDF & BT'
                                    : `Need ₦${shortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })} More`}
                            </Text>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <TouchableOpacity
                                onPress={() => fetchUserData(false)}
                                style={s.refreshMiniBtn}
                                activeOpacity={0.75}
                            >
                                <Ionicons name="refresh" size={14} color="#FDE047" />
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => router.push('/(app)/wallet' as any)}
                                style={s.headerFundPill}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="wallet-outline" size={13} color={T.navy} />
                                <Text style={s.headerFundTxt}>Fund</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                }
            />

            {/* ── 3D SEGMENTED TAB SWITCHER ── */}
            <View style={s.tabWrap}>
                <TouchableOpacity
                    onPress={() => {
                        triggerHaptic('light');
                        setActiveTab('buy');
                    }}
                    style={[s.tabBtn, activeTab === 'buy' && s.tabBtnActive]}
                    activeOpacity={0.85}
                >
                    <Ionicons
                        name="print"
                        size={15}
                        color={activeTab === 'buy' ? T.navy : T.textSub}
                    />
                    <Text style={[s.tabTxt, activeTab === 'buy' && s.tabTxtActive]}>
                        Buy & Print
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={() => {
                        triggerHaptic('light');
                        setActiveTab('history');
                        loadHistory();
                    }}
                    style={[s.tabBtn, activeTab === 'history' && s.tabBtnActive]}
                    activeOpacity={0.85}
                >
                    <Ionicons
                        name="albums"
                        size={15}
                        color={activeTab === 'history' ? T.navy : T.textSub}
                    />
                    <Text style={[s.tabTxt, activeTab === 'history' && s.tabTxtActive]}>
                        PIN Vault
                    </Text>
                    {historyList.length > 0 && (
                        <View style={s.tabCountBadge}>
                            <Text style={s.tabCountTxt}>{historyList.length}</Text>
                        </View>
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                contentContainerStyle={s.scrollContent}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.navy} />
                }
            >
                <View style={s.innerContainer}>
                    {activeTab === 'buy' ? (
                        <>
                            {/* ── STRICT INSUFFICIENT BALANCE GUARD BANNER ── */}
                            {!loadingBalance && !hasEnoughBalance && (
                                <Animated.View
                                    style={[
                                        s.guardBanner,
                                        { opacity: heroFade, transform: [{ translateY: heroSlide }] },
                                    ]}
                                >
                                    <View style={s.guardIconCircle}>
                                        <Ionicons name="lock-closed" size={18} color="#DC2626" />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.guardTitle}>
                                            {!accountActive
                                                ? 'Account Restricted'
                                                : userBalance <= 0
                                                ? 'Wallet Balance is ₦0.00'
                                                : `Need ₦${shortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })} More`}
                                        </Text>
                                        <Text style={s.guardSub}>
                                            {!accountActive
                                                ? 'Transactions are paused on this account. Contact support.'
                                                : 'Recharge PIN printing requires sufficient funded wallet balance before processing.'}
                                        </Text>
                                    </View>
                                    {accountActive && (
                                        <TouchableOpacity
                                            onPress={() => router.push('/(app)/wallet' as any)}
                                            style={s.guardFundBtn}
                                            activeOpacity={0.85}
                                        >
                                            <Text style={s.guardFundBtnTxt}>Fund Now</Text>
                                        </TouchableOpacity>
                                    )}
                                </Animated.View>
                            )}

                            {/* ── LIVE 3D INTERACTIVE PRINT-SPEC VOUCHER PREVIEW (4×10 A4 STANDARD) ── */}
                            <Animated.View
                                ref={guide.registerTarget('preview')}
                                onLayout={guide.registerLayoutY('preview')}
                                style={[
                                    s.previewWrap3D,
                                    { opacity: heroFade },
                                    guide.getSpotlightAnimStyle('preview'),
                                ]}
                            >
                                <LinearGradient
                                    colors={netTheme.grad}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.previewCard}
                                >
                                    <View style={s.previewGlowOrb1} />
                                    <View style={s.previewGlowOrb2} />

                                    {/* Studio Top Spec Ribbon */}
                                    <View style={s.previewTopRow}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <Ionicons name="grid-outline" size={12} color={T.goldBright} />
                                            <Text style={s.previewKicker}>4×10 A4 CUT-SHEET PREVIEW (40/PAGE)</Text>
                                        </View>
                                        <View style={s.previewQtyPill}>
                                            <Text style={s.previewQtyTxt}>
                                                ×{qtyNumber} {qtyNumber === 1 ? 'CARD' : 'CARDS'}
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Authentic Crisp Print-Shop Card Inside 3D Showcase */}
                                    <View style={s.livePaperVoucher}>
                                        <View style={s.lpvTopRow}>
                                            <View style={{ flex: 1, alignItems: 'center', paddingRight: 6 }}>
                                                <Text style={s.lpvBizTxt} numberOfLines={1}>
                                                    {previewBusinessName}
                                                </Text>
                                                <Text style={s.lpvIdxTxt}>
                                                    {selectedPlan?.denomination || `₦${faceValueNum}`} | Index: AMS01-1
                                                </Text>
                                            </View>
                                            <View style={[s.lpvLogoBox, { backgroundColor: netTheme.bg }]}>
                                                <Image
                                                    source={NETWORK_LOGOS[selectedNetwork] || NETWORK_LOGOS.mtn}
                                                    style={{ width: 28, height: 22 }}
                                                    resizeMode="contain"
                                                />
                                            </View>
                                        </View>

                                        <View style={s.lpvPinRow}>
                                            <Text style={s.lpvLbl}>PIN: </Text>
                                            <Text style={s.lpvPinDigits}>7551-••••-••••-94851</Text>
                                        </View>
                                        <Text style={s.lpvMetaTxt}>
                                            <Text style={s.lpvLbl}>S/N: </Text>0000002647534177
                                        </Text>
                                        <Text style={s.lpvMetaTxt}>
                                            <Text style={s.lpvLbl}>Date: </Text>{formatVoucherDate()}
                                        </Text>
                                        <View style={s.lpvFooterLine}>
                                            <Text style={s.lpvFooterTxt}>
                                                Dial {netTheme.dial} Send | Customer care: 300
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Bottom Showcase Meta */}
                                    <View style={[s.previewFooterRow, { marginTop: 10 }]}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                            <Ionicons name="checkmark-circle" size={13} color="#34D399" />
                                            <Text style={s.previewDialTxt}>Scissor-Cut Dashed Borders • HD Print</Text>
                                        </View>
                                        {totalSavings > 0 && (
                                            <View style={s.previewSaveBadge}>
                                                <Text style={s.previewSaveTxt}>Save ₦{totalSavings.toFixed(1)}</Text>
                                            </View>
                                        )}
                                    </View>
                                </LinearGradient>
                            </Animated.View>

                            {/* ── STEP 1: 3D NETWORK SELECTOR ── */}
                            <Animated.View
                                ref={guide.registerTarget('network')}
                                onLayout={guide.registerLayoutY('network')}
                                style={[s.cardSection3D, guide.getSpotlightAnimStyle('network'), { opacity: bodyFade }]}
                            >
                                <View style={s.sectionHeadRow}>
                                    <View style={s.stepPill}>
                                        <Text style={s.stepPillTxt}>01</Text>
                                    </View>
                                    <Text style={s.sectionTitle}>Select Telecom Network</Text>
                                </View>

                                <View style={s.grid4Row}>
                                    {NETWORKS.map(net => {
                                        const isSelected = selectedNetwork === net.id;
                                        const nt = NETWORK_THEMES[net.id];
                                        return (
                                            <TouchableOpacity
                                                key={net.id}
                                                onPress={() => handleSelectNetwork(net.id)}
                                                activeOpacity={0.85}
                                                style={[
                                                    s.netCard3D,
                                                    isSelected && {
                                                        borderColor: T.gold,
                                                        borderBottomColor: nt.bevel,
                                                        backgroundColor: T.goldLight,
                                                        transform: [{ translateY: -2 }],
                                                    },
                                                ]}
                                            >
                                                {isSelected && (
                                                    <View style={s.checkBadge}>
                                                        <Ionicons name="checkmark" size={10} color={T.navy} />
                                                    </View>
                                                )}
                                                <View style={[s.netLogoBubble, { backgroundColor: nt.bg }]}>
                                                    <Image
                                                        source={NETWORK_LOGOS[net.id]}
                                                        style={{ width: 24, height: 24 }}
                                                        resizeMode="contain"
                                                    />
                                                </View>
                                                <Text
                                                    style={[
                                                        s.netCardLabel,
                                                        isSelected && { color: T.navy, fontWeight: '900' },
                                                    ]}
                                                >
                                                    {net.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </Animated.View>

                            {/* ── STEP 2: 3D DENOMINATION SELECTOR ── */}
                            <Animated.View style={[s.cardSection3D, { opacity: bodyFade }]}>
                                <View style={s.sectionHeadRow}>
                                    <View style={s.stepPill}>
                                        <Text style={s.stepPillTxt}>02</Text>
                                    </View>
                                    <Text style={s.sectionTitle}>
                                        {netTheme.name} Voucher Denomination
                                    </Text>
                                    {loadingPlans && (
                                        <ActivityIndicator size="small" color={T.gold} style={{ marginLeft: 'auto' }} />
                                    )}
                                </View>

                                <View style={s.denomGrid}>
                                    {activePlansToDisplay.map((plan: any) => {
                                        const isSelected = selectedPlan?.id === plan.id;
                                        const sizeVal = parseFloat(String(plan.size || '100'));
                                        const unitVal = Number(plan.price || plan.regularPrice || sizeVal);
                                        const discountPct =
                                            sizeVal > 0 && unitVal < sizeVal
                                                ? (((sizeVal - unitVal) / sizeVal) * 100).toFixed(1)
                                                : null;

                                        return (
                                            <TouchableOpacity
                                                key={String(plan.id || plan.size)}
                                                onPress={() => {
                                                    triggerHaptic('light');
                                                    setSelectedPlan(plan);
                                                }}
                                                activeOpacity={0.85}
                                                style={[
                                                    s.denomCard3D,
                                                    isSelected && s.denomCard3DSelected,
                                                ]}
                                            >
                                                {isSelected && (
                                                    <View style={s.checkBadge}>
                                                        <Ionicons name="checkmark" size={10} color={T.navy} />
                                                    </View>
                                                )}

                                                <Text style={[s.denomBigVal, isSelected && { color: T.navy }]}>
                                                    {plan.denomination || `₦${sizeVal.toLocaleString()}`}
                                                </Text>
                                                <Text style={s.denomPriceSub}>
                                                    Pay ₦{unitVal.toLocaleString()}
                                                </Text>
                                                {discountPct && (
                                                    <View style={s.discountChip}>
                                                        <Text style={s.discountChipTxt}>-{discountPct}%</Text>
                                                    </View>
                                                )}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </Animated.View>

                            {/* ── STEP 3: QUANTITY STEPPER & BRANDING ── */}
                            <Animated.View style={[s.cardSection3D, { opacity: bodyFade }]}>
                                <View style={s.sectionHeadRow}>
                                    <View style={s.stepPill}>
                                        <Text style={s.stepPillTxt}>03</Text>
                                    </View>
                                    <Text style={s.sectionTitle}>Quantity & Voucher Branding</Text>
                                </View>

                                {/* Integer Quantity Stepper (1 - 50 strictly) */}
                                <View style={s.stepperContainer}>
                                    <View>
                                        <Text style={s.fieldLabel}>Number of PINs (1 – 50)</Text>
                                        <Text style={s.fieldHint}>Whole cards only</Text>
                                    </View>

                                    <View style={s.stepperControls}>
                                        <TouchableOpacity
                                            onPress={() => updateQuantity(qtyNumber - 1)}
                                            disabled={qtyNumber <= 1}
                                            style={[s.stepperBtn, qtyNumber <= 1 && { opacity: 0.4 }]}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="remove" size={16} color={T.navy} />
                                        </TouchableOpacity>

                                        <View style={s.stepperValBox}>
                                            <Text style={s.stepperValTxt}>{qtyNumber}</Text>
                                        </View>

                                        <TouchableOpacity
                                            onPress={() => updateQuantity(qtyNumber + 1)}
                                            disabled={qtyNumber >= 50}
                                            style={[s.stepperBtn, qtyNumber >= 50 && { opacity: 0.4 }]}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name="add" size={16} color={T.navy} />
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                {/* Quick Quantity Pills */}
                                <View style={s.quickQtyRow}>
                                    {QUICK_QUANTITIES.map(q => {
                                        const active = qtyNumber === q;
                                        return (
                                            <TouchableOpacity
                                                key={q}
                                                onPress={() => updateQuantity(q)}
                                                style={[s.quickQtyPill, active && s.quickQtyPillActive]}
                                                activeOpacity={0.8}
                                            >
                                                <Text style={[s.quickQtyTxt, active && s.quickQtyTxtActive]}>
                                                    {q}×
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                {/* Business Name Input */}
                                <Text style={[s.fieldLabel, { marginTop: 14, marginBottom: 6 }]}>
                                    Business / Shop Name on Voucher (Optional)
                                </Text>
                                <View style={s.inputBox3D}>
                                    <Ionicons name="storefront-outline" size={16} color={T.textSub} />
                                    <TextInput
                                        style={s.nameInput}
                                        value={nameOnCard}
                                        onChangeText={txt => setNameOnCard(txt.slice(0, 40))}
                                        placeholder="e.g. ABU MAFHAL ENTERPRISE"
                                        placeholderTextColor="#94A3B8"
                                        maxLength={40}
                                    />
                                    {nameOnCard.length > 0 && (
                                        <TouchableOpacity onPress={() => setNameOnCard('')}>
                                            <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                        </TouchableOpacity>
                                    )}
                                </View>

                                {/* Order Cost & Wallet Comparison Summary */}
                                <LinearGradient
                                    colors={[T.navy, T.navyMid]}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.checkoutSummaryBox}
                                >
                                    <View style={s.summaryRow}>
                                        <Text style={s.summaryLabel}>Order Breakdown</Text>
                                        <Text style={s.summaryVal}>
                                            {qtyNumber} × {selectedPlan?.denomination || `₦${faceValueNum}`} ({netTheme.name})
                                        </Text>
                                    </View>
                                    <View style={s.summaryDivider} />
                                    <View style={s.summaryRow}>
                                        <View>
                                            <Text style={s.summaryTotalLabel}>Total Payable</Text>
                                            <Text style={s.summaryWalletSub}>
                                                {hasEnoughBalance
                                                    ? `Balance after order: ₦${balanceAfterOrder.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                                                    : `Shortfall: ₦${shortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                                            </Text>
                                        </View>
                                        <Text style={s.summaryTotalAmount}>
                                            ₦{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </Text>
                                    </View>
                                </LinearGradient>

                                {/* 🛡️ STRICT BALANCE-LOCKED CHECKOUT CTA */}
                                {loadingBalance ? (
                                    <View style={[s.ctaBtn3D, s.ctaBtnLocked]}>
                                        <ActivityIndicator size="small" color="#94A3B8" />
                                        <Text style={s.ctaBtnLockedTxt}>Verifying Live Balance...</Text>
                                    </View>
                                ) : !hasEnoughBalance ? (
                                    <TouchableOpacity
                                        onPress={() => {
                                            if (accountActive) router.push('/(app)/wallet' as any);
                                            else handleOpenConfirm();
                                        }}
                                        activeOpacity={0.85}
                                        style={[s.ctaBtn3D, s.ctaBtnInsufficient]}
                                    >
                                        <Ionicons name="lock-closed" size={16} color="#FFFFFF" />
                                        <Text style={s.ctaBtnInsufficientTxt}>
                                            {!accountActive
                                                ? 'Account Restricted'
                                                : `Insufficient Balance • Fund ₦${shortfall.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                                        </Text>
                                        {accountActive && (
                                            <Ionicons name="arrow-forward" size={16} color={T.goldBright} />
                                        )}
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity
                                        onPress={handleOpenConfirm}
                                        disabled={purchasing}
                                        activeOpacity={0.88}
                                        style={[s.ctaBtn3D, s.ctaBtnReady, purchasing && { opacity: 0.7 }]}
                                    >
                                        <LinearGradient
                                            colors={[T.goldBright, T.gold, T.goldDk]}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 0 }}
                                            style={s.ctaGradFill}
                                        >
                                            {purchasing ? (
                                                <ActivityIndicator size="small" color={T.navy} />
                                            ) : (
                                                <>
                                                    <Ionicons name="print" size={18} color={T.navy} />
                                                    <Text style={s.ctaBtnReadyTxt}>
                                                        Generate & Print {qtyNumber} {qtyNumber === 1 ? 'PIN' : 'PINs'} • ₦{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                                    </Text>
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>
                                )}

                                {/* Refund Protection Trust Badge */}
                                <View style={s.trustFootRow}>
                                    <Ionicons name="shield-checkmark" size={13} color={T.emerald} />
                                    <Text style={s.trustFootTxt}>
                                        Atomic Wallet Protection • Instant 100% Auto-Refund only on verified debited failures
                                    </Text>
                                </View>
                            </Animated.View>
                        </>
                    ) : (
                        /* ── PIN VAULT (HISTORY TAB) ── */
                        <View style={s.cardSection3D}>
                            <View style={s.sectionHeadRow}>
                                <View style={s.stepPill}>
                                    <Ionicons name="albums" size={11} color={T.gold} />
                                </View>
                                <Text style={s.sectionTitle}>Saved Recharge PIN Vault</Text>
                                <TouchableOpacity
                                    onPress={loadHistory}
                                    style={s.historyRefreshBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons name="refresh" size={15} color={T.navy} />
                                </TouchableOpacity>
                            </View>

                            {loadingHistory ? (
                                <View style={{ padding: 30, alignItems: 'center' }}>
                                    <ActivityIndicator size="small" color={T.navy} />
                                    <Text style={{ marginTop: 10, fontSize: 12, color: T.textSub }}>
                                        Loading your PIN vault...
                                    </Text>
                                </View>
                            ) : historyList.length === 0 ? (
                                <View style={{ padding: 32, alignItems: 'center' }}>
                                    <View style={s.emptyVaultCircle}>
                                        <Ionicons name="receipt-outline" size={28} color="#94A3B8" />
                                    </View>
                                    <Text style={{ fontSize: 15, fontWeight: '800', color: T.navy, marginTop: 12 }}>
                                        Your PIN Vault is Empty
                                    </Text>
                                    <Text style={{ fontSize: 12, color: T.textSub, textAlign: 'center', marginTop: 4 }}>
                                        Every recharge card batch you print will be stored securely here for re-printing anytime.
                                    </Text>
                                </View>
                            ) : (
                                <View style={{ gap: 10 }}>
                                    {historyList.map((item: any, hIdx: number) => {
                                        if (!item) return null;
                                        const netKey = String(item.network || 'mtn').toLowerCase();
                                        const logoSrc = NETWORK_LOGOS[netKey] || NETWORK_LOGOS.mtn;
                                        const netBgColor = (NETWORK_THEMES[netKey] || NETWORK_THEMES.mtn).bg;
                                        const dateStr = item.created_at
                                            ? new Date(item.created_at).toLocaleDateString('en-GB', {
                                                  day: 'numeric',
                                                  month: 'short',
                                                  year: 'numeric',
                                              })
                                            : 'Recent';
                                        const parsedPins = safeParsePins(item);

                                        return (
                                            <View
                                                key={item.id || item.transaction_id || hIdx}
                                                style={[s.historyCard3D, { borderLeftColor: netBgColor }]}
                                            >
                                                <View style={[s.historyLogoBox, { backgroundColor: netBgColor }]}>
                                                    <Image source={logoSrc} style={{ width: 24, height: 24 }} resizeMode="contain" />
                                                </View>

                                                <View style={{ flex: 1, paddingHorizontal: 10 }}>
                                                    <Text style={{ fontSize: 13, fontWeight: '800', color: T.navy }}>
                                                        {String(item.network || 'MTN').toUpperCase()} {item.denomination || ''} ({item.quantity || parsedPins.length || 1}×)
                                                    </Text>
                                                    <Text style={{ fontSize: 10, color: T.textSub, marginTop: 2 }}>
                                                        REF: {String(item.transaction_id || 'N/A')} • {dateStr}
                                                    </Text>
                                                    {parsedPins.length > 0 && (
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}>
                                                            <Ionicons name="key-outline" size={10} color={T.goldDk} />
                                                            <Text style={{ fontSize: 10, color: T.goldDk, fontWeight: '800' }}>
                                                                {parsedPins.length} PIN{parsedPins.length > 1 ? 's' : ''} ready to print
                                                            </Text>
                                                        </View>
                                                    )}
                                                </View>

                                                <TouchableOpacity
                                                    onPress={() => {
                                                        triggerHaptic('light');
                                                        setSuccessModal({
                                                            visible: true,
                                                            txData: { ...item, pins: parsedPins },
                                                        });
                                                    }}
                                                    style={s.historyViewBtn}
                                                    activeOpacity={0.85}
                                                >
                                                    <Ionicons name="print-outline" size={13} color={T.navy} />
                                                    <Text style={s.historyViewBtnTxt}>Open</Text>
                                                </TouchableOpacity>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    )}
                </View>
            </ScrollView>

            {/* ── ORDER CONFIRMATION & 4-DIGIT TRANSACTION PIN MODAL ── */}
            <Modal
                transparent
                visible={confirmModalVisible}
                animationType="fade"
                onRequestClose={() => !purchasing && setConfirmModalVisible(false)}
            >
                <View style={s.modalOverlay}>
                    <View style={s.confirmCard}>
                        <LinearGradient
                            colors={[T.navyDeep, T.navyMid]}
                            style={s.confirmHeader}
                        >
                            <View style={s.confirmShieldIcon}>
                                <Ionicons name="shield-checkmark" size={22} color={T.goldBright} />
                            </View>
                            <Text style={s.confirmTitle}>Confirm Voucher Order</Text>
                            <Text style={s.confirmSub}>Review your order before debiting your wallet</Text>
                        </LinearGradient>

                        <View style={s.confirmBody}>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmRowLabel}>Network & Card</Text>
                                <Text style={s.confirmRowVal}>
                                    {netTheme.name} {selectedPlan?.denomination || `₦${faceValueNum}`}
                                </Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmRowLabel}>Quantity</Text>
                                <Text style={s.confirmRowVal}>{qtyNumber} {qtyNumber === 1 ? 'Card' : 'Cards'}</Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmRowLabel}>Name on Card</Text>
                                <Text style={s.confirmRowVal} numberOfLines={1}>{previewBusinessName}</Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmRowLabel}>Total Charge</Text>
                                <Text style={[s.confirmRowVal, { color: T.goldDk, fontSize: 15 }]}>
                                    ₦{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </Text>
                            </View>
                            <View style={[s.confirmRow, { borderBottomWidth: 0 }]}>
                                <Text style={s.confirmRowLabel}>Remaining Balance</Text>
                                <Text style={[s.confirmRowVal, { color: T.emerald }]}>
                                    ₦{balanceAfterOrder.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </Text>
                            </View>

                            {savedTransactionPin && (
                                <View style={s.pinEntryWrap}>
                                    <Text style={s.pinEntryLabel}>Enter 4-Digit Transaction PIN</Text>
                                    <TextInput
                                        style={s.pinEntryInput}
                                        value={enteredPin}
                                        onChangeText={t => {
                                            setPinError('');
                                            setEnteredPin(t.replace(/\D/g, '').slice(0, 4));
                                        }}
                                        keyboardType="number-pad"
                                        secureTextEntry
                                        maxLength={4}
                                        placeholder="• • • •"
                                        placeholderTextColor="#94A3B8"
                                        autoFocus
                                    />
                                    {pinError ? <Text style={s.pinErrorTxt}>{pinError}</Text> : null}
                                </View>
                            )}

                            <View style={s.confirmBtnRow}>
                                <TouchableOpacity
                                    onPress={() => setConfirmModalVisible(false)}
                                    disabled={purchasing}
                                    style={s.confirmCancelBtn}
                                    activeOpacity={0.8}
                                >
                                    <Text style={s.confirmCancelTxt}>Cancel</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={handleConfirmPurchase}
                                    disabled={purchasing}
                                    style={[s.confirmPayBtn, purchasing && { opacity: 0.7 }]}
                                    activeOpacity={0.85}
                                >
                                    {purchasing ? (
                                        <ActivityIndicator size="small" color={T.navy} />
                                    ) : (
                                        <Text style={s.confirmPayTxt}>Authorize & Print</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── INTERACTIVE ALERT MODAL ── */}
            <Modal
                transparent
                visible={alertModal.visible}
                animationType="fade"
                onRequestClose={() => setAlertModal(prev => ({ ...prev, visible: false }))}
            >
                <View style={s.modalOverlay}>
                    <View
                        style={[
                            s.alertModalCard,
                            {
                                borderColor:
                                    alertModal.type === 'success'
                                        ? '#22C55E'
                                        : alertModal.type === 'error'
                                        ? '#EF4444'
                                        : T.gold,
                            },
                        ]}
                    >
                        <View
                            style={[
                                s.alertDecorStripe,
                                {
                                    backgroundColor:
                                        alertModal.type === 'success'
                                            ? '#22C55E'
                                            : alertModal.type === 'error'
                                            ? '#EF4444'
                                            : T.gold,
                                },
                            ]}
                        />

                        <View
                            style={[
                                s.alertIconBox,
                                {
                                    backgroundColor:
                                        alertModal.type === 'success'
                                            ? '#DCFCE7'
                                            : alertModal.type === 'error'
                                            ? '#FEE2E2'
                                            : '#FEF3C7',
                                },
                            ]}
                        >
                            <Ionicons
                                name={
                                    alertModal.type === 'success'
                                        ? 'checkmark-circle'
                                        : alertModal.type === 'error'
                                        ? 'close-circle'
                                        : 'alert-circle'
                                }
                                size={36}
                                color={
                                    alertModal.type === 'success'
                                        ? '#16A34A'
                                        : alertModal.type === 'error'
                                        ? '#DC2626'
                                        : T.goldDk
                                }
                            />
                        </View>

                        <Text
                            style={[
                                s.alertTitleTxt,
                                {
                                    color:
                                        alertModal.type === 'success'
                                            ? '#15803D'
                                            : alertModal.type === 'error'
                                            ? '#B91C1C'
                                            : T.navy,
                                },
                            ]}
                        >
                            {alertModal.title}
                        </Text>

                        <Text style={s.alertMsgTxt}>{alertModal.message}</Text>

                        {alertModal.showFundAction && (
                            <TouchableOpacity
                                onPress={() => {
                                    setAlertModal(prev => ({ ...prev, visible: false }));
                                    router.push('/(app)/wallet' as any);
                                }}
                                style={s.alertFundBtn}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="wallet-outline" size={16} color={T.navy} />
                                <Text style={s.alertFundBtnTxt}>Fund Wallet Now</Text>
                            </TouchableOpacity>
                        )}

                        <TouchableOpacity
                            onPress={() => setAlertModal(prev => ({ ...prev, visible: false }))}
                            style={[
                                s.alertCloseBtn,
                                {
                                    backgroundColor:
                                        alertModal.type === 'success'
                                            ? '#16A34A'
                                            : alertModal.type === 'error'
                                            ? '#DC2626'
                                            : T.navy,
                                },
                            ]}
                            activeOpacity={0.85}
                        >
                            <Text style={s.alertCloseBtnTxt}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── BLUETOOTH PRINTER SCANNING MODAL ── */}
            <Modal
                transparent
                visible={btSearchingModal.visible}
                animationType="fade"
                onRequestClose={() => setBtSearchingModal(prev => ({ ...prev, visible: false }))}
            >
                <View style={s.modalOverlay}>
                    <View style={s.btSearchModalCard}>
                        <View style={s.btRadarCircle}>
                            <Ionicons name="bluetooth" size={32} color="#0284C7" />
                        </View>
                        <Text style={s.btSearchTitle}>{btSearchingModal.title || 'Bluetooth Scanner'}</Text>
                        <Text style={s.btSearchMsg}>{btSearchingModal.message || 'Connecting to printer...'}</Text>
                        <View style={{ marginVertical: 8 }}>
                            <ActivityIndicator size="small" color="#0284C7" />
                        </View>
                        <TouchableOpacity
                            onPress={() => setBtSearchingModal({ visible: false, title: '', message: '' })}
                            style={s.btCancelBtn}
                            activeOpacity={0.8}
                        >
                            <Text style={s.btCancelBtnTxt}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── GENERATED VOUCHER VAULT MODAL (COPY ALL / PNG / PDF / BT PRINT) ── */}
            <Modal
                visible={successModal.visible}
                transparent
                animationType="fade"
                onRequestClose={() => setSuccessModal({ visible: false, txData: null })}
            >
                <View style={s.resultModalOverlay}>
                    <View style={s.resultModalCard}>
                        <View style={s.resultHeaderBar}>
                            <View>
                                <Text style={s.resultHeaderTitle}>Generated Recharge Vouchers</Text>
                                <Text style={s.resultHeaderSub}>
                                    {safeParsePins(successModal.txData).length} Card(s) • {(successModal.txData?.network || selectedNetwork || 'MTN').toUpperCase()} {successModal.txData?.denomination || ''}
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => setSuccessModal({ visible: false, txData: null })}
                                style={s.resultCloseIcon}
                            >
                                <Ionicons name="close" size={18} color={T.navy} />
                            </TouchableOpacity>
                        </View>

                        {/* Print Size Switcher: 4-Col A4 Pro (40/Page) vs 3-Col Large (24/Page) */}
                        <View style={s.layoutSwitchRow}>
                            <TouchableOpacity
                                onPress={() => setPrintLayout('4col')}
                                style={[s.layoutPillBtn, printLayout === '4col' && s.layoutPillBtnActive]}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="grid" size={12} color={printLayout === '4col' ? T.navy : T.textSub} />
                                <Text style={[s.layoutPillTxt, printLayout === '4col' && s.layoutPillTxtActive]}>
                                    4×10 A4 Pro (40/Page)
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setPrintLayout('3col')}
                                style={[s.layoutPillBtn, printLayout === '3col' && s.layoutPillBtnActive]}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="apps-outline" size={12} color={printLayout === '3col' ? T.navy : T.textSub} />
                                <Text style={[s.layoutPillTxt, printLayout === '3col' && s.layoutPillTxtActive]}>
                                    3-Col Large (24/Page)
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View style={s.resultTopBtnRow}>
                            <TouchableOpacity onPress={() => handleCopyAllPins()} style={s.copyAllBtn} activeOpacity={0.85}>
                                <Ionicons name="copy-outline" size={13} color="#FFFFFF" />
                                <Text style={s.copyAllBtnTxt}>Copy All</Text>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handleSaveAsPNG()} style={s.downloadPngBtn} activeOpacity={0.85}>
                                <Ionicons name="image-outline" size={13} color={T.navy} />
                                <Text style={s.downloadPngBtnTxt}>PNG Sheet</Text>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handleSaveAsPDF()} style={s.downloadPdfBtn} activeOpacity={0.85}>
                                <Ionicons name="document-text-outline" size={13} color={T.navy} />
                                <Text style={s.downloadPdfBtnTxt}>A4 PDF</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => handleBluetoothPrint()}
                                style={[s.downloadPdfBtn, { backgroundColor: '#E0F2FE', borderColor: '#0284C7' }]}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="bluetooth-outline" size={13} color="#0284C7" />
                                <Text style={[s.downloadPdfBtnTxt, { color: '#0284C7' }]}>BT</Text>
                            </TouchableOpacity>
                        </View>

                        <ScrollView contentContainerStyle={s.voucherCardsGrid} style={{ maxHeight: 420 }}>
                            {safeParsePins(successModal.txData).map((pinObj: any, idx: number) => {
                                const netKey = (successModal.txData?.network || selectedNetwork || 'mtn').toLowerCase();
                                const netLogo = NETWORK_LOGOS[netKey] || NETWORK_LOGOS.mtn;
                                const netBg = (NETWORK_THEMES[netKey] || NETWORK_THEMES.mtn).bg;
                                const txRef = successModal.txData?.transaction_id || successModal.txData?.transactionId || 'RCP01';
                                const shortIdx = getShortBatchCode(txRef);
                                const bizLabel =
                                    successModal.txData?.nameOnCard ||
                                    successModal.txData?.business_name ||
                                    successModal.txData?.businessName ||
                                    'ABU MAFHAL VTU';
                                const dialCode =
                                    pinObj.load_code ||
                                    successModal.txData?.load_code ||
                                    successModal.txData?.loadCode ||
                                    '*311*PIN#';

                                return (
                                    <View key={idx} style={s.printedVoucherCard}>
                                        <View style={s.vTopNetRow}>
                                            <View style={{ flex: 1, alignItems: 'center', paddingRight: 4 }}>
                                                <Text style={s.vNameTxt} numberOfLines={1}>
                                                    {bizLabel}
                                                </Text>
                                                <Text style={s.vIdxTxt} numberOfLines={1}>
                                                    {successModal.txData?.denomination || '₦100'} | Index: {shortIdx}-{idx + 1}
                                                </Text>
                                            </View>

                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                <View style={[s.vLogoBox, { backgroundColor: netBg }]}>
                                                    <Image source={netLogo} style={s.vLogoImg} resizeMode="contain" />
                                                </View>
                                                <TouchableOpacity
                                                    onPress={() => copyPinToClipboard(String(pinObj.pin || ''))}
                                                    style={s.vCopyIconBtn}
                                                >
                                                    <Ionicons name="copy-outline" size={12} color="#334155" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>

                                        <View style={{ marginTop: 4 }}>
                                            <Text style={s.vPinTxt} numberOfLines={1}>
                                                <Text style={s.vLblTxt}>PIN: </Text>
                                                {formatVoucherPin(pinObj.pin)}
                                            </Text>
                                            <Text style={s.vMetaTxt} numberOfLines={1}>
                                                <Text style={s.vLblTxt}>S/N: </Text>{pinObj.serial || idx + 1}
                                            </Text>
                                            <Text style={s.vMetaTxt} numberOfLines={1}>
                                                <Text style={s.vLblTxt}>Date: </Text>{formatVoucherDate(successModal.txData?.created_at)}
                                            </Text>
                                        </View>

                                        <View style={s.vFootHairline}>
                                            <Text style={s.vDialTxt} numberOfLines={1}>
                                                Dial {dialCode} Send | Customer care: 300
                                            </Text>
                                        </View>
                                    </View>
                                );
                            })}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Luminous 3D Frosted Light-Glass Spotlight Guide */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: T.surface,
    },
    heroHeader: {
        paddingHorizontal: 14,
        paddingTop: 10,
        paddingBottom: 14,
        borderBottomLeftRadius: 22,
        borderBottomRightRadius: 22,
        borderBottomWidth: 2,
        borderBottomColor: 'rgba(245, 166, 35, 0.35)',
    },
    headerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 12,
    },
    backBtn3D: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: T.white,
        letterSpacing: 0.2,
    },
    headerSub: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.68)',
        marginTop: 1,
    },
    headerFundPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.goldBright,
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 20,
        borderBottomWidth: 2,
        borderBottomColor: T.goldDk,
    },
    headerFundTxt: {
        fontSize: 11,
        fontWeight: '900',
        color: T.navy,
    },
    heroWalletStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        paddingHorizontal: 12,
        paddingVertical: 9,
    },
    walletIconPill: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroWalletLabel: {
        fontSize: 9,
        fontWeight: '800',
        color: 'rgba(255,255,255,0.6)',
        letterSpacing: 0.8,
    },
    heroWalletAmount: {
        fontSize: 17,
        fontWeight: '900',
        color: T.white,
        marginTop: 1,
    },
    balanceStatusChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 12,
        borderWidth: 1,
    },
    statusChipOk: {
        backgroundColor: 'rgba(16, 185, 129, 0.16)',
        borderColor: 'rgba(52, 211, 153, 0.35)',
    },
    statusChipLow: {
        backgroundColor: 'rgba(239, 68, 68, 0.18)',
        borderColor: 'rgba(248, 113, 113, 0.4)',
    },
    statusDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
    },
    statusChipTxt: {
        fontSize: 10,
        fontWeight: '800',
    },
    refreshMiniBtn: {
        width: 28,
        height: 28,
        borderRadius: 9,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Segmented Tab Switcher
    tabWrap: {
        flexDirection: 'row',
        backgroundColor: '#E2E8F0',
        marginTop: 12,
        borderRadius: 14,
        padding: 4,
        maxWidth: 560,
        alignSelf: 'center',
        width: '93%',
    },
    tabBtn: {
        flex: 1,
        height: 38,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    tabBtnActive: {
        backgroundColor: T.white,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    tabTxt: {
        fontSize: 12,
        fontWeight: '700',
        color: T.textSub,
    },
    tabTxtActive: {
        color: T.navy,
        fontWeight: '900',
    },
    tabCountBadge: {
        backgroundColor: T.gold,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 10,
    },
    tabCountTxt: {
        fontSize: 10,
        fontWeight: '900',
        color: T.navy,
    },

    scrollContent: {
        padding: 12,
        paddingBottom: 130,
        alignItems: 'center',
    },
    innerContainer: {
        width: '100%',
        maxWidth: 560,
    },

    // Strict Insufficient Balance Guard Banner
    guardBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#FEF2F2',
        borderWidth: 1.5,
        borderColor: '#FCA5A5',
        borderBottomWidth: 4,
        borderBottomColor: '#EF4444',
        borderRadius: 16,
        padding: 12,
        marginBottom: 12,
    },
    guardIconCircle: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: '#FEE2E2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    guardTitle: {
        fontSize: 13,
        fontWeight: '900',
        color: '#991B1B',
    },
    guardSub: {
        fontSize: 11,
        color: '#7F1D1D',
        marginTop: 2,
        lineHeight: 15,
    },
    guardFundBtn: {
        backgroundColor: '#DC2626',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
    },
    guardFundBtnTxt: {
        color: T.white,
        fontSize: 11,
        fontWeight: '900',
    },

    // Live 3D Glossy Voucher Preview
    previewWrap3D: {
        marginBottom: 14,
        borderRadius: 20,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.22,
        shadowRadius: 16,
        elevation: 8,
    },
    previewCard: {
        borderRadius: 20,
        padding: 16,
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        overflow: 'hidden',
        position: 'relative',
    },
    previewGlowOrb1: {
        position: 'absolute',
        top: -30,
        right: -25,
        width: 110,
        height: 110,
        borderRadius: 55,
        backgroundColor: 'rgba(245, 166, 35, 0.14)',
    },
    previewGlowOrb2: {
        position: 'absolute',
        bottom: -40,
        left: -20,
        width: 120,
        height: 120,
        borderRadius: 60,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
    },
    previewTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    previewKicker: {
        fontSize: 9,
        fontWeight: '800',
        color: T.goldBright,
        letterSpacing: 1.1,
    },
    previewBizName: {
        fontSize: 15,
        fontWeight: '900',
        color: T.white,
        marginTop: 2,
    },
    previewLogoFrame: {
        width: 42,
        height: 42,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.45)',
    },
    previewPinBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(0,0,0,0.28)',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginVertical: 12,
    },
    previewPinLabel: {
        fontSize: 8,
        fontWeight: '800',
        color: 'rgba(255,255,255,0.6)',
        letterSpacing: 0.8,
    },
    previewPinMasked: {
        fontSize: 15,
        fontWeight: '900',
        color: T.white,
        letterSpacing: 1.5,
        marginTop: 2,
    },
    previewQtyPill: {
        backgroundColor: 'rgba(245, 166, 35, 0.22)',
        borderWidth: 1,
        borderColor: 'rgba(252, 211, 77, 0.45)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
    },
    previewQtyTxt: {
        fontSize: 10,
        fontWeight: '900',
        color: T.goldBright,
    },
    previewFooterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    previewDialTxt: {
        fontSize: 11,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.85)',
    },
    previewSaveBadge: {
        backgroundColor: 'rgba(16, 185, 129, 0.25)',
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.5)',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 8,
    },
    previewSaveTxt: {
        fontSize: 10,
        fontWeight: '800',
        color: '#6EE7B7',
    },
    previewDenomTxt: {
        fontSize: 20,
        fontWeight: '900',
        color: T.goldBright,
    },

    // 3D Section Containers
    cardSection3D: {
        backgroundColor: T.white,
        borderRadius: 18,
        padding: 14,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderBottomWidth: 4,
        borderBottomColor: '#CBD5E1',
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3,
    },
    sectionHeadRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
    },
    stepPill: {
        backgroundColor: T.navy,
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 7,
    },
    stepPillTxt: {
        fontSize: 10,
        fontWeight: '900',
        color: T.goldBright,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: '900',
        color: T.navy,
    },

    // Step 1: 3D Network Cards
    grid4Row: {
        flexDirection: 'row',
        gap: 8,
    },
    netCard3D: {
        flex: 1,
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        paddingVertical: 11,
        paddingHorizontal: 4,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        borderBottomWidth: 4,
        borderBottomColor: '#CBD5E1',
        position: 'relative',
    },
    netLogoBubble: {
        width: 36,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 6,
    },
    netCardLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: T.textSub,
    },
    checkBadge: {
        position: 'absolute',
        top: 5,
        right: 5,
        width: 15,
        height: 15,
        borderRadius: 8,
        backgroundColor: T.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Step 2: 3D Denomination Grid
    denomGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    denomCard3D: {
        flexBasis: '23%',
        flexGrow: 1,
        minWidth: 74,
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        paddingVertical: 12,
        paddingHorizontal: 6,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        borderBottomWidth: 4,
        borderBottomColor: '#CBD5E1',
        position: 'relative',
    },
    denomCard3DSelected: {
        backgroundColor: T.goldLight,
        borderColor: T.gold,
        borderBottomColor: T.goldDk,
    },
    denomBigVal: {
        fontSize: 16,
        fontWeight: '900',
        color: T.navy,
    },
    denomPriceSub: {
        fontSize: 10,
        fontWeight: '700',
        color: T.textSub,
        marginTop: 2,
    },
    discountChip: {
        marginTop: 5,
        backgroundColor: T.emeraldBg,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
    },
    discountChipTxt: {
        fontSize: 9,
        fontWeight: '900',
        color: '#047857',
    },

    // Step 3: Quantity Stepper & Branding
    stepperContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        padding: 10,
        marginBottom: 10,
    },
    fieldLabel: {
        fontSize: 12,
        fontWeight: '800',
        color: T.navy,
    },
    fieldHint: {
        fontSize: 10,
        color: T.textSub,
        marginTop: 1,
    },
    stepperControls: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    stepperBtn: {
        width: 34,
        height: 34,
        borderRadius: 10,
        backgroundColor: T.white,
        borderWidth: 1.5,
        borderColor: '#CBD5E1',
        borderBottomWidth: 3,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepperValBox: {
        minWidth: 42,
        height: 34,
        borderRadius: 10,
        backgroundColor: T.navy,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 10,
    },
    stepperValTxt: {
        fontSize: 15,
        fontWeight: '900',
        color: T.goldBright,
    },
    quickQtyRow: {
        flexDirection: 'row',
        gap: 6,
    },
    quickQtyPill: {
        flex: 1,
        height: 34,
        borderRadius: 10,
        backgroundColor: '#F8FAFC',
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        alignItems: 'center',
        justifyContent: 'center',
    },
    quickQtyPillActive: {
        backgroundColor: T.goldLight,
        borderColor: T.gold,
    },
    quickQtyTxt: {
        fontSize: 12,
        fontWeight: '800',
        color: T.textSub,
    },
    quickQtyTxtActive: {
        color: T.goldDk,
        fontWeight: '900',
    },
    inputBox3D: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 44,
        backgroundColor: '#F8FAFC',
        borderWidth: 1.5,
        borderColor: '#CBD5E1',
        borderRadius: 12,
        paddingHorizontal: 12,
    },
    nameInput: {
        flex: 1,
        fontSize: 13,
        fontWeight: '700',
        color: T.navy,
    },

    // Checkout Summary & Strict Locked CTA
    checkoutSummaryBox: {
        borderRadius: 14,
        padding: 13,
        marginTop: 14,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.4)',
    },
    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    summaryLabel: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.68)',
        fontWeight: '600',
    },
    summaryVal: {
        fontSize: 12,
        color: T.white,
        fontWeight: '800',
    },
    summaryDivider: {
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.12)',
        marginVertical: 9,
    },
    summaryTotalLabel: {
        fontSize: 12,
        color: T.white,
        fontWeight: '800',
    },
    summaryWalletSub: {
        fontSize: 10,
        color: 'rgba(255,255,255,0.68)',
        marginTop: 2,
    },
    summaryTotalAmount: {
        fontSize: 21,
        fontWeight: '900',
        color: T.goldBright,
    },

    ctaBtn3D: {
        marginTop: 14,
        borderRadius: 14,
        overflow: 'hidden',
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    ctaBtnReady: {
        borderBottomWidth: 4,
        borderBottomColor: '#9A5B04',
    },
    ctaGradFill: {
        width: '100%',
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 14,
    },
    ctaBtnReadyTxt: {
        fontSize: 14,
        fontWeight: '900',
        color: T.navy,
    },
    ctaBtnInsufficient: {
        backgroundColor: '#991B1B',
        borderWidth: 1.5,
        borderColor: '#EF4444',
        borderBottomWidth: 4,
        borderBottomColor: '#7F1D1D',
        paddingHorizontal: 14,
    },
    ctaBtnInsufficientTxt: {
        fontSize: 13,
        fontWeight: '900',
        color: T.white,
    },
    ctaBtnLocked: {
        backgroundColor: '#E2E8F0',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    ctaBtnLockedTxt: {
        fontSize: 13,
        fontWeight: '800',
        color: '#64748B',
    },
    trustFootRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        marginTop: 10,
    },
    trustFootTxt: {
        fontSize: 10,
        color: T.textSub,
        fontWeight: '600',
        flexShrink: 1,
    },

    // History Tab
    historyRefreshBtn: {
        marginLeft: 'auto',
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyVaultCircle: {
        width: 58,
        height: 58,
        borderRadius: 29,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    historyCard3D: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        padding: 11,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderLeftWidth: 4,
    },
    historyLogoBox: {
        width: 38,
        height: 38,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    historyViewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.goldBright,
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderRadius: 10,
        borderBottomWidth: 2,
        borderBottomColor: T.goldDk,
    },
    historyViewBtnTxt: {
        fontSize: 11,
        fontWeight: '900',
        color: T.navy,
    },

    // Confirmation & PIN Modal
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 33, 0.78)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 18,
    },
    confirmCard: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: T.white,
        borderRadius: 22,
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    confirmHeader: {
        paddingVertical: 18,
        paddingHorizontal: 18,
        alignItems: 'center',
    },
    confirmShieldIcon: {
        width: 44,
        height: 44,
        borderRadius: 15,
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
        borderWidth: 1,
        borderColor: 'rgba(252, 211, 77, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    confirmTitle: {
        fontSize: 17,
        fontWeight: '900',
        color: T.white,
    },
    confirmSub: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.7)',
        marginTop: 2,
    },
    confirmBody: {
        padding: 18,
    },
    confirmRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    confirmRowLabel: {
        fontSize: 12,
        color: T.textSub,
        fontWeight: '600',
    },
    confirmRowVal: {
        fontSize: 13,
        color: T.navy,
        fontWeight: '900',
        maxWidth: '60%',
    },
    pinEntryWrap: {
        marginTop: 14,
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    pinEntryLabel: {
        fontSize: 11,
        fontWeight: '800',
        color: T.navy,
        textAlign: 'center',
        marginBottom: 8,
    },
    pinEntryInput: {
        height: 44,
        backgroundColor: T.white,
        borderWidth: 1.5,
        borderColor: T.gold,
        borderRadius: 10,
        textAlign: 'center',
        fontSize: 20,
        fontWeight: '900',
        letterSpacing: 10,
        color: T.navy,
    },
    pinErrorTxt: {
        fontSize: 11,
        fontWeight: '700',
        color: '#DC2626',
        textAlign: 'center',
        marginTop: 6,
    },
    confirmBtnRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 16,
    },
    confirmCancelBtn: {
        flex: 0.9,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    confirmCancelTxt: {
        fontSize: 13,
        fontWeight: '800',
        color: T.textSub,
    },
    confirmPayBtn: {
        flex: 1.4,
        height: 44,
        borderRadius: 12,
        backgroundColor: T.gold,
        borderBottomWidth: 3,
        borderBottomColor: T.goldDk,
        alignItems: 'center',
        justifyContent: 'center',
    },
    confirmPayTxt: {
        fontSize: 13,
        fontWeight: '900',
        color: T.navy,
    },

    // Alert Modal
    alertModalCard: {
        width: '100%',
        maxWidth: 380,
        backgroundColor: T.white,
        borderRadius: 20,
        padding: 22,
        borderWidth: 2,
        alignItems: 'center',
        overflow: 'hidden',
    },
    alertDecorStripe: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 6,
    },
    alertIconBox: {
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
        marginTop: 4,
    },
    alertTitleTxt: {
        fontSize: 17,
        fontWeight: '900',
        textAlign: 'center',
        marginBottom: 8,
    },
    alertMsgTxt: {
        fontSize: 13,
        color: '#475569',
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 18,
    },
    alertFundBtn: {
        width: '100%',
        height: 44,
        borderRadius: 12,
        backgroundColor: T.goldBright,
        borderBottomWidth: 3,
        borderBottomColor: T.goldDk,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginBottom: 8,
    },
    alertFundBtnTxt: {
        color: T.navy,
        fontWeight: '900',
        fontSize: 14,
    },
    alertCloseBtn: {
        width: '100%',
        height: 42,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    alertCloseBtnTxt: {
        color: T.white,
        fontWeight: '900',
        fontSize: 14,
    },

    // Bluetooth Modal
    btSearchModalCard: {
        width: '100%',
        maxWidth: 360,
        backgroundColor: T.white,
        borderRadius: 20,
        padding: 24,
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#0284C7',
    },
    btRadarCircle: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: '#E0F2FE',
        borderWidth: 2,
        borderColor: '#38BDF8',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    btSearchTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: T.navy,
        marginBottom: 6,
    },
    btSearchMsg: {
        fontSize: 12,
        color: '#64748B',
        textAlign: 'center',
        marginBottom: 14,
    },
    btCancelBtn: {
        marginTop: 12,
        paddingHorizontal: 22,
        paddingVertical: 9,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
    },
    btCancelBtnTxt: {
        fontSize: 12,
        fontWeight: '800',
        color: '#64748B',
    },

    // Voucher Result Modal
    resultModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 33, 0.8)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 12,
    },
    resultModalCard: {
        width: '100%',
        maxWidth: 560,
        backgroundColor: '#F1F5F9',
        borderRadius: 18,
        padding: 14,
    },
    resultHeaderBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    resultHeaderTitle: {
        fontSize: 15,
        fontWeight: '900',
        color: T.navy,
    },
    resultHeaderSub: {
        fontSize: 11,
        color: T.textSub,
        fontWeight: '600',
    },
    resultCloseIcon: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: T.white,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        alignItems: 'center',
        justifyContent: 'center',
    },
    resultTopBtnRow: {
        flexDirection: 'row',
        gap: 6,
        marginBottom: 12,
    },
    copyAllBtn: {
        flex: 1.15,
        height: 36,
        backgroundColor: T.navy,
        borderRadius: 9,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    copyAllBtnTxt: {
        color: T.white,
        fontWeight: '900',
        fontSize: 11,
    },
    downloadPngBtn: {
        flex: 0.9,
        height: 36,
        backgroundColor: T.gold,
        borderRadius: 9,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    downloadPngBtnTxt: {
        color: T.navy,
        fontWeight: '900',
        fontSize: 11,
    },
    downloadPdfBtn: {
        flex: 0.9,
        height: 36,
        backgroundColor: T.white,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: T.navy,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    downloadPdfBtnTxt: {
        color: T.navy,
        fontWeight: '800',
        fontSize: 11,
    },
    livePaperVoucher: {
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        borderWidth: 1.5,
        borderColor: '#1E293B',
        borderStyle: 'dashed',
        padding: 10,
        marginTop: 10,
    },
    lpvTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    lpvBizTxt: {
        fontSize: 12,
        fontWeight: '900',
        color: '#0F172A',
    },
    lpvIdxTxt: {
        fontSize: 11,
        fontWeight: '800',
        color: '#1E293B',
        marginTop: 1,
    },
    lpvLogoBox: {
        width: 38,
        height: 28,
        borderRadius: 5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    lpvPinRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 2,
    },
    lpvLbl: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#0F172A',
    },
    lpvPinDigits: {
        fontSize: 15,
        fontWeight: '900',
        color: '#000000',
        letterSpacing: 0.4,
    },
    lpvMetaTxt: {
        fontSize: 10,
        color: '#334155',
        lineHeight: 14,
    },
    lpvFooterLine: {
        borderTopWidth: 1,
        borderTopColor: '#CBD5E1',
        marginTop: 6,
        paddingTop: 4,
        alignItems: 'center',
    },
    lpvFooterTxt: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#0F172A',
    },
    layoutSwitchRow: {
        flexDirection: 'row',
        gap: 6,
        backgroundColor: '#E2E8F0',
        borderRadius: 10,
        padding: 3,
        marginBottom: 8,
    },
    layoutPillBtn: {
        flex: 1,
        height: 30,
        borderRadius: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    layoutPillBtnActive: {
        backgroundColor: T.white,
    },
    layoutPillTxt: {
        fontSize: 10.5,
        fontWeight: '700',
        color: T.textSub,
    },
    layoutPillTxtActive: {
        color: T.navy,
        fontWeight: '900',
    },
    voucherCardsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    printedVoucherCard: {
        width: W > 480 ? 256 : W - 52,
        backgroundColor: T.white,
        borderRadius: 6,
        padding: 9,
        borderWidth: 1.5,
        borderColor: '#111827',
        borderStyle: 'dashed',
    },
    vTopNetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    vNameTxt: {
        fontSize: 11,
        fontWeight: '900',
        color: '#000000',
    },
    vIdxTxt: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#111827',
    },
    vCopyIconBtn: {
        padding: 4,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        backgroundColor: '#F8FAFC',
    },
    vLblTxt: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#111827',
    },
    vMetaTxt: {
        fontSize: 9.5,
        color: '#334155',
        lineHeight: 14,
    },
    vPinTxt: {
        fontSize: 13.5,
        fontWeight: '900',
        color: '#000000',
        marginVertical: 2,
    },
    vLogoBox: {
        width: 34,
        height: 26,
        borderRadius: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    vLogoImg: {
        width: 24,
        height: 20,
    },
    vFootHairline: {
        borderTopWidth: 1,
        borderTopColor: '#CBD5E1',
        marginTop: 5,
        paddingTop: 4,
        alignItems: 'center',
    },
    vDialTxt: {
        fontSize: 9,
        fontWeight: '800',
        color: '#000000',
    },
});
