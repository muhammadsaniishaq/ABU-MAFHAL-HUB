import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  Share,
  Image,
  Dimensions,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';

import { supabase } from '../../services/supabase';
import { useAppSettings } from '../../hooks/useAppSettings';
import SecurityModal from '../../components/SecurityModal';
import ErrorBoundary from '../../components/ErrorBoundary';
import { createAppNotification } from '../../services/notificationsHelper';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import { ReceiptData } from '../../services/receiptGenerator';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

type QrPassThemeId = 'navy' | 'emerald' | 'amethyst' | 'obsidian';

const QR_PASS_THEMES: { id: QrPassThemeId; label: string; colors: [string, string, string]; accent: string }[] = [
  { id: 'navy', label: 'Royal Gold', colors: ['#050C1F', '#0F2254', '#1B3880'], accent: '#F5A623' },
  { id: 'emerald', label: 'Emerald Pro', colors: ['#042F2E', '#065F46', '#0D1B3E'], accent: '#34D399' },
  { id: 'amethyst', label: 'Amethyst VIP', colors: ['#1E1B4B', '#4C1D95', '#312E81'], accent: '#C084FC' },
  { id: 'obsidian', label: 'Obsidian Jet', colors: ['#020617', '#0F172A', '#1E293B'], accent: '#FDE047' },
];

