import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  ActivityIndicator,
  TextInput,
  Modal,
  StyleSheet,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
  cleanNigerianDigits,
} from '../../components/nin/NinSpotlightGuide';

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
  emeraldDk: '#065F46',
  sky: '#0284C7',
  skyBg: '#E0F2FE',
  coral: '#EF4444',
  coralBg: '#FFF1F2',
  violet: '#7C3AED',
  violetBg: '#F3E8FF',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

interface Beneficiary {
  id: string;
  user_id?: string;
  name: string;
  bank_name?: string | null;
  account_number?: string | null;
  phone_number?: string | null;
  type?: string | null;
  created_at?: string | null;
}

const CARRIERS = [
  { id: 'MTN', label: 'MTN', color: '#B45309', bg: '#FEF3C7' },
  { id: 'AIRTEL', label: 'Airtel', color: '#DC2626', bg: '#FEE2E2' },
  { id: 'GLO', label: 'Glo', color: '#059669', bg: '#ECFDF5' },
  { id: '9MOBILE', label: '9mobile', color: '#0F766E', bg: '#CCFBF1' },
];

const POPULAR_BANKS = [
  'OPay',
  'PalmPay',
  'Moniepoint',
  'Kuda Bank',
  'GTBank',
  'Access Bank',
  'UBA',
  'Zenith Bank',
  'First Bank',
  'Fidelity Bank',
];

const CARRIER_REGEX = /^(mtn|airtel|glo|9mobile|etisalat|t2|smile)/i;

const detectCarrierFromPhone = (digits: string): string | null => {
  if (digits.length < 4) return null;
  const p4 = digits.slice(0, 4);
  const p5 = digits.slice(0, 5);
  const mtn = ['0803', '0806', '0703', '0706', '0813', '0816', '0810', '0814', '0903', '0906', '0913', '0916', '0704'];
  const airtel = ['0802', '0808', '0708', '0812', '0701', '0902', '0901', '0904', '0907', '0912', '0911'];
  const glo = ['0805', '0807', '0705', '0815', '0811', '0905', '0915'];
  const nine = ['0809', '0818', '0817', '0909', '0908'];
  if (mtn.includes(p4) || p5 === '07025' || p5 === '07026') return 'MTN';
  if (airtel.includes(p4)) return 'AIRTEL';
  if (glo.includes(p4)) return 'GLO';
  if (nine.includes(p4)) return '9MOBILE';
  return null;
};

const isMobileContact = (b: Beneficiary): boolean => {
  const bank = String(b.bank_name || '').trim();
  const num = String(b.account_number || b.phone_number || '').replace(/\D/g, '');
  if (b.type === 'data' || b.type === 'airtime' || b.type === 'mobile') return true;
  if (CARRIER_REGEX.test(bank)) return true;
  if (num.length === 11 && /^0[789]/.test(num) && !bank) return true;
  return false;
};

const getBadgeTheme = (b: Beneficiary) => {
  const bank = String(b.bank_name || '').toUpperCase();
  if (bank.includes('MTN')) return { color: '#B45309', bg: '#FEF3C7', icon: 'wifi' as const };
  if (bank.includes('AIRTEL')) return { color: '#DC2626', bg: '#FEE2E2', icon: 'wifi' as const };
  if (bank.includes('GLO')) return { color: '#059669', bg: '#ECFDF5', icon: 'wifi' as const };
  if (bank.includes('9MOBILE') || bank.includes('T2')) return { color: '#0F766E', bg: '#CCFBF1', icon: 'wifi' as const };
  if (isMobileContact(b)) return { color: L.sky, bg: L.skyBg, icon: 'call' as const };
  return { color: L.navy, bg: '#EFF6FF', icon: 'business' as const };
};

const BENEFICIARIES_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: '1-TAP SPEED',
    title: 'Instant Wallet Payouts',
    desc: 'Your saved contacts connect directly with Transfers, Data, and Airtime — paying repeat recipients takes seconds without re-typing numbers.',
  },
  {
    key: 'pass',
    icon: 'people',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'TAP TO FLIP',
    title: '3D Contact & Bank Vault Pass',
    desc: 'Filter between Bank Accounts and Mobile VTU contacts in one tap, add new beneficiaries with smart paste cleanup, or flip the card for quick launchpads.',
  },
  {
    key: 'list',
    icon: 'flash',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'QUICK ACTIONS',
    title: 'Copy, Pay, or Manage Anytime',
    desc: 'Copy any account or phone number in one tap, jump straight into Transfer or Data Top-Up, or safely remove outdated contacts.',
    finishLabel: 'Manage Contacts',
  },
];

