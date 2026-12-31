import React, { useEffect, useState, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    BackHandler,
    StyleSheet,
    Platform,
    ActivityIndicator,
    ScrollView,
    Image,
    Animated,
    Easing,
} from 'react-native';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Defs, LinearGradient as SvgLinearGradient, Stop, Circle, Rect, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { trackGooglePurchaseConversion } from '../services/googleAds';
import { ReceiptData, formatMoniepointDate, shareReceiptFile } from '../services/receiptGenerator';
import ReceiptExportModal from '../components/ReceiptExportModal';
import { ratingService } from '../services/ratingService';
import AppRatingModal from '../components/AppRatingModal';

function resolveServiceVisuals(rawType: string, rawDesc: string): {
    title: string;
    subtitle: string;
    leftIcon: keyof typeof Ionicons.glyphMap;
    rightIcon: keyof typeof Ionicons.glyphMap;
    rightColor: string;
} {
    const t = String(rawType || '').toLowerCase();
    const d = String(rawDesc || '').toLowerCase();

    if (t.includes('data') || d.includes('data')) {
        return { title: 'Data Bundle', subtitle: 'Internet Data Purchase', leftIcon: 'layers', rightIcon: 'wifi', rightColor: '#6366F1' };
    }
    if (t.includes('airtime') || d.includes('airtime')) {
        return { title: 'Airtime Top-Up', subtitle: 'Instant Mobile Recharge', leftIcon: 'phone-portrait', rightIcon: 'call', rightColor: '#10B981' };
    }
    if (t.includes('electric') || d.includes('electric') || d.includes('meter')) {
        return { title: 'Electricity Bill', subtitle: 'Utility Token & Settlement', leftIcon: 'flash', rightIcon: 'bulb', rightColor: '#D97706' };
    }
    if (t.includes('tv') || t.includes('cable') || d.includes('dstv') || d.includes('gotv')) {
        return { title: 'Cable TV', subtitle: 'Instant Subscription Renewal', leftIcon: 'tv', rightIcon: 'play-circle', rightColor: '#0284C7' };
    }
    if (t.includes('transfer') || t.includes('p2p') || d.includes('transfer')) {
        return { title: 'Fund Transfer', subtitle: 'Instant Bank / Wallet Settlement', leftIcon: 'business', rightIcon: 'paper-plane', rightColor: '#2563EB' };
    }
    if (t.includes('nin') || t.includes('bvn')) {
        return { title: t.includes('bvn') ? 'BVN Service' : 'NIN Service', subtitle: 'Identity Verification Complete', leftIcon: 'finger-print', rightIcon: 'shield-checkmark', rightColor: '#059669' };
    }
    if (t.includes('cac') || t.includes('tin')) {
        return { title: t.includes('tin') ? 'TIN Registration' : 'CAC Service', subtitle: 'Official Corporate Filing', leftIcon: 'document-text', rightIcon: 'ribbon', rightColor: '#15803D' };
    }
    if (t.includes('edu') || d.includes('jamb') || d.includes('waec') || d.includes('neco')) {
        return { title: 'Education PIN', subtitle: 'Examination e-PIN Delivery', leftIcon: 'school', rightIcon: 'key', rightColor: '#7C3AED' };
    }
    if (t.includes('esim') || t.includes('sim')) {
        return { title: t.includes('esim') ? 'eSIM Purchase' : 'SIM Card Order', subtitle: 'Mobile Line Activation', leftIcon: 'globe', rightIcon: 'cellular', rightColor: '#0EA5E9' };
    }
    return {
        title: rawType ? String(rawType) : 'Digital Service',
        subtitle: 'Instant Delivery Completed',
        leftIcon: 'layers',
        rightIcon: 'checkmark-done-circle',
        rightColor: '#16A34A',
    };
}

