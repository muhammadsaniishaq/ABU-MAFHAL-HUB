import { View, Text, TouchableOpacity, TextInput, ScrollView, Alert, ActivityIndicator, Image, KeyboardAvoidingView, Platform, LayoutAnimation, Modal, FlatList, StyleSheet, Linking, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Contacts from 'expo-contacts';
import { api } from '../../services/api';
import { supabase } from '../../services/supabase';
import { DataPlan } from '../../services/partners';
import { createAppNotification } from '../../services/notificationsHelper';
import SecurityModal from '../../components/SecurityModal';
import TransactionConfirmationModal from '../../components/TransactionConfirmationModal';
import DynamicBanners from '../../components/DynamicBanners';
import BrandAlertModal, { AlertType, BrandAlertState } from '../../components/BrandAlertModal';
import ScreenErrorBoundary from '../../components/ScreenErrorBoundary';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { validateNigerianPhone } from '../../utils/securityUtils';
import { KetawancyService } from '../../services/ketawancy';

export interface ExtractedPlanInfo {
    volumeVal: string;
    volumeUnit: 'MB' | 'GB' | 'TB';
    volumeInGB: number;
    validity: string;
    validityCategory: 'Daily' | 'Weekly' | 'Monthly';
}

const parsePlanInfo = (volume: any, name: string, rawValidity?: string): ExtractedPlanInfo => {
    const rawName = String(name || '').trim();
    const rawVol = String(volume || '').trim();
    const rawVal = String(rawValidity || '').trim();

    // 1. Extract Validity Duration First
    let validity = (rawVal && rawVal !== '30 Days') ? rawVal : '';
    let validityCategory: 'Daily' | 'Weekly' | 'Monthly' = 'Monthly';

    // Matches e.g. "30 Days", "1 Day", "7 Days", "24 Hrs"
    const dayNameMatch = rawName.match(/(\d+)\s*(day|days|hrs|hours|hr)\b/i);
    const dayValMatch = rawVal.match(/(\d+)\s*(day|days|hrs|hours|hr)\b/i);

    const isDaily = /daily|1\s*day|2\s*days|3\s*days|24\s*hrs/i.test(`${rawName} ${rawVal}`);
    const isWeekly = /weekly|7\s*days|14\s*days/i.test(`${rawName} ${rawVal}`);

    if (dayNameMatch) {
        const numDays = parseInt(dayNameMatch[1]);
        if (numDays <= 3) {
            validity = `${numDays} ${numDays === 1 ? 'Day' : 'Days'}`;
            validityCategory = 'Daily';
        } else if (numDays <= 14) {
            validity = `${numDays} Days`;
            validityCategory = 'Weekly';
        } else {
            validity = `${numDays} Days`;
            validityCategory = 'Monthly';
        }
    } else if (isDaily) {
        validity = '1 Day';
        validityCategory = 'Daily';
    } else if (isWeekly) {
        validity = '7 Days';
        validityCategory = 'Weekly';
    } else if (dayValMatch) {
        const numDays = parseInt(dayValMatch[1]);
        if (numDays <= 3) {
            validity = `${numDays} ${numDays === 1 ? 'Day' : 'Days'}`;
            validityCategory = 'Daily';
        } else if (numDays <= 14) {
            validity = `${numDays} Days`;
            validityCategory = 'Weekly';
        } else {
            validity = `${numDays} Days`;
            validityCategory = 'Monthly';
        }
    } else {
        validity = validity || '30 Days';
        validityCategory = 'Monthly';
    }

    // 2. Clean text for Volume Parsing (REMOVE validity numbers to avoid "5GB + 30 Days = 530MB" bug!)
    const cleanText = `${rawVol} ${rawName}`
        .replace(/(\d+)\s*(day|days|hrs|hours|hr|month|months|wk|wks|week|weeks)\b/gi, '')
        .replace(/\(\s*\d+\s*(day|days|hrs|hours|hr)\s*\)/gi, '')
        .trim();

    let volumeVal = '';
    let volumeUnit: 'MB' | 'GB' | 'TB' = 'GB';
    let volumeInGB = 0;

    // Check for TB
    const tbMatch = cleanText.match(/(\d+(\.\d+)?)\s*(tb|terabyte|terabytes)(?![a-z])/i);
    if (tbMatch) {
        const val = parseFloat(tbMatch[1]);
        volumeVal = String(val);
        volumeUnit = 'TB';
        volumeInGB = val * 1024;
        return { volumeVal, volumeUnit, volumeInGB, validity, validityCategory };
    }

    // Check for MB
    const mbMatch = cleanText.match(/(\d+(\.\d+)?)\s*(mb|meg|megs|megabyte|megabytes)(?![a-z])/i);
    if (mbMatch) {
        const val = parseFloat(mbMatch[1]);
        if (val >= 1000) {
            const gbVal = (val >= 1024 && val % 1024 === 0) ? val / 1024 : Math.round((val / 1000) * 100) / 100;
            volumeVal = String(gbVal);
            volumeUnit = 'GB';
            volumeInGB = gbVal;
        } else {
            volumeVal = String(val);
            volumeUnit = 'MB';
            volumeInGB = val / 1024;
        }
        return { volumeVal, volumeUnit, volumeInGB, validity, validityCategory };
    }

    // Check for GB
    const gbMatch = cleanText.match(/(\d+(\.\d+)?)\s*(gb|gig|gigs|gigabyte|gigabytes|g)(?![a-z])/i);
    if (gbMatch) {
        const val = parseFloat(gbMatch[1]);
        volumeVal = String(val);
        volumeUnit = 'GB';
        volumeInGB = val;
        return { volumeVal, volumeUnit, volumeInGB, validity, validityCategory };
    }

    // Fallback: extract ONLY the first numeric token from cleanText
    const firstNumMatch = cleanText.match(/(\d+(\.\d+)?)/);
    if (firstNumMatch) {
        const numVal = parseFloat(firstNumMatch[1]);
        if (!isNaN(numVal) && numVal > 0) {
            if (numVal >= 1000) {
                const gbVal = (numVal >= 1024 && numVal % 1024 === 0) ? numVal / 1024 : Math.round((numVal / 1000) * 100) / 100;
                volumeVal = String(gbVal);
                volumeUnit = 'GB';
                volumeInGB = gbVal;
            } else if (numVal >= 100) {
                volumeVal = String(numVal);
                volumeUnit = 'MB';
                volumeInGB = numVal / 1024;
            } else {
                volumeVal = String(numVal);
                volumeUnit = 'GB';
                volumeInGB = numVal;
            }
        }
    }

    return { volumeVal, volumeUnit, volumeInGB, validity, validityCategory };
};

const parseVolumeToGB = (volume: any, name: string): number => {
    return parsePlanInfo(volume, name).volumeInGB;
};

// Network Logos
const NETWORK_LOGOS: Record<string, any> = {
    mtn: require('../../assets/images/mtn.png'),
    glo: require('../../assets/images/glo.png'),
    airtel: require('../../assets/images/airtel.png'),
    '9mobile': require('../../assets/images/9mobile.png'),
    smile: require('../../assets/images/smile_logo.png'),
    alpha: require('../../assets/images/alpha_logo.png'),
    kirani: require('../../assets/images/kirani.png'),
    ratel: require('../../assets/images/ratel_alat.png'),
    sahal: require('../../assets/images/sahal.png'),
    vitel: require('../../assets/images/vitel.png'),
};

const NETWORKS_DATA = [
    { id: 'mtn', name: 'MTN', color: '#FFCC00', status: '5G Ready', prefixes: ['0803', '0806', '0703', '0706', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916', '0704'] },
    { id: 'airtel', name: 'Airtel', color: '#FF0000', status: '5G Ready', prefixes: ['0802', '0808', '0708', '0812', '0701', '0902', '0904', '0907', '0901', '0912', '0911'] },
    { id: 'glo', name: 'Glo', color: '#0F6A37', status: '4G LTE', prefixes: ['0805', '0807', '0705', '0815', '0811', '0905', '0915'] },
    { id: '9mobile', name: '9mobile', color: '#006B3E', status: '4G Active', prefixes: ['0809', '0818', '0817', '0909', '0908'] },
    { id: 'smile', name: 'Smile 4G', color: '#ec4899', status: '4G LTE', prefixes: ['0702', '0709', '0707'] },
    { id: 'alpha', name: 'Alpha', color: '#DC2626', status: 'Fast Data', prefixes: [] },
    { id: 'kirani', name: 'Kirani', color: '#2563EB', status: '4G Fast', prefixes: [] },
    { id: 'ratel', name: 'Ratel', color: '#B45309', status: '4G Active', prefixes: [] },
    { id: 'sahal', name: 'Sahal', color: '#E11D48', status: '4G LTE', prefixes: [] },
    { id: 'vitel', name: 'VITAL', color: '#6366F1', status: '4G Active', prefixes: ['0804'] },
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
        case 'smile':
            return { bg: '#fdf2f8', border: '#ec4899', text: '#be185d' };
        case 'alpha':
            return { bg: '#fef2f2', border: '#dc2626', text: '#991b1b' };
        case 'kirani':
            return { bg: '#eff6ff', border: '#2563eb', text: '#1d4ed8' };
        case 'ratel':
            return { bg: '#fffbeb', border: '#b45309', text: '#78350f' };
        case 'sahal':
            return { bg: '#fff1f2', border: '#e11d48', text: '#be123c' };
        case 'vitel':
            return { bg: '#eef2ff', border: '#6366f1', text: '#3730a3' };
        default:
            return { bg: '#f1f5f9', border: '#475569', text: '#1e293b' };
    }
};

const T = {
  navy:    '#0d1b3e',
  navyMid: '#142258',
  gold:    '#f5a623',
  goldDk:  '#d4890e',
  white:   '#ffffff',
  bg:      '#f4f6fb',
  text:    '#0d1b3e',
  textSub: '#5a6890',
  indigo:  '#4F46E5',
};


const cleanNigerianPhone = (raw: string): string => {
    const str = String(raw || '').trim();
    if (!str) return '';

    // 1. If pasted text has surrounding words/spaces/WhatsApp marks, extract the Nigerian phone number cleanly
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
function DataScreenContent() {
    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: winHeight } = useWindowDimensions();
    const isWeb = Platform.OS === 'web';
    const isWebDesktop = isWeb && windowWidth >= 768;
    const hasBottomTabBar = !isWebDesktop;
    const headerTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 32 : 20) + 12;

    const [network, setNetwork] = useState('');
    const [networksData, setNetworksData] = useState(NETWORKS_DATA);
    const [showExtras, setShowExtras] = useState(false);

    // ── Pixel-Exact Gliding Spotlight Cutout + 3D Frosted Light-Glass Guide Engine (Matches Dashboard!) ──
    type DataTourKey = 'wallet' | 'network' | 'phone' | 'plans' | 'extras' | 'pay';
    type SpotRect = { x: number; y: number; width: number; height: number };
    const [showTour, setShowTour] = useState(false);
    const [tourStep, setTourStep] = useState(0);
    const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
    const [tooltipHeight, setTooltipHeight] = useState<number>(232);
    const scrollViewRef = useRef<ScrollView | null>(null);
    const scrollOffsetRef = useRef<number>(0);
    const headerBottomRef = useRef<number>(185);
    const targetRefs = useRef<Partial<Record<DataTourKey, any>>>({});
    const sectionYRef = useRef<{ network: number; phone: number; plans: number; extras: number }>({
        network: 0,
        phone: 180,
        plans: 360,
        extras: 680,
    });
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
    const planBounce = useRef(new Animated.Value(1)).current;
    const plansFade = useRef(new Animated.Value(1)).current;
    const plansSlide = useRef(new Animated.Value(0)).current;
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

    const triggerPlanBounce = () => {
        planBounce.setValue(0.88);
        Animated.spring(planBounce, { toValue: 1, friction: 4.8, tension: 120, useNativeDriver: Platform.OS !== 'web' }).start();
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

    const DATA_TOUR_STEPS = useMemo(
        () => [
            {
                key: 'wallet' as DataTourKey,
                icon: 'wallet' as const,
                accent: ['#F5A623', '#D4890E'] as [string, string],
                accentColor: '#D97706',
                tag: 'LIVE WALLET',
                title: '5G Data & Live Balance',
                desc: 'Track your live wallet balance and your 3-step purchase progress right at the top before buying any bundle.',
            },
            {
                key: 'network' as DataTourKey,
                icon: 'cellular' as const,
                accent: ['#0EA5E9', '#0369A1'] as [string, string],
                accentColor: '#0284C7',
                tag: 'STEP 1 • NETWORK',
                title: 'Select Telecom Network',
                desc: 'Tap MTN, Airtel, Glo, or 9mobile in 1 click. Need Smile, Kirani, Alpha or others? Tap the "More" button on the right.',
            },
            {
                key: 'phone' as DataTourKey,
                icon: 'call' as const,
                accent: ['#10B981', '#047857'] as [string, string],
                accentColor: '#059669',
                tag: 'STEP 2 • RECIPIENT',
                title: 'Smart Phone Number Box',
                desc: 'Switch "For Me" / "For Others", paste any +234 or spaced number (auto-cleaned to 11 digits!), or pick from Contacts & Saved numbers.',
            },
            {
                key: 'plans' as DataTourKey,
                icon: 'grid' as const,
                accent: ['#8B5CF6', '#6D28D9'] as [string, string],
                accentColor: '#7C3AED',
                tag: 'STEP 3 • BUNDLES',
                title: '3D Data Plans & Smart Filters',
                desc: 'Filter instantly by SME, Corporate, Gifting, Daily/Weekly/Monthly, or search any size — tap a card to select & heart to save.',
            },
            {
                key: 'extras' as DataTourKey,
                icon: 'gift' as const,
                accent: ['#EA580C', '#C2410C'] as [string, string],
                accentColor: '#EA580C',
                tag: 'BONUS TOOLS',
                title: 'Gift, Auto-Renew & USSD',
                desc: 'Open More Options anytime to send Data as a Gift, turn on Auto-Renew, save a nickname, or dial *323# to check data balance.',
            },
            {
                key: 'pay' as DataTourKey,
                icon: 'shield-checkmark' as const,
                accent: ['#0D1B3E', '#2563EB'] as [string, string],
                accentColor: '#2563EB',
                tag: 'STEP 4 • INSTANT PAY',
                title: 'Confirm & Instant Delivery',
                desc: 'Review your selected bundle & price here, tap Confirm & Pay, enter your 4-digit PIN, and your data delivers in seconds!',
            },
        ],
        []
    );

    const measureTarget = useCallback(
        (key: DataTourKey, rawForScroll = false): Promise<SpotRect | null> => {
            return new Promise((resolve) => {
                const node = targetRefs.current[key];
                if (!node) {
                    resolve(null);
                    return;
                }

                const pad = 6;
                const isScrollSection = key === 'network' || key === 'phone' || key === 'plans' || key === 'extras';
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
                    // Cap scrolled section height so the Frosted Glass card below NEVER overlaps or clips!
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
        // Avoid continuous 60fps JS shimmer loop on mobile web for zero lag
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

    useEffect(() => {
        if (!showTour) {
            spotlightScale.setValue(1);
            hasMeasuredOnceRef.current = false;
            setSpotRect(null);
            return;
        }

        let cancelled = false;
        const safeIdx = Math.min(tourStep, Math.max(0, DATA_TOUR_STEPS.length - 1));
        const activeStep = DATA_TOUR_STEPS[safeIdx];
        const activeKey = activeStep?.key;

        // 1. Smoothly scroll target right below the fixed 3D Navy Header (with live delta precision!)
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

            // Pop-out target zoom + 3D Frosted Glass card spring + Specular Glint + 3-Wave Radar Pulse + Arrow Nudge
            // Keep tooltipFade >= 0.9 so rapid taps NEVER leave the card invisible!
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
                // 3 gentle animated radar pulse ripples radiating around the exact target!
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
                // 3 crisp pointer arrow nudges directly toward the highlighted element!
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
        // Re-verify exact rect after smooth scroll finishes on slower devices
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
    }, [showTour, tourStep, DATA_TOUR_STEPS, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

    useEffect(() => {
        AsyncStorage.getItem('@data_spotlight_tour_v3').then(val => {
            if (!val) {
                setTimeout(() => setShowTour(true), 800);
            }
        }).catch(() => {});
    }, []);

    const closeTour = () => {
        setShowTour(false);
        setSpotRect(null);
        hasMeasuredOnceRef.current = false;
        spotlightScale.setValue(1);
        AsyncStorage.setItem('@data_spotlight_tour_v3', '1').catch(() => {});
    };

    const getSpotlightAnimStyle = (key: DataTourKey, enterAnim?: Animated.Value) => {
        const activeKey = DATA_TOUR_STEPS[Math.min(tourStep, DATA_TOUR_STEPS.length - 1)]?.key;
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
    const [showNetworkDropdown, setShowNetworkDropdown] = useState(false);
    const [phoneNumber, setPhoneNumber] = useState('');
    const [selectedPlan, setSelectedPlan] = useState<DataPlan | null>(null);
    const [plans, setPlans] = useState<DataPlan[]>([]);
    const [loadingPlans, setLoadingPlans] = useState(false);
    const [loadingPurchase, setLoadingPurchase] = useState(false);
    
    // Smooth Brand Alert State
    const [brandAlert, setBrandAlert] = useState<BrandAlertState>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
        buttonText: 'OK',
    });

    const showBrandAlert = useCallback((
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
            onCancel
        });
    }, []);
    
    // Fetch dynamic networks & filter out networks hidden by admin
    useEffect(() => {
        const fetchNetworks = async () => {
            try {
                // 1. Fetch hidden networks configured by admin
                let hidden: string[] = [];
                try {
                    const { data: hiddenData } = await supabase
                        .from('app_settings')
                        .select('value')
                        .eq('key', 'hidden_data_networks')
                        .maybeSingle();
                    if (hiddenData && hiddenData.value) {
                        if (Array.isArray(hiddenData.value)) hidden = hiddenData.value;
                        else if (typeof hiddenData.value === 'string') {
                            try { hidden = JSON.parse(hiddenData.value); } catch (_) {}
                        }
                    }
                } catch (_) {}

                // 2. Fetch network rates
                let dynamic = NETWORKS_DATA;
                try {
                    const response = await fetch('https://www.nellobytesystems.com/APIDatabundleNetworkV2.asp?UserID=CK101269551');
                    const data = await response.json();
                    if (data && data.MOBILE_NETWORK) {
                        dynamic = NETWORKS_DATA.map((baseNet) => {
                            const match = data.MOBILE_NETWORK.find((net: any) => {
                                const n = (net.NETWORK_NAME || '').toLowerCase();
                                return n.includes(baseNet.id) || (baseNet.id === '9mobile' && (n.includes('mobile') || n.includes('t2')));
                            });
                            return match ? { ...baseNet, apiId: match.NETWORK_ID, discount: match.DISCOUNT } : baseNet;
                        });
                    }
                } catch (_) {}

                // 3. Exclude any network flagged as hidden by admin
                const visibleNetworks = dynamic.filter(n => !hidden.includes(n.id));
                setNetworksData(visibleNetworks);

                // If currently selected network was hidden, reset or select first visible
                setNetwork(curr => {
                    if (curr && hidden.includes(curr)) {
                        return visibleNetworks.length > 0 ? visibleNetworks[0].id : '';
                    }
                    return curr;
                });
            } catch (err) {
                console.warn('Failed to fetch dynamic networks', err);
            }
        };
        fetchNetworks();
    }, []);
    
    // UI states
    const [balance, setBalance] = useState<number | null>(null);
    const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
    const [contactModalTab, setContactModalTab] = useState<'beneficiaries' | 'add' | 'phonebook'>('beneficiaries');
    const [loadingDeviceContacts, setLoadingDeviceContacts] = useState(false);
    const [contactsPermissionGranted, setContactsPermissionGranted] = useState<boolean | null>(null);
    const [showSecurityModal, setShowSecurityModal] = useState(false);
    const [showConfirmation, setShowConfirmation] = useState(false);
    const [planFilter, setPlanFilter] = useState<'All' | 'Favorites' | 'Daily' | 'Weekly' | 'Monthly'>('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [lastTransaction, setLastTransaction] = useState<any>(null);
    const [favorites, setFavorites] = useState<string[]>([]);
    const [beneficiarySearch, setBeneficiarySearch] = useState('');

    // Beneficiary Manager States
    const [newBenName, setNewBenName] = useState('');
    const [newBenPhone, setNewBenPhone] = useState('');
    const [newBenNetwork, setNewBenNetwork] = useState('');
    const [savingBen, setSavingBen] = useState(false);
    const [dismissedMismatchPhone, setDismissedMismatchPhone] = useState('');
    
    // Premium features states
    const [autoRenew, setAutoRenew] = useState(false);
    const [renewalFrequency, setRenewalFrequency] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
    const [isGift, setIsGift] = useState(false);
    const [recipientName, setRecipientName] = useState('');
    const [giftNote, setGiftNote] = useState('');
    const [isSaveBeneficiary, setIsSaveBeneficiary] = useState(false);
    const [beneficiaryNickname, setBeneficiaryNickname] = useState('');
    const [showEstimator, setShowEstimator] = useState(false);
    const [socialHours, setSocialHours] = useState(0);
    const [streamingHours, setStreamingHours] = useState(0);
    const [browsingHours, setBrowsingHours] = useState(0);
    const [minVolumeFilter, setMinVolumeFilter] = useState<number | null>(null);
    const [showUssdGuide, setShowUssdGuide] = useState(false);
    const [showRolloverTips, setShowRolloverTips] = useState(false);
    const [giftingBeneficiaryActive, setGiftingBeneficiaryActive] = useState(false);
    
    // Modern segmented control state
    const [purchaseMode, setPurchaseMode] = useState<'self' | 'others'>('self');
    const [userPhone, setUserPhone] = useState<string>('');
    
    // Plan Type Dropdown State
    const [planTypeFilter, setPlanTypeFilter] = useState<string>('All');
    const [showPlanTypeModal, setShowPlanTypeModal] = useState(false);

    // Smoothly animate plans grid whenever network, category, or duration filter changes
    useEffect(() => {
        plansFade.setValue(0.35);
        plansSlide.setValue(12);
        Animated.parallel([
            Animated.timing(plansFade, { toValue: 1, duration: 240, useNativeDriver: Platform.OS !== 'web' }),
            Animated.spring(plansSlide, { toValue: 0, friction: 7.5, tension: 95, useNativeDriver: Platform.OS !== 'web' }),
        ]).start();
    }, [network, planTypeFilter, planFilter, plansFade, plansSlide]);

    // Smooth animated 3-step completion bar (0% -> 33% -> 66% -> 100%)
    useEffect(() => {
        const completed = (network ? 1 : 0) + (phoneNumber.length === 11 ? 1 : 0) + (selectedPlan ? 1 : 0);
        Animated.spring(progressAnim, {
            toValue: completed / 3,
            friction: 8,
            tension: 70,
            useNativeDriver: false,
        }).start();
    }, [network, phoneNumber, selectedPlan, progressAnim]);

    // Tactile 3D pop on sticky Pay bar when a plan is selected
    useEffect(() => {
        if (selectedPlan) {
            payPop.setValue(0.94);
            Animated.spring(payPop, {
                toValue: 1,
                friction: 5.5,
                tension: 110,
                useNativeDriver: Platform.OS !== 'web',
            }).start();
        }
    }, [selectedPlan, payPop]);

    // Brand Theme (Navy, White & Gold) & Vendor Filtering State
    const [vendorFilter, setVendorFilter] = useState<string>('All');
    const [cardTheme, setCardTheme] = useState<{
        show_vendor_badge: boolean;
        primary_navy: string;
        accent_gold: string;
        card_white: string;
        vendor_labels: Record<string, string>;
    }>({
        show_vendor_badge: true,
        primary_navy: '#0A192F',
        accent_gold: '#F59E0B',
        card_white: '#FFFFFF',
        vendor_labels: {
            bilalsadasub: 'BilalSub',
            bigi: 'BigiSub',
            clubkonnect: 'ClubKonnect',
            ketawancy: 'Ketawancy'
        }
    });

    const fetchCardTheme = async () => {
        try {
            const { data } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'DATA_CARD_BRAND_THEME')
                .maybeSingle();
            if (data?.value) {
                const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
                setCardTheme(prev => ({
                    ...prev,
                    ...parsed,
                    vendor_labels: {
                        ...prev.vendor_labels,
                        ...(parsed.vendor_labels || {})
                    }
                }));
            }
        } catch (_) {}
    };

    // Contact Picker State
    const [deviceContacts, setDeviceContacts] = useState<any[]>([]);
    const [showContactModal, setShowContactModal] = useState(false);
    const [contactSearch, setContactSearch] = useState('');
    
    const router = useRouter();

    // Initial Data Load (Parallel Execution)
    useEffect(() => {
        Promise.allSettled([
            fetchUserData(),
            fetchBeneficiaries(),
            fetchLastTransaction(),
            loadFavorites(),
            fetchCardTheme()
        ]).catch(e => console.warn('Data init error:', e));
    }, []);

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
                                        phone: cleaned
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
            console.warn("Device contacts loading note:", e);
        } finally {
            setLoadingDeviceContacts(false);
        }
    };

    // Open Beneficiary / Contact Modal
    const handleOpenContactModal = () => {
        setShowContactModal(true);
        loadDeviceContacts(false);
    };

    // Quick Paste from Clipboard (supports spaces, +234 / 234 / 00234 country codes & Web fallback)
    const handlePasteFromClipboard = async () => {
        try {
            let clip = '';
            try {
                clip = await Clipboard.getStringAsync();
            } catch (_) {}
            if (!clip && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
                try {
                    clip = await navigator.clipboard.readText();
                } catch (_) {}
            }
            if (clip) {
                const cleaned = cleanNigerianPhone(clip);
                if (cleaned && cleaned.length === 11) {
                    setPhoneNumber(cleaned);
                    detectNetwork(cleaned);
                    triggerNetBounce();
                    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                    showBrandAlert("Phone Pasted", `Formatted & ready: ${cleaned}`, "success");
                } else if (cleaned) {
                    setPhoneNumber(cleaned);
                    detectNetwork(cleaned);
                    showBrandAlert("Partial Number", `Pasted: ${cleaned}. Please ensure it is 11 digits.`, "info");
                } else {
                    showBrandAlert("Invalid Clipboard", "No valid mobile number found in clipboard.", "warning");
                }
            } else {
                showBrandAlert("Clipboard Empty", "Nothing found in clipboard.", "info");
            }
        } catch (_) {}
    };

    // Direct Native Contact Picker Launch
    const handleLaunchNativeContactPicker = async () => {
        try {
            if (Platform.OS === 'web') {
                handleOpenContactModal();
                return;
            }
            const { status } = await Contacts.requestPermissionsAsync();
            setContactsPermissionGranted(status === 'granted');
            if (status !== 'granted') {
                showBrandAlert(
                    'Contacts Permission Needed',
                    'Please allow contacts access in settings to select numbers directly from your address book.',
                    'warning',
                    'View In-App List',
                    () => handleOpenContactModal(),
                    true,
                    'Cancel'
                );
                return;
            }
            const contact = await Contacts.presentContactPickerAsync();
            if (contact && contact.phoneNumbers && contact.phoneNumbers.length > 0) {
                const rawPhone = contact.phoneNumbers[0].number || '';
                const cleaned = cleanNigerianPhone(rawPhone);
                if (cleaned) {
                    setPhoneNumber(cleaned);
                    detectNetwork(cleaned);
                    setShowContactModal(false);
                    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                }
            } else if (contact) {
                showBrandAlert('No Phone Number', 'The contact you selected does not have a valid mobile number.', 'warning');
            }
        } catch (e) { console.warn(e); }
    };


    const loadFavorites = async () => {
        try {
            const saved = await AsyncStorage.getItem('data_favorites');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) setFavorites(parsed);
            }
        } catch (e) {
            console.error("Failed to load favorites", e);
        }
    };

    const fetchLastTransaction = async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        
        const { data } = await supabase
            .from('transactions')
            .select('*')
            .eq('user_id', user.id)
            .eq('type', 'data')
            .eq('status', 'success')
            .order('created_at', { ascending: false })
            .limit(1)
            .single();
            
        if (data) setLastTransaction(data);
    };

    const fetchUserData = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase.from('profiles').select('balance, phone').eq('id', user.id).single();
                if (data) {
                    setBalance(Number(data.balance) || 0);
                    const safePhone = data.phone ? cleanNigerianPhone(String(data.phone)) : '';
                    if (safePhone) {
                        setUserPhone(safePhone);
                        // Pre-fill phone number if currently in 'self' mode
                        if (purchaseMode === 'self' && !phoneNumber) {
                            setPhoneNumber(safePhone);
                            detectNetwork(safePhone);
                        }
                    }
                }
            }
        } catch (err) {
            console.warn('fetchUserData notice:', err);
        }
    };

    const fetchBeneficiaries = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            // 1. Instant load from local storage cache
            const cached = await AsyncStorage.getItem(`@data_beneficiaries_${user.id}`);
            if (cached) {
                try {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        setBeneficiaries(parsed);
                    }
                } catch (_) {}
            }

            // 2. Fetch latest from Supabase
            const { data } = await supabase
                .from('beneficiaries')
                .select('*')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (data && Array.isArray(data)) {
                const normalized = data.map((b: any) => {
                    const rawPhone = b.phone_number || b.account_number || b.phone || '';
                    const cleanPhone = cleanNigerianPhone(rawPhone);
                    const rawNet = (b.bank_name || b.network || '').toLowerCase();
                    let netId = '';
                    if (rawNet.includes('mtn')) netId = 'mtn';
                    else if (rawNet.includes('airtel')) netId = 'airtel';
                    else if (rawNet.includes('glo')) netId = 'glo';
                    else if (rawNet.includes('9mobile') || rawNet.includes('etisalat')) netId = '9mobile';
                    else if (rawNet.includes('vitel') || rawNet.includes('vital')) netId = 'vitel';

                    return {
                        id: b.id ? String(b.id) : undefined,
                        name: b.name || 'Beneficiary',
                        phone: cleanPhone || rawPhone,
                        network: netId || undefined,
                        created_at: b.created_at,
                    };
                }).filter((b: any) => b.phone && b.phone.length >= 10);

                // Deduplicate by phone
                const uniqueBens: any[] = [];
                const seen = new Set<string>();
                normalized.forEach((b: any) => {
                    if (!seen.has(b.phone)) {
                        seen.add(b.phone);
                        uniqueBens.push(b);
                    }
                });

                setBeneficiaries(uniqueBens);
                await AsyncStorage.setItem(`@data_beneficiaries_${user.id}`, JSON.stringify(uniqueBens));
            }
        } catch (err) {
            console.warn("fetchBeneficiaries error:", err);
        }
    };

    // Save a new beneficiary directly
    const handleSaveNewBeneficiary = async (name: string, phone: string, netId?: string) => {
        const cleaned = cleanNigerianPhone(phone);
        if (!name.trim()) {
            showBrandAlert("Name Required", "Please enter a name or nickname for the beneficiary.", "warning");
            return;
        }
        if (!cleaned || cleaned.length !== 11) {
            showBrandAlert("Invalid Phone", "Please enter a valid 11-digit Nigerian mobile number.", "warning");
            return;
        }
        setSavingBen(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error("Please log in to save beneficiaries");

            const targetNet = netId || getCarrierForPhone(cleaned)?.id || network || 'mtn';
            const netName = NETWORKS_DATA.find(n => n.id === targetNet)?.name || targetNet.toUpperCase();

            const { data, error } = await supabase.from('beneficiaries').insert({
                user_id: user.id,
                account_number: cleaned,
                phone_number: cleaned,
                name: name.trim(),
                bank_name: netName,
                type: 'data'
            }).select().single();

            const newBen = {
                id: data?.id ? String(data.id) : `local-${Date.now()}`,
                name: name.trim(),
                phone: cleaned,
                network: targetNet
            };

            const updated = [newBen, ...beneficiaries.filter((b: any) => b.phone !== cleaned)];
            setBeneficiaries(updated);
            await AsyncStorage.setItem(`@data_beneficiaries_${user.id}`, JSON.stringify(updated));

            // Select this new beneficiary
            setPhoneNumber(cleaned);
            setNetwork(targetNet);
            setRecipientName(name.trim());
            setPurchaseMode('others');
            setNewBenName('');
            setNewBenPhone('');
            setNewBenNetwork('');
            setShowContactModal(false);

            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            showBrandAlert("Beneficiary Saved", `${name.trim()} (${cleaned}) added successfully!`, "success");
        } catch (err: any) {
            console.error("Save beneficiary error:", err);
            showBrandAlert("Save Failed", err.message || "Failed to save beneficiary.", "error");
        } finally {
            setSavingBen(false);
        }
    };

    // Delete a beneficiary
    const handleDeleteBeneficiary = async (item: any) => {
        Alert.alert(
            "Delete Beneficiary",
            `Are you sure you want to remove ${item.name} (${item.phone})?`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                        try {
                            const { data: { user } } = await supabase.auth.getUser();
                            if (user) {
                                if (item.id) {
                                    await supabase.from('beneficiaries').delete().eq('id', item.id);
                                } else {
                                    await supabase.from('beneficiaries').delete().eq('user_id', user.id).eq('account_number', item.phone);
                                }
                                const updated = beneficiaries.filter((b: any) => b.phone !== item.phone && b.id !== item.id);
                                setBeneficiaries(updated);
                                await AsyncStorage.setItem(`@data_beneficiaries_${user.id}`, JSON.stringify(updated));
                                showBrandAlert("Deleted", `${item.name} removed from beneficiaries.`, "info");
                            }
                        } catch (err) {
                            console.warn("Delete beneficiary error:", err);
                        }
                    }
                }
            ]
        );
    };

    // Helper to get network carrier based on 4-digit prefix
    const getCarrierForPhone = useCallback((phone: string) => {
        const cleanPhone = (phone || '').replace(/\D/g, '');
        if (cleanPhone.length < 4) return null;
        const prefix = cleanPhone.substring(0, 4);
        for (const net of networksData) {
            if (net.prefixes.includes(prefix)) {
                return net;
            }
        }
        return null;
    }, [networksData]);

    // Smart Carrier Detection & Mismatch Warning
    const detectedCarrier = useMemo(() => {
        return getCarrierForPhone(phoneNumber);
    }, [phoneNumber, getCarrierForPhone]);

    const isNetworkMismatch = Boolean(
        network &&
        !['alpha', 'kirani', 'ratel', 'sahal', 'vitel'].includes(network) &&
        detectedCarrier &&
        detectedCarrier.id !== network &&
        dismissedMismatchPhone !== phoneNumber &&
        phoneNumber.length >= 4
    );

    // AI Smart Pick / Value Advisor for current network
    const smartPickPlan = useMemo(() => {
        if (!plans || plans.length === 0) return null;
        const validPlans = plans.filter(p => {
            const info = parsePlanInfo(p.volume, p.originalName || p.name, p.validity);
            return info.volumeInGB >= 1 && p.price > 0;
        });
        if (validPlans.length === 0) return plans[0] || null;

        let best = validPlans[0];
        let bestRatio = Infinity;
        for (const p of validPlans) {
            const info = parsePlanInfo(p.volume, p.originalName || p.name, p.validity);
            const ratio = p.price / info.volumeInGB;
            // Prioritize popular everyday sizes (1GB, 2GB, 3GB, 5GB)
            const isPopular = [1, 2, 3, 5].includes(info.volumeInGB);
            const adjustedRatio = isPopular ? ratio * 0.9 : ratio;
            if (adjustedRatio < bestRatio) {
                bestRatio = adjustedRatio;
                best = p;
            }
        }
        return best;
    }, [plans]);

    // Auto-detect Network by prefix (respects user manual selection if non-empty or user picks a specialized vendor)
    const detectNetwork = useCallback((phone: string, force = false) => {
        const cleanPhone = String(phone || '').replace(/\D/g, '');
        if (cleanPhone.length >= 4) {
            const prefix = cleanPhone.substring(0, 4);
            const found = NETWORKS_DATA.find(n => n.prefixes.includes(prefix));
            if (found) {
                setNetwork(prev => {
                    // Don't override if the user already selected a specialized bundle provider unless forced
                    const isSpecialized = ['alpha', 'kirani', 'ratel', 'sahal', 'vitel'].includes(prev);
                    if (isSpecialized && !force) {
                        return prev;
                    }
                    return found.id;
                });
            }
        }
    }, []);

    const handlePhoneChange = (text: string) => {
        const cleaned = cleanNigerianPhone(text);
        setPhoneNumber(cleaned);
        detectNetwork(cleaned);
        if (cleaned.length >= 4 && cleaned !== phoneNumber) {
            const carrier = getCarrierForPhone(cleaned);
            if (carrier && carrier.id !== network) {
                triggerNetBounce();
            }
        }
    };

    const handlePickContact = async () => {
        try {
            const { status } = await Contacts.requestPermissionsAsync();
            if (status === 'granted') {
                const { data } = await Contacts.getContactsAsync({
                    fields: [Contacts.Fields.PhoneNumbers],
                });

                if (data.length > 0) {
                    setDeviceContacts(data.filter(c => c.phoneNumbers && c.phoneNumbers.length > 0));
                    handleOpenContactModal();
                } else {
                    showBrandAlert("No Contacts", "Your contact list is empty.", "info");
                }
            } else {
                showBrandAlert('Permission Denied', 'Permission to access contacts was denied.', 'warning');
            }
        } catch (error) {
            console.log('Error fetching contacts:', error);
            showBrandAlert('Error', 'Failed to open contacts.', 'error');
        }
    };

    // Fetch plans when network changes
    useEffect(() => {
        if (network) {
            fetchPlans(network);
            setSelectedPlan(null); // Reset selection
            setPlanTypeFilter('All'); // Reset plan type filter on network change
            setPlanFilter('All'); // Reset duration filter too
            setVendorFilter('All'); // Reset vendor filter too
        } else {
            setPlans([]);
        }
    }, [network]);

    // Update phone based on mode
    useEffect(() => {
        if (purchaseMode === 'self' && userPhone) {
            setPhoneNumber(userPhone);
            detectNetwork(userPhone);
        } else if (purchaseMode === 'others') {
            setPhoneNumber('');
            setNetwork('');
        }
    }, [purchaseMode, userPhone, detectNetwork]);

    // Dynamic count of plans per vendor for active network
    const availableVendors = useMemo(() => {
        const counts: Record<string, number> = {};
        plans.forEach(p => {
            const v = String(p.apiVendor || (p as any).api_vendor || 'bilalsadasub').toLowerCase();
            let key = 'bilalsadasub';
            if (v.includes('bigi')) key = 'bigi';
            else if (v.includes('clubkonnect') || v.includes('ck')) key = 'clubkonnect';
            else if (v.includes('ketawancy')) key = 'ketawancy';
            else key = 'bilalsadasub';
            counts[key] = (counts[key] || 0) + 1;
        });
        return counts;
    }, [plans]);

    // Vendor styling & metadata in Navy, White, and Gold brand
    const getVendorCardMeta = useCallback((vendorStr: string) => {
        const v = (vendorStr || '').toLowerCase();
        const labels = cardTheme.vendor_labels || {};
        if (v.includes('bigi')) {
            return {
                key: 'bigi',
                badgeLabel: labels.bigi || 'BigiSub',
                badgeBg: '#1E1B4B',
                badgeBorder: '#818CF8',
                badgeTextColor: '#C7D2FE',
                dotColor: '#A78BFA',
                accentBorder: '#6366F1'
            };
        }
        if (v.includes('clubkonnect') || v.includes('ck')) {
            return {
                key: 'clubkonnect',
                badgeLabel: labels.clubkonnect || 'ClubKonnect',
                badgeBg: '#0B192C',
                badgeBorder: '#38BDF8',
                badgeTextColor: '#BAE6FD',
                dotColor: '#38BDF8',
                accentBorder: '#0284C7'
            };
        }
        if (v.includes('ketawancy')) {
            return {
                key: 'ketawancy',
                badgeLabel: labels.ketawancy || 'Ketawancy',
                badgeBg: '#18181B',
                badgeBorder: '#F59E0B',
                badgeTextColor: '#FDE047',
                dotColor: '#F59E0B',
                accentBorder: '#D97706'
            };
        }
        // Default: BilalSadaSub
        return {
            key: 'bilalsadasub',
            badgeLabel: labels.bilalsadasub || 'BilalSub',
            badgeBg: '#0A192F',
            badgeBorder: '#F59E0B',
            badgeTextColor: '#FDE047',
            dotColor: '#10B981',
            accentBorder: '#F59E0B'
        };
    }, [cardTheme]);

    // Derived State: Filtered Plans
    const filteredPlans = plans.filter(p => {
        // Search Filter
        if (searchQuery && !String(p.name || '').toLowerCase().includes(searchQuery.toLowerCase())) {
            return false;
        }

        // Vendor Filter
        if (vendorFilter !== 'All') {
            const pVendor = String(p.apiVendor || (p as any).api_vendor || '').toLowerCase();
            const filterLower = vendorFilter.toLowerCase();
            if (!pVendor.includes(filterLower)) {
                return false;
            }
        }

        // Min Volume Filter (from Data Usage Estimator)
        if (minVolumeFilter !== null) {
            const gb = parseVolumeToGB(p.volume, p.originalName || p.name);
            if (gb < minVolumeFilter) {
                return false;
            }
        }
        
        // Plan Type Filter (Dynamic)
        if (planTypeFilter !== 'All') {
            const planTypeDB = String(p.plan_type || '').toUpperCase();
            const nameUpper = (p.originalName || p.name).toUpperCase();
            const filterUpper = planTypeFilter.toUpperCase();

            if (planTypeDB === filterUpper || planTypeDB.includes(filterUpper) || nameUpper.includes(filterUpper)) {
                // Direct match
            } else if (filterUpper === 'CG' && (nameUpper.includes('CORPORATE') || nameUpper.includes('CG') || planTypeDB.includes('CORPORATE'))) {
                // Matched CG / Corporate
            } else if ((filterUpper === 'DIRECT' || filterUpper === 'GIFTING') && (nameUpper.includes('DIRECT') || nameUpper.includes('GIFT') || planTypeDB.includes('GIFT'))) {
                // Matched Direct / Gifting
            } else if (filterUpper === 'SME' && (nameUpper.includes('SME') || planTypeDB === 'SME')) {
                // Matched SME
            } else {
                return false;
            }
        }

        // Duration Filter
        if (planFilter === 'All') return true;
        if (planFilter === 'Favorites') return favorites.includes(p.id);
        
        const planInfo = parsePlanInfo(p.volume, p.originalName || p.name, p.validity);
        if (planFilter === 'Daily') return planInfo.validityCategory === 'Daily';
        if (planFilter === 'Weekly') return planInfo.validityCategory === 'Weekly';
        if (planFilter === 'Monthly') return planInfo.validityCategory === 'Monthly';
        return true;
    });

    const handleQuickRepeat = () => {
        if (!lastTransaction) return;
        
        const desc = lastTransaction.description || '';
        const parts = desc.split(' -> ');
        if (parts.length === 2) {
             const phone = parts[1];
             setPhoneNumber(phone);
             detectNetwork(phone);
             showBrandAlert("Quick Load", `Phone number ${phone} loaded. Please select your plan.`, "info");
        }
    };

    const toggleFavorite = async (planId: string) => {
        try {
            const updated = favorites.includes(planId) ? favorites.filter(id => id !== planId) : [...favorites, planId];
            setFavorites(updated);
            await AsyncStorage.setItem('data_favorites', JSON.stringify(updated));
        } catch (e) {
            console.error("Failed to save favorites", e);
        }
    };

    const fetchPlans = async (netId: string) => {
        setLoadingPlans(true);
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        try {
            const netLower = netId.toLowerCase();
            if (['smile', 'alpha', 'kirani', 'ratel', 'sahal'].includes(netLower)) {
                // Fetch markup config for this network first
                let markupVal = 0;
                let markupType = 'fixed';
                try {
                    const { data: cfg } = await supabase
                        .from('data_configs')
                        .select('markup_value, markup_type')
                        .ilike('network', netLower)
                        .maybeSingle();

                    if (cfg && cfg.markup_value !== null && cfg.markup_value !== undefined) {
                        markupVal = Number(cfg.markup_value) || 0;
                        markupType = cfg.markup_type || 'fixed';
                    } else {
                        // Check app_settings fallback
                        const { data: appCfg } = await supabase
                            .from('app_settings')
                            .select('value')
                            .or(`key.eq.data_markup_${netLower},key.eq.markup_${netLower}`)
                            .maybeSingle();
                        if (appCfg?.value) {
                            const val = appCfg.value;
                            if (typeof val === 'object') {
                                markupVal = Number(val.markup_value) || 0;
                                markupType = val.markup_type || 'fixed';
                            } else {
                                markupVal = Number(val) || 0;
                            }
                        }
                    }
                } catch (_) {}

                // 1. Check if admin or auto-sync has configured plans in data_plans with custom selling_price / markup
                try {
                    const { data: dbPlans, error: dbErr } = await supabase
                        .from('data_plans')
                        .select('*')
                        .ilike('network', netLower)
                        .eq('is_active', true);

                    if (!dbErr && dbPlans && dbPlans.length > 0) {
                        const mapped = dbPlans.map(p => {
                            let sellPrice = Number(p.selling_price || 0);
                            const costPrice = Number(p.cost_price || p.price || 0);
                            
                            // If selling_price equals cost_price or is unset, apply markup
                            if ((!sellPrice || sellPrice <= costPrice) && markupVal > 0) {
                                if (markupType === 'percentage') {
                                    sellPrice = Math.round(costPrice * (1 + markupVal / 100));
                                } else {
                                    sellPrice = costPrice + markupVal;
                                }
                            } else if (!sellPrice) {
                                sellPrice = costPrice;
                            }

                            return {
                                id: String(p.plan_id || p.id),
                                name: p.name,
                                price: sellPrice,
                                volume: p.volume || p.name,
                                validity: p.validity || '30 Days',
                                network: netLower.toUpperCase(),
                                apiVendor: 'ketawancy'
                            };
                        }).sort((a, b) => a.price - b.price);

                        setPlans(mapped as any);
                        return;
                    }
                } catch (e) {
                    console.log('Error fetching DB plans for Ketawancy:', e);
                }

                // 2. Fetch directly from KetawancyService live API
                let rawPlans: any[] = [];
                try {
                    if (netLower === 'smile') rawPlans = await KetawancyService.getSmilePlans();
                    else if (netLower === 'alpha') rawPlans = await KetawancyService.getAlphaPlans();
                    else if (netLower === 'kirani') rawPlans = await KetawancyService.getKiraniPlans();
                    else if (netLower === 'ratel') rawPlans = await KetawancyService.getRatelPlans();
                    else if (netLower === 'sahal') {
                        const res = await (KetawancyService as any).getDataPlans?.(5).catch(() => []);
                        rawPlans = Array.isArray(res) ? res : [];
                    }
                } catch (liveFetchErr) {
                    console.warn('[Ketawancy Live Fetch Notice]:', liveFetchErr);
                }

                // 3. Fallback Built-In Catalogue if API is temporarily sleeping/empty (Guarantees user never sees empty screen)
                if (!rawPlans || rawPlans.length === 0) {
                    const fallbackCatalog: Record<string, { planId: string | number; planName: string; price: number; validity: string }[]> = {
                        smile: [
                            { planId: 'smile_1gb', planName: 'Smile 1.5GB Monthly', price: 1200, validity: '30 Days' },
                            { planId: 'smile_2gb', planName: 'Smile 2GB Monthly', price: 1500, validity: '30 Days' },
                            { planId: 'smile_3gb', planName: 'Smile 3GB Monthly', price: 2000, validity: '30 Days' },
                            { planId: 'smile_5gb', planName: 'Smile 5GB Monthly', price: 3000, validity: '30 Days' },
                            { planId: 'smile_10gb', planName: 'Smile 10GB Monthly', price: 4500, validity: '30 Days' },
                            { planId: 'smile_20gb', planName: 'Smile 20GB Monthly', price: 7500, validity: '30 Days' },
                            { planId: 'smile_40gb', planName: 'Smile 40GB Monthly', price: 13000, validity: '30 Days' },
                        ],
                        alpha: [
                            { planId: 'alpha_500mb', planName: 'Alpha 500MB', price: 180, validity: '30 Days' },
                            { planId: 'alpha_1gb', planName: 'Alpha 1GB Data', price: 300, validity: '30 Days' },
                            { planId: 'alpha_2gb', planName: 'Alpha 2GB Data', price: 600, validity: '30 Days' },
                            { planId: 'alpha_3gb', planName: 'Alpha 3GB Data', price: 900, validity: '30 Days' },
                            { planId: 'alpha_5gb', planName: 'Alpha 5GB Data', price: 1500, validity: '30 Days' },
                            { planId: 'alpha_10gb', planName: 'Alpha 10GB Data', price: 3000, validity: '30 Days' },
                        ],
                        kirani: [
                            { planId: 'kirani_1gb', planName: 'Kirani 1GB Data', price: 320, validity: '30 Days' },
                            { planId: 'kirani_2gb', planName: 'Kirani 2GB Data', price: 640, validity: '30 Days' },
                            { planId: 'kirani_3gb', planName: 'Kirani 3GB Data', price: 960, validity: '30 Days' },
                            { planId: 'kirani_5gb', planName: 'Kirani 5GB Data', price: 1600, validity: '30 Days' },
                            { planId: 'kirani_10gb', planName: 'Kirani 10GB Data', price: 3200, validity: '30 Days' },
                        ],
                        ratel: [
                            { planId: 'ratel_500mb', planName: 'Ratel 500MB Data', price: 160, validity: '30 Days' },
                            { planId: 'ratel_1gb', planName: 'Ratel 1GB Data', price: 290, validity: '30 Days' },
                            { planId: 'ratel_2gb', planName: 'Ratel 2GB Data', price: 580, validity: '30 Days' },
                            { planId: 'ratel_3gb', planName: 'Ratel 3GB Data', price: 870, validity: '30 Days' },
                            { planId: 'ratel_5gb', planName: 'Ratel 5GB Data', price: 1450, validity: '30 Days' },
                            { planId: 'ratel_10gb', planName: 'Ratel 10GB Data', price: 2900, validity: '30 Days' },
                        ],
                        sahal: [
                            { planId: 'sahal_1gb', planName: 'Sahal 1GB Data', price: 350, validity: '30 Days' },
                            { planId: 'sahal_2gb', planName: 'Sahal 2GB Data', price: 700, validity: '30 Days' },
                            { planId: 'sahal_5gb', planName: 'Sahal 5GB Data', price: 1750, validity: '30 Days' },
                        ]
                    };
                    rawPlans = fallbackCatalog[netLower] || [];
                }

                const mapped = rawPlans.map(p => {
                    const cost = Number(p.price) || 0;
                    let selling = cost;
                    if (markupType === 'percentage' && markupVal > 0) {
                        selling = Math.round(cost * (1 + markupVal / 100));
                    } else if (markupVal > 0) {
                        selling = cost + markupVal;
                    }
                    return {
                        id: String(p.planId),
                        name: p.planName,
                        price: selling,
                        volume: p.planName,
                        validity: p.validity || '30 Days',
                        network: netLower.toUpperCase(),
                        apiVendor: 'ketawancy'
                    };
                }).sort((a, b) => a.price - b.price);

                // Auto-sync into data_plans in background so next time it is instant
                if (rawPlans.length > 0) {
                    const toCache = rawPlans.map((kp, idx) => ({
                        plan_id: `ket_${netLower}_${kp.planId || idx}`,
                        name: kp.planName,
                        volume: kp.planName,
                        network: netLower,
                        cost_price: Number(kp.price) || 0,
                        selling_price: (() => {
                            const c = Number(kp.price) || 0;
                            if (markupType === 'percentage' && markupVal > 0) return Math.round(c * (1 + markupVal / 100));
                            if (markupVal > 0) return c + markupVal;
                            return c;
                        })(),
                        validity: kp.validity || '30 Days',
                        plan_type: netLower.toUpperCase(),
                        api_vendor: 'ketawancy',
                        is_active: true
                    }));
                    (async () => {
                        try {
                            await supabase.from('data_plans').upsert(toCache, { onConflict: 'plan_id' });
                        } catch (_) {}
                    })();
                }

                setPlans(mapped as any);
                return;
            }

            const mappedPlans = await api.data.getPlans(netId);
            // Sort data plans neatly in ascending order by volume (e.g. 500MB, 1GB, 2GB, 5GB...) and price
            const sorted = [...mappedPlans].map(plan => {
                // Strip vendor tags from names for smooth UI
                const cleanName = (plan.name || '').replace(/\[BILAL\]|\[BIGI\]|\[CLUBKONNECT\]|\[GLO\]|\[MTN\]|\[AIRTEL\]|\[9MOBILE\]/gi, '').trim();
                const cleanOriginalName = (plan.originalName || plan.name || '').replace(/\[BILAL\]|\[BIGI\]|\[CLUBKONNECT\]|\[GLO\]|\[MTN\]|\[AIRTEL\]|\[9MOBILE\]/gi, '').trim();
                return {
                    ...plan,
                    name: cleanName,
                    originalName: cleanOriginalName
                };
            }).sort((a, b) => {
                const volA = parseVolumeToGB(a.volume, a.originalName || a.name);
                const volB = parseVolumeToGB(b.volume, b.originalName || b.name);
                if (volA !== volB) return volA - volB;
                return a.price - b.price;
            });
            setPlans(sorted);
        } catch (error) {
            console.error(error);
            showBrandAlert("Data Plans", "Failed to load data plans. Please try again.", "error");
            setPlans([]);
        } finally {
            setLoadingPlans(false);
        }
    };

    const handlePurchase = () => {
        if (!network || !phoneNumber || !selectedPlan) {
            showBrandAlert("Missing Details", "Please select a network, data plan, and enter a phone number.", "warning");
            return;
        }

        if (phoneNumber.length !== 11) {
            showBrandAlert("Incomplete Phone Number", `Phone number is incomplete (${phoneNumber.length}/11 digits). Please enter all 11 digits.`, "warning");
            return;
        }

        const phoneValidation = validateNigerianPhone(phoneNumber, network);
        if (!phoneValidation.isValid) {
            showBrandAlert("Invalid Phone Number", phoneValidation.error || "Please enter a valid 11-digit Nigerian mobile phone number.", "warning");
            return;
        }

        setShowConfirmation(true);
    };

    const processTransaction = async () => {
        if (!selectedPlan) return;
        setLoadingPurchase(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error("User not authenticated");

            const planNameString = selectedPlan.name + 
                (autoRenew ? ' [Auto-Renew]' : '') + 
                (isGift ? ` (Gift to ${recipientName || 'Someone'})` : '');

            let result: { success: boolean; reference?: string };

            if (network === 'smile') {
                const res = await KetawancyService.buySmile({
                    userId: user.id,
                    phoneNumber,
                    planId: selectedPlan.id,
                    price: selectedPlan.price,
                    planName: planNameString
                });
                result = { success: true, reference: res.refNo };
            } else if (network === 'alpha') {
                const res = await KetawancyService.buyAlpha({
                    userId: user.id,
                    phone: phoneNumber,
                    planId: selectedPlan.id,
                    price: selectedPlan.price,
                    planName: planNameString
                });
                result = { success: true, reference: res.refNo };
            } else if (network === 'kirani') {
                const res = await KetawancyService.buyKirani({
                    userId: user.id,
                    phone: phoneNumber,
                    planId: selectedPlan.id,
                    price: selectedPlan.price,
                    planName: planNameString
                });
                result = { success: true, reference: res.refNo };
            } else if (network === 'ratel') {
                const res = await KetawancyService.buyRatel({
                    userId: user.id,
                    phone: phoneNumber,
                    planId: selectedPlan.id,
                    price: selectedPlan.price,
                    planName: planNameString
                });
                result = { success: true, reference: res.refNo };
            } else {
                result = await api.data.purchase(user.id, {
                    network,
                    phone: phoneNumber,
                    planId: selectedPlan.id,
                    amount: selectedPlan.price,
                    planName: planNameString,
                    vendor: (selectedPlan as any).apiVendor || 'bilalsadasub'
                });
            }

            if (result.success) {
                // 1. Save Beneficiary if requested ("Save as Beneficiary")
                if (isSaveBeneficiary && phoneNumber) {
                    const benName = beneficiaryNickname.trim() || recipientName.trim() || `${NETWORKS_DATA.find(n => n.id === network)?.name || network.toUpperCase()} (${phoneNumber.slice(-4)})`;
                    const netName = NETWORKS_DATA.find(n => n.id === network)?.name || network.toUpperCase();
                    try {
                        const { data: benData, error: benErr } = await supabase.from('beneficiaries').insert({
                            user_id: user.id,
                            account_number: phoneNumber,
                            phone_number: phoneNumber,
                            name: benName,
                            bank_name: netName,
                            type: 'data'
                        }).select().single();

                        if (!benErr) {
                            const newBen = {
                                id: benData?.id ? String(benData.id) : `local-${Date.now()}`,
                                name: benName,
                                phone: phoneNumber,
                                network: network
                            };
                            const updated = [newBen, ...beneficiaries.filter((b: any) => b.phone !== phoneNumber)];
                            setBeneficiaries(updated);
                            await AsyncStorage.setItem(`@data_beneficiaries_${user.id}`, JSON.stringify(updated)).catch(() => {});
                        }
                    } catch (benErr) {
                        console.warn("Beneficiary save note:", benErr);
                    }
                }

                // 2. Schedule Auto-Renewal if enabled ("Auto-Renew Bundle")
                if (autoRenew && selectedPlan) {
                    try {
                        let nextIntervalDays = 30;
                        if (renewalFrequency === 'daily') nextIntervalDays = 1;
                        else if (renewalFrequency === 'weekly') nextIntervalDays = 7;
                        else if (renewalFrequency === 'monthly') nextIntervalDays = 30;

                        const nextRunDate = new Date();
                        nextRunDate.setDate(nextRunDate.getDate() + nextIntervalDays);

                        await supabase.from('auto_renewals').insert({
                            user_id: user.id,
                            service_type: 'data',
                            network: network,
                            phone: phoneNumber,
                            amount: selectedPlan.price,
                            frequency: renewalFrequency,
                            status: 'active',
                            next_run: nextRunDate.toISOString(),
                        });
                    } catch (schedErr) {
                        console.warn("Auto renewal registration note:", schedErr);
                    }
                }

                // 3. Send Notification & Push (Send as a Gift vs Standard vs Auto-Renew)
                const notifTitle = isGift 
                    ? "Data Gift Sent Successfully! 🎁" 
                    : (autoRenew ? "Data Purchase & Auto-Renew Active ⚡" : "Data Purchase Successful");
                
                let notifBody = `You have successfully purchased ${planNameString} for ${phoneNumber}. Amount: ₦${selectedPlan.price}.`;
                if (isGift && (recipientName || phoneNumber)) {
                    notifBody = `You have successfully gifted ${selectedPlan.name} to ${recipientName ? `${recipientName} (${phoneNumber})` : phoneNumber}.${giftNote ? ' Note: "' + giftNote + '"' : ''} Amount: ₦${selectedPlan.price}.`;
                }

                await createAppNotification(
                    user.id,
                    notifTitle,
                    notifBody,
                    "data",
                    "normal",
                    { route: "/(app)/history" }
                );

                const netLabel = network
                    ? `${String(network).toUpperCase()} Nigeria`
                    : 'Mobile Network';
                const planDisplay = selectedPlan?.validity
                    ? `${selectedPlan.name} (${selectedPlan.validity})`
                    : String(selectedPlan.name || planNameString || 'Data Bundle');

                router.replace({
                    pathname: '/success',
                    params: {
                        amount: `₦${selectedPlan.price}`,
                        type: isGift ? `Data Gift (${recipientName || phoneNumber})` : (autoRenew ? `Data (${renewalFrequency} Auto-Renew)` : 'Data Bundle'),
                        reference: result.reference,
                        providerName: netLabel,
                        customerPhone: phoneNumber,
                        packageName: planDisplay,
                        description: planDisplay,
                    }
                });
            }
        } catch (error: any) {
            console.error(error);
            showBrandAlert("Purchase Failed", error.message || "Something went wrong", "error");
        } finally {
            setLoadingPurchase(false);
        }
    };

    const getNetworkColor = (netId: string) => {
        return networksData.find(n => n.id === netId)?.color || '#0056D2';
    };

    const primaryNetworks = networksData.filter(n => ['mtn', 'airtel', 'glo', '9mobile'].includes(n.id));
    const extraNetworks = networksData.filter(n => !['mtn', 'airtel', 'glo', '9mobile'].includes(n.id));
    const activeExtraNet = extraNetworks.find(n => n.id === network);
    const isPayReady = Boolean(network && phoneNumber.length === 11 && selectedPlan && !loadingPurchase);

    return (
        <View style={[s.pageWrapper, { backgroundColor: '#F4F7FC' }]}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1 }}
            >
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
                                    Buy Data
                                </Text>
                                <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.22)', borderWidth: 1, borderColor: 'rgba(74, 222, 128, 0.45)', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 7 }}>
                                    <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#4ADE80', letterSpacing: 0.5 }}>5G</Text>
                                </View>
                            </View>
                            {balance !== null && (
                                <View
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
                                        ₦{Number(balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </Text>
                                </View>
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
                                { n: '2', label: 'Phone', done: phoneNumber.length === 11 },
                                { n: '3', label: 'Plan', done: Boolean(selectedPlan) },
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
                                    backgroundColor: isPayReady ? '#4ADE80' : '#F5A623',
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
                        isWeb && s.webPageContainer,
                    ]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* Dynamic Promo Banners (if configured by Admin) */}
                    <DynamicBanners placement="data" />

                    {/* ── STEP 1: INTERACTIVE 3D FLOATING NETWORK CARDS ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.network = el; }}
                        collapsable={false}
                        onLayout={e => {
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
                                return (
                                    <Animated.View
                                        key={net.id}
                                        style={{
                                            flex: 1,
                                            transform: [{ scale: isSelected ? netBounce : staticOne }, { translateY: isSelected ? -3 : 0 }],
                                        }}
                                    >
                                        <TouchableOpacity
                                            onPress={() => {
                                                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                                setNetwork(net.id);
                                                triggerNetBounce();
                                            }}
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
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </Animated.View>
                                );
                            })}
                        </View>
                    </Animated.View>

                    {/* Extra Network Sheet Modal (Smile, Alpha, Kirani, Ratel, etc.) */}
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
                                    maxHeight: '75%',
                                    paddingBottom: insets.bottom + 16,
                                }}
                                onPress={e => e.stopPropagation()}
                            >
                                <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 6 }}>
                                    <View style={{ width: 42, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1' }} />
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                                    <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A' }}>All Network Providers</Text>
                                    <TouchableOpacity onPress={() => setShowNetworkDropdown(false)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
                                        <Ionicons name="close" size={18} color="#475569" />
                                    </TouchableOpacity>
                                </View>
                                <ScrollView style={{ paddingHorizontal: 16, paddingTop: 10 }} showsVerticalScrollIndicator={false}>
                                    {networksData.map(net => {
                                        const isSelected = network === net.id;
                                        const st = getNetworkStyles(net.id, isSelected);
                                        return (
                                            <TouchableOpacity
                                                key={net.id}
                                                onPress={() => {
                                                    setNetwork(net.id);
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

                    {/* ── STEP 2: MODERN 3D BEVELED PHONE NUMBER CARD ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.phone = el; }}
                        collapsable={false}
                        onLayout={e => {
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
                                borderColor: phoneNumber.length === 11 ? '#86EFAC' : '#CBD5E1',
                                shadowColor: phoneNumber.length === 11 ? '#16A34A' : '#0D1B3E',
                                shadowOffset: { width: 0, height: 5 },
                                shadowOpacity: phoneNumber.length === 11 ? 0.14 : 0.08,
                                shadowRadius: 10,
                                elevation: 4,
                            }}
                        >
                            {/* Header + 3D Segmented For Me / For Others Toggle */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: phoneNumber.length === 11 ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                        {phoneNumber.length === 11 ? (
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
                                                onPress={() => setPurchaseMode(mode)}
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
                                                {phoneNumber || 'No number on profile'}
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
                                        backgroundColor: phoneNumber.length === 11 ? '#F0FDF4' : '#F8FAFC',
                                        borderRadius: 14,
                                        paddingHorizontal: 9,
                                        borderWidth: 1.5,
                                        borderBottomWidth: 3,
                                        borderColor: phoneNumber.length === 11 ? '#22C55E' : '#CBD5E1',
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
                                                setGiftingBeneficiaryActive(false);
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
                                                backgroundColor: phoneNumber.length === 11 ? '#22C55E' : '#F5A623',
                                            }}
                                        />
                                    </View>

                                    {/* Live Digit Counter & Quick Repeat */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: phoneNumber.length === 11 ? '#16A34A' : '#64748B' }}>
                                            {phoneNumber.length === 11 ? '✓ Number Verified (11 digits)' : `${phoneNumber.length}/11 digits`}
                                        </Text>
                                        {lastTransaction && (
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
                                                onPress={() => {
                                                    setNetwork(detectedCarrier.id);
                                                    triggerNetBounce();
                                                }}
                                                style={{ backgroundColor: '#D97706', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7, marginLeft: 8 }}
                                            >
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>Switch</Text>
                                            </TouchableOpacity>
                                        </View>
                                    )}

                                    {/* Compact Saved Beneficiaries Chips */}
                                    {beneficiaries.length > 0 && (
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5, paddingTop: 7 }}>
                                            {beneficiaries.slice(0, 6).map((b: any, i: number) => {
                                                const phone = b.phone_number || b.phone || b.account_number || b;
                                                const label = b.name || phone;
                                                const isPicked = phoneNumber === phone;
                                                const benNet = b.network || getCarrierForPhone(phone)?.id;
                                                return (
                                                    <TouchableOpacity
                                                        key={b.id || i}
                                                        onPress={() => {
                                                            setPhoneNumber(phone);
                                                            if (benNet && NETWORKS_DATA.some(n => n.id === benNet)) setNetwork(benNet);
                                                            else detectNetwork(phone);
                                                            if (b.name) setRecipientName(b.name);
                                                        }}
                                                        style={{
                                                            paddingHorizontal: 9,
                                                            paddingVertical: 4,
                                                            borderRadius: 10,
                                                            backgroundColor: isPicked ? '#0D1B3E' : '#F8FAFC',
                                                            borderWidth: 1,
                                                            borderColor: isPicked ? '#0D1B3E' : '#E2E8F0',
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: isPicked ? '#FFFFFF' : '#334155' }} numberOfLines={1}>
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

                    {/* ── STEP 3: FLAGSHIP 3D ANIMATED DATA PLANS GRID ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.plans = el; }}
                        collapsable={false}
                        onLayout={e => {
                            sectionYRef.current.plans = e.nativeEvent.layout.y;
                        }}
                        style={[{ marginBottom: 14 }, getSpotlightAnimStyle('plans', enter3)]}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ width: 20, height: 20, borderRadius: 7, backgroundColor: selectedPlan ? '#16A34A' : '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                                    {selectedPlan ? (
                                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                    ) : (
                                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#FDE047' }}>3</Text>
                                    )}
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#0F172A' }}>
                                    Select Data Plan {filteredPlans.length > 0 ? `(${filteredPlans.length})` : ''}
                                </Text>
                            </View>
                            {plans.length > 0 && (
                                <TouchableOpacity
                                    onPress={() => setShowPlanTypeModal(true)}
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' }}
                                >
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#1D4ED8' }}>
                                        {planTypeFilter === 'All' ? 'All Types' : planTypeFilter}
                                    </Text>
                                    <Ionicons name="options-outline" size={12} color="#1D4ED8" />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* Single Clean Category + Slim Validity/Favorites + Search Bar */}
                        {plans.length > 0 && (
                            <>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 7 }}>
                                    {[
                                        { id: 'All', label: 'All' },
                                        { id: 'SME', label: 'SME' },
                                        { id: 'CG', label: 'Corporate' },
                                        { id: 'GIFTING', label: 'Gifting' },
                                        { id: 'DIRECT', label: 'Direct' },
                                    ].map(t => {
                                        const active = planTypeFilter === t.id;
                                        return (
                                            <TouchableOpacity
                                                key={t.id}
                                                onPress={() => setPlanTypeFilter(t.id)}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 6,
                                                    borderRadius: 14,
                                                    backgroundColor: active ? '#0D1B3E' : '#FFFFFF',
                                                    borderWidth: 1,
                                                    borderBottomWidth: active ? 2.5 : 1.5,
                                                    borderColor: active ? '#F5A623' : '#E2E8F0',
                                                }}
                                            >
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : '#475569' }}>
                                                    {t.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>

                                {/* Slim Validity + Favorites Chips */}
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5, marginBottom: 9 }}>
                                    {(
                                        [
                                            { id: 'All', label: 'Any Duration' },
                                            { id: 'Daily', label: 'Daily' },
                                            { id: 'Weekly', label: 'Weekly' },
                                            { id: 'Monthly', label: 'Monthly' },
                                            { id: 'Favorites', label: '♥ Saved' },
                                        ] as const
                                    ).map(v => {
                                        const active = planFilter === v.id;
                                        return (
                                            <TouchableOpacity
                                                key={v.id}
                                                onPress={() => setPlanFilter(v.id)}
                                                style={{
                                                    paddingHorizontal: 9,
                                                    paddingVertical: 4,
                                                    borderRadius: 10,
                                                    backgroundColor: active ? '#FEF3C7' : '#F1F5F9',
                                                    borderWidth: 1,
                                                    borderColor: active ? '#F5A623' : 'transparent',
                                                }}
                                            >
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: active ? '#92400E' : '#64748B' }}>
                                                    {v.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>

                                {/* Compact Search Input */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, paddingHorizontal: 11, height: 37, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                    <Ionicons name="search-outline" size={15} color="#94A3B8" />
                                    <TextInput
                                        style={{ flex: 1, marginLeft: 7, fontSize: 12.5, color: '#0F172A', fontWeight: '600' }}
                                        placeholder="Search bundle (e.g. 1GB, 2GB, 500MB)..."
                                        placeholderTextColor="#94A3B8"
                                        value={searchQuery}
                                        onChangeText={setSearchQuery}
                                    />
                                    {searchQuery.length > 0 && (
                                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                                            <Ionicons name="close-circle" size={15} color="#CBD5E1" />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </>
                        )}

                        {loadingPlans ? (
                            <View style={{ height: 150, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                <ActivityIndicator size="large" color="#0D1B3E" />
                                <Text style={{ color: '#64748B', marginTop: 8, fontSize: 12.5, fontWeight: '600' }}>Loading bundles...</Text>
                            </View>
                        ) : !network ? (
                            <View style={{ height: 110, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBD5E1' }}>
                                <Ionicons name="cellular-outline" size={26} color="#64748B" />
                                <Text style={{ color: '#475569', marginTop: 6, fontWeight: '700', fontSize: 12.5 }}>
                                    Tap any network above to view data plans
                                </Text>
                            </View>
                        ) : filteredPlans.length === 0 ? (
                            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 28, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0' }}>
                                <Ionicons name="cloud-offline-outline" size={26} color="#94A3B8" />
                                <Text style={{ color: '#64748B', fontSize: 13, fontWeight: '700', marginTop: 6 }}>No matching plans found</Text>
                                <TouchableOpacity onPress={() => fetchPlans(network)} style={{ marginTop: 10, backgroundColor: '#0D1B3E', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 }}>
                                    <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Reload Plans</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            /* Compact 3-Column 3D Animated Plan Cards Grid with Smooth Entrance & Shimmer */
                            <Animated.View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, opacity: plansFade, transform: [{ translateY: plansSlide }] }}>
                                {filteredPlans.map(plan => {
                                    const isSelected = selectedPlan?.id === plan.id;
                                    const isFav = favorites.includes(plan.id);
                                    const isBest = smartPickPlan?.id === plan.id;
                                    const planInfo = parsePlanInfo(plan.volume, plan.originalName || plan.name, plan.validity);
                                    const costPerGB = planInfo.volumeInGB >= 1 ? Math.round(plan.price / planInfo.volumeInGB) : null;
                                    const accentClr = getNetworkColor(network);
                                    return (
                                        <Animated.View
                                            key={plan.id}
                                            style={{
                                                width: '31.5%',
                                                transform: [{ scale: isSelected ? planBounce : staticOne }, { translateY: isSelected ? -3 : 0 }],
                                            }}
                                        >
                                            <TouchableOpacity
                                                onPress={() => {
                                                    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                                    setSelectedPlan(plan);
                                                    triggerPlanBounce();
                                                }}
                                                activeOpacity={0.82}
                                                style={{
                                                    borderRadius: 17,
                                                    overflow: 'hidden',
                                                    borderWidth: isSelected ? 2 : 1,
                                                    borderBottomWidth: isSelected ? 4.5 : 3.5,
                                                    borderColor: isSelected ? '#F5A623' : isBest ? '#F59E0B' : '#CBD5E1',
                                                    backgroundColor: isSelected ? '#0B1636' : '#FFFFFF',
                                                    shadowColor: isSelected ? '#F5A623' : '#0D1B3E',
                                                    shadowOffset: { width: 0, height: isSelected ? 7 : 3 },
                                                    shadowOpacity: isSelected ? 0.30 : 0.08,
                                                    shadowRadius: isSelected ? 10 : 5,
                                                    elevation: isSelected ? 8 : 3,
                                                }}
                                            >
                                                {/* Sleek 3D Top Accent Glow Ribbon */}
                                                <View style={{ height: 3.5, width: '100%', backgroundColor: isSelected ? '#F5A623' : isBest ? '#F59E0B' : accentClr, opacity: isSelected ? 1 : 0.85 }} />

                                                <LinearGradient
                                                    colors={isSelected ? ['#071230', '#122761', '#1A367E'] : ['#FFFFFF', '#F8FAFC']}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 1 }}
                                                    style={{ padding: 9, minHeight: 92, justifyContent: 'space-between', overflow: 'hidden' }}
                                                >
                                                    {/* 3D Specular Sheen on Active Card */}
                                                    {isSelected && (
                                                        <View
                                                            pointerEvents="none"
                                                            style={{
                                                                position: 'absolute',
                                                                top: -18,
                                                                right: -18,
                                                                width: 56,
                                                                height: 56,
                                                                borderRadius: 28,
                                                                backgroundColor: 'rgba(245, 166, 35, 0.14)',
                                                            }}
                                                        />
                                                    )}
                                                    {isSelected && (
                                                        <Animated.View
                                                            pointerEvents="none"
                                                            style={{
                                                                position: 'absolute',
                                                                top: -30,
                                                                bottom: -30,
                                                                width: 34,
                                                                backgroundColor: 'rgba(255, 255, 255, 0.14)',
                                                                transform: [
                                                                    { translateX: headerShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-90, 180] }) },
                                                                    { rotate: '22deg' },
                                                                ],
                                                            }}
                                                        />
                                                    )}

                                                    {/* Top: Compact Type/Best Pill + Heart */}
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                        <View
                                                            style={{
                                                                backgroundColor: isBest ? '#F5A623' : isSelected ? 'rgba(245, 166, 35, 0.24)' : '#F1F5F9',
                                                                paddingHorizontal: 5.5,
                                                                paddingVertical: 1.5,
                                                                borderRadius: 6,
                                                            }}
                                                        >
                                                            <Text style={{ fontSize: 7.5, fontWeight: '900', color: isBest ? '#060D21' : isSelected ? '#FDE68A' : '#475569' }}>
                                                                {isBest ? '⚡ BEST' : (plan.plan_type || 'DATA').slice(0, 6).toUpperCase()}
                                                            </Text>
                                                        </View>
                                                        <TouchableOpacity onPress={() => toggleFavorite(plan.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                                            <Ionicons
                                                                name={isFav ? 'heart' : 'heart-outline'}
                                                                size={12.5}
                                                                color={isFav ? '#EF4444' : isSelected ? 'rgba(255,255,255,0.6)' : '#94A3B8'}
                                                            />
                                                        </TouchableOpacity>
                                                    </View>

                                                    {/* Center: Crisp Compact Volume + Validity / ₦ per GB */}
                                                    <View style={{ marginVertical: 4 }}>
                                                        <Text style={{ fontSize: 16, fontWeight: '900', color: isSelected ? '#FFFFFF' : '#0F172A', letterSpacing: -0.2 }} numberOfLines={1}>
                                                            {planInfo.volumeVal ? `${planInfo.volumeVal}${planInfo.volumeUnit}` : plan.name}
                                                        </Text>
                                                        <Text style={{ fontSize: 9, fontWeight: '700', color: isSelected ? 'rgba(255,255,255,0.75)' : '#64748B' }} numberOfLines={1}>
                                                            {planInfo.validity || plan.validity || '30d'}{costPerGB ? ` • ₦${costPerGB}/GB` : ''}
                                                        </Text>
                                                    </View>

                                                    {/* Bottom: Crisp Price + Glowing Check */}
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                        <Text style={{ fontSize: 12.5, fontWeight: '900', color: isSelected ? '#FDE047' : '#0D1B3E' }}>
                                                            ₦{Number(plan.price || 0).toLocaleString()}
                                                        </Text>
                                                        {isSelected && <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />}
                                                    </View>
                                                </LinearGradient>
                                            </TouchableOpacity>
                                        </Animated.View>
                                    );
                                })}
                            </Animated.View>
                        )}
                    </Animated.View>

                    {/* ── OPTIONAL EXTRAS DRAWER (Collapsed by Default — Zero Clutter!) ── */}
                    <Animated.View
                        ref={(el) => { targetRefs.current.extras = el; }}
                        collapsable={false}
                        onLayout={e => {
                            sectionYRef.current.extras = e.nativeEvent.layout.y;
                        }}
                        style={[{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden', marginBottom: 14 }, getSpotlightAnimStyle('extras')]}
                    >
                        <TouchableOpacity
                            onPress={() => {
                                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                                setShowExtras(v => !v);
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}
                            activeOpacity={0.8}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Ionicons name="options-outline" size={16} color="#0D1B3E" />
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0F172A' }}>
                                    More Options (Gift • Auto-Renew • USSD)
                                </Text>
                            </View>
                            <Ionicons name={showExtras ? 'chevron-up' : 'chevron-down'} size={16} color="#64748B" />
                        </TouchableOpacity>

                        {showExtras && (
                            <View style={{ paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#F1F5F9', gap: 10, paddingTop: 10 }}>
                                {/* Auto-Renew */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#334155' }}>Auto-Renew ({renewalFrequency})</Text>
                                    <TouchableOpacity
                                        onPress={() => setAutoRenew(!autoRenew)}
                                        style={[s.customSwitch, autoRenew ? { backgroundColor: '#0D1B3E', borderColor: '#F5A623' } : s.customSwitchOff]}
                                    >
                                        <View style={[s.customSwitchThumb, autoRenew ? { transform: [{ translateX: 18 }], backgroundColor: '#F5A623' } : s.customSwitchThumbOff]} />
                                    </TouchableOpacity>
                                </View>

                                {/* Send as Gift */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#334155' }}>Send as a Gift</Text>
                                    <TouchableOpacity
                                        onPress={() => setIsGift(!isGift)}
                                        style={[s.customSwitch, isGift ? { backgroundColor: '#0D1B3E', borderColor: '#F5A623' } : s.customSwitchOff]}
                                    >
                                        <View style={[s.customSwitchThumb, isGift ? { transform: [{ translateX: 18 }], backgroundColor: '#F5A623' } : s.customSwitchThumbOff]} />
                                    </TouchableOpacity>
                                </View>

                                {isGift && (
                                    <View style={{ gap: 6 }}>
                                        <TextInput
                                            style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 10, height: 38, fontSize: 12 }}
                                            placeholder="Recipient Name"
                                            value={recipientName}
                                            onChangeText={setRecipientName}
                                        />
                                        <TextInput
                                            style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 10, height: 38, fontSize: 12 }}
                                            placeholder="Gift Message (optional)"
                                            value={giftNote}
                                            onChangeText={setGiftNote}
                                        />
                                    </View>
                                )}

                                {/* Save Beneficiary */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#334155' }}>Save Number as Beneficiary</Text>
                                    <TouchableOpacity
                                        onPress={() => setIsSaveBeneficiary(!isSaveBeneficiary)}
                                        style={[s.customSwitch, isSaveBeneficiary ? { backgroundColor: '#0D1B3E', borderColor: '#F5A623' } : s.customSwitchOff]}
                                    >
                                        <View style={[s.customSwitchThumb, isSaveBeneficiary ? { transform: [{ translateX: 18 }], backgroundColor: '#F5A623' } : s.customSwitchThumbOff]} />
                                    </TouchableOpacity>
                                </View>

                                {isSaveBeneficiary && (
                                    <TextInput
                                        style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 10, height: 38, fontSize: 12 }}
                                        placeholder="Nickname (e.g. Mom, Office)"
                                        value={beneficiaryNickname}
                                        onChangeText={setBeneficiaryNickname}
                                    />
                                )}

                                {/* Quick Data Balance Check USSD */}
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#64748B' }}>Check Data Balance (All Networks)</Text>
                                    <TouchableOpacity
                                        onPress={() => Linking.openURL(`tel:${encodeURIComponent('*323#')}`)}
                                        style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0D1B3E' }}>Dial *323#</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}
                    </Animated.View>
                </ScrollView>

                {/* ── STEP 4: FLAGSHIP STICKY 3D SPRING PAY BAR ── */}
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
                                {network && NETWORK_LOGOS[network] ? (
                                    <Image source={NETWORK_LOGOS[network]} style={{ width: 20, height: 20, borderRadius: 6 }} resizeMode="contain" />
                                ) : null}
                                <Text style={{ fontSize: 12, fontWeight: '900', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                                    {selectedPlan.name}{phoneNumber ? ` • ${phoneNumber}` : ''}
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
                                    ₦{Number(selectedPlan.price || 0).toLocaleString()}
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
                            onPress={handlePurchase}
                            disabled={!isPayReady}
                            activeOpacity={0.85}
                        >
                            {loadingPurchase ? (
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
                                    <Ionicons name={isPayReady ? 'flash' : 'cellular-outline'} size={16} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginRight: 6 }} />
                                    <Text style={[s.purchaseBtnText, !isPayReady && { color: '#475569' }]}>
                                        {selectedPlan ? `Confirm & Pay ₦${Number(selectedPlan.price || 0).toLocaleString()}` : 'Select a Data Plan'}
                                    </Text>
                                    <Ionicons name="arrow-forward-circle" size={18} color={isPayReady ? '#FDE047' : '#64748B'} style={{ marginLeft: 6 }} />
                                </LinearGradient>
                            )}
                        </TouchableOpacity>
                    </Animated.View>
                    </View>
                </Animated.View>
            </KeyboardAvoidingView>

            {/* ── PIXEL-EXACT GLIDING SPOTLIGHT CUTOUT + ANCHORED 3D FROSTED LIGHT-GLASS GUIDE (EXACT DASHBOARD STYLE!) ── */}
            {showTour && DATA_TOUR_STEPS[Math.min(tourStep, DATA_TOUR_STEPS.length - 1)] && (() => {
                const safeStep = Math.min(tourStep, DATA_TOUR_STEPS.length - 1);
                const totalSteps = DATA_TOUR_STEPS.length;
                const activeInfo = DATA_TOUR_STEPS[safeStep];
                const progressPct = `${Math.round(((safeStep + 1) / totalSteps) * 100)}%`;

                // 🛡️ 100% UNBREAKABLE VIEWPORT POSITIONING (Mirrors Dashboard Guide!):
                // - Header step (wallet) anchors right below the Wallet Pill (never off top!)
                // - Scrolled steps (network, phone, plans, extras) ALWAYS dock safely from the BOTTOM inside top-level Modal
                //   so text, Back & Next buttons NEVER fly off top or get covered by the Bottom Tab Bar!
                // - Pay step anchors cleanly directly ABOVE the glowing Confirm & Pay button with downward arrow!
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

                // Point the frosted glass arrow DEAD-CENTER horizontally at the exact highlighted element!
                const arrowLeft = Math.max(24, Math.min(cardW - 42, Math.round(targetCenterX - cardLeft - 9)));

                return (
                    <Modal
                        visible={showTour}
                        transparent
                        animationType="none"
                        statusBarTranslucent
                        onRequestClose={closeTour}
                    >
                        <View
                            pointerEvents="box-none"
                            style={{
                                flex: 1,
                                position: 'relative',
                            }}
                        >
                            {/* 4-Pane Soft Airy Frosted Cutout Scrim (Keeps the Exact Target 100% Crystal Clear & Bright!) */}
                            {spotRect && (
                                <>
                                    <View
                                        pointerEvents="auto"
                                        style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            right: 0,
                                            height: Math.max(0, spotRect.y),
                                            backgroundColor: 'rgba(15, 23, 42, 0.34)',
                                        }}
                                    />
                                    <View
                                        pointerEvents="auto"
                                        style={{
                                            position: 'absolute',
                                            top: spotRect.y + spotRect.height,
                                            left: 0,
                                            right: 0,
                                            bottom: 0,
                                            backgroundColor: 'rgba(15, 23, 42, 0.34)',
                                        }}
                                    />
                                    <View
                                        pointerEvents="auto"
                                        style={{
                                            position: 'absolute',
                                            top: spotRect.y,
                                            left: 0,
                                            width: Math.max(0, spotRect.x),
                                            height: spotRect.height,
                                            backgroundColor: 'rgba(15, 23, 42, 0.34)',
                                        }}
                                    />
                                    <View
                                        pointerEvents="auto"
                                        style={{
                                            position: 'absolute',
                                            top: spotRect.y,
                                            left: spotRect.x + spotRect.width,
                                            right: 0,
                                            height: spotRect.height,
                                            backgroundColor: 'rgba(15, 23, 42, 0.34)',
                                        }}
                                    />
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
                                    {/* Expanding Animated Radar Halo Ring */}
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

                                    {/* 4 Precision 3D Glowing Corner L-Brackets */}
                                    <View style={{ position: 'absolute', top: -3, left: -3, width: 16, height: 16, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderTopLeftRadius: 8 }} />
                                    <View style={{ position: 'absolute', top: -3, right: -3, width: 16, height: 16, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderTopRightRadius: 8 }} />
                                    <View style={{ position: 'absolute', bottom: -3, left: -3, width: 16, height: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderBottomLeftRadius: 8 }} />
                                    <View style={{ position: 'absolute', bottom: -3, right: -3, width: 16, height: 16, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderBottomRightRadius: 8 }} />

                                    {/* Floating Live Micro-Pill Locked onto Target Edge */}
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

                            {/* ANCHORED LUMINOUS 3D FROSTED LIGHT-GLASS CARD (RIGHT NEXT TO THE EXACT TARGET!) */}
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
                                {/* Animated Bouncing Upward Frosted-Glass Pointer Arrow (Points DEAD-CENTER at Target Above!) */}
                                {showUpArrow && (
                                    <Animated.View
                                        style={{
                                            marginLeft: arrowLeft,
                                            marginBottom: -8,
                                            zIndex: 4,
                                            transform: [{ translateY: arrowBounce }],
                                        }}
                                    >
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

                                {/* Crystal-Clear Luminous 3D Frosted Light Glass Card (ZERO Dark Background!) */}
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
                                    {/* One-Shot Specular Glass Glint Beam Sweep on Every Step! */}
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

                                    {/* Soft Pastel Glass Aura Orbs */}
                                    <View
                                        pointerEvents="none"
                                        style={{
                                            position: 'absolute',
                                            top: -28,
                                            right: -24,
                                            width: 112,
                                            height: 112,
                                            borderRadius: 56,
                                            backgroundColor: activeInfo.accentColor + '16',
                                        }}
                                    />
                                    <View
                                        pointerEvents="none"
                                        style={{
                                            position: 'absolute',
                                            bottom: -34,
                                            left: -20,
                                            width: 100,
                                            height: 100,
                                            borderRadius: 50,
                                            backgroundColor: 'rgba(245, 166, 35, 0.13)',
                                        }}
                                    />

                                    {/* Smooth Progress Track */}
                                    <View style={{ height: 4.5, borderRadius: 4, backgroundColor: 'rgba(13, 27, 62, 0.08)', marginBottom: 12, overflow: 'hidden' }}>
                                        <LinearGradient
                                            colors={activeInfo.accent}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 0 }}
                                            style={{ width: progressPct as any, height: '100%', borderRadius: 4 }}
                                        />
                                    </View>

                                    {/* Header Row: 3D Sculpted Icon Medallion + Step Pill + Skip */}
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
                                                    <View
                                                        style={{
                                                            backgroundColor: activeInfo.accentColor + '18',
                                                            borderWidth: 1,
                                                            borderColor: activeInfo.accentColor + '38',
                                                            paddingHorizontal: 7,
                                                            paddingVertical: 2,
                                                            borderRadius: 8,
                                                        }}
                                                    >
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
                                            style={{
                                                backgroundColor: 'rgba(13, 27, 62, 0.06)',
                                                borderWidth: 1,
                                                borderColor: 'rgba(13, 27, 62, 0.1)',
                                                paddingHorizontal: 10,
                                                paddingVertical: 5,
                                                borderRadius: 12,
                                                marginLeft: 6,
                                            }}
                                        >
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569' }}>Skip</Text>
                                        </TouchableOpacity>
                                    </View>

                                    {/* Crisp Readable Description */}
                                    <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 19, fontWeight: '500', marginBottom: 14 }}>
                                        {activeInfo.desc}
                                    </Text>

                                    {/* Clickable Step Dots + 3D Frosted Glass Navigation Buttons */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                                            {DATA_TOUR_STEPS.map((stItem, idx) => {
                                                const isDotActive = safeStep === idx;
                                                return (
                                                    <TouchableOpacity
                                                        key={stItem.key}
                                                        onPress={() => setTourStep(idx)}
                                                        hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                                                        style={{
                                                            width: isDotActive ? 18 : 6,
                                                            height: 6,
                                                            borderRadius: 3,
                                                            backgroundColor: isDotActive ? activeInfo.accentColor : 'rgba(13, 27, 62, 0.16)',
                                                        }}
                                                    />
                                                );
                                            })}
                                        </View>

                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                            {safeStep > 0 && (
                                                <TouchableOpacity
                                                    onPress={() => setTourStep((st) => Math.max(0, st - 1))}
                                                    activeOpacity={0.82}
                                                    style={{
                                                        paddingHorizontal: 12,
                                                        paddingVertical: 9,
                                                        borderRadius: 13,
                                                        backgroundColor: 'rgba(255, 255, 255, 0.9)',
                                                        borderWidth: 1,
                                                        borderBottomWidth: 3,
                                                        borderColor: '#CBD5E1',
                                                    }}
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
                                                style={{
                                                    borderRadius: 13,
                                                    overflow: 'hidden',
                                                    borderBottomWidth: 3,
                                                    borderBottomColor: '#B45309',
                                                    shadowColor: '#F5A623',
                                                    shadowOffset: { width: 0, height: 5 },
                                                    shadowOpacity: 0.34,
                                                    shadowRadius: 10,
                                                    elevation: 6,
                                                }}
                                            >
                                                <LinearGradient
                                                    colors={['#FCD34D', '#F5A623', '#D97706']}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={{
                                                        paddingHorizontal: 15,
                                                        paddingVertical: 9,
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        gap: 5,
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0A1633' }}>
                                                        {safeStep < totalSteps - 1 ? 'Next' : 'Start Buying'}
                                                    </Text>
                                                    <Ionicons
                                                        name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'}
                                                        size={14}
                                                        color="#0A1633"
                                                    />
                                                </LinearGradient>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </LinearGradient>

                                {/* Animated Bouncing Downward Frosted-Glass Pointer Arrow (Points DEAD-CENTER at Pay Button Below!) */}
                                {showDownArrow && (
                                    <Animated.View
                                        style={{
                                            marginLeft: arrowLeft,
                                            marginTop: -8,
                                            zIndex: 4,
                                            transform: [{ translateY: arrowBounce }],
                                        }}
                                    >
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

            <TransactionConfirmationModal
                visible={showConfirmation}
                onClose={() => setShowConfirmation(false)}
                onConfirm={() => {
                    setShowConfirmation(false);
                    setTimeout(() => setShowSecurityModal(true), 500);
                }}
                title="Confirm Data Purchase"
                network={network}
                details={[
                    { label: 'Transaction Type', value: isGift ? 'Data Gift 🎁' : 'Data Bundle' },
                    { label: 'Network', value: NETWORKS_DATA.find(n => n.id === network)?.name || network },
                    { label: 'Phone Number', value: phoneNumber },
                    { label: 'Data Plan', value: selectedPlan?.name || '-' },
                    { label: 'Validity', value: selectedPlan?.validity || '-' },
                    ...(autoRenew ? [{ label: 'Auto-Renew', value: `Active (${renewalFrequency.toUpperCase()})` }] : []),
                    ...(isGift ? [{ label: 'Gifting To', value: recipientName ? `${recipientName} (${phoneNumber})` : phoneNumber }] : []),
                    ...(isGift && giftNote ? [{ label: 'Gift Message', value: giftNote }] : []),
                    ...(isSaveBeneficiary ? [{ label: 'Save Beneficiary', value: beneficiaryNickname ? `Yes (${beneficiaryNickname})` : 'Yes' }] : []),
                    { label: 'Original Price', value: `₦${selectedPlan?.price?.toLocaleString() || '0'}`, isAmount: true },
                    { label: 'Total To Pay', value: `₦${selectedPlan?.price?.toLocaleString() || '0'}`, isTotal: true },
                ]}
            />

            <SecurityModal
                visible={showSecurityModal}
                onClose={() => setShowSecurityModal(false)}
                onSuccess={() => {
                    setShowSecurityModal(false);
                    setTimeout(() => processTransaction(), 500);
                }}
                title="Authorize Purchase"
                description={selectedPlan ? `Confirm purchase of ${selectedPlan.name} for ${phoneNumber} @ ₦${selectedPlan.price}` : 'Enter PIN'}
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

            {PlanTypeModal()}
            {ContactModal()}
        </View>
    );

    function ContactModal() {
        const filteredBeneficiaries = beneficiaries.filter(b => {
            const query = (contactSearch || '').toLowerCase();
            return (b.name || '').toLowerCase().includes(query) || (b.phone || '').includes(query);
        });

        const filteredDeviceContacts = (deviceContacts || []).filter((c: any) => {
            const query = (contactSearch || '').toLowerCase();
            return (c.name || '').toLowerCase().includes(query) || (c.phone || '').includes(query);
        });

        const handleSelectRecipient = (phoneVal: string, nameVal?: string, netVal?: string) => {
            const cleaned = cleanNigerianPhone(phoneVal);
            if (cleaned) {
                setPhoneNumber(cleaned);
                if (netVal && NETWORKS_DATA.some(n => n.id === netVal)) {
                    setNetwork(netVal);
                } else {
                    detectNetwork(cleaned);
                }
                if (nameVal) setRecipientName(nameVal);
                setPurchaseMode('others');
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                setShowContactModal(false);
            }
        };

        return (
            <Modal
                animationType="slide"
                transparent={true}
                visible={showContactModal}
                onRequestClose={() => setShowContactModal(false)}
                statusBarTranslucent={true}
            >
                <KeyboardAvoidingView 
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    style={{ flex: 1, justifyContent: 'flex-end' }}
                    pointerEvents="box-none"
                >
                    {/* Sibling Backdrop - pressing outside closes, but never intercepts inputs inside sheet */}
                    <Pressable 
                        style={StyleSheet.absoluteFillObject}
                        onPress={() => setShowContactModal(false)}
                    >
                        <View style={{ flex: 1, backgroundColor: 'rgba(13, 27, 62, 0.65)' }} />
                    </Pressable>

                    {/* Modern Bottom Sheet Container */}
                    <View 
                        style={{
                            backgroundColor: '#ffffff',
                            borderTopLeftRadius: 32,
                            borderTopRightRadius: 32,
                            paddingHorizontal: 20,
                            paddingTop: 12,
                            paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 24) : 20,
                            height: '88%',
                            maxHeight: '94%',
                            width: '100%',
                            maxWidth: 620,
                            alignSelf: 'center',
                            shadowColor: '#000',
                            shadowOffset: { width: 0, height: -6 },
                            shadowOpacity: 0.15,
                            shadowRadius: 16,
                            elevation: 20,
                        }}
                    >
                        {/* Top Grab Handle */}
                        <View style={{ alignItems: 'center', paddingVertical: 4, marginBottom: 8 }}>
                            <View style={{ width: 44, height: 5, borderRadius: 2.5, backgroundColor: '#cbd5e1' }} />
                        </View>

                        {/* Modal Header */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                                <View style={{
                                    width: 40,
                                    height: 40,
                                    borderRadius: 20,
                                    backgroundColor: '#eff6ff',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    marginRight: 10,
                                }}>
                                    <Ionicons 
                                        name={contactModalTab === 'add' ? "person-add" : "people"} 
                                        size={20} 
                                        color="#0056D2" 
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 17, fontWeight: '800', color: '#0d1b3e' }}>
                                        {contactModalTab === 'add' ? 'Add Data Beneficiary' : 'Beneficiaries & Contacts'}
                                    </Text>
                                    <Text style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }} numberOfLines={1}>
                                        {contactModalTab === 'add' ? 'Save contact for instant 1-tap top-ups' : 'Pick a saved recipient or phone contact'}
                                    </Text>
                                </View>
                            </View>

                            <TouchableOpacity 
                                onPress={() => setShowContactModal(false)}
                                style={{
                                    width: 34,
                                    height: 34,
                                    borderRadius: 17,
                                    backgroundColor: '#f1f5f9',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Ionicons name="close" size={20} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        {/* Modern Segmented Tab Pills */}
                        <View style={{
                            flexDirection: 'row',
                            backgroundColor: '#f1f5f9',
                            borderRadius: 14,
                            padding: 4,
                            marginBottom: 12,
                            gap: 4,
                        }}>
                            <TouchableOpacity
                                style={{
                                    flex: 1,
                                    paddingVertical: 9,
                                    borderRadius: 10,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: contactModalTab === 'beneficiaries' ? '#ffffff' : 'transparent',
                                    shadowColor: contactModalTab === 'beneficiaries' ? '#000' : 'transparent',
                                    shadowOpacity: contactModalTab === 'beneficiaries' ? 0.08 : 0,
                                    shadowRadius: 4,
                                    elevation: contactModalTab === 'beneficiaries' ? 2 : 0,
                                    flexDirection: 'row',
                                }}
                                onPress={() => {
                                    Haptics.selectionAsync();
                                    setContactModalTab('beneficiaries');
                                }}
                                activeOpacity={0.8}
                            >
                                <Ionicons 
                                    name="bookmark" 
                                    size={13} 
                                    color={contactModalTab === 'beneficiaries' ? '#0056D2' : '#64748b'} 
                                    style={{ marginRight: 4 }} 
                                />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: contactModalTab === 'beneficiaries' ? '#0056D2' : '#64748b' }}>
                                    Saved ({beneficiaries.length})
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={{
                                    flex: 1,
                                    paddingVertical: 9,
                                    borderRadius: 10,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: contactModalTab === 'add' ? '#ffffff' : 'transparent',
                                    shadowColor: contactModalTab === 'add' ? '#000' : 'transparent',
                                    shadowOpacity: contactModalTab === 'add' ? 0.08 : 0,
                                    shadowRadius: 4,
                                    elevation: contactModalTab === 'add' ? 2 : 0,
                                    flexDirection: 'row',
                                }}
                                onPress={() => {
                                    Haptics.selectionAsync();
                                    setContactModalTab('add');
                                    if (phoneNumber && !newBenPhone) {
                                        setNewBenPhone(phoneNumber);
                                    }
                                    if (network && !newBenNetwork) {
                                        setNewBenNetwork(network);
                                    }
                                }}
                                activeOpacity={0.8}
                            >
                                <Ionicons 
                                    name="add-circle" 
                                    size={13} 
                                    color={contactModalTab === 'add' ? '#0056D2' : '#64748b'} 
                                    style={{ marginRight: 4 }} 
                                />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: contactModalTab === 'add' ? '#0056D2' : '#64748b' }}>
                                    + Add New
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={{
                                    flex: 1,
                                    paddingVertical: 9,
                                    borderRadius: 10,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: contactModalTab === 'phonebook' ? '#ffffff' : 'transparent',
                                    shadowColor: contactModalTab === 'phonebook' ? '#000' : 'transparent',
                                    shadowOpacity: contactModalTab === 'phonebook' ? 0.08 : 0,
                                    shadowRadius: 4,
                                    elevation: contactModalTab === 'phonebook' ? 2 : 0,
                                    flexDirection: 'row',
                                }}
                                onPress={() => {
                                    Haptics.selectionAsync();
                                    setContactModalTab('phonebook');
                                    if (deviceContacts.length === 0) {
                                        loadDeviceContacts(false);
                                    }
                                }}
                                activeOpacity={0.8}
                            >
                                <Ionicons 
                                    name="call" 
                                    size={13} 
                                    color={contactModalTab === 'phonebook' ? '#0056D2' : '#64748b'} 
                                    style={{ marginRight: 4 }} 
                                />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: contactModalTab === 'phonebook' ? '#0056D2' : '#64748b' }}>
                                    Phonebook
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {/* Search Bar for Saved & Phonebook Tabs */}
                        {contactModalTab !== 'add' && (
                            <View style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: '#f8fafc',
                                borderWidth: 1.5,
                                borderColor: '#e2e8f0',
                                borderRadius: 14,
                                paddingHorizontal: 12,
                                height: 42,
                                marginBottom: 12,
                            }}>
                                <Ionicons name="search" size={17} color="#94a3b8" />
                                <TextInput
                                    style={{ flex: 1, marginLeft: 8, fontSize: 13.5, color: '#0f172a' }}
                                    placeholder={contactModalTab === 'beneficiaries' ? "Search saved beneficiaries..." : "Search phone contacts..."}
                                    placeholderTextColor="#94a3b8"
                                    value={contactSearch}
                                    onChangeText={setContactSearch}
                                    autoCapitalize="none"
                                />
                                {contactSearch.length > 0 && (
                                    <TouchableOpacity onPress={() => setContactSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                        <Ionicons name="close-circle" size={18} color="#94a3b8" />
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}

                        {/* TAB 1: SAVED BENEFICIARIES */}
                        {contactModalTab === 'beneficiaries' && (
                            filteredBeneficiaries.length === 0 ? (
                                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 20 }}>
                                    <View style={{
                                        width: 72,
                                        height: 72,
                                        borderRadius: 36,
                                        backgroundColor: '#eff6ff',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        marginBottom: 14,
                                    }}>
                                        <Ionicons name="people-outline" size={36} color="#0056D2" />
                                    </View>
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#0f172a', textAlign: 'center' }}>
                                        {contactSearch ? 'No matching beneficiaries found' : 'No saved beneficiaries yet'}
                                    </Text>
                                    <Text style={{ fontSize: 12.5, color: '#64748b', textAlign: 'center', marginTop: 6, lineHeight: 18, marginBottom: 20 }}>
                                        {contactSearch 
                                            ? 'Try searching with another name or phone number.'
                                            : 'Save your family, friends, and office numbers to top up data instantly with 1 tap.'}
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => {
                                            setContactSearch('');
                                            setContactModalTab('add');
                                        }}
                                        style={{
                                            backgroundColor: '#0d1b3e',
                                            paddingHorizontal: 22,
                                            paddingVertical: 12,
                                            borderRadius: 14,
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            shadowColor: '#0d1b3e',
                                            shadowOffset: { width: 0, height: 3 },
                                            shadowOpacity: 0.2,
                                            shadowRadius: 6,
                                            elevation: 3,
                                        }}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="add" size={18} color="#ffffff" style={{ marginRight: 6 }} />
                                        <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13.5 }}>Add New Beneficiary</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <FlatList
                                    data={filteredBeneficiaries}
                                    keyExtractor={(item, index) => item.id ? String(item.id) : `ben-${index}`}
                                    keyboardShouldPersistTaps="handled"
                                    showsVerticalScrollIndicator={false}
                                    contentContainerStyle={{ paddingBottom: 16 }}
                                    renderItem={({ item }) => {
                                        const benNet = item.network || getCarrierForPhone(item.phone)?.id;
                                        const netColor = benNet === 'mtn' ? '#f5a623' : benNet === 'airtel' ? '#ef4444' : benNet === 'glo' ? '#16a34a' : benNet === '9mobile' ? '#10b981' : '#0056D2';
                                        return (
                                            <View
                                                style={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    paddingVertical: 10,
                                                    paddingHorizontal: 12,
                                                    borderRadius: 16,
                                                    backgroundColor: '#ffffff',
                                                    borderWidth: 1.2,
                                                    borderColor: '#f1f5f9',
                                                    marginBottom: 8,
                                                }}
                                            >
                                                {/* Avatar */}
                                                <View style={{
                                                    width: 44,
                                                    height: 44,
                                                    borderRadius: 22,
                                                    backgroundColor: '#eff6ff',
                                                    justifyContent: 'center',
                                                    alignItems: 'center',
                                                    marginRight: 12,
                                                    borderWidth: 2,
                                                    borderColor: netColor,
                                                }}>
                                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#0d1b3e' }}>
                                                        {(item.name || 'B').charAt(0).toUpperCase()}
                                                    </Text>
                                                </View>

                                                {/* Info */}
                                                <TouchableOpacity 
                                                    style={{ flex: 1, marginRight: 8 }}
                                                    onPress={() => handleSelectRecipient(item.phone, item.name, item.network)}
                                                    activeOpacity={0.7}
                                                >
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#0f172a' }}>{item.name || 'Beneficiary'}</Text>
                                                        {benNet && (
                                                            <View style={{ backgroundColor: `${netColor}18`, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 }}>
                                                                <Text style={{ fontSize: 9, fontWeight: '900', color: netColor }}>{benNet.toUpperCase()}</Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={{ fontSize: 12, color: '#64748b', marginTop: 2, fontWeight: '600' }}>
                                                        {item.phone.length >= 4 
                                                            ? `${item.phone.slice(0, 4)} ${item.phone.slice(4, 7)} ${item.phone.slice(7)}` 
                                                            : item.phone}
                                                    </Text>
                                                </TouchableOpacity>

                                                {/* Use Button */}
                                                <TouchableOpacity
                                                    onPress={() => handleSelectRecipient(item.phone, item.name, item.network)}
                                                    style={{
                                                        backgroundColor: '#0d1b3e',
                                                        paddingHorizontal: 14,
                                                        paddingVertical: 7,
                                                        borderRadius: 10,
                                                        marginRight: 6,
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                    }}
                                                    activeOpacity={0.8}
                                                >
                                                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#ffffff', marginRight: 2 }}>Use</Text>
                                                    <Ionicons name="arrow-forward" size={11} color="#ffffff" />
                                                </TouchableOpacity>

                                                {/* Delete Button */}
                                                <TouchableOpacity 
                                                    onPress={() => handleDeleteBeneficiary(item)}
                                                    style={{
                                                        width: 32,
                                                        height: 32,
                                                        borderRadius: 8,
                                                        backgroundColor: '#fef2f2',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                    }}
                                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                                >
                                                    <Ionicons name="trash-outline" size={15} color="#ef4444" />
                                                </TouchableOpacity>
                                            </View>
                                        );
                                    }}
                                />
                            )
                        )}

                        {/* TAB 2: ADD NEW BENEFICIARY */}
                        {contactModalTab === 'add' && (
                            <ScrollView 
                                keyboardShouldPersistTaps="handled" 
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ paddingBottom: 24 }}
                            >
                                <View style={{ paddingTop: 4 }}>
                                    {/* Name Input */}
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0d1b3e', marginBottom: 6 }}>
                                        Beneficiary Name / Nickname
                                    </Text>
                                    <View style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        backgroundColor: '#f8fafc',
                                        borderWidth: 1.5,
                                        borderColor: '#e2e8f0',
                                        borderRadius: 14,
                                        paddingHorizontal: 12,
                                        height: 48,
                                        marginBottom: 14,
                                    }}>
                                        <Ionicons name="person-outline" size={18} color="#94a3b8" style={{ marginRight: 8 }} />
                                        <TextInput
                                            style={{ flex: 1, fontSize: 14, color: '#0f172a', fontWeight: '600' }}
                                            placeholder="e.g. Mom MTN, Office Line, Home WiFi"
                                            placeholderTextColor="#94a3b8"
                                            value={newBenName}
                                            onChangeText={setNewBenName}
                                        />
                                    </View>

                                    {/* Phone Number Input */}
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0d1b3e', marginBottom: 6 }}>
                                        Phone Number (11 Digits)
                                    </Text>
                                    <View style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        backgroundColor: '#f8fafc',
                                        borderWidth: 1.5,
                                        borderColor: '#e2e8f0',
                                        borderRadius: 14,
                                        paddingHorizontal: 12,
                                        marginBottom: 8,
                                        height: 48,
                                    }}>
                                        <Ionicons name="call-outline" size={18} color="#94a3b8" style={{ marginRight: 8 }} />
                                        <TextInput
                                            style={{ flex: 1, fontSize: 14, color: '#0f172a', fontWeight: '700', letterSpacing: 0.5 }}
                                            placeholder="0803 123 4567"
                                            placeholderTextColor="#94a3b8"
                                            keyboardType="phone-pad"
                                            value={newBenPhone}
                                            onChangeText={(t) => {
                                                const cleaned = cleanNigerianPhone(t);
                                                setNewBenPhone(cleaned);
                                                const carrier = getCarrierForPhone(cleaned);
                                                if (carrier) setNewBenNetwork(carrier.id);
                                            }}
                                        />
                                        <TouchableOpacity
                                            onPress={async () => {
                                                try {
                                                    let clip = '';
                                                    try { clip = await Clipboard.getStringAsync(); } catch (_) {}
                                                    if (!clip && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
                                                        try { clip = await navigator.clipboard.readText(); } catch (_) {}
                                                    }
                                                    if (clip) {
                                                        const clean = cleanNigerianPhone(clip);
                                                        setNewBenPhone(clean);
                                                        const carrier = getCarrierForPhone(clean);
                                                        if (carrier) setNewBenNetwork(carrier.id);
                                                    }
                                                } catch {}
                                            }}
                                            style={{
                                                paddingHorizontal: 10,
                                                paddingVertical: 5,
                                                backgroundColor: '#eff6ff',
                                                borderRadius: 8,
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <Ionicons name="clipboard-outline" size={13} color="#0056D2" style={{ marginRight: 3 }} />
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#0056D2' }}>Paste</Text>
                                        </TouchableOpacity>
                                    </View>

                                    {/* Auto Carrier Detection Indicator */}
                                    {newBenPhone.length >= 4 && (
                                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14, paddingHorizontal: 4 }}>
                                            {(() => {
                                                const detected = getCarrierForPhone(newBenPhone);
                                                if (detected) {
                                                    return (
                                                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                                            <Ionicons name="checkmark-circle" size={14} color="#16a34a" style={{ marginRight: 4 }} />
                                                            <Text style={{ fontSize: 11, color: '#16a34a', fontWeight: '700' }}>
                                                                Detected: {detected.name} Network
                                                            </Text>
                                                        </View>
                                                    );
                                                }
                                                return null;
                                            })()}
                                        </View>
                                    )}

                                    {/* Mobile Network Selector */}
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0d1b3e', marginBottom: 8, marginTop: 4 }}>
                                        Mobile Network
                                    </Text>
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
                                        {networksData.map((net) => {
                                            const isSelected = newBenNetwork === net.id;
                                            return (
                                                <TouchableOpacity
                                                    key={net.id}
                                                    onPress={() => {
                                                        Haptics.selectionAsync();
                                                        setNewBenNetwork(net.id);
                                                    }}
                                                    style={{
                                                        paddingHorizontal: 14,
                                                        paddingVertical: 9,
                                                        borderRadius: 14,
                                                        borderWidth: 1.5,
                                                        borderColor: isSelected ? '#0d1b3e' : '#e2e8f0',
                                                        backgroundColor: isSelected ? '#0d1b3e' : '#ffffff',
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                    }}
                                                    activeOpacity={0.8}
                                                >
                                                    <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: net.color || '#cbd5e1', marginRight: 7 }} />
                                                    <Text style={{ fontSize: 12.5, fontWeight: isSelected ? '800' : '600', color: isSelected ? '#ffffff' : '#334155' }}>
                                                        {net.name}
                                                    </Text>
                                                    {isSelected && (
                                                        <Ionicons name="checkmark" size={13} color="#ffffff" style={{ marginLeft: 5 }} />
                                                    )}
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>

                                    {/* Save Button */}
                                    <TouchableOpacity
                                        onPress={() => handleSaveNewBeneficiary(newBenName, newBenPhone, newBenNetwork)}
                                        disabled={savingBen}
                                        style={{
                                            backgroundColor: '#0d1b3e',
                                            paddingVertical: 14,
                                            borderRadius: 16,
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            shadowColor: '#0d1b3e',
                                            shadowOffset: { width: 0, height: 4 },
                                            shadowOpacity: 0.25,
                                            shadowRadius: 8,
                                            elevation: 4,
                                        }}
                                        activeOpacity={0.85}
                                    >
                                        {savingBen ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                                <Ionicons name="checkmark-circle" size={18} color="#f5a623" style={{ marginRight: 8 }} />
                                                <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 14.5 }}>
                                                    Save Beneficiary
                                                </Text>
                                            </View>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        )}

                        {/* TAB 3: PHONE CONTACTS */}
                        {contactModalTab === 'phonebook' && (
                            loadingDeviceContacts ? (
                                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 }}>
                                    <ActivityIndicator size="large" color="#0056D2" />
                                    <Text style={{ fontSize: 13, color: '#64748b', marginTop: 12, fontWeight: '600' }}>Reading device contacts...</Text>
                                </View>
                            ) : contactsPermissionGranted === false ? (
                                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 20 }}>
                                    <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: '#fef3c7', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                                        <Ionicons name="lock-closed" size={32} color="#d97706" />
                                    </View>
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#0f172a', textAlign: 'center' }}>
                                        Contacts Access Needed
                                    </Text>
                                    <Text style={{ fontSize: 12.5, color: '#64748b', textAlign: 'center', marginTop: 6, lineHeight: 18, marginBottom: 20 }}>
                                        Grant permission to quickly pick and recharge any number from your phonebook.
                                    </Text>
                                    <TouchableOpacity
                                        style={{ backgroundColor: '#0056D2', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14 }}
                                        onPress={() => loadDeviceContacts(true)}
                                        activeOpacity={0.8}
                                    >
                                        <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13.5 }}>Grant Permission</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : filteredDeviceContacts.length === 0 ? (
                                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 }}>
                                    <Ionicons name="call-outline" size={44} color="#cbd5e1" />
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#64748b', marginTop: 10 }}>
                                        {contactSearch ? 'No matching phone contacts' : 'No contacts found on device'}
                                    </Text>
                                    <TouchableOpacity 
                                        style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: '#eff6ff', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 }}
                                        onPress={() => loadDeviceContacts(true)}
                                    >
                                        <Ionicons name="refresh" size={15} color="#0056D2" style={{ marginRight: 6 }} />
                                        <Text style={{ color: '#0056D2', fontWeight: '800', fontSize: 12.5 }}>Reload Contacts</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <FlatList
                                    data={filteredDeviceContacts}
                                    keyExtractor={(item) => item.id}
                                    keyboardShouldPersistTaps="handled"
                                    showsVerticalScrollIndicator={false}
                                    contentContainerStyle={{ paddingBottom: 20 }}
                                    renderItem={({ item }) => (
                                        <TouchableOpacity
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                paddingVertical: 11,
                                                paddingHorizontal: 12,
                                                borderRadius: 14,
                                                backgroundColor: '#ffffff',
                                                borderBottomWidth: 1,
                                                borderBottomColor: '#f1f5f9',
                                            }}
                                            onPress={() => handleSelectRecipient(item.phone, item.name)}
                                            activeOpacity={0.7}
                                        >
                                            <View style={{
                                                width: 40,
                                                height: 40,
                                                borderRadius: 20,
                                                backgroundColor: '#f1f5f9',
                                                justifyContent: 'center',
                                                alignItems: 'center',
                                                marginRight: 12,
                                            }}>
                                                <Text style={{ fontSize: 15, fontWeight: '800', color: '#475569' }}>
                                                    {(item.name || 'C').charAt(0).toUpperCase()}
                                                </Text>
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#0f172a' }}>{item.name}</Text>
                                                <Text style={{ fontSize: 12, color: '#64748b', marginTop: 2, fontWeight: '500' }}>{item.phone}</Text>
                                            </View>
                                            <View style={{ backgroundColor: '#eff6ff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#0056D2' }}>Select</Text>
                                            </View>
                                        </TouchableOpacity>
                                    )}
                                />
                            )
                        )}
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        );
    }

    function PlanTypeModal() {
        // Dynamically get available types from current loaded plans & DB plan_type
        const availableTypes = new Set<string>();
        plans.forEach(p => {
             const dbType = p.plan_type ? String(p.plan_type).trim().toUpperCase() : '';
             if (dbType) {
                 availableTypes.add(dbType);
             }
             const n = (p.originalName || p.name).toUpperCase();
             if (n.includes('SME')) availableTypes.add('SME');
             else if (n.includes('CG') || n.includes('CORPORATE')) availableTypes.add('CG');
             else if (n.includes('DIRECT') || n.includes('GIFTING')) availableTypes.add('DIRECT');
             else if (n.includes('AWOOF')) availableTypes.add('AWOOF');
             else if (n.includes('MEGA')) availableTypes.add('MEGA');
        });

        if (availableTypes.size === 0) {
            availableTypes.add('SME');
            availableTypes.add('CG');
            availableTypes.add('GIFTING');
        }

        const typeMap: Record<string, { name: string; desc: string }> = {
             'SME': { name: 'SME Data', desc: 'Small and Medium Enterprise plans' },
             'CG': { name: 'Corporate Gifting (CG)', desc: 'Corporate Gifting data plans' },
             'DIRECT': { name: 'Direct Data', desc: 'Direct network gifting plans' },
             'GIFTING': { name: 'Gifting Data', desc: 'Direct network gifting plans' },
             'AWOOF': { name: 'Awoof Data', desc: 'Special promo Awoof plans' },
             'MEGA': { name: 'Mega Plans', desc: 'Large volume data plans' },
             'STANDARD': { name: 'Standard Data', desc: 'Regular network data plans' },
        };

        const planTypes = [
            { id: 'All', name: 'All Plan Types', desc: 'Show all available data plans' },
            ...Array.from(availableTypes).map(t => ({
                id: t,
                name: typeMap[t]?.name || `${t} Data Plans`,
                desc: typeMap[t]?.desc || `Custom ${t} network data plans`
            }))
        ];

        return (
            <Modal
                animationType="fade"
                transparent={true}
                visible={showPlanTypeModal}
                onRequestClose={() => setShowPlanTypeModal(false)}
            >
                <TouchableOpacity 
                    style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 }}
                    activeOpacity={1}
                    onPress={() => setShowPlanTypeModal(false)}
                >
                    <View style={s.modalContent} onStartShouldSetResponder={() => true}>
                        <View style={s.modalHeader}>
                            <Text style={s.modalTitle}>Select Plan Type</Text>
                            <TouchableOpacity onPress={() => setShowPlanTypeModal(false)}>
                                <Ionicons name="close-circle" size={26} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>
                        
                        {planTypes.map((type, idx) => (
                            <TouchableOpacity
                                key={type.id}
                                style={[s.planTypeOption, idx < planTypes.length - 1 && { borderBottomWidth: 1, borderBottomColor: '#f1f5f9' }]}
                                onPress={() => {
                                    setPlanTypeFilter(type.id);
                                    setShowPlanTypeModal(false);
                                }}
                            >
                                <View style={{ flex: 1 }}>
                                    <Text style={[s.planTypeOptionName, planTypeFilter === type.id && { color: '#0d1b3e', fontWeight: '800' }]}>{type.name}</Text>
                                    <Text style={s.planTypeOptionDesc}>{type.desc}</Text>
                                </View>
                                {planTypeFilter === type.id && (
                                    <Ionicons name="checkmark-circle" size={24} color="#16a34a" />
                                )}
                            </TouchableOpacity>
                        ))}
                    </View>
                </TouchableOpacity>
            </Modal>
        );
    }

    

    
}

