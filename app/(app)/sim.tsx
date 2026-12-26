import { View, Text, TouchableOpacity, ScrollView, Alert, ActivityIndicator, Image, Platform, StyleSheet, RefreshControl, Modal, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { KetawancyService, KetawancySimPlan } from '../../services/ketawancy';
import SecurityModal from '../../components/SecurityModal';
import BrandAlertModal, { AlertType, BrandAlertState } from '../../components/BrandAlertModal';
import DynamicBanners from '../../components/DynamicBanners';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const T = {
    navy: '#0d1b3e',
    navyMid: '#1e293b',
    gold: '#f5a623',
    goldDk: '#d4890e',
    white: '#ffffff',
    bg: '#f4f7fc',
    border: '#e2e8f0',
    sub: '#64748b',
    text: '#0f172a',
    red: '#dc2626',
    green: '#16a34a',
    blue: '#2563eb',
};

const SIM_NETWORKS_META: Record<string, {
    logo: any;
    color: string;
    gradStart: string;
    gradMid: string;
    lightBg: string;
    tag: string;
    speed: string;
    features: string[];
}> = {
    ratel: {
        logo: require('../../assets/images/ratel_alat.png'),
        color: '#B45309',
        gradStart: '#92400E',
        gradMid: '#1E293B',
        lightBg: '#FEF3C7',
        tag: 'Instant 4G/LTE',
        speed: 'High Speed LTE',
        features: ['Instant API Line Assignment', 'Voice & Unlimited Data'],
    },
    kirani: {
        logo: require('../../assets/images/kirani.png'),
        color: '#2563EB',
        gradStart: '#1D4ED8',
        gradMid: '#0F1F4B',
        lightBg: '#EFF6FF',
        tag: 'Fast 4G Broadband',
        speed: 'Multi-band 4G',
        features: ['Nationwide Coverage', 'HD Voice & Bundles'],
    },
    alpha: {
        logo: require('../../assets/images/alpha_logo.png'),
        color: '#DC2626',
        gradStart: '#B91C1C',
        gradMid: '#1E1B4B',
        lightBg: '#FEF2F2',
        tag: 'Unlimited Telecom',
        speed: 'Ultra Fast Data',
        features: ['Zero Buffering', 'Unlimited Bundles'],
    },
    smile: {
        logo: require('../../assets/images/smile_logo.png'),
        color: '#EC4899',
        gradStart: '#BE185D',
        gradMid: '#1E1B4B',
        lightBg: '#FDF2F8',
        tag: 'SuperFast 4G LTE',
        speed: '4G LTE Broadband',
        features: ['Broadband & Router Ready', 'SmileVoice Compatible'],
    },
    sahal: {
        logo: require('../../assets/images/sahal.png'),
        color: '#E11D48',
        gradStart: '#9F1239',
        gradMid: '#0F172A',
        lightBg: '#FFF1F2',
        tag: 'Sahal Telecom 4G',
        speed: '4G LTE Cellular',
        features: ['Dedicated SIM', 'Instant Provisioning'],
    },
    vitel: {
        logo: require('../../assets/images/vitel.png'),
        color: '#6366F1',
        gradStart: '#4338CA',
        gradMid: '#0F172A',
        lightBg: '#EEF2FF',
        tag: 'Special Carrier',
        speed: '4G LTE Voice',
        features: ['Corporate Ready', 'Multi-device Compatible'],
    },
};

function SimCardScreenContent() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: winHeight } = useWindowDimensions();
    const isWeb = Platform.OS === 'web';
    const isWebDesktop = isWeb && windowWidth >= 768;
    const hasBottomTabBar = !isWebDesktop;
    const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;

    const [user, setUser] = useState<any>(null);
    const [balance, setBalance] = useState<number | null>(null);
    const [simPlans, setSimPlans] = useState<KetawancySimPlan[]>([]);
    const [selectedPlan, setSelectedPlan] = useState<KetawancySimPlan | null>(null);
    const [loadingPlans, setLoadingPlans] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [showNetworkModal, setShowNetworkModal] = useState(false);

    // Flow states
    const [showSecurityModal, setShowSecurityModal] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [purchasedSim, setPurchasedSim] = useState<any>(null);
    const [isMaintenance, setIsMaintenance] = useState(false);
    const [maintenanceMsg, setMaintenanceMsg] = useState('SIM Card activation service is temporarily undergoing scheduled maintenance.');

    // Executive In-App Alert State
    const [brandAlert, setBrandAlert] = useState<BrandAlertState>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
        buttonText: 'OK',
    });

    // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine (Matches Dashboard, Data & Airtime!) ──
    type SimTourKey = 'wallet' | 'card' | 'providers' | 'summary' | 'pay';
    type SpotRect = { x: number; y: number; width: number; height: number };
    const [showTour, setShowTour] = useState(false);
    const [tourStep, setTourStep] = useState(0);
    const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
    const [tooltipHeight, setTooltipHeight] = useState<number>(232);
    const scrollViewRef = useRef<ScrollView | null>(null);
    const scrollOffsetRef = useRef<number>(0);
    const headerBottomRef = useRef<number>(185);
    const targetRefs = useRef<Partial<Record<SimTourKey, any>>>({});
    const sectionYRef = useRef<{ card: number; providers: number; summary: number }>({
        card: 0,
        providers: 220,
        summary: 520,
    });

    // 3D Motion & Spring Animations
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
    const cardPop = useRef(new Animated.Value(1)).current;
    const cardSheen = useRef(new Animated.Value(-160)).current;
    const payPop = useRef(new Animated.Value(1)).current;
    const progressAnim = useRef(new Animated.Value(0)).current;
    const staticOne = useRef(new Animated.Value(1)).current;
    const enter1 = useRef(new Animated.Value(0)).current;
    const enter2 = useRef(new Animated.Value(0)).current;
    const enter3 = useRef(new Animated.Value(0)).current;

    const triggerCardPop = () => {
        const useNative = Platform.OS !== 'web';
        cardPop.setValue(0.94);
        cardSheen.setValue(-160);
        payPop.setValue(0.95);
        Animated.parallel([
            Animated.spring(cardPop, { toValue: 1, friction: 5.2, tension: 95, useNativeDriver: useNative }),
            Animated.timing(cardSheen, { toValue: 440, duration: 760, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
            Animated.spring(payPop, { toValue: 1, friction: 5.5, tension: 110, useNativeDriver: useNative }),
        ]).start();
    };

    // Staggered 3D cascade entrance on screen open
    useEffect(() => {
        const useNative = Platform.OS !== 'web';
        Animated.stagger(85, [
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

    // Update live header progress bar when plan/purchase status changes
    useEffect(() => {
        const score = purchasedSim ? 1 : selectedPlan ? 0.66 : 0.25;
        Animated.timing(progressAnim, {
            toValue: score,
            duration: 300,
            useNativeDriver: false,
        }).start();
    }, [selectedPlan, purchasedSim, progressAnim]);

    const SIM_TOUR_STEPS = useMemo(
        () => [
            {
                key: 'wallet' as SimTourKey,
                icon: 'wallet' as const,
                accent: ['#F5A623', '#D4890E'] as [string, string],
                accentColor: '#D97706',
                tag: 'LIVE WALLET',
                title: '4G/LTE SIM & Live Balance',
                desc: 'Check your live wallet balance and activation progress right at the top. Tap your balance pill anytime to top up instantly.',
            },
            {
                key: 'card' as SimTourKey,
                icon: 'hardware-chip' as const,
                accent: ['#0EA5E9', '#0369A1'] as [string, string],
                accentColor: '#0284C7',
                tag: '3D SIM PREVIEW',
                title: 'Interactive 3D SIM Card',
                desc: 'Watch your live metallic 3D SIM card update instantly with your chosen carrier logo, speed tier, assigned line, and activation fee.',
            },
            {
                key: 'providers' as SimTourKey,
                icon: 'cellular' as const,
                accent: ['#8B5CF6', '#6D28D9'] as [string, string],
                accentColor: '#7C3AED',
                tag: 'STEP 1 • CARRIER',
                title: 'Select 3D SIM Provider',
                desc: 'Tap any 3D carrier card (Kirani, Ratel, Alpha, Smile, Sahal, or VITEL) in 1 click to compare features and live activation pricing.',
            },
            {
                key: 'summary' as SimTourKey,
                icon: 'shield-checkmark' as const,
                accent: ['#10B981', '#047857'] as [string, string],
                accentColor: '#059669',
                tag: 'ORDER DETAILS',
                title: 'Instant API Provisioning',
                desc: 'Review included carrier perks and your live balance check here. Protected by our 100% Zero-Deduction Guarantee if activation fails.',
            },
            {
                key: 'pay' as SimTourKey,
                icon: 'flash' as const,
                accent: ['#0D1B3E', '#2563EB'] as [string, string],
                accentColor: '#2563EB',
                tag: 'INSTANT ACTIVATE',
                title: 'Pay & Activate in Seconds',
                desc: 'Tap Pay & Activate below, enter your 4-digit security PIN, and receive your assigned SIM line number immediately!',
            },
        ],
        []
    );

    const measureTarget = useCallback(
        (key: SimTourKey, rawForScroll = false): Promise<SpotRect | null> => {
            return new Promise((resolve) => {
                const node = targetRefs.current[key];
                if (!node) {
                    resolve(null);
                    return;
                }

                const pad = 6;
                const isScrollSection = key === 'card' || key === 'providers' || key === 'summary';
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
        const safeIdx = Math.min(tourStep, Math.max(0, SIM_TOUR_STEPS.length - 1));
        const activeStep = SIM_TOUR_STEPS[safeIdx];
        const activeKey = activeStep?.key;

        const isFixedOrTop = activeKey === 'wallet' || activeKey === 'card' || activeKey === 'pay';
        const scrollTargetIntoView = async () => {
            if (activeKey === 'wallet' || activeKey === 'card') {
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
    }, [showTour, tourStep, SIM_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

    useEffect(() => {
        AsyncStorage.getItem('@sim_spotlight_tour_v1')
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
        AsyncStorage.setItem('@sim_spotlight_tour_v1', '1').catch(() => {});
    };

    const getSpotlightAnimStyle = (key: SimTourKey, enterAnim?: Animated.Value) => {
        const activeKey = SIM_TOUR_STEPS[Math.min(tourStep, SIM_TOUR_STEPS.length - 1)]?.key;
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

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        try {
            const { data: flagData } = await supabase
                .from('feature_flags')
                .select('is_enabled, maintenance_message')
                .eq('feature_key', 'feature_sim')
                .maybeSingle();

            if (flagData && flagData.is_enabled === false) {
                setIsMaintenance(true);
                if (flagData.maintenance_message) setMaintenanceMsg(flagData.maintenance_message);
            }

            const { data: { user: authUser } } = await supabase.auth.getUser();
            if (authUser) {
                setUser(authUser);
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('balance, phone, full_name, email')
                    .eq('id', authUser.id)
                    .maybeSingle();

                if (profile) {
                    setBalance(Number(profile.balance || 0));
                }
            }

            const plans = await KetawancyService.getSimPlans();

            // Sync with custom pricing and status stored in app_settings (key: sim_plans_custom)
            try {
                const { data: settingData } = await supabase
                    .from('app_settings')
                    .select('value')
                    .eq('key', 'sim_plans_custom')
                    .maybeSingle();

                if (settingData && settingData.value) {
                    const dbPlans = typeof settingData.value === 'string' ? JSON.parse(settingData.value) : settingData.value;
                    if (Array.isArray(dbPlans) && dbPlans.length > 0) {
                        const dbMap = new Map<string, any>();
                        dbPlans.forEach((p: any) => {
                            if (p.id) dbMap.set(p.id, p);
                            if (p.network) dbMap.set(p.network.toLowerCase(), p);
                        });

                        const merged = plans
                            .map(p => {
                                const netKey = (p.network || p.name || '').toLowerCase();
                                const found = dbMap.get(p._id) || dbMap.get(netKey);
                                if (found) {
                                    return {
                                        ...p,
                                        name: found.name || p.name,
                                        price: typeof found.price === 'number' ? found.price : p.price,
                                        description: found.description || p.description,
                                        status: found.status || p.status,
                                    };
                                }
                                return p;
                            })
                            .filter(p => p.status !== 'off');

                        setSimPlans(merged);
                        if (merged.length > 0) {
                            setSelectedPlan(merged[0]);
                        }
                        return;
                    }
                }
            } catch (mergeErr) {
                console.warn('[SIM Screen] Merge sim_plans warning:', mergeErr);
            }

            setSimPlans(plans);
            if (plans.length > 0) {
                setSelectedPlan(plans[0]);
            }
        } catch (e) {
            console.error('[SIM Screen] Load error:', e);
        } finally {
            setLoadingPlans(false);
            setRefreshing(false);
        }
    };

    const onRefresh = () => {
        setRefreshing(true);
        loadData();
    };

    const getPlanMeta = (plan: KetawancySimPlan) => {
        const key = (plan.network || plan.name || '').toLowerCase();
        if (key.includes('ratel')) return SIM_NETWORKS_META.ratel;
        if (key.includes('kirani')) return SIM_NETWORKS_META.kirani;
        if (key.includes('alpha')) return SIM_NETWORKS_META.alpha;
        if (key.includes('smile')) return SIM_NETWORKS_META.smile;
        if (key.includes('sahal')) return SIM_NETWORKS_META.sahal;
        if (key.includes('vitel')) return SIM_NETWORKS_META.vitel;
        return SIM_NETWORKS_META.kirani;
    };

    const handleSelectPlan = (plan: KetawancySimPlan) => {
        try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch {}
        setSelectedPlan(plan);
        triggerCardPop();
    };

    const handleInitiatePurchase = () => {
        if (isMaintenance) {
            showAlert('Maintenance Notice', maintenanceMsg, 'warning');
            return;
        }

        if (!selectedPlan) {
            showAlert('Selection Required', 'Please select a SIM card type to continue.', 'info');
            return;
        }

        if (balance !== null && balance < selectedPlan.price) {
            showAlert(
                'Insufficient Wallet Balance',
                `Your wallet balance (₦${balance.toLocaleString()}) cannot cover this SIM purchase (₦${selectedPlan.price.toLocaleString()}). Please fund your wallet.`,
                'warning',
                'Fund Wallet',
                () => router.push('/(app)/wallet'),
                true,
                'Cancel'
            );
            return;
        }

        setShowSecurityModal(true);
    };

    const handleConfirmPurchase = async () => {
        setShowSecurityModal(false);
        if (!user || !selectedPlan) return;

        setProcessing(true);
        try {
            const result = await KetawancyService.purchaseSim({
                userId: user.id,
                planId: selectedPlan._id,
                planName: selectedPlan.name,
                price: selectedPlan.price,
            });

            if (result.success) {
                try {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch {}

                setBalance(result.newBalance);
                const assignedSim = {
                    ...result.simCard,
                    refNo: result.refNo,
                    planName: selectedPlan.name,
                    price: selectedPlan.price,
                    date: new Date().toLocaleDateString(),
                };
                setPurchasedSim(assignedSim);

                const assignedPhone = result.simCard?.number || 'Assigned by Provider';
                showAlert(
                    'SIM Activated Successfully! 🎉',
                    `Your ${selectedPlan.name} is now active!\n\nReference: ${result.refNo}\nLine/SIM Number: ${assignedPhone}\nAmount Paid: ₦${selectedPlan.price.toLocaleString()}`,
                    'success',
                    'View SIM Details',
                    () => {}
                );
            }
        } catch (err: any) {
            const errorMsg = err?.message || 'Failed to purchase SIM. Your wallet balance was not debited.';
            showAlert('Purchase Failed', errorMsg, 'error');
        } finally {
            setProcessing(false);
        }
    };

    const activeMeta = selectedPlan ? getPlanMeta(selectedPlan) : SIM_NETWORKS_META.kirani;
    const isSufficientBalance = balance === null || !selectedPlan || balance >= selectedPlan.price;
    const isPayReady = Boolean(selectedPlan && !processing && !isMaintenance && isSufficientBalance);

    return (
        <View style={s.pageWrapper}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* ── 1. FLAGSHIP 3D MOTION HEADER (EXACT DATA & AIRTIME TWIN!) ── */}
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
                {/* Layered 3D Floating Orbs & Diagonal Shimmer */}
                <View pointerEvents="none" style={{ position: 'absolute', right: -28, top: -26, width: 132, height: 132, borderRadius: 66, borderWidth: 14, borderColor: 'rgba(245, 166, 35, 0.12)' }} />
                <View pointerEvents="none" style={{ position: 'absolute', left: -34, bottom: -36, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(56, 189, 248, 0.08)' }} />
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
                            <Ionicons name="hardware-chip" size={15} color="#F5A623" />
                            <Text style={{ fontSize: 17.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 }}>
                                Buy SIM
                            </Text>
                            <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.22)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.45)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 7 }}>
                                <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#4ADE80', letterSpacing: 0.5 }}>4G/LTE</Text>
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
                                    ₦{balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
                            { n: '1', label: 'Provider', done: Boolean(selectedPlan) },
                            { n: '2', label: 'Preview', done: Boolean(selectedPlan) },
                            { n: '3', label: 'Activate', done: Boolean(purchasedSim) },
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
                    <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                        <Animated.View
                            style={{
                                height: '100%',
                                borderRadius: 2,
                                backgroundColor: purchasedSim ? '#4ADE80' : '#F5A623',
                                width: progressAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: ['10%', '100%'],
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
                    { paddingHorizontal: 15, paddingTop: 14, paddingBottom: hasBottomTabBar ? 235 : 160 },
                    isWeb && s.webPageContainer,
                ]}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.navy} />}
            >
                <DynamicBanners placement="sim" />

                {/* Maintenance Alert */}
                {isMaintenance && (
                    <View style={s.maintenanceBox}>
                        <Ionicons name="warning" size={22} color="#D97706" />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={s.maintenanceTitle}>Service Under Maintenance</Text>
                            <Text style={s.maintenanceDesc}>{maintenanceMsg}</Text>
                        </View>
                    </View>
                )}

                {/* ── 2. FLAGSHIP 3D METALLIC INTERACTIVE SIM CARD SHOWCASE ── */}
                {selectedPlan && (
                    <Animated.View
                        ref={(el) => { targetRefs.current.card = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.card = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 15 }, getSpotlightAnimStyle('card', enter1)]}
                    >
                        <Animated.View style={{ transform: [{ scale: cardPop }] }}>
                            <View
                                style={{
                                    borderRadius: 24,
                                    overflow: 'hidden',
                                    borderWidth: 1.5,
                                    borderBottomWidth: 5,
                                    borderColor: 'rgba(245, 166, 35, 0.55)',
                                    shadowColor: activeMeta.color,
                                    shadowOffset: { width: 0, height: 10 },
                                    shadowOpacity: 0.28,
                                    shadowRadius: 16,
                                    elevation: 10,
                                }}
                            >
                                <LinearGradient
                                    colors={[activeMeta.gradStart, activeMeta.gradMid, '#050B1D']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={{ padding: 18, position: 'relative', overflow: 'hidden' }}
                                >
                                    {/* 3D Decorative Metallic Rings & One-Shot Specular Sheen */}
                                    <View pointerEvents="none" style={{ position: 'absolute', right: -30, top: -32, width: 136, height: 136, borderRadius: 68, borderWidth: 16, borderColor: 'rgba(255,255,255,0.08)' }} />
                                    <View pointerEvents="none" style={{ position: 'absolute', left: -24, bottom: -36, width: 112, height: 112, borderRadius: 56, backgroundColor: 'rgba(245, 166, 35, 0.10)' }} />
                                    <Animated.View
                                        pointerEvents="none"
                                        style={{
                                            position: 'absolute',
                                            top: -40,
                                            bottom: -40,
                                            width: 58,
                                            backgroundColor: 'rgba(255, 255, 255, 0.16)',
                                            transform: [{ translateX: cardSheen }, { rotate: '22deg' }],
                                        }}
                                    />

                                    {/* Top Row: 3D Gold SIM Chip + Live Badge + Carrier Logo Pedestal */}
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                            <LinearGradient
                                                colors={['#FDE68A', '#F5A623', '#B45309']}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={s.chipGraphic}
                                            >
                                                <View style={s.chipLineHoriz} />
                                                <View style={s.chipLineVert} />
                                                <Ionicons name="hardware-chip" size={18} color="#451A03" />
                                            </LinearGradient>
                                            <View>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                                    <View style={{ width: 6.5, height: 6.5, borderRadius: 3.5, backgroundColor: '#4ADE80' }} />
                                                    <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#86EFAC', letterSpacing: 0.7 }}>
                                                        API INSTANT SIM
                                                    </Text>
                                                </View>
                                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: 'rgba(255,255,255,0.72)', marginTop: 1 }}>
                                                    {activeMeta.speed}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={s.networkLogoWrap}>
                                            <Image source={activeMeta.logo} style={s.previewLogo} resizeMode="contain" />
                                        </View>
                                    </View>

                                    {/* Center: Carrier Name & Live Provisioning Line */}
                                    <View style={{ marginVertical: 16 }}>
                                        <Text style={s.previewPlanName}>{selectedPlan.name.toUpperCase()}</Text>
                                        <Text style={s.previewPhoneNum}>
                                            {purchasedSim?.number ? purchasedSim.number : 'INSTANT ONLINE LINE'}
                                        </Text>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
                                            {activeMeta.features.map((feat, idx) => (
                                                <View
                                                    key={idx}
                                                    style={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        gap: 4,
                                                        backgroundColor: 'rgba(255,255,255,0.12)',
                                                        paddingHorizontal: 8,
                                                        paddingVertical: 3,
                                                        borderRadius: 8,
                                                        borderWidth: 1,
                                                        borderColor: 'rgba(255,255,255,0.15)',
                                                    }}
                                                >
                                                    <Ionicons name="checkmark-circle" size={10.5} color="#4ADE80" />
                                                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#FFFFFF' }}>{feat}</Text>
                                                </View>
                                            ))}
                                        </View>
                                    </View>

                                    {/* Bottom Strip: Network Tag & Bold Gold Activation Fee */}
                                    <View style={s.previewBottom}>
                                        <View>
                                            <Text style={s.previewSubLabel}>CARRIER TIER</Text>
                                            <Text style={s.previewSubVal}>{activeMeta.tag}</Text>
                                        </View>
                                        <View style={{ alignItems: 'flex-end' }}>
                                            <Text style={s.previewSubLabel}>ACTIVATION FEE</Text>
                                            <Text style={s.previewPrice}>₦{selectedPlan.price.toLocaleString()}</Text>
                                        </View>
                                    </View>
                                </LinearGradient>
                            </View>
                        </Animated.View>
                    </Animated.View>
                )}

                {/* Inline Success Order Card */}
                {purchasedSim && (
                    <View style={s.successBox}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Ionicons name="checkmark-circle" size={26} color="#16a34a" />
                            <View style={{ marginLeft: 10, flex: 1 }}>
                                <Text style={s.successTitle}>SIM Activated Successfully!</Text>
                                <Text style={s.successSubtitle}>Reference: {purchasedSim.refNo}</Text>
                            </View>
                        </View>

                        <View style={s.assignedNumberBox}>
                            <Text style={s.assignedLabel}>Assigned Line Number:</Text>
                            <View style={s.assignedRow}>
                                <Text style={s.assignedValue}>{purchasedSim.number || 'Provisioned'}</Text>
                                {purchasedSim.number && (
                                    <TouchableOpacity
                                        onPress={() => {
                                            Clipboard.setStringAsync(purchasedSim.number || '');
                                            Alert.alert('Copied', 'SIM line number copied to clipboard');
                                        }}
                                        style={s.copyBtn}
                                    >
                                        <Ionicons name="copy-outline" size={15} color="#2563eb" />
                                        <Text style={s.copyBtnTxt}>Copy</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>

                        <TouchableOpacity onPress={() => setPurchasedSim(null)} style={s.dismissSuccessBtn}>
                            <Text style={s.dismissSuccessText}>Dismiss</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* ── 3. STEP 1: INTERACTIVE 3D FLOATING SIM PROVIDER CARDS GRID ── */}
                <Animated.View
                    ref={(el) => { targetRefs.current.providers = el; }}
                    collapsable={false}
                    onLayout={(e) => {
                        sectionYRef.current.providers = e.nativeEvent.layout.y;
                    }}
                    style={[{ marginBottom: 15 }, getSpotlightAnimStyle('providers', enter2)]}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: selectedPlan ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                {selectedPlan ? (
                                    <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                ) : (
                                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>1</Text>
                                )}
                            </View>
                            <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A', letterSpacing: 0.2 }}>
                                Select SIM Provider {simPlans.length > 0 ? `(${simPlans.length})` : ''}
                            </Text>
                        </View>

                        {simPlans.length > 0 && (
                            <TouchableOpacity
                                onPress={() => setShowNetworkModal(true)}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 4,
                                    backgroundColor: '#FFFFFF',
                                    paddingHorizontal: 10,
                                    paddingVertical: 4.5,
                                    borderRadius: 11,
                                    borderWidth: 1,
                                    borderBottomWidth: 2.5,
                                    borderColor: '#CBD5E1',
                                }}
                                activeOpacity={0.8}
                            >
                                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#334155' }}>List View</Text>
                                <Ionicons name="list" size={12} color="#64748B" />
                            </TouchableOpacity>
                        )}
                    </View>

                    {loadingPlans ? (
                        <View style={{ height: 130, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <ActivityIndicator size="large" color={T.navy} />
                            <Text style={{ color: '#64748B', marginTop: 8, fontSize: 12, fontWeight: '700' }}>Loading live SIM providers...</Text>
                        </View>
                    ) : simPlans.length === 0 ? (
                        <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 28, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Ionicons name="hardware-chip-outline" size={28} color="#94A3B8" />
                            <Text style={{ color: '#64748B', fontSize: 13, fontWeight: '700', marginTop: 6 }}>No SIM providers available right now</Text>
                            <TouchableOpacity onPress={onRefresh} style={{ marginTop: 10, backgroundColor: '#0D1B3E', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 }}>
                                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Reload SIM Plans</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
                            {simPlans.map((plan) => {
                                const meta = getPlanMeta(plan);
                                const isSel = selectedPlan?._id === plan._id;
                                return (
                                    <Animated.View
                                        key={plan._id}
                                        style={{
                                            width: '48.5%',
                                            transform: [{ scale: isSel ? cardPop : staticOne }, { translateY: isSel ? -3 : 0 }],
                                        }}
                                    >
                                        <TouchableOpacity
                                            onPress={() => handleSelectPlan(plan)}
                                            activeOpacity={0.82}
                                            style={{
                                                borderRadius: 18,
                                                overflow: 'hidden',
                                                borderWidth: isSel ? 2 : 1,
                                                borderBottomWidth: isSel ? 4.5 : 3.5,
                                                borderColor: isSel ? '#F5A623' : '#CBD5E1',
                                                backgroundColor: isSel ? '#0B1636' : '#FFFFFF',
                                                shadowColor: isSel ? '#F5A623' : '#0D1B3E',
                                                shadowOffset: { width: 0, height: isSel ? 7 : 3 },
                                                shadowOpacity: isSel ? 0.30 : 0.08,
                                                shadowRadius: isSel ? 10 : 5,
                                                elevation: isSel ? 8 : 3,
                                            }}
                                        >
                                            <View style={{ height: 3.5, width: '100%', backgroundColor: isSel ? '#F5A623' : meta.color }} />
                                            <LinearGradient
                                                colors={isSel ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={{ padding: 11, minHeight: 112, justifyContent: 'space-between', overflow: 'hidden' }}
                                            >
                                                {isSel && (
                                                    <View pointerEvents="none" style={{ position: 'absolute', top: -18, right: -18, width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(245, 166, 35, 0.14)' }} />
                                                )}

                                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                    <View
                                                        style={{
                                                            width: 36,
                                                            height: 36,
                                                            borderRadius: 11,
                                                            backgroundColor: '#FFFFFF',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            borderWidth: 1.5,
                                                            borderColor: isSel ? '#F5A623' : '#E2E8F0',
                                                            overflow: 'hidden',
                                                        }}
                                                    >
                                                        <Image source={meta.logo} style={{ width: '80%', height: '80%' }} resizeMode="contain" />
                                                    </View>

                                                    {isSel ? (
                                                        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' }}>
                                                            <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                                        </View>
                                                    ) : (
                                                        <View style={{ backgroundColor: meta.lightBg, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                                                            <Text style={{ fontSize: 7.5, fontWeight: '900', color: meta.color }}>4G LTE</Text>
                                                        </View>
                                                    )}
                                                </View>

                                                <View style={{ marginTop: 8 }}>
                                                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: isSel ? '#FFFFFF' : '#0F172A' }} numberOfLines={1}>
                                                        {plan.name}
                                                    </Text>
                                                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: isSel ? 'rgba(255,255,255,0.72)' : '#64748B', marginTop: 1 }} numberOfLines={1}>
                                                        {meta.tag}
                                                    </Text>
                                                </View>

                                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 7 }}>
                                                    <Text style={{ fontSize: 14, fontWeight: '900', color: isSel ? '#FDE047' : '#0D1B3E' }}>
                                                        ₦{plan.price.toLocaleString()}
                                                    </Text>
                                                    <Text style={{ fontSize: 8.5, fontWeight: '800', color: isSel ? '#86EFAC' : '#059669' }}>
                                                        Instant
                                                    </Text>
                                                </View>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </Animated.View>
                                );
                            })}
                        </View>
                    )}
                </Animated.View>

                {/* ── 4. STEP 2: 3D ACTIVATION ORDER SUMMARY & QUICK LINKS ── */}
                {selectedPlan && (
                    <Animated.View
                        ref={(el) => { targetRefs.current.summary = el; }}
                        collapsable={false}
                        onLayout={(e) => {
                            sectionYRef.current.summary = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('summary', enter3)]}
                    >
                        <View
                            style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                padding: 14,
                                borderWidth: 1,
                                borderBottomWidth: 4,
                                borderColor: isSufficientBalance ? '#CBD5E1' : '#FECACA',
                                shadowColor: '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: 0.08,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>2</Text>
                                    </View>
                                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                        Activation Summary
                                    </Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                                    <Ionicons name="shield-checkmark" size={11} color="#059669" />
                                    <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#059669' }}>Zero-Risk API</Text>
                                </View>
                            </View>

                            <View style={s.summaryRow}>
                                <Text style={s.summaryLabel}>Selected Carrier</Text>
                                <Text style={s.summaryVal}>{selectedPlan.name}</Text>
                            </View>
                            <View style={s.divider} />
                            <View style={s.summaryRow}>
                                <Text style={s.summaryLabel}>Provisioning</Text>
                                <Text style={s.summaryVal}>Instant Online API Line</Text>
                            </View>
                            <View style={s.divider} />
                            <View style={s.summaryRow}>
                                <Text style={s.summaryLabel}>Payment Method</Text>
                                <Text style={s.summaryVal}>Main Wallet Balance</Text>
                            </View>
                            <View style={s.divider} />
                            <View style={s.summaryRow}>
                                <Text style={[s.summaryLabel, { fontWeight: '900', color: '#0F172A' }]}>Activation Fee</Text>
                                <Text style={s.summaryTotal}>₦{selectedPlan.price.toLocaleString()}</Text>
                            </View>

                            {/* Quick Action Links Row */}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                                <TouchableOpacity
                                    onPress={() => router.push('/(app)/data')}
                                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#EFF6FF', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' }}
                                >
                                    <Ionicons name="wifi" size={13} color="#1D4ED8" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#0D1B3E' }}>Buy SIM Data</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => router.push('/(app)/history')}
                                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#FFFBEB', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#FDE68A' }}
                                >
                                    <Ionicons name="receipt-outline" size={13} color="#B45309" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309' }}>SIM History</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </Animated.View>
                )}

                {/* Compact Zero-Deduction Guarantee Footer */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 2, marginBottom: 6 }}>
                    <Ionicons name="shield-checkmark" size={13} color="#059669" />
                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>
                        Zero-Deduction Guarantee • Funds debit ONLY after SIM activation
                    </Text>
                </View>
            </ScrollView>

            {/* ── 5. FLAGSHIP STICKY 3D SPRING PAY & ACTIVATE BAR (EXACT DATA & AIRTIME TWIN!) ── */}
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
                    {selectedPlan && (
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
                                <Image source={activeMeta.logo} style={{ width: 20, height: 20, borderRadius: 6 }} resizeMode="contain" />
                                <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                                    {selectedPlan.name} • Instant SIM
                                </Text>
                            </View>
                            {balance !== null && balance < selectedPlan.price ? (
                                <TouchableOpacity
                                    onPress={() => router.push('/(app)/wallet')}
                                    style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#FECACA', marginLeft: 8 }}
                                >
                                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#DC2626' }}>Low Balance • Top Up</Text>
                                </TouchableOpacity>
                            ) : (
                                <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#0D1B3E', marginLeft: 8 }}>
                                    ₦{selectedPlan.price.toLocaleString()}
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
                            onPress={handleInitiatePurchase}
                            disabled={!selectedPlan || processing}
                            activeOpacity={0.85}
                        >
                            {processing ? (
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
                                    <Ionicons name={isPayReady ? 'flash' : 'hardware-chip-outline'} size={16} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginRight: 6 }} />
                                    <Text style={[s.purchaseBtnText, !isPayReady && { color: '#475569' }]}>
                                        {selectedPlan
                                            ? `Pay & Activate • ₦${selectedPlan.price.toLocaleString()}`
                                            : 'Select a SIM Provider'}
                                    </Text>
                                    <Ionicons name="arrow-forward-circle" size={18} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginLeft: 6 }} />
                                </LinearGradient>
                            )}
                        </TouchableOpacity>
                    </Animated.View>
                </View>
            </Animated.View>

            {/* Network Selection Bottom Sheet Modal */}
            <Modal
                visible={showNetworkModal}
                transparent
                animationType="fade"
                onRequestClose={() => setShowNetworkModal(false)}
            >
                <Pressable style={s.modalOverlay} onPress={() => setShowNetworkModal(false)}>
                    <Pressable style={[s.modalContent, isWeb && { maxWidth: 520, alignSelf: 'center', width: '100%' }]} onPress={e => e.stopPropagation()}>
                        <View style={s.modalHeader}>
                            <Text style={s.modalTitle}>All SIM Network Providers</Text>
                            <TouchableOpacity onPress={() => setShowNetworkModal(false)} style={s.modalCloseBtn}>
                                <Ionicons name="close" size={20} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                            {simPlans.map(plan => {
                                const meta = getPlanMeta(plan);
                                const isSel = selectedPlan?._id === plan._id;
                                return (
                                    <TouchableOpacity
                                        key={plan._id}
                                        onPress={() => {
                                            handleSelectPlan(plan);
                                            setShowNetworkModal(false);
                                        }}
                                        activeOpacity={0.75}
                                        style={[
                                            s.modalOptionCard,
                                            isSel && { borderColor: meta.color, backgroundColor: meta.lightBg },
                                        ]}
                                    >
                                        <View style={s.modalLogoWrap}>
                                            <Image source={meta.logo} style={s.modalLogo} resizeMode="contain" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <Text style={s.modalOptionName}>{plan.name}</Text>
                                                <View style={[s.triggerTag, { backgroundColor: meta.lightBg }]}>
                                                    <Text style={[s.triggerTagTxt, { color: meta.color }]}>{meta.tag}</Text>
                                                </View>
                                            </View>
                                            <Text style={s.modalOptionDesc} numberOfLines={1}>{meta.features.join(' • ')}</Text>
                                        </View>
                                        <Text style={[s.modalOptionPrice, { color: meta.color }]}>₦{plan.price.toLocaleString()}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + ANCHORED 3D FROSTED LIGHT-GLASS GUIDE (EXACT DASHBOARD / DATA / AIRTIME STYLE!) ── */}
            {showTour && SIM_TOUR_STEPS[Math.min(tourStep, SIM_TOUR_STEPS.length - 1)] && (() => {
                const safeStep = Math.min(tourStep, SIM_TOUR_STEPS.length - 1);
                const totalSteps = SIM_TOUR_STEPS.length;
                const activeInfo = SIM_TOUR_STEPS[safeStep];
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
                                            {SIM_TOUR_STEPS.map((stItem, idx) => {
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
                                                        {safeStep < totalSteps - 1 ? 'Next' : 'Start Ordering'}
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

            {/* PIN Security Modal */}
            <SecurityModal
                visible={showSecurityModal}
                onClose={() => setShowSecurityModal(false)}
                onSuccess={handleConfirmPurchase}
                title="Verify Security PIN"
            />

            {/* In-App Executive Brand Alert Modal */}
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

            {/* Success SIM Assigned Modal */}
            {purchasedSim && (
                <Modal visible={Boolean(purchasedSim)} transparent animationType="fade">
                    <View style={s.modalOverlay}>
                        <View style={[s.modalContent, { maxWidth: 440, alignSelf: 'center', width: '100%', padding: 22 }]}>
                            <View style={{ alignItems: 'center', marginBottom: 14 }}>
                                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                                    <Ionicons name="checkmark-done" size={32} color="#16A34A" />
                                </View>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: T.navy }}>SIM Purchased Successfully</Text>
                                <Text style={{ fontSize: 12, color: T.sub, textAlign: 'center', marginTop: 4 }}>
                                    Your line is assigned and activated on the telecom provider gateway.
                                </Text>
                            </View>

                            <View style={{ backgroundColor: '#F8FAFC', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 }}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12, color: T.sub }}>SIM Network</Text>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: T.navy }}>{purchasedSim.planName}</Text>
                                </View>
                                <View style={{ height: 1, backgroundColor: '#E2E8F0' }} />
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={{ fontSize: 12, color: T.sub }}>Assigned Number</Text>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#2563EB' }}>
                                            {purchasedSim.number || 'Provisioned Online'}
                                        </Text>
                                        {purchasedSim.number && (
                                            <TouchableOpacity onPress={() => Clipboard.setStringAsync(purchasedSim.number)}>
                                                <Ionicons name="copy-outline" size={14} color="#2563EB" />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </View>
                                <View style={{ height: 1, backgroundColor: '#E2E8F0' }} />
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12, color: T.sub }}>Reference ID</Text>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: T.navy }}>{purchasedSim.refNo}</Text>
                                </View>
                                <View style={{ height: 1, backgroundColor: '#E2E8F0' }} />
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12, color: T.sub }}>Amount Debited</Text>
                                    <Text style={{ fontSize: 13, fontWeight: '900', color: '#16A34A' }}>₦{Number(purchasedSim.price || 0).toLocaleString()}</Text>
                                </View>
                            </View>

                            <TouchableOpacity
                                onPress={() => setPurchasedSim(null)}
                                style={{ backgroundColor: T.navy, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 18 }}
                                activeOpacity={0.85}
                            >
                                <Text style={{ color: '#fff', fontSize: 14, fontWeight: '800' }}>Done</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Modal>
            )}
        </View>
    );
}

export default function SimCardScreen() {
    return (
        <ErrorBoundary
            fallbackTitle="Unable to Load Buy SIM"
            fallbackSubtitle="An unexpected issue occurred while loading the SIM activation studio. Please tap below to retry."
        >
            <SimCardScreenContent />
        </ErrorBoundary>
    );
}

const s = StyleSheet.create({
    pageWrapper: {
        flex: 1,
        backgroundColor: T.bg,
    },
    webPageContainer: {
        width: '100%',
        maxWidth: 680,
        alignSelf: 'center',
    },
    maintenanceBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF3C7',
        borderRadius: 16,
        padding: 14,
        borderWidth: 1,
        borderColor: '#F59E0B',
        marginBottom: 14,
    },
    maintenanceTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: '#B45309',
    },
    maintenanceDesc: {
        fontSize: 11,
        color: '#92400E',
        marginTop: 2,
    },
    chipGraphic: {
        width: 42,
        height: 32,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: '#FDE68A',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
    },
    chipLineHoriz: {
        position: 'absolute',
        width: '100%',
        height: 1,
        backgroundColor: 'rgba(69, 26, 3, 0.28)',
    },
    chipLineVert: {
        position: 'absolute',
        height: '100%',
        width: 1,
        backgroundColor: 'rgba(69, 26, 3, 0.28)',
    },
    networkLogoWrap: {
        width: 46,
        height: 46,
        borderRadius: 14,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 5,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.85)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
        elevation: 4,
    },
    previewLogo: {
        width: '100%',
        height: '100%',
    },
    previewPlanName: {
        fontSize: 11,
        fontWeight: '900',
        color: '#FDE68A',
        letterSpacing: 1.1,
    },
    previewPhoneNum: {
        fontSize: 19,
        fontWeight: '900',
        color: '#FFFFFF',
        letterSpacing: 1.4,
        marginTop: 3,
    },
    previewBottom: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.16)',
        paddingTop: 11,
    },
    previewSubLabel: {
        fontSize: 8.5,
        fontWeight: '800',
        color: 'rgba(255,255,255,0.62)',
        letterSpacing: 0.7,
    },
    previewSubVal: {
        fontSize: 12,
        fontWeight: '900',
        color: '#FFFFFF',
        marginTop: 2,
    },
    previewPrice: {
        fontSize: 19,
        fontWeight: '900',
        color: '#FDE047',
    },
    successBox: {
        backgroundColor: '#F0FDF4',
        borderRadius: 18,
        padding: 15,
        borderWidth: 1.5,
        borderColor: '#86EFAC',
        marginBottom: 15,
    },
    successTitle: {
        fontSize: 14.5,
        fontWeight: '900',
        color: '#16a34a',
    },
    successSubtitle: {
        fontSize: 11,
        color: '#64748b',
        marginTop: 2,
    },
    assignedNumberBox: {
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        padding: 12,
        marginTop: 12,
        borderWidth: 1,
        borderColor: '#BAE6FD',
    },
    assignedLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: '#64748b',
    },
    assignedRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 4,
    },
    assignedValue: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0284c7',
        letterSpacing: 0.5,
    },
    copyBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#EFF6FF',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    copyBtnTxt: {
        fontSize: 11.5,
        fontWeight: '800',
        color: '#2563eb',
    },
    dismissSuccessBtn: {
        backgroundColor: '#16a34a',
        borderRadius: 11,
        paddingVertical: 10,
        alignItems: 'center',
        marginTop: 12,
    },
    dismissSuccessText: {
        color: '#FFFFFF',
        fontWeight: '800',
        fontSize: 13,
    },
    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 5.5,
    },
    summaryLabel: {
        fontSize: 12,
        color: '#64748b',
        fontWeight: '600',
    },
    summaryVal: {
        fontSize: 12,
        color: '#0f172a',
        fontWeight: '800',
    },
    summaryTotal: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0D1B3E',
    },
    divider: {
        height: 1,
        backgroundColor: '#f1f5f9',
        marginVertical: 3,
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
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 33, 0.65)',
        justifyContent: 'flex-end',
    },
    modalContent: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        padding: 20,
        paddingBottom: Platform.OS === 'ios' ? 40 : 25,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        marginBottom: 10,
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0d1b3e',
    },
    modalCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#f1f5f9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalOptionCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        borderRadius: 16,
        marginBottom: 8,
        backgroundColor: '#FFFFFF',
        borderWidth: 1.5,
        borderColor: '#e2e8f0',
    },
    modalLogoWrap: {
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#F8FAFC',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginRight: 12,
        overflow: 'hidden',
    },
    modalLogo: {
        width: '80%',
        height: '80%',
    },
    modalOptionName: {
        fontSize: 14.5,
        fontWeight: '800',
        color: '#0f172a',
    },
    triggerTag: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
    },
    triggerTagTxt: {
        fontSize: 9,
        fontWeight: '800',
    },
    modalOptionDesc: {
        fontSize: 10.5,
        color: '#64748b',
        marginTop: 2,
    },
    modalOptionPrice: {
        fontSize: 14.5,
        fontWeight: '900',
    },
});
