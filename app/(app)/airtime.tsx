import { View, Text, TouchableOpacity, TextInput, ScrollView, Alert, ActivityIndicator, Image, KeyboardAvoidingView, Platform, Modal, FlatList, StyleSheet, LayoutAnimation, Linking, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Contacts from 'expo-contacts';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { api } from '../../services/api';
import { supabase } from '../../services/supabase';
import { createAppNotification } from '../../services/notificationsHelper';
import { KetawancyService, getKetawancyApiKey } from '../../services/ketawancy';
import SecurityModal from '../../components/SecurityModal';
import TransactionConfirmationModal from '../../components/TransactionConfirmationModal';
import DynamicBanners from '../../components/DynamicBanners';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { validateNigerianPhone } from '../../utils/securityUtils';

// Network Assets & Data
const NETWORK_LOGOS: Record<string, any> = {
    mtn: require('../../assets/images/mtn.png'),
    glo: require('../../assets/images/glo.png'),
    airtel: require('../../assets/images/airtel.png'),
    '9mobile': require('../../assets/images/9mobile.png'),
    vitel: require('../../assets/images/vitel.png'),
};

interface NetworkItem {
    id: string;
    name: string;
    code: string;
    color: string;
    status: string;
    defaultDiscount: number; // e.g. 0.01 for 1%
    prefixes: string[];
    ussdBalance: string;
    ussdData: string;
    ussdBorrow: string;
}

const NETWORKS_DATA: NetworkItem[] = [
    {
        id: 'mtn',
        name: 'MTN',
        code: '01',
        color: '#FFCC00',
        status: 'Instant VTU',
        defaultDiscount: 0, // Face value by default (guarantees zero margin loss)
        prefixes: ['0803', '0806', '0703', '0706', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916', '0704'],
        ussdBalance: '*310#',
        ussdData: '*323#',
        ussdBorrow: '*303#',
    },
    {
        id: 'airtel',
        name: 'Airtel',
        code: '04',
        color: '#FF0000',
        status: 'Instant VTU',
        defaultDiscount: 0,
        prefixes: ['0802', '0808', '0708', '0812', '0701', '0902', '0904', '0907', '0901', '0912', '0911'],
        ussdBalance: '*310#',
        ussdData: '*323#',
        ussdBorrow: '*303#',
    },
    {
        id: 'glo',
        name: 'Glo',
        code: '02',
        color: '#0F6A37',
        status: 'Instant VTU',
        defaultDiscount: 0,
        prefixes: ['0805', '0807', '0705', '0815', '0811', '0905', '0915'],
        ussdBalance: '*310#',
        ussdData: '*323#',
        ussdBorrow: '*303#',
    },
    {
        id: '9mobile',
        name: '9mobile',
        code: '03',
        color: '#006B3E',
        status: 'Instant VTU',
        defaultDiscount: 0,
        prefixes: ['0809', '0818', '0817', '0909', '0908'],
        ussdBalance: '*310#',
        ussdData: '*323#',
        ussdBorrow: '*303#',
    },
    {
        id: 'vitel',
        name: 'VITEL',
        code: '05',
        color: '#6366F1',
        status: '4G Active',
        defaultDiscount: 0,
        prefixes: ['0804'],
        ussdBalance: '*310#',
        ussdData: '*323#',
        ussdBorrow: '*303#',
    },
];

const getNetworkStyles = (netId: string, isSelected: boolean) => {
    if (!isSelected) {
        return { bg: '#ffffff', border: '#e2e8f0', text: '#64748b' };
    }
    switch (netId) {
        case 'mtn':
            return { bg: '#fffbeb', border: '#eab308', text: '#854d0e' };
        case 'airtel':
            return { bg: '#fef2f2', border: '#ef4444', text: '#991b1b' };
        case 'glo':
            return { bg: '#f0fdf4', border: '#16a34a', text: '#166534' };
        case '9mobile':
            return { bg: '#ecfdf5', border: '#059669', text: '#065f46' };
        case 'vitel':
            return { bg: '#eef2ff', border: '#6366f1', text: '#3730a3' };
        default:
            return { bg: '#f1f5f9', border: '#475569', text: '#1e293b' };
    }
};

const PRESETS = [100, 200, 500, 1000, 2000, 5000];

// Ketawancy network ID map (MTN=1, Airtel=2, Glo=3, 9Mobile=4)
const KETAWANCY_NETWORK_IDS: Record<string, number> = {
    mtn: 1,
    airtel: 2,
    glo: 3,
    '9mobile': 4,
};

const formatCurrency = (val: number | string | null | undefined): string => {
    const num = Number(val || 0);
    if (isNaN(num)) return '0.00';
    try {
        return num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
        return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
};

const cleanNigerianPhone = (raw: string): string => {
    const str = String(raw || '').trim();
    if (!str) return '';

    // 1. Extract embedded Nigerian phone if pasted with spaces/dashes/country code
    const embeddedMatch = str.match(
        /(?:\+?0{0,2}234|0)[\s\-().\u200B-\u200F\u202A-\u202E]*0?[789]\d{2}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{3}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{4}/
    );
    const source = embeddedMatch ? embeddedMatch[0] : str;

    // 2. Strip all spaces, dashes, +, brackets, and invisible characters
    let p = source.replace(/\D/g, '');

    // 3. Remove Nigerian country code (+234 / 234 / 00234 / 2340) and normalize to leading 0
    if (p.startsWith('002340')) {
        p = '0' + p.slice(6);
    } else if (p.startsWith('00234')) {
        p = '0' + p.slice(5);
    } else if (p.startsWith('2340') && p.length >= 12) {
        p = '0' + p.slice(4);
    } else if (p.startsWith('234') && (p.length >= 11 || source.includes('+'))) {
        const rest = p.slice(3);
        p = rest.startsWith('0') ? rest : '0' + rest;
    } else if (p.length === 10 && /^[789]/.test(p)) {
        p = '0' + p;
    }

    // 4. Enforce crisp 11-digit Nigerian format
    if (p.length > 11) {
        p = p.slice(0, 11);
    }
    return p;
};

const getCarrierForPhone = (phone: string): NetworkItem | null => {
    const clean = (phone || '').replace(/\D/g, '');
    if (clean.length < 4) return null;
    const prefix = clean.substring(0, 4);
    return NETWORKS_DATA.find(n => n.prefixes.includes(prefix)) || null;
};

const safeLayoutAnimation = () => {
    try {
        if (Platform.OS !== 'web' && LayoutAnimation?.configureNext && LayoutAnimation?.Presets?.easeInEaseOut) {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        }
    } catch {}
};

function AirtimeScreenContent() {
    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: winHeight } = useWindowDimensions();
    const isWeb = Platform.OS === 'web';
    const isWebDesktop = isWeb && windowWidth >= 768;
    const hasBottomTabBar = !isWebDesktop;
    const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;
    const router = useRouter();

    const [network, setNetwork] = useState('mtn');
    const [amount, setAmount] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [purchaseMode, setPurchaseMode] = useState<'self' | 'others'>('others');
    const [loading, setLoading] = useState(false);
    const [balance, setBalance] = useState<number | null>(null);
    const [userPhone, setUserPhone] = useState<string | null>(null);
    const [recents, setRecents] = useState<any[]>([]);

    // Dynamic Pricing / Profit-Safe Discounts
    const [customDiscounts, setCustomDiscounts] = useState<Record<string, number>>({});

    // Beneficiary & Device Contacts states
    const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
    const [showContactModal, setShowContactModal] = useState(false);
    const [contactModalTab, setContactModalTab] = useState<'phonebook' | 'beneficiaries'>('phonebook');
    const [deviceContacts, setDeviceContacts] = useState<any[]>([]);
    const [loadingDeviceContacts, setLoadingDeviceContacts] = useState(false);
    const [contactSearch, setContactSearch] = useState('');
    const [contactsPermissionGranted, setContactsPermissionGranted] = useState<boolean | null>(null);
    const [saveBeneficiary, setSaveBeneficiary] = useState(false);

    // Extra Network Sheet & Collapsible Extras Drawer
    const [showNetworkDropdown, setShowNetworkDropdown] = useState(false);
    const [showExtras, setShowExtras] = useState(false);

    // Auto-Renewal states
    const [autoRenewalEnabled, setAutoRenewalEnabled] = useState(false);
    const [renewalFrequency, setRenewalFrequency] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

    // Quick USSD Guide Modal
    const [showUssdModal, setShowUssdModal] = useState(false);

    // Modals
    const [showConfirmation, setShowConfirmation] = useState(false);
    const [showSecurityModal, setShowSecurityModal] = useState(false);

    // Focus states
    const [amountFocused, setAmountFocused] = useState(false);

    // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine (Matches Dashboard & Data!) ──
    type AirtimeTourKey = 'wallet' | 'network' | 'phone' | 'amount' | 'extras' | 'pay';
    type SpotRect = { x: number; y: number; width: number; height: number };
    const [showTour, setShowTour] = useState(false);
    const [tourStep, setTourStep] = useState(0);
    const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
    const [tooltipHeight, setTooltipHeight] = useState<number>(232);
    const scrollViewRef = useRef<ScrollView | null>(null);
    const scrollOffsetRef = useRef<number>(0);
    const headerBottomRef = useRef<number>(185);
    const targetRefs = useRef<Partial<Record<AirtimeTourKey, any>>>({});
    const sectionYRef = useRef<{ network: number; phone: number; amount: number; extras: number }>({
        network: 0,
        phone: 180,
        amount: 360,
        extras: 620,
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
    const netBounce = useRef(new Animated.Value(1)).current;
    const presetBounce = useRef(new Animated.Value(1)).current;
    const staticOne = useRef(new Animated.Value(1)).current;
    const enter1 = useRef(new Animated.Value(0)).current;
    const enter2 = useRef(new Animated.Value(0)).current;
    const enter3 = useRef(new Animated.Value(0)).current;
    const progressAnim = useRef(new Animated.Value(0)).current;
    const payPop = useRef(new Animated.Value(1)).current;

    const triggerNetBounce = () => {
        netBounce.setValue(0.88);
        Animated.spring(netBounce, { toValue: 1, friction: 4.8, tension: 120, useNativeDriver: Platform.OS !== 'web' }).start();
    };

    const triggerPresetBounce = () => {
        presetBounce.setValue(0.88);
        Animated.spring(presetBounce, { toValue: 1, friction: 4.8, tension: 120, useNativeDriver: Platform.OS !== 'web' }).start();
    };

    // Staggered 3D cascade entrance on screen open (runs once — silky smooth on web & mobile!)
    useEffect(() => {
        const useNative = Platform.OS !== 'web';
        Animated.stagger(80, [
            Animated.spring(enter1, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
            Animated.spring(enter2, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
            Animated.spring(enter3, { toValue: 1, friction: 7, tension: 75, useNativeDriver: useNative }),
        ]).start();
    }, [enter1, enter2, enter3]);

    // Native-only diagonal header sheen (zero JS loop lag on Web!)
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

    const AIRTIME_TOUR_STEPS = useMemo(
        () => [
            {
                key: 'wallet' as AirtimeTourKey,
                icon: 'wallet' as const,
                accent: ['#F5A623', '#D4890E'] as [string, string],
                accentColor: '#D97706',
                tag: 'LIVE WALLET',
                title: 'Instant VTU & Live Balance',
                desc: 'Check your live wallet balance and 3-step recharge progress right at the top. Tap your balance pill anytime to top up.',
            },
            {
                key: 'network' as AirtimeTourKey,
                icon: 'cellular' as const,
                accent: ['#0EA5E9', '#0369A1'] as [string, string],
                accentColor: '#0284C7',
                tag: 'STEP 1 • NETWORK',
                title: 'Select Telecom Network',
                desc: 'Tap MTN, Airtel, Glo, or 9mobile in 1 click. Need VITEL? Tap the "More" pill on the right.',
            },
            {
                key: 'phone' as AirtimeTourKey,
                icon: 'call' as const,
                accent: ['#10B981', '#047857'] as [string, string],
                accentColor: '#059669',
                tag: 'STEP 2 • RECIPIENT',
                title: 'Smart Phone Number Box',
                desc: 'Switch "For Me" / "For Others", paste any +234 or spaced number (auto-cleaned to 11 digits!), or pick from Contacts & Recent refills.',
            },
            {
                key: 'amount' as AirtimeTourKey,
                icon: 'cash' as const,
                accent: ['#8B5CF6', '#6D28D9'] as [string, string],
                accentColor: '#7C3AED',
                tag: 'STEP 3 • AMOUNT',
                title: '3D Amount & Quick Presets',
                desc: 'Type any amount from ₦50 to ₦50,000, or tap a 3D preset card (₦100 – ₦5,000) to fill in 1 click with live breakdown!',
            },
            {
                key: 'extras' as AirtimeTourKey,
                icon: 'repeat' as const,
                accent: ['#EA580C', '#C2410C'] as [string, string],
                accentColor: '#EA580C',
                tag: 'BONUS TOOLS',
                title: 'Auto-Renew, USSD & History',
                desc: 'Open More Options to schedule Daily/Weekly/Monthly auto-refills, save numbers, dial *310#/*323# USSD codes, or view history.',
            },
            {
                key: 'pay' as AirtimeTourKey,
                icon: 'shield-checkmark' as const,
                accent: ['#0D1B3E', '#2563EB'] as [string, string],
                accentColor: '#2563EB',
                tag: 'STEP 4 • INSTANT PAY',
                title: 'Confirm & Instant Delivery',
                desc: 'Review your summary here, tap Confirm & Pay, enter your 4-digit PIN, and airtime credits in seconds — 100% Zero-Deduction Guarantee!',
            },
        ],
        []
    );

    const measureTarget = useCallback(
        (key: AirtimeTourKey, rawForScroll = false): Promise<SpotRect | null> => {
            return new Promise((resolve) => {
                const node = targetRefs.current[key];
                if (!node) {
                    resolve(null);
                    return;
                }

                const pad = 6;
                const isScrollSection = key === 'network' || key === 'phone' || key === 'amount' || key === 'extras';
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

                // 1. Pixel-exact DOM measurement on Web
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

                // 2. Native & RN Web measureInWindow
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
        const safeIdx = Math.min(tourStep, Math.max(0, AIRTIME_TOUR_STEPS.length - 1));
        const activeStep = AIRTIME_TOUR_STEPS[safeIdx];
        const activeKey = activeStep?.key;

        const isFixedOrTop = activeKey === 'wallet' || activeKey === 'network' || activeKey === 'pay';
        const scrollTargetIntoView = async () => {
            if (activeKey === 'wallet' || activeKey === 'network') {
                scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                return;
            }
            if (!activeKey || activeKey === 'pay') return;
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
                Animated.spring(spotlightScale, {
                    toValue: 1.022,
                    friction: 5.5,
                    tension: 82,
                    useNativeDriver: Platform.OS !== 'web',
                }),
                Animated.spring(tooltipSlide, {
                    toValue: 0,
                    friction: 7,
                    tension: 80,
                    useNativeDriver: Platform.OS !== 'web',
                }),
                Animated.spring(tooltipScale, {
                    toValue: 1,
                    friction: 6.5,
                    tension: 80,
                    useNativeDriver: Platform.OS !== 'web',
                }),
                Animated.timing(tooltipFade, {
                    toValue: 1,
                    duration: 240,
                    useNativeDriver: Platform.OS !== 'web',
                }),
                Animated.timing(glintAnim, {
                    toValue: 480,
                    duration: 780,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: Platform.OS !== 'web',
                }),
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
    }, [showTour, tourStep, AIRTIME_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

    useEffect(() => {
        AsyncStorage.getItem('@airtime_spotlight_tour_v1')
            .then((val) => {
                if (!val) {
                    setTimeout(() => setShowTour(true), 800);
                }
            })
            .catch(() => {});
    }, []);

    const closeTour = () => {
        setShowTour(false);
        setSpotRect(null);
        hasMeasuredOnceRef.current = false;
        spotlightScale.setValue(1);
        AsyncStorage.setItem('@airtime_spotlight_tour_v1', '1').catch(() => {});
    };

    const getSpotlightAnimStyle = (key: AirtimeTourKey, enterAnim?: Animated.Value) => {
        const activeKey = AIRTIME_TOUR_STEPS[Math.min(tourStep, AIRTIME_TOUR_STEPS.length - 1)]?.key;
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

    useEffect(() => {
        fetchData();
        fetchDynamicRates();
    }, []);

    // Sync "For Me" mode with user's registered phone number
    useEffect(() => {
        if (purchaseMode === 'self' && userPhone) {
            const cleaned = cleanNigerianPhone(userPhone);
            setPhoneNumber(cleaned);
            const detected = getCarrierForPhone(cleaned);
            if (detected) setNetwork(detected.id);
        }
    }, [purchaseMode, userPhone]);

    const fetchData = async () => {
        try {
            const { data, error: userError } = await supabase.auth.getUser();
            const user = data?.user;
            if (userError || !user) return;

            await Promise.allSettled([
                supabase.from('beneficiaries').select('*').eq('user_id', user.id).then(({ data: bens }) => {
                    if (bens && Array.isArray(bens)) setBeneficiaries(bens);
                }),
                supabase.from('profiles').select('balance, phone').eq('id', user.id).maybeSingle().then(({ data: profile }) => {
                    if (profile) {
                        if (profile.balance !== undefined && profile.balance !== null) {
                            setBalance(Number(profile.balance));
                        }
                        if (profile.phone && typeof profile.phone === 'string' && profile.phone.trim().length > 0) {
                            setUserPhone(cleanNigerianPhone(profile.phone.trim()));
                        }
                    }
                }),
                supabase.from('transactions').select('*').eq('user_id', user.id).eq('type', 'airtime').eq('status', 'success').order('created_at', { ascending: false }).limit(15).then(({ data: txns }) => {
                    if (txns && Array.isArray(txns)) {
                        const uniqueRecents: any[] = [];
                        const seenPhones = new Set();
                        txns.forEach((t: any) => {
                            if (!t?.description) return;
                            const match = t.description.match(/:\s*(\w+)\s+([\d+]+)/);
                            if (match) {
                                const net = String(match[1] || 'mtn').toLowerCase();
                                const pho = cleanNigerianPhone(String(match[2] || ''));
                                if (pho && !seenPhones.has(pho)) {
                                    seenPhones.add(pho);
                                    uniqueRecents.push({
                                        id: t.id || `${net}-${pho}`,
                                        network: net,
                                        phone: pho,
                                        amount: t.amount ? Math.round(Number(t.amount)) : null,
                                    });
                                }
                            }
                        });
                        setRecents(uniqueRecents.slice(0, 6));
                    }
                }),
            ]);
        } catch (err) {
            console.warn('Airtime fetchData error:', err);
        }
    };

    // Fetch dynamic rates configured by Admin to protect profit
    const fetchDynamicRates = async () => {
        try {
            const { data: settings } = await supabase.from('app_settings').select('key, value');
            if (settings && Array.isArray(settings)) {
                const discounts: Record<string, number> = {};
                settings.forEach(s => {
                    if (s.key && s.key.startsWith('AIRTIME_DISCOUNT_')) {
                        const netKey = s.key.replace('AIRTIME_DISCOUNT_', '').toLowerCase();
                        const val = parseFloat(s.value);
                        if (!isNaN(val) && val >= 0 && val <= 5) {
                            discounts[netKey] = val / 100;
                        }
                    }
                });
                if (Object.keys(discounts).length > 0) {
                    setCustomDiscounts(discounts);
                }
            }
        } catch (e) {
            console.warn('Dynamic rate check note:', e);
        }
    };

    // Auto-detect Network by prefix
    const detectNetwork = useCallback((phone: string) => {
        const found = getCarrierForPhone(phone);
        if (found && found.id !== network) {
            setNetwork(found.id);
        }
    }, [network]);

    const handlePhoneChange = (text: string) => {
        const cleaned = cleanNigerianPhone(text);
        setPhoneNumber(cleaned);
        if (cleaned.length >= 4) {
            detectNetwork(cleaned);
        }
    };

    const handlePasteFromClipboard = async () => {
        try {
            const raw = await Clipboard.getStringAsync();
            if (!raw || !raw.trim()) return;
            const cleaned = cleanNigerianPhone(raw);
            if (cleaned) {
                setPurchaseMode('others');
                setPhoneNumber(cleaned);
                detectNetwork(cleaned);
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            }
        } catch {}
    };

    const handleQuickRepeat = () => {
        const last = recents[0];
        if (!last) return;
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        setPurchaseMode('others');
        if (last.phone) setPhoneNumber(last.phone);
        if (last.network && NETWORKS_DATA.some(n => n.id === last.network)) {
            setNetwork(last.network);
            triggerNetBounce();
        } else if (last.phone) {
            detectNetwork(last.phone);
        }
        if (last.amount && last.amount >= 50 && last.amount <= 50000) {
            setAmount(String(last.amount));
            triggerPresetBounce();
        }
    };

    const handleAmountChange = (text: string) => {
        const clean = text.replace(/[^0-9]/g, '');
        setAmount(clean);
    };

    const handleSelectPreset = (val: number) => {
        try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch {}
        setAmount(val.toString());
        triggerPresetBounce();
    };

    const handleSelectNetwork = (netId: string) => {
        try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch {}
        setNetwork(netId);
        triggerNetBounce();
    };

    // Load device contacts from phonebook
    const loadDeviceContacts = async (forceRequest = false) => {
        setLoadingDeviceContacts(true);
        try {
            let status = 'undetermined';
            if (forceRequest) {
                const req = await Contacts.requestPermissionsAsync();
                status = req.status;
            } else {
                const check = await Contacts.getPermissionsAsync();
                status = check.status;
                if (status !== 'granted') {
                    const req = await Contacts.requestPermissionsAsync();
                    status = req.status;
                }
            }

            setContactsPermissionGranted(status === 'granted');

            if (status === 'granted') {
                const { data } = await Contacts.getContactsAsync({
                    fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name],
                    pageSize: 600,
                });
                if (data && Array.isArray(data)) {
                    const validList: any[] = [];
                    const seenPhones = new Set<string>();
                    data.forEach(c => {
                        if (c.phoneNumbers && Array.isArray(c.phoneNumbers)) {
                            c.phoneNumbers.forEach((pn: any) => {
                                const cleaned = cleanNigerianPhone(pn.number || '');
                                if (cleaned && cleaned.length === 11 && !seenPhones.has(cleaned)) {
                                    seenPhones.add(cleaned);
                                    validList.push({
                                        id: `${c.id || Math.random()}-${cleaned}`,
                                        name: c.name || pn.label || 'Contact',
                                        phone: cleaned,
                                    });
                                }
                            });
                        }
                    });
                    validList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                    setDeviceContacts(validList);
                }
            }
        } catch (e) {
            console.warn('Device contacts loading note:', e);
        } finally {
            setLoadingDeviceContacts(false);
        }
    };

    // Open Contact Modal and immediately fetch contacts
    const handleOpenContactModal = () => {
        setShowContactModal(true);
        loadDeviceContacts(false);
    };

    // Direct Native Contact Picker Launch
    const handleLaunchNativeContactPicker = async () => {
        try {
            if (Platform.OS === 'web') {
                setShowContactModal(true);
                return;
            }

            const { status } = await Contacts.requestPermissionsAsync();
            setContactsPermissionGranted(status === 'granted');

            if (status !== 'granted') {
                Alert.alert(
                    'Contacts Permission Needed',
                    'Please allow contacts access in settings to select numbers directly from your address book.',
                    [
                        { text: 'View In-App List', onPress: () => setShowContactModal(true) },
                        { text: 'Cancel', style: 'cancel' },
                    ]
                );
                return;
            }

            const contact = await Contacts.presentContactPickerAsync();
            if (contact && contact.phoneNumbers && contact.phoneNumbers.length > 0) {
                const rawPhone = contact.phoneNumbers[0].number || '';
                const cleaned = cleanNigerianPhone(rawPhone);
                if (cleaned) {
                    setPurchaseMode('others');
                    setPhoneNumber(cleaned);
                    detectNetwork(cleaned);
                    setShowContactModal(false);
                    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                }
            } else if (contact) {
                Alert.alert('No Phone Number', 'The contact you selected does not have a valid mobile number.');
            }
        } catch (err: any) {
            console.warn('Native picker fallback:', err);
            setShowContactModal(true);
            loadDeviceContacts(true);
        }
    };

    // Active network object & Primary/Extra split (Matches Data page 4-card flagship row!)
    const activeNetworkObj = useMemo(() => {
        return NETWORKS_DATA.find(n => n.id === network) || NETWORKS_DATA[0];
    }, [network]);

    const primaryNetworks = useMemo(
        () => NETWORKS_DATA.filter(n => ['mtn', 'airtel', 'glo', '9mobile'].includes(n.id)),
        []
    );
    const extraNetworks = useMemo(
        () => NETWORKS_DATA.filter(n => !['mtn', 'airtel', 'glo', '9mobile'].includes(n.id)),
        []
    );
    const activeExtraNet = extraNetworks.find(n => n.id === network);

    // Financial calculations (Profit-Preserving)
    const numAmount = Number(amount || 0);
    const discountRate = customDiscounts[network] !== undefined
        ? customDiscounts[network]
        : activeNetworkObj.defaultDiscount;
    const discountPercentage = Math.round(discountRate * 100);
    const discountSavings = Math.round(numAmount * discountRate);
    const netPayable = Math.max(0, numAmount - discountSavings);
    const isSufficientBalance = balance === null || balance >= netPayable;
    const isPhoneComplete = phoneNumber.length === 11;
    const isAmountValid = numAmount >= 50 && numAmount <= 50000;
    const canSubmit = Boolean(network && isPhoneComplete && isAmountValid && (balance !== null ? balance >= netPayable : true) && !loading);

    // Smart prefix mismatch check
    const detectedCarrier = useMemo(() => getCarrierForPhone(phoneNumber), [phoneNumber]);
    const isNetworkMismatch = Boolean(isPhoneComplete && detectedCarrier && detectedCarrier.id !== network);

    // Live animated progress bar fill & Pay Bar pop
    useEffect(() => {
        const doneCount = (network ? 1 : 0) + (isPhoneComplete ? 1 : 0) + (isAmountValid ? 1 : 0);
        Animated.timing(progressAnim, {
            toValue: doneCount / 3,
            duration: 280,
            useNativeDriver: false,
        }).start();
    }, [network, isPhoneComplete, isAmountValid, progressAnim]);

    useEffect(() => {
        if (isAmountValid) {
            payPop.setValue(0.95);
            Animated.spring(payPop, { toValue: 1, friction: 5.5, tension: 110, useNativeDriver: Platform.OS !== 'web' }).start();
        }
    }, [amount, isAmountValid, payPop]);

    const handleInitiatePurchase = () => {
        if (!network) {
            Alert.alert('Network Required', 'Please choose a mobile network to continue.');
            return;
        }
        if (!numAmount || numAmount < 50) {
            Alert.alert('Invalid Amount', 'Minimum airtime purchase is ₦50. Please enter an amount of ₦50 or higher.');
            return;
        }
        if (numAmount > 50000) {
            Alert.alert('Maximum Limit Exceeded', 'Maximum airtime purchase per transaction is ₦50,000. Please enter ₦50,000 or less.');
            return;
        }
        if (phoneNumber.length !== 11) {
            Alert.alert('Incomplete Number', `Phone number has ${phoneNumber.length}/11 digits. Please enter a full 11-digit phone number.`);
            return;
        }

        const phoneValidation = validateNigerianPhone(phoneNumber, network);
        if (!phoneValidation.isValid) {
            Alert.alert('Invalid Phone Number', phoneValidation.error || 'Please enter a valid 11-digit Nigerian mobile number.');
            return;
        }

        if (balance !== null && netPayable > balance) {
            Alert.alert(
                'Insufficient Wallet Balance',
                `Your current balance (₦${formatCurrency(balance)}) cannot cover this purchase of ₦${formatCurrency(netPayable)}. Please fund your wallet.`,
                [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Fund Wallet', onPress: () => router.push('/(app)/wallet') },
                ]
            );
            return;
        }

        setShowConfirmation(true);
    };

    const processTransaction = async () => {
        setLoading(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('User session expired. Please sign in again.');

            const activeNetwork = network || 'mtn';

            // Save Beneficiary if selected
            if (saveBeneficiary) {
                const exists = beneficiaries.find(b => b.account_number === phoneNumber);
                if (!exists) {
                    try {
                        await supabase.from('beneficiaries').insert({
                            user_id: user.id,
                            name: `${activeNetwork.toUpperCase()} - ${phoneNumber}`,
                            bank_name: activeNetwork.toUpperCase(),
                            account_number: phoneNumber,
                        });
                    } catch {}
                }
            }

            // Save Auto-Renewal schedule if enabled
            if (autoRenewalEnabled) {
                try {
                    await supabase.from('auto_renewals').insert({
                        user_id: user.id,
                        service_type: 'airtime',
                        network: activeNetwork,
                        phone: phoneNumber,
                        amount: numAmount,
                        frequency: renewalFrequency,
                        status: 'active',
                    });
                } catch (schedErr) {
                    console.warn('Auto renewal registration note:', schedErr);
                }
            }

            // ── Provider routing ──────────────────────────────────────────────────
            // Try Ketawancy first if configured (supports MTN, Airtel, Glo, 9Mobile)
            let result: { success: boolean; reference?: string; refNo?: string } | null = null;
            const ketawancyNetId = KETAWANCY_NETWORK_IDS[activeNetwork];

            if (ketawancyNetId) {
                try {
                    const apiKey = await getKetawancyApiKey();
                    if (apiKey && apiKey.trim() !== '') {
                        const ketRes = await KetawancyService.buyAirtime({
                            userId: user.id,
                            networkId: ketawancyNetId,
                            phone: phoneNumber,
                            amount: numAmount,
                            networkName: activeNetwork.toUpperCase(),
                        });
                        if (ketRes?.success) {
                            result = { success: true, reference: ketRes.refNo };
                        }
                    }
                } catch (ketErr: any) {
                    console.warn('[Airtime] Ketawancy attempt note:', ketErr?.message);
                }
            }

            // Fallback: existing edge-function based provider
            if (!result?.success) {
                const apiResult = await api.airtime.purchase(user.id, {
                    network: activeNetwork,
                    phone: phoneNumber,
                    amount: numAmount,
                });
                result = apiResult;
            }
            // ─────────────────────────────────────────────────────────────────────

            if (result?.success) {
                try {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch {}

                await createAppNotification(
                    user.id,
                    'Airtime Recharge Successful',
                    `Successfully delivered ₦${formatCurrency(numAmount)} airtime to ${phoneNumber} (${activeNetwork.toUpperCase()}).${autoRenewalEnabled ? ` (Auto-Renewal: ${renewalFrequency.toUpperCase()})` : ''}`,
                    'airtime',
                    'normal',
                    { route: '/(app)/history' }
                ).catch(() => null);

                // Refresh wallet balance
                fetchData();

                const netLabel = activeNetwork
                    ? `${String(activeNetwork).toUpperCase()} Nigeria`
                    : 'Mobile Network';

                router.replace({
                    pathname: '/success',
                    params: {
                        amount: `₦${formatCurrency(netPayable)}`,
                        type: 'Airtime Recharge',
                        reference: (result as any).reference || (result as any).refNo || '',
                        providerName: netLabel,
                        customerPhone: phoneNumber,
                        description: `${netLabel} Airtime Top-Up`,
                    },
                });
            } else {
                throw new Error('Airtime delivery failed at carrier network.');
            }
        } catch (error: any) {
            console.error('[Airtime Process Error]:', error);
            try {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
            } catch {}

            // Crucial: Refresh balance so user sees their money was never touched
            fetchData();

            const errMsg = error?.message || 'Carrier failed to deliver airtime.';
            Alert.alert(
                'Transaction Unsuccessful',
                `${errMsg}\n\n🛡️ ZERO-DEDUCTION GUARANTEE: Your wallet balance has NOT been debited.`
            );
        } finally {
            setLoading(false);
            setShowSecurityModal(false);
        }
    };

    const handleDialUssd = (code: string) => {
        try {
            Linking.openURL(`tel:${encodeURIComponent(code)}`);
        } catch {
            Clipboard.setStringAsync(code);
            Alert.alert('Code Copied', `Copied ${code} to clipboard.`);
        }
    };

    return (
        <View style={styles.pageWrapper}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1 }}
            >
                {/* ── 1. FLAGSHIP 3D MOTION HEADER (EXACT DATA PAGE TWIN!) ── */}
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
                        isWeb && styles.webPageContainer,
                    ]}
                >
                    {/* Layered 3D Floating Orbs & Glossy Diagonal Sheen */}
                    <View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            right: -28,
                            top: -26,
                            width: 132,
                            height: 132,
                            borderRadius: 66,
                            borderWidth: 14,
                            borderColor: 'rgba(245, 166, 35, 0.12)',
                        }}
                    />
                    <View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            left: -34,
                            bottom: -36,
                            width: 110,
                            height: 110,
                            borderRadius: 55,
                            backgroundColor: 'rgba(56, 189, 248, 0.08)',
                        }}
                    />
                    <View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            top: 0,
                            left: 24,
                            right: 24,
                            height: 1.5,
                            backgroundColor: 'rgba(255, 255, 255, 0.16)',
                        }}
                    />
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

                    {/* Top Row: 3D Back • Title & 3D Wallet Pill • 3D Guide Button */}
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
                                <Ionicons name="flash" size={15} color="#F5A623" />
                                <Text style={{ fontSize: 17.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 }}>
                                    Buy Airtime
                                </Text>
                                <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.22)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.45)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 7 }}>
                                    <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#4ADE80', letterSpacing: 0.5 }}>VTU</Text>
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
                                        ₦{formatCurrency(balance)}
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

                    {/* 3D Step Pill & Live Animated Progress Fill Bar */}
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
                                { n: '1', label: 'Network', done: Boolean(network) },
                                { n: '2', label: 'Phone', done: isPhoneComplete },
                                { n: '3', label: 'Amount', done: isAmountValid },
                            ].map((st, idx) => (
                                <View key={st.n} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                    <View
                                        style={{
                                            width: 18,
                                            height: 18,
                                            borderRadius: 9,
                                            backgroundColor: st.done ? '#22C55E' : 'rgba(255,255,255,0.18)',
                                            borderWidth: 1,
                                            borderColor: st.done ? '#86EFAC' : 'rgba(255,255,255,0.25)',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {st.done ? (
                                            <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                                        ) : (
                                            <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' }}>{st.n}</Text>
                                        )}
                                    </View>
                                    <Text style={{ fontSize: 11, fontWeight: st.done ? '800' : '600', color: st.done ? '#FFFFFF' : 'rgba(255,255,255,0.68)' }}>
                                        {st.label}
                                    </Text>
                                    {idx < 2 ? <Ionicons name="chevron-forward" size={11} color="rgba(255,255,255,0.32)" style={{ marginLeft: 3 }} /> : null}
                                </View>
                            ))}
                        </View>
                        {/* Live Fluid Progress Track */}
                        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                            <Animated.View
                                style={{
                                    height: '100%',
                                    borderRadius: 2,
                                    backgroundColor: canSubmit ? '#4ADE80' : '#F5A623',
                                    width: progressAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: ['6%', '100%'],
                                    }),
                                }}
                            />
                        </View>
                    </View>
                </LinearGradient>

                {/* ── MAIN CLEAN SCROLL CONTENT ── */}
                <ScrollView
                    ref={scrollViewRef}
                    onScroll={(e) => {
                        scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
                    }}
                    scrollEventThrottle={32}
                    style={{ flex: 1 }}
                    contentContainerStyle={[
                        { paddingHorizontal: 15, paddingTop: 14, paddingBottom: hasBottomTabBar ? 230 : 155 },
                        isWeb && styles.webPageContainer,
                    ]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* Dynamic Promo Banners (if configured by Admin) */}
                    <DynamicBanners placement="airtime" />

                    {/* ── STEP 1: INTERACTIVE 3D FLOATING NETWORK CARDS ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.network = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.network = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 13 }, getSpotlightAnimStyle('network', enter1)]}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>1</Text>
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A', letterSpacing: 0.2 }}>
                                    Select Network
                                </Text>
                            </View>
                            {extraNetworks.length > 0 && (
                                <TouchableOpacity
                                    onPress={() => setShowNetworkDropdown(true)}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 4,
                                        backgroundColor: activeExtraNet ? '#0D1B3E' : '#FFFFFF',
                                        paddingHorizontal: 10,
                                        paddingVertical: 4.5,
                                        borderRadius: 11,
                                        borderWidth: 1,
                                        borderBottomWidth: 2.5,
                                        borderColor: activeExtraNet ? '#F5A623' : '#CBD5E1',
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: activeExtraNet ? '#FDE68A' : '#334155' }}>
                                        {activeExtraNet ? activeExtraNet.name : 'More'}
                                    </Text>
                                    <Ionicons name="chevron-down" size={11} color={activeExtraNet ? '#FDE68A' : '#64748B'} />
                                </TouchableOpacity>
                            )}
                        </View>

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                            {primaryNetworks.map(net => {
                                const isSelected = network === net.id;
                                const netStyle = getNetworkStyles(net.id, isSelected);
                                const rate = customDiscounts[net.id] !== undefined ? customDiscounts[net.id] : net.defaultDiscount;
                                const badgeText = rate > 0 ? `${Math.round(rate * 100)}% OFF` : 'VTU';
                                return (
                                    <Animated.View
                                        key={net.id}
                                        style={{
                                            flex: 1,
                                            transform: [{ scale: isSelected ? netBounce : staticOne }, { translateY: isSelected ? -3 : 0 }],
                                        }}
                                    >
                                        <TouchableOpacity
                                            onPress={() => handleSelectNetwork(net.id)}
                                            activeOpacity={0.82}
                                            style={{
                                                borderRadius: 17,
                                                overflow: 'hidden',
                                                borderWidth: isSelected ? 2 : 1,
                                                borderBottomWidth: isSelected ? 4.5 : 3.5,
                                                borderColor: isSelected ? netStyle.border : '#CBD5E1',
                                                backgroundColor: isSelected ? netStyle.bg : '#FFFFFF',
                                                shadowColor: isSelected ? netStyle.border : '#0D1B3E',
                                                shadowOffset: { width: 0, height: isSelected ? 7 : 3 },
                                                shadowOpacity: isSelected ? 0.28 : 0.08,
                                                shadowRadius: isSelected ? 10 : 5,
                                                elevation: isSelected ? 7 : 3,
                                            }}
                                        >
                                            <LinearGradient
                                                colors={isSelected ? [netStyle.bg, '#FFFFFF'] : ['#FFFFFF', '#F8FAFC']}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 0, y: 1 }}
                                                style={{
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    paddingVertical: 10,
                                                    paddingHorizontal: 4,
                                                }}
                                            >
                                                {/* 3D Top Specular Highlight Strip */}
                                                <View
                                                    pointerEvents="none"
                                                    style={{
                                                        position: 'absolute',
                                                        top: 0,
                                                        left: 0,
                                                        right: 0,
                                                        height: 3,
                                                        backgroundColor: isSelected ? netStyle.border : 'rgba(255,255,255,0.8)',
                                                    }}
                                                />
                                                {isSelected && (
                                                    <View
                                                        style={{
                                                            position: 'absolute',
                                                            top: 6,
                                                            right: 5,
                                                            width: 15,
                                                            height: 15,
                                                            borderRadius: 7.5,
                                                            backgroundColor: netStyle.border,
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            shadowColor: netStyle.border,
                                                            shadowOpacity: 0.4,
                                                            shadowRadius: 4,
                                                        }}
                                                    >
                                                        <Ionicons name="checkmark" size={9.5} color="#FFFFFF" />
                                                    </View>
                                                )}
                                                {/* 3D Circular Logo Pedestal */}
                                                <View
                                                    style={{
                                                        width: 36,
                                                        height: 36,
                                                        borderRadius: 12,
                                                        backgroundColor: '#FFFFFF',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        overflow: 'hidden',
                                                        marginBottom: 5,
                                                        borderWidth: 1.5,
                                                        borderColor: isSelected ? netStyle.border : '#E2E8F0',
                                                        shadowColor: '#0D1B3E',
                                                        shadowOffset: { width: 0, height: 2 },
                                                        shadowOpacity: 0.10,
                                                        shadowRadius: 4,
                                                        elevation: 2,
                                                    }}
                                                >
                                                    <Image
                                                        source={NETWORK_LOGOS[net.id]}
                                                        style={{ width: '82%', height: '82%' }}
                                                        resizeMode="contain"
                                                    />
                                                </View>
                                                <Text style={{ fontSize: 10.5, fontWeight: isSelected ? '900' : '800', color: isSelected ? netStyle.text : '#1E293B' }}>
                                                    {net.name}
                                                </Text>
                                                <View
                                                    style={{
                                                        marginTop: 2.5,
                                                        paddingHorizontal: 5,
                                                        paddingVertical: 1,
                                                        borderRadius: 5,
                                                        backgroundColor: rate > 0 ? '#FEF3C7' : isSelected ? 'rgba(13,27,62,0.08)' : '#F1F5F9',
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 7.5, fontWeight: '900', color: rate > 0 ? '#B45309' : '#475569' }}>
                                                        {badgeText}
                                                    </Text>
                                                </View>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </Animated.View>
                                );
                            })}
                        </View>
                    </Animated.View>

                    {/* ── STEP 2: MODERN 3D BEVELED PHONE NUMBER CARD ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.phone = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.phone = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 13 }, getSpotlightAnimStyle('phone', enter2)]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 12,
                                borderWidth: 1,
                                borderBottomWidth: 4,
                                borderColor: isPhoneComplete ? '#86EFAC' : '#CBD5E1',
                                shadowColor: isPhoneComplete ? '#16A34A' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: isPhoneComplete ? 0.14 : 0.08,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            {/* Header + 3D Segmented For Me / For Others Toggle */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: isPhoneComplete ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                        {isPhoneComplete ? (
                                            <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                        ) : (
                                            <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>2</Text>
                                        )}
                                    </View>
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                        Phone Number
                                    </Text>
                                </View>
                                <View style={{ flexDirection: 'row', backgroundColor: '#EEF2F7', borderRadius: 11, padding: 3, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                    {(['self', 'others'] as const).map(mode => {
                                        const active = purchaseMode === mode;
                                        return (
                                            <TouchableOpacity
                                                key={mode}
                                                onPress={() => {
                                                    try { Haptics.selectionAsync(); } catch {}
                                                    setPurchaseMode(mode);
                                                }}
                                                style={{
                                                    paddingHorizontal: 10,
                                                    paddingVertical: 4.5,
                                                    borderRadius: 8,
                                                    backgroundColor: active ? '#0D1B3E' : 'transparent',
                                                    borderBottomWidth: active ? 2 : 0,
                                                    borderBottomColor: '#F5A623',
                                                }}
                                                activeOpacity={0.8}
                                            >
                                                <Text style={{ fontSize: 10.5, fontWeight: '800', color: active ? '#FFFFFF' : '#64748B' }}>
                                                    {mode === 'self' ? 'For Me' : 'For Others'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            {purchaseMode === 'self' ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8FAFC', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1.5, borderColor: '#E2E8F0' }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                            <Ionicons name="person" size={15} color="#FDE047" />
                                        </View>
                                        <View>
                                            <Text style={{ fontSize: 14, fontWeight: '900', color: '#0F172A', letterSpacing: 0.3 }}>
                                                {phoneNumber || userPhone || 'No number on profile'}
                                            </Text>
                                            <Text style={{ fontSize: 10, fontWeight: '600', color: '#64748B' }}>My registered number</Text>
                                        </View>
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => setPurchaseMode('others')}
                                        style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, borderWidth: 1, borderColor: '#BFDBFE' }}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>Change</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <>
                                    <View style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        height: 46,
                                        backgroundColor: isPhoneComplete ? '#F0FDF4' : '#F8FAFC',
                                        borderRadius: 14,
                                        paddingHorizontal: 9,
                                        borderWidth: 1.5,
                                        borderBottomWidth: 3,
                                        borderColor: isPhoneComplete ? '#22C55E' : '#CBD5E1',
                                        marginBottom: 7,
                                    }}>
                                        <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginRight: 8, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden', shadowColor: '#0D1B3E', shadowOpacity: 0.08, shadowRadius: 3 }}>
                                            {network && NETWORK_LOGOS[network] ? (
                                                <Image source={NETWORK_LOGOS[network]} style={{ width: '82%', height: '82%' }} resizeMode="contain" />
                                            ) : (
                                                <Ionicons name="call" size={14} color="#64748B" />
                                            )}
                                        </View>
                                        <TextInput
                                            style={{ flex: 1, fontSize: 14.5, fontWeight: '900', color: '#0F172A', letterSpacing: 0.5 }}
                                            keyboardType="phone-pad"
                                            placeholder="0803 123 4567"
                                            placeholderTextColor="#94A3B8"
                                            value={phoneNumber}
                                            onChangeText={handlePhoneChange}
                                            editable={!loading}
                                        />
                                        {phoneNumber.length === 0 ? (
                                            <TouchableOpacity onPress={handlePasteFromClipboard} style={{ width: 31, height: 31, borderRadius: 9, backgroundColor: '#FFFFFF', borderWidth: 1, borderBottomWidth: 2.5, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
                                                <Ionicons name="clipboard-outline" size={14} color="#475569" />
                                            </TouchableOpacity>
                                        ) : (
                                            <TouchableOpacity onPress={() => handlePhoneChange('')} style={{ padding: 4 }}>
                                                <Ionicons name="close-circle" size={17} color="#94A3B8" />
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity onPress={handleLaunchNativeContactPicker} style={{ width: 31, height: 31, borderRadius: 9, marginLeft: 5, backgroundColor: '#ECFDF5', borderWidth: 1, borderBottomWidth: 2.5, borderColor: '#6EE7B7', alignItems: 'center', justifyContent: 'center' }}>
                                            <Ionicons name="person-add" size={14} color="#16A34A" />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => {
                                                setContactModalTab('beneficiaries');
                                                handleOpenContactModal();
                                            }}
                                            style={{ width: 31, height: 31, borderRadius: 9, marginLeft: 5, backgroundColor: '#EFF6FF', borderWidth: 1, borderBottomWidth: 2.5, borderColor: '#93C5FD', alignItems: 'center', justifyContent: 'center' }}
                                        >
                                            <Ionicons name="people" size={14} color="#0056D2" />
                                        </TouchableOpacity>
                                    </View>

                                    {/* Slim 11-Digit Live Progress Bar */}
                                    <View style={{ height: 3, borderRadius: 2, backgroundColor: '#EEF2F7', overflow: 'hidden', marginBottom: 6 }}>
                                        <View
                                            style={{
                                                height: '100%',
                                                borderRadius: 2,
                                                width: `${Math.min(100, Math.round((phoneNumber.length / 11) * 100))}%`,
                                                backgroundColor: isPhoneComplete ? '#22C55E' : '#F5A623',
                                            }}
                                        />
                                    </View>

                                    {/* Live Digit Counter & Quick Repeat */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: isPhoneComplete ? '#16A34A' : '#64748B' }}>
                                            {isPhoneComplete ? '✓ Number Verified (11 digits)' : `${phoneNumber.length}/11 digits`}
                                        </Text>
                                        {recents.length > 0 && (
                                            <TouchableOpacity
                                                onPress={handleQuickRepeat}
                                                style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FFFBEB', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#FDE68A' }}
                                            >
                                                <Ionicons name="refresh" size={11} color="#D97706" />
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#B45309' }}>Repeat Last</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>

                                    {/* Smart Network Mismatch Warning */}
                                    {isNetworkMismatch && detectedCarrier && (
                                        <View style={{ marginTop: 7, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, padding: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <Text style={{ flex: 1, fontSize: 10.5, color: '#92400E', fontWeight: '700' }}>
                                                Prefix {phoneNumber.slice(0, 4)} is {detectedCarrier.name}
                                            </Text>
                                            <TouchableOpacity
                                                onPress={() => handleSelectNetwork(detectedCarrier.id)}
                                                style={{ backgroundColor: '#D97706', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7, marginLeft: 8 }}
                                            >
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>Switch</Text>
                                            </TouchableOpacity>
                                        </View>
                                    )}

                                    {/* Compact Recent Refills & Saved Beneficiaries Chips */}
                                    {(recents.length > 0 || beneficiaries.length > 0) && (
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5, paddingTop: 7 }}>
                                            {recents.slice(0, 4).map((item, idx) => {
                                                const isPicked = phoneNumber === item.phone;
                                                return (
                                                    <TouchableOpacity
                                                        key={`rec-${item.id || idx}`}
                                                        onPress={() => {
                                                            try { Haptics.selectionAsync(); } catch {}
                                                            setPhoneNumber(item.phone);
                                                            if (item.network && NETWORKS_DATA.some(n => n.id === item.network)) {
                                                                setNetwork(item.network);
                                                            } else {
                                                                detectNetwork(item.phone);
                                                            }
                                                        }}
                                                        style={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            gap: 5,
                                                            paddingHorizontal: 9,
                                                            paddingVertical: 4,
                                                            borderRadius: 10,
                                                            backgroundColor: isPicked ? '#0D1B3E' : '#F8FAFC',
                                                            borderWidth: 1,
                                                            borderColor: isPicked ? '#F5A623' : '#E2E8F0',
                                                        }}
                                                    >
                                                        {item.network && NETWORK_LOGOS[item.network] ? (
                                                            <Image source={NETWORK_LOGOS[item.network]} style={{ width: 13, height: 13 }} resizeMode="contain" />
                                                        ) : null}
                                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: isPicked ? '#FFFFFF' : '#334155' }}>
                                                            {item.phone}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                            {beneficiaries.slice(0, 4).map((b: any, i: number) => {
                                                const phone = cleanNigerianPhone(b.phone_number || b.phone || b.account_number || '');
                                                if (!phone || recents.some(r => r.phone === phone)) return null;
                                                const label = b.name || phone;
                                                const isPicked = phoneNumber === phone;
                                                return (
                                                    <TouchableOpacity
                                                        key={`ben-${b.id || i}`}
                                                        onPress={() => {
                                                            setPhoneNumber(phone);
                                                            detectNetwork(phone);
                                                        }}
                                                        style={{
                                                            paddingHorizontal: 9,
                                                            paddingVertical: 4,
                                                            borderRadius: 10,
                                                            backgroundColor: isPicked ? '#0D1B3E' : '#F8FAFC',
                                                            borderWidth: 1,
                                                            borderColor: isPicked ? '#F5A623' : '#E2E8F0',
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: isPicked ? '#FFFFFF' : '#334155' }}>
                                                            {label}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </ScrollView>
                                    )}
                                </>
                            )}
                        </View>
                    </Animated.View>

                    {/* ── STEP 3: FLAGSHIP 3D AIRTIME AMOUNT & PRESETS GRID ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.amount = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.amount = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 13 }, getSpotlightAnimStyle('amount', enter3)]}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: isAmountValid ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    {isAmountValid ? (
                                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                    ) : (
                                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>3</Text>
                                    )}
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                    Top-Up Amount
                                </Text>
                            </View>
                            {discountSavings > 0 ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, borderWidth: 1, borderColor: '#A7F3D0' }}>
                                    <Ionicons name="sparkles" size={11} color="#059669" />
                                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#059669' }}>
                                        Save ₦{formatCurrency(discountSavings)} ({discountPercentage}% OFF)
                                    </Text>
                                </View>
                            ) : (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, borderWidth: 1, borderColor: '#BFDBFE' }}>
                                    <Ionicons name="shield-checkmark" size={11} color="#1D4ED8" />
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#1D4ED8' }}>Zero Fee • Instant</Text>
                                </View>
                            )}
                        </View>

                        {/* 3D Beveled Amount Input */}
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                height: 52,
                                backgroundColor: isAmountValid ? '#F0FDF4' : '#FFFFFF',
                                borderRadius: 16,
                                paddingHorizontal: 13,
                                borderWidth: 1.5,
                                borderBottomWidth: 3.5,
                                borderColor: isAmountValid ? '#22C55E' : amountFocused ? '#0D1B3E' : '#CBD5E1',
                                shadowColor: isAmountValid ? '#16A34A' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 4 },
                                shadowOpacity: 0.08,
                                shadowRadius: 8,
                                elevation: 3,
                                marginBottom: 10,
                            }}
                        >
                            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                                <Text style={{ fontSize: 16, fontWeight: '900', color: '#FDE047' }}>₦</Text>
                            </View>
                            <TextInput
                                style={{ flex: 1, fontSize: 20, fontWeight: '900', color: '#0F172A', letterSpacing: 0.4 }}
                                keyboardType="number-pad"
                                value={amount}
                                onChangeText={handleAmountChange}
                                placeholder="50 – 50,000"
                                placeholderTextColor="#94A3B8"
                                editable={!loading}
                                onFocus={() => setAmountFocused(true)}
                                onBlur={() => setAmountFocused(false)}
                            />
                            {numAmount > 0 && (
                                <TouchableOpacity onPress={() => setAmount('')} style={{ padding: 4 }}>
                                    <Ionicons name="close-circle" size={19} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* 3-Column 3D Animated Airtime Preset Tiles (Exact Data Plan Card Aesthetic!) */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            {PRESETS.map((val) => {
                                const isSelected = amount === val.toString();
                                const isPopular = val === 1000;
                                const presetPayable = Math.max(0, val - Math.round(val * discountRate));
                                const accentClr = activeNetworkObj.color;
                                return (
                                    <Animated.View
                                        key={val}
                                        style={{
                                            width: '31.5%',
                                            transform: [{ scale: isSelected ? presetBounce : staticOne }, { translateY: isSelected ? -3 : 0 }],
                                        }}
                                    >
                                        <TouchableOpacity
                                            onPress={() => handleSelectPreset(val)}
                                            activeOpacity={0.82}
                                            style={{
                                                borderRadius: 17,
                                                overflow: 'hidden',
                                                borderWidth: isSelected ? 2 : 1,
                                                borderBottomWidth: isSelected ? 4.5 : 3.5,
                                                borderColor: isSelected ? '#F5A623' : isPopular ? '#F59E0B' : '#CBD5E1',
                                                backgroundColor: isSelected ? '#0B1636' : '#FFFFFF',
                                                shadowColor: isSelected ? '#F5A623' : '#0D1B3E',
                                                shadowOffset: { width: 0, height: isSelected ? 7 : 3 },
                                                shadowOpacity: isSelected ? 0.30 : 0.08,
                                                shadowRadius: isSelected ? 10 : 5,
                                                elevation: isSelected ? 8 : 3,
                                            }}
                                        >
                                            <View style={{ height: 3.5, width: '100%', backgroundColor: isSelected ? '#F5A623' : isPopular ? '#F59E0B' : accentClr, opacity: isSelected ? 1 : 0.85 }} />
                                            <LinearGradient
                                                colors={isSelected ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={{ padding: 9, minHeight: 74, justifyContent: 'space-between', overflow: 'hidden' }}
                                            >
                                                {isSelected && (
                                                    <View
                                                        pointerEvents="none"
                                                        style={{
                                                            position: 'absolute',
                                                            top: -18,
                                                            right: -18,
                                                            width: 52,
                                                            height: 52,
                                                            borderRadius: 26,
                                                            backgroundColor: 'rgba(245, 166, 35, 0.14)',
                                                        }}
                                                    />
                                                )}
                                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                    <View
                                                        style={{
                                                            backgroundColor: isPopular ? '#F5A623' : isSelected ? 'rgba(245, 166, 35, 0.24)' : '#F1F5F9',
                                                            paddingHorizontal: 5.5,
                                                            paddingVertical: 1.5,
                                                            borderRadius: 6,
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 7.5, fontWeight: '900', color: isPopular ? '#060D21' : isSelected ? '#FDE68A' : '#475569' }}>
                                                            {isPopular ? '⚡ HOT' : 'VTU'}
                                                        </Text>
                                                    </View>
                                                    {isSelected && <Ionicons name="checkmark-circle" size={14} color="#4ADE80" />}
                                                </View>

                                                <Text style={{ fontSize: 16, fontWeight: '900', color: isSelected ? '#FFFFFF' : '#0F172A', marginTop: 4 }} numberOfLines={1}>
                                                    ₦{val.toLocaleString()}
                                                </Text>
                                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: isSelected ? '#FDE047' : '#64748B' }} numberOfLines={1}>
                                                    {discountRate > 0 ? `Pay ₦${presetPayable.toLocaleString()}` : 'Instant Credit'}
                                                </Text>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </Animated.View>
                                );
                            })}
                        </View>

                        {/* Compact Live Cost Breakdown Pill (Only when amount entered — zero clutter!) */}
                        {numAmount > 0 && (
                            <View
                                style={{
                                    marginTop: 11,
                                    backgroundColor: '#FFFFFF',
                                    borderRadius: 16,
                                    padding: 12,
                                    borderWidth: 1,
                                    borderBottomWidth: 3,
                                    borderColor: isSufficientBalance ? '#E2E8F0' : '#FECACA',
                                }}
                            >
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>
                                        {activeNetworkObj.name} Face Value
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }}>
                                        ₦{formatCurrency(numAmount)}
                                    </Text>
                                </View>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>
                                        {discountSavings > 0 ? `Cashback Discount (${discountPercentage}% OFF)` : 'Service Fee'}
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#059669' }}>
                                        {discountSavings > 0 ? `-₦${formatCurrency(discountSavings)}` : 'FREE (₦0.00)'}
                                    </Text>
                                </View>
                                <View style={{ height: 1, backgroundColor: '#F1F5F9', marginVertical: 6 }} />
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <Ionicons name="shield-checkmark" size={14} color="#059669" />
                                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0F172A' }}>Total Payable</Text>
                                    </View>
                                    <Text style={{ fontSize: 15, fontWeight: '900', color: '#0D1B3E' }}>
                                        ₦{formatCurrency(netPayable)}
                                    </Text>
                                </View>
                            </View>
                        )}
                    </Animated.View>

                    {/* ── STEP 5: OPTIONAL EXTRAS DRAWER (Collapsed by Default — Zero Clutter!) ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.extras = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.extras = e.nativeEvent.layout.y;
                        }}
                        style={[{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderBottomWidth: 3, borderColor: '#E2E8F0', overflow: 'hidden', marginBottom: 14 }, getSpotlightAnimStyle('extras')]}
                    >
                        <TouchableOpacity
                            onPress={() => {
                                safeLayoutAnimation();
                                setShowExtras(v => !v);
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}
                            activeOpacity={0.8}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Ionicons name="options-outline" size={16} color="#0D1B3E" />
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0F172A' }}>
                                    More Options (Auto-Renew • Save • USSD • History)
                                </Text>
                            </View>
                            <Ionicons name={showExtras ? 'chevron-up' : 'chevron-down'} size={16} color="#64748B" />
                        </TouchableOpacity>

                        {showExtras && (
                            <View style={{ paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#F1F5F9', gap: 11, paddingTop: 11 }}>
                                {/* Auto-Renew */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <View style={{ flex: 1, paddingRight: 10 }}>
                                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0F172A' }}>Auto-Renew ({renewalFrequency})</Text>
                                        <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 1 }}>Automatically refill this line on a cycle</Text>
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => {
                                            safeLayoutAnimation();
                                            setAutoRenewalEnabled(!autoRenewalEnabled);
                                        }}
                                        style={[styles.customSwitch, autoRenewalEnabled ? { backgroundColor: '#0D1B3E', borderColor: '#F5A623' } : styles.customSwitchOff]}
                                    >
                                        <View style={[styles.customSwitchThumb, autoRenewalEnabled ? { transform: [{ translateX: 18 }], backgroundColor: '#F5A623' } : styles.customSwitchThumbOff]} />
                                    </TouchableOpacity>
                                </View>

                                {autoRenewalEnabled && (
                                    <View style={{ gap: 7 }}>
                                        <View style={{ flexDirection: 'row', gap: 7 }}>
                                            {(['daily', 'weekly', 'monthly'] as const).map(freq => {
                                                const active = renewalFrequency === freq;
                                                return (
                                                    <TouchableOpacity
                                                        key={freq}
                                                        onPress={() => {
                                                            try { Haptics.selectionAsync(); } catch {}
                                                            setRenewalFrequency(freq);
                                                        }}
                                                        style={{
                                                            flex: 1,
                                                            paddingVertical: 7,
                                                            borderRadius: 10,
                                                            alignItems: 'center',
                                                            backgroundColor: active ? '#0D1B3E' : '#F8FAFC',
                                                            borderWidth: 1,
                                                            borderColor: active ? '#F5A623' : '#E2E8F0',
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : '#475569' }}>
                                                            {freq.charAt(0).toUpperCase() + freq.slice(1)}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                        <Text style={{ fontSize: 10.5, color: '#1D4ED8', fontWeight: '600', backgroundColor: '#EFF6FF', padding: 8, borderRadius: 9 }}>
                                            {renewalFrequency === 'daily' && 'Refills automatically every day at 8:00 AM.'}
                                            {renewalFrequency === 'weekly' && 'Refills automatically every Monday at 8:00 AM.'}
                                            {renewalFrequency === 'monthly' && 'Refills automatically on the 1st of every month at 8:00 AM.'}
                                        </Text>
                                    </View>
                                )}

                                {/* Save Beneficiary */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#334155' }}>Save Number as Beneficiary</Text>
                                    <TouchableOpacity
                                        onPress={() => setSaveBeneficiary(!saveBeneficiary)}
                                        style={[styles.customSwitch, saveBeneficiary ? { backgroundColor: '#0D1B3E', borderColor: '#F5A623' } : styles.customSwitchOff]}
                                    >
                                        <View style={[styles.customSwitchThumb, saveBeneficiary ? { transform: [{ translateX: 18 }], backgroundColor: '#F5A623' } : styles.customSwitchThumbOff]} />
                                    </TouchableOpacity>
                                </View>

                                {/* Quick Actions: Carrier USSD & Recharge History */}
                                <View style={{ flexDirection: 'row', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                                    <TouchableOpacity
                                        onPress={() => handleDialUssd(activeNetworkObj.ussdBalance)}
                                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#EFF6FF', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' }}
                                    >
                                        <Ionicons name="call" size={12} color="#1D4ED8" />
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0D1B3E' }}>Dial {activeNetworkObj.ussdBalance}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => setShowUssdModal(true)}
                                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#F8FAFC', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0' }}
                                    >
                                        <Ionicons name="keypad-outline" size={12} color="#334155" />
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>All USSD</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/history')}
                                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#FFFBEB', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#FDE68A' }}
                                    >
                                        <Ionicons name="receipt-outline" size={12} color="#B45309" />
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309' }}>History</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}
                    </Animated.View>

                    {/* Compact Zero-Deduction Guarantee Footer */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 2, marginBottom: 6 }}>
                        <Ionicons name="shield-checkmark" size={13} color="#059669" />
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>
                            Zero-Deduction Guarantee • Funds debit ONLY after carrier confirms
                        </Text>
                    </View>
                </ScrollView>

                {/* ── STEP 6: FLAGSHIP STICKY 3D SPRING PAY BAR (EXACT DATA PAGE TWIN!) ── */}
                <Animated.View
                    style={[
                        styles.bottomButtonWrapper,
                        {
                            paddingBottom: hasBottomTabBar
                                ? Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 84
                                : Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 8,
                            backgroundColor: '#FFFFFF',
                            borderTopWidth: 1.5,
                            borderTopColor: canSubmit ? 'rgba(245, 166, 35, 0.45)' : '#E2E8F0',
                            shadowColor: '#0D1B3E',
                            shadowOffset: { width: 0, height: -6 },
                            shadowOpacity: 0.10,
                            shadowRadius: 14,
                            elevation: 14,
                        },
                        isWeb && styles.webPageContainer,
                        getSpotlightAnimStyle('pay'),
                    ]}
                >
                    <View ref={(el) => { targetRefs.current.pay = el; }} collapsable={false}>
                        {isAmountValid && (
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
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                                    {network && NETWORK_LOGOS[network] ? (
                                        <Image source={NETWORK_LOGOS[network]} style={{ width: 20, height: 20, borderRadius: 6 }} resizeMode="contain" />
                                    ) : null}
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                                        {activeNetworkObj.name} ₦{numAmount.toLocaleString()}{phoneNumber ? ` • ${phoneNumber}` : ''}
                                    </Text>
                                </View>
                                {balance !== null && balance < netPayable ? (
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/wallet')}
                                        style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#FECACA', marginLeft: 8 }}
                                    >
                                        <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#DC2626' }}>Low Balance • Top Up</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#0D1B3E', marginLeft: 8 }}>
                                        ₦{formatCurrency(netPayable)}
                                    </Text>
                                )}
                            </Animated.View>
                        )}

                        <Animated.View style={{ transform: [{ scale: payPop }] }}>
                            <TouchableOpacity
                                style={[
                                    styles.purchaseBtn,
                                    {
                                        borderRadius: 17,
                                        overflow: 'hidden',
                                        borderWidth: canSubmit ? 1.5 : 0,
                                        borderBottomWidth: canSubmit ? 4 : 0,
                                        borderColor: canSubmit ? '#F5A623' : 'transparent',
                                    },
                                    canSubmit && { shadowColor: '#D97706', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
                                ]}
                                onPress={handleInitiatePurchase}
                                disabled={!canSubmit}
                                activeOpacity={0.85}
                            >
                                {loading ? (
                                    <View style={[styles.purchaseBtnGradient, { backgroundColor: '#0D1B3E' }]}>
                                        <ActivityIndicator color="#FDE047" />
                                    </View>
                                ) : (
                                    <LinearGradient
                                        colors={canSubmit ? ['#060F29', '#0D1B3E', '#1D3E8A'] : ['#CBD5E1', '#CBD5E1']}
                                        style={styles.purchaseBtnGradient}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 0 }}
                                    >
                                        <Ionicons name={canSubmit ? 'flash' : 'call-outline'} size={16} color={canSubmit ? '#FDE047' : '#64748B'} style={{ marginRight: 6 }} />
                                        <Text style={[styles.purchaseBtnText, !canSubmit && { color: '#475569' }]}>
                                            {isAmountValid
                                                ? `Confirm & Pay ₦${formatCurrency(netPayable)}`
                                                : 'Enter Number & Amount'}
                                        </Text>
                                        <Ionicons name="arrow-forward-circle" size={18} color={canSubmit ? '#FDE047' : '#64748B'} style={{ marginLeft: 6 }} />
                                    </LinearGradient>
                                )}
                            </TouchableOpacity>
                        </Animated.View>
                    </View>
                </Animated.View>
            </KeyboardAvoidingView>

            {/* ── EXTRA NETWORK SHEET MODAL (All Network Providers) ── */}
            <Modal
                visible={showNetworkDropdown}
                transparent
                animationType="fade"
                onRequestClose={() => setShowNetworkDropdown(false)}
            >
                <Pressable
                    style={{ flex: 1, backgroundColor: 'rgba(6, 13, 33, 0.65)', justifyContent: 'flex-end' }}
                    onPress={() => setShowNetworkDropdown(false)}
                >
                    <Pressable
                        style={{
                            backgroundColor: '#FFFFFF',
                            borderTopLeftRadius: 28,
                            borderTopRightRadius: 28,
                            maxHeight: '72%',
                            paddingBottom: insets.bottom + 16,
                        }}
                        onPress={e => e.stopPropagation()}
                    >
                        <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 6 }}>
                            <View style={{ width: 42, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1' }} />
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                            <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A' }}>All Airtime Networks</Text>
                            <TouchableOpacity onPress={() => setShowNetworkDropdown(false)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="close" size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={{ paddingHorizontal: 16, paddingTop: 10 }} showsVerticalScrollIndicator={false}>
                            {NETWORKS_DATA.map(net => {
                                const isSelected = network === net.id;
                                const st = getNetworkStyles(net.id, isSelected);
                                return (
                                    <TouchableOpacity
                                        key={net.id}
                                        onPress={() => {
                                            handleSelectNetwork(net.id);
                                            setShowNetworkDropdown(false);
                                        }}
                                        style={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            padding: 12,
                                            borderRadius: 16,
                                            marginBottom: 8,
                                            backgroundColor: isSelected ? st.bg : '#FFFFFF',
                                            borderWidth: 1.5,
                                            borderColor: isSelected ? st.border : '#E2E8F0',
                                        }}
                                    >
                                        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', marginRight: 12, overflow: 'hidden' }}>
                                            <Image source={NETWORK_LOGOS[net.id]} style={{ width: '82%', height: '82%' }} resizeMode="contain" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#0F172A' }}>{net.name}</Text>
                                            <Text style={{ fontSize: 11, color: '#64748B' }}>{net.status}</Text>
                                        </View>
                                        {isSelected && <Ionicons name="checkmark-circle" size={22} color={st.border} />}
                                    </TouchableOpacity>
                                );
                            })}
                            <View style={{ height: 16 }} />
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Comprehensive Contact & Beneficiary Picker Modal */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={showContactModal}
                onRequestClose={() => {
                    setContactSearch('');
                    setShowContactModal(false);
                }}
            >
                <View style={styles.modalBackdrop}>
                    <View style={[styles.modalSheet, isWeb && { maxWidth: 520, alignSelf: 'center', width: '100%' }]}>
                        <View style={styles.modalSheetHeader}>
                            <Text style={styles.modalSheetTitle}>Select Recipient</Text>
                            <TouchableOpacity onPress={() => setShowContactModal(false)}>
                                <Ionicons name="close" size={22} color="#64748B" />
                            </TouchableOpacity>
                        </View>

                        <TouchableOpacity
                            onPress={handleLaunchNativeContactPicker}
                            style={styles.openSystemContactsBtn}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="phone-portrait-outline" size={18} color="#0D1B3E" />
                            <Text style={styles.openSystemContactsText}>Open Phone Address Book</Text>
                            <Ionicons name="chevron-forward" size={16} color="#64748B" />
                        </TouchableOpacity>

                        <View style={styles.modalTabsRow}>
                            <TouchableOpacity
                                onPress={() => setContactModalTab('phonebook')}
                                style={[styles.modalTabBtn, contactModalTab === 'phonebook' && styles.modalTabBtnActive]}
                            >
                                <Ionicons name="book" size={14} color={contactModalTab === 'phonebook' ? '#0D1B3E' : '#64748B'} style={{ marginRight: 6 }} />
                                <Text style={[styles.modalTabBtnText, contactModalTab === 'phonebook' && styles.modalTabBtnTextActive]}>
                                    Phone Contacts ({deviceContacts.length})
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => setContactModalTab('beneficiaries')}
                                style={[styles.modalTabBtn, contactModalTab === 'beneficiaries' && styles.modalTabBtnActive]}
                            >
                                <Ionicons name="people" size={14} color={contactModalTab === 'beneficiaries' ? '#0D1B3E' : '#64748B'} style={{ marginRight: 6 }} />
                                <Text style={[styles.modalTabBtnText, contactModalTab === 'beneficiaries' && styles.modalTabBtnTextActive]}>
                                    Saved ({beneficiaries.length})
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View style={styles.modalSearchBox}>
                            <Ionicons name="search" size={16} color="#94A3B8" style={{ marginRight: 8 }} />
                            <TextInput
                                style={styles.modalSearchInput}
                                placeholder="Search by name or phone..."
                                placeholderTextColor="#94A3B8"
                                value={contactSearch}
                                onChangeText={setContactSearch}
                            />
                            {contactSearch.length > 0 && (
                                <TouchableOpacity onPress={() => setContactSearch('')}>
                                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>

                        {contactModalTab === 'phonebook' ? (
                            loadingDeviceContacts ? (
                                <View style={{ padding: 32, alignItems: 'center' }}>
                                    <ActivityIndicator size="small" color="#0D1B3E" />
                                    <Text style={{ marginTop: 8, color: '#64748B', fontSize: 12 }}>Loading device contacts...</Text>
                                </View>
                            ) : contactsPermissionGranted === false ? (
                                <View style={{ padding: 24, alignItems: 'center' }}>
                                    <Ionicons name="lock-closed-outline" size={32} color="#94A3B8" />
                                    <Text style={{ color: '#0F172A', fontSize: 14, fontWeight: '700', marginTop: 8 }}>
                                        Contacts Access Restricted
                                    </Text>
                                    <Text style={{ color: '#64748B', fontSize: 12, textAlign: 'center', marginTop: 4, marginBottom: 14 }}>
                                        Please enable contacts permission to choose numbers from your address book.
                                    </Text>
                                    <TouchableOpacity onPress={() => loadDeviceContacts(true)} style={styles.grantPermissionBtn}>
                                        <Text style={styles.grantPermissionBtnText}>Grant Permission</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <FlatList
                                    data={deviceContacts.filter(c =>
                                        (c.name || '').toLowerCase().includes(contactSearch.toLowerCase()) ||
                                        (c.phone || '').includes(contactSearch)
                                    )}
                                    keyExtractor={(item) => item.id || item.phone}
                                    renderItem={({ item }) => (
                                        <TouchableOpacity
                                            style={styles.beneficiaryListItem}
                                            onPress={() => {
                                                setPurchaseMode('others');
                                                setPhoneNumber(item.phone);
                                                detectNetwork(item.phone);
                                                setShowContactModal(false);
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <View style={[styles.beneficiaryAvatar, { backgroundColor: '#EFF6FF' }]}>
                                                <Text style={[styles.beneficiaryAvatarText, { color: '#2563EB' }]}>
                                                    {item.name ? item.name[0].toUpperCase() : 'C'}
                                                </Text>
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.beneficiaryItemName}>{item.name}</Text>
                                                <Text style={styles.beneficiaryItemSub}>{item.phone}</Text>
                                            </View>
                                            <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                                        </TouchableOpacity>
                                    )}
                                    ListEmptyComponent={
                                        <View style={{ padding: 24, alignItems: 'center' }}>
                                            <Text style={{ color: '#94A3B8', fontSize: 13 }}>No phonebook contacts found</Text>
                                            <TouchableOpacity onPress={() => loadDeviceContacts(true)} style={{ marginTop: 8 }}>
                                                <Text style={{ color: '#2563EB', fontWeight: '700', fontSize: 12 }}>Reload Contacts</Text>
                                            </TouchableOpacity>
                                        </View>
                                    }
                                />
                            )
                        ) : (
                            <FlatList
                                data={beneficiaries.filter(b =>
                                    (b.name || '').toLowerCase().includes(contactSearch.toLowerCase()) ||
                                    (b.account_number || '').includes(contactSearch)
                                )}
                                keyExtractor={(item, index) => item?.id ? String(item.id) : String(index)}
                                renderItem={({ item }) => (
                                    <TouchableOpacity
                                        style={styles.beneficiaryListItem}
                                        onPress={() => {
                                            const cleaned = cleanNigerianPhone(item.account_number || '');
                                            setPurchaseMode('others');
                                            setPhoneNumber(cleaned);
                                            detectNetwork(cleaned);
                                            setShowContactModal(false);
                                        }}
                                        activeOpacity={0.7}
                                    >
                                        <View style={styles.beneficiaryAvatar}>
                                            <Text style={styles.beneficiaryAvatarText}>
                                                {item.name ? item.name[0].toUpperCase() : 'B'}
                                            </Text>
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.beneficiaryItemName}>{item.name}</Text>
                                            <Text style={styles.beneficiaryItemSub}>{item.account_number}</Text>
                                        </View>
                                        <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                                    </TouchableOpacity>
                                )}
                                ListEmptyComponent={
                                    <View style={{ padding: 24, alignItems: 'center' }}>
                                        <Text style={{ color: '#94A3B8', fontSize: 13 }}>No saved beneficiaries found</Text>
                                    </View>
                                }
                            />
                        )}
                    </View>
                </View>
            </Modal>

            {/* Carrier USSD Modal */}
            <Modal
                animationType="fade"
                transparent={true}
                visible={showUssdModal}
                onRequestClose={() => setShowUssdModal(false)}
            >
                <View style={styles.modalBackdrop}>
                    <View style={[styles.modalSheet, isWeb && { maxWidth: 480, alignSelf: 'center', width: '100%' }]}>
                        <View style={styles.modalSheetHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Ionicons name="keypad" size={20} color="#2563EB" />
                                <Text style={styles.modalSheetTitle}>Carrier USSD Codes</Text>
                            </View>
                            <TouchableOpacity onPress={() => setShowUssdModal(false)}>
                                <Ionicons name="close" size={22} color="#64748B" />
                            </TouchableOpacity>
                        </View>

                        <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 12 }}>
                            Official Nigeria regulatory USSD shortcuts. Tap to dial or copy.
                        </Text>

                        <View style={{ gap: 8 }}>
                            <TouchableOpacity onPress={() => handleDialUssd(activeNetworkObj.ussdBalance)} style={styles.ussdRowCard}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.ussdActionTitle}>Check Airtime Balance</Text>
                                    <Text style={styles.ussdActionSub}>{activeNetworkObj.name} Universal Code</Text>
                                </View>
                                <View style={styles.ussdCodePill}>
                                    <Text style={styles.ussdCodeText}>{activeNetworkObj.ussdBalance}</Text>
                                    <Ionicons name="call" size={12} color="#2563EB" style={{ marginLeft: 4 }} />
                                </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handleDialUssd(activeNetworkObj.ussdData)} style={styles.ussdRowCard}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.ussdActionTitle}>Check Data Balance</Text>
                                    <Text style={styles.ussdActionSub}>{activeNetworkObj.name} Universal Code</Text>
                                </View>
                                <View style={styles.ussdCodePill}>
                                    <Text style={styles.ussdCodeText}>{activeNetworkObj.ussdData}</Text>
                                    <Ionicons name="call" size={12} color="#2563EB" style={{ marginLeft: 4 }} />
                                </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handleDialUssd(activeNetworkObj.ussdBorrow)} style={styles.ussdRowCard}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.ussdActionTitle}>Borrow Airtime / Emergency</Text>
                                    <Text style={styles.ussdActionSub}>{activeNetworkObj.name} Emergency Credit</Text>
                                </View>
                                <View style={styles.ussdCodePill}>
                                    <Text style={styles.ussdCodeText}>{activeNetworkObj.ussdBorrow}</Text>
                                    <Ionicons name="call" size={12} color="#2563EB" style={{ marginLeft: 4 }} />
                                </View>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + ANCHORED 3D FROSTED LIGHT-GLASS GUIDE (EXACT DASHBOARD & DATA STYLE!) ── */}
            {showTour && AIRTIME_TOUR_STEPS[Math.min(tourStep, AIRTIME_TOUR_STEPS.length - 1)] && (() => {
                const safeStep = Math.min(tourStep, AIRTIME_TOUR_STEPS.length - 1);
                const totalSteps = AIRTIME_TOUR_STEPS.length;
                const activeInfo = AIRTIME_TOUR_STEPS[safeStep];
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
                    <Modal
                        visible={showTour}
                        transparent
                        animationType="none"
                        statusBarTranslucent
                        onRequestClose={closeTour}
                    >
                        <View pointerEvents="box-none" style={{ flex: 1, position: 'relative' }}>
                            {/* 4-Pane Soft Airy Frosted Cutout Scrim */}
                            {spotRect && (
                                <>
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, spotRect.y), backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y + spotRect.height, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: 0, width: Math.max(0, spotRect.x), height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                    <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: spotRect.x + spotRect.width, right: 0, height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
                                </>
                            )}

                            {/* GLIDING ANIMATED SPOTLIGHT FRAME + RADAR PULSE HALO + 4 CORNER SCANNER BRACKETS */}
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

                            {/* ANCHORED LUMINOUS 3D FROSTED LIGHT-GLASS CARD */}
                            <Animated.View
                                onLayout={(e) => {
                                    const h = Math.ceil(e.nativeEvent.layout.height);
                                    if (h > 80 && Math.abs(h - tooltipHeight) > 4) {
                                        setTooltipHeight(h);
                                    }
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
                                            {AIRTIME_TOUR_STEPS.map((stItem, idx) => {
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
                                                        {safeStep < totalSteps - 1 ? 'Next' : 'Start Recharging'}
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

            {/* Transaction Confirmation Modal */}
            <TransactionConfirmationModal
                visible={showConfirmation}
                onClose={() => setShowConfirmation(false)}
                onConfirm={() => {
                    setShowConfirmation(false);
                    setTimeout(() => setShowSecurityModal(true), 300);
                }}
                title="Confirm Airtime Purchase"
                network={network || 'mtn'}
                details={[
                    { label: 'Service', value: 'Instant Airtime Recharge' },
                    { label: 'Carrier Network', value: activeNetworkObj.name },
                    { label: 'Recipient Phone', value: phoneNumber },
                    { label: 'Airtime Value', value: `₦${formatCurrency(numAmount)}`, isAmount: true },
                    { label: `Cashback Discount (${discountPercentage}%)`, value: `-₦${formatCurrency(discountSavings)}`, isDiscount: true },
                    { label: 'Auto-Renewal Schedule', value: autoRenewalEnabled ? `Enabled (${renewalFrequency.toUpperCase()})` : 'Disabled (One-Time)' },
                    { label: 'Net Amount to Pay', value: `₦${formatCurrency(netPayable)}`, isTotal: true },
                ]}
            />

            {/* Security PIN Authorization Modal */}
            <SecurityModal
                visible={showSecurityModal}
                onClose={() => setShowSecurityModal(false)}
                onSuccess={() => {
                    processTransaction();
                }}
                title="Authorize Transaction"
                description={`Enter your security PIN to authorize ₦${formatCurrency(netPayable)} airtime top-up for ${phoneNumber}`}
                requiredFor="purchase"
            />
        </View>
    );
}

export default function AirtimeScreen() {
    return (
        <ErrorBoundary
            fallbackTitle="Unable to Load Airtime"
            fallbackSubtitle="An unexpected issue occurred while rendering the airtime screen. Please tap below to retry."
        >
            <AirtimeScreenContent />
        </ErrorBoundary>
    );
}

const styles = StyleSheet.create({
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
        fontSize: 15,
        fontWeight: '900',
        color: '#FFFFFF',
        letterSpacing: 0.3,
    },
    customSwitch: {
        width: 44,
        height: 24,
        borderRadius: 12,
        padding: 2,
        borderWidth: 1.5,
        justifyContent: 'center',
    },
    customSwitchOff: {
        backgroundColor: '#E2E8F0',
        borderColor: '#CBD5E1',
    },
    customSwitchThumb: {
        width: 18,
        height: 18,
        borderRadius: 9,
    },
    customSwitchThumbOff: {
        backgroundColor: '#FFFFFF',
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 33, 0.55)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        maxHeight: '80%',
        padding: 18,
    },
    modalSheetHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    modalSheetTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0F172A',
    },
    openSystemContactsBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#EFF6FF',
        borderWidth: 1.5,
        borderColor: '#BFDBFE',
        borderRadius: 13,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12,
        gap: 8,
    },
    openSystemContactsText: {
        flex: 1,
        fontSize: 12.5,
        fontWeight: '800',
        color: '#1D4ED8',
    },
    modalTabsRow: {
        flexDirection: 'row',
        backgroundColor: '#F1F5F9',
        borderRadius: 11,
        padding: 3,
        marginBottom: 12,
    },
    modalTabBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 7,
        borderRadius: 8,
    },
    modalTabBtnActive: {
        backgroundColor: '#FFFFFF',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
        elevation: 1,
    },
    modalTabBtnText: {
        fontSize: 11.5,
        fontWeight: '600',
        color: '#64748B',
    },
    modalTabBtnTextActive: {
        color: '#0D1B3E',
        fontWeight: '800',
    },
    modalSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 40,
        marginBottom: 12,
    },
    modalSearchInput: {
        flex: 1,
        fontSize: 13,
        color: '#0F172A',
    },
    beneficiaryListItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
        gap: 10,
    },
    beneficiaryAvatar: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: 'rgba(13, 27, 62, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    beneficiaryAvatarText: {
        fontSize: 13.5,
        fontWeight: '800',
        color: '#0D1B3E',
    },
    beneficiaryItemName: {
        fontSize: 13,
        fontWeight: '700',
        color: '#0F172A',
    },
    beneficiaryItemSub: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 1,
    },
    grantPermissionBtn: {
        backgroundColor: '#0D1B3E',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 10,
    },
    grantPermissionBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '800',
    },
    ussdRowCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#F8FAFC',
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        padding: 12,
    },
    ussdActionTitle: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#0F172A',
    },
    ussdActionSub: {
        fontSize: 10.5,
        color: '#64748B',
        marginTop: 1,
    },
    ussdCodePill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    ussdCodeText: {
        color: '#1D4ED8',
        fontSize: 12,
        fontWeight: '800',
    },
});
