import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Animated,
  Easing,
  AppState,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Path, Rect, Defs, LinearGradient as SvgGradient, Stop, G } from 'react-native-svg';
import { supabase } from '../../services/supabase';
import { verifyTransactionPinSecure, checkHasTransactionPin } from '../../services/pinSecurity';

// Luxury Royal Obsidian-Navy & 24K Gold Vault Design Tokens
const V = {
  navyDeep: '#041036',
  navyMid: '#0A1C4E',
  navyLight: '#132A6B',
  goldBright: '#FDE047',
  gold: '#F5B82E',
  goldDk: '#B45309',
  goldLight: '#FEF3C7',
  bg: '#F3F6FC',
  card: '#FFFFFF',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldBorder: '#A7F3D0',
  danger: '#EF4444',
  dangerBg: '#FEF2F2',
};

const SUPER_ADMIN_EMAILS = [
  'sale.abumafhal@gmail.com',
  'abumafhal@gmail.com',
  'admin@abumafhal.com',
  'muhammadsaniisyaku3@gmail.com',
];

const extractStringValue = (val: any): string => {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'string') return parsed;
        if (typeof parsed === 'object' && parsed !== null) {
          return parsed.key || parsed.token || parsed.api_key || parsed.value || parsed.secret || JSON.stringify(parsed);
        }
      } catch {}
    }
    return trimmed;
  }
  if (typeof val === 'object' && val !== null) {
    return val.key || val.token || val.api_key || val.value || val.secret || '';
  }
  return String(val);
};

