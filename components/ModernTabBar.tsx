import React, { useEffect } from 'react';
import { View, Platform, TouchableOpacity, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { triggerGlobalConfetti } from './CelebrationConfetti';
import SeasonalGarlandBar from './SeasonalGarlandBar';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withSpring,
} from 'react-native-reanimated';

const ALLOWED_TABS = ['dashboard', 'wallet', 'transfer', 'history', 'profile'] as const;

export default function ModernTabBar({ state, descriptors, navigation }: any) {
    const { width: windowWidth } = useWindowDimensions();
    const insets = useSafeAreaInsets();

    // On Desktop and Tablet web (>= 768px), the rich sidebar is displayed instead of the bottom tab bar
    if (Platform.OS === 'web' && windowWidth >= 768) {
        return null;
    }

    const activeRoute = state.routes[state.index];
    const { options: activeOptions } = descriptors[activeRoute?.key || ''] || {};

    if (activeOptions?.tabBarStyle?.display === 'none') {
        return null;
    }

    const isMobileWeb = Platform.OS === 'web' && windowWidth < 768;

    let bottomPosition: number;
    if (isMobileWeb) {
        bottomPosition = 12;
    } else {
        bottomPosition = insets.bottom > 0
            ? insets.bottom + (Platform.OS === 'android' ? 10 : 6)
            : (Platform.OS === 'ios' ? 20 : 14);
    }

    // Always render the 5 flagship tabs in exact order: Home, Wallet, [Transfer], History, Profile
    const orderedRoutes = ALLOWED_TABS
        .map((tabName) => {
            const idx = state.routes.findIndex((r: any) => r.name === tabName);
            return idx >= 0 ? { route: state.routes[idx], index: idx } : null;
        })
        .filter(Boolean) as { route: any; index: number }[];

    return (
        <View
            style={[
                s.tabBarContainer,
                { bottom: bottomPosition },
                isMobileWeb && s.tabBarContainerMobileWeb,
            ]}
        >
            {/* Animated Realistic Glowing String-Light Garland draped on Bottom Navigation rim */}
            <View pointerEvents="none" style={s.seasonalGarlandWrap}>
                <SeasonalGarlandBar variant="tabbar" />
            </View>

            {/* Frosted Pearl Luxury Shell */}
            <View style={s.shellClip}>
                {Platform.OS === 'ios' ? (
                    <BlurView intensity={92} tint="light" style={s.absoluteBlur} />
                ) : (
                    <LinearGradient
                        colors={['rgba(255,255,255,0.98)', 'rgba(248,250,252,0.96)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={s.absoluteBlur}
                    />
                )}
                {/* Subtle Top Specular Gold Sheen */}
                <LinearGradient
                    colors={['rgba(245, 166, 35, 0.22)', 'rgba(255, 255, 255, 0)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    pointerEvents="none"
                    style={s.topSheen}
                />
            </View>

            <View style={s.tabBarInner}>
                {orderedRoutes.map(({ route, index }) => {
                    const isFocused = state.index === index;

                    const onPress = (e?: any) => {
                        if (Platform.OS !== 'web') {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        }
                        // Fire festive 3D fireworks right from the tapped Bottom Bar button when Celebration Mode is active!
                        if (e?.nativeEvent?.pageX && e?.nativeEvent?.pageY) {
                            triggerGlobalConfetti(e.nativeEvent.pageX, e.nativeEvent.pageY);
                        } else {
                            triggerGlobalConfetti();
                        }
                        const event = navigation.emit({
                            type: 'tabPress',
                            target: route.key,
                            canPreventDefault: true,
                        });

                        if (!isFocused && !event.defaultPrevented) {
                            navigation.navigate(route.name);
                        }
                    };

                    if (route.name === 'transfer') {
                        return (
                            <TransferHeroButton key={route.key} isFocused={isFocused} onPress={onPress} />
                        );
                    }

                    const getTabInfo = (name: string, focused: boolean) => {
                        switch (name) {
                            case 'dashboard':
                                return { icon: focused ? 'grid' : 'grid-outline', label: 'Home' };
                            case 'wallet':
                                return { icon: focused ? 'wallet' : 'wallet-outline', label: 'Wallet' };
                            case 'history':
                                return { icon: focused ? 'receipt' : 'receipt-outline', label: 'History' };
                            case 'profile':
                                return { icon: focused ? 'person' : 'person-outline', label: 'Profile' };
                            default:
                                return { icon: 'ellipse-outline', label: 'More' };
                        }
                    };

                    const { icon, label } = getTabInfo(route.name, isFocused);

                    return (
                        <TabItem
                            key={route.key}
                            isFocused={isFocused}
                            onPress={onPress}
                            icon={icon}
                            label={label}
                        />
                    );
                })}
            </View>
        </View>
    );
}

function TransferHeroButton({ isFocused, onPress }: { isFocused: boolean; onPress: (e?: any) => void }) {
    const scale = useSharedValue(1);
    const lift = useSharedValue(0);

    useEffect(() => {
        scale.value = withSpring(isFocused ? 1.07 : 1, { damping: 13, stiffness: 180 });
        lift.value = withSpring(isFocused ? -3 : 0, { damping: 13, stiffness: 180 });
    }, [isFocused, scale, lift]);

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }, { translateY: lift.value }],
    }));

    return (
        <TouchableOpacity onPress={onPress} activeOpacity={0.86} style={s.transferButtonWrapper}>
            <Animated.View style={[s.transferHalo, animatedStyle]}>
                {/* 24K Gold Metallic Outer Ring */}
                <LinearGradient
                    colors={isFocused ? ['#FEF08A', '#F5A623', '#D97706'] : ['#FDE68A', '#F5A623', '#B45309']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.transferGoldRing}
                >
                    {/* Royal Obsidian-Navy 3D Core (Flips to Liquid Gold when active) */}
                    <LinearGradient
                        colors={isFocused ? ['#FCD34D', '#F59E0B', '#D97706'] : ['#060D24', '#0E1C44', '#1A3478']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={s.transferCore}
                    >
                        {/* 3D Top Glass Highlight */}
                        <View pointerEvents="none" style={s.transferGlassGloss} />
                        <Ionicons
                            name="paper-plane"
                            size={20}
                            color={isFocused ? '#060D24' : '#FCD34D'}
                            style={{ marginLeft: -1, marginTop: 1 }}
                        />
                    </LinearGradient>
                </LinearGradient>
            </Animated.View>

            <View style={s.transferLabelRow}>
                <Text style={[s.transferLabel, isFocused && s.transferLabelActive]}>Transfer</Text>
                {isFocused && <View style={s.activeGoldDot} />}
            </View>
        </TouchableOpacity>
    );
}