const copyStringSafely = async (text: string): Promise<boolean> => {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
};

const readClipboardSafely = async (): Promise<string> => {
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
};

export default function BeneficiariesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'bank' | 'mobile'>('all');

  // Add Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [addKind, setAddKind] = useState<'mobile' | 'bank'>('mobile');
  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newProvider, setNewProvider] = useState('MTN');
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 3D Flippable Vault Pass & Entrance Animations
  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@beneficiaries_hub_spotlight_v1', BENEFICIARIES_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const fetchBeneficiaries = useCallback(async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const [{ data: bens }, { data: prof }] = await Promise.all([
        supabase
          .from('beneficiaries')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle(),
      ]);

      if (bens) setBeneficiaries(bens as Beneficiary[]);
      if (prof) setWalletBalance(Number(prof.balance || 0));
    } catch (e) {
      console.warn('fetchBeneficiaries error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBeneficiaries();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchBeneficiaries, entranceAnim]);

  const toggleFlipPass = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const next = !isFlipped;
    setIsFlipped(next);
    Animated.spring(flipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 55,
      useNativeDriver: true,
    }).start();
  };

  const frontRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const frontOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [0, 0, 1, 1] });

  const handleNumberChange = (raw: string) => {
    if (addKind === 'mobile') {
      const cleaned = cleanNigerianDigits(raw, 'phone');
      setNewNumber(cleaned);
      const detected = detectCarrierFromPhone(cleaned);
      if (detected) setNewProvider(detected);
    } else {
      setNewNumber(raw.replace(/\D/g, '').slice(0, 10));
    }
  };

  const handlePasteNumber = async () => {
    const pasted = await readClipboardSafely();
    if (!pasted.trim()) {
      showToast('Clipboard is empty');
      return;
    }
    handleNumberChange(pasted);
    showToast(addKind === 'mobile' ? 'Phone cleaned & pasted!' : 'Account number pasted!');
  };

  const openAddModal = (kind: 'mobile' | 'bank' = 'mobile') => {
    setAddKind(kind);
    setNewName('');
    setNewNumber('');
    setNewProvider(kind === 'mobile' ? 'MTN' : 'OPay');
    setShowAddModal(true);
  };

  const handleAddBeneficiary = async () => {
    const trimmedName = newName.trim();
    const cleanedNum =
      addKind === 'mobile'
        ? cleanNigerianDigits(newNumber, 'phone')
        : newNumber.replace(/\D/g, '').slice(0, 10);
    const provider = newProvider.trim() || (addKind === 'mobile' ? 'MTN' : 'Bank');

    if (!trimmedName) {
      Alert.alert('Missing Name', 'Please enter a name or nickname for this beneficiary.');
      return;
    }
    if (addKind === 'mobile' && cleanedNum.length !== 11) {
      Alert.alert('Invalid Phone', 'Please enter a valid 11-digit Nigerian mobile number (e.g. 08012345678).');
      return;
    }
    if (addKind === 'bank' && cleanedNum.length !== 10) {
      Alert.alert('Invalid Account', 'Please enter a valid 10-digit Nigerian NUBAN account number.');
      return;
    }

    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in first.');

      // Duplicate check
      const duplicate = beneficiaries.find(
        (b) => String(b.account_number || b.phone_number || '').replace(/\D/g, '') === cleanedNum
      );
      if (duplicate) {
        showToast(`${duplicate.name} already uses this number`);
        setSaving(false);
        return;
      }

      const { data, error } = await supabase
        .from('beneficiaries')
        .insert({
          user_id: user.id,
          name: trimmedName,
          bank_name: provider,
          account_number: cleanedNum,
        })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setBeneficiaries((prev) => [data as Beneficiary, ...prev]);
      } else {
        await fetchBeneficiaries();
      }
      setShowAddModal(false);
      showToast(`${trimmedName} saved to your Vault!`);
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Unable to save beneficiary right now.');
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async (id: string, name: string) => {
    const { error } = await supabase.from('beneficiaries').delete().eq('id', id);
    if (!error) {
      setBeneficiaries((prev) => prev.filter((b) => b.id !== id));
      setPendingDeleteId(null);
      showToast(`Removed ${name}`);
    } else {
      Alert.alert('Delete Failed', error.message);
    }
  };

  const handleDelete = (id: string, name: string) => {
    if (Platform.OS === 'web') {
      if (pendingDeleteId === id) {
        executeDelete(id, name);
      } else {
        setPendingDeleteId(id);
        showToast(`Tap delete again to remove ${name}`);
        setTimeout(() => {
          setPendingDeleteId((cur) => (cur === id ? null : cur));
        }, 3500);
      }
      return;
    }

    Alert.alert('Delete Beneficiary', `Remove ${name} from your saved contacts?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => executeDelete(id, name),
      },
    ]);
  };

  const handleCopyNumber = async (b: Beneficiary) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const num = String(b.account_number || b.phone_number || '').trim();
    if (!num) return;
    const ok = await copyStringSafely(num);
    if (ok) showToast(`Copied ${num} (${b.name})`);
  };

  const handleQuickPay = async (b: Beneficiary) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const num = String(b.account_number || b.phone_number || '').trim();
    if (num) await copyStringSafely(num);
    if (isMobileContact(b)) {
      showToast(`Copied ${num} — opening Data Hub`);
      router.push('/(app)/data' as any);
    } else {
      showToast(`Opening Transfer for ${b.name}`);
      router.push({
        pathname: '/(app)/transfer',
        params: {
          tab: 'bank',
          accountNumber: num,
          bankName: String(b.bank_name || ''),
          recipientName: String(b.name || ''),
        },
      } as any);
    }
  };

  const mobileCount = beneficiaries.filter(isMobileContact).length;
  const bankCount = beneficiaries.length - mobileCount;

  const filteredBeneficiaries = beneficiaries.filter((b) => {
    const mobile = isMobileContact(b);
    if (filterType === 'mobile' && !mobile) return false;
    if (filterType === 'bank' && mobile) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(b.name || '').toLowerCase().includes(q) ||
      String(b.bank_name || '').toLowerCase().includes(q) ||
      String(b.account_number || b.phone_number || '').toLowerCase().includes(q)
    );
  });

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Beneficiaries"
        badge={`${beneficiaries.length} SAVED`}
        badgeColor="#FDE047"
        icon="people"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/profile'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={s.headerSubBar}>
            <View style={s.headerSearchBox}>
              <Ionicons name="search" size={14} color="#FDE047" />
              <TextInput
                style={s.headerSearchInput}
                placeholder="Search name, bank, or phone..."
                placeholderTextColor="rgba(226, 232, 240, 0.6)"
                value={searchQuery}
                onChangeText={setSearchQuery}
                selectionColor="#FDE047"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={15} color="#CBD5E1" />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              onPress={() => openAddModal('mobile')}
              activeOpacity={0.85}
              style={s.headerAddPill}
            >
              <Ionicons name="person-add" size={13} color={L.navy} />
              <Text style={s.headerAddTxt}>Add</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={fetchBeneficiaries}
            tintColor={L.goldAmber}
            colors={[L.goldAmber, L.navy]}
          />
        }
        contentContainerStyle={[s.scrollContent, isTabletOrDesktop && s.desktopScrollContent]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: entranceAnim,
            transform: [
              {
                translateY: entranceAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
          {/* 1. 3D FLIPPABLE METALLIC CONTACT VAULT PASS */}
          <Animated.View
            ref={guide.registerTarget('pass')}
            onLayout={guide.registerLayoutY('pass')}
            style={[s.passWrapper, guide.getSpotlightAnimStyle('pass')]}
          >
            {/* FRONT FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[
                s.passFace,
                {
                  opacity: frontOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: frontRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#0A1628', '#152C52', '#0B1B36']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.passGradient}
              >
                <View style={s.goldOrbTop} />
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.vaultBadge}>
                    <Ionicons name="shield-checkmark" size={12} color="#4ADE80" />
                    <Text style={s.vaultBadgeTxt}>SMART CONTACT VAULT</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Quick Send</Text>
                  </TouchableOpacity>
                </View>

                {/* 3-Way Interactive Category Breakdown */}
                <View style={s.statsStrip}>
                  {[
                    { key: 'all' as const, label: 'ALL CONTACTS', val: beneficiaries.length, color: '#FFFFFF' },
                    { key: 'mobile' as const, label: 'MOBILE VTU', val: mobileCount, color: '#FDE047' },
                    { key: 'bank' as const, label: 'BANKS', val: bankCount, color: '#7DD3FC' },
                  ].map((st) => {
                    const selected = filterType === st.key;
                    return (
                      <TouchableOpacity
                        key={st.key}
                        onPress={() => setFilterType(st.key)}
                        activeOpacity={0.82}
                        style={[s.statCell, selected && s.statCellSelected]}
                      >
                        <Text style={[s.statVal, { color: st.color }]}>{st.val}</Text>
                        <Text style={[s.statLbl, selected && { color: '#FDE047' }]}>{st.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Dual Add Buttons */}
                <View style={{ flexDirection: 'row', gap: 9 }}>
                  <TouchableOpacity
                    onPress={() => openAddModal('mobile')}
                    activeOpacity={0.85}
                    style={s.passGoldBtn}
                  >
                    <Ionicons name="phone-portrait-outline" size={15} color={L.navy} />
                    <Text style={s.passGoldBtnTxt}>+ Mobile Contact</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => openAddModal('bank')}
                    activeOpacity={0.85}
                    style={s.passOutlineBtn}
                  >
                    <Ionicons name="business-outline" size={15} color="#FDE68A" />
                    <Text style={s.passOutlineBtnTxt}>+ Bank Account</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE: QUICK LAUNCHPAD */}
            <Animated.View
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[
                s.passFace,
                s.passBackFace,
                {
                  opacity: backOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: backRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#081224', '#162C51', '#0B1A33']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[s.passGradient, { justifyContent: 'space-between' }]}
              >
                <View style={s.goldTopHairline} />

                <View style={s.passTopRow}>
                  <View style={s.vaultBadge}>
                    <Ionicons name="flash" size={12} color="#FDE047" />
                    <Text style={[s.vaultBadgeTxt, { color: '#FDE047' }]}>1-TAP LAUNCHPAD</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Vault Stats</Text>
                  </TouchableOpacity>
                </View>

                <Text style={s.backHint}>
                  Jump directly to any service — your saved contacts sync automatically across Data, Airtime, and Bank Transfers.
                </Text>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => router.push('/(app)/transfer' as any)}
                    activeOpacity={0.85}
                    style={s.backLaunchBtn}
                  >
                    <Ionicons name="send" size={14} color={L.navy} />
                    <Text style={s.backLaunchTxt}>Transfer</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push('/(app)/data' as any)}
                    activeOpacity={0.85}
                    style={s.backLaunchOutline}
                  >
                    <Ionicons name="wifi" size={14} color="#FDE68A" />
                    <Text style={s.backLaunchOutlineTxt}>Data</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push('/(app)/airtime' as any)}
                    activeOpacity={0.85}
                    style={s.backLaunchOutline}
                  >
                    <Ionicons name="call" size={14} color="#FDE68A" />
                    <Text style={s.backLaunchOutlineTxt}>Airtime</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. SAVED BENEFICIARIES LIST */}
          <Animated.View
            ref={guide.registerTarget('list')}
            onLayout={guide.registerLayoutY('list')}
            style={guide.getSpotlightAnimStyle('list')}
          >
            <View style={s.listHeaderRow}>
              <Text style={s.listHeading}>
                {filterType === 'all'
                  ? 'ALL SAVED BENEFICIARIES'
                  : filterType === 'mobile'
                    ? 'MOBILE / VTU CONTACTS'
                    : 'SAVED BANK ACCOUNTS'}
              </Text>
              <Text style={s.listCountText}>{filteredBeneficiaries.length} shown</Text>
            </View>

            {loading && beneficiaries.length === 0 ? (
              <View style={s.loadingBox}>
                <ActivityIndicator size="small" color={L.goldAmber} />
                <Text style={s.loadingText}>Loading your saved contacts...</Text>
              </View>
            ) : filteredBeneficiaries.length === 0 ? (
              <View style={s.emptyCard3D}>
                <View style={s.emptyIconHalo}>
                  <Ionicons name="people-outline" size={28} color={L.goldDk} />
                </View>
                <Text style={s.emptyTitle}>
                  {searchQuery ? 'No Matching Contacts' : 'No Beneficiaries Saved Yet'}
                </Text>
                <Text style={s.emptyDesc}>
                  {searchQuery
                    ? 'Try searching a different name, carrier, bank, or number.'
                    : 'Save frequent Nigerian bank accounts or mobile phone numbers once for lightning-fast 1-tap refills and transfers.'}
                </Text>
                <TouchableOpacity
                  onPress={() => openAddModal(filterType === 'bank' ? 'bank' : 'mobile')}
                  activeOpacity={0.85}
                  style={s.emptyCta3D}
                >
                  <Ionicons name="person-add" size={15} color={L.navy} />
                  <Text style={s.emptyCtaTxt}>Add First Beneficiary</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredBeneficiaries.map((item) => {
                const badge = getBadgeTheme(item);
                const mobile = isMobileContact(item);
                const displayNumber = String(item.account_number || item.phone_number || '—');
                const initial = String(item.name || 'U').trim().charAt(0).toUpperCase();
                const isConfirmDelete = pendingDeleteId === item.id;

                return (
                  <View key={item.id} style={s.contactCard3D}>
                    <View style={s.contactTopRow}>
                      <View style={[s.avatarTile, { backgroundColor: badge.bg }]}>
                        <Text style={[s.avatarLetter, { color: badge.color }]}>{initial}</Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={s.contactName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <View style={s.contactMetaRow}>
                          <View style={[s.providerChip, { backgroundColor: badge.bg }]}>
                            <Ionicons name={badge.icon} size={10} color={badge.color} />
                            <Text style={[s.providerChipTxt, { color: badge.color }]}>
                              {item.bank_name || (mobile ? 'Mobile' : 'Bank')}
                            </Text>
                          </View>
                          <Text style={s.contactNumber} numberOfLines={1}>
                            {displayNumber}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={s.contactActionsRow}>
                      <TouchableOpacity
                        onPress={() => handleCopyNumber(item)}
                        activeOpacity={0.82}
                        style={s.cardActionNeutral}
                      >
                        <Ionicons name="copy-outline" size={13} color={L.navy} />
                        <Text style={s.cardActionNeutralTxt}>Copy</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleQuickPay(item)}
                        activeOpacity={0.84}
                        style={s.cardActionPrimary}
                      >
                        <Ionicons
                          name={mobile ? 'wifi-outline' : 'send-outline'}
                          size={13}
                          color={L.navy}
                        />
                        <Text style={s.cardActionPrimaryTxt}>
                          {mobile ? 'Buy Data' : 'Transfer'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleDelete(item.id, item.name)}
                        activeOpacity={0.82}
                        style={[
                          s.cardActionDelete,
                          isConfirmDelete && { backgroundColor: L.coral, borderColor: L.coral },
                        ]}
                      >
                        <Ionicons
                          name={isConfirmDelete ? 'checkmark' : 'trash-outline'}
                          size={14}
                          color={isConfirmDelete ? '#FFFFFF' : L.coral}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {/* 3D ADD BENEFICIARY MODAL */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAddModal(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard3D}>
            <View style={s.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                <View style={s.modalIconOrb}>
                  <Ionicons name="person-add" size={16} color="#FDE047" />
                </View>
                <View>
                  <Text style={s.modalTitle}>Add Beneficiary</Text>
                  <Text style={s.modalSub}>Save for instant 1-tap transactions</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setShowAddModal(false)}
                style={s.modalCloseBtn}
              >
                <Ionicons name="close" size={18} color={L.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Kind Switcher */}
            <View style={s.kindSwitchRow}>
              <TouchableOpacity
                onPress={() => {
                  setAddKind('mobile');
                  setNewNumber('');
                  setNewProvider('MTN');
                }}
                style={[s.kindTab, addKind === 'mobile' && s.kindTabActive]}
              >
                <Ionicons
                  name="phone-portrait-outline"
                  size={14}
                  color={addKind === 'mobile' ? '#FDE047' : L.textSecondary}
                />
                <Text style={[s.kindTabTxt, addKind === 'mobile' && s.kindTabTxtActive]}>
                  Mobile / VTU
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setAddKind('bank');
                  setNewNumber('');
                  setNewProvider('OPay');
                }}
                style={[s.kindTab, addKind === 'bank' && s.kindTabActive]}
              >
                <Ionicons
                  name="business-outline"
                  size={14}
                  color={addKind === 'bank' ? '#FDE047' : L.textSecondary}
                />
                <Text style={[s.kindTabTxt, addKind === 'bank' && s.kindTabTxtActive]}>
                  Bank Account
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <Text style={s.fieldLabel}>BENEFICIARY NAME / NICKNAME</Text>
              <TextInput
                style={s.modalInput}
                placeholder={addKind === 'mobile' ? 'e.g. Musa MTN or My Mum' : 'e.g. Ibrahim Yusuf'}
                placeholderTextColor="#94A3B8"
                value={newName}
                onChangeText={setNewName}
                selectionColor={L.goldAmber}
              />

              <View style={s.fieldHeaderRow}>
                <Text style={[s.fieldLabel, { marginBottom: 0 }]}>
                  {addKind === 'mobile' ? '11-DIGIT PHONE NUMBER' : '10-DIGIT ACCOUNT NUMBER'}
                </Text>
                <TouchableOpacity onPress={handlePasteNumber} style={s.pastePill}>
                  <Ionicons name="clipboard-outline" size={11} color={L.goldDk} />
                  <Text style={s.pastePillTxt}>Smart Paste</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={s.modalInput}
                placeholder={addKind === 'mobile' ? '08012345678 (auto-cleans +234)' : '0123456789'}
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={newNumber}
                onChangeText={handleNumberChange}
                maxLength={addKind === 'mobile' ? 16 : 10}
                selectionColor={L.goldAmber}
              />

              {addKind === 'mobile' ? (
                <>
                  <Text style={s.fieldLabel}>NETWORK CARRIER</Text>
                  <View style={s.carrierRow}>
                    {CARRIERS.map((c) => {
                      const active = newProvider.toUpperCase() === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          onPress={() => setNewProvider(c.id)}
                          activeOpacity={0.8}
                          style={[
                            s.carrierChip3D,
                            active && { backgroundColor: c.bg, borderColor: c.color, borderBottomColor: c.color },
                          ]}
                        >
                          <Text style={[s.carrierChipTxt, active && { color: c.color, fontWeight: '900' }]}>
                            {c.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Text style={s.fieldLabel}>BANK NAME</Text>
                  <TextInput
                    style={s.modalInput}
                    placeholder="Select below or type bank name"
                    placeholderTextColor="#94A3B8"
                    value={newProvider}
                    onChangeText={setNewProvider}
                    selectionColor={L.goldAmber}
                  />
                  <View style={s.banksWrap}>
                    {POPULAR_BANKS.map((bank) => {
                      const active = newProvider.toLowerCase() === bank.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={bank}
                          onPress={() => setNewProvider(bank)}
                          activeOpacity={0.8}
                          style={[s.bankPill, active && s.bankPillActive]}
                        >
                          <Text style={[s.bankPillTxt, active && s.bankPillTxtActive]}>{bank}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}

              <TouchableOpacity
                onPress={handleAddBeneficiary}
                disabled={saving}
                activeOpacity={0.86}
                style={s.submitCta3D}
              >
                {saving ? (
                  <ActivityIndicator color={L.navy} size="small" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={16} color={L.navy} />
                    <Text style={s.submitCtaTxt}>Save Beneficiary</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Non-blocking Floating Toast */}
      {toastMsg && (
        <View pointerEvents="none" style={s.toastWrap}>
          <View style={s.toastPill}>
            <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />
            <Text style={s.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      {/* Luminous 3D Frosted Light-Glass Spotlight Guide */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 124,
  },
  desktopScrollContent: {
    maxWidth: 680,
    alignSelf: 'center',
    width: '100%',
  },

  // Header subBar
  headerSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  headerSearchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 36,
  },
  headerSearchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    paddingVertical: 0,
  },
  headerAddPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FDE047',
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  headerAddTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },

  // 3D Flippable Vault Pass
  passWrapper: {
    marginBottom: 16,
    minHeight: 196,
    position: 'relative',
  },
  passFace: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 160, 23, 0.48)',
    borderBottomWidth: 5,
    borderBottomColor: '#B4830E',
    backgroundColor: L.navy,
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 9,
    backfaceVisibility: 'hidden',
  },
  passBackFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  passGradient: {
    padding: 16,
    minHeight: 192,
    position: 'relative',
  },
  goldOrbTop: {
    position: 'absolute',
    top: -36,
    right: -28,
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldTopHairline: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    backgroundColor: 'rgba(253, 224, 71, 0.55)',
  },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  vaultBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  vaultBadgeTxt: {
    color: '#86EFAC',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  flipBtnTxt: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },
  statsStrip: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  statCell: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 13,
    paddingVertical: 8,
    alignItems: 'center',
  },
  statCellSelected: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#F59E0B',
  },
  statVal: {
    fontSize: 18,
    fontWeight: '900',
  },
  statLbl: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    marginTop: 1,
  },
  passGoldBtn: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  passGoldBtnTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },
  passOutlineBtn: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  passOutlineBtnTxt: {
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '800',
  },
  backHint: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
    marginVertical: 8,
  },
  backLaunchBtn: {
    flex: 1.1,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  backLaunchTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },
  backLaunchOutline: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  backLaunchOutlineTxt: {
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '800',
  },

  // List Header
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  listHeading: {
    color: L.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  listCountText: {
    color: L.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },

  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    gap: 8,
  },
  loadingText: {
    color: L.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },

  emptyCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 24,
    alignItems: 'center',
  },
  emptyIconHalo: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  emptyTitle: {
    color: L.textPrimary,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 5,
  },
  emptyDesc: {
    color: L.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    marginBottom: 16,
  },
  emptyCta3D: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  emptyCtaTxt: {
    color: L.navy,
    fontSize: 12.5,
    fontWeight: '900',
  },

  // 3D Contact Card
  contactCard3D: {
    backgroundColor: L.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 13,
    marginBottom: 11,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  contactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 10,
  },
  avatarTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 17,
    fontWeight: '900',
  },
  contactName: {
    color: L.textPrimary,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 3,
  },
  contactMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  providerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  providerChipTxt: {
    fontSize: 9.5,
    fontWeight: '900',
  },
  contactNumber: {
    color: L.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    flex: 1,
  },
  contactActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cardActionNeutral: {
    flex: 1,
    height: 35,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: L.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  cardActionNeutralTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '800',
  },
  cardActionPrimary: {
    flex: 1.2,
    height: 35,
    borderRadius: 11,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: '#F59E0B',
    borderBottomColor: '#D97706',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  cardActionPrimaryTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },
  cardActionDelete: {
    width: 38,
    height: 35,
    borderRadius: 11,
    backgroundColor: L.coralBg,
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Add Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 14, 27, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard3D: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 5,
    borderBottomColor: '#CBD5E1',
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  modalIconOrb: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: L.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    color: L.textPrimary,
    fontSize: 15.5,
    fontWeight: '900',
  },
  modalSub: {
    color: L.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  kindTab: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  kindTabActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  kindTabTxt: {
    color: L.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  kindTabTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  fieldLabel: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pastePillTxt: {
    color: L.goldDk,
    fontSize: 10,
    fontWeight: '900',
  },
  modalInput: {
    height: 44,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 12,
  },
  carrierRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 14,
  },
  carrierChip3D: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carrierChipTxt: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  banksWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  bankPill: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  bankPillActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
  },
  bankPillTxt: {
    color: L.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  bankPillTxtActive: {
    color: '#FDE047',
  },
  submitCta3D: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3.5,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  submitCtaTxt: {
    color: L.navy,
    fontSize: 13,
    fontWeight: '900',
  },

  // Toast
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 94,
    alignItems: 'center',
    zIndex: 80,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: L.navy,
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    paddingHorizontal: 15,
    paddingVertical: 9.5,
    borderRadius: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
