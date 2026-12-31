import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    TextInput,
    ScrollView,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    LayoutAnimation,
    Image,
    Modal,
    Animated,
    Easing,
    RefreshControl,
    UIManager,
    useWindowDimensions,
} from 'react-native';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../services/api';
import { supabase } from '../../services/supabase';
import { createAppNotification } from '../../services/notificationsHelper';
import SecurityModal from '../../components/SecurityModal';
import TransactionConfirmationModal from '../../components/TransactionConfirmationModal';
import DynamicBanners from '../../components/DynamicBanners';
import BrandAlertModal, { AlertType, BrandAlertState } from '../../components/BrandAlertModal';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import { ReceiptData } from '../../services/receiptGenerator';
import ErrorBoundary from '../../components/ErrorBoundary';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

const ELECTRICITY_PRESETS = [1000, 2000, 3000, 5000, 10000, 20000];

const formatNaira = (val: number | string | null | undefined): string => {
    const num = Number(val || 0);
    if (!Number.isFinite(num)) return '0.00';
    try {
        return num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
        return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
};

const formatMeterToken = (raw: string): string => {
    const clean = String(raw || '').replace(/[^0-9A-Za-z]/g, '');
    if (clean.length === 20 && /^\d+$/.test(clean)) {
        return clean.replace(/(.{4})/g, '$1-').replace(/-$/, '');
    }
    return raw;
};

const safeLayoutAnimation = () => {
    try {
        if (Platform.OS !== 'web' && LayoutAnimation?.configureNext && LayoutAnimation?.Presets?.easeInEaseOut) {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        }
    } catch {}
};

function BillsScreenContent() {
    const router = useRouter();
    const params = useLocalSearchParams<{ tab?: string }>();
    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: winHeight } = useWindowDimensions();
    const isWeb = Platform.OS === 'web';
    const isWebDesktop = isWeb && windowWidth >= 768;
    const hasBottomTabBar = !isWebDesktop;
    const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;

    const initialTab = params?.tab === 'tv' ? 'tv' : 'electricity';
    const [category, setCategory] = useState<'electricity' | 'tv'>(initialTab);
    const [meterType, setMeterType] = useState<'prepaid' | 'postpaid'>('prepaid');
    const [provider, setProvider] = useState('');
    const [customerId, setCustomerId] = useState('');
    const [amount, setAmount] = useState('');

    // API State
    const [loading, setLoading] = useState(false);
    const [loadingProviders, setLoadingProviders] = useState(true);
    const [loadingPackages, setLoadingPackages] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [verifiedName, setVerifiedName] = useState<string | null>(null);
    const [verifiedAddress, setVerifiedAddress] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [balance, setBalance] = useState<number | null>(null);
    const [providers, setProviders] = useState<any[]>([]);
    const [providerSearch, setProviderSearch] = useState('');

    // TV Specific
    const [tvPackages, setTvPackages] = useState<any[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedPackage, setSelectedPackage] = useState<any>(null);

    // Recent Beneficiaries & Past Bill Transactions
    const [recentMeters, setRecentMeters] = useState<any[]>([]);
    const [recentSmartCards, setRecentSmartCards] = useState<any[]>([]);
    const [recentBills, setRecentBills] = useState<any[]>([]);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Prevent resetting customerId/verifiedName when selecting from Recent Saved Chips
    const skipProviderResetRef = useRef(false);

    // Modals & Success Token Receipt
    const [showSecurityModal, setShowSecurityModal] = useState(false);
    const [showConfirmation, setShowConfirmation] = useState(false);
    const [receiptData, setReceiptData] = useState<{
        category: 'electricity' | 'tv';
        providerName: string;
        providerLogo?: string;
        customerId: string;
        customerName: string;
        customerAddress?: string;
        amount: number;
        meterType?: string;
        packageName?: string;
        token?: string;
        units?: string;
        reference: string;
    } | null>(null);
    const [exportReceipt, setExportReceipt] = useState<ReceiptData | null>(null);

    // Brand Alert Modal
    const [brandAlert, setBrandAlert] = useState<BrandAlertState>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
        buttonText: 'OK',
    });

    // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine ──
    type BillsTourKey = 'wallet' | 'preview' | 'providers' | 'verify' | 'pay';
    type SpotRect = { x: number; y: number; width: number; height: number };
    const [showTour, setShowTour] = useState(false);
    const [tourStep, setTourStep] = useState(0);
    const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
    const [tooltipHeight, setTooltipHeight] = useState<number>(232);
    const scrollViewRef = useRef<ScrollView | null>(null);
    const scrollOffsetRef = useRef<number>(0);
    const headerBottomRef = useRef<number>(215);
    const targetRefs = useRef<Partial<Record<BillsTourKey, any>>>({});
    const sectionYRef = useRef<{ preview: number; providers: number; verify: number }>({
        preview: 0,
        providers: 190,
        verify: 420,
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
    const presetBounce = useRef(new Animated.Value(1)).current;
    const payPop = useRef(new Animated.Value(1)).current;
    const progressAnim = useRef(new Animated.Value(0)).current;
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

    const triggerPresetBounce = () => {
        presetBounce.setValue(0.89);
        payPop.setValue(0.95);
        Animated.parallel([
            Animated.spring(presetBounce, { toValue: 1, friction: 4.8, tension: 120, useNativeDriver: Platform.OS !== 'web' }),
            Animated.spring(payPop, { toValue: 1, friction: 5.5, tension: 110, useNativeDriver: Platform.OS !== 'web' }),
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

    const handleCopyText = async (value: string, key: string) => {
        const clean = String(value || '').trim();
        if (!clean) return;
        try {
            await Clipboard.setStringAsync(clean);
            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            setCopiedKey(key);
            setTimeout(() => {
                setCopiedKey(prev => (prev === key ? null : prev));
            }, 2200);
        } catch {}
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
            Animated.timing(heroSheen, { toValue: 460, duration: 880, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }).start();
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

    // Load wallet balance, recents & bill history
    const fetchUserAndHistory = useCallback(async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;
            await Promise.allSettled([
                supabase
                    .from('profiles')
                    .select('balance')
                    .eq('id', user.id)
                    .maybeSingle()
                    .then(({ data: prof }) => {
                        if (prof) setBalance(Number(prof.balance || 0));
                    }),
                supabase
                    .from('transactions')
                    .select('id, type, amount, reference, description, status, created_at')
                    .eq('user_id', user.id)
                    .in('type', ['electricity', 'tv', 'cable', 'bills'])
                    .order('created_at', { ascending: false })
                    .limit(5)
                    .then(({ data: txns }) => {
                        if (txns && Array.isArray(txns)) setRecentBills(txns);
                    }),
            ]);
        } catch (e) {
            console.warn('[Bills] User fetch warning:', e);
        }
    }, []);

    const loadRecents = useCallback(async () => {
        try {
            const [metersStr, cardsStr] = await Promise.all([
                AsyncStorage.getItem('@recent_meters'),
                AsyncStorage.getItem('@recent_cards'),
            ]);
            if (metersStr) setRecentMeters(JSON.parse(metersStr));
            if (cardsStr) setRecentSmartCards(JSON.parse(cardsStr));
        } catch {}
    }, []);

    const loadProviders = useCallback(async (targetCat: 'electricity' | 'tv') => {
        setLoadingProviders(true);
        try {
            const data = targetCat === 'electricity'
                ? await api.electricity.getProviders()
                : await api.tv.getProviders();
            setProviders(Array.isArray(data) ? data : []);
        } catch (e) {
            console.warn('[Bills] Providers load warning:', e);
            setProviders([]);
        } finally {
            setLoadingProviders(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        fetchUserAndHistory();
        loadRecents();
    }, [fetchUserAndHistory, loadRecents]);

    useEffect(() => {
        loadProviders(category);
    }, [category, loadProviders]);

    const saveRecent = async (name: string, id: string, prov: string) => {
        try {
            if (category === 'electricity') {
                const updated = [{ name, id, provider: prov, meterType }, ...recentMeters.filter(m => m.id !== id)].slice(0, 6);
                setRecentMeters(updated);
                await AsyncStorage.setItem('@recent_meters', JSON.stringify(updated));
            } else {
                const updated = [{ name, id, provider: prov }, ...recentSmartCards.filter(c => c.id !== id)].slice(0, 6);
                setRecentSmartCards(updated);
                await AsyncStorage.setItem('@recent_cards', JSON.stringify(updated));
            }
        } catch {}
    };

    const loadTvPackages = useCallback(async (prov: string) => {
        setLoadingPackages(true);
        try {
            const pkgs = await api.tv.getPackages(prov);
            setTvPackages(Array.isArray(pkgs) ? pkgs : []);
        } catch (e) {
            console.warn('[Bills] TV packages error:', e);
            setTvPackages([]);
        } finally {
            setLoadingPackages(false);
        }
    }, []);

    // When provider changes, clear ID/package UNLESS triggered by a 1-tap Recent Chip
    useEffect(() => {
        if (skipProviderResetRef.current) {
            skipProviderResetRef.current = false;
            if (category === 'tv' && provider) {
                loadTvPackages(provider);
            }
            return;
        }
        setVerifiedName(null);
        setVerifiedAddress(null);
        setErrorMsg(null);
        setCustomerId('');
        setAmount('');
        setSelectedPackage(null);
        setSearchQuery('');

        if (category === 'tv' && provider) {
            loadTvPackages(provider);
        }
    }, [provider, category, loadTvPackages]);

    const switchCategory = (newCat: 'electricity' | 'tv') => {
        if (newCat === category) return;
        try { Haptics.selectionAsync(); } catch {}
        safeLayoutAnimation();
        setCategory(newCat);
        setProvider('');
        setCustomerId('');
        setAmount('');
        setVerifiedName(null);
        setVerifiedAddress(null);
        setErrorMsg(null);
        setSelectedPackage(null);
        setProviderSearch('');
        setSearchQuery('');
        triggerHeroPop();
    };

    const handleSelectProvider = (provId: string) => {
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        safeLayoutAnimation();
        setProvider(provId);
        triggerHeroPop();
    };

    const verifyCustomer = async (forcedId?: string, forcedProv?: string) => {
        const rawId = String(forcedId || customerId).trim();
        const currentId = (category === 'electricity' && meterType === 'postpaid')
            ? rawId.replace(/[^0-9A-Za-z/-]/g, '').trim()
            : rawId.replace(/\D/g, '').trim();
        const currentProv = forcedProv || provider;
        if (!currentProv) {
            showAlert('Select Provider', `Please choose ${category === 'electricity' ? 'an Electricity DISCO' : 'a Cable TV provider'} first.`, 'info');
            return;
        }
        if (currentId.length < 6) {
            showAlert('Invalid Number', `Please enter a valid ${category === 'electricity' ? 'Meter Number' : 'SmartCard / IUC Number'}.`, 'error');
            return;
        }

        setVerifying(true);
        setErrorMsg(null);
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}

        try {
            const res = category === 'electricity'
                ? await api.electricity.verifyMeter(currentId, currentProv, meterType)
                : await api.tv.verifySmartCard(currentId, currentProv);

            if (res.isValid) {
                const name = res.customerName || (category === 'electricity' ? 'VERIFIED METER CUSTOMER' : 'VERIFIED SUBSCRIBER');
                safeLayoutAnimation();
                setVerifiedName(name);
                setVerifiedAddress((res as any).address || null);
                setErrorMsg(null);
                saveRecent(name, currentId, currentProv);
                triggerHeroPop();
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            } else {
                setErrorMsg(res.message || 'Verification failed. Double-check the number and provider.');
                setVerifiedName(null);
                setVerifiedAddress(null);
            }
        } catch (e: any) {
            setErrorMsg(e?.message || 'Unable to verify customer ID right now.');
            setVerifiedName(null);
            setVerifiedAddress(null);
        } finally {
            setVerifying(false);
        }
    };

    const handleRecentSelect = (recent: any) => {
        try { Haptics.selectionAsync(); } catch {}
        safeLayoutAnimation();
        skipProviderResetRef.current = true;
        setProvider(recent.provider);
        setCustomerId(recent.id);
        setVerifiedName(recent.name);
        if (recent.meterType === 'postpaid' || recent.meterType === 'prepaid') {
            setMeterType(recent.meterType);
        }
        setErrorMsg(null);
        triggerHeroPop();
    };

    const handlePasteCustomerId = async () => {
        try {
            const raw = await Clipboard.getStringAsync();
            const cleaned = (category === 'electricity' && meterType === 'postpaid')
                ? String(raw || '').replace(/[^0-9A-Za-z/-]/g, '').trim()
                : String(raw || '').replace(/\D/g, '').trim();
            if (cleaned) {
                setCustomerId(cleaned);
                setVerifiedName(null);
                setVerifiedAddress(null);
                setErrorMsg(null);
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            }
        } catch {}
    };

    const selectedProviderObj = useMemo(
        () => providers.find(p => p.id === provider) || null,
        [providers, provider]
    );

    const filteredProviders = useMemo(() => {
        const q = providerSearch.trim().toLowerCase();
        if (!q) return providers;
        return providers.filter(p => String(p.name || '').toLowerCase().includes(q) || String(p.id || '').toLowerCase().includes(q));
    }, [providers, providerSearch]);

    const filteredPackages = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return tvPackages;
        return tvPackages.filter(pkg => String(pkg.name || '').toLowerCase().includes(q));
    }, [tvPackages, searchQuery]);

    const numAmount = Number(amount || 0);
    const isAmountReady = category === 'electricity' ? numAmount >= 500 : Boolean(selectedPackage && numAmount > 0);
    const isSufficientBalance = balance === null || numAmount <= 0 || balance >= numAmount;
    const balanceCoveragePct = balance !== null && numAmount > 0 ? Math.min(100, Math.round((balance / numAmount) * 100)) : 100;
    const shortfallAmount = balance !== null && numAmount > balance ? Math.ceil(numAmount - balance) : 0;
    const isPayReady = Boolean(provider && customerId.length >= 6 && verifiedName && isAmountReady && isSufficientBalance && !loading);

    // Live header progress track
    useEffect(() => {
        const doneCount = (provider ? 1 : 0) + (verifiedName ? 1 : 0) + (isAmountReady ? 1 : 0);
        Animated.timing(progressAnim, {
            toValue: doneCount / 3,
            duration: 280,
            useNativeDriver: false,
        }).start();
    }, [provider, verifiedName, isAmountReady, progressAnim]);

    const handleContinue = () => {
        if (!provider) {
            showAlert('Select Provider', `Please select a ${category === 'electricity' ? 'DISCO provider' : 'Cable TV provider'} first.`, 'info');
            return;
        }
        if (!customerId || customerId.length < 6) {
            showAlert('Missing Number', `Please enter your ${category === 'electricity' ? 'Meter Number' : 'SmartCard / IUC Number'}.`, 'error');
            return;
        }
        if (!verifiedName) {
            showAlert(
                'Verify Customer First',
                `Please verify your ${category === 'electricity' ? 'Meter Number' : 'SmartCard / IUC Number'} so we confirm the right account before debiting.`,
                'info',
                'Verify Now',
                () => verifyCustomer(),
                true,
                'Cancel'
            );
            return;
        }
        if (category === 'electricity' && (numAmount < 500 || numAmount > 500000)) {
            showAlert('Amount Out of Range', 'Electricity bill amount must be between ₦500 and ₦500,000.', 'error');
            return;
        }
        if (category === 'tv' && !selectedPackage) {
            showAlert('Select Bouquet', 'Please pick a Cable TV bouquet package to continue.', 'info');
            return;
        }
        if (balance !== null && numAmount > balance) {
            showAlert(
                'Insufficient Wallet Balance',
                `Your balance (₦${formatNaira(balance)}) cannot cover ₦${formatNaira(numAmount)}. Please fund your wallet.`,
                'warning',
                'Fund Wallet',
                () => router.push('/(app)/wallet'),
                true,
                'Cancel'
            );
            return;
        }
        setShowConfirmation(true);
    };

    const processPayment = async () => {
        setShowSecurityModal(false);
        setLoading(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Session expired. Please sign in again.');

            let result: any;
            if (category === 'electricity') {
                result = await api.electricity.purchase(user.id, {
                    provider,
                    providerName: selectedProviderObj?.name,
                    providerLogo: selectedProviderObj?.remoteLogo || (typeof selectedProviderObj?.logo === 'string' ? selectedProviderObj.logo : undefined),
                    customerName: verifiedName || undefined,
                    customerAddress: verifiedAddress || undefined,
                    meterNumber: customerId,
                    amount: numAmount,
                    meterType,
                });
            } else {
                result = await api.tv.purchase(user.id, {
                    provider,
                    smartCard: customerId,
                    packageId: selectedPackage.id,
                    amount: numAmount,
                    packageName: selectedPackage.name,
                    customerName: verifiedName || undefined,
                });
            }

            if (result?.success) {
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                const provLabel = selectedProviderObj?.name || provider.toUpperCase();
                const refId = String(result?.reference || result?.data?.orderid || `BILL-${Date.now()}`);
                const elecToken = result?.token || result?.data?.metertoken || result?.data?.token || '';
                const elecUnits = result?.units || result?.data?.units || '';

                await createAppNotification(
                    user.id,
                    `${category === 'electricity' ? 'Electricity' : 'Cable TV'} Payment Successful`,
                    `Paid ₦${numAmount.toLocaleString()} for ${provLabel} (${customerId}).${elecToken ? ` Token: ${elecToken}${elecUnits ? ` (${elecUnits})` : ''}` : ''}`,
                    'bills',
                    'normal',
                    { route: '/(app)/history' }
                ).catch(() => null);

                fetchUserAndHistory();

                setReceiptData({
                    category,
                    providerName: provLabel,
                    providerLogo: selectedProviderObj?.remoteLogo || (typeof selectedProviderObj?.logo === 'string' ? selectedProviderObj.logo : undefined),
                    customerId,
                    customerName: verifiedName || customerId,
                    customerAddress: verifiedAddress || undefined,
                    amount: numAmount,
                    meterType: category === 'electricity' ? meterType.toUpperCase() : undefined,
                    packageName: category === 'tv' ? selectedPackage?.name : undefined,
                    token: elecToken ? String(elecToken) : undefined,
                    units: elecUnits ? String(elecUnits) : undefined,
                    reference: refId,
                });
            } else {
                throw new Error(result?.message || 'Bill payment could not be completed.');
            }
        } catch (e: any) {
            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
            fetchUserAndHistory();
            showAlert(
                'Payment Unsuccessful',
                `${e?.message || 'Unable to process utility bill.'}\n\n🛡️ Zero-Deduction Protection: Failed orders are never charged.`,
                'error'
            );
        } finally {
            setLoading(false);
        }
    };

    // ── 5-STEP LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ──
    const BILLS_TOUR_STEPS = useMemo(
        () => [
            {
                key: 'wallet' as BillsTourKey,
                icon: 'wallet' as const,
                accent: ['#F5A623', '#D4890E'] as [string, string],
                accentColor: '#D97706',
                tag: 'PAY BILLS HUB',
                title: 'Electricity & Cable TV Switch',
                desc: 'Check your live wallet balance and switch seamlessly between PHCN Electricity tokens and Cable TV bouquets (DStv, GOtv, StarTimes, Showmax).',
            },
            {
                key: 'preview' as BillsTourKey,
                icon: 'flash' as const,
                accent: ['#8B5CF6', '#6D28D9'] as [string, string],
                accentColor: '#7C3AED',
                tag: '3D LIVE SUMMARY',
                title: 'Interactive 3D Bill Card',
                desc: 'Watch your 3D Utility Card update live with your DISCO/TV logo, verified owner name, meter type, bouquet, and instant total.',
            },
            {
                key: 'providers' as BillsTourKey,
                icon: 'apps' as const,
                accent: ['#0EA5E9', '#0369A1'] as [string, string],
                accentColor: '#0284C7',
                tag: 'STEP 1 • PROVIDER',
                title: 'Pick DISCO or TV Carrier',
                desc: 'Tap your Electricity DISCO (IKEDC, EKEDC, AEDC, KEDCO, etc.) & choose Prepaid/Postpaid, or pick DStv, GOtv, StarTimes & Showmax.',
            },
            {
                key: 'verify' as BillsTourKey,
                icon: 'shield-checkmark' as const,
                accent: ['#10B981', '#047857'] as [string, string],
                accentColor: '#059669',
                tag: 'STEP 2 • VERIFY ID',
                title: 'Instant Meter / IUC Lookup',
                desc: 'Paste your Meter or SmartCard number (or tap a saved recent meter) and tap Verify to confirm the exact customer name before paying!',
            },
            {
                key: 'pay' as BillsTourKey,
                icon: 'checkmark-done-circle' as const,
                accent: ['#0D1B3E', '#2563EB'] as [string, string],
                accentColor: '#2563EB',
                tag: 'STEP 3 • INSTANT PAY',
                title: 'Instant Token & Reconnection',
                desc: 'Tap Confirm & Pay below, authorize with your 4-digit PIN, and get your 20-digit PHCN meter token (with 1-tap Copy) or TV renewal instantly!',
            },
        ],
        []
    );

    const measureTarget = useCallback(
        (key: BillsTourKey, rawForScroll = false): Promise<SpotRect | null> => {
            return new Promise((resolve) => {
                const node = targetRefs.current[key];
                if (!node) {
                    resolve(null);
                    return;
                }

                const pad = 6;
                const isScrollSection = key === 'preview' || key === 'providers' || key === 'verify';
                const minTopEdge = isScrollSection ? Math.max(headerBottomRef.current - 2, 160) : 6;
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
                    const maxCapH = isScrollSection ? Math.round(winHeight * 0.36) : Math.round(winHeight * 0.44);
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
        const safeIdx = Math.min(tourStep, Math.max(0, BILLS_TOUR_STEPS.length - 1));
        const activeStep = BILLS_TOUR_STEPS[safeIdx];
        const activeKey = activeStep?.key;

        const isFixedOrTop = activeKey === 'wallet' || activeKey === 'preview' || activeKey === 'pay';
        const scrollTargetIntoView = async () => {
            if (activeKey === 'wallet' || activeKey === 'preview') {
                scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                return;
            }
            if (!activeKey || activeKey === 'pay') return;
            const desiredTop = Math.max(headerBottomRef.current, 195) + 12;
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

        const delayMs = isFixedOrTop ? 100 : 320;
        const t1 = setTimeout(runStepLockAndAnimate, delayMs);
        const t2 = !isFixedOrTop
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
    }, [showTour, tourStep, BILLS_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

    useEffect(() => {
        AsyncStorage.getItem('@bills_spotlight_tour_v1')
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
        AsyncStorage.setItem('@bills_spotlight_tour_v1', '1').catch(() => {});
    };

    const getSpotlightAnimStyle = (key: BillsTourKey, enterAnim?: Animated.Value) => {
        const activeKey = BILLS_TOUR_STEPS[Math.min(tourStep, BILLS_TOUR_STEPS.length - 1)]?.key;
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

    const activeRecents = category === 'electricity' ? recentMeters : recentSmartCards;

    return (
        <View style={s.pageWrapper}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                {/* ── 1. FLAGSHIP 3D MOTION HEADER WITH ELECTRICITY / CABLE TV SWITCHER ── */}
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
                            paddingBottom: 14,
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
                    <View pointerEvents="none" style={{ position: 'absolute', left: -34, bottom: -36, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(139, 92, 246, 0.10)' }} />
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
                                <Ionicons name={category === 'electricity' ? 'flash' : 'tv'} size={15} color="#F5A623" />
                                <Text style={{ fontSize: 17.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 }}>
                                    Pay Bills
                                </Text>
                                <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.22)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.45)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 7 }}>
                                    <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#4ADE80', letterSpacing: 0.5 }}>INSTANT</Text>
                                </View>
                            </View>
                            {balance !== null && (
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
                                        ₦{formatNaira(balance)}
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

                    {/* 3D Frosted Category Switcher: Electricity (PHCN) vs Cable TV */}
                    <View
                        style={{
                            flexDirection: 'row',
                            backgroundColor: 'rgba(255,255,255,0.09)',
                            borderRadius: 15,
                            padding: 4,
                            marginTop: 12,
                            borderWidth: 1,
                            borderColor: 'rgba(255,255,255,0.14)',
                            gap: 6,
                        }}
                    >
                        {([
                            { id: 'electricity', label: 'Electricity (PHCN)', icon: 'flash' },
                            { id: 'tv', label: 'Cable TV', icon: 'tv' },
                        ] as const).map((tab) => {
                            const active = category === tab.id;
                            return (
                                <TouchableOpacity
                                    key={tab.id}
                                    onPress={() => switchCategory(tab.id)}
                                    activeOpacity={0.85}
                                    style={{
                                        flex: 1,
                                        borderRadius: 11,
                                        overflow: 'hidden',
                                        borderBottomWidth: active ? 2.5 : 0,
                                        borderBottomColor: '#B45309',
                                    }}
                                >
                                    {active ? (
                                        <LinearGradient
                                            colors={['#FCD34D', '#F5A623']}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 0 }}
                                            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8.5, gap: 6 }}
                                        >
                                            <Ionicons name={tab.icon} size={14} color="#060D21" />
                                            <Text style={{ fontSize: 12, fontWeight: '900', color: '#060D21' }}>{tab.label}</Text>
                                        </LinearGradient>
                                    ) : (
                                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8.5, gap: 6 }}>
                                            <Ionicons name={tab.icon} size={14} color="rgba(255,255,255,0.65)" />
                                            <Text style={{ fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.72)' }}>{tab.label}</Text>
                                        </View>
                                    )}
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* Live 3-Step Animated Progress Fill Bar */}
                    <View style={{ marginTop: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                            {[
                                { n: '1', label: 'Provider', done: Boolean(provider) },
                                { n: '2', label: 'Verify ID', done: Boolean(verifiedName) },
                                { n: '3', label: category === 'electricity' ? 'Amount' : 'Bouquet', done: isAmountReady },
                            ].map((st, idx) => (
                                <View key={st.n} style={{ flexDirection: 'row', alignItems: 'center', gap: 4.5 }}>
                                    <View
                                        style={{
                                            width: 17,
                                            height: 17,
                                            borderRadius: 8.5,
                                            backgroundColor: st.done ? '#22C55E' : 'rgba(255,255,255,0.18)',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {st.done ? <Ionicons name="checkmark" size={10} color="#FFFFFF" /> : <Text style={{ fontSize: 9, fontWeight: '900', color: '#FFFFFF' }}>{st.n}</Text>}
                                    </View>
                                    <Text style={{ fontSize: 10.5, fontWeight: st.done ? '800' : '600', color: st.done ? '#FFFFFF' : 'rgba(255,255,255,0.68)' }}>
                                        {st.label}
                                    </Text>
                                    {idx < 2 ? <Ionicons name="chevron-forward" size={10} color="rgba(255,255,255,0.3)" style={{ marginLeft: 2 }} /> : null}
                                </View>
                            ))}
                        </View>
                        <View style={{ height: 3.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                            <Animated.View
                                style={{
                                    height: '100%',
                                    borderRadius: 2,
                                    backgroundColor: isPayReady ? '#4ADE80' : '#F5A623',
                                    width: progressAnim.interpolate({ inputRange: [0, 1], outputRange: ['6%', '100%'] }),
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
                        { paddingHorizontal: 15, paddingTop: 14, paddingBottom: Math.max((insets?.bottom || 0) + (hasBottomTabBar ? 210 : 145), 185) },
                        isWeb && s.webPageContainer,
                    ]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchUserAndHistory(); loadProviders(category); }} tintColor="#0D1B3E" />}
                >
                    <DynamicBanners placement="bills" />

                    {/* ── 2. FLAGSHIP 3D LIVE UTILITY PREVIEW CARD ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.preview = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.preview = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('preview', enter1)]}
                    >
                        <Animated.View style={{ transform: [{ scale: heroPop }] }}>
                            <View
                                style={{
                                    borderRadius: 22,
                                    overflow: 'hidden',
                                    borderWidth: 1.5,
                                    borderBottomWidth: 5,
                                    borderColor: category === 'electricity' ? 'rgba(245, 166, 35, 0.58)' : 'rgba(167, 139, 250, 0.58)',
                                    shadowColor: '#0D1B3E',
                                    shadowOffset: { width: 0, height: 10 },
                                    shadowOpacity: 0.25,
                                    shadowRadius: 16,
                                    elevation: 9,
                                }}
                            >
                                <LinearGradient
                                    colors={category === 'electricity' ? ['#78350F', '#1E293B', '#060D21'] : ['#4C1D95', '#1E1B4B', '#060D21']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={{ padding: 16, position: 'relative', overflow: 'hidden' }}
                                >
                                    <View pointerEvents="none" style={{ position: 'absolute', right: -28, top: -28, width: 128, height: 128, borderRadius: 64, borderWidth: 14, borderColor: 'rgba(255,255,255,0.08)' }} />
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

                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 4, overflow: 'hidden' }}>
                                                {selectedProviderObj?.logo ? (
                                                    <Image
                                                        source={typeof selectedProviderObj.logo === 'string' && selectedProviderObj.logo.startsWith('http') ? { uri: selectedProviderObj.logo } : selectedProviderObj.logo}
                                                        style={{ width: '84%', height: '84%' }}
                                                        resizeMode="contain"
                                                    />
                                                ) : (
                                                    <Ionicons name={category === 'electricity' ? 'flash' : 'tv'} size={20} color={category === 'electricity' ? '#D97706' : '#7C3AED'} />
                                                )}
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#FFFFFF' }} numberOfLines={1}>
                                                    {selectedProviderObj?.name || (category === 'electricity' ? 'PHCN Electricity Token' : 'Cable TV Subscription')}
                                                </Text>
                                                <Text style={{ fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.74)', marginTop: 1 }} numberOfLines={1}>
                                                    {verifiedName
                                                        ? `✓ ${verifiedName}`
                                                        : category === 'electricity'
                                                        ? `${meterType.toUpperCase()} Meter • 20-Digit Instant Token`
                                                        : 'Zero-Delay Automatic Reconnection'}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.24)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.5)', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 9 }}>
                                            <Text style={{ fontSize: 9, fontWeight: '900', color: '#86EFAC' }}>
                                                {category === 'electricity' ? meterType.toUpperCase() : 'ZERO FEE'}
                                            </Text>
                                        </View>
                                    </View>

                                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: 10 }}>
                                        <View style={{ flex: 1, paddingRight: 10 }}>
                                            <Text style={{ fontSize: 8.5, fontWeight: '800', color: 'rgba(255,255,255,0.62)', letterSpacing: 0.7 }}>
                                                {category === 'electricity' ? 'METER NUMBER' : 'SMARTCARD / IUC'}
                                            </Text>
                                            <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#FFFFFF', marginTop: 2, letterSpacing: 0.6 }} numberOfLines={1}>
                                                {customerId || (category === 'electricity' ? 'Enter meter below' : 'Enter IUC below')}
                                            </Text>
                                        </View>
                                        <View style={{ alignItems: 'flex-end' }}>
                                            <Text style={{ fontSize: 8.5, fontWeight: '800', color: 'rgba(255,255,255,0.62)', letterSpacing: 0.7 }}>
                                                TOTAL PAYABLE
                                            </Text>
                                            <Text style={{ fontSize: 17.5, fontWeight: '900', color: '#FDE047', marginTop: 1 }}>
                                                ₦{numAmount > 0 ? numAmount.toLocaleString() : '0'}
                                            </Text>
                                        </View>
                                    </View>
                                </LinearGradient>
                            </View>
                        </Animated.View>
                    </Animated.View>

                    {/* ── 3. STEP 1: 3D FLOATING PROVIDERS GRID (+ PREPAID / POSTPAID TOGGLE FOR ELECTRICITY) ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.providers = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.providers = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('providers', enter2)]}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: provider ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    {provider ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>1</Text>}
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                    Select {category === 'electricity' ? 'Electricity DISCO' : 'Cable TV Provider'}
                                </Text>
                            </View>

                            {/* 3D Prepaid / Postpaid Segmented Toggle for Electricity */}
                            {category === 'electricity' && (
                                <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 10, padding: 2.5 }}>
                                    {(['prepaid', 'postpaid'] as const).map((mt) => {
                                        const active = meterType === mt;
                                        return (
                                            <TouchableOpacity
                                                key={mt}
                                                onPress={() => {
                                                    try { Haptics.selectionAsync(); } catch {}
                                                    if (mt !== meterType) {
                                                        setMeterType(mt);
                                                        setVerifiedName(null);
                                                        setVerifiedAddress(null);
                                                        setErrorMsg(null);
                                                    }
                                                }}
                                                style={{
                                                    paddingHorizontal: 9,
                                                    paddingVertical: 3.5,
                                                    borderRadius: 7.5,
                                                    backgroundColor: active ? '#0D1B3E' : 'transparent',
                                                }}
                                            >
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: active ? '#FDE047' : '#475569' }}>
                                                    {mt === 'prepaid' ? 'Prepaid' : 'Postpaid'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            )}
                        </View>

                        {/* Quick Search for Electricity DISCOs when > 6 */}
                        {category === 'electricity' && providers.length > 6 && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, paddingHorizontal: 10, height: 37, marginBottom: 9, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                <Ionicons name="search-outline" size={15} color="#94A3B8" />
                                <TextInput
                                    value={providerSearch}
                                    onChangeText={setProviderSearch}
                                    placeholder="Search DISCO (e.g. IKEDC, AEDC, KEDCO)..."
                                    placeholderTextColor="#94A3B8"
                                    style={{ flex: 1, marginLeft: 7, fontSize: 12, fontWeight: '600', color: '#0F172A' }}
                                />
                                {providerSearch.length > 0 && (
                                    <TouchableOpacity onPress={() => setProviderSearch('')}>
                                        <Ionicons name="close-circle" size={15} color="#CBD5E1" />
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}

                        {loadingProviders ? (
                            <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                <ActivityIndicator size="small" color="#0D1B3E" />
                                <Text style={{ fontSize: 11.5, color: '#64748B', fontWeight: '600', marginTop: 7 }}>Loading providers...</Text>
                            </View>
                        ) : (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                {filteredProviders.map((p) => {
                                    const isSel = provider === p.id;
                                    const cardWidth = category === 'tv' ? '48.5%' : '31.5%';
                                    return (
                                        <TouchableOpacity
                                            key={p.id}
                                            onPress={() => handleSelectProvider(p.id)}
                                            activeOpacity={0.82}
                                            style={{
                                                width: cardWidth as any,
                                                borderRadius: 16,
                                                overflow: 'hidden',
                                                borderWidth: isSel ? 2 : 1,
                                                borderBottomWidth: isSel ? 4.5 : 3.5,
                                                borderColor: isSel ? '#F5A623' : '#CBD5E1',
                                                backgroundColor: isSel ? '#0B1636' : '#FFFFFF',
                                                shadowColor: isSel ? '#F5A623' : '#0D1B3E',
                                                shadowOffset: { width: 0, height: isSel ? 6 : 3 },
                                                shadowOpacity: isSel ? 0.28 : 0.07,
                                                shadowRadius: isSel ? 9 : 4,
                                                elevation: isSel ? 7 : 2,
                                                transform: [{ translateY: isSel ? -2 : 0 }],
                                            }}
                                        >
                                            <View style={{ height: 3, backgroundColor: isSel ? '#F5A623' : category === 'electricity' ? '#EAB308' : '#7C3AED' }} />
                                            <LinearGradient
                                                colors={isSel ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 11, paddingHorizontal: 6, minHeight: 82 }}
                                            >
                                                {isSel && (
                                                    <View style={{ position: 'absolute', top: 6, right: 6, width: 16, height: 16, borderRadius: 8, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' }}>
                                                        <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                                                    </View>
                                                )}
                                                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 6, borderWidth: 1, borderColor: isSel ? '#F5A623' : '#E2E8F0', overflow: 'hidden', padding: 3 }}>
                                                    {p.logo ? (
                                                        <Image
                                                            source={typeof p.logo === 'string' && p.logo.startsWith('http') ? { uri: p.logo } : p.logo}
                                                            style={{ width: '88%', height: '88%' }}
                                                            resizeMode="contain"
                                                        />
                                                    ) : (
                                                        <Ionicons name={category === 'electricity' ? 'flash' : 'tv'} size={18} color="#0D1B3E" />
                                                    )}
                                                </View>
                                                <Text style={{ fontSize: 10.5, fontWeight: isSel ? '900' : '800', color: isSel ? '#FFFFFF' : '#1E293B', textAlign: 'center' }} numberOfLines={2}>
                                                    {p.name}
                                                </Text>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        )}
                    </Animated.View>

                    {/* ── 4. STEP 2: SMART 3D METER / SMARTCARD VERIFICATION CARD ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.verify = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.verify = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('verify', enter3)]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 13,
                                borderWidth: 1,
                                borderBottomWidth: 4,
                                borderColor: verifiedName ? '#86EFAC' : '#CBD5E1',
                                shadowColor: verifiedName ? '#16A34A' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: verifiedName ? 0.14 : 0.08,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: verifiedName ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                        {verifiedName ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>2</Text>}
                                    </View>
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                        {category === 'electricity'
                                            ? (meterType === 'postpaid' ? 'Postpaid Account / Meter Lookup' : 'Prepaid Meter Verification')
                                            : 'SmartCard / IUC Verification'}
                                    </Text>
                                </View>
                                {verifiedName && (
                                    <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 }}>
                                        <Text style={{ fontSize: 9, fontWeight: '900', color: '#166534' }}>✓ VERIFIED</Text>
                                    </View>
                                )}
                            </View>

                            {/* Saved Recent Meters / SmartCards Chips */}
                            {activeRecents.length > 0 && (
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 9 }}>
                                    {activeRecents.map((r, idx) => {
                                        const picked = customerId === r.id;
                                        return (
                                            <TouchableOpacity
                                                key={`${r.id}-${idx}`}
                                                onPress={() => handleRecentSelect(r)}
                                                style={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 5,
                                                    backgroundColor: picked ? '#0D1B3E' : '#F8FAFC',
                                                    paddingHorizontal: 9,
                                                    paddingVertical: 5,
                                                    borderRadius: 10,
                                                    borderWidth: 1,
                                                    borderColor: picked ? '#F5A623' : '#E2E8F0',
                                                }}
                                            >
                                                <Ionicons name={category === 'electricity' ? 'flash' : 'tv'} size={11} color={picked ? '#FDE047' : '#2563EB'} />
                                                <Text style={{ fontSize: 10.5, fontWeight: '800', color: picked ? '#FFFFFF' : '#334155', maxWidth: 130 }} numberOfLines={1}>
                                                    {r.name} • {r.id.slice(-4)}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            )}

                            {/* 3D Input Row + Paste + Verify Button */}
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    height: 48,
                                    backgroundColor: verifiedName ? '#F0FDF4' : '#F8FAFC',
                                    borderRadius: 14,
                                    paddingHorizontal: 10,
                                    borderWidth: 1.5,
                                    borderBottomWidth: 3,
                                    borderColor: verifiedName ? '#22C55E' : errorMsg ? '#EF4444' : '#CBD5E1',
                                }}
                            >
                                <Ionicons name={category === 'electricity' ? 'speedometer-outline' : 'card-outline'} size={17} color={verifiedName ? '#16A34A' : '#64748B'} style={{ marginRight: 8 }} />
                                <TextInput
                                    value={customerId}
                                    onChangeText={(txt) => {
                                        const sanitized = (category === 'electricity' && meterType === 'postpaid')
                                            ? txt.replace(/[^0-9A-Za-z/-]/g, '')
                                            : txt.replace(/\D/g, '');
                                        setCustomerId(sanitized);
                                        setVerifiedName(null);
                                        setVerifiedAddress(null);
                                        setErrorMsg(null);
                                    }}
                                    placeholder={category === 'electricity' ? (meterType === 'postpaid' ? 'Enter Account or Meter Number' : 'Enter Prepaid Meter Number') : 'Enter IUC / SmartCard Number'}
                                    placeholderTextColor="#94A3B8"
                                    keyboardType={category === 'electricity' && meterType === 'postpaid' ? 'default' : 'number-pad'}
                                    autoCapitalize="characters"
                                    style={{ flex: 1, fontSize: 14.5, fontWeight: '900', color: '#0F172A', letterSpacing: 0.4 }}
                                />

                                {customerId.length === 0 ? (
                                    <TouchableOpacity onPress={handlePasteCustomerId} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: '#FFFFFF', borderWidth: 1, borderBottomWidth: 2, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
                                        <Ionicons name="clipboard-outline" size={14} color="#475569" />
                                    </TouchableOpacity>
                                ) : !verifiedName ? (
                                    <TouchableOpacity
                                        onPress={() => verifyCustomer()}
                                        disabled={verifying || !provider}
                                        style={{
                                            backgroundColor: '#0D1B3E',
                                            paddingHorizontal: 12,
                                            paddingVertical: 7,
                                            borderRadius: 10,
                                            borderBottomWidth: 2,
                                            borderBottomColor: '#F5A623',
                                            opacity: !provider ? 0.5 : 1,
                                        }}
                                    >
                                        {verifying ? (
                                            <ActivityIndicator size="small" color="#FDE047" />
                                        ) : (
                                            <Text style={{ fontSize: 11, fontWeight: '900', color: '#FFFFFF' }}>Verify</Text>
                                        )}
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity onPress={() => { setCustomerId(''); setVerifiedName(null); setErrorMsg(null); }} style={{ padding: 4 }}>
                                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Live Verifying Progress Banner */}
                            {verifying && (
                                <LinearGradient
                                    colors={['#0B1536', '#142456']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 10,
                                        borderRadius: 14,
                                        padding: 12,
                                        marginTop: 10,
                                        borderWidth: 1,
                                        borderColor: 'rgba(245, 166, 35, 0.45)',
                                    }}
                                >
                                    <ActivityIndicator size="small" color="#F5A623" />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#FFFFFF' }}>
                                            Verifying {category === 'electricity' ? `${meterType.toUpperCase()} Meter` : 'SmartCard'}...
                                        </Text>
                                        <Text style={{ fontSize: 9.5, fontWeight: '600', color: '#CBD5E1', marginTop: 1 }}>
                                            Confirming customer name directly with {selectedProviderObj?.name || 'provider'}
                                        </Text>
                                    </View>
                                </LinearGradient>
                            )}

                            {/* Luxury Executive Verified Customer Banner */}
                            {verifiedName && !verifying && (
                                <LinearGradient
                                    colors={['#042F2E', '#064E3B', '#047857']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={{
                                        borderRadius: 16,
                                        padding: 13,
                                        marginTop: 10,
                                        borderWidth: 1.4,
                                        borderColor: 'rgba(245, 166, 35, 0.55)',
                                        shadowColor: '#042F2E',
                                        shadowOffset: { width: 0, height: 6 },
                                        shadowOpacity: 0.22,
                                        shadowRadius: 12,
                                        elevation: 6,
                                    }}
                                >
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                                        <LinearGradient
                                            colors={['#FCD34D', '#F59E0B', '#D97706']}
                                            style={{ width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}
                                        >
                                            <Ionicons name="shield-checkmark" size={20} color="#042F2E" />
                                        </LinearGradient>
                                        <View style={{ flex: 1 }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <Text style={{ fontSize: 9, fontWeight: '900', color: '#A7F3D0', letterSpacing: 0.8 }}>
                                                    VERIFIED ACCOUNT HOLDER
                                                </Text>
                                                <View style={{ backgroundColor: 'rgba(245,166,35,0.22)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(245,166,35,0.45)' }}>
                                                    <Text style={{ fontSize: 8, fontWeight: '900', color: '#FCD34D' }}>
                                                        {category === 'electricity' ? meterType.toUpperCase() : 'ACTIVE'}
                                                    </Text>
                                                </View>
                                            </View>
                                            <Text style={{ fontSize: 14.5, fontWeight: '900', color: '#FFFFFF', marginTop: 2, letterSpacing: 0.2 }}>
                                                {verifiedName}
                                            </Text>
                                            {verifiedAddress ? (
                                                <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#D1FAE5', marginTop: 2 }} numberOfLines={2}>
                                                    {verifiedAddress}
                                                </Text>
                                            ) : null}
                                        </View>
                                        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(52,211,153,0.22)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#34D399' }}>
                                            <Ionicons name="checkmark" size={15} color="#34D399" />
                                        </View>
                                    </View>
                                </LinearGradient>
                            )}

                            {/* Refined Verification Error Banner with 1-Tap Retry */}
                            {errorMsg && !verifying && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#FFF5F5', borderWidth: 1.2, borderColor: '#FCA5A5', borderRadius: 14, padding: 11, marginTop: 10 }}>
                                    <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center' }}>
                                        <Ionicons name="alert-circle" size={17} color="#DC2626" />
                                    </View>
                                    <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: '#991B1B', lineHeight: 16 }}>{errorMsg}</Text>
                                    <TouchableOpacity
                                        onPress={() => verifyCustomer()}
                                        style={{ backgroundColor: '#0D1B3E', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9 }}
                                    >
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#FCD34D' }}>Retry</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                    </Animated.View>

                    {/* ── 5. STEP 3: 3D ELECTRICITY AMOUNT PRESETS OR 3D CABLE TV BOUQUETS ── */}
                    <View style={{ marginBottom: 14 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: isAmountReady ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    {isAmountReady ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>3</Text>}
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                    {category === 'electricity' ? 'Token Amount (Min ₦500)' : `Select TV Bouquet ${filteredPackages.length > 0 ? `(${filteredPackages.length})` : ''}`}
                                </Text>
                            </View>
                            <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8 }}>
                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#059669' }}>₦0 Service Fee</Text>
                            </View>
                        </View>

                        {category === 'electricity' ? (
                            <>
                                {/* 3D Beveled Amount Input */}
                                <View
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        height: 52,
                                        backgroundColor: isAmountReady ? '#F0FDF4' : '#FFFFFF',
                                        borderRadius: 16,
                                        paddingHorizontal: 13,
                                        borderWidth: 1.5,
                                        borderBottomWidth: 3.5,
                                        borderColor: isAmountReady ? '#22C55E' : '#CBD5E1',
                                        marginBottom: 10,
                                    }}
                                >
                                    <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                                        <Text style={{ fontSize: 16, fontWeight: '900', color: '#FDE047' }}>₦</Text>
                                    </View>
                                    <TextInput
                                        value={amount}
                                        onChangeText={(txt) => setAmount(txt.replace(/\D/g, ''))}
                                        placeholder="Enter amount (Min ₦500)"
                                        placeholderTextColor="#94A3B8"
                                        keyboardType="number-pad"
                                        style={{ flex: 1, fontSize: 19, fontWeight: '900', color: '#0F172A' }}
                                    />
                                    {numAmount > 0 && (
                                        <TouchableOpacity onPress={() => setAmount('')} style={{ padding: 4 }}>
                                            <Ionicons name="close-circle" size={18} color="#94A3B8" />
                                        </TouchableOpacity>
                                    )}
                                </View>

                                {/* 3-Column 3D Quick Electricity Presets */}
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                    {ELECTRICITY_PRESETS.map((val) => {
                                        const active = numAmount === val;
                                        const isHot = val === 5000;
                                        return (
                                            <Animated.View
                                                key={val}
                                                style={{
                                                    width: '31.5%',
                                                    transform: [{ scale: active ? presetBounce : staticOne }, { translateY: active ? -2 : 0 }],
                                                }}
                                            >
                                                <TouchableOpacity
                                                    onPress={() => {
                                                        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                                        setAmount(String(val));
                                                        triggerPresetBounce();
                                                    }}
                                                    activeOpacity={0.82}
                                                    style={{
                                                        borderRadius: 16,
                                                        overflow: 'hidden',
                                                        borderWidth: active ? 2 : 1,
                                                        borderBottomWidth: active ? 4.5 : 3.5,
                                                        borderColor: active ? '#F5A623' : isHot ? '#F59E0B' : '#CBD5E1',
                                                        backgroundColor: active ? '#0B1636' : '#FFFFFF',
                                                    }}
                                                >
                                                    <View style={{ height: 3, backgroundColor: active ? '#F5A623' : isHot ? '#F59E0B' : '#EAB308' }} />
                                                    <LinearGradient
                                                        colors={active ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                        style={{ padding: 9, minHeight: 68, justifyContent: 'space-between' }}
                                                    >
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                            <View style={{ backgroundColor: isHot ? '#F5A623' : active ? 'rgba(245,166,35,0.22)' : '#F1F5F9', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5 }}>
                                                                <Text style={{ fontSize: 7.5, fontWeight: '900', color: isHot ? '#060D21' : active ? '#FDE68A' : '#475569' }}>
                                                                    {isHot ? '⚡ HOT' : 'TOKEN'}
                                                                </Text>
                                                            </View>
                                                            {active && <Ionicons name="checkmark-circle" size={14} color="#4ADE80" />}
                                                        </View>
                                                        <Text style={{ fontSize: 15.5, fontWeight: '900', color: active ? '#FFFFFF' : '#0F172A', marginTop: 4 }}>
                                                            ₦{val.toLocaleString()}
                                                        </Text>
                                                    </LinearGradient>
                                                </TouchableOpacity>
                                            </Animated.View>
                                        );
                                    })}
                                </View>
                            </>
                        ) : !provider ? (
                            <View style={{ height: 96, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBD5E1' }}>
                                <Ionicons name="tv-outline" size={24} color="#64748B" />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginTop: 5 }}>
                                    Tap DStv, GOtv, StarTimes or Showmax above to view bouquets
                                </Text>
                            </View>
                        ) : (
                            <>
                                {/* Bouquet Search */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 13, paddingHorizontal: 11, height: 40, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                    <Ionicons name="search-outline" size={15} color="#94A3B8" />
                                    <TextInput
                                        value={searchQuery}
                                        onChangeText={setSearchQuery}
                                        placeholder="Search bouquet (e.g. Compact, Jolli, Max)..."
                                        placeholderTextColor="#94A3B8"
                                        style={{ flex: 1, marginLeft: 7, fontSize: 12.5, fontWeight: '600', color: '#0F172A' }}
                                    />
                                    {searchQuery.length > 0 && (
                                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                                            <Ionicons name="close-circle" size={15} color="#CBD5E1" />
                                        </TouchableOpacity>
                                    )}
                                </View>

                                {loadingPackages ? (
                                    <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                        <ActivityIndicator size="small" color="#0D1B3E" />
                                        <Text style={{ fontSize: 11.5, color: '#64748B', fontWeight: '600', marginTop: 7 }}>Loading bouquets...</Text>
                                    </View>
                                ) : filteredPackages.length === 0 ? (
                                    <View style={{ paddingVertical: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#64748B' }}>No matching bouquets found</Text>
                                    </View>
                                ) : (
                                    <View style={{ gap: 8 }}>
                                        {filteredPackages.map((pkg) => {
                                            const active = selectedPackage?.id === pkg.id;
                                            return (
                                                <TouchableOpacity
                                                    key={pkg.id}
                                                    onPress={() => {
                                                        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                                        setSelectedPackage(pkg);
                                                        setAmount(String(pkg.price));
                                                        triggerPresetBounce();
                                                    }}
                                                    activeOpacity={0.82}
                                                    style={{
                                                        borderRadius: 16,
                                                        overflow: 'hidden',
                                                        borderWidth: active ? 2 : 1,
                                                        borderBottomWidth: active ? 4 : 3,
                                                        borderColor: active ? '#F5A623' : '#CBD5E1',
                                                    }}
                                                >
                                                    <LinearGradient
                                                        colors={active ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                        start={{ x: 0, y: 0 }}
                                                        end={{ x: 1, y: 0 }}
                                                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}
                                                    >
                                                        <View style={{ flex: 1, paddingRight: 10 }}>
                                                            <Text style={{ fontSize: 13, fontWeight: '900', color: active ? '#FFFFFF' : '#0F172A' }}>
                                                                {pkg.name}
                                                            </Text>
                                                            <Text style={{ fontSize: 10, fontWeight: '700', color: active ? 'rgba(255,255,255,0.72)' : '#64748B', marginTop: 2 }}>
                                                                Instant automatic TV renewal
                                                            </Text>
                                                        </View>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                                            <Text style={{ fontSize: 14, fontWeight: '900', color: active ? '#FDE047' : '#0D1B3E' }}>
                                                                ₦{Number(pkg.price || 0).toLocaleString()}
                                                            </Text>
                                                            {active && <Ionicons name="checkmark-circle" size={18} color="#4ADE80" />}
                                                        </View>
                                                    </LinearGradient>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                )}
                            </>
                        )}

                        {/* Live Wallet Coverage Meter (When Amount Entered) */}
                        {numAmount > 0 && balance !== null && (
                            <View
                                style={{
                                    marginTop: 11,
                                    backgroundColor: isSufficientBalance ? '#F0FDF4' : '#FEF2F2',
                                    borderRadius: 14,
                                    padding: 10,
                                    borderWidth: 1,
                                    borderColor: isSufficientBalance ? '#BBF7D0' : '#FECACA',
                                }}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: isSufficientBalance ? '#166534' : '#991B1B' }}>
                                        {isSufficientBalance
                                            ? `✓ Sufficient Wallet Balance (₦${formatNaira(balance)})`
                                            : `Short by ₦${shortfallAmount.toLocaleString()} — Top up to pay`}
                                    </Text>
                                    {!isSufficientBalance && (
                                        <TouchableOpacity onPress={() => router.push('/(app)/wallet')} style={{ backgroundColor: '#DC2626', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 }}>
                                            <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' }}>Top Up</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                                <View style={{ height: 4.5, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.08)', overflow: 'hidden' }}>
                                    <View style={{ height: '100%', borderRadius: 3, width: `${balanceCoveragePct}%`, backgroundColor: isSufficientBalance ? '#22C55E' : '#EF4444' }} />
                                </View>
                            </View>
                        )}
                    </View>

                    {/* ── RECENT BILL PAYMENTS VAULT ── */}
                    {recentBills.length > 0 && (
                        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 13, borderWidth: 1, borderBottomWidth: 3, borderColor: '#E2E8F0', marginBottom: 14 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <Ionicons name="receipt" size={14} color="#0D1B3E" />
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A' }}>Recent Bill Receipts</Text>
                                </View>
                                <TouchableOpacity onPress={() => router.push('/(app)/history')}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#2563EB' }}>History →</Text>
                                </TouchableOpacity>
                            </View>
                            {recentBills.slice(0, 3).map((tx, idx) => (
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
                                            {tx.description || 'Utility Payment'}
                                        </Text>
                                        <Text style={{ fontSize: 9.5, color: '#64748B' }}>{tx.reference}</Text>
                                    </View>
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0D1B3E' }}>
                                        ₦{Number(tx.amount || 0).toLocaleString()}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {/* Security Footer */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 2, marginBottom: 6 }}>
                        <Ionicons name="shield-checkmark" size={13} color="#059669" />
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>
                            Zero-Deduction Guarantee • Instant Meter Token & Cable Renewal
                        </Text>
                    </View>
                </ScrollView>

                {/* ── 6. FLAGSHIP STICKY 3D SPRING PAY BAR (ABOVE BOTTOM BAR!) ── */}
                <Animated.View
                    style={[
                        s.bottomButtonWrapper,
                        {
                            paddingBottom: hasBottomTabBar
                                ? Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 84
                                : Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 8,
                            backgroundColor: '#FFFFFF',
                            borderTopWidth: 1.5,
                            borderTopColor: isPayReady ? 'rgba(245, 166, 35, 0.45)' : '#E2E8F0',
                            shadowColor: '#0D1B3E',
                            shadowOffset: { width: 0, height: -6 },
                            shadowOpacity: 0.10,
                            shadowRadius: 14,
                            elevation: 14,
                        },
                        isWeb && s.webPageContainer,
                        getSpotlightAnimStyle('pay'),
                    ]}
                >
                    <View ref={(el) => { targetRefs.current.pay = el; }} collapsable={false}>
                        {isAmountReady && provider && (
                            <Animated.View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 9,
                                    paddingHorizontal: 10,
                                    paddingVertical: 6.5,
                                    backgroundColor: '#F8FAFC',
                                    borderRadius: 12,
                                    borderWidth: 1,
                                    borderColor: '#E2E8F0',
                                    transform: [{ scale: payPop }],
                                }}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                                    {selectedProviderObj?.name || provider.toUpperCase()}{verifiedName ? ` • ${verifiedName}` : ''}
                                </Text>
                                {balance !== null && balance < numAmount ? (
                                    <TouchableOpacity onPress={() => router.push('/(app)/wallet')} style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#FECACA', marginLeft: 8 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#DC2626' }}>Top Up</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#0D1B3E', marginLeft: 8 }}>
                                        ₦{numAmount.toLocaleString()}
                                    </Text>
                                )}
                            </Animated.View>
                        )}

                        <Animated.View style={{ transform: [{ scale: payPop }] }}>
                            <TouchableOpacity
                                style={[
                                    s.purchaseBtn,
                                    {
                                        borderRadius: 17,
                                        overflow: 'hidden',
                                        borderWidth: isPayReady ? 1.5 : 0,
                                        borderBottomWidth: isPayReady ? 4 : 0,
                                        borderColor: isPayReady ? '#F5A623' : 'transparent',
                                    },
                                    isPayReady && { shadowColor: '#D97706', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
                                ]}
                                onPress={handleContinue}
                                disabled={loading || !provider || !customerId || !isAmountReady}
                                activeOpacity={0.85}
                            >
                                {loading ? (
                                    <View style={[s.purchaseBtnGradient, { backgroundColor: '#0D1B3E' }]}>
                                        <ActivityIndicator color="#FDE047" />
                                    </View>
                                ) : (
                                    <LinearGradient
                                        colors={isPayReady ? ['#060F29', '#0D1B3E', '#1D3E8A'] : ['#CBD5E1', '#CBD5E1']}
                                        style={s.purchaseBtnGradient}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 0 }}
                                    >
                                        <Ionicons name={isPayReady ? 'flash' : 'receipt-outline'} size={16} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginRight: 6 }} />
                                        <Text style={[s.purchaseBtnText, !isPayReady && { color: '#475569' }]}>
                                            {!verifiedName && customerId.length >= 6 && provider
                                                ? 'Verify Number & Continue'
                                                : isAmountReady
                                                ? `Confirm & Pay ₦${numAmount.toLocaleString()}`
                                                : category === 'electricity'
                                                ? 'Select DISCO & Amount'
                                                : 'Select Provider & Bouquet'}
                                        </Text>
                                        <Ionicons name="arrow-forward-circle" size={18} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginLeft: 6 }} />
                                    </LinearGradient>
                                )}
                            </TouchableOpacity>
                        </Animated.View>
                    </View>
                </Animated.View>
            </KeyboardAvoidingView>

            {/* ── LUXURY 3D TOKEN / BILL RECEIPT SUCCESS MODAL (WITH 1-TAP COPY TOKEN!) ── */}
            {receiptData && (
                <Modal visible={Boolean(receiptData)} transparent animationType="fade" onRequestClose={() => setReceiptData(null)}>
                    <View style={{ flex: 1, backgroundColor: 'rgba(6, 13, 33, 0.72)', justifyContent: 'center', padding: 20 }}>
                        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 20, maxWidth: 440, alignSelf: 'center', width: '100%', borderWidth: 1.5, borderColor: '#E2E8F0' }}>
                            <View style={{ alignItems: 'center', marginBottom: 14 }}>
                                <LinearGradient
                                    colors={['#22C55E', '#15803D']}
                                    style={{ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', marginBottom: 10, borderWidth: 3, borderColor: '#DCFCE7' }}
                                >
                                    <Ionicons name="checkmark-done" size={32} color="#FFFFFF" />
                                </LinearGradient>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#0D1B3E' }}>
                                    {receiptData.category === 'electricity'
                                        ? (receiptData.token ? 'Electricity Token Ready!' : 'Electricity Bill Settled!')
                                        : 'Cable TV Renewed!'}
                                </Text>
                                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>
                                    {receiptData.providerName} • ₦{receiptData.amount.toLocaleString()}
                                </Text>
                            </View>

                            {/* Highlighted 20-Digit PHCN Meter Token & Units Box */}
                            {receiptData.token && (
                                <View style={{ backgroundColor: '#FFFBEB', borderRadius: 16, padding: 14, borderWidth: 1.5, borderColor: '#F59E0B', marginBottom: 12, alignItems: 'center' }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#B45309', letterSpacing: 1 }}>20-DIGIT METER TOKEN</Text>
                                        {receiptData.units ? (
                                            <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                                                <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#15803D' }}>{receiptData.units}</Text>
                                            </View>
                                        ) : null}
                                    </View>
                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#0D1B3E', letterSpacing: 1.4, marginVertical: 6, textAlign: 'center' }}>
                                        {formatMeterToken(receiptData.token)}
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => handleCopyText(receiptData.token || '', 'meter-token')}
                                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: copiedKey === 'meter-token' ? '#16A34A' : '#0D1B3E', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 }}
                                    >
                                        <Ionicons name={copiedKey === 'meter-token' ? 'checkmark' : 'copy-outline'} size={14} color="#FDE047" />
                                        <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#FFFFFF' }}>
                                            {copiedKey === 'meter-token' ? 'Token Copied ✓' : 'Copy Meter Token'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            )}

                            <View style={{ backgroundColor: '#F8FAFC', borderRadius: 16, padding: 13, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 11.5, color: '#64748B' }}>Customer</Text>
                                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0D1B3E' }}>{receiptData.customerName}</Text>
                                </View>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 11.5, color: '#64748B' }}>{receiptData.category === 'electricity' ? 'Meter No.' : 'SmartCard / IUC'}</Text>
                                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0D1B3E' }}>{receiptData.customerId}</Text>
                                </View>
                                {receiptData.packageName && (
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                        <Text style={{ fontSize: 11.5, color: '#64748B' }}>Bouquet</Text>
                                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0D1B3E' }}>{receiptData.packageName}</Text>
                                    </View>
                                )}
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 11.5, color: '#64748B' }}>Reference</Text>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>{receiptData.reference}</Text>
                                </View>
                            </View>

                            <TouchableOpacity
                                onPress={() => {
                                    setExportReceipt({
                                        reference: receiptData.reference,
                                        type: receiptData.category,
                                        description: `${receiptData.providerName} • ${receiptData.customerName}`,
                                        amount: receiptData.amount,
                                        status: 'SUCCESSFUL',
                                        date: new Date(),
                                        providerName: receiptData.providerName,
                                        providerLogo: receiptData.providerLogo,
                                        customerName: receiptData.customerName,
                                        customerAddress: receiptData.customerAddress,
                                        meterNumber: receiptData.customerId,
                                        meterType: receiptData.meterType,
                                        packageName: receiptData.packageName,
                                        token: receiptData.token,
                                        units: receiptData.units,
                                    });
                                }}
                                style={{
                                    marginTop: 12,
                                    backgroundColor: '#FFFBEB',
                                    borderRadius: 13,
                                    paddingVertical: 11,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 7,
                                    borderWidth: 1.2,
                                    borderColor: '#F59E0B',
                                }}
                            >
                                <Ionicons name="download-outline" size={16} color="#B45309" />
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#B45309' }}>Download / Share Official Receipt</Text>
                            </TouchableOpacity>

                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                                <TouchableOpacity
                                    onPress={() => {
                                        setReceiptData(null);
                                        router.push('/(app)/history');
                                    }}
                                    style={{ flex: 1, backgroundColor: '#EFF6FF', borderRadius: 13, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: '#BFDBFE' }}
                                >
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#1D4ED8' }}>View History</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => {
                                        setReceiptData(null);
                                        setAmount('');
                                    }}
                                    style={{ flex: 1, backgroundColor: '#0D1B3E', borderRadius: 13, paddingVertical: 12, alignItems: 'center' }}
                                >
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' }}>Done</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            <ReceiptExportModal
                visible={Boolean(exportReceipt)}
                onClose={() => setExportReceipt(null)}
                receiptData={exportReceipt}
            />

            {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + LUMINOUS 3D FROSTED LIGHT-GLASS GUIDE ── */}
            {showTour && BILLS_TOUR_STEPS[Math.min(tourStep, BILLS_TOUR_STEPS.length - 1)] && (() => {
                const safeStep = Math.min(tourStep, BILLS_TOUR_STEPS.length - 1);
                const totalSteps = BILLS_TOUR_STEPS.length;
                const activeInfo = BILLS_TOUR_STEPS[safeStep];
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
                const isPayStep = activeInfo.key === 'pay';
                const safeBottomDock = isWebDesktop ? 26 : Math.max(insets.bottom, 14) + 18;
                const maxTop = Math.max(72, winHeight - safeBottomDock - measuredCardH);

                const useTopPosition = isWalletStep && (rect.y + rect.height + 16) <= maxTop;
                const anchoredTop = Math.max(72, Math.min(maxTop, rect.y + rect.height + 16));
                const rawPayBottom = Math.round(winHeight - rect.y + 18);
                const maxSafeBottom = Math.max(safeBottomDock, winHeight - measuredCardH - 72);
                const anchoredBottom = isPayStep
                    ? Math.max(safeBottomDock, Math.min(maxSafeBottom, rawPayBottom))
                    : safeBottomDock;

                const showUpArrow = !isPayStep;
                const showDownArrow = isPayStep;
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
                                        ...(useTopPosition ? { top: anchoredTop } : { bottom: anchoredBottom }),
                                        width: cardW,
                                        zIndex: 105,
                                        elevation: 26,
                                        opacity: tooltipFade,
                                        transform: [{ translateY: tooltipSlide }, { scale: tooltipScale }],
                                    },
                                ]}
                            >
                                {showUpArrow && (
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
                                )}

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
                                            {BILLS_TOUR_STEPS.map((stItem, idx) => {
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
                                                        {safeStep < totalSteps - 1 ? 'Next' : 'Start Paying'}
                                                    </Text>
                                                    <Ionicons name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'} size={14} color="#0A1633" />
                                                </LinearGradient>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </LinearGradient>

                                {showDownArrow && (
                                    <Animated.View style={{ marginLeft: arrowLeft, marginTop: -8, zIndex: 4, transform: [{ translateY: arrowBounce }] }}>
                                        <View
                                            style={{
                                                width: 18,
                                                height: 18,
                                                backgroundColor: 'rgba(255, 251, 240, 0.96)',
                                                borderBottomWidth: 2,
                                                borderRightWidth: 2,
                                                borderColor: activeInfo.accentColor + '85',
                                                borderBottomRightRadius: 4,
                                                transform: [{ rotate: '45deg' }],
                                            }}
                                        />
                                    </Animated.View>
                                )}
                            </Animated.View>
                        </View>
                    </Modal>
                );
            })()}

            {/* Modals */}
            <TransactionConfirmationModal
                visible={showConfirmation}
                title={category === 'electricity' ? 'Confirm Electricity Payment' : 'Confirm Cable TV Renewal'}
                details={[
                    { label: 'Service', value: category === 'electricity' ? `Electricity (${meterType.toUpperCase()})` : 'Cable TV Subscription' },
                    { label: 'Provider', value: selectedProviderObj?.name || provider.toUpperCase() },
                    { label: 'Account Holder', value: verifiedName || customerId },
                    { label: category === 'electricity' ? 'Meter Number' : 'SmartCard / IUC', value: customerId },
                    ...(category === 'tv' && selectedPackage ? [{ label: 'Bouquet', value: selectedPackage.name }] : []),
                    { label: 'Amount', value: `₦${numAmount.toLocaleString()}`, isAmount: true },
                    { label: 'Service Fee', value: 'FREE (₦0.00)' },
                    { label: 'Total Payable', value: `₦${numAmount.toLocaleString()}`, isTotal: true },
                ]}
                onConfirm={() => {
                    setShowConfirmation(false);
                    setTimeout(() => setShowSecurityModal(true), 350);
                }}
                onClose={() => setShowConfirmation(false)}
            />

            <SecurityModal
                visible={showSecurityModal}
                onSuccess={processPayment}
                onClose={() => setShowSecurityModal(false)}
                title="Authorize Bill Payment"
                description={`Enter your 4-digit PIN to pay ₦${numAmount.toLocaleString()} for ${selectedProviderObj?.name || provider.toUpperCase()}`}
                requiredFor="purchase"
            />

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

export default function BillsScreen() {
    return (
        <ErrorBoundary
            fallbackTitle="Unable to Load Pay Bills"
            fallbackSubtitle="An unexpected error occurred while loading the Pay Bills hub. Tap below to retry."
        >
            <BillsScreenContent />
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