// 14-piece real bursting 24K Gold Brass ribbons & colorful confetti particles
const BRASS_CONFETTI = [
    { id: 'r1', dx: -82, dy: -22, rot: '-38deg', w: 22, h: 8, color: '#F59E0B', kind: 'ribbon' },
    { id: 'r2', dx: -64, dy: -46, rot: '42deg', w: 16, h: 6, color: '#2563EB', kind: 'ribbon' },
    { id: 'r3', dx: -92, dy: 14, rot: '26deg', w: 24, h: 8, color: '#FBBF24', kind: 'ribbon' },
    { id: 'r4', dx: -52, dy: 30, rot: '-22deg', w: 9, h: 9, color: '#D97706', kind: 'dot' },
    { id: 'r5', dx: -74, dy: -2, rot: '55deg', w: 7, h: 7, color: '#FDE047', kind: 'dot' },
    { id: 'r6', dx: 80, dy: -26, rot: '35deg', w: 20, h: 8, color: '#F59E0B', kind: 'ribbon' },
    { id: 'r7', dx: 92, dy: 10, rot: '-42deg', w: 24, h: 8, color: '#D97706', kind: 'ribbon' },
    { id: 'r8', dx: 62, dy: -44, rot: '-28deg', w: 14, h: 6, color: '#10B981', kind: 'ribbon' },
    { id: 'r9', dx: 68, dy: 28, rot: '18deg', w: 8, h: 8, color: '#3B82F6', kind: 'dot' },
    { id: 'r10', dx: 54, dy: -8, rot: '48deg', w: 7, h: 7, color: '#FDE047', kind: 'dot' },
    { id: 'r11', dx: -34, dy: -54, rot: '-18deg', w: 12, h: 5, color: '#FDE047', kind: 'ribbon' },
    { id: 'r12', dx: 36, dy: -52, rot: '22deg', w: 12, h: 5, color: '#F59E0B', kind: 'ribbon' },
    { id: 'r13', dx: -102, dy: -36, rot: '15deg', w: 6, h: 6, color: '#16A34A', kind: 'dot' },
    { id: 'r14', dx: 102, dy: -34, rot: '-15deg', w: 6, h: 6, color: '#EF4444', kind: 'dot' },
];

// Authentic 4-color Google Play Store SVG logo
function GooglePlayColorIcon() {
    return (
        <Svg width={28} height={28} viewBox="0 0 24 24">
            <Path d="M3.6 2.3C3.2 2.7 3 3.3 3 4.1v15.8c0 .8.2 1.4.6 1.8l.1.1 9-9v-.2l-9-9-.1.1z" fill="#00A0FF" />
            <Path d="M15.7 15.8l-3-3v-.2l3-3 .1.1 3.6 2c1 .6 1 1.5 0 2.1l-3.6 2-.1 0z" fill="#FFC107" />
            <Path d="M15.8 15.7L12.7 12.6 3.6 21.7c.4.4 1.1.5 1.9 0l10.3-6z" fill="#FF3D00" />
            <Path d="M15.8 8.3L5.5 2.3c-.8-.5-1.5-.4-1.9 0l9.1 9.1 3.1-3.1z" fill="#00E676" />
        </Svg>
    );
}

// Realistic folded-corner White + Red PDF document SVG icon
function PdfDocumentBadgeIcon() {
    return (
        <Svg width={26} height={30} viewBox="0 0 28 32">
            <Path d="M4 2h13l7 7v19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
            <Path d="M17 2v6a1 1 0 0 0 1 1h6z" fill="#E2E8F0" />
            <Rect x="1" y="16" width="26" height="10" rx="2.5" fill="#DC2626" />
            <SvgText x="14" y="23.5" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="900">PDF</SvgText>
        </Svg>
    );
}

// 3D Scalloped Emerald Seal SVG matching the exact ABUMAFHAL SUB mockup
function ScallopedEmeraldSeal() {
    return (
        <Svg width={84} height={84} viewBox="0 0 100 100">
            <Defs>
                <SvgLinearGradient id="sealBg" x1="0.15" y1="0" x2="0.85" y2="1">
                    <Stop offset="0" stopColor="#4ADE80" />
                    <Stop offset="0.48" stopColor="#16A34A" />
                    <Stop offset="1" stopColor="#15803D" />
                </SvgLinearGradient>
                <SvgLinearGradient id="sealGloss" x1="0.5" y1="0" x2="0.5" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.42" />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </SvgLinearGradient>
            </Defs>
            {/* Outer 8-lobe scalloped emerald rosette */}
            <Path
                d="M50 6 C57 6 61 11 68 12 C75 13 80 17 83 24 C86 30 85 37 89 43 C93 49 93 56 89 62 C85 68 86 75 83 81 C80 88 74 91 67 91 C60 91 56 96 50 96 C44 96 40 91 33 91 C26 91 20 88 17 81 C14 75 15 68 11 62 C7 56 7 49 11 43 C15 37 14 30 17 24 C20 17 25 13 32 12 C39 11 43 6 50 6 Z"
                fill="url(#sealBg)"
                stroke="#BBF7D0"
                strokeWidth="2.5"
            />
            {/* Top 3D specular gloss */}
            <Circle cx="50" cy="36" r="24" fill="url(#sealGloss)" />
            {/* Bold white checkmark */}
            <Path
                d="M32 52 L44.5 64.5 L69 38.5"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </Svg>
    );
}