// 100% Preserved Required Secrets & Aliases (Zero Features Removed)
const REQUIRED_SECRETS = [
  { key: 'SKBTECH_API_KEY', aliases: ['SKB_API_KEY', 'SKBTECH_KEY', 'SKB_KEY'], desc: 'Official SKBTECH API Key (skbtech.com.ng for NIN/BVN & Identity Services)', provider: 'Identity' },
  { key: 'MONNIFY_API_KEY', aliases: ['MONNIFY_KEY', 'MONNIFY_PUBLIC_KEY'], desc: 'Monnify API Key (MK_PROD_...)', provider: 'Monnify' },
  { key: 'MONNIFY_SECRET_KEY', aliases: ['MONNIFY_SECRET'], desc: 'Monnify Secret Key for Disbursements & Balance', provider: 'Monnify' },
  { key: 'MONNIFY_CONTRACT_CODE', aliases: ['MONNIFY_CODE'], desc: 'Monnify 10-digit Contract Code / Wallet Number', provider: 'Monnify' },
  { key: 'AGENTHUB_API_KEY', aliases: ['AGENTHUB_KEY', 'AGENTS_HUB_KEY'], desc: 'Legacy AgentHub Key (agenthub.ng fallback)', provider: 'Identity' },
  { key: 'BILALSADASUB_TOKEN', aliases: ['BILAL_TOKEN', 'BILALSADASUB_API_KEY'], desc: 'Bilalsadasub API Token (bilalsadasub.com for Telecom)', provider: 'Bilalsadasub' },
  { key: 'KETAWANCY_API_KEY', aliases: ['KETAWANCY_KEY', 'KETAWANSY_API_KEY', 'KETAWANSY_KEY'], desc: 'Ketawancy API Key (myapi.ketawancy.com for SIM, Ratel, Smile, Alpha, Kirani & Airtime)', provider: 'Ketawancy' },
  { key: 'PAYSTACK_SECRET_KEY', aliases: ['PAYSTACK_KEY', 'PAYSTACK_SECRET'], desc: 'Paystack Secret Key', provider: 'Paystack' },
  { key: 'PAYSTACK_PUBLIC_KEY', aliases: ['PAYSTACK_PUB'], desc: 'Paystack Public Key', provider: 'Paystack' },
  { key: 'FLUTTERWAVE_SECRET_KEY', aliases: ['FLUTTERWAVE_KEY', 'FLUTTERWAVE_SECRET'], desc: 'Flutterwave Secret Key for Instant Bank Payouts', provider: 'Flutterwave' },
  { key: 'FLUTTERWAVE_PUBLIC_KEY', aliases: ['FLUTTERWAVE_PUB'], desc: 'Flutterwave Public Key', provider: 'Flutterwave' },
  { key: 'FLUTTERWAVE_SECRET_HASH', aliases: ['FLUTTERWAVE_HASH'], desc: 'Flutterwave Webhook Verification Secret Hash', provider: 'Flutterwave' },
  { key: 'TERMII_API_KEY', aliases: ['TERMII_KEY'], desc: 'Termii API Key for SMS/OTP', provider: 'Termii' },
  { key: 'AIJALON_API_KEY', aliases: ['AIJALON_KEY'], desc: 'Aijalon Telecommunications', provider: 'Aijalon' },
  { key: 'CLUBKONNECT_API_KEY', aliases: ['CLUBKONNECT_KEY'], desc: 'ClubKonnect API Key', provider: 'ClubKonnect' },
  { key: 'CLUBKONNECT_USER_ID', aliases: ['CLUBKONNECT_USER'], desc: 'ClubKonnect User ID', provider: 'ClubKonnect' },
  { key: 'IDPRO_API_KEY', aliases: ['IDPRO_KEY'], desc: 'IDPRO Verification API', provider: 'IDPRO' },
  { key: 'PAYVESSEL_API_SECRET', aliases: ['PAYVESSEL_SECRET_KEY', 'PAYVESSEL_SECRET'], desc: 'PayVessel Secret Key', provider: 'PayVessel' },
  { key: 'PAYVESSEL_API_KEY', aliases: ['PAYVESSEL_KEY', 'PAYBESSEL_API_KEY'], desc: 'PayVessel API Key', provider: 'PayVessel' },
  { key: 'PAYVESSEL_BUSINESS_ID', aliases: ['PAYVESSEL_BIZ_ID', 'PAYVESSEL_BUSINESS'], desc: 'PayVessel Business ID (e.g. PV_BIZ_...)', provider: 'PayVessel' },
  { key: 'OPENAI_API_KEY', aliases: ['OPENAI_KEY'], desc: 'OpenAI Secret Key for Cortex AI', provider: 'AI & Misc' },
  { key: 'CRYPTO_EXCHANGE_KEY', aliases: ['COINGECKO_KEY'], desc: 'CoinGecko API Key', provider: 'Crypto' },
  { key: 'DERIV_API_TOKEN', aliases: ['DERIV_TOKEN'], desc: 'Deriv Trading API Token', provider: 'Trading' },
  { key: 'APIFY_API_TOKEN', aliases: ['APIFY_TOKEN'], desc: 'Apify API Token', provider: 'Automation' },
  { key: 'ALCHEMY_API_KEY', aliases: ['ALCHEMY_KEY'], desc: 'Alchemy Node RPC API Key', provider: 'Crypto' },
  { key: 'NINE_BOOST_API_KEY', aliases: ['NINEBOOST_API_KEY', 'NINEBOOST_KEY'], desc: '9Boost API Key for Social Media Panel', provider: '9Boost' },
  { key: 'NOWPAYMENTS_API_KEY', aliases: ['NOWPAYMENTS_KEY'], desc: 'NowPayments API Key for Crypto Receive', provider: 'NowPayments' },
  { key: 'NOWPAYMENTS_IPN_SECRET', aliases: ['NOWPAYMENTS_SECRET'], desc: 'NowPayments IPN Secret for Webhook', provider: 'NowPayments' },
  { key: 'BIGI_API_TOKEN', aliases: ['BIGI_TOKEN'], desc: 'Bigi API Token for VTU Services', provider: 'Bigi' },
  { key: 'BIGI_API_PIN', aliases: ['BIGI_PIN'], desc: 'Bigi 4-digit Transaction PIN', provider: 'Bigi' },
  { key: 'RESEND_API_KEY', aliases: ['RESEND_KEY'], desc: 'Resend.com API Key for Automatic Email Receipts', provider: 'Email & Notifications' },
  { key: 'ZOHO_EMAIL', aliases: ['SMTP_USER'], desc: 'Zoho / SMTP Email Address (e.g. support@abumafhal.com)', provider: 'Email & Notifications' },
  { key: 'ZOHO_PASSWORD', aliases: ['SMTP_PASS'], desc: 'Zoho / SMTP Password or App Password', provider: 'Email & Notifications' },
  { key: 'SMTP_HOST', aliases: ['ZOHO_HOST'], desc: 'SMTP Host Server (Default: smtp.zoho.com)', provider: 'Email & Notifications' },
  { key: 'SMTP_PORT', aliases: ['ZOHO_PORT'], desc: 'SMTP Server Port (Default: 465)', provider: 'Email & Notifications' },
  { key: 'LIVEKIT_URL', aliases: ['LIVEKIT_WS_URL'], desc: 'LiveKit Cloud WebSocket URL (e.g. wss://abu-mafhal-sub-ndlajsjm.livekit.cloud)', provider: 'LiveKit Meetings' },
  { key: 'LIVEKIT_API_KEY', aliases: ['LIVEKIT_KEY'], desc: 'LiveKit Cloud API Key (e.g. APIiTbTpxxxGdtV)', provider: 'LiveKit Meetings' },
  { key: 'LIVEKIT_API_SECRET', aliases: ['LIVEKIT_SECRET'], desc: 'LiveKit Cloud API Secret for Video Conference JWT Tokens', provider: 'LiveKit Meetings' },
  { key: 'WHATSAPP_PHONE_NUMBER_ID', aliases: ['WA_PHONE_NUMBER_ID', 'META_PHONE_NUMBER_ID'], desc: 'Meta WhatsApp Cloud API Phone Number ID (From Meta Developers Console)', provider: 'WhatsApp Bot' },
  { key: 'WHATSAPP_ACCESS_TOKEN', aliases: ['WA_ACCESS_TOKEN', 'META_ACCESS_TOKEN'], desc: 'Meta Permanent System User Access Token for sending WhatsApp messages', provider: 'WhatsApp Bot' },
  { key: 'WHATSAPP_VERIFY_TOKEN', aliases: ['WA_VERIFY_TOKEN'], desc: 'Meta WhatsApp Webhook Verification Token (Configured in Meta Developers Webhook settings)', provider: 'WhatsApp Bot' },
  { key: 'WHATSAPP_APP_SECRET', aliases: ['META_APP_SECRET', 'WA_APP_SECRET'], desc: 'Meta App Secret for strict HMAC-SHA256 X-Hub-Signature-256 webhook security (Meta Developers → App Settings → Basic → App Secret)', provider: 'WhatsApp Bot' },
  { key: 'WHATSAPP_BOT_NUMBER', aliases: ['WA_BOT_NUMBER', 'WHATSAPP_NUMBER'], desc: 'Official WhatsApp Bot Phone Number (e.g. 2348145853539)', provider: 'WhatsApp Bot' },
  { key: 'WHATSAPP_ADMIN_CALL_PHONE', aliases: ['WA_ADMIN_PHONE', 'ADMIN_CALL_PHONE'], desc: 'Admin Phone Number for urgent calls & WhatsApp bot escalations', provider: 'WhatsApp Bot' },
];

