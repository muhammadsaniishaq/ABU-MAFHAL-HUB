import { 
    View, Text, TouchableOpacity, ScrollView, Image, Alert, 
    ActivityIndicator, Platform, RefreshControl, Animated, Modal, Pressable 
} from 'react-native';
import { useAppSettings } from '../../hooks/useAppSettings';
import { Stack, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { supabase, forceSignOut } from '../../services/supabase';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { decode } from 'base64-arraybuffer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ratingService } from '../../services/ratingService';

const CACHE_KEY = '@profile_data_v11';
const SAVED_ACCOUNTS_KEY = '@saved_switch_accounts_v1';

type SavedSwitchAccount = {
    id: string;
    email: string;
    phone?: string;
    full_name: string;
    username?: string;
    avatar_url?: string;
    kyc_tier?: number;
    lastUsed: number;
};

// Executive 24K Gold & Royal Midnight Navy Luxury Palette
const L = {
    bg: '#F4F6FB',
    card: '#FFFFFF',
    cardBorder: '#E2E8F0',
    navyHeader: '#060B1E',
    navyMid: '#0D1636',
    navyLight: '#142258',
    gold: '#F5A623',
    goldLight: '#FCD34D',
    goldDk: '#D97706',
    goldAmber: '#B45309',
    goldBg: '#FFFBEB',
    goldBorder: 'rgba(245, 166, 35, 0.45)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    emerald: '#10B981',
    emeraldBg: '#ECFDF5',
    emeraldBorder: '#A7F3D0',
    rose: '#EF4444',
    roseBg: '#FEF2F2',
    roseBorder: '#FECACA',
    blue: '#3B82F6',
    blueBg: '#EFF6FF',
    blueBorder: '#BFDBFE',
    purple: '#8B5CF6',
    purpleBg: '#F5F3FF',
    purpleBorder: '#DDD6FE'
};

// 3D Tactile Luxury Glass Icon Orb (Memoized for 60fps)
const Luxury3DIcon = React.memo(({
    name,
    colors,
    iconColor = '#FFFFFF',
    size = 38,
    iconSize = 18,
    borderColor = 'rgba(255,255,255,0.28)',
}: {
    name: keyof typeof Ionicons.glyphMap;
    colors: [string, string];
    iconColor?: string;
    size?: number;
    iconSize?: number;
    borderColor?: string;
}) => (
    <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
            width: size,
            height: size,
            borderRadius: size * 0.34,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor,
            shadowColor: colors[0],
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.28,
            shadowRadius: 6,
            elevation: 4,
            overflow: 'hidden',
        }}
    >
        {/* Top 3D Glass Highlight */}
        <View
            pointerEvents="none"
            style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '45%',
                backgroundColor: 'rgba(255,255,255,0.18)',
                borderTopLeftRadius: size * 0.34,
                borderTopRightRadius: size * 0.34,
            }}
        />
        <Ionicons name={name} size={iconSize} color={iconColor} />
    </LinearGradient>
));

