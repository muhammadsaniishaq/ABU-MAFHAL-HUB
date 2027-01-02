import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useRef } from 'react';
import 'react-native-reanimated';
import { configureReanimatedLogger, ReanimatedLogLevel } from 'react-native-reanimated';
import { View, ActivityIndicator, LogBox, Platform, AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Linking from 'expo-linking';
import { isSystemPickerActive } from '../services/systemPickerTracker';

// Configure Reanimated Logger
configureReanimatedLogger({
    strict: false,
    level: ReanimatedLogLevel.warn,
});

// Suppress noisy logs
LogBox.ignoreLogs([
    'SafeAreaView has been deprecated',
    '[Reanimated] Reading from `value`',
    'setLayoutAnimationEnabledExperimental is currently a no-op',
    'AuthApiError: Invalid Refresh Token',
    '[AuthApiError: Invalid Refresh Token',
    'Invalid Refresh Token: Refresh Token Not Found',
    '[expo-av]: Expo AV has been deprecated',
]);

import { supabase, forceSignOut } from '../services/supabase';
import { Session } from '@supabase/supabase-js';
import { useColorScheme } from '@/hooks/useColorScheme';
import '../global.css';

// Web setup
if (typeof document !== 'undefined') {
  try {
    const styleId = 'global-outline-suppress';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        input, textarea, select, button, [contenteditable="true"] {
          outline: none !important;
          box-shadow: none !important;
          -webkit-tap-highlight-color: transparent !important;
        }
        *:focus {
          outline: none !important;
        }
      `;
      document.head.appendChild(style);
    }
  } catch (e) {}
}

// Auto-hide native splash immediately so screen never stays blank or frozen
if (Platform.OS !== 'web') {
  SplashScreen.hideAsync().catch(() => {});
  // Configure non-intrusive audio focus at startup so opening the app NEVER pauses or ducks background music
  import('expo-av')
    .then(({ Audio, InterruptionModeIOS, InterruptionModeAndroid }) => {
      Audio.setAudioModeAsync({
        playsInSilentModeIOS: false,
        staysActiveInBackground: false,
        interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
        interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: false,
      }).catch(() => {});
    })
    .catch(() => {});
}

import { useAppSettings } from '../hooks/useAppSettings';
import { usePushNotifications } from '../hooks/usePushNotifications';
import MaintenanceScreen from '../components/MaintenanceScreen';
import UpdateScreen from '../components/UpdateScreen';
import AdminIncomingCallOverlay from '../components/AdminIncomingCallOverlay';
import Constants from 'expo-constants';

function isVersionLower(currentVersion: string, targetVersion: string): boolean {
    if (!currentVersion || !targetVersion) return false;
    const cleanCurrent = currentVersion.replace(/^v/i, '').trim();
    const cleanTarget = targetVersion.replace(/^v/i, '').trim();
    if (cleanCurrent === cleanTarget) return false;
    const cParts = cleanCurrent.split('.').map(x => parseInt(x, 10) || 0);
    const tParts = cleanTarget.split('.').map(x => parseInt(x, 10) || 0);
    const maxLen = Math.max(cParts.length, tParts.length);
    for (let i = 0; i < maxLen; i++) {
        const c = cParts[i] || 0;
        const t = tParts[i] || 0;
        if (c < t) return true;
        if (c > t) return false;
    }
    return false;
}

const KNOWN_ADMIN_EMAILS = [
    'sale.abumafhal@gmail.com',
    'admin@abumafhal.com',
    'abumafhal@gmail.com'
];

const isUserAdmin = (role?: string | null, email?: string | null) => {
    if (role === 'admin' || role === 'super_admin') return true;
    const lowerEmail = email ? email.toLowerCase().trim() : '';
    if (!lowerEmail) return false;
    return KNOWN_ADMIN_EMAILS.includes(lowerEmail);
};

export default function RootLayout() {
    usePushNotifications();
    const colorScheme = useColorScheme();
    const [session, setSession] = useState<Session | null>(null);
    const [userRole, setUserRole] = useState<string | null>(null);
    const [authChecked, setAuthChecked] = useState(false);
    const [dismissedUpdate, setDismissedUpdate] = useState(false);
    const router = useRouter();
    const segments = useSegments();
    const { settings } = useAppSettings();

    const fetchUserRole = async (userId: string, userEmail?: string | null) => {
        try {
            const lowerEmail = userEmail ? userEmail.toLowerCase().trim() : '';
            const isAdminEmail = lowerEmail && KNOWN_ADMIN_EMAILS.includes(lowerEmail);

            const cachedRole = await AsyncStorage.getItem(`user_role_${userId}`);
            if (cachedRole && !userRole) {
                setUserRole(cachedRole);
            }

            const { data } = await supabase
                .from('profiles')
                .select('role, email')
                .eq('id', userId)
                .maybeSingle();
            
            let roleToSet = data?.role;
            const profileEmail = (data?.email || userEmail || '').toLowerCase().trim();
            const isConfirmedAdmin = profileEmail && KNOWN_ADMIN_EMAILS.includes(profileEmail);

            if (isConfirmedAdmin) {
                roleToSet = 'admin';
            } else if (!roleToSet) {
                roleToSet = 'user';
            }

            setUserRole(roleToSet);
            await AsyncStorage.setItem(`user_role_${userId}`, roleToSet);
        } catch (e) {}
    };

    useEffect(() => {
        let isMounted = true;

        const initAuth = async () => {
            try {
                let { data: { session }, error } = await supabase.auth.getSession();
                if (!isMounted) return;

                if (!session) {
                    const hasActive = await AsyncStorage.getItem('has_active_session');
                    if (hasActive === 'true') {
                        // Attempt a graceful refresh before assuming logged out
                        const refreshed = await supabase.auth.refreshSession().catch(() => ({ data: { session: null }, error: null }));
                        if (refreshed?.data?.session) {
                            session = refreshed.data.session;
                            error = null;
                        }
                    }
                }

                if (error) {
                    // Only force sign out if refresh token was explicitly revoked/invalid
                    if (error.message?.includes('Refresh Token Not Found') || error.message?.includes('invalid_grant')) {
                        await forceSignOut();
                        await AsyncStorage.removeItem('has_active_session');
                        await AsyncStorage.removeItem('app_unlocked');
                    }
                    setSession(null);
                } else if (session?.user) {
                    setSession(session);
                    await AsyncStorage.setItem('has_active_session', 'true');
                    const cached = await AsyncStorage.getItem(`user_role_${session.user.id}`);
                    if (cached) setUserRole(cached);
                    fetchUserRole(session.user.id, session.user.email);
                } else {
                    await AsyncStorage.removeItem('has_active_session');
                    await AsyncStorage.removeItem('app_unlocked');
                    setSession(null);
                }
            } catch (err) {
                console.warn('Init auth notice:', err);
            } finally {
                if (isMounted) setAuthChecked(true);
                if (Platform.OS !== 'web') SplashScreen.hideAsync().catch(() => {});
            }
        };

        initAuth();

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
            if (!isMounted) return;

            // Prevent blank INITIAL_SESSION from unseating an already loaded session during refresh
            if (_event === 'INITIAL_SESSION') {
                if (session?.user) {
                    setSession(session);
                    await AsyncStorage.setItem('has_active_session', 'true');
                    // Do not set app_unlocked on INITIAL_SESSION so PIN unlock is required on app cold start
                    const cached = await AsyncStorage.getItem(`user_role_${session.user.id}`);
                    if (cached) setUserRole(cached);
                    fetchUserRole(session.user.id, session.user.email);
                    setAuthChecked(true);
                }
                return;
            }

            if (_event === 'SIGNED_OUT') {
                setSession(null);
                setUserRole(null);
                await AsyncStorage.removeItem('has_active_session');
                await AsyncStorage.removeItem('app_unlocked');
                await AsyncStorage.removeItem('saved_user_identifier');
                setAuthChecked(true);
                if (Platform.OS === 'web') {
                    if (typeof window !== 'undefined') window.location.replace('/landing.html');
                    else router.replace('/splash' as any);
                } else {
                    router.replace('/splash' as any);
                }
                return;
            }

            if (session?.user) {
                setSession(session);
                await AsyncStorage.setItem('has_active_session', 'true');
                await AsyncStorage.setItem('app_unlocked', 'true');
                const cached = await AsyncStorage.getItem(`user_role_${session.user.id}`);
                if (cached) setUserRole(cached);
                fetchUserRole(session.user.id, session.user.email);
            }
            setAuthChecked(true);
        });

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    }, []);

    // Global Deep Link Auth Handler for Native App (OAuth redirects)
    useEffect(() => {
        if (Platform.OS === 'web') return;

        const handleAuthDeepLink = async (url: string) => {
            if (!url) return;
            try {
                const normalized = url.replace('#', '?');
                let code: string | null = null;
                let accessToken: string | null = null;
                let refreshToken: string | null = null;

                try {
                    const u = new URL(normalized);
                    code = u.searchParams.get('code');
                    accessToken = u.searchParams.get('access_token');
                    refreshToken = u.searchParams.get('refresh_token');
                    const refParam = u.searchParams.get('ref') || u.searchParams.get('referral') || u.searchParams.get('referrer') || u.searchParams.get('code');
                    if (refParam && typeof refParam === 'string' && refParam.trim()) {
                        let cleanRef = refParam.trim();
                        if (cleanRef.includes('ref=')) {
                            const m = cleanRef.match(/ref=([A-Za-z0-9_-]+)/i);
                            if (m && m[1]) cleanRef = m[1];
                        }
                        AsyncStorage.setItem('pending_referral_code', cleanRef.toUpperCase()).catch(() => {});
                    }
                } catch {
                    const parsed = Linking.parse(normalized);
                    const q = parsed.queryParams || {};
                    code = Array.isArray(q.code) ? q.code[0] : (q.code as string);
                    accessToken = Array.isArray(q.access_token) ? q.access_token[0] : (q.access_token as string);
                    refreshToken = Array.isArray(q.refresh_token) ? q.refresh_token[0] : (q.refresh_token as string);
                    const rawRef = q.ref || q.referral || q.referrer || q.code;
                    const refParam = Array.isArray(rawRef) ? rawRef[0] : (rawRef as string);
                    if (refParam && typeof refParam === 'string' && refParam.trim()) {
                        let cleanRef = refParam.trim();
                        if (cleanRef.includes('ref=')) {
                            const m = cleanRef.match(/ref=([A-Za-z0-9_-]+)/i);
                            if (m && m[1]) cleanRef = m[1];
                        }
                        AsyncStorage.setItem('pending_referral_code', cleanRef.toUpperCase()).catch(() => {});
                    }
                }

                const isRecoveryFlow = normalized.includes('type=recovery') || normalized.includes('reset-password');
                const targetRedirect = isRecoveryFlow ? '/(auth)/reset-password' : '/dashboard';

                if (code) {
                    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
                    if (!error && data?.session) {
                        await AsyncStorage.setItem('has_active_session', 'true');
                        await AsyncStorage.setItem('app_unlocked', 'true');
                        setSession(data.session);
                        router.replace(targetRedirect as any);
                    }
                } else if (accessToken && refreshToken) {
                    const { data, error } = await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken,
                    });
                    if (!error && data?.session) {
                        await AsyncStorage.setItem('has_active_session', 'true');
                        await AsyncStorage.setItem('app_unlocked', 'true');
                        setSession(data.session);
                        router.replace(targetRedirect as any);
                    }
                }
            } catch (err) {
                console.warn('Auth deep link processing error:', err);
            }
        };

        const sub = Linking.addEventListener('url', ({ url }) => {
            handleAuthDeepLink(url);
        });

        Linking.getInitialURL().then((url) => {
            if (url) handleAuthDeepLink(url);
        });

        return () => sub.remove();
    }, []);

    // Strict Security PIN Lock on native app exit/minimize
    useEffect(() => {
        if (Platform.OS === 'web') return;

        let backgroundTimestamp = 0;

        const subscription = AppState.addEventListener('change', async (nextAppState) => {
            // NEVER lock on 'inactive'! (Happens on permission prompts, notifications, Face ID, system pickers)
            if (nextAppState === 'background') {
                if (isSystemPickerActive()) {
                    // User is actively choosing an image, video, or document - do not set background lock
                    return;
                }
                backgroundTimestamp = Date.now();
            } else if (nextAppState === 'active') {
                if (isSystemPickerActive()) {
                    // Returned from system media/file picker - maintain session without prompt
                    return;
                }

                // If minimized to background for more than configured interval, prompt PIN unlock
                const elapsedSeconds = backgroundTimestamp > 0 ? (Date.now() - backgroundTimestamp) / 1000 : 0;
                backgroundTimestamp = 0;

                const savedInterval = await AsyncStorage.getItem('app_auto_lock_interval');
                const lockThreshold = savedInterval !== null ? Number(savedInterval) : 60;

                if (elapsedSeconds >= lockThreshold) {
                    AsyncStorage.removeItem('app_unlocked').catch(() => {});
                    AsyncStorage.getItem('has_active_session').then(async (hasActive) => {
                        if (hasActive === 'true') {
                            const unlocked = await AsyncStorage.getItem('app_unlocked');
                            if (unlocked !== 'true') {
                                const currentScreen = segments[segments.length - 1] || 'index';
                                if (currentScreen !== 'pin' && currentScreen !== 'pin-setup' && currentScreen !== 'otp' && currentScreen !== 'login' && currentScreen !== 'signup') {
                                    // Save the active route path so PIN unlock returns here
                                    const fullPath = segments.length > 0 ? '/' + segments.join('/') : '/dashboard';
                                    await AsyncStorage.setItem('pin_return_path', fullPath).catch(() => {});
                                    router.replace('/(auth)/pin' as any);
                                }
                            }
                        }
                    }).catch(() => {});
                }
            }
        });
        return () => subscription.remove();
    }, [segments]);

    // Rock-solid Route Guard
    useEffect(() => {
        if (!authChecked) return;

        const currentScreen = segments[segments.length - 1] || 'index';
        const authScreens = ['login', 'signup', 'pin', 'pin-setup', 'otp', 'reset-password', 'complete-profile'];
        const isAuthGroup = segments.includes('(auth)') || authScreens.includes(currentScreen);
        const isManagementGroup = segments.includes('manage') || segments[0] === 'manage' || segments[0] === '(manage)';
        const publicScreens = ['index', 'splash', 'onboarding', 'privacy', 'terms', 'signup', 'login'];
        const isPublicScreen = publicScreens.includes(currentScreen);

        if (session?.user) {
            const isAdmin = isUserAdmin(userRole, session.user?.email);

            (async () => {
                const userId = session.user.id;
                const storedUnlocked = await AsyncStorage.getItem('app_unlocked');
                const unlocked = Platform.OS === 'web' ? 'true' : storedUnlocked;

                // 1. Fetch user profile to verify required contact info (Phone & WhatsApp) and PIN
                let profileData: any = null;
                try {
                    const { data } = await supabase
                        .from('profiles')
                        .select('phone, whatsapp_number, transaction_pin')
                        .eq('id', userId)
                        .maybeSingle();
                    profileData = data;
                } catch (e) {}

                // 2. Mandatory Gate: Missing Phone or WhatsApp -> Must Complete Profile first
                const hasPhone = profileData?.phone && profileData.phone.trim().length >= 10;
                const hasWhatsapp = profileData?.whatsapp_number && profileData.whatsapp_number.trim().length >= 10;
                if (!hasPhone || !hasWhatsapp) {
                    if (currentScreen !== 'complete-profile' && currentScreen !== 'otp' && currentScreen !== 'login') {
                        router.replace('/(auth)/complete-profile' as any);
                    }
                    return;
                }

                // 3. User has contact info, now check 4-digit Transaction PIN
                let localPin: string | null = null;
                if (Platform.OS === 'web') {
                    if (typeof window !== 'undefined' && window.sessionStorage) {
                        localPin = window.sessionStorage.getItem(`user_transaction_pin_${userId}`) || window.sessionStorage.getItem('user_transaction_pin');
                    }
                    if (!localPin) {
                        localPin = await AsyncStorage.getItem(`user_transaction_pin_${userId}`) || await AsyncStorage.getItem('user_transaction_pin');
                    }
                } else {
                    localPin = await SecureStore.getItemAsync(`user_transaction_pin_${userId}`) || await SecureStore.getItemAsync('user_transaction_pin');
                }

                if (!localPin && profileData?.transaction_pin) {
                    localPin = String(profileData.transaction_pin);
                    if (Platform.OS === 'web') {
                        if (typeof window !== 'undefined' && window.sessionStorage) {
                            window.sessionStorage.setItem(`user_transaction_pin_${userId}`, localPin);
                        }
                    } else {
                        await SecureStore.setItemAsync(`user_transaction_pin_${userId}`, localPin);
                    }
                }

                // 4. Missing PIN -> Must complete PIN Setup
                if (!localPin && !profileData?.transaction_pin) {
                    if (currentScreen !== 'pin-setup' && currentScreen !== 'otp' && currentScreen !== 'complete-profile') {
                        router.replace('/(auth)/pin-setup' as any);
                    }
                    return;
                }

                // 5. User has PIN, but app is LOCKED -> Prompt PIN unlock
                if (unlocked !== 'true') {
                    if (currentScreen !== 'pin' && currentScreen !== 'pin-setup' && currentScreen !== 'otp' && currentScreen !== 'complete-profile' && currentScreen !== 'login') {
                        router.replace('/(auth)/pin' as any);
                    }
                    return;
                }

                // 6. User HAS PIN and app IS UNLOCKED -> Route to Dashboard
                if (isAuthGroup && !['otp', 'pin-setup', 'pin', 'complete-profile'].includes(currentScreen)) {
                    router.replace('/dashboard' as any);
                } else if (isManagementGroup && !isAdmin) {
                    router.replace('/dashboard' as any);
                } else if (currentScreen === 'splash' || currentScreen === 'onboarding') {
                    if (unlocked !== 'true') {
                        router.replace('/(auth)/pin' as any);
                    } else {
                        router.replace('/dashboard' as any);
                    }
                }
            })().catch(() => {});
        } else {
            if (!isPublicScreen && !isAuthGroup) {
                if (Platform.OS === 'web') {
                    if (typeof window !== 'undefined') {
                        window.location.replace('/landing.html');
                    } else {
                        router.replace('/');
                    }
                } else {
                    router.replace('/');
                }
            }
        }
    }, [session, userRole, authChecked, segments]);

    const isAdmin = userRole === 'admin' || userRole === 'super_admin';

    const currentAppVersion = 
        Constants?.nativeAppVersion || 
        Constants?.expoConfig?.version || 
        (Constants as any)?.manifest2?.extra?.expoClient?.version || 
        '1.0.7';
    const minRequiredVersion = settings?.min_app_version || '1.0.4';
    const rawLatestVersion = settings?.latest_app_version || minRequiredVersion;
    const latestAvailableVersion = isVersionLower(rawLatestVersion, minRequiredVersion)
        ? minRequiredVersion
        : rawLatestVersion;

    const isBelowMinimum = isVersionLower(currentAppVersion, minRequiredVersion);
    const isOutdated = isVersionLower(currentAppVersion, latestAvailableVersion);
    const isManaging = segments?.[0] === 'manage';

    // Crucial Bug Fix: An update screen must ONLY be shown if an update is ACTUALLY needed!
    // (i.e. user's current installed version is lower than latest or below minimum).
    // force_app_update dictates whether the user is forced to update without dismissal.
    // It should NEVER block a user who has already updated to the latest version!
    const hasUpdateAvailable = isBelowMinimum || isOutdated;
    const isForced = Boolean(settings?.force_app_update || isBelowMinimum);

    const shouldShowUpdate = Platform.OS !== 'web' && !isManaging && hasUpdateAvailable && (!dismissedUpdate || isForced);

    if (shouldShowUpdate) {
        return (
            <UpdateScreen 
                currentVersion={currentAppVersion}
                latestVersion={latestAvailableVersion}
                playStoreUrl={settings?.play_store_url}
                appStoreUrl={settings?.app_store_url}
                apkDownloadUrl={settings?.apk_download_url}
                message={settings?.app_update_message}
                isForced={isForced}
                logoUrl={settings?.app_logo || settings?.app_logo_icon}
                onDismiss={() => setDismissedUpdate(true)}
            />
        );
    }

    if (settings?.maintenance_mode && !isAdmin) {
        return <MaintenanceScreen />;
    }

    return (
        <SafeAreaProvider>
            <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
                <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="index" options={{ headerShown: false }} />
                    <Stack.Screen name="splash" options={{ headerShown: false }} />
                    <Stack.Screen name="onboarding" options={{ headerShown: false }} />
                    <Stack.Screen name="privacy" options={{ headerShown: false }} />
                    <Stack.Screen name="terms" options={{ headerShown: false }} />
                    <Stack.Screen name="manage" options={{ headerShown: false }} />
                    <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                    <Stack.Screen name="(app)" options={{ headerShown: false }} />
                </Stack>
                <AdminIncomingCallOverlay userId={session?.user?.id} isAdmin={isAdmin} />
                <StatusBar style="auto" />
            </ThemeProvider>
        </SafeAreaProvider>
    );
}
