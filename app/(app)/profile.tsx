import { 
    View, Text, TouchableOpacity, ScrollView, Image, Alert, 
    ActivityIndicator, Platform, RefreshControl, Animated 
} from 'react-native';
import { useAppSettings } from '../../hooks/useAppSettings';
import { Stack, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { supabase, forceSignOut } from '../../services/supabase';
import { useState, useCallback, useEffect, useRef } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { decode } from 'base64-arraybuffer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ratingService } from '../../services/ratingService';

const CACHE_KEY = '@profile_data_v11';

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
    const heroShimmer = useRef(new Animated.Value(-1)).current;

    useEffect(() => {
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
        loadAllData();
    }, []);

    const showToast = (msg: string) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 2500);
    };

    const loadCachedData = async () => {
        try {
            const cachedStr = await AsyncStorage.getItem(CACHE_KEY);
            if (cachedStr) {
                const cached = JSON.parse(cachedStr);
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
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            fetchProfileData(user.id);
            fetchVirtualAccount(user.id);
            fetchTransactionCount(user.id);
            fetchUnreadNotifications(user.id);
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
                saveCache({ profile: data });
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
        await forceSignOut();
        if (Platform.OS === 'web') {
            window.location.href = '/landing.html';
        } else {
            router.replace('/splash' as any);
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

    return (
        <View style={{ flex: 1, backgroundColor: L.bg, alignItems: 'center' }}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* Executive Viewport Shell (100% on Mobile, Max 920px on Web/Tablet) */}
            <View style={{ flex: 1, width: '100%', maxWidth: 920, backgroundColor: L.bg }}>
                
                {/* Micro Toast */}
                {toastMsg && (
                    <View style={{ 
                        position: 'absolute', 
                        top: insets.top + 8, 
                        left: 16, 
                        right: 16, 
                        zIndex: 99, 
                        backgroundColor: L.navyHeader, 
                        borderColor: L.gold, 
                        borderWidth: 1.2, 
                        borderRadius: 12, 
                        paddingHorizontal: 14, 
                        paddingVertical: 8, 
                        flexDirection: 'row', 
                        alignItems: 'center', 
                        gap: 8, 
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 3 },
                        shadowOpacity: 0.2,
                        shadowRadius: 5,
                        elevation: 10 
                    }}>
                        <Ionicons name="sparkles" size={15} color={L.gold} />
                        <Text style={{ color: L.goldBg, fontWeight: '700', fontSize: 12, flex: 1 }}>{toastMsg}</Text>
                    </View>
                )}

                {/* 1. ROYAL MIDNIGHT & 24K GOLD HEADER (Fixed Top) */}
                <LinearGradient
                    colors={['#060B1E', '#0D1636', '#142258']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{ 
                        paddingTop: insets.top + 4, 
                        paddingBottom: 12, 
                        paddingHorizontal: 16, 
                        borderBottomLeftRadius: 22, 
                        borderBottomRightRadius: 22, 
                        borderBottomWidth: 1.6, 
                        borderColor: L.goldBorder,
                        shadowColor: '#060B1E',
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.2,
                        shadowRadius: 10,
                        elevation: 8,
                        zIndex: 10,
                        overflow: 'hidden',
                    }}
                >
                    {/* 3D Animated Shimmer & Sweeping Gold Ribbon Decorations */}
                    <LinearGradient
                        colors={['rgba(245, 166, 35, 0.35)', 'rgba(217, 119, 6, 0.05)']}
                        start={{ x: 0, y: 1 }}
                        end={{ x: 1, y: 0 }}
                        pointerEvents="none"
                        style={{ position: 'absolute', right: -40, bottom: -25, width: 220, height: 110, borderRadius: 55, transform: [{ rotate: '-18deg' }] }}
                    />
                    <View pointerEvents="none" style={{ position: 'absolute', right: -30, top: -30, width: 130, height: 130, borderRadius: 65, borderWidth: 12, borderColor: 'rgba(245, 166, 35, 0.12)' }} />
                    <View pointerEvents="none" style={{ position: 'absolute', left: -24, bottom: -28, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255, 255, 255, 0.04)' }} />
                    <Animated.View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            top: -60,
                            bottom: -60,
                            width: 70,
                            backgroundColor: 'rgba(255, 255, 255, 0.07)',
                            transform: [
                                { translateX: heroShimmer.interpolate({ inputRange: [-1, 1.5], outputRange: [-220, 420] }) },
                                { rotate: '22deg' },
                            ],
                        }}
                    />
                    {/* Header Navigation Bar */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                        <TouchableOpacity 
                            onPress={() => router.back()} 
                            style={{ 
                                width: 32, 
                                height: 32, 
                                borderRadius: 9, 
                                backgroundColor: 'rgba(255,255,255,0.08)', 
                                borderWidth: 1, 
                                borderColor: L.goldBorder, 
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                        >
                            <Ionicons name="arrow-back" size={16} color="#FFFFFF" />
                        </TouchableOpacity>

                        <View style={{ alignItems: 'center' }}>
                            <Image
                                source={require('../../assets/images/abumafhal_sub_3d.png')}
                                style={{ width: 150, height: 36 }}
                                resizeMode="contain"
                            />
                            <Text style={{ fontSize: 10, fontWeight: '700', color: '#E2E8F0', letterSpacing: 0.6, marginTop: -2 }}>
                                Profile Hub
                            </Text>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <TouchableOpacity 
                                onPress={() => router.push('/notifications')} 
                                style={{ 
                                    width: 32, 
                                    height: 32, 
                                    borderRadius: 9, 
                                    backgroundColor: 'rgba(255,255,255,0.08)', 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 1, 
                                    borderColor: 'rgba(255,255,255,0.18)' 
                                }}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                                <Ionicons name="notifications-outline" size={16} color="#FFFFFF" />
                                {unreadCount > 0 && (
                                    <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: L.gold, width: 7, height: 7, borderRadius: 3.5 }} />
                                )}
                            </TouchableOpacity>

                            <TouchableOpacity 
                                onPress={() => router.push('/edit-profile')} 
                                style={{ 
                                    width: 32, 
                                    height: 32, 
                                    borderRadius: 9, 
                                    backgroundColor: 'rgba(255,255,255,0.08)', 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 1, 
                                    borderColor: L.goldBorder 
                                }}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                                <Ionicons name="pencil" size={14} color={L.gold} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* User Identity Hero Row */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <View style={{ position: 'relative' }}>
                            <LinearGradient
                                colors={[L.goldLight, L.gold, L.goldDk]}
                                style={{ width: 54, height: 54, borderRadius: 27, padding: 2, alignItems: 'center', justifyContent: 'center' }}
                            >
                                <View style={{ width: 50, height: 50, borderRadius: 25, overflow: 'hidden', backgroundColor: L.navyHeader }}>
                                    {profile?.avatar_url && typeof profile.avatar_url === 'string' && profile.avatar_url.trim().length > 5 ? (
                                        <Image source={{ uri: profile.avatar_url }} style={{ width: '100%', height: '100%' }} />
                                    ) : (
                                        <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: L.navyMid }}>
                                            <Text style={{ fontSize: 18, fontWeight: '800', color: L.gold }}>
                                                {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
                                            </Text>
                                        </View>
                                    )}
                                </View>
                            </LinearGradient>

                            <TouchableOpacity 
                                onPress={pickImage} 
                                style={{ 
                                    position: 'absolute', 
                                    bottom: -2, 
                                    right: -2, 
                                    backgroundColor: L.gold, 
                                    width: 19, 
                                    height: 19, 
                                    borderRadius: 9.5, 
                                    alignItems: 'center', 
                                    justifyContent: 'center', 
                                    borderWidth: 1.5, 
                                    borderColor: L.navyHeader 
                                }}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                                {uploading ? (
                                    <ActivityIndicator size="small" color={L.navyHeader} />
                                ) : (
                                    <Ionicons name="camera" size={10} color={L.navyHeader} />
                                )}
                            </TouchableOpacity>
                        </View>

                        <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' }} numberOfLines={1}>
                                    {profile?.full_name || 'System User'}
                                </Text>
                                {profile?.role === 'admin' ? (
                                    <View style={{ backgroundColor: L.gold, paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4 }}>
                                        <Text style={{ color: L.navyHeader, fontSize: 7.5, fontWeight: '900' }}>ADMIN</Text>
                                    </View>
                                ) : (
                                    <Ionicons name="checkmark-circle" size={14} color={L.emerald} />
                                )}
                            </View>

                            <Text style={{ color: '#CBD5E1', fontSize: 10, fontWeight: '600', marginTop: 1 }} numberOfLines={1}>
                                {profile?.email || 'No Email Set'} {profile?.phone ? `• ${profile.phone}` : ''}
                            </Text>

                            {/* Copyable ID & KYC Pill Row */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                <TouchableOpacity 
                                    onPress={() => copyToClipboard(profile?.custom_id || profile?.username, 'User ID')} 
                                    style={{ 
                                        backgroundColor: 'rgba(255,255,255,0.12)', 
                                        paddingHorizontal: 6.5, 
                                        paddingVertical: 2, 
                                        borderRadius: 5, 
                                        flexDirection: 'row', 
                                        alignItems: 'center', 
                                        gap: 3 
                                    }}
                                >
                                    <Ionicons name="copy-outline" size={9.5} color={L.gold} />
                                    <Text style={{ color: L.gold, fontSize: 8.5, fontWeight: '800' }}>
                                        ID: {profile?.custom_id || profile?.username || 'AM-USER'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity 
                                    onPress={() => router.push('/kyc')} 
                                    style={{ 
                                        backgroundColor: Number(profile?.kyc_tier || 0) >= 2 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 166, 35, 0.2)', 
                                        paddingHorizontal: 6.5, 
                                        paddingVertical: 2, 
                                        borderRadius: 5, 
                                        borderWidth: 1, 
                                        borderColor: Number(profile?.kyc_tier || 0) >= 2 ? L.emeraldBorder : L.goldBorder,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 3
                                    }}
                                >
                                    <Ionicons 
                                        name={Number(profile?.kyc_tier || 0) >= 2 ? "shield-checkmark" : "shield-outline"} 
                                        size={9.5} 
                                        color={Number(profile?.kyc_tier || 0) >= 2 ? L.emerald : L.gold} 
                                    />
                                    <Text style={{ color: Number(profile?.kyc_tier || 0) >= 2 ? L.emerald : L.gold, fontSize: 8.5, fontWeight: '800' }}>
                                        {tierLimitText(profile?.kyc_tier)}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </LinearGradient>

                {/* 2. BODY CONTENT (Evenly Distributed & Proportioned, Lands Perfectly Above Bottom Bar) */}
                <ScrollView 
                    style={{ flex: 1 }} 
                    bounces={false}
                    showsVerticalScrollIndicator={false} 
                    contentContainerStyle={{ 
                        flexGrow: 1, 
                        justifyContent: 'space-between',
                        paddingHorizontal: 12,
                        paddingTop: 10,
                        paddingBottom: Platform.OS === 'ios' ? 95 : 85 
                    }}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={L.gold} />
                    }
                >
                    {/* PANEL A: DARK NAVY GOLD-BORDERED WALLET CARD */}
                    <LinearGradient
                        colors={['#0B1636', '#142456']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            borderRadius: 18,
                            padding: 14,
                            borderWidth: 1.5,
                            borderColor: '#D4941A',
                            shadowColor: '#070E24',
                            shadowOffset: { width: 0, height: 6 },
                            shadowOpacity: 0.22,
                            shadowRadius: 10,
                            elevation: 6,
                        }}
                    >
                        {/* Balance & Stats Row */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }}>
                            <View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                    <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 10.5, fontWeight: '700' }}>
                                        Wallet Balance
                                    </Text>
                                    <TouchableOpacity onPress={() => setShowBalance(!showBalance)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                        <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={13} color="rgba(255,255,255,0.75)" />
                                    </TouchableOpacity>
                                </View>
                                <Text style={{ color: '#FFFFFF', fontSize: 21, fontWeight: '900', marginTop: 2 }}>
                                    {showBalance ? `₦${Number(profile?.balance || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦••••••••'}
                                </Text>
                            </View>

                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <View style={{ backgroundColor: 'rgba(34,197,94,0.18)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(74,222,128,0.4)', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#4ADE80' }} />
                                    <Text style={{ color: '#4ADE80', fontSize: 10, fontWeight: '800' }}>Active</Text>
                                </View>

                                <View style={{ backgroundColor: 'rgba(255,255,255,0.10)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
                                    <Text style={{ color: '#E2E8F0', fontSize: 10, fontWeight: '800' }}>{txCount} Trx</Text>
                                </View>
                            </View>
                        </View>

                        {/* 2 Quick Action Buttons */}
                        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingTop: 12, paddingBottom: 6 }}>
                            {[
                                { label: 'Fund Wallet', icon: 'wallet', route: '/(app)/wallet' },
                                { label: 'Transactions', icon: 'receipt', route: '/(app)/history' },
                            ].map(act => (
                                <TouchableOpacity
                                    key={act.label}
                                    onPress={() => router.push(act.route as any)}
                                    style={{ alignItems: 'center', gap: 5 }}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name={act.icon as any} size={20} color="#F5A623" />
                                    <Text style={{ color: '#F8FAFC', fontSize: 10, fontWeight: '700' }}>{act.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Dedicated Virtual Bank Deposit Account Section */}
                        <View style={{ paddingTop: 9 }}>
                            {virtualAcc ? (
                                <View style={{ backgroundColor: '#F8FAFC', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#EDF2F7', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <View style={{ flex: 1 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                            <Ionicons name="card" size={13} color={L.goldAmber} />
                                            <Text style={{ color: L.navyHeader, fontSize: 9.5, fontWeight: '900', textTransform: 'uppercase' }}>
                                                {virtualAcc.bank_name || 'Wema Bank / Payvessel'}
                                            </Text>
                                        </View>
                                        <Text style={{ color: L.navyHeader, fontSize: 14, fontWeight: '900', letterSpacing: 1.2, marginTop: 2, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>
                                            {virtualAcc.account_number}
                                        </Text>
                                        <Text style={{ color: L.textMuted, fontSize: 8.5, fontWeight: '600' }} numberOfLines={1}>
                                            Auto-Credit Deposit • {virtualAcc.account_name || profile.full_name}
                                        </Text>
                                    </View>

                                    <TouchableOpacity 
                                        onPress={() => copyToClipboard(virtualAcc.account_number, 'Account Number')} 
                                        style={{ 
                                            backgroundColor: L.navyHeader, 
                                            paddingHorizontal: 10, 
                                            paddingVertical: 5, 
                                            borderRadius: 7, 
                                            borderWidth: 1, 
                                            borderColor: L.gold,
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            gap: 4
                                        }}
                                    >
                                        <Ionicons name="copy-outline" size={11} color={L.gold} />
                                        <Text style={{ color: L.gold, fontWeight: '900', fontSize: 9.5 }}>COPY</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <TouchableOpacity 
                                    onPress={() => router.push('/kyc')} 
                                    style={{ backgroundColor: L.goldBg, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: L.goldAmber, fontWeight: '900', fontSize: 10.5 }}>Activate Virtual Bank Account</Text>
                                        <Text style={{ color: L.textSecondary, fontSize: 8.5, marginTop: 1 }}>Verify Tier 2 (BVN/NIN) to receive instant auto-credit account</Text>
                                    </View>
                                    <Ionicons name="arrow-forward" size={14} color={L.goldAmber} />
                                </TouchableOpacity>
                            )}
                        </View>
                    </LinearGradient>

                    {/* PANEL B: 4 BALANCED QUICK TOUCH ACTION CHIPS */}
                    <View style={{ flexDirection: 'row', gap: 7 }}>
                        <TouchableOpacity 
                            onPress={() => router.push('/profile-details')} 
                            style={{ 
                                flex: 1, 
                                backgroundColor: L.card, 
                                paddingVertical: 9, 
                                borderRadius: 12, 
                                borderWidth: 1, 
                                borderColor: L.cardBorder, 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                gap: 3,
                                elevation: 1 
                            }}
                        >
                            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: L.blueBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.blueBorder }}>
                                <Ionicons name="person" size={15} color={L.blue} />
                            </View>
                            <Text style={{ color: L.navyHeader, fontSize: 10, fontWeight: '800' }}>Profile</Text>
                            <Text style={{ color: L.textMuted, fontSize: 8, fontWeight: '600' }}>Details</Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                            onPress={() => router.push('/kyc')} 
                            style={{ 
                                flex: 1, 
                                backgroundColor: L.card, 
                                paddingVertical: 9, 
                                borderRadius: 12, 
                                borderWidth: 1, 
                                borderColor: L.cardBorder, 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                gap: 3,
                                elevation: 1 
                            }}
                        >
                            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: L.goldBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.goldBorder }}>
                                <Ionicons name="shield-checkmark" size={15} color={L.goldAmber} />
                            </View>
                            <Text style={{ color: L.navyHeader, fontSize: 10, fontWeight: '800' }}>KYC Hub</Text>
                            <Text style={{ color: L.textMuted, fontSize: 8, fontWeight: '600' }}>Upgrade</Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                            onPress={() => router.push('/referrals')} 
                            style={{ 
                                flex: 1, 
                                backgroundColor: L.card, 
                                paddingVertical: 9, 
                                borderRadius: 12, 
                                borderWidth: 1, 
                                borderColor: L.cardBorder, 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                gap: 3,
                                elevation: 1 
                            }}
                        >
                            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: L.emeraldBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.emeraldBorder }}>
                                <Ionicons name="gift" size={15} color={L.emerald} />
                            </View>
                            <Text style={{ color: L.navyHeader, fontSize: 10, fontWeight: '800' }}>Earn ₦500</Text>
                            <Text style={{ color: L.textMuted, fontSize: 8, fontWeight: '600' }}>Rewards</Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                            onPress={() => router.push('/support')} 
                            style={{ 
                                flex: 1, 
                                backgroundColor: L.card, 
                                paddingVertical: 9, 
                                borderRadius: 12, 
                                borderWidth: 1, 
                                borderColor: L.cardBorder, 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                gap: 3,
                                elevation: 1 
                            }}
                        >
                            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: L.purpleBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.purpleBorder }}>
                                <Ionicons name="chatbubbles" size={15} color={L.purple} />
                            </View>
                            <Text style={{ color: L.navyHeader, fontSize: 10, fontWeight: '800' }}>Support</Text>
                            <Text style={{ color: L.textMuted, fontSize: 8, fontWeight: '600' }}>24/7 Desk</Text>
                        </TouchableOpacity>
                    </View>

                    {/* PANEL C: UNIFIED SETTINGS & SECURITY COMMAND CARD */}
                    <View style={{ 
                        backgroundColor: L.card, 
                        borderRadius: 16, 
                        paddingHorizontal: 12, 
                        paddingVertical: 4, 
                        borderWidth: 1, 
                        borderColor: L.cardBorder, 
                        elevation: 1 
                    }}>
                        <Text style={{ color: L.navyHeader, fontSize: 9.5, fontWeight: '900', textTransform: 'uppercase', marginTop: 6, marginBottom: 2, letterSpacing: 0.5 }}>
                            Account & Security Command
                        </Text>

                        {/* 1. Profile Details (Opens Dedicated View Screen) */}
                        <TouchableOpacity 
                            onPress={() => router.push('/profile-details')} 
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 9, 
                                borderBottomWidth: 1, 
                                borderColor: '#F1F5F9' 
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' }}>
                                    <Ionicons name="person-outline" size={16} color={L.navyHeader} />
                                </View>
                                <View>
                                    <Text style={{ color: L.navyHeader, fontSize: 12, fontWeight: '800' }}>Profile Details</Text>
                                    <Text style={{ color: L.textMuted, fontSize: 9 }}>View verified credentials & personal information</Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={14} color={L.textMuted} />
                        </TouchableOpacity>

                        {/* 2. Consolidated Security Center (PIN, Password, Biometrics & 2FA) */}
                        <TouchableOpacity 
                            onPress={() => router.push('/security')} 
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 9 
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: L.emeraldBg, borderWidth: 1, borderColor: L.emeraldBorder, alignItems: 'center', justifyContent: 'center' }}>
                                    <Ionicons name="shield-checkmark" size={16} color={L.emerald} />
                                </View>
                                <View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <Text style={{ color: L.navyHeader, fontSize: 12, fontWeight: '800' }}>Security & Credentials</Text>
                                        <View style={{ backgroundColor: L.emeraldBg, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3 }}>
                                            <Text style={{ color: L.emerald, fontSize: 7.5, fontWeight: '900' }}>PROTECTED</Text>
                                        </View>
                                    </View>
                                    <Text style={{ color: L.textMuted, fontSize: 9 }}>4-digit PIN, login password, 2FA & biometrics</Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={14} color={L.textMuted} />
                        </TouchableOpacity>

                        {/* 3. Rate Us on Google Play Store */}
                        <TouchableOpacity 
                            onPress={() => ratingService.triggerPrompt({ force: true, actionName: 'Profile Menu' })} 
                            style={{ 
                                flexDirection: 'row', 
                                alignItems: 'center', 
                                justifyContent: 'space-between', 
                                paddingVertical: 9,
                                borderTopWidth: 1,
                                borderColor: '#F1F5F9'
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: L.goldBg, borderWidth: 1, borderColor: L.goldBorder, alignItems: 'center', justifyContent: 'center' }}>
                                    <Ionicons name="star" size={16} color={L.goldAmber} />
                                </View>
                                <View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <Text style={{ color: L.navyHeader, fontSize: 12, fontWeight: '800' }}>Rate on Google Play</Text>
                                        <View style={{ backgroundColor: L.goldBg, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, borderWidth: 1, borderColor: L.goldBorder }}>
                                            <Text style={{ color: L.goldAmber, fontSize: 7.5, fontWeight: '900' }}>5-STARS</Text>
                                        </View>
                                    </View>
                                    <Text style={{ color: L.textMuted, fontSize: 9 }}>Leave a 5-star review on Google Play Store</Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={14} color={L.textMuted} />
                        </TouchableOpacity>
                    </View>

                    {/* PANEL D: DARK NAVY & GOLD REFERRAL REWARDS BANNER */}
                    <LinearGradient
                        colors={['#0B1636', '#142456']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            borderRadius: 16,
                            paddingVertical: 12,
                            paddingHorizontal: 14,
                            borderWidth: 1,
                            borderColor: '#D4941A',
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(245,166,35,0.18)', justifyContent: 'center', alignItems: 'center' }}>
                                <Ionicons name="gift" size={20} color="#F5A623" />
                            </View>
                            <View>
                                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Referral Rewards</Text>
                                <Text style={{ color: '#F5A623', fontSize: 13.5, fontWeight: '900' }}>Earn ₦500 Cash</Text>
                            </View>
                        </View>

                        <TouchableOpacity
                            onPress={() => copyToClipboard(refLink, 'Referral Link')}
                            style={{
                                backgroundColor: '#F5A623',
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 16,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                            }}
                        >
                            <Ionicons name="people" size={13} color="#0B1636" />
                            <Text style={{ color: '#0B1636', fontSize: 11, fontWeight: '900' }}>Invite Friends ›</Text>
                        </TouchableOpacity>
                    </LinearGradient>

                    {/* PANEL E: LOG OUT & SWITCH ACCOUNT PILLS */}
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                        <TouchableOpacity
                            onPress={handleLogout}
                            style={{
                                flex: 1,
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                paddingVertical: 11,
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexDirection: 'row',
                                gap: 6,
                                borderWidth: 1.2,
                                borderColor: '#FCA5A5',
                            }}
                        >
                            <Ionicons name="power" size={15} color="#DC2626" />
                            <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 11.5 }}>
                                Log Out Account
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={handleLogout}
                            style={{
                                flex: 1,
                                backgroundColor: '#FFFFFF',
                                borderRadius: 20,
                                paddingVertical: 11,
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexDirection: 'row',
                                gap: 6,
                                borderWidth: 1.2,
                                borderColor: '#CBD5E1',
                            }}
                        >
                            <Ionicons name="sync" size={15} color="#0D1B3E" />
                            <Text style={{ color: '#0D1B3E', fontWeight: '800', fontSize: 11.5 }}>
                                Switch Account
                            </Text>
                        </TouchableOpacity>
                    </View>

                </ScrollView>
            </View>
        </View>
    );
}