export default function DataScreen() {
    return (
        <ScreenErrorBoundary screenName="Buy Data">
            <DataScreenContent />
        </ScreenErrorBoundary>
    );
}

const s = StyleSheet.create({
  pageWrapper: {
    flex: 1,
    backgroundColor: '#f4f6fb',
  },
  webPageContainer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 920,
  },
  headerContainer: {
    paddingBottom: 16,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingHorizontal: 16,
    width: '100%',
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  balanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 166, 35, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.25)',
  },
  headerBalance: {
    color: '#f5a623',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  scrollContainer: {
    paddingBottom: 140,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0d1b3e',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  networksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    width: '100%',
  },
  networkCard: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '23.5%',
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0a1633',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
    position: 'relative',
  },
  networkCardSelected: {
    borderWidth: 2,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 7,
    transform: [{ translateY: -2 }],
  },
  networkLogoWrapper: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  networkLogo: {
    width: '80%',
    height: '80%',
  },
  networkName: {
    fontSize: 8.5,
    fontWeight: '700',
    marginTop: 2,
    color: '#64748b',
  },
  networkNameSelected: {
    color: '#0d1b3e',
    fontWeight: '800',
  },
  checkBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    borderRadius: 6,
    padding: 1,
  },
  inputBoxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0a1633',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1.5,
    width: '100%',
  },
  inputBoxFocused: {
    borderColor: '#0d1b3e',
  },
  inputBoxLogoWrapper: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#edf2f7',
  },
  inputBoxLogo: {
    width: '100%',
    height: '100%',
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#0d1b3e',
  },
  beneficiaryBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#eff6ff',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
  },
  clearBtn: {
    padding: 4,
  },
  filterPill: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  filterPillActive: {
    backgroundColor: '#0d1b3e',
    borderColor: '#0d1b3e',
  },
  filterPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#ffffff',
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 8,
  },
  segmentBtnActive: {
    backgroundColor: '#0d1b3e',
    shadowColor: '#0a1633',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1.5,
  },
  segmentText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748b',
  },
  segmentTextActive: {
    color: '#ffffff',
  },
  plansListContainer: {
    width: '100%',
    marginTop: 8,
  },
  planListCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    marginBottom: 10,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    overflow: 'hidden',
  },
  planListCardSelected: {
    borderColor: '#f5a623',
    borderWidth: 2,
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  planListCardGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  planVolumeBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
  },
  planVolumeBadgeSelected: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderColor: 'rgba(255,255,255,0.3)',
  },
  planVolumeValue: {
    fontSize: 14,
    fontWeight: '900',
    color: '#0f172a',
    lineHeight: 16,
  },
  planVolumeUnit: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#64748b',
    textTransform: 'uppercase',
  },
  planDetailsMid: {
    flex: 1,
    justifyContent: 'center',
    marginRight: 8,
  },
  planListName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
    flexShrink: 1,
  },
  planListNameSelected: {
    color: '#ffffff',
  },
  planListValidityContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  planListValidity: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
  },
  planListValiditySelected: {
    color: '#fde047',
  },
  tinyBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tinyBadgeText: {
    color: '#ffffff',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  planRightSide: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 70,
  },
  planListPrice: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0f172a',
    marginBottom: 2,
  },
  planListPriceSelected: {
    color: '#f5a623',
  },
  quickRepeatCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1.5,
    borderColor: '#fed7aa',
    shadowColor: '#f97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  quickRepeatLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 12,
  },
  quickRepeatIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff7ed',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  quickRepeatTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  quickRepeatDesc: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  bottomButtonWrapper: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    width: '100%',
  },
  purchaseBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0d1b3e',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
    overflow: 'hidden',
  },
  purchaseBtnGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  purchaseBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // USSD Codes styles
  ussdContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginBottom: 16,
    overflow: 'hidden',
    width: '100%',
  },
  ussdHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fffdf9',
  },
  ussdHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#78350f',
  },
  ussdContent: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#fef3c7',
    backgroundColor: '#ffffff',
  },
  ussdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  ussdNetName: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  ussdSubText: {
    fontSize: 10,
    color: '#64748b',
    marginTop: 2,
  },
  ussdActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  ussdActionText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0d1b3e',
    marginLeft: 3,
  },

  // Estimator styles
  estimatorContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginBottom: 16,
    overflow: 'hidden',
    width: '100%',
  },
  estimatorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#f8fafc',
  },
  estimatorHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1e3a8a',
  },
  estimatorContent: {
    padding: 16,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  estimatorIntro: {
    fontSize: 11,
    color: '#64748b',
    marginBottom: 12,
  },
  estimatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  estimatorLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  estimatorSubLabel: {
    fontSize: 9.5,
    color: '#64748b',
    marginTop: 1,
  },
  counterGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
    borderRadius: 10,
    padding: 2,
  },
  counterBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  counterValue: {
    paddingHorizontal: 10,
    fontSize: 12,
    fontWeight: '800',
    color: '#0d1b3e',
    textAlign: 'center',
    minWidth: 32,
  },
  estimatorResultsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  resultBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultVal: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0d1b3e',
  },
  resultLbl: {
    fontSize: 9,
    color: '#64748b',
    marginTop: 2,
  },
  recommendBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
  },
  recommendBtnText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },

  // Recommendation Banner styles
  recommendationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
  },
  recommendationBannerText: {
    color: '#78350f',
    fontSize: 11,
    fontWeight: '600',
  },
  recommendationBannerClose: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  recommendationBannerCloseText: {
    color: '#b45309',
    fontSize: 10,
    fontWeight: '800',
  },

  // Options switch styles
  optionsContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginTop: 16,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  optionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  optionDesc: {
    fontSize: 10.5,
    color: '#64748b',
    marginTop: 2,
  },
  customSwitch: {
    width: 44,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: 'center',
  },
  customSwitchOn: {
    backgroundColor: '#0d1b3e',
  },
  customSwitchOff: {
    backgroundColor: '#cbd5e1',
  },
  customSwitchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  customSwitchThumbOn: {
    alignSelf: 'flex-end',
  },
  customSwitchThumbOff: {
    alignSelf: 'flex-start',
  },
  giftInputContainer: {
    marginTop: 12,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    justifyContent: 'center',
  },
  giftInput: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0d1b3e',
  },
  capabilityBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  capabilityText: {
    fontSize: 6,
    fontWeight: '900',
    color: '#64748b',
    textTransform: 'uppercase',
  },
  giftRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  giftBeneficiaryBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#eff6ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  efficiencyContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginTop: 16,
    width: '100%',
  },
  efficiencyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  efficiencyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  efficiencyText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#0d1b3e',
  },
  efficiencyRatingBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 3,
  },
  efficiencyRatingText: {
    fontSize: 8.5,
    fontWeight: '800',
  },
  rolloverContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginTop: 16,
    marginBottom: 16,
    overflow: 'hidden',
    width: '100%',
  },
  rolloverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f0fdf4',
  },
  rolloverHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#166534',
  },
  rolloverContent: {
    padding: 16,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#dcfce7',
  },
  rolloverText: {
    fontSize: 10.5,
    color: '#475569',
    lineHeight: 14,
  },
  rolloverTipItem: {
    flexDirection: 'row',
    marginTop: 6,
    paddingLeft: 4,
  },
  rolloverBullet: {
    fontSize: 10.5,
    color: '#16a34a',
    marginRight: 6,
  },
  rolloverTipText: {
    fontSize: 10.5,
    color: '#475569',
    flex: 1,
  },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 50,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    shadowColor: '#0a1633',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
    width: '100%',
  },
  dropdownBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0d1b3e',
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    width: '100%',
    maxWidth: 450,
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0d1b3e',
  },
  planTypeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  planTypeOptionName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 2,
  },
  planTypeOptionDesc: {
    fontSize: 11,
    color: '#94a3b8',
  },
});
