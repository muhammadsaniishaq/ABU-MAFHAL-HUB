import React, { useEffect, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Animated,
    Easing,
    Dimensions,
    Image,
    Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const BRAND_LOGO = require('../assets/images/logo.png');

const { width: W } = Dimensions.get('window');

export type CardThemeId = 'emerald' | 'purple' | 'gold' | 'sky' | 'clean' | 'ramadan' | 'newyear';

export interface CardTheme {
    id: CardThemeId;
    name: string;
    colors: [string, string];
    textColor: string;
    subTextColor: string;
    accentColor: string;
}

export const CARD_THEMES: CardTheme[] = [
    {
        id: 'emerald',
        name: 'Emerald Mint',
        colors: ['#10B981', '#059669'],
        textColor: '#FFFFFF',
        subTextColor: 'rgba(255,255,255,0.82)',
        accentColor: 'rgba(255,255,255,0.16)',
    },
    {
        id: 'purple',
        name: 'Royal Purple',
        colors: ['#7C3AED', '#4C1D95'],
        textColor: '#FFFFFF',
        subTextColor: 'rgba(255,255,255,0.82)',
        accentColor: 'rgba(255,255,255,0.14)',
    },
    {
        id: 'gold',
        name: 'Progress Gold',
        colors: ['#FDE047', '#F59E0B'],
        textColor: '#1E293B',
        subTextColor: 'rgba(30,41,59,0.78)',
        accentColor: 'rgba(255,255,255,0.32)',
    },
    {
        id: 'sky',
        name: 'Sky Breeze',
        colors: ['#7DD3FC', '#0284C7'],
        textColor: '#FFFFFF',
        subTextColor: 'rgba(255,255,255,0.85)',
        accentColor: 'rgba(255,255,255,0.2)',
    },
    {
        id: 'clean',
        name: 'Pearl White',
        colors: ['#FFFFFF', '#F1F5F9'],
        textColor: '#0F172A',
        subTextColor: '#475569',
        accentColor: 'rgba(16, 185, 129, 0.10)',
    },
    {
        id: 'ramadan',
        name: '🌙 Eid & Ramadan',
        colors: ['#0F766E', '#065F46'],
        textColor: '#FEF3C7',
        subTextColor: 'rgba(254, 243, 199, 0.85)',
        accentColor: 'rgba(253, 224, 71, 0.20)',
    },
    {
        id: 'newyear',
        name: '🎆 New Year',
        colors: ['#4338CA', '#7C3AED'],
        textColor: '#FFFFFF',
        subTextColor: 'rgba(255, 255, 255, 0.85)',
        accentColor: 'rgba(253, 224, 71, 0.24)',
    },
];

interface Animated3DVirtualCardProps {
    cardNumber: string;
    cardHolder: string;
    expiry: string;
    cvv: string;
    currency: string;
    brand: string;
    balanceText: string;
    isFrozen?: boolean;
    showDetails: boolean;
    themeId: CardThemeId;
    onPress?: () => void;
}

export default function Animated3DVirtualCard({
    cardNumber,
    cardHolder,
    expiry,
    cvv,
    currency,
    brand,
    balanceText,
    isFrozen,
    showDetails,
    themeId,
    onPress,
}: Animated3DVirtualCardProps) {
    const theme = CARD_THEMES.find(t => t.id === themeId) || CARD_THEMES[0];
    const flipAnim = useRef(new Animated.Value(0)).current;
    const shimmerAnim = useRef(new Animated.Value(-1)).current;
    const floatAnim = useRef(new Animated.Value(0)).current;

    // 3D Flip when showDetails toggles
    useEffect(() => {
        Animated.spring(flipAnim, {
            toValue: showDetails ? 1 : 0,
            friction: 7,
            tension: 45,
            useNativeDriver: true,
        }).start();
    }, [showDetails, flipAnim]);

    // Subtle 3D gloss shimmer (native GPU only — keep web 60fps silky)
    useEffect(() => {
        if (Platform.OS === 'web') return;
        const shimmerLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(shimmerAnim, {
                    toValue: 1.5,
                    duration: 2800,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: true,
                }),
                Animated.delay(2500),
                Animated.timing(shimmerAnim, {
                    toValue: -1,
                    duration: 0,
                    useNativeDriver: true,
                }),
            ])
        );
        shimmerLoop.start();
        return () => {
            shimmerLoop.stop();
        };
    }, [shimmerAnim]);

    const tiltY = flipAnim.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: ['0deg', '12deg', '0deg'],
    });
    const tiltX = flipAnim.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: ['0deg', '-5deg', '0deg'],
    });
    const shimmerTranslate = shimmerAnim.interpolate({
        inputRange: [-1, 1.5],
        outputRange: [-W, W * 1.2],
    });

    return (
        <TouchableOpacity activeOpacity={0.92} onPress={onPress}>
            <Animated.View
                style={[
                    styles.cardShadowWrap,
                    {
                        transform: [
                            { perspective: 1000 },
                            { rotateY: tiltY },
                            { rotateX: tiltX },
                        ],
                    },
                ]}
            >
                <LinearGradient
                    colors={theme.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[
                        styles.cardContainer,
                        theme.id === 'clean' && { borderWidth: 1, borderColor: '#E2E8F0' },
                    ]}
                >
                    {/* Decorative 3D Geometric Rings */}
                    <View style={[styles.geoRingOuter, { borderColor: theme.accentColor }]} />
                    <View style={[styles.geoRingInner, { borderColor: theme.accentColor }]} />
                    <View style={[styles.geoSquircle, { backgroundColor: theme.accentColor }]} />

                    {/* Seasonal / Festive Decorations */}
                    {theme.id === 'ramadan' && (
                        <View pointerEvents="none" style={styles.festiveBadgeWrap}>
                            <Ionicons name="moon" size={26} color="#FDE047" style={{ opacity: 0.85 }} />
                            <Ionicons name="sparkles" size={16} color="#FDE68A" style={{ marginLeft: 4, marginTop: -8 }} />
                        </View>
                    )}
                    {theme.id === 'newyear' && (
                        <View pointerEvents="none" style={styles.festiveBadgeWrap}>
                            <Ionicons name="sparkles" size={26} color="#FDE047" style={{ opacity: 0.9 }} />
                            <Ionicons name="star" size={14} color="#FCD34D" style={{ marginLeft: 4, marginTop: -8 }} />
                        </View>
                    )}

                    {/* Animated Shimmer Gloss */}
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            styles.shimmerBar,
                            { transform: [{ translateX: shimmerTranslate }, { rotate: '22deg' }] },
                        ]}
                    />

                    {/* Top Row: Abu Mafhal Logo + Virtual Pill */}
                    <View style={styles.topRow}>
                        <View style={styles.brandRow}>
                            <View style={styles.logoFrame}>
                                <Image source={BRAND_LOGO} style={styles.logoImg} resizeMode="cover" />
                            </View>
                            <Text style={[styles.brandTitle, { color: theme.textColor }]}>
                                ABU MAFHAL
                            </Text>
                        </View>

                        <View style={[styles.virtualPill, { backgroundColor: theme.accentColor }]}>
                            <Text style={[styles.virtualPillText, { color: theme.textColor }]}>
                                {isFrozen ? 'FROZEN' : `VIRTUAL • ${currency}`}
                            </Text>
                        </View>
                    </View>

                    {/* Realistic Metallic EMV Chip + Contactless NFC */}
                    <View style={styles.chipRow}>
                        <LinearGradient
                            colors={['#FDE68A', '#D97706', '#FCD34D']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.emvChip}
                        >
                            <View style={styles.emvLineH} />
                            <View style={styles.emvLineV} />
                        </LinearGradient>
                        <Ionicons
                            name="wifi"
                            size={18}
                            color={theme.subTextColor}
                            style={{ transform: [{ rotate: '90deg' }], marginLeft: 8 }}
                        />
                    </View>

                    {/* Card Number */}
                    <Text style={[styles.cardNumber, { color: theme.textColor }]}>
                        {cardNumber}
                    </Text>

                    {/* Bottom Row: Holder, Expiry, CVV, Authentic Visa / Mastercard Logo */}
                    <View style={styles.bottomRow}>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.metaLabel, { color: theme.subTextColor }]}>CARD HOLDER</Text>
                            <Text style={[styles.metaValue, { color: theme.textColor }]} numberOfLines={1}>
                                {cardHolder}
                            </Text>
                        </View>

                        <View style={{ marginRight: 14 }}>
                            <Text style={[styles.metaLabel, { color: theme.subTextColor }]}>EXPIRES</Text>
                            <Text style={[styles.metaValue, { color: theme.textColor }]}>{expiry}</Text>
                        </View>

                        <View style={{ marginRight: 12 }}>
                            <Text style={[styles.metaLabel, { color: theme.subTextColor }]}>CVV</Text>
                            <Text style={[styles.metaValue, { color: theme.textColor }]}>{cvv}</Text>
                        </View>

                        {String(brand || '').toUpperCase().includes('MASTER') ? (
                            <View style={styles.mcWrap}>
                                <View style={styles.mcCircles}>
                                    <View style={[styles.mcCircle, { backgroundColor: '#EB001B' }]} />
                                    <View style={[styles.mcCircle, { backgroundColor: '#F79E1B', marginLeft: -10, opacity: 0.92 }]} />
                                </View>
                                <Text style={[styles.mcLabel, { color: theme.textColor }]}>mastercard</Text>
                            </View>
                        ) : (
                            <View style={styles.visaWrap}>
                                <Text style={[styles.visaText, { color: theme.id === 'clean' || theme.id === 'gold' ? '#1A1F71' : '#FFFFFF' }]}>
                                    VISA
                                </Text>
                            </View>
                        )}
                    </View>
                </LinearGradient>
            </Animated.View>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    cardShadowWrap: {
        width: '100%',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.16,
        shadowRadius: 20,
        elevation: 10,
    },
    cardContainer: {
        width: '100%',
        height: 206,
        borderRadius: 22,
        padding: 20,
        justifyContent: 'space-between',
        overflow: 'hidden',
    },
    geoRingOuter: {
        position: 'absolute',
        right: -45,
        top: -30,
        width: 190,
        height: 190,
        borderRadius: 95,
        borderWidth: 16,
    },
    geoRingInner: {
        position: 'absolute',
        right: -15,
        top: 0,
        width: 130,
        height: 130,
        borderRadius: 65,
        borderWidth: 10,
    },
    geoSquircle: {
        position: 'absolute',
        left: -35,
        bottom: -45,
        width: 140,
        height: 140,
        borderRadius: 42,
    },
    shimmerBar: {
        position: 'absolute',
        top: -60,
        bottom: -60,
        width: 55,
        backgroundColor: 'rgba(255,255,255,0.22)',
    },
    topRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    logoFrame: {
        width: 30,
        height: 30,
        borderRadius: 9,
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
    },
    logoImg: {
        width: 30,
        height: 30,
    },
    chipRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 2,
    },
    emvChip: {
        width: 40,
        height: 28,
        borderRadius: 6,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    emvLineH: {
        position: 'absolute',
        left: 0,
        right: 0,
        height: 1,
        backgroundColor: 'rgba(120, 53, 15, 0.35)',
    },
    emvLineV: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: 1,
        backgroundColor: 'rgba(120, 53, 15, 0.35)',
    },
    mcWrap: {
        alignItems: 'center',
    },
    mcCircles: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    mcCircle: {
        width: 22,
        height: 22,
        borderRadius: 11,
    },
    mcLabel: {
        fontSize: 8.5,
        fontWeight: '700',
        marginTop: 1,
    },
    visaWrap: {
        paddingHorizontal: 4,
    },
    visaText: {
        fontSize: 20,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 1,
    },
    festiveBadgeWrap: {
        position: 'absolute',
        right: 22,
        top: 56,
        flexDirection: 'row',
        alignItems: 'center',
    },
    brandTitle: {
        fontSize: 15,
        fontWeight: '900',
        letterSpacing: 0.8,
    },
    virtualPill: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
    },
    virtualPillText: {
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.6,
    },
    balanceRow: {
        marginTop: 4,
    },
    balanceLabel: {
        fontSize: 11,
        fontWeight: '600',
    },
    balanceValue: {
        fontSize: 22,
        fontWeight: '900',
        marginTop: 1,
    },
    cardNumber: {
        fontSize: 18,
        fontWeight: '800',
        letterSpacing: 2,
    },
    bottomRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
    },
    metaLabel: {
        fontSize: 8.5,
        fontWeight: '700',
        letterSpacing: 0.6,
    },
    metaValue: {
        fontSize: 12.5,
        fontWeight: '800',
        marginTop: 2,
    },
    networkBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: 'rgba(0,0,0,0.12)',
    },
    networkText: {
        fontSize: 12,
        fontWeight: '900',
        fontStyle: 'italic',
    },
});