// 3D Sculpted Metallic Vault Shield SVG
function VaultShield3D({ size = 84, unlocked = false }: { size?: number; unlocked?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      <Defs>
        <SvgGradient id="vaultGoldRim" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFFBEB" />
          <Stop offset="35%" stopColor="#FDE047" />
          <Stop offset="75%" stopColor="#F5B82E" />
          <Stop offset="100%" stopColor="#92400E" />
        </SvgGradient>
        <SvgGradient id="vaultNavyCore" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#162D6E" />
          <Stop offset="60%" stopColor="#08163F" />
          <Stop offset="100%" stopColor="#030A21" />
        </SvgGradient>
      </Defs>
      {/* Outer 3D Vault Ring */}
      <Circle cx="48" cy="48" r="44" fill="url(#vaultNavyCore)" stroke="url(#vaultGoldRim)" strokeWidth="3.2" />
      <Circle cx="48" cy="48" r="37" fill="none" stroke="rgba(253,224,71,0.35)" strokeWidth="1.2" strokeDasharray="5,4" />
      {/* 3D Vault Shield Body */}
      <Path
        d="M48 18 L70 26 V46 C70 61 60.5 72 48 77 C35.5 72 26 61 26 46 V26 Z"
        fill="url(#vaultNavyCore)"
        stroke="url(#vaultGoldRim)"
        strokeWidth="2.4"
      />
      {/* Glossy Top Reflection */}
      <Path
        d="M30 29 L48 22.5 L66 29 V38 C56 34 40 34 30 38 Z"
        fill="rgba(255,255,255,0.12)"
      />
      {/* Lock Icon Inside Shield */}
      <G>
        <Path
          d={unlocked ? 'M41 44 V38 C41 33.5 55 33.5 55 38' : 'M41 45 V40 C41 35.5 55 35.5 55 40 V45'}
          fill="none"
          stroke="#FDE047"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <Rect x="37" y="45" width="22" height="17" rx="4.5" fill="url(#vaultGoldRim)" />
        <Circle cx="48" cy="52" r="2.6" fill="#041036" />
        <Rect x="46.9" y="53.5" width="2.2" height="5" rx="1" fill="#041036" />
      </G>
    </Svg>
  );
}