function TabItem({
    isFocused,
    onPress,
    icon,
    label,
}: {
    isFocused: boolean;
    onPress: (e?: any) => void;
    icon: string;
    label: string;
}) {
    const scale = useSharedValue(1);

    useEffect(() => {
        scale.value = withSpring(isFocused ? 1.08 : 1, { damping: 14, stiffness: 200 });
    }, [isFocused, scale]);

    const iconAnimStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    return (
        <TouchableOpacity onPress={onPress} style={s.tabItem} activeOpacity={0.75}>
            <Animated.View style={[s.iconPill, isFocused && s.iconPillActive, iconAnimStyle]}>
                <Ionicons
                    name={icon as any}
                    size={19}
                    color={isFocused ? '#0B1536' : '#94A3B8'}
                />
            </Animated.View>
            <Text style={[s.tabLabel, isFocused && s.tabLabelActive]} numberOfLines={1}>
                {label}
            </Text>
            <View style={[s.activeBar, isFocused && s.activeBarVisible]} />
        </TouchableOpacity>
    );
}

const s = StyleSheet.create({
    tabBarContainer: {
        position: 'absolute',
        left: 14,
        right: 14,
        height: 66,
        borderRadius: 26,
        backgroundColor: '#FFFFFF',
        borderWidth: 1.2,
        borderColor: 'rgba(245, 166, 35, 0.30)',
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.14,
        shadowRadius: 18,
        elevation: 12,
        zIndex: 50,
    },
    tabBarContainerMobileWeb: {
        left: 12,
        right: 12,
        height: 66,
        ...(Platform.OS === 'web'
            ? {
                  bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' as any,
              }
            : {}),
    },
    shellClip: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: 26,
        overflow: 'hidden',
    },
    seasonalGarlandWrap: {
        position: 'absolute',
        top: -8,
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 60,
    },
    absoluteBlur: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: 26,
    },
    topSheen: {
        position: 'absolute',
        top: 0,
        left: 18,
        right: 18,
        height: 2,
        borderRadius: 2,
    },
    tabBarInner: {
        flexDirection: 'row',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'space-around',
        paddingHorizontal: 6,
    },
    tabItem: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        paddingTop: 6,
        paddingBottom: 5,
        minWidth: 48,
    },
    iconPill: {
        width: 38,
        height: 30,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconPillActive: {
        backgroundColor: 'rgba(245, 166, 35, 0.17)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.35)',
    },
    tabLabel: {
        fontSize: 10,
        fontWeight: '700',
        color: '#94A3B8',
        marginTop: 2.5,
        letterSpacing: 0.15,
    },
    tabLabelActive: {
        color: '#0B1536',
        fontWeight: '900',
    },
    activeBar: {
        width: 14,
        height: 2.5,
        borderRadius: 2,
        backgroundColor: 'transparent',
        marginTop: 2,
    },
    activeBarVisible: {
        backgroundColor: '#F5A623',
    },
    transferButtonWrapper: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: -22,
        width: 68,
    },
    transferHalo: {
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: '#FFFFFF',
        padding: 3,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.24,
        shadowRadius: 10,
        elevation: 10,
    },
    transferGoldRing: {
        width: '100%',
        height: '100%',
        borderRadius: 24,
        padding: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    transferCore: {
        width: '100%',
        height: '100%',
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    transferGlassGloss: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '46%',
        backgroundColor: 'rgba(255, 255, 255, 0.18)',
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
    },
    transferLabelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        marginTop: 3,
    },
    transferLabel: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748B',
        letterSpacing: 0.2,
    },
    transferLabelActive: {
        color: '#0B1536',
        fontWeight: '900',
    },
    activeGoldDot: {
        width: 4.5,
        height: 4.5,
        borderRadius: 2.25,
        backgroundColor: '#F5A623',
    },
});