export default function UserProfileScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const { settings } = useAppSettings();

    // Profile State
    const [profile, setProfile] = useState<{ 
        full_name: string; 
        email: string; 
        phone?: string; 
        username?: string; 
        custom_id?: string; 
        referral_code?: string;
        avatar_url?: string; 
        kyc_tier?: number; 
        balance?: number; 
        created_at?: string;
        role?: string;
    }>({
        full_name: 'User Profile',
        email: 'Loading details...',
        kyc_tier: 0,
        balance: 0
    });

    const [virtualAcc, setVirtualAcc] = useState<any>(null);
    const [txCount, setTxCount] = useState<number>(0);
    const [unreadCount, setUnreadCount] = useState<number>(0);
    const [refreshing, setRefreshing] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);
    const [savedAccounts, setSavedAccounts] = useState<SavedSwitchAccount[]>([]);
    const [showSwitchModal, setShowSwitchModal] = useState(false);
    const [switchingAccount, setSwitchingAccount] = useState(false);
    const heroShimmer = useRef(new Animated.Value(-1)).current;
    const contentFade = useRef(new Animated.Value(0)).current;
    const contentSlide = useRef(new Animated.Value(12)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(contentFade, { toValue: 1, duration: 360, useNativeDriver: true }),
            Animated.timing(contentSlide, { toValue: 0, duration: 360, useNativeDriver: true }),
        ]).start();
    }, [contentFade, contentSlide]);

    useEffect(() => {
        if (Platform.OS === 'web') return;
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(heroShimmer, { toValue: 1.5, duration: 2800, useNativeDriver: true }),
                Animated.delay(2200),
                Animated.timing(heroShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, [heroShimmer]);
    const [showBalance, setShowBalance] = useState<boolean>(true);

    useEffect(() => {
        loadCachedData();
        loadSavedAccounts();
        loadAllData();
    }, []);

    const showToast = (msg: string) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 2500);
    };

    const loadSavedAccounts = async () => {
        try {
            const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    setSavedAccounts(parsed);
                }
            }
        } catch (e) {
            console.warn('Saved accounts read error:', e);
        }
    };

    const rememberAccountForSwitcher = async (userId: string, prof: any) => {
        if (!userId || !prof) return;
        try {
            const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
            const existing: SavedSwitchAccount[] = raw ? JSON.parse(raw) : [];
            const entry: SavedSwitchAccount = {
                id: userId,
                email: prof.email || '',
                phone: prof.phone || undefined,
                full_name: prof.full_name || prof.username || 'Abu Mafhal User',
                username: prof.username || undefined,
                avatar_url: prof.avatar_url || undefined,
                kyc_tier: typeof prof.kyc_tier === 'number' ? prof.kyc_tier : 0,
                lastUsed: Date.now(),
            };
            const merged = [
                entry,
                ...(Array.isArray(existing) ? existing.filter((a) => a && a.id !== userId) : []),
            ].slice(0, 6);
            setSavedAccounts(merged);
            await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(merged));
        } catch (e) {
            console.warn('Saved accounts write error:', e);
        }
    };

    const loadCachedData = async () => {
        try {
            const [{ data: { session } }, cachedStr] = await Promise.all([
                supabase.auth.getSession(),
                AsyncStorage.getItem(CACHE_KEY),
            ]);
            const sessionUid = session?.user?.id || null;
            if (sessionUid) setCurrentUserId(sessionUid);
            if (cachedStr) {
                const cached = JSON.parse(cachedStr);
                if (cached.userId && sessionUid && cached.userId !== sessionUid) {
                    return;
                }
                if (cached.profile) setProfile(cached.profile);
                if (cached.txCount !== undefined) setTxCount(cached.txCount);
                if (cached.unreadCount !== undefined) setUnreadCount(cached.unreadCount);
                if (cached.virtualAcc) setVirtualAcc(cached.virtualAcc);
            }
        } catch (e) {
            console.warn("Cache read error:", e);
        }
    };

    const saveCache = async (data: any) => {
        try {
            const currentCacheStr = await AsyncStorage.getItem(CACHE_KEY);
            const currentCache = currentCacheStr ? JSON.parse(currentCacheStr) : {};
            const newCache = { ...currentCache, ...data, updatedAt: Date.now() };
            await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(newCache));
        } catch (e) {
            console.warn("Cache write error:", e);
        }
    };

    const loadAllData = async () => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            let userId = session?.user?.id || null;
            if (!userId) {
                const { data: { user } } = await supabase.auth.getUser();
                userId = user?.id || null;
            }
            if (!userId) return;
            setCurrentUserId(userId);

            await Promise.all([
                fetchProfileData(userId),
                fetchVirtualAccount(userId),
                fetchTransactionCount(userId),
                fetchUnreadNotifications(userId),
            ]);
        } catch (e) {
            console.log("Background profile sync:", e);
        } finally {
            setRefreshing(false);
        }
    };

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        loadAllData();
    }, []);

    const fetchProfileData = async (userId: string) => {
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('id, full_name, email, phone, username, custom_id, referral_code, avatar_url, kyc_tier, balance, created_at, role')
                .eq('id', userId)
                .maybeSingle();
            if (data && !error) {
                setProfile(data);
                saveCache({ userId, profile: data });
                rememberAccountForSwitcher(userId, data);
            }
        } catch (e) {
            console.warn("fetchProfileData error:", e);
        }
    };

    const fetchVirtualAccount = async (userId: string) => {
        try {
            const { data, error } = await supabase
                .from('virtual_accounts')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(1);
            const acc = data?.[0] || null;
            if (acc && !error) {
                setVirtualAcc(acc);
                saveCache({ virtualAcc: acc });
            }
        } catch (e) {
            console.warn("fetchVirtualAccount error:", e);
        }
    };

    const fetchTransactionCount = async (userId: string) => {
        try {
            const { count, error } = await supabase
                .from('transactions')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', userId);
            if (count !== null && count !== undefined && !error) {
                setTxCount(count);
                saveCache({ txCount: count });
            }
        } catch (e) {
            console.warn("fetchTransactionCount error:", e);
        }
    };

    const fetchUnreadNotifications = async (userId: string) => {
        try {
            const { count, error } = await supabase
                .from('notifications')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', userId)
                .eq('read', false);
            if (count !== null && count !== undefined && !error) {
                setUnreadCount(count);
                saveCache({ unreadCount: count });
            }
        } catch (e) {
            console.warn("fetchUnreadNotifications error:", e);
        }
    };

    const pickImage = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert("Permission Denied", "Camera roll permissions are required to change your avatar.");
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.5,
                base64: true,
            });

            if (!result.canceled && result.assets[0].base64) {
                await uploadImage(result.assets[0]);
            }
        } catch (error: any) {
            Alert.alert("Error", "Could not pick image: " + error.message);
        }
    };

    const uploadImage = async (image: ImagePicker.ImagePickerAsset) => {
        try {
            setUploading(true);
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            if (!image.base64) throw new Error('No image data');

            const fileName = `${user.id}/${Date.now()}.jpg`;
            let publicUrl = `data:image/jpeg;base64,${image.base64}`;

            try {
                const { error } = await supabase
                    .storage
                    .from('avatars')
                    .upload(fileName, decode(image.base64), {
                        contentType: 'image/jpeg',
                        upsert: true
                    });

                if (!error) {
                    const { data: { publicUrl: storageUrl } } = supabase
                        .storage
                        .from('avatars')
                        .getPublicUrl(fileName);
                    if (storageUrl) publicUrl = storageUrl;
                }
            } catch (storageErr) {
                console.warn("Avatar storage upload fallback:", storageErr);
            }

            await supabase
                .from('profiles')
                .update({ avatar_url: publicUrl })
                .eq('id', user.id);

            setProfile(prev => ({ ...prev, avatar_url: publicUrl }));
            showToast("Profile photo updated! ✨");
        } catch (error: any) {
            Alert.alert("Upload Failed", error.message);
        } finally {
            setUploading(false);
        }
    };

    const copyToClipboard = (text?: string, label?: string) => {
        if (!text) return;
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(text);
        } else {
            Clipboard.setString(text);
        }
        showToast(`Copied ${label || 'text'}! ✨`);
    };

    const handleLogout = () => {
        if (Platform.OS === 'web') {
            if (window.confirm("Are you sure you want to log out safely?")) performLogout();
        } else {
            Alert.alert(
                "Exit Session",
                "Are you sure you want to securely log out of your account?",
                [
                    { text: "Cancel", style: "cancel" },
                    { text: "Log Out", style: "destructive", onPress: performLogout }
                ]
            );
        }
    };

    const performLogout = async () => {
        try {
            await AsyncStorage.removeItem(CACHE_KEY);
        } catch (_) {}
        await forceSignOut();
        if (Platform.OS === 'web') {
            window.location.href = '/landing.html';
        } else {
            router.replace('/splash' as any);
        }
    };

    const openSwitchAccountModal = () => {
        loadSavedAccounts();
        setShowSwitchModal(true);
    };

    const handleSwitchToAccount = async (target?: SavedSwitchAccount) => {
        if (switchingAccount) return;
        setSwitchingAccount(true);
        try {
            if (currentUserId && profile?.email) {
                await rememberAccountForSwitcher(currentUserId, profile);
            }
            await AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
            await forceSignOut();

            const targetIdent = target ? (target.email || target.phone || target.username || '') : '';
            if (targetIdent) {
                await AsyncStorage.setItem('saved_user_identifier', targetIdent).catch(() => {});
            }

            setShowSwitchModal(false);
            router.replace({
                pathname: '/(auth)/login',
                params: targetIdent
                    ? { switchAccount: '1', prefill: targetIdent }
                    : { switchAccount: '1' },
            } as any);
        } catch (e: any) {
            Alert.alert('Switch Account Error', e?.message || 'Could not switch account right now.');
        } finally {
            setSwitchingAccount(false);
        }
    };

    const handleRemoveSavedAccount = async (accountId: string) => {
        try {
            const next = savedAccounts.filter((acc) => acc.id !== accountId);
            setSavedAccounts(next);
            await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
            showToast('Removed account from quick switch');
        } catch (e) {
            console.warn('Remove saved account error:', e);
        }
    };

    const tierLimitText = (tier?: number) => {
        switch (tier) {
            case 1: return 'Tier 1 (₦100k)';
            case 2: return 'Tier 2 (₦500k)';
            case 3: return 'Tier 3 (₦5M)';
            case 4: return 'Tier 4 (VIP)';
            default: return 'Tier 0 (Basic)';
        }
    };

    const refLink = `https://abumafhal.com.ng/signup?ref=${profile?.referral_code || profile?.username || profile?.custom_id || ''}`;
    const memberYear = profile?.created_at ? new Date(profile.created_at).getFullYear() : null;
    const otherSavedCount = savedAccounts.filter((a) => a.id !== currentUserId).length;

    return (
        <View style={{ flex: 1, backgroundColor: '#EEF2F8', alignItems: 'center' }}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* Executive Viewport Shell (100% on Mobile, Max 920px on Web/Tablet) */}
            <View style={{ flex: 1, width: '100%', maxWidth: 920, backgroundColor: '#EEF2F8' }}>
                
                {/* Luxury Micro Toast */}
                {toastMsg && (
                    <View style={{ 
                        position: 'absolute', 
                        top: insets.top + 10, 
                        left: 16, 
                        right: 16, 
                        zIndex: 99, 
                        backgroundColor: '#060B1E', 
                        borderColor: '#F5A623', 
                        borderWidth: 1.2, 
                        borderRadius: 14, 
                        paddingHorizontal: 14, 
                        paddingVertical: 10, 
                        flexDirection: 'row', 
                        alignItems: 'center', 
                        gap: 8, 
                        shadowColor: '#060B1E',
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: 0.35,
                        shadowRadius: 12,
                        elevation: 12 
                    }}>
                        <Ionicons name="sparkles" size={16} color="#F5A623" />
                        <Text style={{ color: '#FFFBEB', fontWeight: '800', fontSize: 12.5, flex: 1 }}>{toastMsg}</Text>
                    </View>
                )}

                {/* 1. ROYAL OBSIDIAN & 24K GOLD LUXURY CROWN HEADER */}
                <LinearGradient
                    colors={['#040817', '#0B1536', '#162862']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{ 
                        paddingTop: insets.top + 6, 
                        paddingBottom: 18, 
                        paddingHorizontal: 16, 
                        borderBottomLeftRadius: 28, 
                        borderBottomRightRadius: 28, 
                        borderBottomWidth: 1.6, 
                        borderColor: 'rgba(245, 166, 35, 0.55)',
                        shadowColor: '#040817',
                        shadowOffset: { width: 0, height: 8 },
                        shadowOpacity: 0.32,
                        shadowRadius: 16,
                        elevation: 12,
                        zIndex: 10,
                        overflow: 'hidden',
                    }}
                >
                    {/* 3D Luxury Ambient Gold Orbs & Shimmer Sweep */}
                    <LinearGradient
                        colors={['rgba(245, 166, 35, 0.32)', 'rgba(217, 119, 6, 0.02)']}
                        start={{ x: 0, y: 1 }}
                        end={{ x: 1, y: 0 }}
                        pointerEvents="none"
                        style={{ position: 'absolute', right: -45, bottom: -30, width: 240, height: 125, borderRadius: 65, transform: [{ rotate: '-18deg' }] }}
                    />
                    <View pointerEvents="none" style={{ position: 'absolute', right: -26, top: -32, width: 140, height: 140, borderRadius: 70, borderWidth: 14, borderColor: 'rgba(245, 166, 35, 0.11)' }} />
                    <View pointerEvents="none" style={{ position: 'absolute', left: -30, bottom: -34, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(59, 130, 246, 0.08)' }} />
                    <Animated.View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            top: -70,
                            bottom: -70,
                            width: 75,
                            backgroundColor: 'rgba(255, 255, 255, 0.06)',
                            transform: [
                                { translateX: heroShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-220, 460] }) },
                                { rotate: '22deg' },
                            ],
                        }}
                    />

                    {/* Top Glass Navigation Row */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                        <TouchableOpacity 
                            onPress={() => router.back()} 
                            activeOpacity={0.8}
                            style={{ 
                                width: 36, 
                                height: 36, 
                                borderRadius: 12, 
                                backgroundColor: 'rgba(255,255,255,0.09)', 
                                borderWidth: 1, 
                                borderColor: 'rgba(245, 166, 35, 0.35)', 
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                        >
                            <Ionicons name="chevron-back" size={18} color="#FFFFFF" />
                        </TouchableOpacity>

                        <View style={{ alignItems: 'center' }}>
                            <Image
                                source={require('../../assets/images/abumafhal_sub_3d.png')}
                                style={{ width: 148, height: 34 }}
                                resizeMode="contain"
                            />
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -2 }}>
                                <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#F5A623' }} />
                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#FCD34D', letterSpacing: 1.4, textTransform: 'uppercase' }}>
                                    Executive Profile
                                </Text>
                                <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#F5A623' }} />
                            </View>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <TouchableOpacity 
                                onPress={() => router.push('/notifications')} 
                                activeOpacity={0.8}
                                style={{ 
                                    width: 36, 
                                    height: 36, 
                                    borderRadius: 12, 
                                    backgroundColor: 'rgba(255,255,255,0.09)', 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 1, 
                                    borderColor: 'rgba(255,255,255,0.18)' 
                                }}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Ionicons name="notifications-outline" size={17} color="#FFFFFF" />
                                {unreadCount > 0 && (
                                    <View style={{ position: 'absolute', top: 6, right: 6, backgroundColor: '#F5A623', width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: '#0B1536' }} />
                                )}
                            </TouchableOpacity>

                            <TouchableOpacity 
                                onPress={() => router.push('/edit-profile')} 
                                activeOpacity={0.8}
                                style={{ 
                                    width: 36, 
                                    height: 36, 
                                    borderRadius: 12, 
                                    backgroundColor: 'rgba(245,166,35,0.16)', 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 1, 
                                    borderColor: 'rgba(245, 166, 35, 0.55)' 
                                }}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Ionicons name="create-outline" size={17} color="#FCD34D" />
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* Luxury Identity Hero Stage */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                        <View style={{ position: 'relative' }}>
                            {/* 24K Gold Double Halo Ring */}
                            <LinearGradient
                                colors={['#FEF08A', '#F5A623', '#B45309']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={{
                                    width: 68,
                                    height: 68,
                                    borderRadius: 34,
                                    padding: 2.5,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    shadowColor: '#F5A623',
                                    shadowOffset: { width: 0, height: 4 },
                                    shadowOpacity: 0.4,
                                    shadowRadius: 10,
                                    elevation: 8,
                                }}
                            >
                                <View style={{ width: 63, height: 63, borderRadius: 31.5, overflow: 'hidden', backgroundColor: '#060B1E', borderWidth: 2, borderColor: '#0B1536' }}>
                                    {profile?.avatar_url && typeof profile.avatar_url === 'string' && profile.avatar_url.trim().length > 5 ? (
                                        <Image source={{ uri: profile.avatar_url }} style={{ width: '100%', height: '100%' }} />
                                    ) : (
                                        <LinearGradient colors={['#142258', '#09112A']} style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                            <Text style={{ fontSize: 22, fontWeight: '900', color: '#F5A623' }}>
                                                {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
                                            </Text>
                                        </LinearGradient>
                                    )}
                                </View>
                            </LinearGradient>

                            <TouchableOpacity 
                                onPress={pickImage} 
                                activeOpacity={0.85}
                                style={{ 
                                    position: 'absolute', 
                                    bottom: -1, 
                                    right: -1, 
                                    backgroundColor: '#F5A623', 
                                    width: 24, 
                                    height: 24, 
                                    borderRadius: 12, 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 2, 
                                    borderColor: '#0B1536',
                                    shadowColor: '#000',
                                    shadowOffset: { width: 0, height: 2 },
                                    shadowOpacity: 0.3,
                                    shadowRadius: 3,
                                    elevation: 4,
                                }}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                                {uploading ? (
                                    <ActivityIndicator size="small" color="#060B1E" />
                                ) : (
                                    <Ionicons name="camera" size={12} color="#060B1E" />
                                )}
                            </TouchableOpacity>
                        </View>

                        <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <Text style={{ color: '#FFFFFF', fontSize: 16.5, fontWeight: '900', letterSpacing: 0.2 }} numberOfLines={1}>
                                    {profile?.full_name || 'System User'}
                                </Text>
                                {profile?.role === 'admin' || profile?.role === 'super_admin' ? (
                                    <LinearGradient
                                        colors={['#FCD34D', '#D97706']}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 0 }}
                                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 }}
                                    >
                                        <Text style={{ color: '#060B1E', fontSize: 8, fontWeight: '900', letterSpacing: 0.6 }}>EXECUTIVE</Text>
                                    </LinearGradient>
                                ) : (
                                    <Ionicons name="checkmark-circle" size={16} color="#34D399" />
                                )}
                            </View>

                            <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginTop: 2 }} numberOfLines={1}>
                                {profile?.email || 'No Email Set'}{profile?.phone ? ` • ${profile.phone}` : ''}
                            </Text>

                            {/* Interactive Luxury Badges Row */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7, flexWrap: 'wrap' }}>
                                <TouchableOpacity 
                                    onPress={() => copyToClipboard(profile?.custom_id || profile?.username, 'User ID')} 
                                    activeOpacity={0.8}
                                    style={{ 
                                        backgroundColor: 'rgba(255,255,255,0.11)', 
                                        paddingHorizontal: 8, 
                                        paddingVertical: 3.5, 
                                        borderRadius: 8, 
                                        borderWidth: 1,
                                        borderColor: 'rgba(255,255,255,0.14)',
                                        flexDirection: 'row', 
                                        alignItems: 'center', 
                                        gap: 4 
                                    }}
                                >
                                    <Ionicons name="copy-outline" size={10} color="#FCD34D" />
                                    <Text style={{ color: '#FCD34D', fontSize: 9.5, fontWeight: '800' }}>
                                        {profile?.custom_id || profile?.username || 'AM-USER'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity 
                                    onPress={() => router.push('/kyc')} 
                                    activeOpacity={0.8}
                                    style={{ 
                                        backgroundColor: Number(profile?.kyc_tier || 0) >= 2 ? 'rgba(16, 185, 129, 0.22)' : 'rgba(245, 166, 35, 0.20)', 
                                        paddingHorizontal: 8, 
                                        paddingVertical: 3.5, 
                                        borderRadius: 8, 
                                        borderWidth: 1, 
                                        borderColor: Number(profile?.kyc_tier || 0) >= 2 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(245, 166, 35, 0.55)',
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 4
                                    }}
                                >
                                    <Ionicons 
                                        name={Number(profile?.kyc_tier || 0) >= 2 ? "shield-checkmark" : "shield-outline"} 
                                        size={10} 
                                        color={Number(profile?.kyc_tier || 0) >= 2 ? '#34D399' : '#FCD34D'} 
                                    />
                                    <Text style={{ color: Number(profile?.kyc_tier || 0) >= 2 ? '#34D399' : '#FCD34D', fontSize: 9.5, fontWeight: '800' }}>
                                        {tierLimitText(profile?.kyc_tier)}
                                    </Text>
                                </TouchableOpacity>

                                {memberYear && !Number.isNaN(memberYear) && (
                                    <View style={{ backgroundColor: 'rgba(255,255,255,0.07)', paddingHorizontal: 7, paddingVertical: 3.5, borderRadius: 8 }}>
                                        <Text style={{ color: '#94A3B8', fontSize: 9, fontWeight: '700' }}>Est. {memberYear}</Text>
                                    </View>
                                )}
                            </View>
                        </View>
                    </View>
                </LinearGradient>

                {/* 2. LUXURY BODY CONTENT (Clears Floating Bottom Tab Bar & Android System Navigation Bar) */}
                <ScrollView 
                    style={{ flex: 1 }} 
                    bounces={false}
                    showsVerticalScrollIndicator={false} 
                    contentContainerStyle={{ 
                        flexGrow: 1, 
                        gap: 13,
                        paddingHorizontal: 14,
                        paddingTop: 14,
                        paddingBottom: Math.max(insets.bottom + 145, 160) 
                    }}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={L.gold} />
                    }
                >
                    <Animated.View style={{ opacity: contentFade, transform: [{ translateY: contentSlide }], gap: 13 }}>
                    {/* PANEL A: 3D HOLOGRAPHIC OBSIDIAN & 24K GOLD VAULT CARD */}
                    <LinearGradient
                        colors={['#060D24', '#0E1C44', '#162C68']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            borderRadius: 22,
                            padding: 16,
                            borderWidth: 1.5,
                            borderColor: 'rgba(245, 166, 35, 0.65)',
                            shadowColor: '#050B1C',
                            shadowOffset: { width: 0, height: 10 },
                            shadowOpacity: 0.28,
                            shadowRadius: 16,
                            elevation: 9,
                            overflow: 'hidden',
                        }}
                    >
                        {/* Subtle Luxury Metallic Glow Rings */}
                        <View pointerEvents="none" style={{ position: 'absolute', right: -36, top: -36, width: 130, height: 130, borderRadius: 65, borderWidth: 18, borderColor: 'rgba(245,166,35,0.08)' }} />
                        <View pointerEvents="none" style={{ position: 'absolute', left: -24, bottom: -28, width: 95, height: 95, borderRadius: 48, backgroundColor: 'rgba(245,166,35,0.06)' }} />

                        {/* Balance & Live Status Row */}
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingBottom: 14, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }}>
                            <View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <Ionicons name="diamond" size={11} color="#F5A623" />
                                    <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 10, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>
                                        Vault Balance
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => setShowBalance(!showBalance)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                        style={{ backgroundColor: 'rgba(255,255,255,0.10)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}
                                    >
                                        <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={12} color="#FCD34D" />
                                    </TouchableOpacity>
                                </View>
                                <Text style={{ color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 4, letterSpacing: 0.3 }}>
                                    {showBalance ? `₦${Number(profile?.balance || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦••••••••'}
                                </Text>
                            </View>

                            <View style={{ alignItems: 'flex-end', gap: 5 }}>
                                <View style={{ backgroundColor: 'rgba(16,185,129,0.20)', paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(52,211,153,0.45)', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#34D399' }} />
                                    <Text style={{ color: '#34D399', fontSize: 10, fontWeight: '900' }}>ACTIVE</Text>
                                </View>

                                <View style={{ backgroundColor: 'rgba(245,166,35,0.15)', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245,166,35,0.35)' }}>
                                    <Text style={{ color: '#FCD34D', fontSize: 10, fontWeight: '800' }}>{txCount} Transactions</Text>
                                </View>
                            </View>
                        </View>

                        {/* 3-Action Luxury Glass Dock */}
                        <View style={{ flexDirection: 'row', gap: 8, paddingTop: 12, paddingBottom: 10 }}>
                            {[
                                { label: 'Fund Wallet', icon: 'wallet', route: '/(app)/wallet' },
                                { label: 'Transfer', icon: 'paper-plane', route: '/(app)/transfer' },
                                { label: 'History', icon: 'receipt', route: '/(app)/history' },
                            ].map(act => (
                                <TouchableOpacity
                                    key={act.label}
                                    onPress={() => router.push(act.route as any)}
                                    style={{
                                        flex: 1,
                                        backgroundColor: 'rgba(255,255,255,0.08)',
                                        borderWidth: 1,
                                        borderColor: 'rgba(255,255,255,0.12)',
                                        borderRadius: 13,
                                        paddingVertical: 9,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexDirection: 'row',
                                        gap: 6,
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name={act.icon as any} size={15} color="#F5A623" />
                                    <Text style={{ color: '#F8FAFC', fontSize: 11, fontWeight: '800' }}>{act.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Dedicated Virtual Bank Deposit Strip (Frosted Obsidian & Gold Glass) */}
                        <View style={{ paddingTop: 2 }}>
                            {virtualAcc ? (
                                <View style={{ backgroundColor: 'rgba(4, 8, 23, 0.55)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.35)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <View style={{ flex: 1 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                            <Ionicons name="business" size={12} color="#F5A623" />
                                            <Text style={{ color: '#FCD34D', fontSize: 9.5, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                                                {virtualAcc.bank_name || 'Wema Bank / Payvessel'}
                                            </Text>
                                        </View>
                                        <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: 1.8, marginTop: 3, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>
                                            {virtualAcc.account_number}
                                        </Text>
                                        <Text style={{ color: '#94A3B8', fontSize: 9.5, fontWeight: '600', marginTop: 1 }} numberOfLines={1}>
                                            Auto-Credit • {virtualAcc.account_name || profile.full_name}
                                        </Text>
                                    </View>

                                    <TouchableOpacity 
                                        onPress={() => copyToClipboard(virtualAcc.account_number, 'Account Number')} 
                                        activeOpacity={0.85}
                                        style={{ borderRadius: 10, overflow: 'hidden' }}
                                    >
                                        <LinearGradient
                                            colors={['#FCD34D', '#F5A623', '#D97706']}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 1 }}
                                            style={{ 
                                                paddingHorizontal: 12, 
                                                paddingVertical: 8, 
                                                borderRadius: 10, 
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 4
                                            }}
                                        >
                                            <Ionicons name="copy" size={12} color="#060B1E" />
                                            <Text style={{ color: '#060B1E', fontWeight: '900', fontSize: 10 }}>COPY</Text>
                                        </LinearGradient>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <TouchableOpacity 
                                    onPress={() => router.push('/kyc')} 
                                    activeOpacity={0.85}
                                    style={{ backgroundColor: 'rgba(245, 166, 35, 0.14)', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: '#FCD34D', fontWeight: '900', fontSize: 11.5 }}>Activate Virtual Bank Account</Text>
                                        <Text style={{ color: '#CBD5E1', fontSize: 9.5, marginTop: 2 }}>Verify Tier 2 (BVN/NIN) for instant auto-credit deposits</Text>
                                    </View>
                                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#F5A623', alignItems: 'center', justifyContent: 'center' }}>
                                        <Ionicons name="arrow-forward" size={14} color="#060B1E" />
                                    </View>
                                </TouchableOpacity>
                            )}
                        </View>
                    </LinearGradient>

                    {/* PANEL B: 4-COLUMN 3D EXECUTIVE QUICK TILES */}
                    <View style={{ flexDirection: 'row', gap: 9 }}>
                        {[
                            { title: 'Profile', sub: 'Details', icon: 'person' as const, colors: ['#2563EB', '#1D4ED8'] as [string, string], route: '/profile-details' },
                            { title: 'KYC Hub', sub: 'Upgrade', icon: 'shield-checkmark' as const, colors: ['#F59E0B', '#B45309'] as [string, string], route: '/kyc' },
                            { title: 'Rewards', sub: 'Earn ₦500', icon: 'gift' as const, colors: ['#10B981', '#047857'] as [string, string], route: '/referrals' },
                            { title: 'Support', sub: '24/7 Desk', icon: 'chatbubbles' as const, colors: ['#8B5CF6', '#6D28D9'] as [string, string], route: '/support' },
                        ].map((tile) => (
                            <TouchableOpacity
                                key={tile.title}
                                onPress={() => router.push(tile.route as any)}
                                activeOpacity={0.82}
                                style={{
                                    flex: 1,
                                    backgroundColor: '#FFFFFF',
                                    paddingVertical: 12,
                                    paddingHorizontal: 4,
                                    borderRadius: 18,
                                    borderWidth: 1,
                                    borderColor: '#E2E8F0',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    shadowColor: '#0F172A',
                                    shadowOffset: { width: 0, height: 4 },
                                    shadowOpacity: 0.06,
                                    shadowRadius: 8,
                                    elevation: 3,
                                }}
                            >
                                <Luxury3DIcon name={tile.icon} colors={tile.colors} size={38} iconSize={17} />
                                <View style={{ alignItems: 'center' }}>
                                    <Text style={{ color: '#0B1536', fontSize: 11, fontWeight: '900' }} numberOfLines={1}>{tile.title}</Text>
                                    <Text style={{ color: '#64748B', fontSize: 8.5, fontWeight: '700', marginTop: 1 }} numberOfLines={1}>{tile.sub}</Text>
                                </View>
                            </TouchableOpacity>
                        ))}
                    </View>

                    {/* PANEL C: EXECUTIVE ACCOUNT & SECURITY COMMAND VAULT */}
                    <View style={{ 
                        backgroundColor: '#FFFFFF', 
                        borderRadius: 22, 
                        paddingHorizontal: 14, 
                        paddingVertical: 10, 
                        borderWidth: 1, 
                        borderColor: '#E2E8F0',
                        shadowColor: '#0F172A',
                        shadowOffset: { width: 0, height: 5 },
                        shadowOpacity: 0.06,
                        shadowRadius: 10,
                        elevation: 3,
                    }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 2 }}>
                            <Text style={{ color: '#0B1536', fontSize: 10, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1 }}>
                                Account & Security Command
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <Ionicons name="lock-closed" size={10} color="#10B981" />
                                <Text style={{ color: '#059669', fontSize: 9, fontWeight: '800' }}>256-BIT</Text>
                            </View>
                        </View>

                        {/* 1. Profile Details */}
                        <TouchableOpacity 
                            onPress={() => router.push('/profile-details')} 
                            activeOpacity={0.78}
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 10, 
                                borderBottomWidth: 1, 
                                borderColor: '#F1F5F9' 
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                                <Luxury3DIcon name="person-outline" colors={['#0F172A', '#1E3A8A']} size={36} iconSize={16} />
                                <View style={{ flex: 1 }}>
                                    <Text style={{ color: '#0B1536', fontSize: 13, fontWeight: '800' }}>Profile Details</Text>
                                    <Text style={{ color: '#64748B', fontSize: 10, marginTop: 1 }}>View verified credentials & personal info</Text>
                                </View>
                            </View>
                            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="chevron-forward" size={14} color="#64748B" />
                            </View>
                        </TouchableOpacity>

                        {/* 2. Security & Credentials */}
                        <TouchableOpacity 
                            onPress={() => router.push('/security')} 
                            activeOpacity={0.78}
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 10,
                                borderBottomWidth: 1,
                                borderColor: '#F1F5F9'
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                                <Luxury3DIcon name="shield-checkmark" colors={['#10B981', '#047857']} size={36} iconSize={16} />
                                <View style={{ flex: 1 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Text style={{ color: '#0B1536', fontSize: 13, fontWeight: '800' }}>Security & Credentials</Text>
                                        <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 5, borderWidth: 1, borderColor: '#A7F3D0' }}>
                                            <Text style={{ color: '#059669', fontSize: 7.5, fontWeight: '900' }}>PROTECTED</Text>
                                        </View>
                                    </View>
                                    <Text style={{ color: '#64748B', fontSize: 10, marginTop: 1 }}>4-digit PIN, password, 2FA & biometrics</Text>
                                </View>
                            </View>
                            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="chevron-forward" size={14} color="#64748B" />
                            </View>
                        </TouchableOpacity>

                        {/* 3. Beneficiaries Vault */}
                        <TouchableOpacity 
                            onPress={() => router.push('/beneficiaries')} 
                            activeOpacity={0.78}
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 10,
                                borderBottomWidth: 1,
                                borderColor: '#F1F5F9'
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                                <Luxury3DIcon name="people" colors={['#3B82F6', '#1D4ED8']} size={36} iconSize={16} />
                                <View style={{ flex: 1 }}>
                                    <Text style={{ color: '#0B1536', fontSize: 13, fontWeight: '800' }}>Beneficiaries Vault</Text>
                                    <Text style={{ color: '#64748B', fontSize: 10, marginTop: 1 }}>Saved bank accounts & quick contacts</Text>
                                </View>
                            </View>
                            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="chevron-forward" size={14} color="#64748B" />
                            </View>
                        </TouchableOpacity>

                        {/* 4. Rate on Google Play */}
                        <TouchableOpacity 
                            onPress={() => ratingService.triggerPrompt({ force: true, actionName: 'Profile Menu' })} 
                            activeOpacity={0.78}
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 10,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                                <Luxury3DIcon name="star" colors={['#F5A623', '#B45309']} size={36} iconSize={16} />
                                <View style={{ flex: 1 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Text style={{ color: '#0B1536', fontSize: 13, fontWeight: '800' }}>Rate on Google Play</Text>
                                        <View style={{ backgroundColor: '#FFFBEB', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(245,166,35,0.45)' }}>
                                            <Text style={{ color: '#B45309', fontSize: 7.5, fontWeight: '900' }}>5-STARS</Text>
                                        </View>
                                    </View>
                                    <Text style={{ color: '#64748B', fontSize: 10, marginTop: 1 }}>Leave a 5-star review on Google Play Store</Text>
                                </View>
                            </View>
                            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="chevron-forward" size={14} color="#64748B" />
                            </View>
                        </TouchableOpacity>
                    </View>

                    {/* PANEL D: 24K GOLD EXECUTIVE REFERRAL REWARDS BANNER */}
                    <LinearGradient
                        colors={['#060D24', '#101F4D', '#1B2F70']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            borderRadius: 20,
                            paddingVertical: 14,
                            paddingHorizontal: 15,
                            borderWidth: 1.4,
                            borderColor: 'rgba(245, 166, 35, 0.65)',
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            shadowColor: '#060D24',
                            shadowOffset: { width: 0, height: 6 },
                            shadowOpacity: 0.22,
                            shadowRadius: 12,
                            elevation: 6,
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                            <Luxury3DIcon name="gift" colors={['#FCD34D', '#D97706']} iconColor="#060B1E" size={42} iconSize={20} />
                            <View style={{ flex: 1 }}>
                                <Text style={{ color: '#CBD5E1', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.4 }}>VIP Referral Rewards</Text>
                                <Text style={{ color: '#FCD34D', fontSize: 15, fontWeight: '900', marginTop: 1 }}>Earn ₦500 Instant Cash</Text>
                            </View>
                        </View>

                        <TouchableOpacity
                            onPress={() => copyToClipboard(refLink, 'Referral Link')}
                            activeOpacity={0.85}
                            style={{ borderRadius: 16, overflow: 'hidden' }}
                        >
                            <LinearGradient
                                colors={['#FCD34D', '#F5A623']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 9,
                                    borderRadius: 16,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 5,
                                }}
                            >
                                <Ionicons name="share-social" size={13} color="#060B1E" />
                                <Text style={{ color: '#060B1E', fontSize: 11.5, fontWeight: '900' }}>Invite ›</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </LinearGradient>

                    {/* PANEL E: LUXURY SESSION CONTROLS (LOG OUT & SWITCH ACCOUNT) */}
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
                        <TouchableOpacity
                            onPress={openSwitchAccountModal}
                            activeOpacity={0.85}
                            style={{ flex: 1, borderRadius: 18, overflow: 'hidden', shadowColor: '#060D24', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 8, elevation: 4 }}
                        >
                            <LinearGradient
                                colors={['#0B1636', '#142456']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={{
                                    borderRadius: 18,
                                    paddingVertical: 13,
                                    paddingHorizontal: 12,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexDirection: 'row',
                                    gap: 7,
                                    borderWidth: 1.2,
                                    borderColor: 'rgba(245, 166, 35, 0.55)',
                                }}
                            >
                                <Ionicons name="swap-horizontal" size={16} color="#F5A623" />
                                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>
                                    Switch Account
                                </Text>
                                {otherSavedCount > 0 && (
                                    <View style={{ backgroundColor: '#F5A623', paddingHorizontal: 5.5, paddingVertical: 1, borderRadius: 8 }}>
                                        <Text style={{ color: '#060B1E', fontSize: 9.5, fontWeight: '900' }}>{otherSavedCount + 1}</Text>
                                    </View>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={handleLogout}
                            activeOpacity={0.85}
                            style={{
                                flex: 0.85,
                                backgroundColor: '#FFF5F5',
                                borderRadius: 18,
                                paddingVertical: 13,
                                paddingHorizontal: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexDirection: 'row',
                                gap: 6,
                                borderWidth: 1.2,
                                borderColor: '#FCA5A5',
                                shadowColor: '#DC2626',
                                shadowOffset: { width: 0, height: 3 },
                                shadowOpacity: 0.08,
                                shadowRadius: 6,
                                elevation: 2,
                            }}
                        >
                            <Ionicons name="power" size={15} color="#DC2626" />
                            <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 12 }}>
                                Log Out
                            </Text>
                        </TouchableOpacity>
                    </View>
                    </Animated.View>
                </ScrollView>

                {/* SWITCH ACCOUNT MODAL SHEET */}
                <Modal
                    visible={showSwitchModal}
                    transparent
                    animationType="slide"
                    onRequestClose={() => !switchingAccount && setShowSwitchModal(false)}
                >
                    <Pressable
                        onPress={() => !switchingAccount && setShowSwitchModal(false)}
                        style={{
                            flex: 1,
                            backgroundColor: 'rgba(6, 11, 30, 0.65)',
                            justifyContent: 'flex-end',
                            alignItems: 'center',
                        }}
                    >
                        <Pressable
                            onPress={(e) => e.stopPropagation()}
                            style={{
                                width: '100%',
                                maxWidth: 520,
                                backgroundColor: '#FFFFFF',
                                borderTopLeftRadius: 26,
                                borderTopRightRadius: 26,
                                paddingTop: 12,
                                paddingHorizontal: 18,
                                paddingBottom: Math.max(insets.bottom + 24, 30),
                                shadowColor: '#000',
                                shadowOffset: { width: 0, height: -8 },
                                shadowOpacity: 0.25,
                                shadowRadius: 20,
                                elevation: 18,
                            }}
                        >
                            {/* Drag Pill */}
                            <View style={{ alignSelf: 'center', width: 42, height: 4.5, borderRadius: 3, backgroundColor: '#CBD5E1', marginBottom: 14 }} />

                            {/* Header */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                    <LinearGradient
                                        colors={['#0B1636', '#142456']}
                                        style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D4941A' }}
                                    >
                                        <Ionicons name="people" size={18} color="#F5A623" />
                                    </LinearGradient>
                                    <View>
                                        <Text style={{ color: L.navyHeader, fontSize: 16, fontWeight: '900' }}>Switch Account</Text>
                                        <Text style={{ color: L.textMuted, fontSize: 11, fontWeight: '600' }}>
                                            Choose a saved profile or sign in to another
                                        </Text>
                                    </View>
                                </View>

                                <TouchableOpacity
                                    onPress={() => !switchingAccount && setShowSwitchModal(false)}
                                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}
                                >
                                    <Ionicons name="close" size={18} color={L.textSecondary} />
                                </TouchableOpacity>
                            </View>

                            {/* Current Active Account Card */}
                            <View
                                style={{
                                    backgroundColor: '#F8FAFC',
                                    borderRadius: 16,
                                    padding: 12,
                                    borderWidth: 1.5,
                                    borderColor: '#10B981',
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 10,
                                }}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    {profile?.avatar_url ? (
                                        <Image source={{ uri: profile.avatar_url }} style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: '#10B981' }} />
                                    ) : (
                                        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#0B1636', alignItems: 'center', justifyContent: 'center' }}>
                                            <Text style={{ color: '#F5A623', fontWeight: '900', fontSize: 15 }}>
                                                {(profile?.full_name || 'U').charAt(0).toUpperCase()}
                                            </Text>
                                        </View>
                                    )}
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: L.navyHeader, fontSize: 13.5, fontWeight: '800' }} numberOfLines={1}>
                                            {profile?.full_name || 'Active Account'}
                                        </Text>
                                        <Text style={{ color: L.textMuted, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                                            {profile?.email || profile?.phone || ''}
                                        </Text>
                                    </View>
                                </View>
                                <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#A7F3D0', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' }} />
                                    <Text style={{ color: '#059669', fontSize: 10, fontWeight: '900' }}>ACTIVE</Text>
                                </View>
                            </View>

                            {/* Other Saved Accounts on Device */}
                            {savedAccounts.filter((a) => a.id !== currentUserId).length > 0 && (
                                <View style={{ marginBottom: 12 }}>
                                    <Text style={{ color: L.textMuted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6, marginLeft: 2 }}>
                                        Saved Accounts on This Device
                                    </Text>
                                    <ScrollView style={{ maxHeight: 200 }} showsVerticalScrollIndicator={false}>
                                        {savedAccounts
                                            .filter((a) => a.id !== currentUserId)
                                            .map((acc) => (
                                                <View
                                                    key={acc.id}
                                                    style={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        backgroundColor: '#FFFFFF',
                                                        borderRadius: 14,
                                                        padding: 10,
                                                        borderWidth: 1,
                                                        borderColor: '#E2E8F0',
                                                        marginBottom: 8,
                                                        gap: 10,
                                                    }}
                                                >
                                                    <TouchableOpacity
                                                        disabled={switchingAccount}
                                                        onPress={() => handleSwitchToAccount(acc)}
                                                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                                                        activeOpacity={0.75}
                                                    >
                                                        {acc.avatar_url ? (
                                                            <Image source={{ uri: acc.avatar_url }} style={{ width: 38, height: 38, borderRadius: 19 }} />
                                                        ) : (
                                                            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BFDBFE' }}>
                                                                <Text style={{ color: '#1D4ED8', fontWeight: '900', fontSize: 14 }}>
                                                                    {(acc.full_name || acc.email || 'A').charAt(0).toUpperCase()}
                                                                </Text>
                                                            </View>
                                                        )}
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={{ color: L.navyHeader, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                                                                {acc.full_name}
                                                            </Text>
                                                            <Text style={{ color: L.textMuted, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                                                                {acc.email || acc.phone || acc.username}
                                                            </Text>
                                                        </View>
                                                        <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                                            <Text style={{ color: L.navyHeader, fontSize: 10.5, fontWeight: '800' }}>Switch</Text>
                                                        </View>
                                                    </TouchableOpacity>

                                                    <TouchableOpacity
                                                        disabled={switchingAccount}
                                                        onPress={() => handleRemoveSavedAccount(acc.id)}
                                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                                        style={{ padding: 4 }}
                                                    >
                                                        <Ionicons name="trash-outline" size={16} color="#94A3B8" />
                                                    </TouchableOpacity>
                                                </View>
                                            ))}
                                    </ScrollView>
                                </View>
                            )}

                            {/* Add / Sign In to Another Account CTA */}
                            <TouchableOpacity
                                disabled={switchingAccount}
                                onPress={() => handleSwitchToAccount(undefined)}
                                activeOpacity={0.85}
                                style={{ borderRadius: 16, overflow: 'hidden', marginTop: 2 }}
                            >
                                <LinearGradient
                                    colors={['#0B1636', '#142456']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={{
                                        paddingVertical: 14,
                                        paddingHorizontal: 16,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 8,
                                        borderWidth: 1.2,
                                        borderColor: '#D4941A',
                                        borderRadius: 16,
                                    }}
                                >
                                    {switchingAccount ? (
                                        <ActivityIndicator size="small" color="#F5A623" />
                                    ) : (
                                        <Ionicons name="person-add" size={17} color="#F5A623" />
                                    )}
                                    <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' }}>
                                        {switchingAccount ? 'Switching Account...' : 'Sign In / Add Another Account'}
                                    </Text>
                                </LinearGradient>
                            </TouchableOpacity>

                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 10 }}>
                                <Ionicons name="shield-checkmark" size={12} color="#10B981" />
                                <Text style={{ color: L.textMuted, fontSize: 10.5, fontWeight: '600' }}>
                                    Protected switch — password or biometrics required on login
                                </Text>
                            </View>
                        </Pressable>
                    </Pressable>
                </Modal>
            </View>
        </View>
    );
}
