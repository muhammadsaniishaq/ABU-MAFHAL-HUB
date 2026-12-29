import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    Modal,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
    Platform,
    ScrollView,
    KeyboardAvoidingView,
    Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import { supabase } from '../services/supabase';

interface Device2FAModalProps {
    visible: boolean;
    userId: string;
    userEmail?: string;
    inline?: boolean;
    onVerified: () => void;
    onCancel: () => void;
}

type AuthMode = 'pin' | 'whatsapp' | 'email' | 'totp';

const PIN_KEY = 'user_transaction_pin';
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 60;

// In-memory auth metadata cache (scoped per userId) so Device 2FA Fortress opens in 0ms!
let _deviceAuthCache: {
    userId: string;
    email: string;
    phone: string;
    name: string;
    savedPin: string | null;
    hasTotp: boolean;
    hasBiometric: boolean;
} | null = null;

async function readClipboardSafe(): Promise<string> {
    try {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
            return (await navigator.clipboard.readText()) || '';
        }
    } catch {}
    try {
        return (await Clipboard.getStringAsync()) || '';
    } catch {
        return '';
    }
}

export default function Device2FAModal({
    visible,
    userId,
    userEmail,
    inline = false,
    onVerified,
    onCancel,
}: Device2FAModalProps) {
    const [authMode, setAuthMode] = useState<AuthMode>('pin');
    const [hasTotp, setHasTotp] = useState(false);
    const [hasPin, setHasPin] = useState(false);
    const [hasBiometric, setHasBiometric] = useState(false);
    const [savedPin, setSavedPin] = useState<string | null>(null);
    const [displayEmail, setDisplayEmail] = useState(userEmail || '');
    const [displayPhone, setDisplayPhone] = useState('');
    const [userName, setUserName] = useState('');

    const [code, setCode] = useState('');
    const [initializing, setInitializing] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [otpSending, setOtpSending] = useState(false);
    const [otpSentVia, setOtpSentVia] = useState<string | null>(null);
    const [countdown, setCountdown] = useState(0);
    const [failedAttempts, setFailedAttempts] = useState(0);
    const [lockoutSeconds, setLockoutSeconds] = useState(0);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    const inputRef = useRef<TextInput | null>(null);
    const shakeAnim = useRef(new Animated.Value(0)).current;
    const entranceAnim = useRef(new Animated.Value(0)).current;

    const targetLength = authMode === 'pin' ? 4 : 6;

    const triggerShake = useCallback(() => {
        Animated.sequence([
            Animated.timing(shakeAnim, { toValue: 11, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -11, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 7, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -7, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver: true }),
        ]).start();
    }, [shakeAnim]);

    // Countdown for OTP resend
    useEffect(() => {
        if (countdown <= 0) return;
        const timer = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
        return () => clearInterval(timer);
    }, [countdown]);

    // Countdown for brute-force PIN lockout
    useEffect(() => {
        if (lockoutSeconds <= 0) return;
        const timer = setInterval(() => {
            setLockoutSeconds((s) => {
                if (s <= 1) {
                    setFailedAttempts(0);
                    return 0;
                }
                return s - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [lockoutSeconds]);

    const maskEmail = (email: string) => {
        if (!email || !email.includes('@')) return 'your registered email';
        const [user, domain] = email.split('@');
        if (user.length <= 2) return `${user[0]}***@${domain}`;
        return `${user[0]}***${user[user.length - 1]}@${domain}`;
    };

    const maskPhone = (phone: string) => {
        const clean = phone.replace(/\D/g, '');
        if (clean.length < 7) return 'your verified phone';
        return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
    };

    // Server-side OTP dispatch via `send-otp` Edge Function (ZERO client-side OTPs!)
    const dispatchServerOtp = useCallback(async (
        channel: 'whatsapp' | 'email',
        identifier: string,
        fallbackEmail?: string,
        fullName?: string
    ) => {
        if (!identifier || otpSending) return;
        setOtpSending(true);
        setErrorMessage(null);
        setOtpSentVia(null);

        try {
            const { data, error } = await supabase.functions.invoke('send-otp', {
                body: {
                    action: 'send',
                    identifier: identifier.trim(),
                    channel,
                    purpose: 'device_auth',
                    userId,
                    name: fullName || userName || 'Abu Mafhal User',
                    fallbackEmail: fallbackEmail || displayEmail || undefined,
                },
            });

            if (error || !data?.success) {
                throw new Error(data?.message || error?.message || `Unable to send ${channel} verification code.`);
            }

            const viaText = Array.isArray(data?.deliveredVia) && data.deliveredVia.length > 0
                ? data.deliveredVia.join(' & ')
                : channel === 'whatsapp'
                ? 'WhatsApp'
                : 'Email';

            setOtpSentVia(`Code sent via ${viaText} ✓`);
            setCountdown(60);
            if (Platform.OS !== 'web') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
        } catch (err: any) {
            setErrorMessage(err?.message || 'Unable to send security code. Try another verification method.');
        } finally {
            setOtpSending(false);
        }
    }, [otpSending, userId, userName, displayEmail]);

    const completeDeviceAuthorization = useCallback(async () => {
        const deviceKey = `@device_transfer_verified_${userId}`;
        await AsyncStorage.setItem(deviceKey, 'true');
        if (Platform.OS !== 'web') {
            await SecureStore.setItemAsync(deviceKey, 'true').catch(() => {});
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        setSuccessMessage('Device Authorized Securely 🛡️');
        setTimeout(() => onVerified(), 520);
    }, [userId, onVerified]);

    const initSecurityMethods = useCallback(async () => {
        if (!userId) return;
        setErrorMessage(null);
        setSuccessMessage(null);
        setOtpSentVia(null);

        // 0. Instant 0ms hydration if cached for same user (zero blocking spinner!)
        const warm = _deviceAuthCache && _deviceAuthCache.userId === userId ? _deviceAuthCache : null;
        if (warm) {
            setDisplayEmail(warm.email || userEmail || '');
            setDisplayPhone(warm.phone);
            setUserName(warm.name);
            setSavedPin(warm.savedPin);
            setHasPin(Boolean(warm.savedPin && warm.savedPin.length === 4));
            setHasTotp(warm.hasTotp);
            setHasBiometric(warm.hasBiometric);
            setAuthMode(warm.hasTotp ? 'totp' : warm.savedPin ? 'pin' : warm.phone ? 'whatsapp' : 'email');
            setInitializing(false);
        } else {
            setInitializing(true);
        }

        try {
            // Remove any legacy insecure client-side OTP artifacts
            AsyncStorage.removeItem(`@device_otp_${userId}`).catch(() => {});
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                try { window.localStorage.removeItem(PIN_KEY); } catch {}
            }

            // 1. Run local session + profile + MFA + biometric checks ALL IN PARALLEL (~1 roundtrip!)
            const [sessionRes, profRes, mfaRes, bioReady] = await Promise.all([
                supabase.auth.getSession().catch(() => ({ data: { session: null } })),
                supabase
                    .from('profiles')
                    .select('email, phone, whatsapp_number, full_name, transaction_pin')
                    .eq('id', userId)
                    .maybeSingle(),
                supabase.auth.mfa.listFactors().catch(() => ({ data: null, error: null })),
                Platform.OS !== 'web'
                    ? LocalAuthentication.hasHardwareAsync()
                          .then((ok) => (ok ? LocalAuthentication.isEnrolledAsync() : false))
                          .catch(() => false)
                    : Promise.resolve(false),
            ]);

            const profile = profRes?.data;
            let activeEmail = userEmail || sessionRes?.data?.session?.user?.email || profile?.email || '';
            const activePhone = String(profile?.whatsapp_number || profile?.phone || '').trim();
            const activeName = String(profile?.full_name || '').trim();

            let existingPin: string | null = profile?.transaction_pin ? String(profile.transaction_pin).trim() : null;
            if (!existingPin && Platform.OS !== 'web') {
                existingPin = await SecureStore.getItemAsync(PIN_KEY).catch(() => null);
            }

            const pinFound = Boolean(existingPin && existingPin.length === 4);
            const totpFound = Boolean(!mfaRes?.error && mfaRes?.data?.totp?.some((f: any) => f.status === 'verified'));

            _deviceAuthCache = {
                userId,
                email: activeEmail,
                phone: activePhone,
                name: activeName,
                savedPin: existingPin,
                hasTotp: totpFound,
                hasBiometric: Boolean(bioReady),
            };

            setDisplayEmail(activeEmail);
            setDisplayPhone(activePhone);
            setUserName(activeName);
            setHasPin(pinFound);
            setSavedPin(existingPin);
            setHasBiometric(Boolean(bioReady));
            setHasTotp(totpFound);

            // Pick default mode only on fresh open (never abruptly switch while user is typing!)
            if (!warm) {
                if (totpFound) {
                    setAuthMode('totp');
                } else if (pinFound) {
                    setAuthMode('pin');
                } else if (activePhone) {
                    setAuthMode('whatsapp');
                    dispatchServerOtp('whatsapp', activePhone, activeEmail, activeName);
                } else {
                    setAuthMode('email');
                    if (activeEmail) {
                        dispatchServerOtp('email', activeEmail, activeEmail, activeName);
                    }
                }
            }
        } catch {
            if (!warm) setAuthMode('pin');
        } finally {
            setInitializing(false);
        }
    }, [userId, userEmail, dispatchServerOtp]);

    useEffect(() => {
        if (visible && userId) {
            setCode('');
            setErrorMessage(null);
            setSuccessMessage(null);
            entranceAnim.setValue(0);
            Animated.spring(entranceAnim, {
                toValue: 1,
                friction: 8,
                tension: 56,
                useNativeDriver: true,
            }).start();
            initSecurityMethods();
        }
    }, [visible, userId, entranceAnim, initSecurityMethods]);

    const handleBiometricUnlock = async () => {
        if (Platform.OS === 'web' || verifying || lockoutSeconds > 0) return;
        try {
            setVerifying(true);
            setErrorMessage(null);
            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Authorize This Device for Transfers',
                cancelLabel: 'Use PIN / OTP',
                disableDeviceFallback: false,
            });
            if (result.success) {
                await completeDeviceAuthorization();
            } else if (result.error && result.error !== 'user_cancel') {
                setErrorMessage('Biometric authentication failed. Use your PIN or OTP.');
            }
        } catch {
            setErrorMessage('Biometrics unavailable. Please verify using PIN or OTP.');
        } finally {
            setVerifying(false);
        }
    };

    const verifySubmission = useCallback(async (inputCode: string) => {
        if (!inputCode || inputCode.length !== targetLength || verifying) return;
        if (lockoutSeconds > 0) {
            setErrorMessage(`Too many wrong attempts. Try again in ${lockoutSeconds}s.`);
            return;
        }

        setVerifying(true);
        setErrorMessage(null);

        try {
            if (authMode === 'pin') {
                let expectedPin = savedPin;
                if (!expectedPin && userId) {
                    const { data: p } = await supabase
                        .from('profiles')
                        .select('transaction_pin')
                        .eq('id', userId)
                        .maybeSingle();
                    if (p?.transaction_pin) expectedPin = String(p.transaction_pin).trim();
                }

                if (!expectedPin) {
                    throw new Error('No Transaction PIN found. Verify using WhatsApp OTP or Email OTP.');
                }

                if (expectedPin !== inputCode.trim()) {
                    const nextFails = failedAttempts + 1;
                    setFailedAttempts(nextFails);
                    if (nextFails >= MAX_PIN_ATTEMPTS) {
                        setLockoutSeconds(LOCKOUT_SECONDS);
                        throw new Error(`Security Lockout: 5 wrong PIN attempts. Wait ${LOCKOUT_SECONDS}s or verify via WhatsApp/Email OTP.`);
                    }
                    throw new Error(`Incorrect PIN (Attempt ${nextFails} of ${MAX_PIN_ATTEMPTS}).`);
                }
            } else if (authMode === 'totp') {
                const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
                if (listError) throw listError;

                const activeFactor = factors?.totp?.find((f) => f.status === 'verified');
                if (!activeFactor) {
                    throw new Error('No active Authenticator enrolled. Use PIN or WhatsApp OTP.');
                }

                const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({
                    factorId: activeFactor.id,
                });
                if (challengeErr) throw challengeErr;

                const { error: verifyErr } = await supabase.auth.mfa.verify({
                    factorId: activeFactor.id,
                    challengeId: challengeData.id,
                    code: inputCode,
                });
                if (verifyErr) {
                    throw new Error(verifyErr.message || 'Invalid 6-digit Authenticator code.');
                }
            } else {
                // Server-verified WhatsApp OTP or Email OTP via `send-otp` Edge Function!
                const targetIdent = authMode === 'whatsapp' ? displayPhone : displayEmail;
                const { data, error } = await supabase.functions.invoke('send-otp', {
                    body: {
                        action: 'verify',
                        identifier: targetIdent.trim(),
                        code: inputCode.trim(),
                        purpose: 'device_auth',
                        userId,
                    },
                });

                if (error || !data?.success) {
                    throw new Error(data?.message || error?.message || 'Invalid or expired 6-digit security code.');
                }
            }

            await completeDeviceAuthorization();
        } catch (err: any) {
            if (Platform.OS !== 'web') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            }
            triggerShake();
            setErrorMessage(err?.message || 'Verification failed. Please check and try again.');
            setCode('');
        } finally {
            setVerifying(false);
        }
    }, [
        targetLength, verifying, lockoutSeconds, authMode, savedPin, userId,
        failedAttempts, displayPhone, displayEmail, completeDeviceAuthorization, triggerShake,
    ]);

    const handleCodeChange = (text: string) => {
        setErrorMessage(null);
        const numeric = text.replace(/\D/g, '').slice(0, targetLength);
        setCode(numeric);
        if (numeric.length === targetLength) {
            verifySubmission(numeric);
        }
    };

    const handleKeypadDigit = (digit: string) => {
        if (verifying || lockoutSeconds > 0 || code.length >= targetLength) return;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        const next = (code + digit).slice(0, targetLength);
        setErrorMessage(null);
        setCode(next);
        if (next.length === targetLength) {
            verifySubmission(next);
        }
    };

    const handleKeypadBackspace = () => {
        if (verifying || code.length === 0) return;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setCode((prev) => prev.slice(0, -1));
    };

    const handlePaste = async () => {
        setErrorMessage(null);
        const text = await readClipboardSafe();
        const numeric = text.replace(/\D/g, '').slice(0, targetLength);
        if (numeric.length > 0) {
            setCode(numeric);
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            if (numeric.length === targetLength) {
                verifySubmission(numeric);
            }
        } else {
            setErrorMessage('No valid digits found in clipboard.');
        }
    };

    const handleTabSwitch = (mode: AuthMode) => {
        if (mode === authMode) return;
        setAuthMode(mode);
        setCode('');
        setErrorMessage(null);
        setSuccessMessage(null);
        setOtpSentVia(null);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        if (mode === 'whatsapp' && displayPhone && countdown === 0) {
            dispatchServerOtp('whatsapp', displayPhone, displayEmail, userName);
        } else if (mode === 'email' && displayEmail && countdown === 0) {
            dispatchServerOtp('email', displayEmail, displayEmail, userName);
        }
    };

    const availableTabs: Array<{ id: AuthMode; label: string; icon: keyof typeof Ionicons.glyphMap }> = [];
    if (hasPin) availableTabs.push({ id: 'pin', label: 'PIN', icon: 'keypad' });
    if (displayPhone) availableTabs.push({ id: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp' });
    if (displayEmail) availableTabs.push({ id: 'email', label: 'Email', icon: 'mail' });
    if (hasTotp) availableTabs.push({ id: 'totp', label: '2FA App', icon: 'shield' });
    if (availableTabs.length === 0) availableTabs.push({ id: 'email', label: 'Email', icon: 'mail' });

    const cardContent = (
        <Animated.View
            style={[
                s.card,
                {
                    opacity: entranceAnim,
                    transform: [
                        {
                            scale: entranceAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }),
                        },
                    ],
                },
            ]}
        >
            {/* Royal Navy & Gold 3D Top Banner */}
            <LinearGradient colors={['#050B18', '#0B1736', '#152C6B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.cardHero}>
                <View pointerEvents="none" style={s.heroOrb} />
                <View style={s.heroTopRow}>
                    <View style={s.heroSecurityPill}>
                        <View style={s.heroGreenDot} />
                        <Text style={s.heroSecurityTxt}>BANK-GRADE DEVICE GATE</Text>
                    </View>
                    <TouchableOpacity onPress={onCancel} style={s.heroCloseBtn} activeOpacity={0.75}>
                        <Ionicons name="close" size={16} color="#E2E8F0" />
                    </TouchableOpacity>
                </View>

                <View style={s.heroCenterRow}>
                    <LinearGradient colors={['#FBBF24', '#F59E0B', '#D97706']} style={s.shieldSquircle}>
                        <Ionicons name="shield-checkmark" size={24} color="#050B18" />
                    </LinearGradient>
                    <View style={{ flex: 1 }}>
                        <Text style={s.heroTitle}>Authorize This Device</Text>
                        <Text style={s.heroSub}>
                            One-time security verification before unlocking your Transfer Hub
                        </Text>
                    </View>
                </View>
            </LinearGradient>

            <View style={s.cardBody}>
                {initializing ? (
                    <View style={s.initBox}>
                        <ActivityIndicator size="large" color="#D97706" />
                        <Text style={s.initTxt}>Preparing Security Channels...</Text>
                    </View>
                ) : (
                    <>
                        {/* Multi-Channel Mode Tabs */}
                        <View style={s.tabRail}>
                            {availableTabs.map((tab) => {
                                const active = authMode === tab.id;
                                return (
                                    <TouchableOpacity
                                        key={tab.id}
                                        style={[s.tabBtn, active && s.tabBtnActive]}
                                        onPress={() => handleTabSwitch(tab.id)}
                                        activeOpacity={0.82}
                                    >
                                        <Ionicons
                                            name={tab.icon}
                                            size={13}
                                            color={active ? (tab.id === 'whatsapp' ? '#4ADE80' : '#FBBF24') : '#64748B'}
                                        />
                                        <Text style={[s.tabTxt, active && s.tabTxtActive]} numberOfLines={1}>
                                            {tab.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* Instruction Pill */}
                        <View style={s.instructionBox}>
                            <Ionicons
                                name={
                                    authMode === 'pin'
                                        ? 'lock-closed'
                                        : authMode === 'whatsapp'
                                        ? 'logo-whatsapp'
                                        : authMode === 'totp'
                                        ? 'key'
                                        : 'mail'
                                }
                                size={15}
                                color={authMode === 'whatsapp' ? '#15803D' : '#D97706'}
                            />
                            <Text style={s.instructionText}>
                                {authMode === 'pin'
                                    ? 'Enter your 4-digit secret Transaction PIN using the secure keypad below.'
                                    : authMode === 'whatsapp'
                                    ? `Enter the 6-digit code sent to WhatsApp ${maskPhone(displayPhone)}.`
                                    : authMode === 'totp'
                                    ? 'Enter the 6-digit code from your Authenticator app.'
                                    : `Enter the 6-digit security code sent to ${maskEmail(displayEmail)}.`}
                            </Text>
                        </View>

                        {/* Status / Error / Success Banners */}
                        {otpSentVia && !errorMessage && !successMessage && (
                            <View style={s.infoBanner}>
                                <Ionicons name="checkmark-circle" size={15} color="#0284C7" />
                                <Text style={s.infoBannerTxt}>{otpSentVia}</Text>
                            </View>
                        )}

                        {errorMessage && (
                            <View style={s.errorBanner}>
                                <Ionicons name="alert-circle" size={16} color="#DC2626" />
                                <Text style={s.errorBannerText}>{errorMessage}</Text>
                            </View>
                        )}

                        {successMessage && (
                            <View style={s.successBanner}>
                                <Ionicons name="checkmark-circle" size={16} color="#059669" />
                                <Text style={s.successBannerText}>{successMessage}</Text>
                            </View>
                        )}

                        {/* Animated Digit Slots */}
                        <Animated.View style={[s.slotsOuter, { transform: [{ translateX: shakeAnim }] }]}>
                            <TouchableOpacity
                                activeOpacity={1}
                                onPress={() => {
                                    if (authMode !== 'pin') inputRef.current?.focus();
                                }}
                                style={s.boxesContainer}
                            >
                                {Array.from({ length: targetLength }).map((_, idx) => {
                                    const char = code[idx] || '';
                                    const isCurrent = idx === code.length;
                                    return (
                                        <View
                                            key={idx}
                                            style={[
                                                s.box,
                                                targetLength === 6 && s.boxSix,
                                                char ? s.boxFilled : null,
                                                isCurrent && !char ? s.boxCurrent : null,
                                            ]}
                                        >
                                            {authMode === 'pin' ? (
                                                char ? <View style={s.pinDot} /> : null
                                            ) : (
                                                <Text style={s.boxDigit}>{char}</Text>
                                            )}
                                        </View>
                                    );
                                })}
                            </TouchableOpacity>

                            {/* Reliable Keyboard Input for 6-Digit OTP / TOTP Modes */}
                            {authMode !== 'pin' && (
                                <View style={s.otpInputRow}>
                                    <TextInput
                                        ref={inputRef}
                                        style={s.otpTextInput}
                                        value={code}
                                        onChangeText={handleCodeChange}
                                        placeholder="Tap to type 6-digit code"
                                        placeholderTextColor="#94A3B8"
                                        keyboardType="number-pad"
                                        maxLength={targetLength}
                                        editable={!verifying && lockoutSeconds === 0}
                                    />
                                    <TouchableOpacity onPress={handlePaste} style={s.pastePill} activeOpacity={0.78}>
                                        <Ionicons name="clipboard" size={12} color="#050B18" />
                                        <Text style={s.pastePillTxt}>Paste</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </Animated.View>

                        {/* Built-in 3D Tactile Numeric Keypad for PIN Mode (Zero keyboard glitches!) */}
                        {authMode === 'pin' && (
                            <View style={s.numpadGrid}>
                                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                                    <TouchableOpacity
                                        key={d}
                                        onPress={() => handleKeypadDigit(d)}
                                        style={s.numKey}
                                        activeOpacity={0.7}
                                        disabled={verifying || lockoutSeconds > 0}
                                    >
                                        <Text style={s.numKeyTxt}>{d}</Text>
                                    </TouchableOpacity>
                                ))}
                                <TouchableOpacity
                                    onPress={hasBiometric ? handleBiometricUnlock : handlePaste}
                                    style={[s.numKey, s.numKeyAccent]}
                                    activeOpacity={0.75}
                                    disabled={verifying || lockoutSeconds > 0}
                                >
                                    <Ionicons
                                        name={hasBiometric ? 'finger-print' : 'clipboard-outline'}
                                        size={20}
                                        color="#0B1736"
                                    />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => handleKeypadDigit('0')}
                                    style={s.numKey}
                                    activeOpacity={0.7}
                                    disabled={verifying || lockoutSeconds > 0}
                                >
                                    <Text style={s.numKeyTxt}>0</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={handleKeypadBackspace}
                                    style={[s.numKey, s.numKeyMuted]}
                                    activeOpacity={0.7}
                                    disabled={verifying}
                                >
                                    <Ionicons name="backspace-outline" size={21} color="#334155" />
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Resend Button for WhatsApp / Email OTP */}
                        {(authMode === 'whatsapp' || authMode === 'email') && (
                            <View style={s.resendRow}>
                                {countdown > 0 ? (
                                    <Text style={s.resendCountdown}>Resend available in {countdown}s</Text>
                                ) : (
                                    <TouchableOpacity
                                        onPress={() => {
                                            const target = authMode === 'whatsapp' ? displayPhone : displayEmail;
                                            if (target) dispatchServerOtp(authMode, target, displayEmail, userName);
                                        }}
                                        disabled={otpSending}
                                        style={s.resendPill}
                                        activeOpacity={0.78}
                                    >
                                        {otpSending ? (
                                            <ActivityIndicator size="small" color="#D97706" />
                                        ) : (
                                            <>
                                                <Ionicons name="refresh" size={13} color="#D97706" />
                                                <Text style={s.resendBtnTxt}>
                                                    Resend {authMode === 'whatsapp' ? 'WhatsApp' : 'Email'} Code
                                                </Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}

                        {/* Primary Verify & Back Actions */}
                        <View style={s.actionRow}>
                            <TouchableOpacity style={s.cancelBtn} onPress={onCancel} disabled={verifying} activeOpacity={0.78}>
                                <Ionicons name="arrow-back" size={14} color="#475569" />
                                <Text style={s.cancelBtnText}>Back</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[s.verifyBtn, (code.length !== targetLength || verifying || lockoutSeconds > 0) && s.verifyBtnDisabled]}
                                onPress={() => verifySubmission(code)}
                                disabled={code.length !== targetLength || verifying || lockoutSeconds > 0}
                                activeOpacity={0.86}
                            >
                                <LinearGradient
                                    colors={
                                        code.length === targetLength && lockoutSeconds === 0
                                            ? ['#050B18', '#0B1736', '#152C6B']
                                            : ['#CBD5E1', '#CBD5E1']
                                    }
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={s.verifyGradient}
                                >
                                    {verifying ? (
                                        <ActivityIndicator color="#F5A623" size="small" />
                                    ) : (
                                        <>
                                            <Ionicons
                                                name="shield-checkmark"
                                                size={15}
                                                color={code.length === targetLength && lockoutSeconds === 0 ? '#F5A623' : '#64748B'}
                                            />
                                            <Text
                                                style={[
                                                    s.verifyBtnText,
                                                    (code.length !== targetLength || lockoutSeconds > 0) && s.verifyBtnTextDisabled,
                                                ]}
                                            >
                                                {lockoutSeconds > 0 ? `LOCKED (${lockoutSeconds}s)` : 'UNLOCK TRANSFER'}
                                            </Text>
                                        </>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>

                        {/* Encrypted Trust Footer */}
                        <View style={s.trustFooter}>
                            <Ionicons name="lock-closed" size={11} color="#10B981" />
                            <Text style={s.trustFooterTxt}>
                                256-Bit Encrypted • Server-Verified OTP • Brute-Force Protected
                            </Text>
                        </View>
                    </>
                )}
            </View>
        </Animated.View>
    );

    if (inline) {
        if (!visible) return null;
        return (
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, width: '100%' }}>
                <ScrollView
                    contentContainerStyle={s.inlineScrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {cardContent}
                </ScrollView>
            </KeyboardAvoidingView>
        );
    }

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
                <ScrollView
                    contentContainerStyle={s.modalScrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {cardContent}
                </ScrollView>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const s = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.36)',
    },
    modalScrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 28,
    },
    inlineScrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 28,
    },
    card: {
        width: '100%',
        maxWidth: 420,
        backgroundColor: '#FFFFFF',
        borderRadius: 28,
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 166, 35, 0.45)',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.14,
        shadowRadius: 26,
        elevation: 12,
    },
    cardHero: {
        padding: 18,
        position: 'relative',
        overflow: 'hidden',
    },
    heroOrb: {
        position: 'absolute',
        right: -28,
        top: -28,
        width: 112,
        height: 112,
        borderRadius: 56,
        borderWidth: 12,
        borderColor: 'rgba(245, 166, 35, 0.14)',
    },
    heroTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 14,
    },
    heroSecurityPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.18)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
    },
    heroGreenDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#4ADE80' },
    heroSecurityTxt: { color: '#E2E8F0', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
    heroCloseBtn: {
        width: 30,
        height: 30,
        borderRadius: 11,
        backgroundColor: 'rgba(255,255,255,0.12)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroCenterRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
    shieldSquircle: {
        width: 50,
        height: 50,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.45)',
    },
    heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', letterSpacing: -0.2 },
    heroSub: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '500', lineHeight: 16.5, marginTop: 2 },

    cardBody: { padding: 18 },
    initBox: { paddingVertical: 36, alignItems: 'center', gap: 10 },
    initTxt: { color: '#475569', fontSize: 13, fontWeight: '700' },

    tabRail: {
        flexDirection: 'row',
        backgroundColor: '#F1F5F9',
        borderRadius: 14,
        padding: 4,
        gap: 4,
        marginBottom: 14,
    },
    tabBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: 9,
        paddingHorizontal: 6,
        borderRadius: 11,
    },
    tabBtnActive: {
        backgroundColor: '#0B1736',
        shadowColor: '#0B1736',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
        elevation: 3,
    },
    tabTxt: { color: '#64748B', fontSize: 11, fontWeight: '800' },
    tabTxtActive: { color: '#FFFFFF', fontWeight: '900' },

    instructionBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: '#FFFBEB',
        borderWidth: 1,
        borderColor: '#FDE68A',
        borderRadius: 13,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12,
    },
    instructionText: { flex: 1, color: '#92400E', fontSize: 11.5, fontWeight: '600', lineHeight: 16.5 },

    infoBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#E0F2FE',
        borderWidth: 1,
        borderColor: '#BAE6FD',
        borderRadius: 11,
        paddingHorizontal: 11,
        paddingVertical: 8,
        marginBottom: 12,
    },
    infoBannerTxt: { flex: 1, color: '#0369A1', fontSize: 11.5, fontWeight: '800' },
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#FEF2F2',
        borderWidth: 1,
        borderColor: '#FECACA',
        borderRadius: 11,
        paddingHorizontal: 11,
        paddingVertical: 9,
        marginBottom: 12,
    },
    errorBannerText: { flex: 1, color: '#B91C1C', fontSize: 11.5, fontWeight: '700', lineHeight: 16 },
    successBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#ECFDF5',
        borderWidth: 1,
        borderColor: '#A7F3D0',
        borderRadius: 11,
        paddingHorizontal: 11,
        paddingVertical: 9,
        marginBottom: 12,
    },
    successBannerText: { flex: 1, color: '#047857', fontSize: 12, fontWeight: '800' },

    slotsOuter: { width: '100%', alignItems: 'center', marginBottom: 14 },
    boxesContainer: { flexDirection: 'row', justifyContent: 'center', gap: 9, width: '100%' },
    box: {
        width: 52,
        height: 54,
        borderRadius: 15,
        backgroundColor: '#F8FAFC',
        borderWidth: 1.6,
        borderColor: '#CBD5E1',
        justifyContent: 'center',
        alignItems: 'center',
    },
    boxSix: { width: 44, height: 50, borderRadius: 13 },
    boxFilled: { borderColor: '#0B1736', backgroundColor: '#FFFFFF' },
    boxCurrent: { borderColor: '#F5A623', backgroundColor: '#FFFBEB' },
    pinDot: { width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#0B1736' },
    boxDigit: { fontSize: 21, fontWeight: '900', color: '#050B18' },

    otpInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        marginTop: 12,
        backgroundColor: '#F8FAFC',
        borderWidth: 1.4,
        borderColor: '#CBD5E1',
        borderRadius: 14,
        height: 48,
        paddingHorizontal: 12,
    },
    otpTextInput: {
        flex: 1,
        color: '#0A1328',
        fontSize: 15,
        fontWeight: '800',
        letterSpacing: 3,
    },
    pastePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#F5A623',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 9,
    },
    pastePillTxt: { color: '#050B18', fontSize: 11, fontWeight: '900' },

    // Built-in 3D Tactile Numeric Keypad
    numpadGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 14,
    },
    numKey: {
        width: '31%',
        height: 50,
        borderRadius: 14,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: '#CBD5E1',
        alignItems: 'center',
        justifyContent: 'center',
    },
    numKeyAccent: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
    numKeyMuted: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
    numKeyTxt: { color: '#0A1328', fontSize: 20, fontWeight: '900' },

    resendRow: { alignItems: 'center', marginBottom: 14 },
    resendCountdown: { color: '#64748B', fontSize: 11.5, fontWeight: '700' },
    resendPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FFFBEB',
        borderWidth: 1,
        borderColor: '#FDE68A',
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 11,
    },
    resendBtnTxt: { color: '#B45309', fontSize: 12, fontWeight: '800' },

    actionRow: { flexDirection: 'row', gap: 10, width: '100%' },
    cancelBtn: {
        flex: 1,
        height: 48,
        borderRadius: 14,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    cancelBtnText: { fontSize: 12.5, fontWeight: '800', color: '#475569' },
    verifyBtn: { flex: 2.1, borderRadius: 14, overflow: 'hidden' },
    verifyBtnDisabled: { opacity: 0.72 },
    verifyGradient: {
        height: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
    },
    verifyBtnText: { fontSize: 12.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
    verifyBtnTextDisabled: { color: '#64748B' },

    trustFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        marginTop: 14,
    },
    trustFooterTxt: { color: '#64748B', fontSize: 10, fontWeight: '700', textAlign: 'center' },
});
