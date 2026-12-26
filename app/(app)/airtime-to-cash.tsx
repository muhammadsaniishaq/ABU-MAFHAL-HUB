import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Image,
    LayoutAnimation,
    Linking,
    Modal,
    Animated,
    Easing,
    RefreshControl,
    useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../services/supabase';
import { createAppNotification } from '../../services/notificationsHelper';
import DynamicBanners from '../../components/DynamicBanners';
import TransactionConfirmationModal from '../../components/TransactionConfirmationModal';
import BrandAlertModal, { AlertType, BrandAlertState } from '../../components/BrandAlertModal';
import ErrorBoundary from '../../components/ErrorBoundary';

interface CashNetwork {
    id: string;
    key: string;
    name: string;
    color: string;
    gradStart: string;
    gradMid: string;
    bg: string;
    border: string;
    text: string;
    defaultRate: number;
    otpLength: number;
    sharePinUssd: string;
    prefixes: string[];
}

const ALL_NETWORKS: CashNetwork[] = [
    {
        id: '1',
        key: 'mtn',
        name: 'MTN',
        color: '#EAB308',
        gradStart: '#92400E',
        gradMid: '#0F1F4B',
        bg: '#FFFBEB',
        border: '#EAB308',
        text: '#854D0E',
        defaultRate: 80,
        otpLength: 6,
        sharePinUssd: '*321*1#',
        prefixes: ['0803', '0806', '0703', '0706', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916', '0704'],
    },
    {
        id: '2',
        key: 'airtel',
        name: 'AIRTEL',
        color: '#EF4444',
        gradStart: '#991B1B',
        gradMid: '#0F1F4B',
        bg: '#FEF2F2',
        border: '#EF4444',
        text: '#991B1B',
        defaultRate: 80,
        otpLength: 4,
        sharePinUssd: '*321#',
        prefixes: ['0802', '0808', '0708', '0812', '0701', '0902', '0904', '0907', '0901', '0912', '0911'],
    },
    {
        id: '3',
        key: 'glo',
        name: 'GLO',
        color: '#16A34A',
        gradStart: '#166534',
        gradMid: '#0F1F4B',
        bg: '#F0FDF4',
        border: '#16A34A',
        text: '#166534',
        defaultRate: 80,
        otpLength: 6,
        sharePinUssd: '*321#',
        prefixes: ['0805', '0807', '0705', '0815', '0811', '0905', '0915'],
    },
    {
        id: '4',
        key: '9mobile',
        name: '9MOBILE (T2)',
        color: '#059669',
        gradStart: '#065F46',
        gradMid: '#0F1F4B',
        bg: '#ECFDF5',
        border: '#059669',
        text: '#065F46',
        defaultRate: 80,
        otpLength: 6,
        sharePinUssd: '*321#',
        prefixes: ['0809', '0818', '0817', '0909', '0908'],
    },
];

const NETWORK_LOGOS: Record<string, any> = {
    mtn: require('../../assets/images/mtn.png'),
    airtel: require('../../assets/images/airtel.png'),
    glo: require('../../assets/images/glo.png'),
    '9mobile': require('../../assets/images/9mobile.png'),
};

const cleanNigerianPhone = (raw: string): string => {
    const str = String(raw || '').trim();
    if (!str) return '';
    const embeddedMatch = str.match(
        /(?:\+?0{0,2}234|0)[\s\-().\u200B-\u200F\u202A-\u202E]*0?[789]\d{2}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{3}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{4}/
    );
    const source = embeddedMatch ? embeddedMatch[0] : str;
    let p = source.replace(/\D/g, '');
    if (p.startsWith('002340')) p = '0' + p.slice(6);
    else if (p.startsWith('00234')) p = '0' + p.slice(5);
    else if (p.startsWith('2340') && p.length >= 12) p = '0' + p.slice(4);
    else if (p.startsWith('234') && (p.length >= 11 || source.includes('+'))) {
        const rest = p.slice(3);
        p = rest.startsWith('0') ? rest : '0' + rest;
    } else if (p.length === 10 && /^[789]/.test(p)) {
        p = '0' + p;
    }
    if (p.length > 11) p = p.slice(0, 11);
    return p;
};

const formatNaira = (val: number | string | null | undefined): string => {
    const num = Number(val || 0);
    if (!Number.isFinite(num)) return '0.00';
    try {
        return num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
        return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
};

const safeLayoutAnimation = () => {
    try {
        if (Platform.OS !== 'web' && LayoutAnimation?.configureNext && LayoutAnimation?.Presets?.easeInEaseOut) {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        }
    } catch {}
};

function AirtimeToCashContent() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: winHeight } = useWindowDimensions();
    const isWeb = Platform.OS === 'web';
    const isWebDesktop = isWeb && windowWidth >= 768;
    const hasBottomTabBar = !isWebDesktop;
    const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;

    const [userId, setUserId] = useState<string | null>(null);
    const [userPhone, setUserPhone] = useState<string | null>(null);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [kycTier, setKycTier] = useState<number>(0);
    const [isTier2Verified, setIsTier2Verified] = useState<boolean>(true); // Optimistic until fetched
    const [loadingInit, setLoadingInit] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);

    // Form States
    const [networkId, setNetworkId] = useState<string>('1');
    const [purchaseMode, setPurchaseMode] = useState<'self' | 'others'>('others');
    const [phone, setPhone] = useState<string>('');
    const [otp, setOtp] = useState<string>('');
    const [amount, setAmount] = useState<string>('');
    const [sharePin, setSharePin] = useState<string>('');
    const [showSharePin, setShowSharePin] = useState<boolean>(false);
    const [showPinHelp, setShowPinHelp] = useState<boolean>(false);

    // Sequential 3-Step Flow States (Exact BilalSadaSub API Spec)
    const [otpSent, setOtpSent] = useState<boolean>(false);
    const [otpVerified, setOtpVerified] = useState<boolean>(false);
    const [sessionBlob, setSessionBlob] = useState<string>('');
    const [airtimeBalance, setAirtimeBalance] = useState<number | null>(null);
    const [sessionErrorNote, setSessionErrorNote] = useState<string | null>(null);

    // Loaders & Modals
    const [loadingOtp, setLoadingOtp] = useState<boolean>(false);
    const [loadingVerify, setLoadingVerify] = useState<boolean>(false);
    const [loadingConvert, setLoadingConvert] = useState<boolean>(false);
    const [showConfirmation, setShowConfirmation] = useState<boolean>(false);

    // Live Buyback Rates & Recent Conversions
    const [rates, setRates] = useState<any[]>([]);
    const [ratesLiveLoaded, setRatesLiveLoaded] = useState<boolean>(false);
    const [recentConversions, setRecentConversions] = useState<any[]>([]);

    // Brand Alert Modal
    const [brandAlert, setBrandAlert] = useState<BrandAlertState>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
        buttonText: 'OK',
    });

    const otpInputRef = useRef<TextInput | null>(null);

    // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine ──
    type CashTourKey = 'wallet' | 'calculator' | 'step1' | 'step2' | 'step3';
    type SpotRect = { x: number; y: number; width: number; height: number };
    const [showTour, setShowTour] = useState(false);
    const [tourStep, setTourStep] = useState(0);
    const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
    const [tooltipHeight, setTooltipHeight] = useState<number>(232);
    const scrollViewRef = useRef<ScrollView | null>(null);
    const scrollOffsetRef = useRef<number>(0);
    const headerBottomRef = useRef<number>(185);
    const targetRefs = useRef<Partial<Record<CashTourKey, any>>>({});
    const sectionYRef = useRef<{ calculator: number; step1: number; step2: number; step3: number }>({
        calculator: 0,
        step1: 180,
        step2: 460,
        step3: 680,
    });

    // Motion & 3D Spring Animations
    const spotlightScale = useRef(new Animated.Value(1)).current;
    const spotX = useRef(new Animated.Value(16)).current;
    const spotY = useRef(new Animated.Value(60)).current;
    const spotW = useRef(new Animated.Value(140)).current;
    const spotH = useRef(new Animated.Value(60)).current;
    const radarScale = useRef(new Animated.Value(1)).current;
    const radarOpacity = useRef(new Animated.Value(0)).current;
    const tooltipSlide = useRef(new Animated.Value(22)).current;
    const tooltipScale = useRef(new Animated.Value(0.92)).current;
    const tooltipFade = useRef(new Animated.Value(0)).current;
    const glintAnim = useRef(new Animated.Value(-140)).current;
    const arrowBounce = useRef(new Animated.Value(0)).current;
    const hasMeasuredOnceRef = useRef(false);

    const headerShimmer = useRef(new Animated.Value(-1)).current;
    const heroPop = useRef(new Animated.Value(1)).current;
    const heroSheen = useRef(new Animated.Value(-160)).current;
    const progressAnim = useRef(new Animated.Value(0)).current;
    const actionPop = useRef(new Animated.Value(1)).current;
    const staticOne = useRef(new Animated.Value(1)).current;
    const enter1 = useRef(new Animated.Value(0)).current;
    const enter2 = useRef(new Animated.Value(0)).current;
    const enter3 = useRef(new Animated.Value(0)).current;

    const triggerHeroPop = () => {
        const useNative = Platform.OS !== 'web';
        heroPop.setValue(0.95);
        heroSheen.setValue(-160);
        Animated.parallel([
            Animated.spring(heroPop, { toValue: 1, friction: 5.5, tension: 95, useNativeDriver: useNative }),
            Animated.timing(heroSheen, { toValue: 460, duration: 760, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
        ]).start();
    };

    const showAlert = (
        title: string,
        message: string,
        type: AlertType = 'info',
        buttonText: string = 'OK',
        onConfirm?: () => void,
        showCancel: boolean = false,
        cancelText: string = 'Cancel',
        onCancel?: () => void
    ) => {
        try {
            if (type === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
            else if (type === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch (_) {}

        setBrandAlert({
            visible: true,
            title,
            message,
            type,
            buttonText,
            onConfirm,
            showCancel,
            cancelText,
            onCancel,
        });
    };

    // Staggered 3D cascade entrance on screen open
    useEffect(() => {
        const useNative = Platform.OS !== 'web';
        Animated.stagger(80, [
            Animated.spring(enter1, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
            Animated.spring(enter2, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
            Animated.spring(enter3, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
        ]).start();
        setTimeout(() => {
            Animated.timing(heroSheen, { toValue: 460, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }).start();
        }, 420);
    }, [enter1, enter2, enter3, heroSheen]);

    // Native-only diagonal header sheen
    useEffect(() => {
        if (Platform.OS === 'web') return;
        const shimmer = Animated.loop(
            Animated.sequence([
                Animated.timing(headerShimmer, { toValue: 1.5, duration: 2800, useNativeDriver: true }),
                Animated.delay(2400),
                Animated.timing(headerShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
            ])
        );
        shimmer.start();
        return () => shimmer.stop();
    }, [headerShimmer]);

    // Update live 3-step progress bar in header
    const activeStage: 1 | 2 | 3 = otpVerified ? 3 : otpSent ? 2 : 1;
    useEffect(() => {
        const targetVal = otpVerified ? 1 : otpSent ? 0.66 : 0.33;
        Animated.timing(progressAnim, {
            toValue: targetVal,
            duration: 320,
            useNativeDriver: false,
        }).start();
        actionPop.setValue(0.95);
        Animated.spring(actionPop, { toValue: 1, friction: 5.5, tension: 110, useNativeDriver: Platform.OS !== 'web' }).start();
    }, [otpSent, otpVerified, progressAnim, actionPop]);

    // ── Live Supported Networks (Strictly from BilalSadaSub live cash endpoint!) ──
    const displayNetworks = useMemo(() => {
        if (rates.length > 0) {
            const matched = ALL_NETWORKS.filter(net =>
                rates.some(
                    (r: any) =>
                        String(r.plan_id) === net.id ||
                        String(r.network || '').toLowerCase().includes(net.key) ||
                        (net.id === '4' && String(r.network || '').toLowerCase() === 't2')
                )
            );
            return matched.length > 0 ? matched : ALL_NETWORKS.slice(0, 2);
        }
        return ALL_NETWORKS.slice(0, 2); // MTN & AIRTEL while rates load
    }, [rates]);

    const selectedNetwork = useMemo(() => {
        return displayNetworks.find(n => n.id === networkId) || displayNetworks[0];
    }, [displayNetworks, networkId]);

    const getRateForNetwork = useCallback(
        (net: CashNetwork): number => {
            const match = rates.find(
                (r: any) =>
                    String(r.plan_id) === net.id ||
                    String(r.network || '').toLowerCase().includes(net.key) ||
                    (net.id === '4' && String(r.network || '').toLowerCase() === 't2')
            );
            return match && Number.isFinite(Number(match.buyback_pct)) ? Number(match.buyback_pct) : net.defaultRate;
        },
        [rates]
    );

    const currentRate = getRateForNetwork(selectedNetwork);
    const numAmount = Number(amount || 0);
    const youReceiveAmount = Math.round((numAmount * currentRate) / 100);
    const isPhoneValid = phone.length === 11;

    // Smart prefix carrier detector for active cash networks
    const detectedCarrier = useMemo(() => {
        if (phone.length < 4) return null;
        const prefix = phone.substring(0, 4);
        return displayNetworks.find(n => n.prefixes.includes(prefix)) || null;
    }, [phone, displayNetworks]);
    const isNetworkMismatch = Boolean(isPhoneValid && detectedCarrier && detectedCarrier.id !== selectedNetwork.id);

    // Strictly reset session whenever phone/network changes or any step fails ("Don't retry blindly"!)
    const resetSessionToStep1 = useCallback((reason?: string) => {
        safeLayoutAnimation();
        setSessionBlob('');
        setOtpSent(false);
        setOtpVerified(false);
        setOtp('');
        setAirtimeBalance(null);
        setSharePin('');
        if (reason) setSessionErrorNote(reason);
    }, []);

    // Fetch profile, Tier 2 status, live buyback rates & recent conversions
    const fetchInitialData = useCallback(async () => {
        try {
            const { data: authData } = await supabase.auth.getUser();
            if (!authData?.user) return;
            const uid = authData.user.id;
            setUserId(uid);

            await Promise.allSettled([
                supabase
                    .from('profiles')
                    .select('phone, balance, kyc_tier, kyc_verified, bvn, nin, role')
                    .eq('id', uid)
                    .maybeSingle()
                    .then(({ data: prof }) => {
                        if (prof) {
                            setWalletBalance(Number(prof.balance || 0));
                            const tierNum = Number(prof.kyc_tier || 0);
                            setKycTier(tierNum);
                            const tier2Ok =
                                tierNum >= 2 ||
                                prof.kyc_verified === true ||
                                Boolean(String(prof.bvn || '').trim()) ||
                                Boolean(String(prof.nin || '').trim()) ||
                                ['admin', 'super_admin', 'owner'].includes(String(prof.role || '').toLowerCase());
                            setIsTier2Verified(tier2Ok);

                            if (prof.phone) {
                                const cleaned = cleanNigerianPhone(prof.phone);
                                setUserPhone(cleaned);
                            }
                        }
                    }),
                supabase.functions
                    .invoke('bills-payment', { body: { type: 'cash_rates' } })
                    .then(({ data: resData }) => {
                        if (resData?.tier2Verified !== undefined) {
                            setIsTier2Verified(Boolean(resData.tier2Verified));
                        }
                        if (resData?.data && Array.isArray(resData.data) && resData.data.length > 0) {
                            setRates(resData.data);
                            setRatesLiveLoaded(true);
                        }
                    }),
                supabase
                    .from('transactions')
                    .select('id, amount, reference, description, status, created_at')
                    .eq('user_id', uid)
                    .ilike('description', 'Airtime to Cash%')
                    .order('created_at', { ascending: false })
                    .limit(5)
                    .then(({ data: txns }) => {
                        if (txns && Array.isArray(txns)) {
                            setRecentConversions(txns);
                        }
                    }),
            ]);
        } catch (e) {
            console.warn('[AirtimeToCash] Init error:', e);
        } finally {
            setLoadingInit(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        fetchInitialData();
    }, [fetchInitialData]);

    // Keep networkId aligned if live rates narrow down available networks
    useEffect(() => {
        if (displayNetworks.length > 0 && !displayNetworks.some(n => n.id === networkId)) {
            setNetworkId(displayNetworks[0].id);
        }
    }, [displayNetworks, networkId]);

    // Sync "For Me" mode with registered phone number
    useEffect(() => {
        if (purchaseMode === 'self' && userPhone) {
            setPhone(userPhone);
            const prefix = userPhone.substring(0, 4);
            const match = displayNetworks.find(n => n.prefixes.includes(prefix));
            if (match) setNetworkId(match.id);
        }
    }, [purchaseMode, userPhone, displayNetworks]);

    const handlePhoneChange = (raw: string) => {
        const cleaned = cleanNigerianPhone(raw);
        if (otpSent || otpVerified || sessionBlob) {
            resetSessionToStep1();
        }
        setSessionErrorNote(null);
        setPhone(cleaned);
        if (cleaned.length >= 4) {
            const prefix = cleaned.substring(0, 4);
            const match = displayNetworks.find(n => n.prefixes.includes(prefix));
            if (match) setNetworkId(match.id);
        }
    };

    const handleSelectNetwork = (netId: string) => {
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        if (netId !== networkId && (otpSent || otpVerified || sessionBlob)) {
            resetSessionToStep1();
        }
        setSessionErrorNote(null);
        setNetworkId(netId);
        triggerHeroPop();
    };

    const handlePastePhone = async () => {
        try {
            const text = await Clipboard.getStringAsync();
            if (!text?.trim()) return;
            setPurchaseMode('others');
            handlePhoneChange(text);
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        } catch {}
    };

    const handlePasteOtp = async () => {
        try {
            const text = await Clipboard.getStringAsync();
            const digits = String(text || '').replace(/\D/g, '').slice(0, selectedNetwork.otpLength);
            if (digits) {
                setOtp(digits);
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            }
        } catch {}
    };

    // ── STEP 1: REQUEST OTP (POST /api/cash step=1) ──
    const handleSendOtp = async () => {
        if (!isTier2Verified) {
            showAlert(
                'Tier 2 Verification Required',
                'Airtime-to-Cash credits your wallet directly, so your account must be at least Tier 2 (BVN or NIN verified). Tap below to complete KYC in 2 minutes.',
                'warning',
                'Verify Tier 2 Now',
                () => router.push('/(app)/kyc'),
                true,
                'Later'
            );
            return;
        }

        const cleanPhone = cleanNigerianPhone(phone);
        if (cleanPhone.length !== 11) {
            showAlert('Invalid Phone Number', 'Please enter a valid 11-digit Nigerian phone number holding the airtime.', 'error');
            return;
        }

        // Start a clean fresh session
        setSessionErrorNote(null);
        setSessionBlob('');
        setOtpVerified(false);
        setOtp('');
        setAirtimeBalance(null);
        setLoadingOtp(true);
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}

        try {
            const { data: response, error } = await supabase.functions.invoke('bills-payment', {
                body: {
                    type: 'cash_step1',
                    providerParams: {
                        network: parseInt(selectedNetwork.id, 10),
                        phone: cleanPhone,
                    },
                },
            });

            if (error || !response?.success) {
                if (response?.code === 'TIER2_REQUIRED') {
                    setIsTier2Verified(false);
                    showAlert(
                        'Tier 2 Verification Required',
                        response?.error || 'Please verify your BVN or NIN in KYC Hub to continue.',
                        'warning',
                        'Open KYC Hub',
                        () => router.push('/(app)/kyc'),
                        true,
                        'Cancel'
                    );
                    return;
                }
                throw new Error(response?.error || response?.message || error?.message || 'Failed to send OTP to line.');
            }

            const blob = response?.data?.data;
            if (!blob) throw new Error(response?.data?.message || 'Provider did not return a valid session token.');

            safeLayoutAnimation();
            setSessionBlob(String(blob));
            setOtpSent(true);
            triggerHeroPop();

            // Smoothly scroll to Step 2 OTP box
            setTimeout(() => {
                scrollViewRef.current?.scrollTo({ y: Math.max(0, sectionYRef.current.step2 - 14), animated: true });
                otpInputRef.current?.focus();
            }, 260);

            showAlert(
                'OTP Sent to Your Line ✓',
                response?.data?.message || `A ${selectedNetwork.otpLength}-digit SMS security code has been sent to ${cleanPhone}. Enter it in Step 2 to verify ownership and fetch your SIM airtime balance.`,
                'success'
            );
        } catch (err: any) {
            resetSessionToStep1(err?.message || 'Unable to request OTP. Please check the number and try again.');
            showAlert('Step 1 Failed', err?.message || 'Failed to send OTP. Check the phone number and carrier, then try again.', 'error');
        } finally {
            setLoadingOtp(false);
        }
    };

    // ── STEP 2: VERIFY OTP & FETCH LIVE SIM BALANCE (POST /api/cash step=2) ──
    const handleVerifyOtp = async () => {
        const cleanPhone = cleanNigerianPhone(phone);
        const expectedLen = selectedNetwork.otpLength;
        const cleanOtp = (otp || '').replace(/\D/g, '');

        if (!sessionBlob || !otpSent) {
            showAlert('Start at Step 1', 'Please request an SMS OTP in Step 1 first.', 'info');
            return;
        }
        if (cleanOtp.length !== expectedLen) {
            showAlert('Incomplete OTP', `${selectedNetwork.name} requires a ${expectedLen}-digit OTP code. You entered ${cleanOtp.length}/${expectedLen} digits.`, 'error');
            return;
        }

        setSessionErrorNote(null);
        setLoadingVerify(true);
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}

        try {
            const { data: response, error } = await supabase.functions.invoke('bills-payment', {
                body: {
                    type: 'cash_step2',
                    providerParams: {
                        network: parseInt(selectedNetwork.id, 10),
                        phone: cleanPhone,
                        otp: cleanOtp,
                        sessionBlob,
                    },
                },
            });

            if (error || !response?.success) {
                throw new Error(response?.error || response?.message || error?.message || 'OTP verification failed.');
            }

            const refreshedBlob = response?.data?.data;
            const fetchedBal = Number(response?.data?.balance ?? 0);

            if (!refreshedBlob) {
                throw new Error('Provider did not return a refreshed Step 2 session token.');
            }

            safeLayoutAnimation();
            setSessionBlob(String(refreshedBlob));
            setAirtimeBalance(Number.isFinite(fetchedBal) ? fetchedBal : 0);
            setOtpVerified(true);

            // Smartly suggest a sensible initial amount from the live SIM balance (capped cleanly!)
            if (fetchedBal >= 1000) {
                setAmount('1000');
            } else if (fetchedBal >= 50) {
                setAmount(String(Math.floor(fetchedBal)));
            }
            triggerHeroPop();

            setTimeout(() => {
                scrollViewRef.current?.scrollTo({ y: Math.max(0, sectionYRef.current.step3 - 14), animated: true });
            }, 260);

            showAlert(
                'OTP Verified • Balance Loaded ✓',
                `Available ${selectedNetwork.name} airtime balance: ₦${formatNaira(fetchedBal)}.\n\nChoose how much to convert (min ₦50, max ₦${Math.floor(fetchedBal).toLocaleString()}) and enter your 4-digit Share & Sell PIN in Step 3.`,
                'success'
            );
        } catch (err: any) {
            // BilalSadaSub rule: "Don't retry blindly — session blob becomes invalid as soon as a step fails!"
            const msg = err?.message || 'OTP verification failed.';
            resetSessionToStep1(`${msg} Session invalidated — please tap "Send Security OTP" to start fresh from Step 1.`);
            showAlert(
                'Verification Failed — Restart Step 1',
                `${msg}\n\nFor security, this OTP session is now invalidated. Please request a fresh OTP from Step 1 (do not reuse the old OTP).`,
                'error'
            );
        } finally {
            setLoadingVerify(false);
        }
    };

    // ── STEP 3 PRE-CHECK & CONFIRMATION MODAL ──
    const handlePreSubmitStep3 = () => {
        if (!otpVerified || !sessionBlob) {
            showAlert('Complete Step 2 First', 'Please verify your SMS OTP before finalizing conversion.', 'info');
            return;
        }
        if (!Number.isFinite(numAmount) || numAmount < 50) {
            showAlert('Minimum ₦50 Required', 'Minimum airtime amount to convert is ₦50.', 'error');
            return;
        }
        if (airtimeBalance !== null && numAmount > airtimeBalance) {
            showAlert(
                'Exceeds SIM Balance',
                `You entered ₦${numAmount.toLocaleString()}, which exceeds your live SIM airtime balance of ₦${formatNaira(airtimeBalance)}.`,
                'error'
            );
            return;
        }
        if (sharePin.replace(/\D/g, '').length !== 4) {
            showAlert('4-Digit Share PIN Required', `Please enter your 4-digit ${selectedNetwork.name} Share & Sell PIN (different from your wallet PIN).`, 'error');
            return;
        }
        setShowConfirmation(true);
    };

    // ── STEP 3: FINALISE CONVERSION (POST /api/cash step=3) ──
    const handleFinaliseConversion = async () => {
        setShowConfirmation(false);
        const cleanPhone = cleanNigerianPhone(phone);
        const cleanSharePin = sharePin.replace(/\D/g, '');

        setLoadingConvert(true);
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy); } catch {}

        try {
            const { data: response, error } = await supabase.functions.invoke('bills-payment', {
                body: {
                    type: 'cash_step3',
                    providerParams: {
                        network: parseInt(selectedNetwork.id, 10),
                        phone: cleanPhone,
                        amount: numAmount,
                        sharePin: cleanSharePin,
                        sessionBlob,
                    },
                },
            });

            if (error || !response?.success) {
                throw new Error(response?.error || response?.message || error?.message || 'Airtime conversion failed.');
            }

            const credited = Number(response?.data?.credited || youReceiveAmount);
            const txRef = String(response?.data?.transid || `AC_${Date.now()}`);

            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}

            if (userId) {
                await createAppNotification(
                    userId,
                    'Airtime to Cash Successful',
                    `Converted ₦${numAmount.toLocaleString()} ${selectedNetwork.name} airtime into +₦${credited.toLocaleString()} wallet cash.`,
                    'credit',
                    'normal',
                    { route: '/(app)/history' }
                ).catch(() => null);
            }

            resetSessionToStep1();
            setAmount('');
            fetchInitialData();

            router.replace({
                pathname: '/success',
                params: {
                    amount: `+₦${formatNaira(credited)}`,
                    type: 'Airtime to Cash',
                    reference: txRef,
                },
            });
        } catch (err: any) {
            // Strict "Don't retry blindly" rule: invalidate Step 2 session blob on Step 3 failure!
            const msg = err?.message || 'Failed to convert airtime to cash.';
            resetSessionToStep1(`${msg} Session invalidated — please restart from Step 1 to request a fresh OTP.`);
            showAlert(
                'Conversion Unsuccessful — Restart Step 1',
                `${msg}\n\nYour session has been reset for safety. Check your Share & Sell PIN and balance, then start fresh from Step 1.`,
                'error'
            );
        } finally {
            setLoadingConvert(false);
        }
    };

    // Smart balance-based suggested amount chips (built from Step 2 live SIM balance!)
    const suggestedAmounts = useMemo(() => {
        if (airtimeBalance === null || airtimeBalance < 50) {
            return [100, 500, 1000, 2000];
        }
        const maxBal = Math.floor(airtimeBalance);
        const candidates = [
            Math.floor(maxBal * 0.25),
            Math.floor(maxBal * 0.5),
            Math.floor(maxBal * 0.75),
            maxBal,
        ]
            .map(v => (v >= 100 ? Math.floor(v / 50) * 50 : v))
            .filter(v => v >= 50 && v <= maxBal);
        const unique = Array.from(new Set(candidates));
        if (!unique.includes(maxBal) && maxBal >= 50) unique.push(maxBal);
        return unique.slice(0, 4);
    }, [airtimeBalance]);

    // ── 5-STEP LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ──
    const CASH_TOUR_STEPS = useMemo(
        () => [
            {
                key: 'wallet' as CashTourKey,
                icon: 'wallet' as const,
                accent: ['#F5A623', '#D4890E'] as [string, string],
                accentColor: '#D97706',
                tag: 'LIVE WALLET & TIER 2',
                title: 'Instant Cash Credit & Progress',
                desc: 'Converted airtime credits your main wallet instantly! Track all 3 steps (Send OTP → Verify OTP → Convert) right at the top.',
            },
            {
                key: 'calculator' as CashTourKey,
                icon: 'swap-horizontal' as const,
                accent: ['#10B981', '#047857'] as [string, string],
                accentColor: '#059669',
                tag: 'LIVE BUYBACK RATE',
                title: '3D Live Payout Calculator',
                desc: 'See exact live buyback payout rates straight from the telecom gateway (e.g. 80% = ₦1,000 airtime → ₦800 cash in your wallet).',
            },
            {
                key: 'step1' as CashTourKey,
                icon: 'cellular' as const,
                accent: ['#0EA5E9', '#0369A1'] as [string, string],
                accentColor: '#0284C7',
                tag: 'STEP 1 • REQUEST OTP',
                title: 'Select Carrier & Send OTP',
                desc: 'Pick a live supported network (MTN = 6-digit OTP, Airtel = 4-digit OTP), enter or paste your 11-digit number, and tap Send Security OTP.',
            },
            {
                key: 'step2' as CashTourKey,
                icon: 'keypad' as const,
                accent: ['#8B5CF6', '#6D28D9'] as [string, string],
                accentColor: '#7C3AED',
                tag: 'STEP 2 • VERIFY OTP',
                title: 'Verify SMS Code & SIM Balance',
                desc: 'Enter the SMS OTP sent to your SIM. We immediately verify ownership and fetch your live SIM airtime balance automatically!',
            },
            {
                key: 'step3' as CashTourKey,
                icon: 'lock-closed' as const,
                accent: ['#0D1B3E', '#2563EB'] as [string, string],
                accentColor: '#2563EB',
                tag: 'STEP 3 • FINALISE CASH',
                title: 'Pick Amount & Share PIN',
                desc: 'Tap a suggested amount (min ₦50 up to your SIM balance), enter your 4-digit Share & Sell PIN, confirm, and cash lands in your wallet!',
            },
        ],
        []
    );

    const measureTarget = useCallback(
        (key: CashTourKey, rawForScroll = false): Promise<SpotRect | null> => {
            return new Promise((resolve) => {
                const node = targetRefs.current[key];
                if (!node) {
                    resolve(null);
                    return;
                }

                const pad = 6;
                const isScrollSection = key !== 'wallet';
                const minTopEdge = isScrollSection ? Math.max(headerBottomRef.current - 2, 130) : 6;
                const maxBottomEdge = isScrollSection
                    ? Math.max(minTopEdge + 80, winHeight - (hasBottomTabBar ? 164 : 92))
                    : winHeight - 6;

                const clampRect = (rx: number, ry: number, rw: number, rh: number): SpotRect | null => {
                    if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 4 || rh <= 4) return null;
                    if (rawForScroll) {
                        return { x: rx, y: ry, width: rw, height: rh };
                    }
                    const x = Math.max(4, Math.min(windowWidth - 28, rx - pad));
                    const visibleTop = Math.max(minTopEdge, Math.min(winHeight - 40, ry - pad));
                    const visibleBottom = Math.min(maxBottomEdge, ry + rh + pad);
                    const w = Math.min(windowWidth - x - 4, rw + pad * 2);
                    const rawH = Math.max(32, visibleBottom - visibleTop);
                    const maxCapH = isScrollSection ? Math.round(winHeight * 0.38) : Math.round(winHeight * 0.46);
                    const h = Math.min(rawH, Math.max(76, maxCapH));
                    return { x, y: visibleTop, width: Math.max(24, w), height: Math.max(28, h) };
                };

                if (Platform.OS === 'web') {
                    try {
                        const domNode = node.getBoundingClientRect ? node : (node._nativeTag || node.getNode?.());
                        if (domNode && typeof domNode.getBoundingClientRect === 'function') {
                            const r = domNode.getBoundingClientRect();
                            const clamped = clampRect(r.left, r.top, r.width, r.height);
                            if (clamped) {
                                resolve(clamped);
                                return;
                            }
                        }
                    } catch (_) {}
                }

                if (typeof node.measureInWindow === 'function') {
                    try {
                        node.measureInWindow((x: number, y: number, w: number, h: number) => {
                            resolve(clampRect(x, y, w, h));
                        });
                        return;
                    } catch (_) {}
                }

                resolve(null);
            });
        },
        [winHeight, windowWidth, hasBottomTabBar]
    );

    useEffect(() => {
        if (!showTour) {
            spotlightScale.setValue(1);
            hasMeasuredOnceRef.current = false;
            setSpotRect(null);
            return;
        }

        let cancelled = false;
        const safeIdx = Math.min(tourStep, Math.max(0, CASH_TOUR_STEPS.length - 1));
        const activeStep = CASH_TOUR_STEPS[safeIdx];
        const activeKey = activeStep?.key;

        const isTopOrFixed = activeKey === 'wallet' || activeKey === 'calculator';
        const scrollTargetIntoView = async () => {
            if (isTopOrFixed) {
                scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                return;
            }
            if (!activeKey) return;
            const desiredTop = Math.max(headerBottomRef.current, 165) + 12;
            const preMeasured = await measureTarget(activeKey, true);
            if (preMeasured) {
                const nextY = Math.max(0, scrollOffsetRef.current + (preMeasured.y - desiredTop));
                scrollViewRef.current?.scrollTo({ y: nextY, animated: true });
            } else if (sectionYRef.current[activeKey] !== undefined) {
                const fallbackY = Math.max(0, sectionYRef.current[activeKey] - 12);
                scrollViewRef.current?.scrollTo({ y: fallbackY, animated: true });
            }
        };
        scrollTargetIntoView();

        const runStepLockAndAnimate = async () => {
            if (cancelled || !activeKey) return;
            const measured = await measureTarget(activeKey, false);
            if (cancelled) return;

            if (measured) {
                setSpotRect(measured);
                if (!hasMeasuredOnceRef.current) {
                    hasMeasuredOnceRef.current = true;
                    spotX.setValue(measured.x);
                    spotY.setValue(measured.y);
                    spotW.setValue(measured.width);
                    spotH.setValue(measured.height);
                } else {
                    Animated.parallel([
                        Animated.spring(spotX, { toValue: measured.x, friction: 8, tension: 72, useNativeDriver: false }),
                        Animated.spring(spotY, { toValue: measured.y, friction: 8, tension: 72, useNativeDriver: false }),
                        Animated.spring(spotW, { toValue: measured.width, friction: 8, tension: 72, useNativeDriver: false }),
                        Animated.spring(spotH, { toValue: measured.height, friction: 8, tension: 72, useNativeDriver: false }),
                    ]).start();
                }
            }

            spotlightScale.setValue(0.96);
            tooltipSlide.setValue(14);
            tooltipScale.setValue(0.95);
            tooltipFade.setValue(0.9);
            glintAnim.setValue(-140);
            arrowBounce.setValue(0);

            Animated.parallel([
                Animated.spring(spotlightScale, { toValue: 1.022, friction: 5.5, tension: 82, useNativeDriver: Platform.OS !== 'web' }),
                Animated.spring(tooltipSlide, { toValue: 0, friction: 7, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
                Animated.spring(tooltipScale, { toValue: 1, friction: 6.5, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(tooltipFade, { toValue: 1, duration: 240, useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(glintAnim, { toValue: 480, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
                Animated.sequence([
                    ...[0, 1, 2].map(() =>
                        Animated.sequence([
                            Animated.parallel([
                                Animated.timing(radarScale, { toValue: 1.01, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
                                Animated.timing(radarOpacity, { toValue: 0.75, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
                            ]),
                            Animated.parallel([
                                Animated.timing(radarScale, { toValue: 1.08, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                                Animated.timing(radarOpacity, { toValue: 0, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                            ]),
                        ])
                    ),
                ]),
                Animated.sequence([
                    ...[0, 1, 2].map(() =>
                        Animated.sequence([
                            Animated.timing(arrowBounce, { toValue: -5, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                            Animated.timing(arrowBounce, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                        ])
                    ),
                ]),
            ]).start();
        };

        const delayMs = isTopOrFixed ? 100 : 320;
        const t1 = setTimeout(runStepLockAndAnimate, delayMs);
        const t2 = !isTopOrFixed
            ? setTimeout(async () => {
                  if (cancelled || !activeKey) return;
                  const recheck = await measureTarget(activeKey, false);
                  if (cancelled || !recheck) return;
                  setSpotRect(recheck);
                  Animated.parallel([
                      Animated.spring(spotX, { toValue: recheck.x, friction: 9, tension: 80, useNativeDriver: false }),
                      Animated.spring(spotY, { toValue: recheck.y, friction: 9, tension: 80, useNativeDriver: false }),
                      Animated.spring(spotW, { toValue: recheck.width, friction: 9, tension: 80, useNativeDriver: false }),
                      Animated.spring(spotH, { toValue: recheck.height, friction: 9, tension: 80, useNativeDriver: false }),
                  ]).start();
              }, 620)
            : null;

        return () => {
            cancelled = true;
            clearTimeout(t1);
            if (t2) clearTimeout(t2);
        };
    }, [showTour, tourStep, CASH_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

    useEffect(() => {
        AsyncStorage.getItem('@airtime_cash_spotlight_tour_v1')
            .then((val) => {
                if (!val) {
                    setTimeout(() => setShowTour(true), 850);
                }
            })
            .catch(() => {});
    }, []);

    const closeTour = () => {
        setShowTour(false);
        setSpotRect(null);
        hasMeasuredOnceRef.current = false;
        spotlightScale.setValue(1);
        AsyncStorage.setItem('@airtime_cash_spotlight_tour_v1', '1').catch(() => {});
    };

    const getSpotlightAnimStyle = (key: CashTourKey, enterAnim?: Animated.Value) => {
        const activeKey = CASH_TOUR_STEPS[Math.min(tourStep, CASH_TOUR_STEPS.length - 1)]?.key;
        const isCurrent = showTour && activeKey === key;
        const transformList: any[] = [];
        if (enterAnim) {
            transformList.push({
                translateY: enterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                }),
            });
        }
        transformList.push({ scale: isCurrent ? spotlightScale : staticOne });

        if (!showTour) {
            return {
                ...(enterAnim ? { opacity: enterAnim } : {}),
                transform: transformList,
            } as any;
        }
        if (isCurrent) {
            return {
                opacity: 1,
                transform: transformList,
                zIndex: 45,
            } as any;
        }
        return {
            ...(enterAnim ? { opacity: enterAnim } : {}),
            transform: transformList,
        } as any;
    };

    // Dynamic Sticky Action Button Config based on current Sequential Step (1 -> 2 -> 3)
    const isStep1Ready = isTier2Verified && isPhoneValid && !loadingOtp;
    const isStep2Ready = isTier2Verified && otpSent && otp.replace(/\D/g, '').length === selectedNetwork.otpLength && !loadingVerify;
    const isStep3Ready =
        isTier2Verified &&
        otpVerified &&
        numAmount >= 50 &&
        (airtimeBalance === null || numAmount <= airtimeBalance) &&
        sharePin.replace(/\D/g, '').length === 4 &&
        !loadingConvert;

    const handlePrimaryStickyPress = () => {
        if (!isTier2Verified) {
            router.push('/(app)/kyc');
            return;
        }
        if (activeStage === 1) {
            handleSendOtp();
        } else if (activeStage === 2) {
            handleVerifyOtp();
        } else {
            handlePreSubmitStep3();
        }
    };

    const stickyLoading = loadingOtp || loadingVerify || loadingConvert;
    const stickyEnabled = !isTier2Verified ? true : activeStage === 1 ? isStep1Ready : activeStage === 2 ? isStep2Ready : isStep3Ready;
    const stickyLabel = !isTier2Verified
        ? 'Verify Tier 2 (BVN / NIN) to Unlock'
        : activeStage === 1
        ? `Step 1 • Send ${selectedNetwork.otpLength}-Digit OTP`
        : activeStage === 2
        ? `Step 2 • Verify ${selectedNetwork.name} OTP`
        : numAmount >= 50
        ? `Convert ₦${numAmount.toLocaleString()} ➔ +₦${youReceiveAmount.toLocaleString()}`
        : 'Enter Amount & Share PIN';

    return (
        <View style={s.pageWrapper}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                {/* ── 1. FLAGSHIP 3D MOTION HEADER ── */}
                <LinearGradient
                    onLayout={(e) => {
                        headerBottomRef.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                    }}
                    colors={['#040A1C', '#0D1B3E', '#19357A']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[
                        {
                            paddingTop: headerTopPadding,
                            paddingBottom: 15,
                            paddingHorizontal: 16,
                            borderBottomLeftRadius: 28,
                            borderBottomRightRadius: 28,
                            borderBottomWidth: 3,
                            borderBottomColor: 'rgba(245, 166, 35, 0.42)',
                            overflow: 'hidden',
                            shadowColor: '#040A1C',
                            shadowOffset: { width: 0, height: 10 },
                            shadowOpacity: 0.28,
                            shadowRadius: 16,
                            elevation: 10,
                        },
                        isWeb && s.webPageContainer,
                    ]}
                >
                    <View pointerEvents="none" style={{ position: 'absolute', right: -28, top: -26, width: 132, height: 132, borderRadius: 66, borderWidth: 14, borderColor: 'rgba(245, 166, 35, 0.12)' }} />
                    <View pointerEvents="none" style={{ position: 'absolute', left: -34, bottom: -36, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(34, 197, 94, 0.10)' }} />
                    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 24, right: 24, height: 1.5, backgroundColor: 'rgba(255, 255, 255, 0.16)' }} />
                    <Animated.View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            top: -40,
                            bottom: -40,
                            width: 68,
                            backgroundColor: 'rgba(255, 255, 255, 0.07)',
                            transform: [
                                { translateX: headerShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-220, 420] }) },
                                { rotate: '22deg' },
                            ],
                        }}
                    />

                    {/* Top Row: 3D Back • Title & Live Wallet Pill • 3D Guide Button */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <TouchableOpacity
                            onPress={() => router.back()}
                            style={{
                                width: 40,
                                height: 40,
                                borderRadius: 13,
                                backgroundColor: 'rgba(255,255,255,0.11)',
                                borderWidth: 1,
                                borderBottomWidth: 3,
                                borderColor: 'rgba(255,255,255,0.20)',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="arrow-back" size={19} color="#FFFFFF" />
                        </TouchableOpacity>

                        <Animated.View
                            ref={(el) => { targetRefs.current.wallet = el; }}
                            collapsable={false}
                            style={[{ alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2 }, getSpotlightAnimStyle('wallet')]}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="swap-horizontal" size={15} color="#F5A623" />
                                <Text style={{ fontSize: 17, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 }}>
                                    Airtime ➔ Cash
                                </Text>
                                <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.22)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.45)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 7 }}>
                                    <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#4ADE80', letterSpacing: 0.5 }}>INSTANT</Text>
                                </View>
                            </View>
                            {walletBalance !== null && (
                                <TouchableOpacity
                                    onPress={() => router.push('/(app)/wallet')}
                                    activeOpacity={0.82}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        marginTop: 4,
                                        backgroundColor: 'rgba(245, 166, 35, 0.18)',
                                        paddingHorizontal: 11,
                                        paddingVertical: 3,
                                        borderRadius: 13,
                                        borderWidth: 1,
                                        borderBottomWidth: 2,
                                        borderColor: 'rgba(245, 166, 35, 0.45)',
                                    }}
                                >
                                    <Ionicons name="wallet" size={11.5} color="#F5A623" style={{ marginRight: 5 }} />
                                    <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#FDE68A', letterSpacing: 0.2 }}>
                                        ₦{formatNaira(walletBalance)}
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </Animated.View>

                        <TouchableOpacity
                            onPress={() => {
                                setTourStep(0);
                                setShowTour(true);
                            }}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                height: 38,
                                paddingHorizontal: 10,
                                borderRadius: 13,
                                backgroundColor: 'rgba(245, 166, 35, 0.20)',
                                borderWidth: 1,
                                borderBottomWidth: 3,
                                borderColor: 'rgba(245, 166, 35, 0.52)',
                            }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="sparkles" size={14} color="#FDE047" />
                            <Text style={{ fontSize: 11, fontWeight: '900', color: '#FDE68A' }}>Guide</Text>
                        </TouchableOpacity>
                    </View>

                    {/* Sequential 3-Step Live Progress Bar (Exact BilalSadaSub 3-Step Flow!) */}
                    <View
                        style={{
                            marginTop: 12,
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            borderRadius: 15,
                            paddingVertical: 8,
                            paddingHorizontal: 12,
                            borderWidth: 1,
                            borderColor: 'rgba(255,255,255,0.12)',
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
                            {[
                                { n: '1', label: 'Send OTP', done: otpSent, active: activeStage === 1 },
                                { n: '2', label: 'Verify OTP', done: otpVerified, active: activeStage === 2 },
                                { n: '3', label: 'Convert', done: false, active: activeStage === 3 },
                            ].map((st, idx) => (
                                <View key={st.n} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                    <View
                                        style={{
                                            width: 19,
                                            height: 19,
                                            borderRadius: 9.5,
                                            backgroundColor: st.done ? '#22C55E' : st.active ? '#F5A623' : 'rgba(255,255,255,0.18)',
                                            borderWidth: 1,
                                            borderColor: st.done ? '#86EFAC' : st.active ? '#FDE68A' : 'rgba(255,255,255,0.25)',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {st.done ? (
                                            <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                                        ) : (
                                            <Text style={{ fontSize: 9.5, fontWeight: '900', color: st.active ? '#060D21' : '#FFFFFF' }}>{st.n}</Text>
                                        )}
                                    </View>
                                    <Text style={{ fontSize: 11, fontWeight: st.done || st.active ? '900' : '600', color: st.done || st.active ? '#FFFFFF' : 'rgba(255,255,255,0.62)' }}>
                                        {st.label}
                                    </Text>
                                    {idx < 2 ? <Ionicons name="chevron-forward" size={11} color="rgba(255,255,255,0.32)" style={{ marginLeft: 3 }} /> : null}
                                </View>
                            ))}
                        </View>
                        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                            <Animated.View
                                style={{
                                    height: '100%',
                                    borderRadius: 2,
                                    backgroundColor: otpVerified ? '#4ADE80' : '#F5A623',
                                    width: progressAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: ['10%', '100%'],
                                    }),
                                }}
                            />
                        </View>
                    </View>
                </LinearGradient>

                {/* ── MAIN SCROLL CONTENT ── */}
                <ScrollView
                    ref={scrollViewRef}
                    onScroll={(e) => {
                        scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
                    }}
                    scrollEventThrottle={32}
                    style={{ flex: 1 }}
                    contentContainerStyle={[
                        { paddingHorizontal: 15, paddingTop: 14, paddingBottom: hasBottomTabBar ? 235 : 165 },
                        isWeb && s.webPageContainer,
                    ]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchInitialData(); }} tintColor="#0D1B3E" />}
                >
                    <DynamicBanners placement="airtime_to_cash" />

                    {/* ── TIER 2 VERIFICATION BANNER (Mandatory Per API Policy) ── */}
                    {!loadingInit && !isTier2Verified ? (
                        <LinearGradient
                            colors={['#FFFBEB', '#FEF3C7']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={{
                                borderRadius: 20,
                                padding: 14,
                                marginBottom: 14,
                                borderWidth: 1.5,
                                borderBottomWidth: 4,
                                borderColor: '#F59E0B',
                                shadowColor: '#D97706',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: 0.14,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    <Ionicons name="shield-half" size={20} color="#FDE047" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 13, fontWeight: '900', color: '#78350F' }}>
                                        Tier 2 Required (Current: Tier {kycTier})
                                    </Text>
                                    <Text style={{ fontSize: 11, color: '#92400E', marginTop: 2, lineHeight: 15 }}>
                                        Airtime conversion credits your wallet directly. Verify your BVN or NIN to unlock instant conversions.
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                onPress={() => router.push('/(app)/kyc')}
                                activeOpacity={0.85}
                                style={{
                                    marginTop: 11,
                                    backgroundColor: '#0D1B3E',
                                    borderRadius: 12,
                                    paddingVertical: 10,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    borderBottomWidth: 3,
                                    borderBottomColor: '#F5A623',
                                }}
                            >
                                <Ionicons name="shield-checkmark" size={14} color="#FDE047" />
                                <Text style={{ fontSize: 12, fontWeight: '900', color: '#FFFFFF' }}>Verify Tier 2 (BVN / NIN) →</Text>
                            </TouchableOpacity>
                        </LinearGradient>
                    ) : (
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                backgroundColor: '#ECFDF5',
                                borderRadius: 13,
                                paddingHorizontal: 11,
                                paddingVertical: 7,
                                borderWidth: 1,
                                borderColor: '#A7F3D0',
                                marginBottom: 13,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="shield-checkmark" size={14} color="#059669" />
                                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#065F46' }}>
                                    Tier {Math.max(2, kycTier)} Verified • Instant Wallet Credit Active
                                </Text>
                            </View>
                            <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#059669' }}>
                                {ratesLiveLoaded ? '● LIVE RATES' : 'READY'}
                            </Text>
                        </View>
                    )}

                    {/* ── 2. FLAGSHIP 3D LIVE PAYOUT CALCULATOR HERO CARD ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.calculator = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.calculator = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('calculator', enter1)]}
                    >
                        <Animated.View style={{ transform: [{ scale: heroPop }] }}>
                            <View
                                style={{
                                    borderRadius: 22,
                                    overflow: 'hidden',
                                    borderWidth: 1.5,
                                    borderBottomWidth: 5,
                                    borderColor: 'rgba(245, 166, 35, 0.52)',
                                    shadowColor: '#0D1B3E',
                                    shadowOffset: { width: 0, height: 10 },
                                    shadowOpacity: 0.25,
                                    shadowRadius: 16,
                                    elevation: 9,
                                }}
                            >
                                <LinearGradient
                                    colors={[selectedNetwork.gradStart, selectedNetwork.gradMid, '#050B1D']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={{ padding: 16, position: 'relative', overflow: 'hidden' }}
                                >
                                    <View pointerEvents="none" style={{ position: 'absolute', right: -28, top: -28, width: 124, height: 124, borderRadius: 62, borderWidth: 14, borderColor: 'rgba(255,255,255,0.08)' }} />
                                    <Animated.View
                                        pointerEvents="none"
                                        style={{
                                            position: 'absolute',
                                            top: -40,
                                            bottom: -40,
                                            width: 58,
                                            backgroundColor: 'rgba(255, 255, 255, 0.16)',
                                            transform: [{ translateX: heroSheen }, { rotate: '22deg' }],
                                        }}
                                    />

                                    {/* Top: Active Network + Live Buyback % Badge */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                                            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 4 }}>
                                                <Image source={NETWORK_LOGOS[selectedNetwork.key]} style={{ width: '84%', height: '84%' }} resizeMode="contain" />
                                            </View>
                                            <View>
                                                <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#FFFFFF' }}>
                                                    {selectedNetwork.name} Cash Gateway
                                                </Text>
                                                <Text style={{ fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.72)' }}>
                                                    {selectedNetwork.otpLength}-Digit SMS OTP • Direct Wallet Credit
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.24)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}>
                                            <Text style={{ fontSize: 11, fontWeight: '900', color: '#86EFAC' }}>{currentRate}% PAYOUT</Text>
                                        </View>
                                    </View>

                                    {/* Middle: Live Conversion Flow Visual */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 15, padding: 11, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontSize: 9, fontWeight: '800', color: 'rgba(255,255,255,0.68)', letterSpacing: 0.6 }}>AIRTIME VALUE</Text>
                                            <Text style={{ fontSize: 16.5, fontWeight: '900', color: '#FFFFFF', marginTop: 2 }}>
                                                ₦{(numAmount > 0 ? numAmount : 1000).toLocaleString()}
                                            </Text>
                                        </View>

                                        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F5A623', alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 }}>
                                            <Ionicons name="arrow-forward" size={16} color="#060D21" />
                                        </View>

                                        <View style={{ flex: 1, alignItems: 'flex-end' }}>
                                            <Text style={{ fontSize: 9, fontWeight: '800', color: '#86EFAC', letterSpacing: 0.6 }}>YOU RECEIVE</Text>
                                            <Text style={{ fontSize: 17.5, fontWeight: '900', color: '#FDE047', marginTop: 2 }}>
                                                ₦{Math.round(((numAmount > 0 ? numAmount : 1000) * currentRate) / 100).toLocaleString()}
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Live SIM Airtime Balance Pill (Appears Immediately After Step 2!) */}
                                    {airtimeBalance !== null && (
                                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <Ionicons name="checkmark-circle" size={14} color="#4ADE80" />
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                                                    Live SIM Balance Verified
                                                </Text>
                                            </View>
                                            <Text style={{ fontSize: 14, fontWeight: '900', color: '#4ADE80' }}>
                                                ₦{formatNaira(airtimeBalance)}
                                            </Text>
                                        </View>
                                    )}
                                </LinearGradient>
                            </View>
                        </Animated.View>
                    </Animated.View>

                    {/* Session Invalidation / Don't Retry Blindly Warning Banner */}
                    {sessionErrorNote && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#FEF2F2', borderWidth: 1.5, borderColor: '#FCA5A5', borderRadius: 15, padding: 11, marginBottom: 13 }}>
                            <Ionicons name="alert-circle" size={18} color="#DC2626" />
                            <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: '#991B1B', lineHeight: 16 }}>
                                {sessionErrorNote}
                            </Text>
                            <TouchableOpacity onPress={() => setSessionErrorNote(null)}>
                                <Ionicons name="close" size={16} color="#991B1B" />
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* ── 3. STEP 1 CARD: CHOOSE LIVE NETWORK, PHONE & REQUEST OTP ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.step1 = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.step1 = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 13 }, getSpotlightAnimStyle('step1', enter2)]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 13,
                                borderWidth: activeStage === 1 ? 1.5 : 1,
                                borderBottomWidth: 4,
                                borderColor: otpSent ? '#86EFAC' : activeStage === 1 ? '#F5A623' : '#CBD5E1',
                                shadowColor: '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: 0.08,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            {/* Step 1 Header + Start Fresh Button when session is active */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                    <View style={{ width: 22, height: 22, borderRadius: 8, backgroundColor: otpSent ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                        {otpSent ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FDE047' }}>1</Text>}
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#0F172A' }}>
                                            Step 1 • Network & Request OTP
                                        </Text>
                                        <Text style={{ fontSize: 9.5, fontWeight: '600', color: '#64748B' }}>
                                            Only carriers supporting live cash buyback are shown
                                        </Text>
                                    </View>
                                </View>

                                {otpSent && (
                                    <TouchableOpacity
                                        onPress={() => resetSessionToStep1()}
                                        style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#FECACA' }}
                                    >
                                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#DC2626' }}>Start Fresh</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* 3D Floating Live Network Cards */}
                            <View style={{ flexDirection: 'row', gap: 9, marginBottom: 12 }}>
                                {displayNetworks.map((net) => {
                                    const isSel = selectedNetwork.id === net.id;
                                    const livePct = getRateForNetwork(net);
                                    return (
                                        <TouchableOpacity
                                            key={net.id}
                                            onPress={() => handleSelectNetwork(net.id)}
                                            activeOpacity={0.82}
                                            style={{
                                                flex: 1,
                                                borderRadius: 16,
                                                overflow: 'hidden',
                                                borderWidth: isSel ? 2 : 1,
                                                borderBottomWidth: isSel ? 4 : 3,
                                                borderColor: isSel ? net.border : '#CBD5E1',
                                                backgroundColor: isSel ? net.bg : '#FFFFFF',
                                            }}
                                        >
                                            <View style={{ height: 3, backgroundColor: isSel ? net.border : '#E2E8F0' }} />
                                            <View style={{ alignItems: 'center', paddingVertical: 10, paddingHorizontal: 6 }}>
                                                {isSel && (
                                                    <View style={{ position: 'absolute', top: 6, right: 6, width: 16, height: 16, borderRadius: 8, backgroundColor: net.border, alignItems: 'center', justifyContent: 'center' }}>
                                                        <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                                                    </View>
                                                )}
                                                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: isSel ? net.border : '#E2E8F0', marginBottom: 5, overflow: 'hidden' }}>
                                                    <Image source={NETWORK_LOGOS[net.key]} style={{ width: '82%', height: '82%' }} resizeMode="contain" />
                                                </View>
                                                <Text style={{ fontSize: 12, fontWeight: '900', color: isSel ? net.text : '#1E293B' }}>
                                                    {net.name}
                                                </Text>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}>
                                                    <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 5.5, paddingVertical: 1.5, borderRadius: 6 }}>
                                                        <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#166534' }}>{livePct}% Cash</Text>
                                                    </View>
                                                    <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 6 }}>
                                                        <Text style={{ fontSize: 8, fontWeight: '800', color: '#475569' }}>{net.otpLength}d OTP</Text>
                                                    </View>
                                                </View>
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            {/* For Me / For Others Toggle */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>Phone Holding Airtime</Text>
                                <View style={{ flexDirection: 'row', backgroundColor: '#EEF2F7', borderRadius: 10, padding: 2.5, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                    {(['self', 'others'] as const).map((m) => {
                                        const active = purchaseMode === m;
                                        return (
                                            <TouchableOpacity
                                                key={m}
                                                onPress={() => setPurchaseMode(m)}
                                                style={{
                                                    paddingHorizontal: 9,
                                                    paddingVertical: 3.5,
                                                    borderRadius: 7,
                                                    backgroundColor: active ? '#0D1B3E' : 'transparent',
                                                }}
                                            >
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: active ? '#FFFFFF' : '#64748B' }}>
                                                    {m === 'self' ? 'My Line' : 'Other Line'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            {/* 3D Phone Input (Smart +234 & Space Auto-Cleaner — NO maxLength=11 bug!) */}
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    height: 46,
                                    backgroundColor: isPhoneValid ? '#F0FDF4' : '#F8FAFC',
                                    borderRadius: 14,
                                    paddingHorizontal: 10,
                                    borderWidth: 1.5,
                                    borderBottomWidth: 3,
                                    borderColor: isPhoneValid ? '#22C55E' : '#CBD5E1',
                                }}
                            >
                                <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginRight: 8, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
                                    <Image source={NETWORK_LOGOS[selectedNetwork.key]} style={{ width: '80%', height: '80%' }} resizeMode="contain" />
                                </View>
                                <TextInput
                                    value={phone}
                                    onChangeText={(txt) => {
                                        if (purchaseMode === 'self') setPurchaseMode('others');
                                        handlePhoneChange(txt);
                                    }}
                                    placeholder="0803 123 4567"
                                    placeholderTextColor="#94A3B8"
                                    keyboardType="phone-pad"
                                    style={{ flex: 1, fontSize: 15, fontWeight: '900', color: '#0F172A', letterSpacing: 0.4 }}
                                />
                                {phone.length === 0 ? (
                                    <TouchableOpacity onPress={handlePastePhone} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: '#FFFFFF', borderWidth: 1, borderBottomWidth: 2, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
                                        <Ionicons name="clipboard-outline" size={14} color="#475569" />
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity onPress={() => handlePhoneChange('')} style={{ padding: 4 }}>
                                        <Ionicons name="close-circle" size={17} color="#94A3B8" />
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Prefix Mismatch Helper */}
                            {isNetworkMismatch && detectedCarrier && (
                                <View style={{ marginTop: 7, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, padding: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Text style={{ flex: 1, fontSize: 10.5, color: '#92400E', fontWeight: '700' }}>
                                        Prefix {phone.slice(0, 4)} belongs to {detectedCarrier.name}
                                    </Text>
                                    <TouchableOpacity onPress={() => handleSelectNetwork(detectedCarrier.id)} style={{ backgroundColor: '#D97706', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 }}>
                                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>Switch</Text>
                                    </TouchableOpacity>
                                </View>
                            )}

                            {/* Inline Step 1 Send OTP Button */}
                            <TouchableOpacity
                                onPress={handleSendOtp}
                                disabled={loadingOtp || !isPhoneValid}
                                activeOpacity={0.85}
                                style={{
                                    marginTop: 10,
                                    borderRadius: 13,
                                    overflow: 'hidden',
                                    opacity: !isPhoneValid ? 0.55 : 1,
                                    borderBottomWidth: 3,
                                    borderBottomColor: otpSent ? '#15803D' : '#1E40AF',
                                }}
                            >
                                <LinearGradient
                                    colors={otpSent ? ['#16A34A', '#15803D'] : ['#0D1B3E', '#2563EB']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={{ height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                                >
                                    {loadingOtp ? (
                                        <ActivityIndicator color="#FFFFFF" size="small" />
                                    ) : (
                                        <>
                                            <Ionicons name={otpSent ? 'checkmark-circle' : 'send'} size={14} color="#FFFFFF" />
                                            <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' }}>
                                                {otpSent ? `OTP Sent to ${phone} • Resend Fresh` : `Send ${selectedNetwork.otpLength}-Digit OTP to Line`}
                                            </Text>
                                        </>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>
                    </Animated.View>

                    {/* ── 4. STEP 2 CARD: VERIFY SMS OTP & FETCH LIVE SIM BALANCE ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.step2 = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.step2 = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 13 }, getSpotlightAnimStyle('step2', enter3)]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 13,
                                borderWidth: activeStage === 2 ? 2 : 1,
                                borderBottomWidth: 4,
                                borderColor: otpVerified ? '#86EFAC' : activeStage === 2 ? '#7C3AED' : '#CBD5E1',
                                opacity: otpSent || otpVerified ? 1 : 0.72,
                                shadowColor: activeStage === 2 ? '#7C3AED' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: activeStage === 2 ? 0.14 : 0.06,
                                shadowRadius: 10,
                                elevation: activeStage === 2 ? 5 : 2,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                    <View style={{ width: 22, height: 22, borderRadius: 8, backgroundColor: otpVerified ? '#16A34A' : activeStage === 2 ? '#7C3AED' : '#94A3B8', alignItems: 'center', justifyContent: 'center' }}>
                                        {otpVerified ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FFFFFF' }}>2</Text>}
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#0F172A' }}>
                                            Step 2 • Verify {selectedNetwork.otpLength}-Digit SMS OTP
                                        </Text>
                                        <Text style={{ fontSize: 9.5, fontWeight: '600', color: '#64748B' }}>
                                            {otpVerified
                                                ? `Verified • SIM Balance: ₦${formatNaira(airtimeBalance)}`
                                                : otpSent
                                                ? `Enter the ${selectedNetwork.otpLength}-digit code sent to ${phone}`
                                                : 'Complete Step 1 first to unlock OTP verification'}
                                        </Text>
                                    </View>
                                </View>

                                {otpSent && !otpVerified && (
                                    <TouchableOpacity
                                        onPress={handlePasteOtp}
                                        style={{ backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#D8B4FE' }}
                                    >
                                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#6D28D9' }}>Paste OTP</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Segmented Visual OTP Digit Boxes + Clean Input */}
                            <TouchableOpacity
                                activeOpacity={1}
                                onPress={() => otpInputRef.current?.focus()}
                                style={{ position: 'relative', marginBottom: 10 }}
                            >
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 7 }}>
                                    {Array.from({ length: selectedNetwork.otpLength }).map((_, idx) => {
                                        const ch = otp[idx] || '';
                                        const isCursor = otpSent && !otpVerified && idx === otp.length;
                                        return (
                                            <View
                                                key={idx}
                                                style={{
                                                    flex: 1,
                                                    height: 46,
                                                    borderRadius: 13,
                                                    backgroundColor: otpVerified ? '#F0FDF4' : ch ? '#F5F3FF' : '#F8FAFC',
                                                    borderWidth: isCursor ? 2 : 1.5,
                                                    borderBottomWidth: 3,
                                                    borderColor: otpVerified ? '#22C55E' : isCursor || ch ? '#7C3AED' : '#CBD5E1',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                }}
                                            >
                                                <Text style={{ fontSize: 18, fontWeight: '900', color: otpVerified ? '#166534' : '#0F172A' }}>
                                                    {ch || (isCursor ? '|' : '•')}
                                                </Text>
                                            </View>
                                        );
                                    })}
                                </View>
                                <TextInput
                                    ref={otpInputRef}
                                    value={otp}
                                    onChangeText={(txt) => setOtp(txt.replace(/\D/g, '').slice(0, selectedNetwork.otpLength))}
                                    keyboardType="number-pad"
                                    maxLength={selectedNetwork.otpLength}
                                    editable={otpSent && !otpVerified}
                                    caretHidden
                                    style={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        bottom: 0,
                                        opacity: 0.02,
                                    }}
                                />
                            </TouchableOpacity>

                            {otpSent && !otpVerified && (
                                <TouchableOpacity
                                    onPress={handleVerifyOtp}
                                    disabled={loadingVerify || otp.length !== selectedNetwork.otpLength}
                                    activeOpacity={0.85}
                                    style={{
                                        borderRadius: 13,
                                        overflow: 'hidden',
                                        opacity: otp.length !== selectedNetwork.otpLength ? 0.55 : 1,
                                        borderBottomWidth: 3,
                                        borderBottomColor: '#5B21B6',
                                    }}
                                >
                                    <LinearGradient
                                        colors={['#7C3AED', '#5B21B6']}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 0 }}
                                        style={{ height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                                    >
                                        {loadingVerify ? (
                                            <ActivityIndicator color="#FFFFFF" size="small" />
                                        ) : (
                                            <>
                                                <Ionicons name="shield-checkmark" size={15} color="#FFFFFF" />
                                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' }}>
                                                    Verify OTP & Fetch SIM Balance
                                                </Text>
                                            </>
                                        )}
                                    </LinearGradient>
                                </TouchableOpacity>
                            )}
                        </View>
                    </Animated.View>

                    {/* ── 5. STEP 3 CARD: AMOUNT (SUGGESTED FROM BALANCE) & 4-DIGIT SHARE PIN ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.step3 = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.step3 = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('step3')]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 13,
                                borderWidth: activeStage === 3 ? 2 : 1,
                                borderBottomWidth: 4,
                                borderColor: activeStage === 3 ? '#16A34A' : '#CBD5E1',
                                opacity: otpVerified ? 1 : 0.72,
                                shadowColor: activeStage === 3 ? '#16A34A' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: activeStage === 3 ? 0.14 : 0.06,
                                shadowRadius: 10,
                                elevation: activeStage === 3 ? 5 : 2,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                    <View style={{ width: 22, height: 22, borderRadius: 8, backgroundColor: activeStage === 3 ? '#16A34A' : '#94A3B8', alignItems: 'center', justifyContent: 'center' }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FFFFFF' }}>3</Text>
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#0F172A' }}>
                                            Step 3 • Finalise Conversion
                                        </Text>
                                        <Text style={{ fontSize: 9.5, fontWeight: '600', color: '#64748B' }}>
                                            {otpVerified
                                                ? `Min ₦50 • Max ₦${Math.floor(airtimeBalance || 0).toLocaleString()} (Live SIM Balance)`
                                                : 'Unlocks automatically after OTP verification'}
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            {/* Live Balance Banner & Smart Suggested Chips */}
                            {airtimeBalance !== null && (
                                <View style={{ backgroundColor: '#ECFDF5', borderRadius: 13, padding: 10, borderWidth: 1, borderColor: '#A7F3D0', marginBottom: 10 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#065F46' }}>
                                            Available Airtime on {phone}
                                        </Text>
                                        <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#059669' }}>
                                            ₦{formatNaira(airtimeBalance)}
                                        </Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', gap: 6 }}>
                                        {suggestedAmounts.map((val, i) => {
                                            const active = Number(amount) === val;
                                            const isMax = val === Math.floor(airtimeBalance);
                                            return (
                                                <TouchableOpacity
                                                    key={`${val}-${i}`}
                                                    onPress={() => {
                                                        try { Haptics.selectionAsync(); } catch {}
                                                        setAmount(String(val));
                                                    }}
                                                    style={{
                                                        flex: 1,
                                                        paddingVertical: 6,
                                                        borderRadius: 9,
                                                        alignItems: 'center',
                                                        backgroundColor: active ? '#0D1B3E' : '#FFFFFF',
                                                        borderWidth: 1,
                                                        borderColor: active ? '#F5A623' : '#6EE7B7',
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: active ? '#FDE047' : '#065F46' }}>
                                                        {isMax ? `Max` : `₦${val.toLocaleString()}`}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </View>
                            )}

                            {/* Amount Input */}
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', marginBottom: 5 }}>
                                Airtime Amount to Convert (₦)
                            </Text>
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    height: 48,
                                    backgroundColor: numAmount >= 50 ? '#F0FDF4' : '#F8FAFC',
                                    borderRadius: 14,
                                    paddingHorizontal: 11,
                                    borderWidth: 1.5,
                                    borderBottomWidth: 3,
                                    borderColor: airtimeBalance !== null && numAmount > airtimeBalance ? '#EF4444' : numAmount >= 50 ? '#22C55E' : '#CBD5E1',
                                    marginBottom: 11,
                                }}
                            >
                                <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center', marginRight: 9 }}>
                                    <Text style={{ fontSize: 14, fontWeight: '900', color: '#FDE047' }}>₦</Text>
                                </View>
                                <TextInput
                                    value={amount}
                                    onChangeText={(txt) => setAmount(txt.replace(/\D/g, ''))}
                                    placeholder={airtimeBalance ? `50 – ${Math.floor(airtimeBalance)}` : 'Min 50'}
                                    placeholderTextColor="#94A3B8"
                                    keyboardType="number-pad"
                                    style={{ flex: 1, fontSize: 17, fontWeight: '900', color: '#0F172A' }}
                                />
                                {numAmount >= 50 && (
                                    <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 8 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#166534' }}>
                                            +₦{youReceiveAmount.toLocaleString()}
                                        </Text>
                                    </View>
                                )}
                            </View>

                            {/* 4-Digit Share & Sell PIN Input */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>
                                    4-Digit Share & Sell PIN
                                </Text>
                                <TouchableOpacity onPress={() => { safeLayoutAnimation(); setShowPinHelp(v => !v); }}>
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#2563EB' }}>
                                        {showPinHelp ? 'Hide PIN Help' : 'Forgot Share PIN?'}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    height: 48,
                                    backgroundColor: sharePin.length === 4 ? '#F0FDF4' : '#F8FAFC',
                                    borderRadius: 14,
                                    paddingHorizontal: 11,
                                    borderWidth: 1.5,
                                    borderBottomWidth: 3,
                                    borderColor: sharePin.length === 4 ? '#22C55E' : '#CBD5E1',
                                }}
                            >
                                <Ionicons name="lock-closed" size={16} color={sharePin.length === 4 ? '#16A34A' : '#64748B'} style={{ marginRight: 9 }} />
                                <TextInput
                                    value={sharePin}
                                    onChangeText={(txt) => setSharePin(txt.replace(/\D/g, '').slice(0, 4))}
                                    placeholder="4-digit SIM Transfer PIN"
                                    placeholderTextColor="#94A3B8"
                                    secureTextEntry={!showSharePin}
                                    keyboardType="number-pad"
                                    maxLength={4}
                                    style={{ flex: 1, fontSize: 16, fontWeight: '900', color: '#0F172A', letterSpacing: 3 }}
                                />
                                <TouchableOpacity onPress={() => setShowSharePin(v => !v)} style={{ padding: 4 }}>
                                    <Ionicons name={showSharePin ? 'eye-off-outline' : 'eye-outline'} size={18} color="#64748B" />
                                </TouchableOpacity>
                            </View>
                            <Text style={{ fontSize: 9.5, color: '#64748B', fontWeight: '600', marginTop: 4 }}>
                                Note: Your {selectedNetwork.name} Share & Sell PIN is separate from your Abu Mafhal Wallet PIN.
                            </Text>

                            {/* Collapsible Share & Sell PIN Setup Helper */}
                            {showPinHelp && (
                                <View style={{ marginTop: 9, backgroundColor: '#EFF6FF', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#BFDBFE' }}>
                                    <Text style={{ fontSize: 11, fontWeight: '900', color: '#1E3A8A', marginBottom: 4 }}>
                                        How to Set/Reset {selectedNetwork.name} Share & Sell PIN:
                                    </Text>
                                    <Text style={{ fontSize: 10.5, color: '#1E40AF', lineHeight: 16 }}>
                                        Dial <Text style={{ fontWeight: '900' }}>{selectedNetwork.sharePinUssd}</Text> from {phone || 'your SIM'} and follow the prompt to create your 4-digit transfer PIN (default is usually 0000 on MTN).
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => Linking.openURL(`tel:${encodeURIComponent(selectedNetwork.sharePinUssd)}`)}
                                        style={{ marginTop: 7, alignSelf: 'flex-start', backgroundColor: '#1D4ED8', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                                    >
                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#FFFFFF' }}>Dial {selectedNetwork.sharePinUssd}</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                    </Animated.View>

                    {/* ── RECENT CONVERSIONS STRIP ── */}
                    {recentConversions.length > 0 && (
                        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 13, borderWidth: 1, borderBottomWidth: 3, borderColor: '#E2E8F0', marginBottom: 14 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <Ionicons name="time" size={14} color="#0D1B3E" />
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A' }}>Recent Conversions</Text>
                                </View>
                                <TouchableOpacity onPress={() => router.push('/(app)/history')}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#2563EB' }}>History →</Text>
                                </TouchableOpacity>
                            </View>
                            {recentConversions.slice(0, 3).map((tx, idx) => (
                                <View
                                    key={tx.id || idx}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        paddingVertical: 7,
                                        borderTopWidth: idx > 0 ? 1 : 0,
                                        borderTopColor: '#F1F5F9',
                                    }}
                                >
                                    <View style={{ flex: 1, paddingRight: 8 }}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                                            {tx.description}
                                        </Text>
                                        <Text style={{ fontSize: 9.5, color: '#64748B' }}>{tx.reference}</Text>
                                    </View>
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#16A34A' }}>
                                        +₦{Number(tx.amount || 0).toLocaleString()}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {/* Security Footer */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 2, marginBottom: 6 }}>
                        <Ionicons name="shield-checkmark" size={13} color="#059669" />
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>
                            Direct Carrier OTP Verification • Instant Wallet Credit
                        </Text>
                    </View>
                </ScrollView>

                {/* ── 6. DYNAMIC STICKY 3D SPRING ACTION BAR (ABOVE BOTTOM BAR!) ── */}
                <Animated.View
                    style={[
                        s.bottomButtonWrapper,
                        {
                            paddingBottom: hasBottomTabBar
                                ? Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 84
                                : Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 8,
                            backgroundColor: '#FFFFFF',
                            borderTopWidth: 1.5,
                            borderTopColor: stickyEnabled ? 'rgba(245, 166, 35, 0.45)' : '#E2E8F0',
                            shadowColor: '#0D1B3E',
                            shadowOffset: { width: 0, height: -6 },
                            shadowOpacity: 0.10,
                            shadowRadius: 14,
                            elevation: 14,
                        },
                        isWeb && s.webPageContainer,
                    ]}
                >
                    <Animated.View style={{ transform: [{ scale: actionPop }] }}>
                        <TouchableOpacity
                            style={[
                                s.purchaseBtn,
                                {
                                    borderRadius: 17,
                                    overflow: 'hidden',
                                    borderWidth: stickyEnabled ? 1.5 : 0,
                                    borderBottomWidth: stickyEnabled ? 4 : 0,
                                    borderColor: stickyEnabled ? (activeStage === 3 && isTier2Verified ? '#4ADE80' : '#F5A623') : 'transparent',
                                },
                                stickyEnabled && { shadowColor: '#0D1B3E', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 12, elevation: 8 },
                            ]}
                            onPress={handlePrimaryStickyPress}
                            disabled={stickyLoading || !stickyEnabled}
                            activeOpacity={0.85}
                        >
                            {stickyLoading ? (
                                <View style={[s.purchaseBtnGradient, { backgroundColor: '#0D1B3E' }]}>
                                    <ActivityIndicator color="#FDE047" />
                                </View>
                            ) : (
                                <LinearGradient
                                    colors={
                                        !stickyEnabled
                                            ? ['#CBD5E1', '#CBD5E1']
                                            : !isTier2Verified
                                            ? ['#B45309', '#D97706']
                                            : activeStage === 3
                                            ? ['#065F46', '#16A34A']
                                            : ['#060F29', '#0D1B3E', '#1D3E8A']
                                    }
                                    style={s.purchaseBtnGradient}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                >
                                    <Ionicons
                                        name={!isTier2Verified ? 'shield-half' : activeStage === 3 ? 'cash' : 'flash'}
                                        size={16}
                                        color={stickyEnabled ? '#FDE047' : '#64748B'}
                                        style={{ marginRight: 6 }}
                                    />
                                    <Text style={[s.purchaseBtnText, !stickyEnabled && { color: '#475569' }]}>
                                        {stickyLabel}
                                    </Text>
                                    <Ionicons
                                        name="arrow-forward-circle"
                                        size={18}
                                        color={stickyEnabled ? '#FDE047' : '#64748B'}
                                        style={{ marginLeft: 6 }}
                                    />
                                </LinearGradient>
                            )}
                        </TouchableOpacity>
                    </Animated.View>
                </Animated.View>
            </KeyboardAvoidingView>

            {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + LUMINOUS 3D FROSTED LIGHT-GLASS GUIDE ── */}
            {showTour && CASH_TOUR_STEPS[Math.min(tourStep, CASH_TOUR_STEPS.length - 1)] && (() => {
                const safeStep = Math.min(tourStep, CASH_TOUR_STEPS.length - 1);
                const totalSteps = CASH_TOUR_STEPS.length;
                const activeInfo = CASH_TOUR_STEPS[safeStep];
                const progressPct = `${Math.round(((safeStep + 1) / totalSteps) * 100)}%`;

                const cardW = Math.min(windowWidth - 24, 420);
                const cardLeft = Math.round((windowWidth - cardW) / 2);
                const measuredCardH = Math.max(195, Math.min(tooltipHeight, winHeight - 100));

                const rect = spotRect || {
                    x: Math.round(windowWidth / 2 - 90),
                    y: 110,
                    width: 180,
                    height: 60,
                };
                const targetCenterX = rect.x + rect.width / 2;
                const isWalletStep = activeInfo.key === 'wallet';
                const safeBottomDock = isWebDesktop ? 26 : Math.max(insets.bottom, 14) + 18;
                const maxTop = Math.max(72, winHeight - safeBottomDock - measuredCardH);

                const useTopPosition = isWalletStep && (rect.y + rect.height + 16) <= maxTop;
                const anchoredTop = Math.max(72, Math.min(maxTop, rect.y + rect.height + 16));
                const arrowLeft = Math.max(24, Math.min(cardW - 42, Math.round(targetCenterX - cardLeft - 9)));

                return (
                    <Modal visible={showTour} transparent animationType="none" statusBarTranslucent onRequestClose={closeTour}>
                        <View pointerEvents="box-none" style={{ flex: 1, position: 'relative' }}>
                            {spotRect && (
                                <>
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, spotRect.y), backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y + spotRect.height, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: 0, width: Math.max(0, spotRect.x), height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: spotRect.x + spotRect.width, right: 0, height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                </>
                            )}

                            {spotRect && (
                                <Animated.View
                                    pointerEvents="none"
                                    style={{
                                        position: 'absolute',
                                        left: spotX,
                                        top: spotY,
                                        width: spotW,
                                        height: spotH,
                                        borderRadius: 20,
                                        borderWidth: 2.5,
                                        borderColor: activeInfo.accentColor,
                                        shadowColor: activeInfo.accentColor,
                                        shadowOffset: { width: 0, height: 0 },
                                        shadowOpacity: 0.65,
                                        shadowRadius: 18,
                                        elevation: 18,
                                        zIndex: 101,
                                    }}
                                >
                                    <Animated.View
                                        style={{
                                            position: 'absolute',
                                            top: -6,
                                            left: -6,
                                            right: -6,
                                            bottom: -6,
                                            borderRadius: 26,
                                            borderWidth: 3,
                                            borderColor: activeInfo.accentColor,
                                            opacity: radarOpacity,
                                            transform: [{ scale: radarScale }],
                                        }}
                                    />

                                    <View style={{ position: 'absolute', top: -3, left: -3, width: 16, height: 16, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderTopLeftRadius: 8 }} />
                                    <View style={{ position: 'absolute', top: -3, right: -3, width: 16, height: 16, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderTopRightRadius: 8 }} />
                                    <View style={{ position: 'absolute', bottom: -3, left: -3, width: 16, height: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderBottomLeftRadius: 8 }} />
                                    <View style={{ position: 'absolute', bottom: -3, right: -3, width: 16, height: 16, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderBottomRightRadius: 8 }} />

                                    <View
                                        style={{
                                            position: 'absolute',
                                            top: spotRect.y > 32 ? -13 : undefined,
                                            bottom: spotRect.y <= 32 ? -13 : undefined,
                                            left: 12,
                                            backgroundColor: activeInfo.accentColor,
                                            paddingHorizontal: 9,
                                            paddingVertical: 2.5,
                                            borderRadius: 10,
                                            borderWidth: 1.5,
                                            borderColor: '#FFFFFF',
                                            shadowColor: '#000',
                                            shadowOffset: { width: 0, height: 2 },
                                            shadowOpacity: 0.2,
                                            shadowRadius: 4,
                                            elevation: 6,
                                        }}
                                    >
                                        <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.6 }} numberOfLines={1}>
                                            ✨ {activeInfo.tag}
                                        </Text>
                                    </View>
                                </Animated.View>
                            )}

                            <Animated.View
                                onLayout={(e) => {
                                    const h = Math.ceil(e.nativeEvent.layout.height);
                                    if (h > 80 && Math.abs(h - tooltipHeight) > 4) setTooltipHeight(h);
                                }}
                                style={[
                                    {
                                        position: 'absolute',
                                        left: cardLeft,
                                        ...(useTopPosition ? { top: anchoredTop } : { bottom: safeBottomDock }),
                                        width: cardW,
                                        zIndex: 105,
                                        elevation: 26,
                                        opacity: tooltipFade,
                                        transform: [{ translateY: tooltipSlide }, { scale: tooltipScale }],
                                    },
                                ]}
                            >
                                <Animated.View style={{ marginLeft: arrowLeft, marginBottom: -8, zIndex: 4, transform: [{ translateY: arrowBounce }] }}>
                                    <View
                                        style={{
                                            width: 18,
                                            height: 18,
                                            backgroundColor: 'rgba(255, 255, 255, 0.96)',
                                            borderTopWidth: 2,
                                            borderLeftWidth: 2,
                                            borderColor: activeInfo.accentColor + '85',
                                            borderTopLeftRadius: 4,
                                            transform: [{ rotate: '45deg' }],
                                        }}
                                    />
                                </Animated.View>

                                <LinearGradient
                                    colors={['rgba(255, 255, 255, 0.96)', 'rgba(246, 250, 255, 0.92)', 'rgba(255, 251, 240, 0.95)']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={[
                                        {
                                            borderRadius: 26,
                                            padding: 17,
                                            borderWidth: 1.5,
                                            borderColor: 'rgba(255, 255, 255, 0.98)',
                                            borderBottomWidth: 5,
                                            borderBottomColor: activeInfo.accentColor + '88',
                                            shadowColor: '#0D1B3E',
                                            shadowOffset: { width: 0, height: 14 },
                                            shadowOpacity: 0.2,
                                            shadowRadius: 28,
                                            elevation: 20,
                                            overflow: 'hidden',
                                        },
                                        Platform.OS === 'web'
                                            ? ({
                                                  backdropFilter: 'blur(28px) saturate(195%)',
                                                  WebkitBackdropFilter: 'blur(28px) saturate(195%)',
                                                  boxShadow: '0 20px 48px rgba(13, 27, 62, 0.18), inset 0 1.5px 0 rgba(255, 255, 255, 0.98)',
                                              } as any)
                                            : {},
                                    ]}
                                >
                                    <Animated.View
                                        pointerEvents="none"
                                        style={{
                                            position: 'absolute',
                                            top: -40,
                                            bottom: -40,
                                            width: 64,
                                            backgroundColor: 'rgba(255, 255, 255, 0.58)',
                                            transform: [{ translateX: glintAnim }, { rotate: '20deg' }],
                                        }}
                                    />
                                    <View pointerEvents="none" style={{ position: 'absolute', top: -28, right: -24, width: 112, height: 112, borderRadius: 56, backgroundColor: activeInfo.accentColor + '16' }} />
                                    <View pointerEvents="none" style={{ position: 'absolute', bottom: -34, left: -20, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(245, 166, 35, 0.13)' }} />

                                    <View style={{ height: 4.5, borderRadius: 4, backgroundColor: 'rgba(13, 27, 62, 0.08)', marginBottom: 12, overflow: 'hidden' }}>
                                        <LinearGradient colors={activeInfo.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: progressPct as any, height: '100%', borderRadius: 4 }} />
                                    </View>

                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                            <LinearGradient
                                                colors={activeInfo.accent}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={{
                                                    width: 44,
                                                    height: 44,
                                                    borderRadius: 15,
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    borderWidth: 1.5,
                                                    borderColor: 'rgba(255, 255, 255, 0.8)',
                                                    shadowColor: activeInfo.accentColor,
                                                    shadowOffset: { width: 0, height: 6 },
                                                    shadowOpacity: 0.38,
                                                    shadowRadius: 10,
                                                    elevation: 6,
                                                }}
                                            >
                                                <Ionicons name={activeInfo.icon} size={20} color="#FFFFFF" />
                                            </LinearGradient>

                                            <View style={{ flex: 1 }}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <View style={{ backgroundColor: activeInfo.accentColor + '18', borderWidth: 1, borderColor: activeInfo.accentColor + '38', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 }}>
                                                        <Text style={{ fontSize: 9, fontWeight: '900', color: activeInfo.accentColor, letterSpacing: 0.7 }}>
                                                            {activeInfo.tag}
                                                        </Text>
                                                    </View>
                                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B' }}>
                                                        Step {safeStep + 1} of {totalSteps}
                                                    </Text>
                                                </View>
                                                <Text style={{ fontSize: 15.5, fontWeight: '900', color: '#0A1633', marginTop: 2 }} numberOfLines={1}>
                                                    {activeInfo.title}
                                                </Text>
                                            </View>
                                        </View>

                                        <TouchableOpacity
                                            onPress={closeTour}
                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            style={{ backgroundColor: 'rgba(13, 27, 62, 0.06)', borderWidth: 1, borderColor: 'rgba(13, 27, 62, 0.1)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginLeft: 6 }}
                                        >
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569' }}>Skip</Text>
                                        </TouchableOpacity>
                                    </View>

                                    <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 19, fontWeight: '500', marginBottom: 14 }}>
                                        {activeInfo.desc}
                                    </Text>

                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                                            {CASH_TOUR_STEPS.map((stItem, idx) => {
                                                const isDotActive = safeStep === idx;
                                                return (
                                                    <TouchableOpacity
                                                        key={stItem.key}
                                                        onPress={() => setTourStep(idx)}
                                                        hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                                                        style={{ width: isDotActive ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: isDotActive ? activeInfo.accentColor : 'rgba(13, 27, 62, 0.16)' }}
                                                    />
                                                );
                                            })}
                                        </View>

                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                            {safeStep > 0 && (
                                                <TouchableOpacity
                                                    onPress={() => setTourStep((st) => Math.max(0, st - 1))}
                                                    activeOpacity={0.82}
                                                    style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, backgroundColor: 'rgba(255, 255, 255, 0.9)', borderWidth: 1, borderBottomWidth: 3, borderColor: '#CBD5E1' }}
                                                >
                                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>← Back</Text>
                                                </TouchableOpacity>
                                            )}

                                            <TouchableOpacity
                                                onPress={() => {
                                                    if (safeStep < totalSteps - 1) setTourStep((st) => st + 1);
                                                    else closeTour();
                                                }}
                                                activeOpacity={0.88}
                                                style={{ borderRadius: 13, overflow: 'hidden', borderBottomWidth: 3, borderBottomColor: '#B45309', shadowColor: '#F5A623', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.34, shadowRadius: 10, elevation: 6 }}
                                            >
                                                <LinearGradient
                                                    colors={['#FCD34D', '#F5A623', '#D97706']}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={{ paddingHorizontal: 15, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                                                >
                                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0A1633' }}>
                                                        {safeStep < totalSteps - 1 ? 'Next' : 'Start Converting'}
                                                    </Text>
                                                    <Ionicons name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'} size={14} color="#0A1633" />
                                                </LinearGradient>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </LinearGradient>
                            </Animated.View>
                        </View>
                    </Modal>
                );
            })()}

            {/* Final Step 3 Conversion Confirmation Modal */}
            <TransactionConfirmationModal
                visible={showConfirmation}
                onClose={() => setShowConfirmation(false)}
                onConfirm={handleFinaliseConversion}
                title="Confirm Airtime to Cash"
                network={selectedNetwork.key}
                details={[
                    { label: 'Service', value: 'Airtime ➔ Wallet Cash' },
                    { label: 'Carrier Network', value: selectedNetwork.name },
                    { label: 'Verified Phone Line', value: phone },
                    { label: 'Airtime to Convert', value: `₦${formatNaira(numAmount)}`, isAmount: true },
                    { label: 'Live Buyback Rate', value: `${currentRate}% Payout` },
                    { label: 'Wallet Cash Credited', value: `+₦${formatNaira(youReceiveAmount)}`, isTotal: true },
                ]}
            />

            {/* Executive Brand Alert Modal */}
            <BrandAlertModal
                visible={brandAlert.visible}
                title={brandAlert.title}
                message={brandAlert.message}
                type={brandAlert.type}
                buttonText={brandAlert.buttonText || 'OK'}
                onClose={() => {
                    const cb = brandAlert.onConfirm;
                    setBrandAlert(prev => ({ ...prev, visible: false }));
                    if (cb) cb();
                }}
                showCancel={brandAlert.showCancel}
                cancelText={brandAlert.cancelText}
                onCancel={() => {
                    const cb = brandAlert.onCancel;
                    setBrandAlert(prev => ({ ...prev, visible: false }));
                    if (cb) cb();
                }}
            />
        </View>
    );
}

export default function AirtimeToCashScreen() {
    return (
        <ErrorBoundary
            fallbackTitle="Unable to Load Airtime to Cash"
            fallbackSubtitle="An unexpected error occurred while rendering Airtime to Cash. Tap below to retry."
        >
            <AirtimeToCashContent />
        </ErrorBoundary>
    );
}

const s = StyleSheet.create({
    pageWrapper: {
        flex: 1,
        backgroundColor: '#F4F7FC',
    },
    webPageContainer: {
        width: '100%',
        maxWidth: 680,
        alignSelf: 'center',
    },
    bottomButtonWrapper: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        paddingHorizontal: 16,
        paddingTop: 12,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
    },
    purchaseBtn: {
        width: '100%',
        height: 52,
    },
    purchaseBtnGradient: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
    },
    purchaseBtnText: {
        fontSize: 14.5,
        fontWeight: '900',
        color: '#FFFFFF',
        letterSpacing: 0.2,
    },
});
