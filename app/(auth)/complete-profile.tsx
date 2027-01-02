import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    Alert,
    ActivityIndicator,
    StyleSheet,
    Modal,
    Switch,
    Animated,
    Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, forceSignOut } from '../../services/supabase';

const NIGERIAN_STATES = [
    'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
    'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT - Abuja', 'Gombe',
    'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
    'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
    'Taraba', 'Yobe', 'Zamfara'
];

/**
 * Robust Nigerian phone normalizer
 * Handles:
 * - 08012345678 (11 digits starting with 0)
 * - 8012345678  (10 digits without leading 0 -> adds 0)
 * - +2348012345678 (international with + -> converts to 080...)
 * - 2348012345678 (international without + -> converts to 080...)
 */
export function normalizeNigerianPhone(raw: string): { isValid: boolean; formatted: string; error?: string } {
    if (!raw || !raw.trim()) {
        return { isValid: false, formatted: '', error: 'Please enter your phone number.' };
    }
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('234')) {
        digits = '0' + digits.slice(3);
    }
    if (digits.length === 10 && !digits.startsWith('0')) {
        digits = '0' + digits;
    }
    if (digits.length === 11 && digits.startsWith('0')) {
        return { isValid: true, formatted: digits };
    }
    if (digits.length < 11) {
        return { isValid: false, formatted: digits, error: `Incomplete phone number (${digits.length}/11 digits). Please enter full 11 digits.` };
    }
    return { isValid: false, formatted: digits, error: 'Please enter a valid 11-digit phone number (e.g. 08012345678).' };
}