const QR_PAY_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#0D1B3E', '#1E3A8A'],
    accentColor: '#F59E0B',
    tag: 'STEP 1 • ZERO-FEE WALLET SYNC',
    title: 'Instant ₦0 Fee QR Settlements',
    desc: 'Your live wallet balance syncs here automatically. Switch between "Scan to Pay" and "My QR Pass" anytime from the top bar.',
  },
  {
    key: 'stage',
    icon: 'qr-code',
    accent: ['#065F46', '#059669'],
    accentColor: '#10B981',
    tag: 'STEP 2 • 3D SCANNER & FLIPPABLE PASS',
    title: 'Scan Live or Flip Your VIP QR Pass',
    desc: 'Scan any merchant or peer QR code instantly with the laser scanner, or switch to My QR Pass to choose metallic skins, lock an amount, and flip in 3D.',
  },
  {
    key: 'tools',
    icon: 'flash',
    accent: ['#92400E', '#D97706'],
    accentColor: '#F59E0B',
    tag: 'STEP 3 • SMART 1-TAP PAY TOOLS',
    title: 'Gallery Scan, Paste ID & PDF Receipts',
    desc: 'Scan QR codes from Photos, paste any Wallet ID or phone number in 1 tap, pay recent contacts, and download official PDF/PNG receipts.',
    finishLabel: 'Start QR Pay ⚡',
  },
];

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ─── Luxury Fintech Design Tokens ─────────────────────────────────────────────
const T = {
  navyDark: '#060B18',
  navy: '#0D1B3E',
  navyMid: '#142258',
  navyLight: '#1E2D60',
  gold: '#F5A623',
  goldDark: '#D4890E',
  goldLight: '#FDE3A7',
  emerald: '#10B981',
  emeraldDark: '#059669',
  rose: '#EF4444',
  white: '#FFFFFF',
  slate50: '#F8FAFC',
  slate100: '#F1F5F9',
  slate200: '#E2E8F0',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate700: '#334155',
  slate800: '#1E293B',
  slate900: '#0F172A',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const safeFormatCurrency = (val: any) => {
  const num = parseFloat(val);
  if (isNaN(num)) return '0.00';
  return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const safeFormatDate = (dateStr: any) => {
  try {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-NG', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

// ─── Bulletproof QR Code Component with Dual Rendering Engine ─────────────────
function SafeQRCode({ value, size = 180 }: { value: string; size?: number }) {
  const [hasError, setHasError] = useState(false);
  const encodedVal = encodeURIComponent(value || 'https://abumafhal.com.ng');
  const fallbackUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size * 2}x${size * 2}&data=${encodedVal}&margin=1&color=0D1B3E`;

  if (hasError || Platform.OS === 'web') {
    return (
      <Image
        source={{ uri: fallbackUrl }}
        style={{ width: size, height: size, borderRadius: 12 }}
        resizeMode="contain"
      />
    );
  }

  try {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <QRCode
          value={value || 'https://abumafhal.com.ng'}
          size={size}
          color={T.navy}
          backgroundColor={T.white}
          onError={() => setHasError(true)}
        />
      </View>
    );
  } catch {
    return (
      <Image
        source={{ uri: fallbackUrl }}
        style={{ width: size, height: size, borderRadius: 12 }}
        resizeMode="contain"
      />
    );
  }
}

// ─── Main Export ──────────────────────────────────────────────────────────────
export default function QRPayScreen() {
  return (
    <ErrorBoundary
      fallbackTitle="QR Pay Unavailable"
      fallbackSubtitle="An unexpected issue occurred. Tap below to reload the QR Pay screen."
    >
      <QRPayContent />
    </ErrorBoundary>
  );
}

// ─── Inner Screen Component ───────────────────────────────────────────────────
function QRPayContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { settings } = useAppSettings();
  const guide = useNinSpotlightGuide('@qr_pay_spotlight_v1', QR_PAY_TOUR_STEPS);

  // Navigation, Themes & 3D Flip State
  const [activeTab, setActiveTab] = useState<'scan' | 'mycode'>('scan');
  const [passThemeId, setPassThemeId] = useState<QrPassThemeId>('navy');
  const [passFlipped, setPassFlipped] = useState(false);
  const passFlipAnim = useRef(new Animated.Value(0)).current;
  const [refreshing, setRefreshing] = useState(false);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportReceiptData, setExportReceiptData] = useState<ReceiptData | null>(null);

  const activePassTheme = useMemo(
    () => QR_PASS_THEMES.find((th) => th.id === passThemeId) || QR_PASS_THEMES[0],
    [passThemeId]
  );

  const handleTogglePassFlip = useCallback(() => {
    if (Platform.OS !== 'web') {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    }
    const next = !passFlipped;
    setPassFlipped(next);
    Animated.spring(passFlipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 58,
      useNativeDriver: true,
    }).start();
  }, [passFlipped, passFlipAnim]);

  const passFrontRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const passBackRotate = passFlipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const passFrontOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const passBackOpacity = passFlipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });

  // Camera & Permissions
  const [permission, requestPermission] = useCameraPermissions();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [scanned, setScanned] = useState(false);
  const isScanningLocked = useRef(false);

  // Animated Laser Beam
  const laserAnim = useRef(new Animated.Value(0)).current;

  // User & Balances
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userBalance, setUserBalance] = useState(0);
  const [recentPayees, setRecentPayees] = useState<any[]>([]);

  // Recipient Resolution & Payment Flow
  const [recipientUser, setRecipientUser] = useState<any>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Modals
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [securityModalVisible, setSecurityModalVisible] = useState(false);
  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [amountModalVisible, setAmountModalVisible] = useState(false);

  // Inputs
  const [manualInput, setManualInput] = useState('');
  const [requestedAmount, setRequestedAmount] = useState('');
  const [tempAmountInput, setTempAmountInput] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);

  // Final Receipt Details
  const [receiptData, setReceiptData] = useState<{
    ref: string;
    amount: number;
    recipientName: string;
    recipientEmail: string;
    recipientPhone: string;
    date: string;
    note: string;
  } | null>(null);

  // ─── Initial Data Fetching ──────────────────────────────────────────────────
  const fetchUserData = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/(auth)/login');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url, balance')
        .eq('id', user.id)
        .maybeSingle();

      if (profile) {
        setCurrentUser(profile);
        setUserBalance(Number(profile.balance) || 0);
      }

      // Fetch 4 recent unique transfer recipients
      const { data: txList } = await supabase
        .from('transactions')
        .select('details, description, metadata, created_at')
        .eq('user_id', user.id)
        .in('type', ['transfer', 'p2p_transfer'])
        .order('created_at', { ascending: false })
        .limit(10);

      if (txList && txList.length > 0) {
        const uniqueMap = new Map();
        for (const t of txList) {
          const recName = t.details?.recipient_name || t.metadata?.target_name || t.description;
          const recId = t.details?.target_id || t.metadata?.target_id;
          if (recId && !uniqueMap.has(recId)) {
            uniqueMap.set(recId, {
              id: recId,
              name: recName || 'Mafhal Member',
              email: t.details?.target_email || t.metadata?.target_email || '',
              avatarUrl: t.details?.avatar_url || null,
            });
          }
        }
        setRecentPayees(Array.from(uniqueMap.values()).slice(0, 4));
      }
    } catch (err) {
      console.warn('Error fetching user data in QR Pay:', err);
    }
  }, [router]);

  useEffect(() => {
    fetchUserData();
  }, [fetchUserData]);

  // ─── Oscillating Laser Beam Animation (Native GPU only — 0ms Web overhead) ───
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (activeTab === 'scan' && !scanned) {
      const animation = Animated.loop(
        Animated.sequence([
          Animated.timing(laserAnim, {
            toValue: 1,
            duration: 1800,
            useNativeDriver: true,
          }),
          Animated.timing(laserAnim, {
            toValue: 0,
            duration: 1800,
            useNativeDriver: true,
          }),
        ])
      );
      animation.start();
      return () => animation.stop();
    }
  }, [activeTab, scanned, laserAnim]);

  // ─── Unlock Scanning When State Resets ──────────────────────────────────────
  const resetScanner = () => {
    setScanned(false);
    isScanningLocked.current = false;
  };

  // ─── Recipient Resolver Engine (Postgres-Safe) ──────────────────────────────
  const resolveRecipient = async (inputStr: string) => {
    const raw = (inputStr || '').trim();
    if (!raw) return null;

    let targetUserId = '';
    let targetEmail = '';
    let targetPhone = '';
    let targetUsername = '';
    let prefilledAmount = '';

    // 1. Try parsing JSON payload
    try {
      const parsed = JSON.parse(raw);
      if (parsed.userId) targetUserId = parsed.userId;
      if (parsed.email) targetEmail = parsed.email;
      if (parsed.phone) targetPhone = parsed.phone;
      if (parsed.amount && Number(parsed.amount) > 0) prefilledAmount = String(parsed.amount);
    } catch {
      // 2. Format checks
      if (raw.toUpperCase().startsWith('MAF-')) {
        const clean = raw.replace(/^MAF-/i, '').trim();
        targetUserId = clean;
      } else if (raw.includes('@')) {
        targetEmail = raw.toLowerCase();
      } else if (/^[0-9+]+$/.test(raw)) {
        targetPhone = raw.replace(/\D/g, '');
      } else if (raw.length === 36 && raw.includes('-')) {
        targetUserId = raw;
      } else {
        targetUsername = raw.toLowerCase();
      }
    }

    let profile = null;

    // A. Direct UUID match (Exact 36 chars)
    if (targetUserId && targetUserId.length === 36) {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url')
        .eq('id', targetUserId)
        .maybeSingle();
      if (data) profile = data;
    }

    // B. Match by Email
    if (!profile && targetEmail) {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url')
        .ilike('email', targetEmail)
        .maybeSingle();
      if (data) profile = data;
    }

    // C. Match by Phone Number (Last 8 digits)
    if (!profile && targetPhone) {
      const last8 = targetPhone.slice(-8);
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url')
        .ilike('phone', `%${last8}%`)
        .limit(1)
        .maybeSingle();
      if (data) profile = data;
    }

    // D. Match by Username
    if (!profile && targetUsername) {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url')
        .ilike('username', targetUsername)
        .maybeSingle();
      if (data) profile = data;
    }

    // E. Fallback OR search
    if (!profile && raw.length >= 3) {
      const cleanQ = raw.toLowerCase();
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, username, avatar_url')
        .or(`email.ilike.%${cleanQ}%,username.ilike.%${cleanQ}%,phone.ilike.%${cleanQ}%`)
        .limit(1)
        .maybeSingle();
      if (data) profile = data;
    }

    return { profile, prefilledAmount };
  };

  // ─── Process Scanned or Selected Recipient ──────────────────────────────────
  const handleProcessRecipient = async (dataPayload: string) => {
    setIsResolving(true);
    try {
      const result = await resolveRecipient(dataPayload);
      if (!result || !result.profile) {
        Alert.alert(
          "Recipient Not Found",
          "Could not locate an active Abu Mafhal account matching this QR code or input. Please verify the details."
        );
        resetScanner();
        return;
      }

      if (currentUser && result.profile.id === currentUser.id) {
        Alert.alert("Self-Payment Notice", "You cannot transfer funds to your own wallet account.");
        resetScanner();
        return;
      }

      setRecipientUser(result.profile);
      if (result.prefilledAmount) {
        setTransferAmount(result.prefilledAmount);
      } else {
        setTransferAmount('');
      }
      setTransferNote('');
      setConfirmModalVisible(true);
    } catch (err: any) {
      Alert.alert("Scan Error", "Failed to process recipient information. Please try again.");
      resetScanner();
    } finally {
      setIsResolving(false);
    }
  };

  // ─── Camera Barcode Scanned Handler ─────────────────────────────────────────
  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (isScanningLocked.current || scanned) return;
    isScanningLocked.current = true;
    setScanned(true);

    if (Platform.OS !== 'web') {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
    }

    await handleProcessRecipient(data);
  };

  // ─── Gallery QR Picker & Analyzer ───────────────────────────────────────────
  const handlePickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Access Required", "Please grant photo library access to upload a QR code image.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.9,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      setIsAnalyzingImage(true);
      const uri = result.assets[0].uri;

      // Online API analyzer with graceful error handling
      const formData = new FormData();
      formData.append('file', {
        uri,
        name: 'qr_image.jpg',
        type: 'image/jpeg',
      } as any);

      const res = await fetch('https://api.qrserver.com/v1/read-qr-code/', {
        method: 'POST',
        body: formData,
      });

      const json = await res.json();
      setIsAnalyzingImage(false);

      const codeText = json?.[0]?.symbol?.[0]?.data;
      if (codeText) {
        await handleProcessRecipient(codeText);
      } else {
        Alert.alert(
          "No QR Code Detected",
          "Could not detect a clear QR code in this image. Please crop closer to the square QR code and try again."
        );
      }
    } catch {
      setIsAnalyzingImage(false);
      Alert.alert(
        "Upload Notice",
        "Could not decode QR image. You can also use the 'Pay by Phone/Email' option below."
      );
    }
  };

  // ─── Manual Search Trigger ──────────────────────────────────────────────────
  const handleManualSearch = async () => {
    if (!manualInput.trim()) {
      Alert.alert("Input Required", "Please enter a phone number, email, or username.");
      return;
    }
    setManualModalVisible(false);
    await handleProcessRecipient(manualInput.trim());
    setManualInput('');
  };

  // ─── Step 1: Confirm Payment Initiation ─────────────────────────────────────
  const handleProceedToPin = () => {
    const amt = parseFloat(transferAmount);
    if (isNaN(amt) || amt < 100) {
      Alert.alert("Invalid Amount", "Minimum transfer amount is ₦100.00.");
      return;
    }
    if (amt > userBalance) {
      Alert.alert("Insufficient Balance", "Your available wallet balance is insufficient for this payment.");
      return;
    }
    setSecurityModalVisible(true);
  };

  // ─── Step 2: Execute Transfer via Supabase RPC ──────────────────────────────
  const handleExecuteTransfer = async (authPin?: string) => {
    if (!recipientUser || !currentUser) return;
    const amt = parseFloat(transferAmount);

    setSecurityModalVisible(false);
    setIsProcessing(true);

    try {
      let rpcRes = await supabase.rpc('execute_wallet_transfer', {
        sender_id: currentUser.id,
        target_id: recipientUser.id,
        amount: amt,
        p_pin: authPin || '',
      });

      if (rpcRes.error) {
        rpcRes = await supabase.rpc('execute_p2p_transfer', {
          sender_id: currentUser.id,
          target_id: recipientUser.id,
          amount: amt,
          p_pin: authPin || '',
        });
      }

      const { data, error } = rpcRes;
      if (error) throw new Error(error.message || 'P2P transfer failed.');
      if (data && data.success === false) throw new Error(data.message || 'P2P transfer failed.');

      const newBal = data?.new_balance ?? Math.max(0, userBalance - amt);
      setUserBalance(newBal);

      const refNumber = data?.reference || `TRF-QR-${Date.now().toString().slice(-8)}`;

      // Immediate in-app notification
      createAppNotification(
        currentUser.id,
        `Debit Alert: ₦${safeFormatCurrency(amt)}`,
        `₦${safeFormatCurrency(amt)} transferred to ${recipientUser.full_name || recipientUser.email}. Ref: ${refNumber}`,
        'transfer',
        'high'
      ).catch(() => {});

      setReceiptData({
        ref: refNumber,
        amount: amt,
        recipientName: recipientUser.full_name || 'Mafhal Member',
        recipientEmail: recipientUser.email || '',
        recipientPhone: recipientUser.phone || '',
        date: new Date().toISOString(),
        note: transferNote || 'QR Code Payment',
      });

      setConfirmModalVisible(false);
      setSuccessModalVisible(true);

      if (Platform.OS !== 'web') {
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {}
      }
    } catch (err: any) {
      Alert.alert("Payment Failed", err.message || "An error occurred while processing your transfer.");
    } finally {
      setIsProcessing(false);
      resetScanner();
    }
  };

  // ─── Share Receipt ──────────────────────────────────────────────────────────
  const handleShareReceipt = async () => {
    if (!receiptData) return;
    try {
      const message = `━━━━━━━━━━━━━━━━━━━━━━━━━━
   ABU MAFHAL HUB - PAYMENT RECEIPT
━━━━━━━━━━━━━━━━━━━━━━━━━━
Amount: ₦${safeFormatCurrency(receiptData.amount)}
To: ${receiptData.recipientName}
Email: ${receiptData.recipientEmail || '-'}
Reference: ${receiptData.ref}
Date: ${safeFormatDate(receiptData.date)}
Type: Instant QR Transfer
Status: SUCCESSFUL (Instant Settlement)
━━━━━━━━━━━━━━━━━━━━━━━━━━
Thank you for transacting with Abu Mafhal Sub!
https://abumafhal.com.ng`;

      await Share.share({
        title: `Receipt - ${receiptData.ref}`,
        message,
      });
    } catch {}
  };

  // ─── Copy Wallet ID (Web + Native Safe) ─────────────────────────────────────
  const handleCopyWalletId = async () => {
    if (!currentUser?.id) return;
    const walletId = `MAF-${currentUser.id.substring(0, 8).toUpperCase()}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(walletId);
      } else {
        await Clipboard.setStringAsync(walletId);
      }
    } catch {
      try { await Clipboard.setStringAsync(walletId); } catch {}
    }
    if (Platform.OS !== 'web') {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
    }
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2500);
  };

  // ─── Smart 1-Tap Paste Wallet ID / Phone / Email ────────────────────────────
  const handleSmartPastePay = async () => {
    try {
      let raw = '';
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        raw = await navigator.clipboard.readText();
      } else {
        raw = await Clipboard.getStringAsync();
      }
      const cleaned = (raw || '').trim();
      if (!cleaned) {
        Alert.alert('Clipboard Empty', 'Copy a Wallet ID (MAF-...), phone number, or email first, or use Manual Search.');
        return;
      }
      await handleProcessRecipient(cleaned);
    } catch {
      setManualModalVisible(true);
    }
  };

  // ─── Share My QR Details ────────────────────────────────────────────────────
  const handleShareMyCode = async () => {
    if (!currentUser) return;
    const walletId = `MAF-${currentUser.id.substring(0, 8).toUpperCase()}`;
    const amountStr = requestedAmount && parseFloat(requestedAmount) > 0 
      ? `\nRequested Amount: ₦${safeFormatCurrency(requestedAmount)}`
      : '';
    const shareText = `Hi! You can pay me instantly on Abu Mafhal Sub:
Name: ${currentUser.full_name}
Wallet ID: ${walletId}${amountStr}
Email: ${currentUser.email}

Open Abu Mafhal Sub app > QR Pay to send money in seconds!
https://abumafhal.com.ng`;

    try {
      await Share.share({
        title: `Pay ${currentUser.full_name} on Abu Mafhal`,
        message: shareText,
      });
    } catch {}
  };

  // ─── Build User QR Payload ──────────────────────────────────────────────────
  const myCodePayload = useMemo(() => {
    if (!currentUser) return 'https://abumafhal.com.ng';
    return JSON.stringify({
      app: 'abumafhal',
      type: 'p2p_transfer',
      userId: currentUser.id,
      name: currentUser.full_name,
      email: currentUser.email,
      phone: currentUser.phone || '',
      ...(requestedAmount && parseFloat(requestedAmount) > 0
        ? { amount: parseFloat(requestedAmount) }
        : {}),
    });
  }, [currentUser, requestedAmount]);

  const topPadding = Math.max(insets.top, Platform.OS === 'android' ? 36 : 20) + 8;
  const bottomPadding = Math.max(insets.bottom, 16);

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* ─── FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER ────────────────────── */}
      <NinFlagshipHeader
        title="QR Pay Hub"
        badge="₦0 INSTANT"
        badgeColor="#4ADE80"
        icon="qr-code"
        balance={userBalance}
        onBack={() => router.replace('/(app)/dashboard')}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={s.headerSubWrap}>
            <View style={s.tabContainer}>
              <TouchableOpacity
                style={[s.tabButton, activeTab === 'scan' && s.tabButtonActive]}
                onPress={() => {
                  if (Platform.OS !== 'web') try { Haptics.selectionAsync(); } catch {}
                  setActiveTab('scan');
                  resetScanner();
                }}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="scan"
                  size={15}
                  color={activeTab === 'scan' ? T.navyDark : '#CBD5E1'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[s.tabButtonText, activeTab === 'scan' && s.tabButtonTextActive]}>
                  Scan to Pay
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.tabButton, activeTab === 'mycode' && s.tabButtonActive]}
                onPress={() => {
                  if (Platform.OS !== 'web') try { Haptics.selectionAsync(); } catch {}
                  setActiveTab('mycode');
                }}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="qr-code"
                  size={15}
                  color={activeTab === 'mycode' ? T.navyDark : '#CBD5E1'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[s.tabButtonText, activeTab === 'mycode' && s.tabButtonTextActive]}>
                  My QR Pass
                </Text>
              </TouchableOpacity>
            </View>

            {activeTab === 'scan' && permission?.granted ? (
              <TouchableOpacity
                onPress={() => setTorchEnabled(!torchEnabled)}
                style={[s.headerUtilityCircle, torchEnabled && { backgroundColor: T.gold, borderColor: T.gold }]}
                activeOpacity={0.75}
              >
                <Ionicons
                  name={torchEnabled ? 'flash' : 'flash-outline'}
                  size={16}
                  color={torchEnabled ? T.navyDark : T.white}
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => setManualModalVisible(true)}
                style={s.headerUtilityCircle}
                activeOpacity={0.75}
              >
                <Ionicons name="search" size={16} color="#FDE68A" />
              </TouchableOpacity>
            )}
          </View>
        }
      />

      {/* ─── Main 3D Content Views ─────────────────────────────────────────── */}
      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          s.scrollContent,
          Platform.OS === 'web' && s.webContainer,
          { paddingBottom: bottomPadding + 115 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await fetchUserData();
              setRefreshing(false);
            }}
            tintColor={T.navy}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {activeTab === 'scan' ? (
          /* ══════════════════════════════════════════════════════════════════
             TAB 1: SCAN TO PAY (3D LASER SCANNER & SMART TOOLS)
             ══════════════════════════════════════════════════════════════════ */
          <View style={s.scanTabWrapper}>
            {/* 3D Viewfinder Stage (Spotlight Target: stage) */}
            <Animated.View
              ref={guide.registerTarget('stage')}
              collapsable={false}
              onLayout={guide.registerLayoutY('stage')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('stage')]}
            >
              <View style={s.viewfinderContainer}>
                {permission?.granted ? (
                  <View style={StyleSheet.absoluteFillObject}>
                    <CameraView
                      style={StyleSheet.absoluteFillObject}
                      facing="back"
                      enableTorch={torchEnabled}
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
                    />

                    {/* Laser Scanning Beam */}
                    {!scanned && (
                      <Animated.View
                        style={[
                          s.laserBeam,
                          {
                            transform: [
                              {
                                translateY: laserAnim.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [28, 224],
                                }),
                              },
                            ],
                          },
                        ]}
                      />
                    )}

                    {/* Corner Targets */}
                    <View style={s.viewfinderCorners}>
                      <View style={[s.cornerBracket, s.cornerTL]} />
                      <View style={[s.cornerBracket, s.cornerTR]} />
                      <View style={[s.cornerBracket, s.cornerBL]} />
                      <View style={[s.cornerBracket, s.cornerBR]} />
                    </View>

                    {/* Live Top Badge inside Viewfinder */}
                    <View style={s.viewfinderTopBadge}>
                      <View style={s.liveGreenDot} />
                      <Text style={s.viewfinderTopBadgeTxt}>AUTO-DETECT ACTIVE</Text>
                    </View>

                    {/* Instructional Tip Overlay */}
                    <View style={s.viewfinderHint}>
                      <Ionicons name="sparkles" size={13} color={T.gold} style={{ marginRight: 5 }} />
                      <Text style={s.viewfinderHintText}>
                        {scanned ? "Processing code..." : "Align QR code inside the frame"}
                      </Text>
                    </View>
                  </View>
                ) : (
                  /* 3D Futuristic Camera Permission Stage */
                  <LinearGradient
                    colors={['#050C1F', '#0F2254', '#1B3880']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.permissionBox}
                  >
                    <View pointerEvents="none" style={s.passOrbTopRight} />
                    <View style={s.permissionIconRing}>
                      <Ionicons name="scan" size={32} color={T.gold} />
                    </View>
                    <Text style={s.permissionTitle}>Instant Camera QR Scanner</Text>
                    <Text style={s.permissionSubtitle}>
                      Enable your camera to scan Abu Mafhal merchant &amp; peer QR passes with zero transfer fees.
                    </Text>
                    <TouchableOpacity
                      onPress={requestPermission}
                      style={s.permissionBtn}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="camera" size={16} color={T.navyDark} style={{ marginRight: 6 }} />
                      <Text style={s.permissionBtnText}>Enable Camera</Text>
                    </TouchableOpacity>
                  </LinearGradient>
                )}
              </View>
            </Animated.View>

            {/* 3D Quick Action Tools Dock (Spotlight Target: tools) */}
            <Animated.View
              ref={guide.registerTarget('tools')}
              collapsable={false}
              onLayout={guide.registerLayoutY('tools')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('tools')]}
            >
              <View style={s.actionRow}>
                <TouchableOpacity
                  onPress={handlePickFromGallery}
                  style={s.actionCard}
                  activeOpacity={0.78}
                >
                  <View style={[s.actionIconBadge, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                    {isAnalyzingImage ? (
                      <ActivityIndicator size="small" color={T.goldDark} />
                    ) : (
                      <Ionicons name="images" size={19} color={T.goldDark} />
                    )}
                  </View>
                  <Text style={s.actionCardTitle}>Gallery QR</Text>
                  <Text style={s.actionCardSubtitle}>From Photos</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setManualModalVisible(true)}
                  style={s.actionCard}
                  activeOpacity={0.78}
                >
                  <View style={[s.actionIconBadge, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                    <Ionicons name="search" size={19} color={T.emeraldDark} />
                  </View>
                  <Text style={s.actionCardTitle}>Manual Pay</Text>
                  <Text style={s.actionCardSubtitle}>Phone / Email</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleSmartPastePay}
                  style={s.actionCard}
                  activeOpacity={0.78}
                >
                  <View style={[s.actionIconBadge, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                    <Ionicons name="clipboard" size={19} color="#2563EB" />
                  </View>
                  <Text style={s.actionCardTitle}>Paste ID</Text>
                  <Text style={s.actionCardSubtitle}>1-Tap Pay</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>

            {/* Recent Payees Quick Row */}
            {recentPayees.length > 0 && (
              <View style={s.recentPayeesSection}>
                <Text style={s.sectionHeading}>RECENT RECIPIENTS • 1-TAP PAY</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.recentPayeesRow}>
                  {recentPayees.map((rec) => (
                    <TouchableOpacity
                      key={rec.id}
                      style={s.recentPayeeChip}
                      onPress={() => handleProcessRecipient(rec.id)}
                      activeOpacity={0.75}
                    >
                      <View style={s.recentAvatarCircle}>
                        <Text style={s.recentAvatarText}>
                          {(rec.name || 'M')[0].toUpperCase()}
                        </Text>
                      </View>
                      <Text style={s.recentPayeeName} numberOfLines={1}>
                        {(rec.name || '').split(' ')[0]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* 3D Security Guarantee Banner */}
            <View style={s.securityBanner}>
              <View style={s.securityIconPod}>
                <Ionicons name="shield-checkmark" size={19} color={T.emeraldDark} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.securityBannerTitle}>Protected by 256-Bit P2P Security</Text>
                <Text style={s.securityBannerSubtitle}>
                  Zero transfer fees. Payments settle instantly with 4-digit PIN authorization.
                </Text>
              </View>
            </View>
          </View>
        ) : (
          /* ══════════════════════════════════════════════════════════════════
             TAB 2: 3D FLIPPABLE VIP QR PAYMENT PASS (4 METALLIC SKINS)
             ══════════════════════════════════════════════════════════════════ */
          <View style={s.myCodeTabWrapper}>
            <Animated.View
              ref={guide.registerTarget('stage')}
              collapsable={false}
              onLayout={guide.registerLayoutY('stage')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('stage')]}
            >
              <View style={s.qrFlipStage}>
                {/* FRONT FACE: METALLIC 3D VIP QR PASS */}
                <Animated.View
                  pointerEvents={passFlipped ? 'none' : 'auto'}
                  style={[
                    s.qrFlipFace,
                    {
                      opacity: passFrontOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: passFrontRotate }],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={activePassTheme.colors}
                    style={[s.executiveCard, { borderColor: `${activePassTheme.accent}80` }]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                  >
                    <View pointerEvents="none" style={s.passOrbTopRight} />
                    <View pointerEvents="none" style={s.passOrbBottomLeft} />

                    {/* Card Header */}
                    <View style={s.cardHeader}>
                      <View style={s.brandLogoWrapper}>
                        <View style={s.brandLogoFrame}>
                          <Image
                            source={require('../../assets/images/logo.png')}
                            style={s.brandLogoImg}
                            resizeMode="contain"
                          />
                        </View>
                        <View style={{ marginLeft: 9 }}>
                          <Text style={s.brandTitle}>ABU MAFHAL HUB</Text>
                          <Text style={[s.brandBadge, { color: activePassTheme.accent }]}>OFFICIAL 3D QR PASS</Text>
                        </View>
                      </View>

                      <TouchableOpacity onPress={handleTogglePassFlip} style={s.qrFlipChip} activeOpacity={0.8}>
                        <Ionicons name="sync" size={11} color="#FDE68A" />
                        <Text style={s.qrFlipChipTxt}>Flip 3D</Text>
                      </TouchableOpacity>
                    </View>

                    {/* User Account Info */}
                    <View style={s.cardUserInfo}>
                      <Text style={s.userNameText}>{currentUser?.full_name || 'Valued Member'}</Text>
                      <Text style={s.userEmailText}>{currentUser?.email || 'user@abumafhal.com.ng'}</Text>
                    </View>

                    {/* Wallet ID Pill with 1-Tap Copy */}
                    <TouchableOpacity
                      onPress={handleCopyWalletId}
                      style={[s.walletIdPill, copiedToast && { borderColor: '#34D399', backgroundColor: 'rgba(16, 185, 129, 0.22)' }]}
                      activeOpacity={0.75}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={s.walletIdLabel}>WALLET ID: </Text>
                        <Text style={[s.walletIdValue, { color: copiedToast ? '#6EE7B7' : activePassTheme.accent }]}>
                          {currentUser?.id
                            ? `MAF-${currentUser.id.substring(0, 8).toUpperCase()}`
                            : 'MAF-ACCOUNT'}
                        </Text>
                      </View>
                      <Ionicons
                        name={copiedToast ? 'checkmark-circle' : 'copy-outline'}
                        size={14}
                        color={copiedToast ? '#4ADE80' : activePassTheme.accent}
                        style={{ marginLeft: 8 }}
                      />
                    </TouchableOpacity>

                    {/* Gleaming Gold-Beveled QR Code Container */}
                    <View style={[s.qrWrapperCard, { borderColor: `${activePassTheme.accent}66` }]}>
                      <SafeQRCode value={myCodePayload} size={186} />
                    </View>

                    {/* Dynamic Requested Amount Tag */}
                    {requestedAmount && parseFloat(requestedAmount) > 0 ? (
                      <View style={s.requestedRibbon}>
                        <Ionicons name="pricetag" size={13} color={T.navyDark} style={{ marginRight: 6 }} />
                        <Text style={s.requestedRibbonText}>
                          Requesting: ₦{safeFormatCurrency(requestedAmount)}
                        </Text>
                        <TouchableOpacity
                          onPress={() => setRequestedAmount('')}
                          style={s.requestedRibbonClose}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="close" size={13} color={T.navyDark} />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => {
                          setTempAmountInput('');
                          setAmountModalVisible(true);
                        }}
                        style={s.setAmountBtn}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="pricetag-outline" size={13} color={T.gold} style={{ marginRight: 5 }} />
                        <Text style={s.setAmountBtnText}>Lock Request Amount (₦)</Text>
                      </TouchableOpacity>
                    )}

                    {/* Card Footer Security Seal */}
                    <View style={s.cardFooter}>
                      <Ionicons name="shield-checkmark" size={12} color="#4ADE80" style={{ marginRight: 5 }} />
                      <Text style={s.cardFooterText}>0% Fee Instant Settlement • Tap Flip 3D for Pay Tag</Text>
                    </View>
                  </LinearGradient>
                </Animated.View>

                {/* BACK FACE: MERCHANT PAY TAG & INSTANT RECEIVE GUIDE */}
                <Animated.View
                  pointerEvents={passFlipped ? 'auto' : 'none'}
                  style={[
                    s.qrFlipFace,
                    s.qrFlipFaceBack,
                    {
                      opacity: passBackOpacity,
                      transform: [{ perspective: 1100 }, { rotateY: passBackRotate }],
                    },
                  ]}
                >
                  <TouchableOpacity activeOpacity={0.96} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                    <LinearGradient
                      colors={['#061A2C', '#0A2E47', '#064E3B']}
                      style={s.executiveCardBack}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                    >
                      <View style={s.cardHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="shield-checkmark" size={16} color="#34D399" />
                          <Text style={[s.brandTitle, { color: '#A7F3D0' }]}>INSTANT PAY TAG &amp; INFO</Text>
                        </View>
                        <View style={s.qrFlipChip}>
                          <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                          <Text style={[s.qrFlipChipTxt, { color: '#A7F3D0' }]}>QR Front</Text>
                        </View>
                      </View>

                      <View style={s.backInfoPanel}>
                        <View style={s.backInfoRow}>
                          <Text style={s.backInfoLbl}>ACCOUNT HOLDER</Text>
                          <Text style={s.backInfoVal} numberOfLines={1}>{currentUser?.full_name || 'Member'}</Text>
                        </View>
                        <View style={s.backInfoRow}>
                          <Text style={s.backInfoLbl}>WALLET PAY ID</Text>
                          <Text style={[s.backInfoVal, { color: '#FDE68A' }]}>
                            {currentUser?.id ? `MAF-${currentUser.id.substring(0, 8).toUpperCase()}` : 'MAF-ACCOUNT'}
                          </Text>
                        </View>
                        <View style={s.backInfoRow}>
                          <Text style={s.backInfoLbl}>EMAIL / HANDLE</Text>
                          <Text style={s.backInfoVal} numberOfLines={1}>{currentUser?.email || '-'}</Text>
                        </View>
                        <View style={[s.backInfoRow, { borderBottomWidth: 0 }]}>
                          <Text style={s.backInfoLbl}>SETTLEMENT FEE</Text>
                          <Text style={[s.backInfoVal, { color: '#4ADE80' }]}>₦0.00 (100% FREE)</Text>
                        </View>
                      </View>

                      <View style={s.backStepsBox}>
                        <Text style={s.backStepsTitle}>HOW TO RECEIVE MONEY IN 3 SECONDS</Text>
                        <Text style={s.backStepsItem}>1. Show your QR Pass or share your MAF Wallet ID.</Text>
                        <Text style={s.backStepsItem}>2. Optional: Lock a specific ₦ amount into your QR.</Text>
                        <Text style={s.backStepsItem}>3. Funds arrive in your wallet immediately at ₦0 fee.</Text>
                      </View>

                      <Text style={{ color: '#A7F3D0', fontSize: 10.5, fontWeight: '800', marginTop: 10 }}>
                        Tap anywhere on card to flip back to QR Code ↻
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </Animated.View>
              </View>

              {/* 4 Metallic 3D Pass Skin Swatches */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.themeSwatchRow}
              >
                {QR_PASS_THEMES.map((th) => {
                  const active = passThemeId === th.id;
                  return (
                    <TouchableOpacity
                      key={th.id}
                      onPress={() => {
                        setPassThemeId(th.id);
                        if (Platform.OS !== 'web') try { Haptics.selectionAsync(); } catch {}
                      }}
                      style={[s.themeSwatchPill, active && s.themeSwatchPillActive]}
                      activeOpacity={0.8}
                    >
                      <View style={[s.themeSwatchDot, { backgroundColor: th.colors[1], borderColor: th.accent }]} />
                      <Text style={[s.themeSwatchTxt, active && s.themeSwatchTxtActive]}>{th.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </Animated.View>

            {/* Quick 3D Action Buttons (Spotlight Target: tools) */}
            <Animated.View
              ref={guide.registerTarget('tools')}
              collapsable={false}
              onLayout={guide.registerLayoutY('tools')}
              style={[{ width: '100%' }, guide.getSpotlightAnimStyle('tools')]}
            >
              <View style={s.cardActionRow}>
                <TouchableOpacity
                  onPress={handleShareMyCode}
                  style={s.primaryActionBtn}
                  activeOpacity={0.85}
                >
                  <LinearGradient
                    colors={[T.gold, T.goldDark]}
                    style={s.primaryActionGrad}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                  >
                    <Ionicons name="share-social" size={17} color={T.navyDark} style={{ marginRight: 7 }} />
                    <Text style={s.primaryActionText}>Share QR Pass</Text>
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleCopyWalletId}
                  style={[s.secondaryActionBtn, copiedToast && { backgroundColor: '#ECFDF5', borderColor: '#10B981' }]}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={copiedToast ? 'checkmark-circle' : 'copy-outline'}
                    size={16}
                    color={copiedToast ? T.emeraldDark : T.navy}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={[s.secondaryActionText, copiedToast && { color: T.emeraldDark }]}>
                    {copiedToast ? 'Copied!' : 'Copy ID'}
                  </Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          </View>
        )}
      </ScrollView>

      {/* ─── Toast for Copied ID ────────────────────────────────────────────── */}
      {copiedToast && (
        <View style={s.toastPill}>
          <Ionicons name="checkmark-circle" size={16} color={T.emerald} style={{ marginRight: 6 }} />
          <Text style={s.toastText}>Wallet ID copied to clipboard!</Text>
        </View>
      )}

      {/* ─── MODAL 1: Payment Confirmation & Amount Input ────────────────────── */}
      <Modal
        visible={confirmModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setConfirmModalVisible(false);
          resetScanner();
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.modalOverlay}
        >
          <View style={s.confirmModalCard}>
            <View style={s.modalHandle} />
            <Text style={s.modalHeading}>Confirm Transfer</Text>

            {/* Recipient Details Badge */}
            {recipientUser && (
              <View style={s.recipientBadge}>
                <LinearGradient colors={[T.gold, T.goldDark]} style={s.recipientAvatarRing}>
                  <View style={s.recipientAvatarInner}>
                    <Text style={s.recipientAvatarLetter}>
                      {(recipientUser.full_name || 'U')[0].toUpperCase()}
                    </Text>
                  </View>
                </LinearGradient>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={s.recipientFullName} numberOfLines={1}>
                    {recipientUser.full_name || 'Abu Mafhal User'}
                  </Text>
                  <Text style={s.recipientSubtext} numberOfLines={1}>
                    {recipientUser.email || recipientUser.phone || 'Verified Account'}
                  </Text>
                </View>
              </View>
            )}

            {/* Amount Field */}
            <Text style={s.inputLabel}>AMOUNT TO SEND (₦)</Text>
            <View style={s.amountInputRow}>
              <Text style={s.nairaPrefix}>₦</Text>
              <TextInput
                style={s.amountInputField}
                keyboardType="numeric"
                value={transferAmount}
                onChangeText={setTransferAmount}
                placeholder="0.00"
                placeholderTextColor={T.slate400}
                autoFocus
              />
            </View>

            {/* Quick Amount Chips */}
            <View style={s.chipRow}>
              {['500', '1000', '2000', '5000'].map((chip) => (
                <TouchableOpacity
                  key={chip}
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync();
                    setTransferAmount(chip);
                  }}
                  style={[s.amountChip, transferAmount === chip && s.amountChipActive]}
                  activeOpacity={0.7}
                >
                  <Text style={[s.amountChipText, transferAmount === chip && s.amountChipTextActive]}>
                    ₦{safeFormatCurrency(chip)}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                onPress={() => {
                  if (Platform.OS !== 'web') Haptics.selectionAsync();
                  setTransferAmount(userBalance > 0 ? String(userBalance) : '0');
                }}
                style={[s.amountChip, s.maxChip]}
                activeOpacity={0.7}
              >
                <Text style={s.maxChipText}>Max</Text>
              </TouchableOpacity>
            </View>

            {/* Balance Indicator */}
            <View style={s.balanceRow}>
              <Ionicons name="wallet-outline" size={13} color={T.gold} style={{ marginRight: 4 }} />
              <Text style={s.balanceInfoText}>
                Wallet Balance: <Text style={{ fontWeight: '800', color: T.navy }}>₦{safeFormatCurrency(userBalance)}</Text>
              </Text>
            </View>

            {/* Optional Note Field */}
            <Text style={s.inputLabel}>NOTE (OPTIONAL)</Text>
            <TextInput
              style={s.noteInput}
              value={transferNote}
              onChangeText={setTransferNote}
              placeholder="e.g. Dinner, groceries, subscription"
              placeholderTextColor={T.slate400}
              maxLength={40}
            />

            {/* Modal Actions */}
            <View style={s.modalActionRow}>
              <TouchableOpacity
                onPress={() => {
                  setConfirmModalVisible(false);
                  resetScanner();
                }}
                style={s.modalCancelBtn}
                activeOpacity={0.7}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleProceedToPin}
                style={s.modalSubmitBtn}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={[T.gold, T.goldDark]}
                  style={s.modalSubmitGrad}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={s.modalSubmitText}>Proceed to Pay</Text>
                  <Ionicons name="arrow-forward" size={15} color={T.navyDark} style={{ marginLeft: 6 }} />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── MODAL 2: Manual Recipient Search ─────────────────────────────────── */}
      <Modal
        visible={manualModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setManualModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.modalOverlay}
        >
          <View style={s.manualModalCard}>
            <View style={s.modalHandle} />
            <Text style={s.modalHeading}>Pay by Details</Text>
            <Text style={s.manualModalSubtitle}>
              Enter recipient's phone number, email address, or Wallet ID (e.g. MAF-12345678).
            </Text>

            <TextInput
              style={s.manualInputField}
              value={manualInput}
              onChangeText={setManualInput}
              placeholder="Phone, Email, or Wallet ID"
              placeholderTextColor={T.slate400}
              autoCapitalize="none"
              autoFocus
            />

            <View style={s.modalActionRow}>
              <TouchableOpacity
                onPress={() => setManualModalVisible(false)}
                style={s.modalCancelBtn}
                activeOpacity={0.7}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleManualSearch}
                style={s.modalSubmitBtn}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={[T.navy, T.navyMid]}
                  style={s.modalSubmitGrad}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={[s.modalSubmitText, { color: T.white }]}>Find Account</Text>
                  <Ionicons name="search" size={14} color={T.white} style={{ marginLeft: 6 }} />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── MODAL 3: Set Requested Amount on QR ─────────────────────────────── */}
      <Modal
        visible={amountModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAmountModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.modalOverlay}
        >
          <View style={s.manualModalCard}>
            <View style={s.modalHandle} />
            <Text style={s.modalHeading}>Request Specific Amount</Text>
            <Text style={s.manualModalSubtitle}>
              Anyone scanning your QR code will have this amount automatically filled in.
            </Text>

            <View style={s.amountInputRow}>
              <Text style={s.nairaPrefix}>₦</Text>
              <TextInput
                style={s.amountInputField}
                keyboardType="numeric"
                value={tempAmountInput}
                onChangeText={setTempAmountInput}
                placeholder="0.00"
                placeholderTextColor={T.slate400}
                autoFocus
              />
            </View>

            <View style={s.modalActionRow}>
              <TouchableOpacity
                onPress={() => setAmountModalVisible(false)}
                style={s.modalCancelBtn}
                activeOpacity={0.7}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setRequestedAmount(tempAmountInput);
                  setAmountModalVisible(false);
                }}
                style={s.modalSubmitBtn}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={[T.gold, T.goldDark]}
                  style={s.modalSubmitGrad}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={s.modalSubmitText}>Apply to QR</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── MODAL 4: 4-Digit Security PIN Modal ─────────────────────────────── */}
      <SecurityModal
        visible={securityModalVisible}
        onClose={() => {
          setSecurityModalVisible(false);
          resetScanner();
        }}
        onSuccess={handleExecuteTransfer}
        title="Authorize QR Transfer"
        description={`Enter your 4-digit Transaction PIN to transfer ₦${safeFormatCurrency(transferAmount)} to ${recipientUser?.full_name || 'Recipient'}.`}
      />

      {/* ─── MODAL 5: Transaction Success & Receipt ──────────────────────────── */}
      <Modal
        visible={successModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setSuccessModalVisible(false);
          resetScanner();
        }}
      >
        <View style={s.modalOverlay}>
          <View style={s.receiptCard}>
            <View style={s.receiptSuccessRing}>
              <Ionicons name="checkmark" size={32} color={T.white} />
            </View>

            <Text style={s.receiptHeading}>Transfer Successful!</Text>
            <Text style={s.receiptAmountText}>
              ₦{safeFormatCurrency(receiptData?.amount || 0)}
            </Text>

            <View style={s.receiptDetailsBox}>
              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Recipient</Text>
                <Text style={s.receiptValue}>{receiptData?.recipientName}</Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Reference</Text>
                <Text style={[s.receiptValue, { fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }]}>
                  {receiptData?.ref}
                </Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Date & Time</Text>
                <Text style={s.receiptValue}>{safeFormatDate(receiptData?.date)}</Text>
              </View>

              <View style={s.receiptRow}>
                <Text style={s.receiptLabel}>Payment Type</Text>
                <Text style={s.receiptValue}>Instant P2P Transfer</Text>
              </View>

              <View style={[s.receiptRow, { borderBottomWidth: 0 }]}>
                <Text style={s.receiptLabel}>Status</Text>
                <View style={s.statusTag}>
                  <Text style={s.statusTagText}>SETTLED</Text>
                </View>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => {
                if (!receiptData) return;
                setExportReceiptData({
                  reference: receiptData.ref,
                  type: 'Instant QR P2P Transfer',
                  description: receiptData.note || `QR Payment to ${receiptData.recipientName}`,
                  amount: receiptData.amount,
                  status: 'SUCCESSFUL',
                  date: new Date(receiptData.date),
                  paymentMethod: 'Abu Mafhal Wallet (QR P2P)',
                  beneficiary: `${receiptData.recipientName}${receiptData.recipientEmail ? ' • ' + receiptData.recipientEmail : ''}`,
                  senderName: currentUser?.full_name || 'Abu Mafhal Member',
                });
                setExportModalVisible(true);
              }}
              style={[s.primaryActionBtn, { width: '100%', flex: undefined, marginBottom: 10 }]}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={[T.gold, T.goldDark]}
                style={s.primaryActionGrad}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <Ionicons name="download-outline" size={16} color={T.navyDark} style={{ marginRight: 7 }} />
                <Text style={s.primaryActionText}>Download Official Receipt (PDF / PNG)</Text>
              </LinearGradient>
            </TouchableOpacity>

            <View style={s.modalActionRow}>
              <TouchableOpacity
                onPress={handleShareReceipt}
                style={s.receiptShareBtn}
                activeOpacity={0.8}
              >
                <Ionicons name="share-social" size={16} color={T.navy} style={{ marginRight: 6 }} />
                <Text style={s.receiptShareText}>Share Text</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setSuccessModalVisible(false);
                  resetScanner();
                }}
                style={s.receiptDoneBtn}
                activeOpacity={0.8}
              >
                <Text style={s.receiptDoneText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── Official PDF / PNG Receipt Export Modal ─────────────────────────── */}
      <ReceiptExportModal
        visible={exportModalVisible}
        onClose={() => setExportModalVisible(false)}
        receiptData={exportReceiptData}
      />

      {/* ─── LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ─────────────────── */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />

      {/* ─── Loading Overlay ─────────────────────────────────────────────────── */}
      {(isResolving || isProcessing) && (
        <View style={s.loadingOverlay}>
          <View style={s.loadingBox}>
            <ActivityIndicator size="large" color={T.gold} />
            <Text style={s.loadingText}>
              {isResolving ? 'Resolving recipient...' : 'Processing secure transfer...'}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ─── Stylesheet ───────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: T.slate100,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: T.white,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  headerSubtitle: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  headerSubWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerUtilityCircle: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.20)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabContainer: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 14,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8.5,
    borderRadius: 11,
  },
  tabButtonActive: {
    backgroundColor: T.gold,
    borderBottomWidth: 2.5,
    borderBottomColor: T.goldDark,
  },
  tabButtonText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontWeight: '800',
  },
  tabButtonTextActive: {
    color: T.navyDark,
    fontWeight: '900',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  webContainer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
  },

  // ─── Tab 1: 3D Scanner Styles ───────────────────────────────────────────────
  scanTabWrapper: {
    alignItems: 'center',
  },
  viewfinderContainer: {
    width: '100%',
    height: 316,
    backgroundColor: T.navyDark,
    borderRadius: 26,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1.5,
    borderBottomWidth: 5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    shadowColor: '#050C1F',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 8,
  },
  viewfinderTopBadge: {
    position: 'absolute',
    top: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(5, 12, 31, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.42)',
  },
  liveGreenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4ADE80',
  },
  viewfinderTopBadgeTxt: {
    color: '#A7F3D0',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  viewfinderCorners: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 240,
    height: 240,
    marginLeft: -120,
    marginTop: -120,
  },
  cornerBracket: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: T.gold,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3.5, borderLeftWidth: 3.5, borderTopLeftRadius: 10 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3.5, borderRightWidth: 3.5, borderTopRightRadius: 10 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3.5, borderLeftWidth: 3.5, borderBottomLeftRadius: 10 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3.5, borderRightWidth: 3.5, borderBottomRightRadius: 10 },
  laserBeam: {
    position: 'absolute',
    left: 20,
    right: 20,
    height: 2.5,
    backgroundColor: T.gold,
    shadowColor: T.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  viewfinderHint: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(6, 11, 24, 0.75)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  viewfinderHintText: {
    color: T.white,
    fontSize: 11.5,
    fontWeight: '700',
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionIconRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(245, 166, 35, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  permissionTitle: {
    color: T.white,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  permissionSubtitle: {
    color: T.slate400,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  permissionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.gold,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 14,
    borderBottomWidth: 3.5,
    borderBottomColor: T.goldDark,
  },
  permissionBtnText: {
    color: T.navyDark,
    fontSize: 13,
    fontWeight: '900',
  },

  // 3D Beveled Action Cards Below Camera
  actionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    marginTop: 14,
  },
  actionCard: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0D1B3E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  actionIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderBottomWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  actionCardTitle: {
    color: T.slate900,
    fontSize: 11.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  actionCardSubtitle: {
    color: T.slate500,
    fontSize: 9.5,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },

  // Recent Payees
  recentPayeesSection: {
    width: '100%',
    marginTop: 18,
  },
  sectionHeading: {
    color: T.slate500,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 4,
  },
  recentPayeesRow: {
    flexDirection: 'row',
  },
  recentPayeeChip: {
    alignItems: 'center',
    marginRight: 14,
    width: 60,
  },
  recentAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.navyMid,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: T.gold,
    marginBottom: 4,
  },
  recentAvatarText: {
    color: T.gold,
    fontSize: 16,
    fontWeight: '900',
  },
  recentPayeeName: {
    color: T.slate700,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },

  // 3D Security Banner
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 18,
    padding: 13,
    marginTop: 16,
    width: '100%',
    borderWidth: 1,
    borderBottomWidth: 3.5,
    borderColor: '#A7F3D0',
  },
  securityIconPod: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityBannerTitle: {
    color: T.emeraldDark,
    fontSize: 12,
    fontWeight: '900',
  },
  securityBannerSubtitle: {
    color: T.slate700,
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 2,
  },

  // ─── Tab 2: 3D Flippable My QR Pass Styles ──────────────────────────────────
  myCodeTabWrapper: {
    alignItems: 'center',
  },
  qrFlipStage: {
    width: '100%',
    minHeight: 452,
    position: 'relative',
  },
  qrFlipFace: {
    width: '100%',
    backfaceVisibility: 'hidden',
  },
  qrFlipFaceBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  passOrbTopRight: {
    position: 'absolute',
    right: -30,
    top: -30,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 14,
    borderColor: 'rgba(245, 166, 35, 0.13)',
  },
  passOrbBottomLeft: {
    position: 'absolute',
    left: -32,
    bottom: -36,
    width: 106,
    height: 106,
    borderRadius: 53,
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
  },
  executiveCard: {
    width: '100%',
    minHeight: 452,
    borderRadius: 26,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderBottomWidth: 5,
    borderColor: 'rgba(245, 166, 35, 0.55)',
    overflow: 'hidden',
    shadowColor: '#050C1F',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 9,
  },
  executiveCardBack: {
    flex: 1,
    minHeight: 452,
    borderRadius: 26,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderBottomWidth: 5,
    borderColor: 'rgba(52, 211, 153, 0.52)',
    overflow: 'hidden',
    shadowColor: '#061A2C',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 9,
  },
  brandLogoFrame: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  qrFlipChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 166, 35, 0.20)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.48)',
  },
  qrFlipChipTxt: {
    color: '#FDE68A',
    fontSize: 9.5,
    fontWeight: '900',
  },
  backInfoPanel: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  backInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.10)',
    gap: 8,
  },
  backInfoLbl: {
    color: '#94A3B8',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  backInfoVal: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    maxWidth: '62%',
    textAlign: 'right',
  },
  backStepsBox: {
    width: '100%',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.30)',
    gap: 5,
  },
  backStepsTitle: {
    color: '#6EE7B7',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  backStepsItem: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
  },
  themeSwatchRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: 2,
  },
  themeSwatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 13,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#CBD5E1',
  },
  themeSwatchPillActive: {
    backgroundColor: '#0D1B3E',
    borderColor: '#0D1B3E',
    borderBottomColor: '#F5A623',
  },
  themeSwatchDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
  },
  themeSwatchTxt: {
    color: '#334155',
    fontSize: 11,
    fontWeight: '800',
  },
  themeSwatchTxtActive: {
    color: '#FDE68A',
    fontWeight: '900',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 14,
  },
  brandLogoWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLogoImg: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  brandTitle: {
    color: T.white,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  brandBadge: {
    color: T.gold,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 166, 35, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.3)',
  },
  verifiedTagText: {
    color: T.gold,
    fontSize: 9.5,
    fontWeight: '800',
  },
  cardUserInfo: {
    alignItems: 'center',
    marginBottom: 12,
  },
  userNameText: {
    color: T.white,
    fontSize: 17,
    fontWeight: '900',
  },
  userEmailText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  walletIdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.3)',
    marginBottom: 16,
  },
  walletIdLabel: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: 10,
    fontWeight: '800',
  },
  walletIdValue: {
    color: T.gold,
    fontSize: 12,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  qrWrapperCard: {
    backgroundColor: T.white,
    borderRadius: 20,
    padding: 14,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
    marginBottom: 14,
  },
  requestedRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.gold,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 10,
  },
  requestedRibbonText: {
    color: T.navyDark,
    fontSize: 11.5,
    fontWeight: '900',
  },
  requestedRibbonClose: {
    marginLeft: 6,
    padding: 2,
  },
  setAmountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 166, 35, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 10,
  },
  setAmountBtnText: {
    color: T.gold,
    fontSize: 11,
    fontWeight: '800',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  cardFooterText: {
    color: 'rgba(255, 255, 255, 0.4)',
    fontSize: 9.5,
    fontWeight: '600',
  },
  cardActionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
    marginTop: 16,
  },
  primaryActionBtn: {
    flex: 1.5,
    height: 50,
    borderRadius: 16,
    overflow: 'hidden',
    borderBottomWidth: 4,
    borderBottomColor: '#92400E',
  },
  primaryActionGrad: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionText: {
    color: T.navyDark,
    fontSize: 13,
    fontWeight: '900',
  },
  secondaryActionBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    backgroundColor: T.white,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    color: T.navy,
    fontSize: 13,
    fontWeight: '800',
  },

  // Toast
  toastPill: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.navyDark,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  toastText: {
    color: T.white,
    fontSize: 12,
    fontWeight: '800',
  },

  // ─── Modal Components ───────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 24, 0.65)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: T.slate200,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  confirmModalCard: {
    width: '100%',
    backgroundColor: T.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  manualModalCard: {
    width: '92%',
    backgroundColor: T.white,
    borderRadius: 24,
    padding: 20,
    marginBottom: 40,
  },
  modalHeading: {
    color: T.slate900,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 14,
  },
  manualModalSubtitle: {
    color: T.slate500,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  recipientBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.slate50,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.slate200,
    marginBottom: 16,
  },
  recipientAvatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientAvatarInner: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    backgroundColor: T.navyMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientAvatarLetter: {
    color: T.gold,
    fontSize: 18,
    fontWeight: '900',
  },
  recipientFullName: {
    color: T.slate900,
    fontSize: 14,
    fontWeight: '800',
  },
  recipientSubtext: {
    color: T.slate500,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  inputLabel: {
    color: T.slate500,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: T.slate200,
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 52,
    backgroundColor: T.slate50,
    marginBottom: 10,
  },
  nairaPrefix: {
    color: T.goldDark,
    fontSize: 22,
    fontWeight: '900',
    marginRight: 6,
  },
  amountInputField: {
    flex: 1,
    color: T.slate900,
    fontSize: 22,
    fontWeight: '900',
  },
  manualInputField: {
    borderWidth: 1.5,
    borderColor: T.slate200,
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 48,
    backgroundColor: T.slate50,
    color: T.slate900,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 16,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  amountChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: T.slate100,
    borderWidth: 1,
    borderColor: T.slate200,
    alignItems: 'center',
  },
  amountChipActive: {
    backgroundColor: T.goldLight,
    borderColor: T.gold,
  },
  amountChipText: {
    color: T.slate700,
    fontSize: 10.5,
    fontWeight: '800',
  },
  amountChipTextActive: {
    color: T.navyDark,
  },
  maxChip: {
    backgroundColor: 'rgba(245, 166, 35, 0.15)',
    borderColor: T.gold,
  },
  maxChipText: {
    color: T.goldDark,
    fontSize: 11,
    fontWeight: '900',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  balanceInfoText: {
    color: T.slate500,
    fontSize: 11.5,
    fontWeight: '600',
  },
  noteInput: {
    borderWidth: 1,
    borderColor: T.slate200,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 42,
    backgroundColor: T.slate50,
    color: T.slate800,
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 20,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: T.slate100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: T.slate700,
    fontSize: 13,
    fontWeight: '800',
  },
  modalSubmitBtn: {
    flex: 1.5,
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
  },
  modalSubmitGrad: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    color: T.navyDark,
    fontSize: 13.5,
    fontWeight: '900',
  },

  // ─── Receipt Modal ──────────────────────────────────────────────────────────
  receiptCard: {
    width: '90%',
    backgroundColor: T.white,
    borderRadius: 26,
    padding: 22,
    alignItems: 'center',
    marginBottom: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  receiptSuccessRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: T.emerald,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: T.emerald,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  receiptHeading: {
    color: T.slate900,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 4,
  },
  receiptAmountText: {
    color: T.emeraldDark,
    fontSize: 26,
    fontWeight: '900',
    marginBottom: 16,
  },
  receiptDetailsBox: {
    width: '100%',
    backgroundColor: T.slate50,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: T.slate200,
    marginBottom: 20,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: T.slate200,
  },
  receiptLabel: {
    color: T.slate500,
    fontSize: 11,
    fontWeight: '700',
  },
  receiptValue: {
    color: T.slate800,
    fontSize: 12,
    fontWeight: '800',
  },
  statusTag: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusTagText: {
    color: T.emeraldDark,
    fontSize: 10,
    fontWeight: '900',
  },
  receiptShareBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: T.slate100,
    borderWidth: 1,
    borderColor: T.slate200,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptShareText: {
    color: T.navy,
    fontSize: 13,
    fontWeight: '800',
  },
  receiptDoneBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: T.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptDoneText: {
    color: T.white,
    fontSize: 13,
    fontWeight: '800',
  },

  // ─── Loading Overlay ────────────────────────────────────────────────────────
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 11, 24, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  loadingBox: {
    backgroundColor: T.navyMid,
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.35)',
  },
  loadingText: {
    color: T.white,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
  },
});