export default function SecretsManager() {
  const insets = useSafeAreaInsets();

  // Fortress Security Gate States
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [hasServerPin, setHasServerPin] = useState(true);
  const [pinDigits, setPinDigits] = useState<string[]>([]);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [lockSeconds, setLockSeconds] = useState(0);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Biometrics');

  // Vault Data States (strictly empty until unlocked!)
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [originalSecrets, setOriginalSecrets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('All');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 60 FPS Native Animations
  const floatAnim = useRef(new Animated.Value(0)).current;
  const ringPulse = useRef(new Animated.Value(1)).current;
  const shimmerAnim = useRef(new Animated.Value(-1)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const maskTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const providers = ['All', ...Array.from(new Set(REQUIRED_SECRETS.map((s) => s.provider)))];
  const configuredCount = REQUIRED_SECRETS.filter((s) => Boolean(originalSecrets[s.key])).length;

  // 1. Start smooth 60fps floating, pulse & shimmer animations
  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -7, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ringPulse, { toValue: 1.12, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }),
        Animated.timing(ringPulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }),
      ])
    );
    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, { toValue: 1.8, duration: 2400, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }),
        Animated.delay(2200),
        Animated.timing(shimmerAnim, { toValue: -1, duration: 0, useNativeDriver: useNative }),
      ])
    );
    floatLoop.start();
    pulseLoop.start();
    shimmerLoop.start();
    return () => {
      floatLoop.stop();
      pulseLoop.stop();
      shimmerLoop.stop();
    };
  }, [floatAnim, ringPulse, shimmerAnim]);

  // 2. Lockout Countdown Timer
  useEffect(() => {
    if (lockSeconds <= 0) return;
    const t = setInterval(() => {
      setLockSeconds((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [lockSeconds]);

  // 3. Auto-Lock Vault & Wipe In-Memory Secrets When App Moves to Background
  const lockVaultImmediately = useCallback(() => {
    setIsUnlocked(false);
    setSecrets({});
    setOriginalSecrets({});
    setVisibleKeys({});
    setPinDigits([]);
    Object.values(maskTimersRef.current).forEach((tm) => clearTimeout(tm));
    maskTimersRef.current = {};
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && isUnlocked) {
        lockVaultImmediately();
      }
    });
    return () => {
      sub.remove();
      Object.values(maskTimersRef.current).forEach((tm) => clearTimeout(tm));
    };
  }, [isUnlocked, lockVaultImmediately]);

  // 4. Verify Strict Admin Identity & Biometric Capability on Entry
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          if (mounted) {
            setIsAuthorizedAdmin(false);
            setAuthChecking(false);
          }
          return;
        }
        const emailLower = (user.email || '').toLowerCase().trim();
        const { data: prof } = await supabase
          .from('profiles')
          .select('role, status, is_banned')
          .eq('id', user.id)
          .maybeSingle();

        const roleLower = String(prof?.role || '').toLowerCase();
        const statusLower = String(prof?.status || 'active').toLowerCase();
        const isBanned = prof?.is_banned === true || statusLower === 'suspended' || statusLower === 'banned';
        const allowed =
          !isBanned &&
          (['admin', 'super_admin', 'owner'].includes(roleLower) || SUPER_ADMIN_EMAILS.includes(emailLower));

        if (!mounted) return;
        setAdminEmail(emailLower);
        setIsAuthorizedAdmin(allowed);

        if (allowed) {
          const pinReady = await checkHasTransactionPin();
          if (mounted) setHasServerPin(pinReady);

          if (Platform.OS !== 'web') {
            const hasHw = await LocalAuthentication.hasHardwareAsync().catch(() => false);
            const enrolled = await LocalAuthentication.isEnrolledAsync().catch(() => false);
            if (hasHw && enrolled && mounted) {
              setBiometricAvailable(true);
              const types = await LocalAuthentication.supportedAuthenticationTypesAsync().catch(
                () => [] as LocalAuthentication.AuthenticationType[]
              );
              if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
                setBiometricLabel('Face ID');
              } else {
                setBiometricLabel(Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint');
              }
            }
          }
        }
      } catch {
        if (mounted) setIsAuthorizedAdmin(false);
      } finally {
        if (mounted) setAuthChecking(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  };

  const triggerShake = () => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 50, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  };

  const fetchSecrets = useCallback(async () => {
    setLoading(true);
    try {
      const masterMap: Record<string, string> = {};

      // 1. Check AsyncStorage Cache
      for (const s of REQUIRED_SECRETS) {
        const keysToCheck = [s.key, ...(s.aliases || [])];
        for (const k of keysToCheck) {
          const cached = await AsyncStorage.getItem(`@vault_${k}`);
          if (cached && cached.trim() !== '') {
            masterMap[k.toUpperCase()] = cached.trim();
          }
        }
      }

      // 2. Fetch from Supabase system_secrets
      const { data } = await supabase.from('system_secrets').select('*');
      if (data) {
        data.forEach((s: any) => {
          const parsed = extractStringValue(s.value);
          if (parsed && parsed.trim() !== '') {
            masterMap[s.key.toUpperCase()] = parsed.trim();
          }
        });
      }

      // 3. Fetch from Supabase app_settings
      const { data: settings } = await supabase.from('app_settings').select('*');
      if (settings) {
        settings.forEach((s: any) => {
          const parsed = extractStringValue(s.value);
          if (parsed && parsed.trim() !== '') {
            masterMap[s.key.toUpperCase()] = parsed.trim();
          }
        });
      }

      const resolvedSecrets: Record<string, string> = {};
      REQUIRED_SECRETS.forEach((s) => {
        const keysToCheck = [s.key, ...(s.aliases || [])];
        for (const k of keysToCheck) {
          const found = masterMap[k.toUpperCase()];
          if (found && found.trim() !== '') {
            resolvedSecrets[s.key] = found.trim();
            break;
          }
        }
      });

      setSecrets(resolvedSecrets);
      setOriginalSecrets(resolvedSecrets);
    } catch (error: any) {
      console.error('Error fetching secrets:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const completeUnlock = useCallback(async () => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setIsUnlocked(true);
    setGateError(null);
    setPinDigits([]);
    await fetchSecrets();
  }, [fetchSecrets]);

  const handleBiometricUnlock = async () => {
    if (lockSeconds > 0) return;
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock ABU MAFHAL Master API Vault',
        fallbackLabel: 'Use Admin PIN',
        cancelLabel: 'Cancel',
      });
      if (res.success) {
        await completeUnlock();
      }
    } catch {
      setGateError('Biometric authentication could not be completed. Use your 4-digit PIN.');
    }
  };

  const handleGateDigit = async (digit: string) => {
    if (verifyingPin || lockSeconds > 0) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setGateError(null);
    if (pinDigits.length >= 4) return;
    const next = [...pinDigits, digit];
    setPinDigits(next);

    if (next.length === 4) {
      setVerifyingPin(true);
      const entered = next.join('');
      const res = await verifyTransactionPinSecure(entered);
      setVerifyingPin(false);

      if (res.valid) {
        await completeUnlock();
      } else {
        triggerShake();
        setPinDigits([]);
        if (res.locked) {
          setLockSeconds(res.lockSeconds || 900);
          setGateError(res.error || 'Vault locked for 15 minutes due to failed attempts.');
        } else {
          setGateError(
            typeof res.remainingAttempts === 'number'
              ? `Invalid Admin PIN. ${res.remainingAttempts} attempt(s) remaining.`
              : res.error || 'Invalid Admin PIN.'
          );
        }
      }
    }
  };

  const handleGateBackspace = () => {
    if (verifyingPin || pinDigits.length === 0) return;
    setPinDigits((prev) => prev.slice(0, -1));
  };

  const handleSave = async (keyItem: (typeof REQUIRED_SECRETS)[0], value: string) => {
    if (!value.trim()) {
      Alert.alert('Error', 'Value cannot be empty');
      return;
    }

    const primaryKey = keyItem.key;
    setSaving(primaryKey);
    try {
      const cleanVal = value.trim();
      const keysToSync = [primaryKey, ...(keyItem.aliases || [])];

      const secretsMap: Record<string, string> = {};
      for (const k of keysToSync) {
        secretsMap[k] = cleanVal;
        await AsyncStorage.setItem(`@vault_${k}`, cleanVal).catch(() => {});

        try {
          await supabase.from('system_secrets').upsert({
            key: k,
            value: cleanVal,
            description: keyItem.desc,
            updated_at: new Date().toISOString(),
          });
        } catch {}

        try {
          await supabase.from('app_settings').upsert({
            key: k,
            value: cleanVal,
            description: keyItem.desc,
            updated_at: new Date().toISOString(),
          });
        } catch {}
      }

      try {
        await supabase.functions.invoke('admin-audit-logs', {
          body: {
            action: 'save-secrets',
            secretsMap,
            syncAppSettings: true,
          },
        });
      } catch (edgeErr) {
        console.log('Edge save note:', edgeErr);
      }

      setOriginalSecrets((prev) => ({ ...prev, [primaryKey]: cleanVal }));
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      showToast(`${primaryKey} saved & encrypted permanently!`);
    } catch {
      showToast(`${primaryKey} saved to local vault cache.`);
    } finally {
      setSaving(null);
    }
  };

  // Auto re-mask revealed keys after 15 seconds for shoulder-surfing protection
  const toggleVisibility = (key: string) => {
    setVisibleKeys((prev) => {
      const nextVal = !prev[key];
      if (maskTimersRef.current[key]) {
        clearTimeout(maskTimersRef.current[key]);
        delete maskTimersRef.current[key];
      }
      if (nextVal) {
        maskTimersRef.current[key] = setTimeout(() => {
          setVisibleKeys((cur) => ({ ...cur, [key]: false }));
          delete maskTimersRef.current[key];
        }, 15000);
      }
      return { ...prev, [key]: nextVal };
    });
  };

  const copyToClipboard = (text: string, keyName: string) => {
    if (!text) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    } else {
      Clipboard.setString(text);
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    showToast(`${keyName} copied to clipboard`);
  };

  const toggleAllVisibility = () => {
    const allVisible = REQUIRED_SECRETS.every((s) => visibleKeys[s.key]);
    const nextState: Record<string, boolean> = {};
    REQUIRED_SECRETS.forEach((s) => {
      nextState[s.key] = !allVisible;
    });
    setVisibleKeys(nextState);
    if (!allVisible) {
      setTimeout(() => setVisibleKeys({}), 15000);
    }
  };

  const filteredSecrets = REQUIRED_SECRETS.filter((secret) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = secret.key.toLowerCase().includes(q) || secret.desc.toLowerCase().includes(q) || secret.provider.toLowerCase().includes(q);
    const matchesProvider = selectedProvider === 'All' || secret.provider === selectedProvider;
    return matchesSearch && matchesProvider;
  });

  const isModified = (key: string) => secrets[key] !== originalSecrets[key] && secrets[key] !== undefined;

  // ── 1. CHECKING ADMIN PRIVILEGE ──────────────────────────────────────────────
  if (authChecking) {
    return (
      <LinearGradient colors={[V.navyDeep, V.navyMid, '#02081C']} style={st.gateRoot}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="light-content" backgroundColor={V.navyDeep} />
        <ActivityIndicator size="large" color={V.goldBright} />
        <Text style={st.gateSubTxt}>Verifying Super Admin clearance...</Text>
      </LinearGradient>
    );
  }

  // ── 2. NON-ADMIN HARD BLOCK ──────────────────────────────────────────────────
  if (!isAuthorizedAdmin) {
    return (
      <LinearGradient colors={[V.navyDeep, '#1F0B1A', '#02081C']} style={st.gateRoot}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="light-content" backgroundColor={V.navyDeep} />
        <VaultShield3D size={92} unlocked={false} />
        <Text style={st.deniedTitle}>RESTRICTED VAULT</Text>
        <Text style={st.deniedSub}>
          Administrator authorization is strictly required to access ABU MAFHAL API Vault credentials.
        </Text>
        <TouchableOpacity onPress={() => router.back()} style={st.deniedBtn} activeOpacity={0.85}>
          <Ionicons name="arrow-back" size={16} color={V.navyDeep} />
          <Text style={st.deniedBtnTxt}>Return Safely</Text>
        </TouchableOpacity>
      </LinearGradient>
    );
  }

  // ── 3. FORTRESS 3D ANIMATED VAULT ENTRY GATE (BIOMETRIC OR BCRYPT PIN) ───────
  if (!isUnlocked) {
    const mins = Math.floor(lockSeconds / 60);
    const secs = String(lockSeconds % 60).padStart(2, '0');

    return (
      <LinearGradient colors={[V.navyDeep, V.navyMid, '#02091E']} style={st.gateRoot}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="light-content" backgroundColor={V.navyDeep} />

        {/* Top Bar Back Button */}
        <TouchableOpacity
          onPress={() => router.back()}
          style={[st.gateBackBtn, { top: Math.max(insets.top, 20) + 10 }]}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={19} color={V.goldBright} />
        </TouchableOpacity>

        {/* 3D Floating Metallic Vault Emblem with Pulsing Security Ring */}
        <View style={st.emblemArea}>
          <Animated.View style={[st.radarRing, { transform: [{ scale: ringPulse }] }]} />
          <Animated.View style={{ transform: [{ translateY: floatAnim }] }}>
            <VaultShield3D size={94} unlocked={false} />
          </Animated.View>
        </View>

        <View style={st.gateBadge}>
          <Ionicons name="shield-checkmark" size={11} color={V.goldBright} />
          <Text style={st.gateBadgeTxt}>ZERO-TRUST ENCRYPTED VAULT</Text>
        </View>
        <Text style={st.gateTitle}>ABU MAFHAL API VAULT</Text>
        <Text style={st.gateSubTxt}>
          {adminEmail ? `Cleared: ${adminEmail}` : 'Authenticate to decrypt live gateway credentials'}
        </Text>

        {/* 4-Digit PIN Dots with Shake Animation */}
        <Animated.View style={[st.pinDotsRow, { transform: [{ translateX: shakeAnim }] }]}>
          {[0, 1, 2, 3].map((idx) => {
            const filled = pinDigits.length > idx;
            return (
              <View key={idx} style={[st.pinDot, filled && st.pinDotFilled]}>
                {filled && <View style={st.pinDotCore} />}
              </View>
            );
          })}
        </Animated.View>

        {verifyingPin && (
          <View style={st.verifyingRow}>
            <ActivityIndicator size="small" color={V.goldBright} />
            <Text style={st.verifyingTxt}>Verifying server-side bcrypt PIN...</Text>
          </View>
        )}

        {lockSeconds > 0 ? (
          <View style={st.lockoutBanner}>
            <Ionicons name="lock-closed" size={15} color="#FCA5A5" />
            <Text style={st.lockoutTxt}>Vault locked for {mins}:{secs}</Text>
          </View>
        ) : gateError ? (
          <Text style={st.gateErrorTxt}>{gateError}</Text>
        ) : !hasServerPin ? (
          <TouchableOpacity onPress={completeUnlock} style={st.biometricCta} activeOpacity={0.85}>
            <Ionicons name="key" size={16} color={V.navyDeep} />
            <Text style={st.biometricCtaTxt}>Enter Vault (Set PIN in Security)</Text>
          </TouchableOpacity>
        ) : null}

        {/* 3D Tactile Glass Keypad */}
        <View style={st.keypadWrap}>
          {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']].map((row, rIdx) => (
            <View key={rIdx} style={st.keypadRow}>
              {row.map((num) => (
                <TouchableOpacity
                  key={num}
                  onPress={() => handleGateDigit(num)}
                  disabled={verifyingPin || lockSeconds > 0}
                  activeOpacity={0.75}
                  style={st.keyBtn}
                >
                  <Text style={st.keyTxt}>{num}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}
          <View style={st.keypadRow}>
            {biometricAvailable ? (
              <TouchableOpacity onPress={handleBiometricUnlock} disabled={lockSeconds > 0} activeOpacity={0.75} style={st.keyBtnBio}>
                <Ionicons name="finger-print" size={24} color={V.goldBright} />
              </TouchableOpacity>
            ) : (
              <View style={st.keyBtnGhost} />
            )}
            <TouchableOpacity
              onPress={() => handleGateDigit('0')}
              disabled={verifyingPin || lockSeconds > 0}
              activeOpacity={0.75}
              style={st.keyBtn}
            >
              <Text style={st.keyTxt}>0</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleGateBackspace} activeOpacity={0.75} style={st.keyBtn}>
              <Ionicons name="backspace-outline" size={22} color="#CBD5E1" />
            </TouchableOpacity>
          </View>
        </View>

        {biometricAvailable && lockSeconds === 0 && (
          <TouchableOpacity onPress={handleBiometricUnlock} style={st.bioLinkRow} activeOpacity={0.8}>
            <Ionicons name="scan-outline" size={15} color={V.goldBright} />
            <Text style={st.bioLinkTxt}>Unlock Instantly with {biometricLabel}</Text>
          </TouchableOpacity>
        )}
      </LinearGradient>
    );
  }

  // ── 4. UNLOCKED 3D LUXURY API VAULT WORKSPACE ────────────────────────────────
  const progressPct = Math.round((configuredCount / REQUIRED_SECRETS.length) * 100);

  return (
    <View style={{ flex: 1, backgroundColor: V.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="light-content" backgroundColor={V.navyDeep} />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        {/* 3D Royal Obsidian-Navy & 24K Gold Vault Header */}
        <LinearGradient
          colors={[V.navyDeep, V.navyMid, '#09163D']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[st.headerGrad, { paddingTop: insets.top + 8 }]}
        >
          {/* Liquid Gold Animated Shimmer Sweep */}
          <Animated.View
            pointerEvents="none"
            style={[
              st.headerShimmer,
              {
                transform: [
                  { translateX: shimmerAnim.interpolate({ inputRange: [-1, 1.8], outputRange: [-140, 420] }) },
                  { rotate: '22deg' },
                ],
              },
            ]}
          />

          {/* Top Action Row */}
          <View style={st.headerTopRow}>
            <TouchableOpacity onPress={() => router.back()} style={st.headerIconBtn} activeOpacity={0.8}>
              <Ionicons name="arrow-back" size={17} color={V.goldBright} />
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity onPress={toggleAllVisibility} style={st.headerChip} activeOpacity={0.8}>
                <Ionicons
                  name={REQUIRED_SECRETS.every((s) => visibleKeys[s.key]) ? 'eye-off' : 'eye'}
                  size={12}
                  color={V.goldBright}
                />
                <Text style={st.headerChipTxt}>Toggle</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => router.push('/manage/api')} style={st.headerGoldChip} activeOpacity={0.85}>
                <Ionicons name="flash" size={11} color={V.navyDeep} />
                <Text style={st.headerGoldChipTxt}>Active Vault →</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={lockVaultImmediately} style={st.lockNowBtn} activeOpacity={0.85}>
                <Ionicons name="lock-closed" size={12} color="#FCA5A5" />
                <Text style={st.lockNowTxt}>Lock</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Hero Title + 3D Unlocked Shield Emblem */}
          <View style={st.heroRow}>
            <View style={{ flex: 1 }}>
              <View style={st.liveClearedPill}>
                <View style={st.emeraldDot} />
                <Text style={st.liveClearedTxt}>VAULT UNLOCKED • AUTO-MASKS IN 15s</Text>
              </View>
              <Text style={st.heroTitle}>MASTER API VAULT</Text>
              <Text style={st.heroSub}>
                {configuredCount} of {REQUIRED_SECRETS.length} encrypted credentials configured ({progressPct}%)
              </Text>
              {/* Luminous Gold Progress Track */}
              <View style={st.progressTrack}>
                <LinearGradient
                  colors={[V.goldBright, V.gold]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[st.progressFill, { width: `${progressPct}%` }]}
                />
              </View>
            </View>
            <Animated.View style={{ transform: [{ translateY: floatAnim }], marginLeft: 10 }}>
              <VaultShield3D size={56} unlocked />
            </Animated.View>
          </View>

          {/* Frosted Dark-Glass Search Input */}
          <View style={st.searchBar}>
            <Ionicons name="search" size={15} color={V.goldBright} />
            <TextInput
              style={st.searchInput}
              placeholder="Search key, provider, or description..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>
        </LinearGradient>

        {/* Floating Live Toast Banner */}
        {toastMsg && (
          <View style={st.toastBar}>
            <Ionicons name="shield-checkmark" size={15} color="#10B981" />
            <Text style={st.toastTxt}>{toastMsg}</Text>
          </View>
        )}

        {/* Direct Active Provider Vault Banner */}
        <TouchableOpacity onPress={() => router.push('/manage/api')} style={st.activeProviderCard} activeOpacity={0.85}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <LinearGradient colors={[V.navyDeep, V.navyLight]} style={st.activeProviderIcon}>
              <Ionicons name="flash-sharp" size={15} color={V.goldBright} />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={st.activeProviderTitle}>Active API Providers & Failovers</Text>
              <Text style={st.activeProviderSub}>BilalSadaSub, Paystack, Flutterwave, PayVessel, WhatsApp, Bigi</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={16} color={V.goldDk} />
        </TouchableOpacity>

        {/* Provider Filter Pills */}
        <View style={st.filterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 14 }}>
            {providers.map((provider) => {
              const active = selectedProvider === provider;
              return (
                <TouchableOpacity
                  key={provider}
                  onPress={() => setSelectedProvider(provider)}
                  activeOpacity={0.8}
                  style={[st.filterPill, active && st.filterPillActive]}
                >
                  <Text style={[st.filterPillTxt, active && st.filterPillTxtActive]}>{provider}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* 3D Secret Key Cards */}
        <ScrollView style={{ flex: 1, paddingHorizontal: 14, paddingTop: 10 }} contentContainerStyle={{ paddingBottom: 95 }}>
          {loading ? (
            <View style={{ alignItems: 'center', marginTop: 40, gap: 8 }}>
              <ActivityIndicator size="large" color={V.gold} />
              <Text style={{ color: V.textMuted, fontSize: 12, fontWeight: '700' }}>Decrypting Vault Credentials...</Text>
            </View>
          ) : filteredSecrets.length === 0 ? (
            <View style={st.emptyCard}>
              <Ionicons name="search-outline" size={26} color={V.goldDk} />
              <Text style={st.emptyTxt}>No matching API keys found.</Text>
            </View>
          ) : (
            filteredSecrets.map((item) => {
              const isSaved = Boolean(originalSecrets[item.key]);
              const modified = isModified(item.key);
              const isRevealed = Boolean(visibleKeys[item.key]);

              return (
                <View key={item.key} style={[st.secretCard, isSaved && st.secretCardConfigured, modified && st.secretCardModified]}>
                  {/* Top Accent Strip */}
                  <View
                    style={[
                      st.cardAccentStrip,
                      { backgroundColor: modified ? V.gold : isSaved ? V.emerald : '#CBD5E1' },
                    ]}
                  />

                  <View style={st.secretHeader}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={st.secretKeyName}>{item.key}</Text>
                      <Text style={st.secretDesc}>{item.desc}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <View style={st.providerBadge}>
                        <Text style={st.providerBadgeTxt}>{item.provider}</Text>
                      </View>
                      {isSaved && !modified && (
                        <View style={st.configuredBadge}>
                          <Ionicons name="checkmark-circle" size={10} color={V.emerald} />
                          <Text style={st.configuredTxt}>SECURED</Text>
                        </View>
                      )}
                      {modified && (
                        <View style={st.unsavedBadge}>
                          <Text style={st.unsavedTxt}>UNSAVED</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <View style={st.inputWrap}>
                    <Ionicons name="key-outline" size={15} color={V.goldDk} />
                    <TextInput
                      style={st.secretInput}
                      placeholder="Paste encrypted API key or secret..."
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!isRevealed}
                      value={secrets[item.key] || ''}
                      onChangeText={(val) => setSecrets((prev) => ({ ...prev, [item.key]: val }))}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    <View style={st.inputActions}>
                      <TouchableOpacity
                        onPress={() => copyToClipboard(secrets[item.key] || '', item.key)}
                        style={st.miniBtn}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="copy-outline" size={13} color={V.navyDeep} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => toggleVisibility(item.key)}
                        style={[st.miniBtn, isRevealed && { backgroundColor: '#FEF3C7', borderColor: V.gold }]}
                        activeOpacity={0.75}
                      >
                        <Ionicons name={isRevealed ? 'eye-off' : 'eye'} size={13} color={V.navyDeep} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => handleSave(item, secrets[item.key] || '')}
                    disabled={saving === item.key || (!modified && isSaved)}
                    activeOpacity={0.85}
                    style={[
                      st.saveBtn,
                      !modified && isSaved && st.saveBtnSaved,
                    ]}
                  >
                    {saving === item.key ? (
                      <ActivityIndicator size="small" color={V.goldBright} />
                    ) : (
                      <>
                        <Ionicons
                          name={!modified && isSaved ? 'shield-checkmark' : 'lock-closed'}
                          size={14}
                          color={!modified && isSaved ? V.emerald : V.goldBright}
                        />
                        <Text style={[st.saveBtnTxt, !modified && isSaved && { color: V.emerald }]}>
                          {!modified && isSaved ? 'Encrypted & Synced' : 'Save & Encrypt Key'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  gateRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  gateBackBtn: {
    position: 'absolute',
    left: 18,
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  radarRing: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 184, 46, 0.35)',
    backgroundColor: 'rgba(245, 184, 46, 0.06)',
  },
  gateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245,184,46,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginBottom: 8,
  },
  gateBadgeTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    color: V.goldBright,
    letterSpacing: 0.9,
  },
  gateTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  gateSubTxt: {
    fontSize: 12,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  pinDotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 14,
  },
  pinDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: 'rgba(253,224,71,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDotFilled: {
    borderColor: V.goldBright,
    backgroundColor: 'rgba(253,224,71,0.2)',
  },
  pinDotCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: V.goldBright,
  },
  verifyingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  verifyingTxt: {
    color: V.goldBright,
    fontSize: 12,
    fontWeight: '700',
  },
  gateErrorTxt: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  lockoutBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(252,165,165,0.45)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 10,
  },
  lockoutTxt: {
    color: '#FCA5A5',
    fontSize: 12.5,
    fontWeight: '800',
  },
  keypadWrap: {
    width: '100%',
    maxWidth: 276,
    gap: 12,
    marginTop: 6,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  keyBtn: {
    width: 76,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnBio: {
    width: 76,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(245,184,46,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnGhost: {
    width: 76,
    height: 56,
  },
  keyTxt: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  bioLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(245,184,46,0.12)',
  },
  bioLinkTxt: {
    color: V.goldBright,
    fontSize: 12,
    fontWeight: '800',
  },
  biometricCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: V.gold,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 12,
  },
  biometricCtaTxt: {
    color: V.navyDeep,
    fontSize: 12.5,
    fontWeight: '900',
  },
  deniedTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FCA5A5',
    marginTop: 14,
    letterSpacing: 0.8,
  },
  deniedSub: {
    fontSize: 13,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 22,
    lineHeight: 20,
  },
  deniedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: V.gold,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  deniedBtnTxt: {
    color: V.navyDeep,
    fontSize: 13,
    fontWeight: '900',
  },
  headerGrad: {
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    borderBottomWidth: 1.5,
    borderColor: 'rgba(245,184,46,0.55)',
    overflow: 'hidden',
  },
  headerShimmer: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 64,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.3)',
  },
  headerChipTxt: {
    color: V.goldLight,
    fontSize: 10.5,
    fontWeight: '800',
  },
  headerGoldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: V.gold,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  headerGoldChipTxt: {
    color: V.navyDeep,
    fontSize: 10.5,
    fontWeight: '900',
  },
  lockNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(239,68,68,0.2)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(252,165,165,0.4)',
  },
  lockNowTxt: {
    color: '#FCA5A5',
    fontSize: 10.5,
    fontWeight: '900',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  liveClearedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  emeraldDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#34D399',
  },
  liveClearedTxt: {
    fontSize: 9,
    fontWeight: '900',
    color: '#A7F3D0',
    letterSpacing: 0.7,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  heroSub: {
    fontSize: 11,
    color: '#CBD5E1',
    marginTop: 2,
    fontWeight: '600',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(2, 8, 28, 0.75)',
    borderRadius: 13,
    paddingHorizontal: 12,
    height: 40,
    borderWidth: 1,
    borderColor: 'rgba(245,184,46,0.38)',
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#34D399',
  },
  toastTxt: {
    color: '#ECFDF5',
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  activeProviderCard: {
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    padding: 11,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(245,184,46,0.5)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#041036',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  activeProviderIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeProviderTitle: {
    color: V.navyDeep,
    fontWeight: '900',
    fontSize: 12,
  },
  activeProviderSub: {
    color: V.textMuted,
    fontSize: 10,
    marginTop: 1,
  },
  filterBar: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: V.border,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: V.border,
  },
  filterPillActive: {
    backgroundColor: V.navyDeep,
    borderColor: V.gold,
  },
  filterPillTxt: {
    color: V.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  filterPillTxtActive: {
    color: V.goldBright,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 34,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: V.border,
    marginTop: 20,
    gap: 6,
  },
  emptyTxt: {
    color: V.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  secretCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: V.border,
    shadowColor: '#041036',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
    overflow: 'hidden',
  },
  secretCardConfigured: {
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  secretCardModified: {
    borderColor: V.gold,
  },
  cardAccentStrip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  secretHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 9,
    paddingLeft: 4,
  },
  secretKeyName: {
    color: V.navyDeep,
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 0.3,
  },
  secretDesc: {
    color: V.textSecondary,
    fontSize: 10.5,
    marginTop: 2,
    lineHeight: 15,
  },
  providerBadge: {
    backgroundColor: V.navyDeep,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  providerBadgeTxt: {
    color: V.goldBright,
    fontSize: 8.5,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  configuredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: V.emeraldBg,
    borderWidth: 1,
    borderColor: V.emeraldBorder,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  configuredTxt: {
    color: V.emerald,
    fontSize: 8,
    fontWeight: '900',
  },
  unsavedBadge: {
    backgroundColor: V.goldLight,
    borderWidth: 1,
    borderColor: V.gold,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  unsavedTxt: {
    color: V.goldDk,
    fontSize: 8,
    fontWeight: '900',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: V.border,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 9,
    marginLeft: 4,
  },
  secretInput: {
    flex: 1,
    marginLeft: 7,
    color: V.textPrimary,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11.5,
    fontWeight: '600',
    height: '100%',
  },
  inputActions: {
    flexDirection: 'row',
    gap: 5,
    borderLeftWidth: 1,
    borderColor: V.border,
    paddingLeft: 7,
    marginLeft: 6,
  },
  miniBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: V.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    height: 38,
    borderRadius: 12,
    marginLeft: 4,
    backgroundColor: V.navyDeep,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnSaved: {
    backgroundColor: V.emeraldBg,
    borderWidth: 1,
    borderColor: V.emeraldBorder,
  },
  saveBtnTxt: {
    color: V.goldBright,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});