export default function SuccessScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const params = useLocalSearchParams();
    const { amount, type, id, reference, description, providerName, customerName, customerPhone, packageName, accountNumber, token, units } = params;

    const [exportModalVisible, setExportModalVisible] = useState(false);
    const [sharingNow, setSharingNow] = useState(false);
    const [completedAt] = useState(() => new Date());

    // 3D Spring, Bursting Brass Confetti & Floating Animations
    const badgeScale = useRef(new Animated.Value(0.3)).current;
    const badgeFloat = useRef(new Animated.Value(0)).current;
    const burstAnim = useRef(new Animated.Value(0)).current;
    const confettiDrift = useRef(new Animated.Value(0)).current;
    const contentFade = useRef(new Animated.Value(0)).current;
    const contentSlide = useRef(new Animated.Value(16)).current;

    useEffect(() => {
        const numericAmount = amount ? Number(String(amount).replace(/[^0-9.-]+/g, '')) : 0;
        trackGooglePurchaseConversion(String(id || reference || ''), numericAmount);
        ratingService.recordSuccessfulAction(String(type || 'Payment Service'));

        if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }

        const useNative = Platform.OS !== 'web';
        Animated.parallel([
            Animated.spring(badgeScale, { toValue: 1, friction: 5.2, tension: 88, useNativeDriver: useNative }),
            Animated.spring(burstAnim, { toValue: 1, friction: 5.8, tension: 55, useNativeDriver: useNative }),
            Animated.timing(contentFade, { toValue: 1, duration: 360, useNativeDriver: useNative }),
            Animated.spring(contentSlide, { toValue: 0, friction: 7, tension: 68, useNativeDriver: useNative }),
        ]).start();

        if (Platform.OS !== 'web') {
            const floatLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(badgeFloat, { toValue: -5, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                    Animated.timing(badgeFloat, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                ])
            );
            const driftLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(confettiDrift, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                    Animated.timing(confettiDrift, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                ])
            );
            floatLoop.start();
            driftLoop.start();
            return () => {
                floatLoop.stop();
                driftLoop.stop();
            };
        }
    }, [amount, id, reference, type, badgeScale, badgeFloat, burstAnim, confettiDrift, contentFade, contentSlide]);

    // Prevent hardware back from returning to the payment form
    useEffect(() => {
        const backAction = () => {
            router.replace('/(app)/dashboard');
            return true;
        };
        const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
        return () => backHandler.remove();
    }, [router]);

    const rawAmountStr = String(amount || '0');
    const numericAmt = parseFloat(rawAmountStr.replace(/[^0-9.]/g, '')) || 0;
    const formattedAmount = rawAmountStr.includes('₦')
        ? rawAmountStr
        : `₦${numericAmt.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

    const refValue = String(reference || id || `AMSUB-${Date.now().toString().slice(-10)}`);
    const visuals = resolveServiceVisuals(String(type || ''), String(description || ''));

    const receiptPayload: ReceiptData = {
        reference: refValue,
        type: String(type || 'Payment Service'),
        description: String(description || `${type || 'Service'} Completed Successfully`),
        amount: numericAmt || rawAmountStr,
        status: 'SUCCESSFUL',
        date: completedAt,
        paymentMethod: 'Wallet Balance',
        providerName: providerName ? String(providerName) : undefined,
        customerName: customerName ? String(customerName) : undefined,
        customerPhone: customerPhone ? String(customerPhone) : undefined,
        packageName: packageName ? String(packageName) : undefined,
        accountNumber: accountNumber ? String(accountNumber) : undefined,
        token: token ? String(token) : undefined,
        units: units ? String(units) : undefined,
    };

    const handleDirectShare = async () => {
        if (sharingNow) return;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        if (Platform.OS === 'web') {
            setExportModalVisible(true);
            return;
        }
        try {
            setSharingNow(true);
            await shareReceiptFile(receiptPayload, 'pdf');
        } finally {
            setSharingNow(false);
        }
    };

    return (
        <View style={s.root}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* ── 1. ROYAL MIDNIGHT NAVY HEADER WITH SWEEPING 24K GOLD WAVE ── */}
            <LinearGradient
                colors={['#041036', '#081D59', '#0B246B']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[s.topHeader, { paddingTop: Math.max(insets.top + 8, 22) }]}
            >
                <View style={s.navRow}>
                    <TouchableOpacity
                        onPress={() => router.replace('/(app)/dashboard')}
                        style={s.navGlassBtn}
                        activeOpacity={0.8}
                    >
                        <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
                    </TouchableOpacity>

                    <View style={s.brandCenter}>
                        <Image
                            source={require('../assets/images/abumafhal_sub_3d.png')}
                            style={{ width: 188, height: 46 }}
                            resizeMode="contain"
                        />
                        <View style={s.digitalRow}>
                            <View style={s.goldDash} />
                            <Text style={s.digitalTxt}>DIGITAL SERVICES</Text>
                            <View style={s.goldDash} />
                        </View>
                    </View>

                    <TouchableOpacity
                        onPress={handleDirectShare}
                        style={s.navGlassBtn}
                        activeOpacity={0.8}
                    >
                        {sharingNow ? (
                            <ActivityIndicator size="small" color="#FCD34D" />
                        ) : (
                            <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                        )}
                    </TouchableOpacity>
                </View>

                {/* Sweeping Gold & White Curve Transition */}
                <Svg
                    viewBox="0 0 390 42"
                    preserveAspectRatio="none"
                    style={s.headerWaveSvg}
                >
                    <Defs>
                        <SvgLinearGradient id="goldWave" x1="0" y1="0" x2="1" y2="0">
                            <Stop offset="0" stopColor="#D97706" />
                            <Stop offset="0.5" stopColor="#FEF08A" />
                            <Stop offset="1" stopColor="#F59E0B" />
                        </SvgLinearGradient>
                    </Defs>
                    <Path
                        d="M0,12 Q95,-4 195,18 Q295,38 390,4 L390,42 L0,42 Z"
                        fill="url(#goldWave)"
                    />
                    <Path
                        d="M0,24 Q100,2 200,22 Q300,40 390,14 L390,42 L0,42 Z"
                        fill="#FFFFFF"
                    />
                </Svg>
            </LinearGradient>

            {/* ── 2. BRIGHT PEARL LUXURY BODY ── */}
            <ScrollView
                style={s.scroll}
                contentContainerStyle={[s.scrollContent, { paddingBottom: Math.max(insets.bottom + 42, 52) }]}
                showsVerticalScrollIndicator={false}
                bounces={false}
            >
                {/* 3D Scalloped Emerald Seal on 24K Gold Pedestal + Real Bursting Brass Confetti */}
                <View style={s.heroStage}>
                    {/* Real Bursting 24K Gold Brass Ribbons & Colorful Confetti */}
                    {BRASS_CONFETTI.map((p, idx) => {
                        const tx = burstAnim.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] });
                        const ty = burstAnim.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] });
                        const driftY = confettiDrift.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, idx % 2 === 0 ? -5 : 5],
                        });
                        const op = burstAnim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 0.95] });
                        const sc = burstAnim.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.2, 1.15, 1] });
                        return (
                            <Animated.View
                                key={p.id}
                                pointerEvents="none"
                                style={{
                                    position: 'absolute',
                                    width: p.w,
                                    height: p.h,
                                    borderRadius: p.kind === 'dot' ? p.w / 2 : 4,
                                    backgroundColor: p.color,
                                    opacity: op,
                                    shadowColor: p.color,
                                    shadowOffset: { width: 0, height: 2 },
                                    shadowOpacity: 0.4,
                                    shadowRadius: 4,
                                    transform: [
                                        { translateX: tx },
                                        { translateY: Animated.add(ty, driftY) },
                                        { scale: sc },
                                        { rotate: p.rot },
                                    ],
                                }}
                            />
                        );
                    })}

                    {/* Soft Radial Emerald Glow Halo */}
                    <View pointerEvents="none" style={s.heroGlowRing} />

                    {/* Floating 3D Scalloped Emerald Checkmark Seal */}
                    <Animated.View style={{ transform: [{ scale: badgeScale }, { translateY: badgeFloat }], zIndex: 3 }}>
                        <ScallopedEmeraldSeal />
                    </Animated.View>

                    {/* 24K Gold 3D Pedestal Ring */}
                    <LinearGradient
                        colors={['#FEF08A', '#F5B82E', '#B45309']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={s.goldPedestalOuter}
                    >
                        <View style={s.goldPedestalInner} />
                    </LinearGradient>
                </View>

                <Animated.View style={{ opacity: contentFade, transform: [{ translateY: contentSlide }], width: '100%' }}>
                    {/* Two-Tone Title */}
                    <View style={s.titleRow}>
                        <Text style={s.titleNavy}>Payment </Text>
                        <View>
                            <Text style={s.titleGold}>Successful!</Text>
                            <LinearGradient colors={['#F59E0B', '#D97706']} style={s.titleGoldUnderline} />
                        </View>
                    </View>

                    {/* Verified Ledger Subtitle */}
                    <View style={s.subRow}>
                        <Ionicons name="shield-checkmark" size={16} color="#16A34A" style={{ marginTop: 1 }} />
                        <Text style={s.subtitle}>
                            Your transaction was completed and recorded securely on{' '}
                            <Text style={s.subtitleBold}>ABU MAFHAL SUB.</Text>
                        </Text>
                    </View>

                    {/* Gold-Bordered Cream Service Banner Card */}
                    <LinearGradient
                        colors={['#FFFFFF', '#FFFBEB']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={s.serviceCard}
                    >
                        <LinearGradient colors={['#06143D', '#102A71']} style={s.serviceLeftSq}>
                            <Ionicons name={visuals.leftIcon} size={22} color="#FFFFFF" />
                        </LinearGradient>
                        <View style={s.serviceGoldSep} />
                        <View style={{ flex: 1 }}>
                            <Text style={s.serviceTitle} numberOfLines={1}>{visuals.title}</Text>
                            <Text style={s.serviceSub} numberOfLines={1}>
                                {providerName ? String(providerName) : visuals.subtitle}
                            </Text>
                        </View>
                        <View style={s.serviceRightIcon}>
                            <Ionicons name={visuals.rightIcon} size={26} color={visuals.rightColor} />
                        </View>
                    </LinearGradient>

                    {/* Crisp Floating White Details Card */}
                    <View style={s.detailsCard}>
                        {/* Amount Paid Row */}
                        <View style={s.detailRow}>
                            <View style={s.detailLeft}>
                                <View style={s.detailIconPill}>
                                    <Ionicons name="wallet-outline" size={15} color="#071A52" />
                                </View>
                                <Text style={s.detailLbl}>Amount Paid</Text>
                            </View>
                            <LinearGradient
                                colors={['#FEF3C7', '#FDE047', '#F5B82E']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={s.amountGoldPill}
                            >
                                <Text style={s.amountGoldTxt}>{formattedAmount}</Text>
                            </LinearGradient>
                        </View>

                        {/* Phone Number Row (when available) */}
                        {customerPhone ? (
                            <View style={s.detailRow}>
                                <View style={s.detailLeft}>
                                    <View style={s.detailIconPill}>
                                        <Ionicons name="call-outline" size={15} color="#071A52" />
                                    </View>
                                    <Text style={s.detailLbl}>Phone Number</Text>
                                </View>
                                <Text style={s.detailVal}>{String(customerPhone)}</Text>
                            </View>
                        ) : null}

                        {/* Plan / Package Row (when available) */}
                        {packageName ? (
                            <View style={s.detailRow}>
                                <View style={s.detailLeft}>
                                    <View style={s.detailIconPill}>
                                        <Ionicons name="layers-outline" size={15} color="#071A52" />
                                    </View>
                                    <Text style={s.detailLbl}>Plan</Text>
                                </View>
                                <Text style={s.detailVal} numberOfLines={1}>{String(packageName)}</Text>
                            </View>
                        ) : null}

                        {/* Reference ID Row */}
                        <View style={s.detailRow}>
                            <View style={s.detailLeft}>
                                <View style={s.detailIconPill}>
                                    <Ionicons name="receipt-outline" size={15} color="#071A52" />
                                </View>
                                <Text style={s.detailLbl}>Reference ID</Text>
                            </View>
                            <Text style={s.detailMonoVal} numberOfLines={1}>{refValue}</Text>
                        </View>

                        {/* Date & Time Row */}
                        <View style={s.detailRow}>
                            <View style={s.detailLeft}>
                                <View style={s.detailIconPill}>
                                    <Ionicons name="calendar-outline" size={15} color="#071A52" />
                                </View>
                                <Text style={s.detailLbl}>Date &amp; Time</Text>
                            </View>
                            <Text style={s.detailVal}>{formatMoniepointDate(completedAt)}</Text>
                        </View>

                        {/* Status Row */}
                        <View style={[s.detailRow, { borderBottomWidth: 0, paddingBottom: 2 }]}>
                            <View style={s.detailLeft}>
                                <View style={s.detailIconPill}>
                                    <Ionicons name="shield-checkmark-outline" size={15} color="#071A52" />
                                </View>
                                <Text style={s.detailLbl}>Status</Text>
                            </View>
                            <View style={s.statusGreenPill}>
                                <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                                <Text style={s.statusGreenTxt}>Successful</Text>
                            </View>
                        </View>
                    </View>

                    {/* Primary Navy & 24K Gold Download Receipt Capsule */}
                    <TouchableOpacity
                        onPress={() => setExportModalVisible(true)}
                        activeOpacity={0.88}
                        style={s.primaryCtaOuter}
                    >
                        <LinearGradient
                            colors={['#041238', '#0C2569', '#041238']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={s.primaryCtaGrad}
                        >
                            <Ionicons name="download-outline" size={20} color="#FCD34D" />
                            <Text style={s.primaryCtaTxt}>Download Receipt (PDF / PNG)</Text>
                            <PdfDocumentBadgeIcon />
                        </LinearGradient>
                    </TouchableOpacity>

                    {/* 2-Column Pill Actions: View in History | Share Receipt */}
                    <View style={s.dualBtnRow}>
                        <TouchableOpacity
                            onPress={() => router.replace('/(app)/history')}
                            activeOpacity={0.82}
                            style={s.outlinePillBtn}
                        >
                            <Ionicons name="time-outline" size={16} color="#071A52" />
                            <Text style={s.outlinePillTxt}>View in History</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={handleDirectShare}
                            activeOpacity={0.82}
                            style={s.outlinePillBtn}
                        >
                            <Ionicons name="share-social-outline" size={16} color="#071A52" />
                            <Text style={s.outlinePillTxt}>Share Receipt</Text>
                        </TouchableOpacity>
                    </View>

                    {/* Google Play 5-Star Luxury Rating Card */}
                    <TouchableOpacity
                        onPress={() => ratingService.triggerPrompt({ force: true, actionName: String(type || 'Payment Service') })}
                        activeOpacity={0.88}
                        style={s.rateCardOuter}
                    >
                        <LinearGradient
                            colors={['#FFFFFF', '#FFFDF5']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={s.rateCardInner}
                        >
                            <View style={s.playIconBox}>
                                <GooglePlayColorIcon />
                            </View>
                            <View style={s.rateDivider} />
                            <View style={{ flex: 1 }}>
                                <Text style={s.rateTitle}>Loving the instant delivery?</Text>
                                <Text style={s.rateSub}>Rate ABU MAFHAL SUB on Google Play.</Text>
                                <View style={s.starsRow}>
                                    {[1, 2, 3, 4, 5].map((i) => (
                                        <Ionicons key={i} name="star" size={13} color="#F59E0B" />
                                    ))}
                                </View>
                            </View>
                            <LinearGradient colors={['#FDE047', '#F59E0B']} style={s.ratePillBtn}>
                                <Text style={s.ratePillTxt}>Rate 5★ →</Text>
                            </LinearGradient>
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>
            </ScrollView>

            {/* Bottom Decorative Royal Navy & Gold Curve Footer */}
            <View pointerEvents="none" style={s.bottomWaveWrap}>
                <Svg viewBox="0 0 390 28" preserveAspectRatio="none" style={{ width: '100%', height: 28 }}>
                    <Defs>
                        <SvgLinearGradient id="botGold" x1="0" y1="0" x2="1" y2="0">
                            <Stop offset="0" stopColor="#F59E0B" />
                            <Stop offset="0.5" stopColor="#FEF08A" />
                            <Stop offset="1" stopColor="#D97706" />
                        </SvgLinearGradient>
                    </Defs>
                    <Path d="M0,12 Q110,2 210,16 Q310,28 390,4 L390,28 L0,28 Z" fill="url(#botGold)" />
                    <Path d="M0,18 Q120,8 220,20 Q320,28 390,12 L390,28 L0,28 Z" fill="#061646" />
                </Svg>
            </View>

            {/* DUAL FORMAT RECEIPT EXPORT MODAL */}
            <ReceiptExportModal
                visible={exportModalVisible}
                onClose={() => setExportModalVisible(false)}
                receiptData={receiptPayload}
            />

            {/* IN-APP RATING MODAL */}
            <AppRatingModal />
        </View>
    );
}

const s = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    topHeader: {
        width: '100%',
        paddingBottom: 38,
        position: 'relative',
    },
    navRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        marginBottom: 4,
    },
    navGlassBtn: {
        width: 38,
        height: 38,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.10)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.22)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    brandCenter: {
        alignItems: 'center',
    },
    wordmarkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    wordmarkAbu: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 0.4,
    },
    wordmarkSubPill: {
        paddingHorizontal: 8,
        paddingVertical: 1,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#FEF08A',
    },
    wordmarkSubTxt: {
        color: '#041238',
        fontSize: 14.5,
        fontWeight: '900',
        fontStyle: 'italic',
    },
    digitalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        marginTop: 3,
    },
    goldDash: {
        width: 22,
        height: 1.5,
        backgroundColor: '#F5B82E',
    },
    digitalTxt: {
        color: '#E2E8F0',
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 2.2,
    },
    headerWaveSvg: {
        position: 'absolute',
        bottom: -1,
        left: 0,
        right: 0,
        width: '100%',
        height: 40,
    },
    scroll: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    scrollContent: {
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingTop: 4,
        maxWidth: 460,
        width: '100%',
        alignSelf: 'center',
    },
    heroStage: {
        width: '100%',
        height: 112,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        marginBottom: 2,
    },
    heroGlowRing: {
        position: 'absolute',
        width: 116,
        height: 116,
        borderRadius: 58,
        backgroundColor: 'rgba(34, 197, 94, 0.10)',
    },
    confettiRibbon: {
        position: 'absolute',
        width: 14,
        height: 6,
        borderRadius: 3,
    },
    confettiDot: {
        position: 'absolute',
        width: 6,
        height: 6,
        borderRadius: 3,
    },
    emeraldOrb: {
        width: 82,
        height: 82,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2.5,
        borderColor: '#BBF7D0',
        shadowColor: '#16A34A',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 14,
        elevation: 10,
        overflow: 'hidden',
    },
    emeraldInnerGloss: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '44%',
        backgroundColor: 'rgba(255,255,255,0.22)',
    },
    goldPedestalOuter: {
        width: 114,
        height: 22,
        borderRadius: 57,
        padding: 3.5,
        marginTop: -8,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#B45309',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.28,
        shadowRadius: 6,
        elevation: 4,
    },
    goldPedestalInner: {
        width: '100%',
        height: '100%',
        borderRadius: 50,
        backgroundColor: '#FFFBEB',
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'center',
        marginBottom: 8,
    },
    titleNavy: {
        fontSize: 25,
        fontWeight: '900',
        fontStyle: 'italic',
        color: '#071A52',
        letterSpacing: -0.3,
    },
    titleGold: {
        fontSize: 25,
        fontWeight: '900',
        fontStyle: 'italic',
        color: '#C78008',
        letterSpacing: -0.3,
    },
    titleGoldUnderline: {
        height: 2.5,
        borderRadius: 2,
        marginTop: 1,
    },
    subRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 14,
        marginBottom: 16,
    },
    subtitle: {
        fontSize: 12.5,
        color: '#334155',
        textAlign: 'center',
        lineHeight: 18,
        fontWeight: '600',
        flexShrink: 1,
    },
    subtitleBold: {
        color: '#071A52',
        fontWeight: '900',
    },
    serviceCard: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        borderRadius: 18,
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderWidth: 1.4,
        borderColor: '#F3C24C',
        marginBottom: 12,
        shadowColor: '#071A52',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3,
    },
    serviceLeftSq: {
        width: 44,
        height: 44,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
    },
    serviceGoldSep: {
        width: 1.5,
        height: 30,
        backgroundColor: 'rgba(245, 184, 46, 0.55)',
    },
    serviceTitle: {
        fontSize: 15,
        fontWeight: '900',
        color: '#071A52',
    },
    serviceSub: {
        fontSize: 11,
        fontWeight: '600',
        color: '#475569',
        marginTop: 1,
    },
    serviceRightIcon: {
        width: 42,
        height: 42,
        alignItems: 'center',
        justifyContent: 'center',
    },
    detailsCard: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 14,
        shadowColor: '#071A52',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.07,
        shadowRadius: 12,
        elevation: 4,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 8.5,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
        gap: 10,
    },
    detailLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
    },
    detailIconPill: {
        width: 28,
        height: 28,
        borderRadius: 8,
        backgroundColor: '#EBF1FA',
        alignItems: 'center',
        justifyContent: 'center',
    },
    detailLbl: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#1E293B',
    },
    amountGoldPill: {
        paddingHorizontal: 16,
        paddingVertical: 5,
        borderRadius: 999,
    },
    amountGoldTxt: {
        fontSize: 15,
        fontWeight: '900',
        color: '#071A52',
    },
    detailMonoVal: {
        fontSize: 12,
        fontWeight: '800',
        color: '#071A52',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        maxWidth: '54%',
        textAlign: 'right',
    },
    detailVal: {
        fontSize: 12,
        fontWeight: '800',
        color: '#071A52',
    },
    statusGreenPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#12A71E',
        paddingHorizontal: 12,
        paddingVertical: 4.5,
        borderRadius: 999,
    },
    statusGreenTxt: {
        color: '#FFFFFF',
        fontSize: 11.5,
        fontWeight: '900',
    },
    primaryCtaOuter: {
        width: '100%',
        borderRadius: 999,
        overflow: 'hidden',
        borderWidth: 2,
        borderColor: '#F5B82E',
        marginBottom: 10,
        shadowColor: '#041238',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
        elevation: 6,
    },
    primaryCtaGrad: {
        height: 50,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
    },
    primaryCtaTxt: {
        color: '#FFFFFF',
        fontSize: 13.5,
        fontWeight: '900',
        letterSpacing: 0.2,
    },
    pdfMiniBadge: {
        backgroundColor: '#DC2626',
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: '#FFFFFF',
    },
    pdfMiniTxt: {
        color: '#FFFFFF',
        fontSize: 9,
        fontWeight: '900',
    },
    dualBtnRow: {
        width: '100%',
        flexDirection: 'row',
        gap: 10,
        marginBottom: 14,
    },
    outlinePillBtn: {
        flex: 1,
        height: 44,
        borderRadius: 999,
        backgroundColor: '#F8FAFC',
        borderWidth: 1.2,
        borderColor: '#CBD5E1',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    outlinePillTxt: {
        color: '#071A52',
        fontSize: 12.5,
        fontWeight: '800',
    },
    rateCardOuter: {
        width: '100%',
        borderRadius: 18,
        overflow: 'hidden',
        borderWidth: 1.2,
        borderColor: '#F3C24C',
        shadowColor: '#071A52',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 3,
    },
    rateCardInner: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 11,
        paddingHorizontal: 12,
        gap: 10,
    },
    playIconBox: {
        width: 34,
        height: 34,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rateDivider: {
        width: 1,
        height: 34,
        backgroundColor: 'rgba(245, 184, 46, 0.45)',
    },
    rateTitle: {
        fontSize: 12.5,
        fontWeight: '900',
        color: '#071A52',
    },
    rateSub: {
        fontSize: 10,
        fontWeight: '600',
        color: '#475569',
        marginTop: 1,
    },
    starsRow: {
        flexDirection: 'row',
        gap: 2,
        marginTop: 4,
    },
    ratePillBtn: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
    },
    ratePillTxt: {
        color: '#071A52',
        fontSize: 11,
        fontWeight: '900',
    },
    bottomWaveWrap: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
    },
});