export default function CompleteProfileScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();

    const [userId, setUserId] = useState<string | null>(null);
    const [userEmail, setUserEmail] = useState<string>('');
    const [hasExistingPin, setHasExistingPin] = useState<boolean>(false);
    const [fullName, setFullName] = useState<string>('');
    const [username, setUsername] = useState<string>('');
    const [phone, setPhone] = useState<string>('');
    const [whatsappNumber, setWhatsappNumber] = useState<string>('');
    const [sameAsPhone, setSameAsPhone] = useState<boolean>(true);
    const [selectedState, setSelectedState] = useState<string>('Kano');
    const [showStateModal, setShowStateModal] = useState<boolean>(false);
    const [stateSearch, setStateSearch] = useState<string>('');
    const [focusedField, setFocusedField] = useState<string | null>(null);

    // Error & Notice banners
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    // Loading & Action states
    const [initialLoading, setInitialLoading] = useState<boolean>(true);
    const [submitting, setSubmitting] = useState<boolean>(false);

    // Server OTP Verification Modal State (ZERO manual WhatsApp URL bypass!)
    const [showOtpModal, setShowOtpModal] = useState<boolean>(false);
    const [otpCode, setOtpCode] = useState<string[]>(new Array(6).fill(''));
    const [otpLoading, setOtpLoading] = useState<boolean>(false);
    const [otpCountdown, setOtpCountdown] = useState<number>(60);
    const [deliveredChannelLabel, setDeliveredChannelLabel] = useState<string>('WhatsApp / SMS');
    const [activeWaTarget, setActiveWaTarget] = useState<string>('');
    const otpInputRefs = useRef<Array<TextInput | null>>([]);

    // 3D Luxury Motion Animations
    const heroFade = useRef(new Animated.Value(0)).current;
    const heroSlide = useRef(new Animated.Value(-14)).current;
    const cardFade = useRef(new Animated.Value(0)).current;
    const cardSlide = useRef(new Animated.Value(24)).current;
    const crestFloat = useRef(new Animated.Value(0)).current;
    const shimmerAnim = useRef(new Animated.Value(-1)).current;
    const progressAnim = useRef(new Animated.Value(0.2)).current;
    const otpScale = useRef(new Animated.Value(0.92)).current;

    useEffect(() => {
        loadUserProfile();
    }, []);

    useEffect(() => {
        if (initialLoading) return;
        const useNative = Platform.OS !== 'web';
        Animated.stagger(90, [
            Animated.parallel([
                Animated.timing(heroFade, { toValue: 1, duration: 380, useNativeDriver: useNative }),
                Animated.spring(heroSlide, { toValue: 0, friction: 7, tension: 65, useNativeDriver: useNative }),
            ]),
            Animated.parallel([
                Animated.timing(cardFade, { toValue: 1, duration: 420, useNativeDriver: useNative }),
                Animated.spring(cardSlide, { toValue: 0, friction: 7, tension: 60, useNativeDriver: useNative }),
            ]),
        ]).start();

        if (Platform.OS !== 'web') {
            const floatLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(crestFloat, { toValue: -5, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                    Animated.timing(crestFloat, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                ])
            );
            const shimmerLoop = Animated.loop(
                Animated.sequence([
                    Animated.timing(shimmerAnim, { toValue: 1.6, duration: 2800, useNativeDriver: true }),
                    Animated.delay(2200),
                    Animated.timing(shimmerAnim, { toValue: -1, duration: 0, useNativeDriver: true }),
                ])
            );
            floatLoop.start();
            shimmerLoop.start();
            return () => {
                floatLoop.stop();
                shimmerLoop.stop();
            };
        }
    }, [initialLoading, heroFade, heroSlide, cardFade, cardSlide, crestFloat, shimmerAnim]);

    // Live completion progress calculation
    const nameValid = fullName.trim().length >= 3;
    const usernameValid = username.trim().replace(/[^a-z0-9_]/gi, '').length >= 3;
    const phoneValid = normalizeNigerianPhone(phone).isValid;
    const waValid = sameAsPhone ? phoneValid : normalizeNigerianPhone(whatsappNumber).isValid;
    const completionRatio = (Number(nameValid) + Number(usernameValid) + Number(phoneValid) + Number(waValid)) / 4;

    useEffect(() => {
        Animated.timing(progressAnim, {
            toValue: Math.max(0.12, completionRatio),
            duration: 280,
            useNativeDriver: false,
        }).start();
    }, [completionRatio, progressAnim]);

    useEffect(() => {
        if (showOtpModal) {
            otpScale.setValue(0.92);
            Animated.spring(otpScale, {
                toValue: 1,
                friction: 7,
                tension: 85,
                useNativeDriver: Platform.OS !== 'web',
            }).start();
        }
    }, [showOtpModal, otpScale]);

    useEffect(() => {
        let timer: any;
        if (showOtpModal && otpCountdown > 0) {
            timer = setInterval(() => setOtpCountdown((c) => c - 1), 1000);
        }
        return () => {
            if (timer) clearInterval(timer);
        };
    }, [showOtpModal, otpCountdown]);

    const notifyError = (title: string, message: string) => {
        setErrorMessage(message);
        if (Platform.OS !== 'web') {
            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
            Alert.alert(title, message);
        }
    };

    const loadUserProfile = async () => {
        try {
            let activeUser = (await supabase.auth.getSession()).data.session?.user || null;
            if (!activeUser) {
                activeUser = (await supabase.auth.getUser()).data.user || null;
            }

            if (!activeUser) {
                const cachedEmail = await AsyncStorage.getItem('pending_auth_email');
                if (cachedEmail) setUserEmail(cachedEmail);
                router.replace('/(auth)/login' as any);
                return;
            }

            setUserId(activeUser.id);
            setUserEmail(activeUser.email || '');

            const [localDone, localPin, profRes, cachedName, cachedUsername, cachedPhone] = await Promise.all([
                AsyncStorage.getItem(`@profile_completed_${activeUser.id}`).catch(() => null),
                AsyncStorage.getItem('user_transaction_pin').catch(() => null),
                supabase
                    .from('profiles')
                    .select('full_name, username, phone, whatsapp_number, state, phone_verified, whatsapp_verified, transaction_pin, transaction_pin_hash')
                    .eq('id', activeUser.id)
                    .maybeSingle(),
                AsyncStorage.getItem('pending_reg_full_name').catch(() => null),
                AsyncStorage.getItem('pending_reg_username').catch(() => null),
                AsyncStorage.getItem('pending_reg_phone').catch(() => null),
            ]);

            const profile = profRes?.data;
            const pinExists = Boolean(profile?.transaction_pin_hash || profile?.transaction_pin || localPin);
            setHasExistingPin(pinExists);

            // 🛡️ PERMANENT ONE-TIME GUARD: If user ALREADY completed profile, NEVER show this screen again!
            const existingPhoneDigits = String(profile?.phone || '').replace(/\D/g, '');
            const alreadyCompleted =
                localDone === '1' ||
                activeUser.user_metadata?.profile_completed === true ||
                profile?.phone_verified === true ||
                profile?.whatsapp_verified === true ||
                existingPhoneDigits.length >= 10;

            if (alreadyCompleted) {
                await AsyncStorage.setItem(`@profile_completed_${activeUser.id}`, '1').catch(() => {});
                if (profile?.transaction_pin && !localPin) {
                    await AsyncStorage.setItem('user_transaction_pin', String(profile.transaction_pin)).catch(() => {});
                }
                router.replace((pinExists ? '/(app)/dashboard' : '/(auth)/pin-setup') as any);
                return;
            }

            // 1. Full name resolution
            if (profile?.full_name && profile.full_name.trim().length >= 2) {
                setFullName(profile.full_name);
            } else if (activeUser.user_metadata?.full_name) {
                setFullName(activeUser.user_metadata.full_name);
            } else if (activeUser.user_metadata?.name) {
                setFullName(activeUser.user_metadata.name);
            } else if (cachedName) {
                setFullName(cachedName);
            }

            // 2. Username resolution
            if (profile?.username && profile.username.trim().length >= 2) {
                setUsername(profile.username);
            } else if (activeUser.user_metadata?.username) {
                setUsername(activeUser.user_metadata.username);
            } else if (cachedUsername) {
                setUsername(cachedUsername);
            } else if (activeUser.email) {
                const fallbackUser = activeUser.email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
                setUsername(fallbackUser);
            }

            // 3. Phone resolution
            const candidatePhone = profile?.phone || cachedPhone || '';
            if (candidatePhone) {
                const norm = normalizeNigerianPhone(candidatePhone);
                setPhone(norm.formatted || candidatePhone);
                setWhatsappNumber(profile?.whatsapp_number || norm.formatted || candidatePhone);
            }

            if (profile?.whatsapp_number && profile?.phone && profile.whatsapp_number !== profile.phone) {
                setSameAsPhone(false);
                setWhatsappNumber(profile.whatsapp_number);
            }

            if (profile?.state) {
                setSelectedState(profile.state);
            }
        } catch (e) {
            console.error('Error loading profile in CompleteProfile:', e);
        } finally {
            setInitialLoading(false);
        }
    };

    const handlePhoneChange = (text: string) => {
        setErrorMessage(null);
        let cleaned = text.replace(/[^0-9+]/g, '');
        if (cleaned.startsWith('+234')) {
            cleaned = '0' + cleaned.slice(4);
        } else if (cleaned.startsWith('234') && cleaned.length > 10) {
            cleaned = '0' + cleaned.slice(3);
        }
        const digitsOnly = cleaned.replace(/\D/g, '').slice(0, 11);
        setPhone(digitsOnly);
        if (sameAsPhone) {
            setWhatsappNumber(digitsOnly);
        }
    };

    const handleWhatsappChange = (text: string) => {
        setErrorMessage(null);
        let cleaned = text.replace(/[^0-9+]/g, '');
        if (cleaned.startsWith('+234')) {
            cleaned = '0' + cleaned.slice(4);
        } else if (cleaned.startsWith('234') && cleaned.length > 10) {
            cleaned = '0' + cleaned.slice(3);
        }
        const digitsOnly = cleaned.replace(/\D/g, '').slice(0, 11);
        setWhatsappNumber(digitsOnly);
    };

    const toggleSameAsPhone = (val: boolean) => {
        setErrorMessage(null);
        setSameAsPhone(val);
        if (val) setWhatsappNumber(phone);
        if (Platform.OS !== 'web') {
            try { Haptics.selectionAsync(); } catch {}
        }
    };

    // Step 1: Pre-validation & Strict Anti-Duplicate Check before dispatching mandatory OTP
    const handleInitiateVerification = async () => {
        setErrorMessage(null);
        setSuccessMessage(null);

        let currentUserId = userId;
        if (!currentUserId) {
            const { data: { session } } = await supabase.auth.getSession();
            currentUserId = session?.user?.id || null;
            if (!currentUserId) {
                const { data: { user } } = await supabase.auth.getUser();
                currentUserId = user?.id || null;
            }
        }

        if (!currentUserId) {
            notifyError('Session Error', 'User authentication session not found. Please log in.');
            router.replace('/(auth)/login' as any);
            return;
        }

        if (!fullName || fullName.trim().length < 3) {
            notifyError('Full Name Required', 'Please enter your genuine full name (minimum 3 characters).');
            return;
        }

        const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (!cleanUsername || cleanUsername.length < 3) {
            notifyError('Username Required', 'Please choose a valid username (min 3 characters, letters and numbers only).');
            return;
        }

        const phoneVal = normalizeNigerianPhone(phone);
        if (!phoneVal.isValid) {
            notifyError('Invalid Phone Number', phoneVal.error || 'Please enter an 11-digit Nigerian phone number (e.g. 08012345678).');
            return;
        }

        const effectiveWhatsapp = sameAsPhone ? phoneVal.formatted : whatsappNumber.trim();
        let waVal = phoneVal;
        if (!sameAsPhone && effectiveWhatsapp) {
            waVal = normalizeNigerianPhone(effectiveWhatsapp);
            if (!waVal.isValid) {
                notifyError('Invalid WhatsApp Number', 'Please enter a valid 11-digit WhatsApp phone number.');
                return;
            }
        }

        setSubmitting(true);
        try {
            // Strict Anti-Duplicate Phone Check
            const { data: phoneCheckData } = await supabase.functions.invoke('send-otp', {
                body: {
                    action: 'check_duplicate',
                    identifier: phoneVal.formatted,
                    userId: currentUserId,
                },
            });

            if (phoneCheckData?.is_duplicate) {
                notifyError(
                    'Phone Already Registered',
                    `The phone number ${phoneVal.formatted} is already registered to another account. Please provide your personal phone number.`
                );
                setSubmitting(false);
                return;
            }

            if (!sameAsPhone && waVal.formatted !== phoneVal.formatted) {
                const { data: waCheckData } = await supabase.functions.invoke('send-otp', {
                    body: {
                        action: 'check_duplicate',
                        identifier: waVal.formatted,
                        userId: currentUserId,
                    },
                });

                if (waCheckData?.is_duplicate) {
                    notifyError(
                        'WhatsApp Number In Use',
                        `The WhatsApp number ${waVal.formatted} is already linked to another account. Please use your personal number.`
                    );
                    setSubmitting(false);
                    return;
                }
            }

            // Strict Anti-Duplicate Username Check
            const { data: duplicateUsernames } = await supabase
                .from('profiles')
                .select('id, username')
                .ilike('username', cleanUsername)
                .neq('id', currentUserId)
                .limit(1);

            if (duplicateUsernames && duplicateUsernames.length > 0) {
                notifyError(
                    'Username Already Taken',
                    `The username "${cleanUsername}" is already taken by another member. Please choose a different username.`
                );
                setSubmitting(false);
                return;
            }

            // Mandatory Server OTP Dispatch (WhatsApp API / SMS / Email — ZERO manual WhatsApp bypass!)
            const targetIdentifier = waVal.formatted;
            setActiveWaTarget(targetIdentifier);

            const { data: sendData, error: sendErr } = await supabase.functions.invoke('send-otp', {
                body: {
                    action: 'send',
                    identifier: targetIdentifier,
                    channel: 'whatsapp',
                    purpose: 'profile_completion',
                    userId: currentUserId,
                    name: fullName.trim(),
                    fallbackEmail: userEmail || undefined,
                },
            });

            if (sendErr || !sendData?.success) {
                throw new Error(sendData?.message || sendErr?.message || 'Unable to send your 6-digit verification code right now. Please try again.');
            }

            const viaList = Array.isArray(sendData?.deliveredVia) && sendData.deliveredVia.length > 0
                ? sendData.deliveredVia.join(' & ')
                : 'WhatsApp / SMS';
            setDeliveredChannelLabel(viaList);

            setOtpCode(new Array(6).fill(''));
            setOtpCountdown(60);
            setShowOtpModal(true);

            if (Platform.OS !== 'web') {
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            }
        } catch (err: any) {
            notifyError('Verification Notice', err.message || 'Unable to dispatch verification code. Please check your number and try again.');
        } finally {
            setSubmitting(false);
        }
    };

    // OTP Digit Inputs Handling
    const handleOtpDigitChange = (val: string, index: number) => {
        const cleanDigits = val.replace(/\D/g, '');
        if (cleanDigits.length >= 6) {
            const digits = cleanDigits.slice(0, 6).split('');
            setOtpCode(digits);
            handleVerifyCode(cleanDigits.slice(0, 6));
            return;
        }

        const value = cleanDigits.slice(-1);
        const newCode = [...otpCode];
        newCode[index] = value;
        setOtpCode(newCode);

        if (value && index < 5) {
            otpInputRefs.current[index + 1]?.focus();
        }

        if (newCode.every((d) => d !== '') && newCode.join('').length === 6) {
            handleVerifyCode(newCode.join(''));
        }
    };

    const handleOtpKeyPress = (e: any, index: number) => {
        if (e.nativeEvent.key === 'Backspace' && !otpCode[index] && index > 0) {
            otpInputRefs.current[index - 1]?.focus();
        }
    };

    const handlePasteClipboard = async () => {
        try {
            const text = await Clipboard.getStringAsync();
            const cleanDigits = text.replace(/\D/g, '').slice(0, 6);
            if (cleanDigits.length === 6) {
                setOtpCode(cleanDigits.split(''));
                handleVerifyCode(cleanDigits);
            } else {
                notifyError('Clipboard Notice', 'Clipboard does not contain a 6-digit verification code.');
            }
        } catch {}
    };

    const handleResendWhatsappOtp = async () => {
        if (otpCountdown > 0 || otpLoading) return;
        setOtpLoading(true);
        try {
            const { data, error } = await supabase.functions.invoke('send-otp', {
                body: {
                    action: 'send',
                    identifier: activeWaTarget || phone,
                    channel: 'whatsapp',
                    purpose: 'profile_completion',
                    userId: userId,
                    name: fullName.trim(),
                    fallbackEmail: userEmail || undefined,
                },
            });

            if (error || !data?.success) {
                throw new Error(data?.message || error?.message || 'Failed to resend verification code.');
            }

            const viaList = Array.isArray(data?.deliveredVia) && data.deliveredVia.length > 0
                ? data.deliveredVia.join(' & ')
                : 'WhatsApp / SMS';
            setDeliveredChannelLabel(viaList);

            setOtpCountdown(60);
            const notice = `A fresh 6-digit security code has been sent via ${viaList}!`;
            if (Platform.OS === 'web') setSuccessMessage(notice);
            else Alert.alert('Code Sent', notice);
        } catch (err: any) {
            Alert.alert('Resend Failed', err.message || 'Unable to resend OTP.');
        } finally {
            setOtpLoading(false);
        }
    };

    // Step 2: Verify OTP, Commit Profile, & Permanently Mark Completed (NEVER SHOWN AGAIN!)
    const handleVerifyCode = async (codeToVerify: string) => {
        if (codeToVerify.length !== 6 || otpLoading || !userId) return;

        setOtpLoading(true);
        try {
            const { data, error } = await supabase.functions.invoke('send-otp', {
                body: {
                    action: 'verify',
                    identifier: activeWaTarget || phone,
                    code: codeToVerify,
                    purpose: 'profile_completion',
                    userId: userId,
                },
            });

            if (error || data?.success === false) {
                throw new Error(data?.message || 'Invalid or expired OTP code. Please check and try again.');
            }

            const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
            const phoneVal = normalizeNigerianPhone(phone);
            const effectiveWhatsapp = sameAsPhone ? phoneVal.formatted : whatsappNumber.trim();
            const waVal = normalizeNigerianPhone(effectiveWhatsapp);

            const updatePayload: Record<string, any> = {
                full_name: fullName.trim(),
                username: cleanUsername,
                phone: phoneVal.formatted,
                whatsapp_number: waVal.formatted || phoneVal.formatted,
                state: selectedState,
                phone_verified: true,
                whatsapp_verified: true,
                status: 'active',
                updated_at: new Date().toISOString(),
            };

            const { error: profileUpdateError } = await supabase
                .from('profiles')
                .update(updatePayload)
                .eq('id', userId);

            if (profileUpdateError) {
                throw new Error(profileUpdateError.message || 'Failed to update profile record.');
            }

            // 🛡️ Permanent 3-Layer Completion Lock (DB + Auth Metadata + Local Device Flag)
            await Promise.allSettled([
                AsyncStorage.setItem(`@profile_completed_${userId}`, '1'),
                AsyncStorage.removeItem('pending_reg_full_name'),
                AsyncStorage.removeItem('pending_reg_username'),
                AsyncStorage.removeItem('pending_reg_phone'),
                supabase.auth.updateUser({
                    data: {
                        profile_completed: true,
                        full_name: fullName.trim(),
                        username: cleanUsername,
                        phone: phoneVal.formatted,
                    },
                }),
            ]);

            // Background Auto Virtual Account Generation
            try {
                supabase.functions.invoke('create-virtual-account', {
                    body: { userId: userId },
                }).catch(() => {});
            } catch {}

            setShowOtpModal(false);

            if (Platform.OS !== 'web') {
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            }

            setSuccessMessage(
                hasExistingPin
                    ? 'Profile verified! Redirecting to your Executive Dashboard...'
                    : 'Profile verified! Setting up your 4-digit security PIN...'
            );

            setTimeout(() => {
                router.replace((hasExistingPin ? '/(app)/dashboard' : '/(auth)/pin-setup') as any);
            }, 550);
        } catch (err: any) {
            if (Platform.OS !== 'web') {
                try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
            }
            Alert.alert('Verification Failed', err.message || 'Invalid security code. Please check and try again.');
        } finally {
            setOtpLoading(false);
        }
    };

    const handleSignOut = async () => {
        await forceSignOut();
        router.replace('/(auth)/login' as any);
    };

    const filteredStates = NIGERIAN_STATES.filter((st) =>
        st.toLowerCase().includes(stateSearch.toLowerCase().trim())
    );

    if (initialLoading) {
        return (
            <LinearGradient colors={['#F8FAFC', '#EEF2F8', '#FEF9EC']} style={styles.loadingContainer}>
                <StatusBar style="dark" />
                <View style={styles.loadingCard}>
                    <LinearGradient colors={['#FCD34D', '#F59E0B', '#D97706']} style={styles.loadingOrb}>
                        <ActivityIndicator size="small" color="#060D24" />
                    </LinearGradient>
                    <Text style={styles.loadingTitle}>Checking Account Status</Text>
                    <Text style={styles.loadingText}>Verifying your profile clearance...</Text>
                </View>
            </LinearGradient>
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar style="light" />

            {/* 1. ROYAL OBSIDIAN & 24K GOLD 3D CROWN HEADER */}
            <LinearGradient
                colors={['#040817', '#0B1536', '#162862']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.heroBanner, { paddingTop: Math.max(insets.top + 10, 22) }]}
            >
                {/* Ambient 3D Gold Rings & Diagonal Sheen */}
                <View pointerEvents="none" style={styles.heroRingTop} />
                <View pointerEvents="none" style={styles.heroGlowBot} />
                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.heroShimmer,
                        {
                            transform: [
                                { translateX: shimmerAnim.interpolate({ inputRange: [-1, 1.6], outputRange: [-220, 460] }) },
                                { rotate: '22deg' },
                            ],
                        },
                    ]}
                />

                <Animated.View style={[styles.heroInner, { opacity: heroFade, transform: [{ translateY: heroSlide }] }]}>
                    {/* Step Pill */}
                    <View style={styles.stepPill}>
                        <Ionicons name="shield-checkmark" size={12} color="#FCD34D" />
                        <Text style={styles.stepPillText}>ONE-TIME SECURE PROFILE SETUP</Text>
                    </View>

                    {/* Floating 3D Metallic Crest */}
                    <Animated.View style={{ transform: [{ translateY: crestFloat }], marginVertical: 10 }}>
                        <LinearGradient colors={['#FEF08A', '#F5A623', '#B45309']} style={styles.crestGoldHalo}>
                            <LinearGradient colors={['#060D24', '#142456']} style={styles.crestCore}>
                                <FontAwesome5 name="user-shield" size={22} color="#FCD34D" />
                            </LinearGradient>
                        </LinearGradient>
                    </Animated.View>

                    <Text style={styles.title}>Complete Your Profile</Text>
                    <Text style={styles.subtitle}>
                        Verify your contact details once to unlock instant VTU services, virtual accounts &amp; 24/7 alerts.
                    </Text>

                    {/* Live Animated Progress Track */}
                    <View style={styles.progressWrap}>
                        <View style={styles.progressLabelRow}>
                            <Text style={styles.progressLabel}>Profile Readiness</Text>
                            <Text style={styles.progressPct}>{Math.round(completionRatio * 100)}%</Text>
                        </View>
                        <View style={styles.progressTrack}>
                            <Animated.View
                                style={[
                                    styles.progressFill,
                                    {
                                        width: progressAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: ['10%', '100%'],
                                        }),
                                    },
                                ]}
                            />
                        </View>
                    </View>
                </Animated.View>
            </LinearGradient>

            {/* 2. FLOATING 3D LUXURY FORM SHEET */}
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={{ flex: 1 }}
            >
                <ScrollView
                    contentContainerStyle={[
                        styles.scrollContent,
                        { paddingBottom: Math.max(insets.bottom + 36, 48) },
                    ]}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View style={[styles.card, { opacity: cardFade, transform: [{ translateY: cardSlide }] }]}>
                        {/* Top 24K Gold Accent Ribbon */}
                        <LinearGradient
                            colors={['#FCD34D', '#F5A623', '#D97706']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.cardGoldTopBar}
                        />

                        {/* Error Banner */}
                        {errorMessage && (
                            <View style={styles.errorBannerBox}>
                                <View style={styles.errorIconOrb}>
                                    <Ionicons name="alert-circle" size={18} color="#DC2626" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.errorBannerTitle}>Attention Needed</Text>
                                    <Text style={styles.errorBannerText}>{errorMessage}</Text>
                                </View>
                                <TouchableOpacity onPress={() => setErrorMessage(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                                    <Ionicons name="close" size={18} color="#991B1B" />
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Success Banner */}
                        {successMessage && (
                            <LinearGradient colors={['#064E3B', '#047857']} style={styles.successBannerBox}>
                                <Ionicons name="checkmark-circle" size={22} color="#34D399" />
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.successBannerTitle}>Verified &amp; Locked</Text>
                                    <Text style={styles.successBannerText}>{successMessage}</Text>
                                </View>
                            </LinearGradient>
                        )}

                        {/* Email (Locked) */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.microLabel}>AUTHENTICATED EMAIL</Text>
                            <View style={[styles.inputBox, styles.readOnlyBox]}>
                                <View style={styles.iconSquircleMuted}>
                                    <Ionicons name="mail" size={15} color="#64748B" />
                                </View>
                                <TextInput style={[styles.input, styles.readOnlyText]} value={userEmail} editable={false} />
                                <Ionicons name="lock-closed" size={15} color="#94A3B8" />
                            </View>
                        </View>

                        {/* Full Name */}
                        <View style={styles.inputGroup}>
                            <View style={styles.labelRow}>
                                <Text style={styles.microLabel}>
                                    FULL NAME <Text style={styles.required}>*</Text>
                                </Text>
                                {nameValid && <Ionicons name="checkmark-circle" size={15} color="#10B981" />}
                            </View>
                            <View style={[styles.inputBox, focusedField === 'fullName' && styles.inputBoxFocused, nameValid && styles.inputBoxValid]}>
                                <LinearGradient colors={['#0B1536', '#162862']} style={styles.iconSquircle}>
                                    <Ionicons name="person" size={14} color="#FCD34D" />
                                </LinearGradient>
                                <TextInput
                                    style={styles.input}
                                    placeholder="e.g. Muhammad Sani Isyaku"
                                    placeholderTextColor="#94A3B8"
                                    value={fullName}
                                    onFocus={() => setFocusedField('fullName')}
                                    onBlur={() => setFocusedField(null)}
                                    onChangeText={(t) => {
                                        setErrorMessage(null);
                                        setFullName(t);
                                    }}
                                    autoCapitalize="words"
                                />
                            </View>
                        </View>

                        {/* Unique Username */}
                        <View style={styles.inputGroup}>
                            <View style={styles.labelRow}>
                                <Text style={styles.microLabel}>
                                    UNIQUE USERNAME <Text style={styles.required}>*</Text>
                                </Text>
                                {usernameValid && <Ionicons name="checkmark-circle" size={15} color="#10B981" />}
                            </View>
                            <View style={[styles.inputBox, focusedField === 'username' && styles.inputBoxFocused, usernameValid && styles.inputBoxValid]}>
                                <LinearGradient colors={['#0B1536', '#162862']} style={styles.iconSquircle}>
                                    <Ionicons name="at" size={15} color="#FCD34D" />
                                </LinearGradient>
                                <TextInput
                                    style={styles.input}
                                    placeholder="e.g. sani_hub"
                                    placeholderTextColor="#94A3B8"
                                    value={username}
                                    onFocus={() => setFocusedField('username')}
                                    onBlur={() => setFocusedField(null)}
                                    onChangeText={(t) => {
                                        setErrorMessage(null);
                                        setUsername(t.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                                    }}
                                    autoCapitalize="none"
                                />
                            </View>
                        </View>

                        {/* Phone Number */}
                        <View style={styles.inputGroup}>
                            <View style={styles.labelRow}>
                                <Text style={styles.microLabel}>
                                    PHONE NUMBER <Text style={styles.required}>*</Text>
                                </Text>
                                <Text style={[styles.digitCount, phoneValid && { color: '#10B981' }]}>
                                    {phone.length}/11 {phoneValid ? '✓' : ''}
                                </Text>
                            </View>
                            <View style={[styles.inputBox, focusedField === 'phone' && styles.inputBoxFocused, phoneValid && styles.inputBoxValid]}>
                                <View style={styles.countryPrefix}>
                                    <Text style={styles.flag}>🇳🇬</Text>
                                    <Text style={styles.countryCode}>+234</Text>
                                </View>
                                <TextInput
                                    style={styles.input}
                                    placeholder="08012345678"
                                    placeholderTextColor="#94A3B8"
                                    value={phone}
                                    onFocus={() => setFocusedField('phone')}
                                    onBlur={() => setFocusedField(null)}
                                    onChangeText={handlePhoneChange}
                                    keyboardType="phone-pad"
                                    maxLength={14}
                                />
                            </View>
                            <Text style={styles.helperText}>Each account requires a unique personal Nigerian phone number.</Text>
                        </View>

                        {/* Same WhatsApp Toggle Card */}
                        <View style={styles.switchCard}>
                            <View style={styles.switchLeft}>
                                <LinearGradient colors={['#10B981', '#047857']} style={styles.whatsappIconCircle}>
                                    <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                                </LinearGradient>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.switchTitle}>Same WhatsApp Number</Text>
                                    <Text style={styles.switchSubtitle}>Receive OTP &amp; instant alerts on this number</Text>
                                </View>
                            </View>
                            <Switch
                                value={sameAsPhone}
                                onValueChange={toggleSameAsPhone}
                                trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                                thumbColor="#FFFFFF"
                            />
                        </View>

                        {/* Separate WhatsApp Number Input */}
                        {!sameAsPhone && (
                            <View style={styles.inputGroup}>
                                <View style={styles.labelRow}>
                                    <Text style={styles.microLabel}>
                                        WHATSAPP NUMBER <Text style={styles.required}>*</Text>
                                    </Text>
                                    <Text style={[styles.digitCount, waValid && { color: '#10B981' }]}>
                                        {whatsappNumber.length}/11 {waValid ? '✓' : ''}
                                    </Text>
                                </View>
                                <View style={[styles.inputBox, focusedField === 'wa' && styles.inputBoxFocused, waValid && styles.inputBoxValid]}>
                                    <View style={styles.countryPrefix}>
                                        <Ionicons name="logo-whatsapp" size={15} color="#16A34A" style={{ marginRight: 4 }} />
                                        <Text style={styles.countryCode}>+234</Text>
                                    </View>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="08012345678"
                                        placeholderTextColor="#94A3B8"
                                        value={whatsappNumber}
                                        onFocus={() => setFocusedField('wa')}
                                        onBlur={() => setFocusedField(null)}
                                        onChangeText={handleWhatsappChange}
                                        keyboardType="phone-pad"
                                        maxLength={14}
                                    />
                                </View>
                            </View>
                        )}

                        {/* State of Residence Dropdown */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.microLabel}>STATE OF RESIDENCE</Text>
                            <TouchableOpacity
                                style={[styles.inputBox, styles.selectBox]}
                                onPress={() => {
                                    setStateSearch('');
                                    setShowStateModal(true);
                                }}
                                activeOpacity={0.82}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                                    <LinearGradient colors={['#F59E0B', '#B45309']} style={styles.iconSquircle}>
                                        <Ionicons name="location" size={14} color="#FFFFFF" />
                                    </LinearGradient>
                                    <Text style={styles.selectText}>{selectedState}</Text>
                                </View>
                                <Ionicons name="chevron-down" size={17} color="#64748B" />
                            </TouchableOpacity>
                        </View>

                        {/* Primary 3D Luxury CTA */}
                        <TouchableOpacity
                            style={[styles.primaryButton, submitting && styles.disabledButton]}
                            onPress={handleInitiateVerification}
                            disabled={submitting}
                            activeOpacity={0.86}
                        >
                            <LinearGradient
                                colors={['#060D24', '#0F1F4D', '#1A3478']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={styles.buttonGradient}
                            >
                                {submitting ? (
                                    <ActivityIndicator color="#FCD34D" size="small" />
                                ) : (
                                    <View style={styles.btnContentRow}>
                                        <Ionicons name="shield-checkmark" size={18} color="#4ADE80" />
                                        <Text style={styles.primaryButtonText}>Verify via OTP &amp; Complete</Text>
                                        <Ionicons name="arrow-forward" size={16} color="#FCD34D" />
                                    </View>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>

                        {/* Trust Footnote */}
                        <View style={styles.trustRow}>
                            <Ionicons name="lock-closed" size={11} color="#10B981" />
                            <Text style={styles.trustText}>One-time setup • You will never see this step again once verified</Text>
                        </View>

                        <TouchableOpacity style={styles.logoutButton} onPress={handleSignOut} activeOpacity={0.7}>
                            <Ionicons name="swap-horizontal" size={14} color="#64748B" />
                            <Text style={styles.logoutText}>Switch Account or Sign Out</Text>
                        </TouchableOpacity>
                    </Animated.View>
                </ScrollView>
            </KeyboardAvoidingView>

            {/* Searchable State Picker Bottom Sheet */}
            <Modal
                visible={showStateModal}
                animationType="slide"
                transparent
                onRequestClose={() => setShowStateModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.stateModalContent, { paddingBottom: Math.max(insets.bottom + 18, 24) }]}>
                        <View style={styles.dragPill} />
                        <View style={styles.modalHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <LinearGradient colors={['#F59E0B', '#B45309']} style={styles.iconSquircle}>
                                    <Ionicons name="map" size={14} color="#FFFFFF" />
                                </LinearGradient>
                                <Text style={styles.modalTitle}>Select State of Residence</Text>
                            </View>
                            <TouchableOpacity onPress={() => setShowStateModal(false)} style={styles.modalCloseBtn}>
                                <Ionicons name="close" size={19} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.searchBar}>
                            <Ionicons name="search" size={16} color="#64748B" style={{ marginRight: 8 }} />
                            <TextInput
                                style={styles.searchInput}
                                placeholder="Search Nigerian state..."
                                placeholderTextColor="#94A3B8"
                                value={stateSearch}
                                onChangeText={setStateSearch}
                                autoCapitalize="none"
                            />
                            {stateSearch.length > 0 && (
                                <TouchableOpacity onPress={() => setStateSearch('')}>
                                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>

                        <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                            {filteredStates.map((st) => {
                                const isSelected = selectedState === st;
                                return (
                                    <TouchableOpacity
                                        key={st}
                                        style={[styles.stateItem, isSelected && styles.selectedStateItem]}
                                        onPress={() => {
                                            setSelectedState(st);
                                            setShowStateModal(false);
                                        }}
                                        activeOpacity={0.75}
                                    >
                                        <Text style={[styles.stateItemText, isSelected && styles.selectedStateItemText]}>
                                            {st}
                                        </Text>
                                        {isSelected && <Ionicons name="checkmark-circle" size={19} color="#D97706" />}
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* 3D Luxury OTP Verification Modal */}
            <Modal
                visible={showOtpModal}
                animationType="fade"
                transparent
                onRequestClose={() => !otpLoading && setShowOtpModal(false)}
            >
                <View style={styles.modalOverlayCenter}>
                    <Animated.View style={[styles.otpModalCard, { transform: [{ scale: otpScale }] }]}>
                        <LinearGradient
                            colors={['#060D24', '#0F1F4D', '#1A3478']}
                            style={styles.otpHeaderBanner}
                        >
                            <LinearGradient colors={['#FCD34D', '#F59E0B']} style={styles.otpIconBadgeWa}>
                                <Ionicons name="shield-checkmark" size={24} color="#060D24" />
                            </LinearGradient>
                            <Text style={styles.otpTitle}>Verify Security Code</Text>
                            <Text style={styles.otpSubtitle}>
                                6-digit code sent via{' '}
                                <Text style={styles.otpHighlight}>{deliveredChannelLabel}</Text> to{' '}
                                <Text style={styles.otpHighlight}>{activeWaTarget || phone}</Text>
                            </Text>
                        </LinearGradient>

                        <View style={styles.otpBody}>
                            <View style={styles.otpRow}>
                                {otpCode.map((digit, idx) => (
                                    <TextInput
                                        key={idx}
                                        ref={(ref) => { otpInputRefs.current[idx] = ref; }}
                                        style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                                        value={digit}
                                        onChangeText={(v) => handleOtpDigitChange(v, idx)}
                                        onKeyPress={(e) => handleOtpKeyPress(e, idx)}
                                        keyboardType="number-pad"
                                        maxLength={1}
                                        textAlign="center"
                                        selectTextOnFocus
                                    />
                                ))}
                            </View>

                            <View style={styles.otpHelperRow}>
                                <TouchableOpacity style={styles.pasteBtn} onPress={handlePasteClipboard}>
                                    <Ionicons name="clipboard-outline" size={14} color="#B45309" />
                                    <Text style={styles.pasteText}>Paste Code</Text>
                                </TouchableOpacity>

                                {otpCountdown > 0 ? (
                                    <Text style={styles.timerText}>Resend in {otpCountdown}s</Text>
                                ) : (
                                    <TouchableOpacity onPress={handleResendWhatsappOtp} disabled={otpLoading}>
                                        <Text style={styles.resendText}>Resend Code</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            <TouchableOpacity
                                style={[styles.primaryButton, { width: '100%', marginTop: 4, marginBottom: 10 }, (otpLoading || otpCode.join('').length !== 6) && styles.disabledButton]}
                                onPress={() => handleVerifyCode(otpCode.join(''))}
                                disabled={otpLoading || otpCode.join('').length !== 6}
                                activeOpacity={0.86}
                            >
                                <LinearGradient
                                    colors={['#060D24', '#0F1F4D', '#1A3478']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={styles.buttonGradient}
                                >
                                    {otpLoading ? (
                                        <ActivityIndicator color="#FCD34D" size="small" />
                                    ) : (
                                        <View style={styles.btnContentRow}>
                                            <Text style={styles.primaryButtonText}>Verify &amp; Finish Setup</Text>
                                            <Ionicons name="checkmark-done" size={17} color="#4ADE80" />
                                        </View>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>

                            <TouchableOpacity style={styles.cancelOtpButton} onPress={() => setShowOtpModal(false)} activeOpacity={0.7}>
                                <Text style={styles.cancelOtpText}>Change Phone Number</Text>
                            </TouchableOpacity>
                        </View>
                    </Animated.View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#EEF2F8',
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    loadingCard: {
        width: '100%',
        maxWidth: 340,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        padding: 26,
        alignItems: 'center',
        borderWidth: 1.4,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.10,
        shadowRadius: 20,
        elevation: 8,
    },
    loadingOrb: {
        width: 54,
        height: 54,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    loadingTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0B1536',
    },
    loadingText: {
        marginTop: 4,
        color: '#64748B',
        fontSize: 12.5,
        fontWeight: '600',
    },
    heroBanner: {
        paddingBottom: 24,
        paddingHorizontal: 18,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
        borderBottomWidth: 1.8,
        borderColor: 'rgba(245, 166, 35, 0.55)',
        overflow: 'hidden',
        shadowColor: '#040817',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
        elevation: 10,
    },
    heroRingTop: {
        position: 'absolute',
        right: -38,
        top: -38,
        width: 150,
        height: 150,
        borderRadius: 75,
        borderWidth: 16,
        borderColor: 'rgba(245, 166, 35, 0.12)',
    },
    heroGlowBot: {
        position: 'absolute',
        left: -35,
        bottom: -40,
        width: 130,
        height: 130,
        borderRadius: 65,
        backgroundColor: 'rgba(59, 130, 246, 0.10)',
    },
    heroShimmer: {
        position: 'absolute',
        top: -60,
        bottom: -60,
        width: 72,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
    },
    heroInner: {
        alignItems: 'center',
        width: '100%',
        maxWidth: 460,
        alignSelf: 'center',
    },
    stepPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        paddingHorizontal: 12,
        paddingVertical: 4.5,
        borderRadius: 20,
    },
    stepPillText: {
        color: '#FCD34D',
        fontSize: 9.5,
        fontWeight: '900',
        letterSpacing: 1,
    },
    crestGoldHalo: {
        width: 60,
        height: 60,
        borderRadius: 22,
        padding: 2.5,
        shadowColor: '#F5A623',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.42,
        shadowRadius: 12,
        elevation: 8,
    },
    crestCore: {
        flex: 1,
        borderRadius: 19.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        fontSize: 22,
        fontWeight: '900',
        color: '#FFFFFF',
        textAlign: 'center',
        letterSpacing: -0.2,
    },
    subtitle: {
        fontSize: 12,
        color: '#CBD5E1',
        textAlign: 'center',
        marginTop: 5,
        lineHeight: 17,
        paddingHorizontal: 12,
    },
    progressWrap: {
        width: '100%',
        marginTop: 14,
    },
    progressLabelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 5,
    },
    progressLabel: {
        color: '#94A3B8',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.5,
        textTransform: 'uppercase',
    },
    progressPct: {
        color: '#FCD34D',
        fontSize: 10.5,
        fontWeight: '900',
    },
    progressTrack: {
        height: 5,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.14)',
        overflow: 'hidden',
    },
    progressFill: {
        height: '100%',
        borderRadius: 3,
        backgroundColor: '#F5A623',
    },
    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 16,
        alignSelf: 'center',
        width: '100%',
        maxWidth: 480,
    },
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 20,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.08,
        shadowRadius: 18,
        elevation: 6,
        overflow: 'hidden',
    },
    cardGoldTopBar: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 3.5,
    },
    errorBannerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF5F5',
        borderColor: '#FCA5A5',
        borderWidth: 1.2,
        borderRadius: 14,
        padding: 12,
        marginBottom: 14,
        gap: 10,
    },
    errorIconOrb: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#FEE2E2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    errorBannerTitle: {
        fontSize: 12,
        fontWeight: '900',
        color: '#991B1B',
    },
    errorBannerText: {
        fontSize: 11.5,
        color: '#B91C1C',
        marginTop: 1,
        lineHeight: 16,
    },
    successBannerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        padding: 13,
        marginBottom: 14,
        gap: 10,
    },
    successBannerTitle: {
        fontSize: 12.5,
        fontWeight: '900',
        color: '#FFFFFF',
    },
    successBannerText: {
        fontSize: 11.5,
        color: '#D1FAE5',
        marginTop: 1,
    },
    inputGroup: {
        marginBottom: 14,
    },
    labelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },
    microLabel: {
        fontSize: 10.5,
        fontWeight: '900',
        color: '#475569',
        letterSpacing: 0.7,
        marginBottom: 6,
    },
    digitCount: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#94A3B8',
        marginBottom: 6,
    },
    required: {
        color: '#DC2626',
    },
    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderWidth: 1.4,
        borderBottomWidth: 3,
        borderColor: '#CBD5E1',
        borderRadius: 15,
        paddingHorizontal: 10,
        height: 50,
        gap: 10,
    },
    inputBoxFocused: {
        borderColor: '#F5A623',
        backgroundColor: '#FFFDF7',
    },
    inputBoxValid: {
        borderColor: '#86EFAC',
        backgroundColor: '#F0FDF4',
    },
    readOnlyBox: {
        backgroundColor: '#F1F5F9',
        borderBottomWidth: 1.4,
    },
    iconSquircle: {
        width: 30,
        height: 30,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconSquircleMuted: {
        width: 30,
        height: 30,
        borderRadius: 10,
        backgroundColor: '#E2E8F0',
        alignItems: 'center',
        justifyContent: 'center',
    },
    input: {
        flex: 1,
        fontSize: 14,
        fontWeight: '700',
        color: '#0F172A',
    },
    readOnlyText: {
        color: '#64748B',
    },
    countryPrefix: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 10,
        paddingHorizontal: 8,
        paddingVertical: 5,
        gap: 4,
    },
    flag: {
        fontSize: 14,
    },
    countryCode: {
        fontSize: 12.5,
        fontWeight: '900',
        color: '#0B1536',
    },
    helperText: {
        fontSize: 10.5,
        color: '#64748B',
        marginTop: 5,
        fontWeight: '600',
    },
    switchCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#F0FDF4',
        borderWidth: 1.2,
        borderColor: '#BBF7D0',
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 11,
        marginBottom: 14,
    },
    switchLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        gap: 10,
        marginRight: 8,
    },
    whatsappIconCircle: {
        width: 34,
        height: 34,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    switchTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: '#065F46',
    },
    switchSubtitle: {
        fontSize: 10.5,
        color: '#047857',
        marginTop: 1,
    },
    selectBox: {
        justifyContent: 'space-between',
    },
    selectText: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0F172A',
        marginLeft: 10,
    },
    primaryButton: {
        borderRadius: 16,
        overflow: 'hidden',
        marginTop: 4,
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
        elevation: 6,
    },
    disabledButton: {
        opacity: 0.6,
    },
    buttonGradient: {
        height: 52,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 16,
        borderWidth: 1.2,
        borderColor: 'rgba(245, 166, 35, 0.55)',
    },
    btnContentRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    primaryButtonText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    trustRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        marginTop: 12,
    },
    trustText: {
        color: '#64748B',
        fontSize: 10.5,
        fontWeight: '700',
        textAlign: 'center',
    },
    logoutButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 14,
        paddingVertical: 8,
    },
    logoutText: {
        color: '#64748B',
        fontSize: 12.5,
        fontWeight: '800',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 36, 0.55)',
        justifyContent: 'flex-end',
        alignItems: 'center',
    },
    modalOverlayCenter: {
        flex: 1,
        backgroundColor: 'rgba(6, 13, 36, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 18,
    },
    dragPill: {
        alignSelf: 'center',
        width: 40,
        height: 4.5,
        borderRadius: 3,
        backgroundColor: '#CBD5E1',
        marginBottom: 12,
    },
    stateModalContent: {
        width: '100%',
        maxWidth: 480,
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingTop: 12,
        paddingHorizontal: 18,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0B1536',
    },
    modalCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderWidth: 1.2,
        borderColor: '#E2E8F0',
        borderRadius: 13,
        paddingHorizontal: 12,
        height: 44,
        marginBottom: 10,
    },
    searchInput: {
        flex: 1,
        fontSize: 13.5,
        fontWeight: '600',
        color: '#0F172A',
    },
    stateItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 12,
        marginBottom: 4,
    },
    selectedStateItem: {
        backgroundColor: '#FFFBEB',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    stateItemText: {
        fontSize: 14,
        fontWeight: '700',
        color: '#1E293B',
    },
    selectedStateItemText: {
        color: '#0B1536',
        fontWeight: '900',
    },
    otpModalCard: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: '#FFFFFF',
        borderRadius: 26,
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.5)',
        shadowColor: '#060D24',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.28,
        shadowRadius: 24,
        elevation: 16,
    },
    otpHeaderBanner: {
        paddingVertical: 20,
        paddingHorizontal: 18,
        alignItems: 'center',
    },
    otpIconBadgeWa: {
        width: 50,
        height: 50,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
    },
    otpTitle: {
        fontSize: 18,
        fontWeight: '900',
        color: '#FFFFFF',
    },
    otpSubtitle: {
        fontSize: 12,
        color: '#CBD5E1',
        textAlign: 'center',
        marginTop: 5,
        lineHeight: 17,
    },
    otpHighlight: {
        color: '#FCD34D',
        fontWeight: '800',
    },
    otpBody: {
        padding: 18,
        alignItems: 'center',
    },
    otpRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '100%',
        gap: 7,
        marginBottom: 14,
    },
    otpBox: {
        flex: 1,
        height: 50,
        borderRadius: 13,
        borderWidth: 1.5,
        borderBottomWidth: 3,
        borderColor: '#CBD5E1',
        backgroundColor: '#F8FAFC',
        fontSize: 19,
        fontWeight: '900',
        color: '#0B1536',
    },
    otpBoxFilled: {
        borderColor: '#F5A623',
        backgroundColor: '#FFFBEB',
    },
    otpHelperRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        marginBottom: 14,
    },
    pasteBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FFFBEB',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 9,
    },
    pasteText: {
        color: '#B45309',
        fontSize: 11.5,
        fontWeight: '800',
    },
    timerText: {
        color: '#64748B',
        fontSize: 12,
        fontWeight: '700',
    },
    resendText: {
        color: '#1D4ED8',
        fontSize: 12.5,
        fontWeight: '900',
    },
    cancelOtpButton: {
        paddingVertical: 6,
    },
    cancelOtpText: {
        color: '#64748B',
        fontSize: 12.5,
        fontWeight: '700',
    },
});
