import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Image,
  ScrollView,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';

const L = {
  bg: '#F4F7FB',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  navy: '#0A1628',
  navyMid: '#132645',
  gold: '#D4A017',
  goldAmber: '#F59E0B',
  goldDk: '#92400E',
  goldLight: '#FEF3C7',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldBorder: '#A7F3D0',
  emeraldDk: '#065F46',
  sky: '#0284C7',
  skyBg: '#E0F2FE',
  coral: '#EF4444',
  coralBg: '#FFF1F2',
  coralBorder: '#FECDD3',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

type DeliveryChannel = 'email' | 'whatsapp' | 'sms';

export default function OTP() {
  const params = useLocalSearchParams<{
    email?: string;
    phone?: string;
    mode?: string;
    type?: string;
    name?: string;
    factorId?: string;
    forceResend?: string;
    tempFullName?: string;
    tempUsername?: string;
    tempPhone?: string;
    tempCustomId?: string;
    tempReferralCode?: string;
    source?: string;
  }>();

  const router = useRouter();
  const [targetEmail, setTargetEmail] = useState<string>(params.email || '');
  const [targetPhone, setTargetPhone] = useState<string>(params.phone || params.tempPhone || '');
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [otp, setOtp] = useState<string[]>(new Array(6).fill(''));
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [counter, setCounter] = useState(60);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>(params.tempFullName || params.name || '');
  const [activeChannel, setActiveChannel] = useState<DeliveryChannel>('email');
  const [deliveredViaLabel, setDeliveredViaLabel] = useState<string>('Email');
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const inputRefs = useRef<Array<TextInput | null>>([]);
  const initialEmailSentRef = useRef(false);
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const triggerShake = useCallback(() => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 8, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 5, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  useEffect(() => {
    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();
  }, [entranceAnim]);

  useEffect(() => {
    // Load active user metadata (userId, phone, avatar) in background even when email param exists
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          setActiveUserId(user.id);
          if (!targetEmail && user.email) {
            setTargetEmail(user.email);
          }
          const { data: profile } = await supabase
            .from('profiles')
            .select('full_name, avatar_url, phone, whatsapp_number')
            .eq('id', user.id)
            .maybeSingle();
          if (profile?.full_name) setUserName((prev) => prev || profile.full_name);
          if (profile?.avatar_url) setUserAvatar(profile.avatar_url);
          if (!targetPhone && (profile?.whatsapp_number || profile?.phone)) {
            setTargetPhone(profile.whatsapp_number || profile.phone);
          }
        } else if (!targetPhone) {
          const cachedPhone = await AsyncStorage.getItem('pending_reg_phone').catch(() => null);
          if (cachedPhone) setTargetPhone(cachedPhone);
        }
      } catch {}
    })();
  }, []);

  useEffect(() => {
    if (params.type === '2fa') {
      return;
    }
    if (targetEmail && !initialEmailSentRef.current) {
      initialEmailSentRef.current = true;
      checkAndSendOtpEmail(targetEmail);
    }
  }, [targetEmail]);

  useEffect(() => {
    const timer = counter > 0 && setInterval(() => setCounter((c) => c - 1), 1000);
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [counter]);

  const checkAndSendOtpEmail = async (emailToSend: string) => {
    if (params.type === '2fa') return;
    const isFromSignup =
      params.type === 'signup' ||
      params.mode === 'signup' ||
      params.source === 'registration' ||
      params.source === 'login_unconfirmed';

    if (isFromSignup && params.forceResend !== 'true') {
      try {
        const clean = emailToSend.toLowerCase().trim();
        const existingTimeStr = await AsyncStorage.getItem(`otp_dispatched_at_${clean}`);
        const isFresh = existingTimeStr ? Date.now() - parseInt(existingTimeStr, 10) < 60000 : false;
        if (isFresh) {
          setCounter(60);
          setDeliveredViaLabel('Email');
          return;
        }
      } catch {}
    }

    await sendOtpEmail(emailToSend, true);
  };

  const sendOtpEmail = async (emailToSend: string, isAuto: boolean = false) => {
    if (!emailToSend) return;
    setResending(true);
    setStatusNotice(null);
    try {
      const cleanEmailLower = emailToSend.toLowerCase().trim();
      const isSignup =
        params.mode === 'signup' ||
        params.type === 'signup' ||
        params.source === 'registration' ||
        params.source === 'login_unconfirmed';
      const otpPurpose = isSignup ? 'signup' : 'recovery';

      const { data: edgeRes, error: edgeErr } = await supabase.functions.invoke('send-otp', {
        body: {
          action: 'send',
          identifier: cleanEmailLower,
          channel: 'email',
          purpose: otpPurpose,
          userId: activeUserId || undefined,
          name: params.tempFullName || params.name || userName || undefined,
        },
      });

      if (edgeErr || !edgeRes?.success) {
        throw new Error(
          edgeRes?.message ||
            edgeErr?.message ||
            'Unable to send verification code to your email right now. Please try WhatsApp or SMS.'
        );
      }

      await AsyncStorage.setItem(`otp_dispatched_at_${cleanEmailLower}`, String(Date.now()));
      setActiveChannel('email');
      setDeliveredViaLabel('Email');
      setCounter(60);
      if (!isAuto) {
        setStatusNotice({
          kind: 'success',
          text: `Fresh 6-digit code sent to ${cleanEmailLower}`,
        });
      }
    } catch (error: any) {
      setStatusNotice({
        kind: 'error',
        text: error?.message || 'Could not send email OTP right now.',
      });
    } finally {
      setResending(false);
    }
  };

  const resolvePhoneForOtp = async (): Promise<string> => {
    if (targetPhone && targetPhone.replace(/\D/g, '').length >= 10) return targetPhone;
    const paramPhone = params.phone || params.tempPhone;
    if (paramPhone && paramPhone.replace(/\D/g, '').length >= 10) return paramPhone;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.id) {
        setActiveUserId(user.id);
        const { data: prof } = await supabase
          .from('profiles')
          .select('phone, whatsapp_number')
          .eq('id', user.id)
          .maybeSingle();
        const found = prof?.whatsapp_number || prof?.phone || '';
        if (found) {
          setTargetPhone(found);
          return found;
        }
      }
      if (targetEmail) {
        const { data: profByEmail } = await supabase
          .from('profiles')
          .select('id, phone, whatsapp_number')
          .ilike('email', targetEmail.trim().toLowerCase())
          .maybeSingle();
        if (profByEmail?.id) setActiveUserId(profByEmail.id);
        const found = profByEmail?.whatsapp_number || profByEmail?.phone || '';
        if (found) {
          setTargetPhone(found);
          return found;
        }
      }
      const cached = await AsyncStorage.getItem('pending_reg_phone');
      if (cached) {
        setTargetPhone(cached);
        return cached;
      }
    } catch {}
    return '';
  };

  const handleSendPhoneOtp = async (preferredChannel: 'whatsapp' | 'sms') => {
    const phoneToUse = await resolvePhoneForOtp();
    if (!phoneToUse) {
      setStatusNotice({
        kind: 'error',
        text: 'Phone number not linked yet. Please use Email OTP.',
      });
      return;
    }

    setResending(true);
    setStatusNotice(null);
    try {
      const isSignup =
        params.mode === 'signup' ||
        params.type === 'signup' ||
        params.source === 'registration' ||
        params.source === 'login_unconfirmed';
      const otpPurpose = isSignup ? 'signup' : 'recovery';

      const { data, error } = await supabase.functions.invoke('send-otp', {
        body: {
          action: 'send',
          identifier: phoneToUse,
          channel: preferredChannel,
          purpose: otpPurpose,
          userId: activeUserId || undefined,
          name: params.tempFullName || params.name || userName || undefined,
          fallbackEmail: targetEmail ? targetEmail.toLowerCase().trim() : undefined,
        },
      });

      if (error || !data?.success) {
        throw new Error(
          data?.message ||
            error?.message ||
            `Unable to send code via ${preferredChannel.toUpperCase()} right now. Please try Email OTP.`
        );
      }

      const viaLabel =
        Array.isArray(data?.deliveredVia) && data.deliveredVia.length > 0
          ? data.deliveredVia.join(' & ')
          : preferredChannel === 'whatsapp'
            ? 'WhatsApp'
            : 'SMS';

      setActiveChannel(preferredChannel);
      setDeliveredViaLabel(viaLabel);
      setCounter(60);
      setStatusNotice({
        kind: 'success',
        text: `6-digit security code delivered via ${viaLabel}! Enter it below.`,
      });

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch (e: any) {
      setStatusNotice({
        kind: 'error',
        text: e?.message || 'Unable to deliver phone OTP at this time.',
      });
    } finally {
      setResending(false);
    }
  };

  const handleOtpChange = (text: string, index: number) => {
    setStatusNotice(null);
    const numeric = text.replace(/[^0-9]/g, '');
    if (numeric.length >= 6) {
      const digits = numeric.slice(0, 6).split('');
      setOtp(digits);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      handleVerifyWithDigits(numeric.slice(0, 6));
      return;
    }

    const value = numeric.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (newOtp.every((digit) => digit !== '') && newOtp.join('').length === 6) {
      handleVerifyWithDigits(newOtp.join(''));
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyWithDigits = async (codeToken: string) => {
    if (codeToken.length !== 6 || loading) return;

    setLoading(true);
    setStatusNotice(null);

    // Google Authenticator 2FA TOTP Verification Flow
    if (params.type === '2fa') {
      try {
        let factorId = params.factorId;
        if (!factorId) {
          const { data: mfaData } = await supabase.auth.mfa.listFactors();
          const activeTotp = mfaData?.totp?.find((f: any) => f.status === 'verified');
          factorId = activeTotp?.id;
        }
        if (!factorId) {
          throw new Error('No active Google Authenticator factor found on this account.');
        }

        const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
          factorId,
        });
        if (challengeError) throw challengeError;

        const { error: verifyError } = await supabase.auth.mfa.verify({
          factorId,
          challengeId: challengeData.id,
          code: codeToken,
        });
        if (verifyError) throw verifyError;

        await AsyncStorage.setItem('mfa_verified_session', 'true');
        await AsyncStorage.setItem('app_unlocked', 'false');

        let userPin =
          Platform.OS === 'web'
            ? await AsyncStorage.getItem('user_transaction_pin')
            : await SecureStore.getItemAsync('user_transaction_pin');

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!userPin && user?.id) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('transaction_pin')
            .eq('id', user.id)
            .maybeSingle();
          if (prof?.transaction_pin) userPin = String(prof.transaction_pin);
        }

        if (user?.id && userPin) {
          if (Platform.OS === 'web') {
            await AsyncStorage.setItem(`user_transaction_pin_${user.id}`, userPin);
            await AsyncStorage.setItem('user_transaction_pin', userPin);
          } else {
            await SecureStore.setItemAsync(`user_transaction_pin_${user.id}`, userPin);
            await SecureStore.setItemAsync('user_transaction_pin', userPin);
          }
        }

        router.replace((userPin ? '/(auth)/pin' : '/(auth)/pin-setup') as any);
        return;
      } catch (err: any) {
        setLoading(false);
        triggerShake();
        setStatusNotice({
          kind: 'error',
          text: err?.message || 'Invalid 6-digit Authenticator code. Please try again.',
        });
        return;
      }
    }

    try {
      const inputCode = codeToken.trim();
      const normalizedEmail = (targetEmail || '').toLowerCase().trim();
      const isResetPassword = params.mode === 'reset-password' || params.mode === 'account-password';
      const otpPurpose = isResetPassword ? 'recovery' : 'signup';

      // 🛡️ STRICT 100% SERVER-SIDE OTP VERIFICATION (ZERO CLIENT AsyncStorage BYPASS!)
      let isCodeValid = false;
      let nativeVerifySuccess = false;
      let activeAuthSession = null;
      let serverResetToken: string | null = null;
      let lastServerError = '';

      const fallbackPhone = targetPhone || params.phone || params.tempPhone;

      // Try active channel identifier first so phone-dispatched OTP matches immediately
      const identifiersToVerify =
        activeChannel !== 'email' && fallbackPhone
          ? [fallbackPhone, normalizedEmail].filter(Boolean)
          : [normalizedEmail, fallbackPhone].filter(Boolean);

      for (const ident of identifiersToVerify) {
        if (isCodeValid) break;
        try {
          const { data: verifyData, error: verifyErr } = await supabase.functions.invoke('send-otp', {
            body: {
              action: 'verify',
              identifier: ident,
              code: inputCode,
              purpose: otpPurpose,
              userId: activeUserId || undefined,
            },
          });
          if (!verifyErr && verifyData?.success === true) {
            isCodeValid = true;
            if (verifyData?.resetToken) {
              serverResetToken = String(verifyData.resetToken);
            }
          } else if (verifyData?.message) {
            lastServerError = verifyData.message;
          }
        } catch {}
      }

      // Fallback to Supabase Auth native verifyOtp ONLY if send-otp didn't match
      if (!isCodeValid && normalizedEmail) {
        const otpTypesToTry: Array<'signup' | 'email' | 'recovery'> = isResetPassword
          ? ['recovery', 'email']
          : ['signup', 'email'];

        for (const otpType of otpTypesToTry) {
          try {
            const { data: authData, error: authErr } = await supabase.auth.verifyOtp({
              email: normalizedEmail,
              token: inputCode,
              type: otpType,
            });

            if (!authErr && (authData?.session || authData?.user)) {
              nativeVerifySuccess = true;
              isCodeValid = true;
              if (authData.session) {
                activeAuthSession = authData.session;
                await supabase.auth.setSession(authData.session);
              }
              break;
            }
          } catch {}
        }
      }

      if (!isCodeValid && !nativeVerifySuccess) {
        throw new Error(
          lastServerError || 'Invalid or expired 6-digit OTP code. Please check your messages and try again.'
        );
      }

      const isSignupFlow =
        params.type === 'signup' ||
        params.mode === 'signup' ||
        params.source === 'registration' ||
        params.source === 'login_unconfirmed';
      let newlyCreatedUserId: string | null = null;

      // 🛡️ ONLY CREATE USER RECORD IN DB AFTER PASSING SERVER OTP VERIFICATION!
      if (isSignupFlow && params.source !== 'login_unconfirmed') {
        const pendingPass = await AsyncStorage.getItem('pending_auth_pass');
        const pendingName =
          params.tempFullName ||
          params.name ||
          (await AsyncStorage.getItem('pending_reg_full_name')) ||
          userName;
        const pendingUsername =
          params.tempUsername || (await AsyncStorage.getItem('pending_reg_username'));
        const pendingPhone =
          params.tempPhone ||
          params.phone ||
          (await AsyncStorage.getItem('pending_reg_phone'));
        const pendingCountry = (await AsyncStorage.getItem('pending_reg_country')) || 'Nigeria';
        const pendingRef =
          params.tempReferralCode || (await AsyncStorage.getItem('pending_referral_code'));

        const { data: createData, error: createErr } = await supabase.functions.invoke('auth-signup', {
          body: {
            email: normalizedEmail,
            password: pendingPass,
            full_name: pendingName,
            username: pendingUsername,
            phone: pendingPhone,
            country: pendingCountry,
            referral_code: pendingRef || null,
          },
        });

        if (createErr || !createData?.success) {
          throw new Error(
            createData?.error || createErr?.message || 'Unable to complete account creation after OTP verification.'
          );
        }

        if (createData?.user?.id) newlyCreatedUserId = createData.user.id;

        if (pendingPass) {
          try {
            const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
              email: normalizedEmail,
              password: pendingPass,
            });
            if (!signInErr && authData?.session) {
              await supabase.auth.setSession(authData.session);
              activeAuthSession = authData.session;
              await AsyncStorage.setItem('has_active_session', 'true');
              await AsyncStorage.setItem('app_unlocked', 'true');
            }
          } catch {}
        }
      } else if (!activeAuthSession && !isResetPassword) {
        try {
          const pendingPass = await AsyncStorage.getItem('pending_auth_pass');
          const emailToLogin = (await AsyncStorage.getItem('pending_auth_email')) || normalizedEmail;
          if (pendingPass && emailToLogin) {
            const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
              email: emailToLogin,
              password: pendingPass,
            });
            if (!signInErr && authData?.session) {
              await supabase.auth.setSession(authData.session);
              activeAuthSession = authData.session;
              await AsyncStorage.setItem('has_active_session', 'true');
              await AsyncStorage.setItem('app_unlocked', 'true');
            }
          }
        } catch {}
      } else if (activeAuthSession) {
        await AsyncStorage.setItem('has_active_session', 'true');
        await AsyncStorage.setItem('app_unlocked', 'true');
      }

      // Clear temporary registration values
      await AsyncStorage.multiRemove([
        `recovery_otp_${normalizedEmail}`,
        `recovery_otp_${targetEmail}`,
        'latest_generated_otp',
        'pending_auth_pass',
        'pending_reg_full_name',
        'pending_reg_username',
        'pending_reg_phone',
      ]).catch(() => {});

      const {
        data: { user },
      } = await supabase.auth.getUser();
      const confirmedUserId = user?.id || newlyCreatedUserId;
      if (confirmedUserId) {
        await AsyncStorage.setItem(`verified_user_${confirmedUserId}`, 'true');
        try {
          await supabase.from('profiles').update({ status: 'active' }).eq('id', confirmedUserId);
        } catch {}

        // Trigger Automatic Virtual Account Generation in Background
        supabase.functions
          .invoke('create-virtual-account', { body: { userId: confirmedUserId } })
          .catch(() => {});

        // Trigger Automatic Referral Recording
        try {
          const pendingRef =
            params.tempReferralCode || (await AsyncStorage.getItem('pending_referral_code'));
          if (pendingRef && pendingRef.trim()) {
            await supabase.rpc('record_referral', {
              referee_user_id: confirmedUserId,
              referral_input: pendingRef.trim(),
            });
            await AsyncStorage.removeItem('pending_referral_code');
          }
        } catch {}
      }

      if (user && params.tempFullName) {
        await supabase.from('profiles').insert({
          id: user.id,
          full_name: params.tempFullName,
          username: params.tempUsername,
          phone: params.tempPhone,
          email: targetEmail,
          custom_id: params.tempCustomId,
          referral_code: params.tempReferralCode || null,
          role: 'user',
          balance: 0,
        });
      }

      const isResetFlow = params.mode === 'reset-password' || params.mode === 'account-password';
      const targetPath = isResetFlow ? '/(auth)/reset-password' : '/(auth)/pin-setup';
      const nextParams: Record<string, string> = {
        email: targetEmail,
        ...(serverResetToken ? { resetToken: serverResetToken } : {}),
      };
      const successMsg = isResetFlow
        ? '6-digit OTP verified securely! Now set your new account password.'
        : '6-digit OTP verified securely!';

      if (Platform.OS === 'web') {
        setStatusNotice({ kind: 'success', text: successMsg });
        setTimeout(() => {
          router.replace({ pathname: targetPath as any, params: nextParams });
        }, 400);
      } else {
        Alert.alert('Verified ✅', successMsg, [
          {
            text: isResetFlow ? 'Set New Password' : 'Continue',
            onPress: () => router.replace({ pathname: targetPath as any, params: nextParams }),
          },
        ]);
      }
    } catch (error: any) {
      triggerShake();
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setStatusNotice({
        kind: 'error',
        text: error?.message || 'Invalid 6-digit code. Please check your messages and try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePasteCode = async () => {
    try {
      let text = '';
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText();
      } else {
        text = await Clipboard.getStringAsync();
      }

      const cleaned = (text || '').replace(/[^0-9]/g, '').trim();
      if (cleaned.length >= 6) {
        const digits = cleaned.slice(0, 6).split('');
        setOtp(digits);
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        handleVerifyWithDigits(cleaned.slice(0, 6));
      } else if (cleaned.length > 0) {
        const digits = [...otp];
        for (let i = 0; i < cleaned.length && i < 6; i++) digits[i] = cleaned[i];
        setOtp(digits);
        if (digits.every((d) => d !== '')) handleVerifyWithDigits(digits.join(''));
        else inputRefs.current[Math.min(cleaned.length, 5)]?.focus();
      } else {
        setStatusNotice({
          kind: 'error',
          text: 'No 6-digit code found in clipboard. Copy your code first, then tap Paste.',
        });
      }
    } catch {}
  };

  const getUserInitial = () => {
    if (userName && userName.trim()) return userName.trim().charAt(0).toUpperCase();
    if (targetEmail && targetEmail.trim()) return targetEmail.trim().charAt(0).toUpperCase();
    return 'A';
  };

  const is2FA = params.type === '2fa';
  const maskedDestination =
    activeChannel === 'email'
      ? targetEmail || 'your registered email'
      : targetPhone || targetEmail || 'your registered phone';

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship Navy & Gold Top Curve Banner */}
      <LinearGradient
        colors={['#0A1628', '#152C52', '#0D1E3B']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.heroBackdrop}
      >
        <View style={s.heroGoldOrb} />
      </LinearGradient>

      <SafeAreaView style={s.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={s.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Top Navigation Row */}
            <View style={s.topBar}>
              <TouchableOpacity
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login' as any))}
                style={s.backBtn}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={18} color="#FDE047" />
              </TouchableOpacity>

              <View style={s.securityBadge}>
                <Ionicons name="shield-checkmark" size={13} color="#4ADE80" />
                <Text style={s.securityBadgeText}>
                  {is2FA ? '2FA AUTH SHIELD' : 'OTP FORTRESS'}
                </Text>
              </View>

              <View style={{ width: 38 }} />
            </View>

            {/* 3D Executive Verification Card */}
            <Animated.View
              style={[
                s.card3D,
                {
                  opacity: entranceAnim,
                  transform: [
                    {
                      translateY: entranceAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [18, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              {/* Emblem & Lock Crest */}
              <View style={s.avatarWrapper}>
                <LinearGradient
                  colors={['#FDE047', '#F59E0B', '#B45309']}
                  style={s.avatarBorderRing}
                >
                  <View style={s.avatarInner}>
                    {is2FA ? (
                      <Ionicons name="key" size={26} color="#FDE047" />
                    ) : userAvatar ? (
                      <Image source={{ uri: userAvatar }} style={s.avatarImage} />
                    ) : (
                      <Text style={s.avatarInitialText}>{getUserInitial()}</Text>
                    )}
                  </View>
                </LinearGradient>
                <View style={s.lockBadge}>
                  <Ionicons name="lock-closed" size={11} color={L.navy} />
                </View>
              </View>

              <Text style={s.titleText}>
                {is2FA ? '2-Factor Authentication' : 'Verify Security Code'}
              </Text>
              <Text style={s.subtitleText}>
                {is2FA
                  ? 'Enter the dynamic 6-digit code from Google Authenticator or Authy'
                  : 'Enter the 6-digit verification code sent to:'}
              </Text>

              {is2FA ? (
                <View style={s.timerPill}>
                  <Ionicons name="timer-outline" size={13} color={L.goldDk} />
                  <Text style={s.timerPillText}>Refreshes every 30 seconds</Text>
                </View>
              ) : (
                <View style={s.destPill}>
                  <Ionicons
                    name={activeChannel === 'email' ? 'mail' : activeChannel === 'whatsapp' ? 'logo-whatsapp' : 'chatbubble-ellipses'}
                    size={13}
                    color={activeChannel === 'whatsapp' ? '#16A34A' : L.goldDk}
                  />
                  <Text style={s.destPillText} numberOfLines={1}>
                    {maskedDestination}
                  </Text>
                  <View style={s.viaChip}>
                    <Text style={s.viaChipText}>{deliveredViaLabel}</Text>
                  </View>
                </View>
              )}

              {/* Live Status / Error Banner */}
              {statusNotice && (
                <View
                  style={[
                    s.noticeBanner,
                    statusNotice.kind === 'error' ? s.noticeBannerErr : s.noticeBannerOk,
                  ]}
                >
                  <Ionicons
                    name={statusNotice.kind === 'error' ? 'alert-circle' : 'checkmark-circle'}
                    size={16}
                    color={statusNotice.kind === 'error' ? L.coral : L.emerald}
                  />
                  <Text
                    style={[
                      s.noticeBannerText,
                      { color: statusNotice.kind === 'error' ? '#9F1239' : L.emeraldDk },
                    ]}
                  >
                    {statusNotice.text}
                  </Text>
                </View>
              )}

              {/* 1-Tap Smart Paste Pill */}
              <TouchableOpacity onPress={handlePasteCode} style={s.pasteBtn3D} activeOpacity={0.82}>
                <Ionicons name="clipboard-outline" size={15} color={L.goldDk} />
                <Text style={s.pasteBtnText}>Paste 6-Digit Code</Text>
                <View style={s.pasteHintBadge}>
                  <Text style={s.pasteHintText}>1-TAP</Text>
                </View>
              </TouchableOpacity>

              {/* 6-Digit 3D OTP Input Boxes */}
              <Animated.View style={[s.otpRow, { transform: [{ translateX: shakeAnim }] }]}>
                {otp.map((digit, index) => (
                  <View key={index} style={[s.otpBox3D, digit ? s.otpBoxFilled : s.otpBoxEmpty]}>
                    <TextInput
                      ref={(ref) => {
                        inputRefs.current[index] = ref;
                      }}
                      style={s.otpInput}
                      keyboardType="number-pad"
                      maxLength={6}
                      value={digit}
                      onChangeText={(value) => handleOtpChange(value, index)}
                      onKeyPress={(e) => handleKeyPress(e, index)}
                      selectionColor={L.goldAmber}
                    />
                  </View>
                ))}
              </Animated.View>

              {/* 3D Royal Navy & Gold Confirm Button */}
              <TouchableOpacity
                onPress={() => handleVerifyWithDigits(otp.join(''))}
                disabled={loading || otp.join('').length < 6}
                activeOpacity={0.86}
                style={[
                  s.verifyBtn3D,
                  (loading || otp.join('').length < 6) && s.verifyBtnDisabled,
                ]}
              >
                <LinearGradient
                  colors={['#0A1628', '#152C52']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.verifyBtnGrad}
                >
                  {loading ? (
                    <ActivityIndicator color="#FDE047" size="small" />
                  ) : (
                    <View style={s.verifyBtnInner}>
                      <Ionicons name="shield-checkmark" size={18} color="#FDE047" />
                      <Text style={s.verifyBtnText}>
                        {is2FA ? 'Verify 2FA Code' : 'Confirm Verification'}
                      </Text>
                    </View>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              {/* Multi-Channel Instant Resend Dock (Email | WhatsApp | SMS) */}
              {is2FA ? (
                <View style={s.syncFooter}>
                  <Ionicons name="shield-outline" size={13} color={L.textMuted} />
                  <Text style={s.syncFooterText}>
                    Protected by Time-based One-Time Password (RFC 6238)
                  </Text>
                </View>
              ) : (
                <View style={s.channelDock}>
                  <View style={s.channelHeaderRow}>
                    <Text style={s.channelHeaderText}>SEND CODE VIA ANOTHER CHANNEL</Text>
                    {counter > 0 ? (
                      <View style={s.counterBadge}>
                        <Text style={s.counterText}>Retry in {counter}s</Text>
                      </View>
                    ) : (
                      <Text style={s.readyText}>Ready</Text>
                    )}
                  </View>

                  <View style={s.channelButtonsRow}>
                    <TouchableOpacity
                      disabled={counter > 0 || resending}
                      onPress={() => sendOtpEmail(targetEmail, false)}
                      activeOpacity={0.82}
                      style={[
                        s.channelTile3D,
                        activeChannel === 'email' && s.channelTileActive,
                        (counter > 0 || resending) && s.channelTileMuted,
                      ]}
                    >
                      <Ionicons
                        name="mail-outline"
                        size={16}
                        color={activeChannel === 'email' ? '#FDE047' : L.navy}
                      />
                      <Text
                        style={[
                          s.channelTileTxt,
                          activeChannel === 'email' && s.channelTileTxtActive,
                        ]}
                      >
                        Email
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={counter > 0 || resending}
                      onPress={() => handleSendPhoneOtp('whatsapp')}
                      activeOpacity={0.82}
                      style={[
                        s.channelTile3D,
                        activeChannel === 'whatsapp' && s.channelTileWaActive,
                        (counter > 0 || resending) && s.channelTileMuted,
                      ]}
                    >
                      <Ionicons
                        name="logo-whatsapp"
                        size={16}
                        color={activeChannel === 'whatsapp' ? '#FFFFFF' : '#16A34A'}
                      />
                      <Text
                        style={[
                          s.channelTileTxt,
                          activeChannel === 'whatsapp' && { color: '#FFFFFF', fontWeight: '900' },
                        ]}
                      >
                        WhatsApp
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={counter > 0 || resending}
                      onPress={() => handleSendPhoneOtp('sms')}
                      activeOpacity={0.82}
                      style={[
                        s.channelTile3D,
                        activeChannel === 'sms' && s.channelTileActive,
                        (counter > 0 || resending) && s.channelTileMuted,
                      ]}
                    >
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={16}
                        color={activeChannel === 'sms' ? '#FDE047' : L.sky}
                      />
                      <Text
                        style={[
                          s.channelTileTxt,
                          activeChannel === 'sms' && s.channelTileTxtActive,
                        ]}
                      >
                        SMS
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {resending && (
                    <View style={s.sendingRow}>
                      <ActivityIndicator size="small" color={L.goldAmber} />
                      <Text style={s.sendingText}>Dispatching secure 6-digit code...</Text>
                    </View>
                  )}

                  <Text style={s.channelFootnote}>
                    WhatsApp automatically falls back to instant DND SMS & Email if your 24h WhatsApp window is closed.
                  </Text>
                </View>
              )}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  heroBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 220,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    overflow: 'hidden',
  },
  heroGoldOrb: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  securityBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  card3D: {
    backgroundColor: L.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 5,
    borderBottomColor: '#CBD5E1',
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 8,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: 14,
  },
  avatarBorderRing: {
    width: 68,
    height: 68,
    borderRadius: 24,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInner: {
    width: 62,
    height: 62,
    borderRadius: 21,
    backgroundColor: L.navy,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 62,
    height: 62,
  },
  avatarInitialText: {
    color: '#FDE047',
    fontSize: 25,
    fontWeight: '900',
  },
  lockBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 22,
    height: 22,
    borderRadius: 8,
    backgroundColor: '#FDE047',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    color: L.textPrimary,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginBottom: 4,
    textAlign: 'center',
  },
  subtitleText: {
    color: L.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 10,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 16,
  },
  timerPillText: {
    color: L.goldDk,
    fontSize: 11,
    fontWeight: '800',
  },
  destPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginBottom: 14,
    maxWidth: '100%',
  },
  destPillText: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '800',
    flexShrink: 1,
  },
  viaChip: {
    backgroundColor: L.emeraldBg,
    borderWidth: 1,
    borderColor: L.emeraldBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 7,
  },
  viaChipText: {
    color: L.emeraldDk,
    fontSize: 9.5,
    fontWeight: '900',
  },
  noticeBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 14,
  },
  noticeBannerOk: {
    backgroundColor: L.emeraldBg,
    borderColor: L.emeraldBorder,
  },
  noticeBannerErr: {
    backgroundColor: L.coralBg,
    borderColor: L.coralBorder,
  },
  noticeBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  pasteBtn3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#F59E0B',
    borderBottomColor: '#D97706',
    borderRadius: 14,
    paddingVertical: 7.5,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  pasteBtnText: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  pasteHintBadge: {
    backgroundColor: L.navy,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pasteHintText: {
    color: '#FDE047',
    fontSize: 8.5,
    fontWeight: '900',
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    gap: 6,
    marginBottom: 20,
  },
  otpBox3D: {
    flex: 1,
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxEmpty: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderBottomColor: '#94A3B8',
  },
  otpBoxFilled: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
    borderBottomColor: '#B45309',
  },
  otpInput: {
    color: L.navy,
    fontSize: 22,
    fontWeight: '900',
    width: '100%',
    textAlign: 'center',
  },
  verifyBtn3D: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderBottomWidth: 4,
    borderBottomColor: '#B45309',
    marginBottom: 18,
  },
  verifyBtnDisabled: {
    opacity: 0.65,
  },
  verifyBtnGrad: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  verifyBtnText: {
    color: '#FDE047',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  syncFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  syncFooterText: {
    color: L.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  channelDock: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: L.cardBorder,
    padding: 12,
  },
  channelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  channelHeaderText: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  counterBadge: {
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  counterText: {
    color: L.goldDk,
    fontSize: 10,
    fontWeight: '900',
  },
  readyText: {
    color: L.emerald,
    fontSize: 10,
    fontWeight: '900',
  },
  channelButtonsRow: {
    flexDirection: 'row',
    gap: 7,
  },
  channelTile3D: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  channelTileActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  channelTileWaActive: {
    backgroundColor: '#16A34A',
    borderColor: '#16A34A',
    borderBottomColor: '#15803D',
  },
  channelTileMuted: {
    opacity: 0.55,
  },
  channelTileTxt: {
    color: L.textPrimary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  channelTileTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  sendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 9,
  },
  sendingText: {
    color: L.goldDk,
    fontSize: 11,
    fontWeight: '700',
  },
  channelFootnote: {
    color: L.textMuted,
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 14,
    marginTop: 9,
  },
});
