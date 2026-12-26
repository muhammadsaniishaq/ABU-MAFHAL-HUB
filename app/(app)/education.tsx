import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Modal,
  Linking,
  Platform,
  LayoutAnimation,
  StyleSheet,
  Animated,
  Easing,
  useWindowDimensions,
} from 'react-native';
import { Stack, useNavigation, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoClipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import DynamicBanners from '../../components/DynamicBanners';
import ErrorBoundary from '../../components/ErrorBoundary';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
  cleanNigerianDigits,
} from '../../components/nin/NinSpotlightGuide';
import { api } from '../../services/api';
import { supabase } from '../../services/supabase';
import { validateNigerianPhone } from '../../utils/securityUtils';

const logoWaec = require('../../assets/exams/waec.png');
const logoNeco = require('../../assets/exams/neco.jpg');
const logoJamb = require('../../assets/exams/jamb.png');
const logoNabteb = require('../../assets/exams/nabteb.png');

interface ExamPrice {
  id: string;
  name: string;
  price: number;
  currency?: string;
}

const T = {
  navy: '#0d1b3e',
  navyLight: '#1a2a54',
  gold: '#f5a623',
  goldLight: '#fcd34d',
  white: '#ffffff',
  bg: '#F1F5F9',
  text: '#334155',
  textLight: '#64748b',
};

const STATIC_EXAMS = [
  {
    id: 'waec',
    name: 'WAEC',
    fullName: 'WAEC Result Checker',
    image: logoWaec,
    gradient: ['#050C24', '#0D1F4D', '#1E3A8A'] as [string, string, string],
    accent: '#2563EB',
    portal: 'https://waecdirect.org',
    guide: 'Visit waecdirect.org, enter PIN, Serial No, and Exam Year.',
  },
  {
    id: 'neco',
    name: 'NECO',
    fullName: 'NECO Result Token',
    image: logoNeco,
    gradient: ['#052E16', '#065F46', '#047857'] as [string, string, string],
    accent: '#059669',
    portal: 'https://result.neco.gov.ng',
    guide: 'Go to result.neco.gov.ng, select year, and enter token.',
  },
  {
    id: 'jamb',
    name: 'JAMB',
    fullName: 'JAMB e-PIN (UTME / DE)',
    image: logoJamb,
    gradient: ['#064E3B', '#15803D', '#166534'] as [string, string, string],
    accent: '#16A34A',
    portal: 'https://portal.jamb.gov.ng/efacility',
    guide: 'Visit portal.jamb.gov.ng/efacility to redeem your JAMB e-PIN.',
  },
  {
    id: 'nabteb',
    name: 'NABTEB',
    fullName: 'NABTEB Result Checker',
    image: logoNabteb,
    gradient: ['#451A03', '#78350F', '#B45309'] as [string, string, string],
    accent: '#D97706',
    portal: 'https://eworld.nabtebnigeria.org',
    guide: 'Check via eworld.nabtebnigeria.org with your PIN & Serial.',
  },
];

const EDUCATION_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'wallet',
    accent: ['#F5A623', '#D97706'],
    accentColor: '#F5A623',
    tag: 'STEP 1 • WALLET & TRACKER',
    title: 'Live Balance & Progress',
    desc: 'Check your wallet balance right at the top before buying exam PINs. Tap the balance pill anytime to top up.',
  },
  {
    key: 'hero',
    icon: 'school',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'STEP 2 • 3D SCRATCH CARD',
    title: 'Interactive 3D Exam Card',
    desc: 'Your selected WAEC, NECO, JAMB, or NABTEB card updates live in 3D! Tap Flip anytime to open the official result portal.',
  },
  {
    key: 'providers',
    icon: 'grid',
    accent: ['#2563EB', '#1D4ED8'],
    accentColor: '#2563EB',
    tag: 'STEP 3 • EXAM BOARD',
    title: 'Pick Exam Provider',
    desc: 'Choose WAEC, NECO, JAMB (UTME/Mock/DE), or NABTEB with live verified rates.',
  },
  {
    key: 'form',
    icon: 'gift',
    accent: ['#8B5CF6', '#6D28D9'],
    accentColor: '#8B5CF6',
    tag: 'STEP 4 • BULK 5% OFF & PAY',
    title: 'Smart Paste & 5% Bulk Discount',
    desc: 'Paste any +234 phone number (auto-cleaned to 11 digits) and buy 4+ PINs to unlock an automatic 5% Bulk Discount!',
    finishLabel: 'Buy Exam PIN',
  },
];

const TICKERS = [
  'Real-time Exam PIN rates loaded live',
  'Bulk Discount: Buy 4+ PINs for 5% OFF automatically!',
  'JAMB UTME, Mock & Direct Entry e-PINs available now',
];

function EducationScreenContent() {
  const navigation = useNavigation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const guide = useNinSpotlightGuide('@education_spotlight_v1', EDUCATION_TOUR_STEPS);

  const [exam, setExam] = useState('waec');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [fetchingPrices, setFetchingPrices] = useState(true);
  const [tickerIndex, setTickerIndex] = useState(0);

  // JAMB Specific State
  const [profileId, setProfileId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [jambType, setJambType] = useState('utme');
  const [verifyingProfile, setVerifyingProfile] = useState(false);
  const [profileVerified, setProfileVerified] = useState(false);
  const [candidateName, setCandidateName] = useState('');

  // Wallet & Interactivity
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [autoRenew, setAutoRenew] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [prices, setPrices] = useState<ExamPrice[]>([]);

  // Modals (Works cleanly on Web & Mobile)
  const [confirmModal, setConfirmModal] = useState(false);
  const [receiptModal, setReceiptModal] = useState<{ visible: boolean; examName: string; qty: number; amount: number; pinText?: string }>({
    visible: false,
    examName: '',
    qty: 1,
    amount: 0,
  });

  // 3D Flippable Scratch Card Animation
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const cardFlipAnim = useRef(new Animated.Value(0)).current;
  const cardSheen = useRef(new Animated.Value(-160)).current;

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    const t = setTimeout(() => {
      Animated.timing(cardSheen, {
        toValue: 480,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }).start();
    }, 360);
    return () => clearTimeout(t);
  }, [exam, cardSheen]);

  const handleFlipCard = () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const next = !isCardFlipped;
    setIsCardFlipped(next);
    const useNative = Platform.OS !== 'web';
    cardSheen.setValue(-160);
    Animated.parallel([
      Animated.spring(cardFlipAnim, { toValue: next ? 1 : 0, friction: 7, tension: 65, useNativeDriver: useNative }),
      Animated.timing(cardSheen, { toValue: 480, duration: 740, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
    ]).start();
  };

  const cardTilt = cardFlipAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '3.5deg', '0deg'] });
  const cardScale = cardFlipAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.96, 1] });

  useEffect(() => {
    fetchInitialData();
    const interval = setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % TICKERS.length);
    }, 4500);

    const unsubscribe = navigation.addListener('focus', () => {
      fetchInitialData();
    });

    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [navigation]);

  const fetchInitialData = async () => {
    setFetchingPrices(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('balance, phone')
          .eq('id', user.id)
          .single();

        if (data) {
          setWalletBalance(Number(data.balance || 0));
          if (data.phone && !phoneNumber) {
            setPhoneNumber(cleanNigerianDigits(data.phone, 'phone'));
          }
        }
      }

      const livePrices = await api.education.getPrices();
      setPrices(livePrices || []);
    } catch (e) {
      console.error('Failed to load education data', e);
    } finally {
      setFetchingPrices(false);
    }
  };

  const getExamDetails = (id: string) => {
    const staticData = STATIC_EXAMS.find((e) => e.id === id) || STATIC_EXAMS[0];
    const priceData = prices.find((p) => p.id === id || p.id === (id === 'waec' ? 'waecdirect' : id));
    return {
      ...staticData,
      price: priceData?.price || 0,
      currency: priceData?.currency || 'NGN',
      name: priceData?.name || staticData.name,
    };
  };

  const selectedExam = exam ? getExamDetails(exam) : STATIC_EXAMS[0];

  const getUnitPrice = () => {
    if (exam === 'jamb') {
      const jambPkg = prices.find((p) => p.id === jambType);
      return jambPkg ? jambPkg.price : 0;
    }
    return getExamDetails(exam).price || 0;
  };

  const unitPrice = getUnitPrice();
  const baseTotal = unitPrice * quantity;
  const isBulk = quantity >= 4;
  const discount = isBulk ? baseTotal * 0.05 : 0;
  const total = baseTotal - discount;

  const handleOpenConfirm = () => {
    if (!exam) return;
    if (total <= 0) {
      Alert.alert('Price Unavailable', 'Price is still loading or unavailable for this exam. Please try again.');
      return;
    }
    if (walletBalance < total) {
      Alert.alert(
        'Insufficient Balance',
        `Your wallet balance is ₦${walletBalance.toLocaleString()}. Required total is ₦${total.toLocaleString()}.`
      );
      return;
    }
    if (exam === 'jamb') {
      if (!profileId || profileId.length !== 10) {
        Alert.alert('Required', 'Please enter a valid 10-digit Profile ID for JAMB.');
        return;
      }
      if (!phoneNumber || phoneNumber.length !== 11) {
        Alert.alert('Incomplete Phone', `Phone number is incomplete (${phoneNumber?.length || 0}/11 digits).`);
        return;
      }
      const pVal = validateNigerianPhone(phoneNumber);
      if (!pVal.isValid) {
        Alert.alert('Invalid Phone Number', pVal.error || 'Please enter a valid 11-digit Nigerian phone number.');
        return;
      }
      if (!profileVerified) {
        Alert.alert('Verify Profile', 'Please verify the JAMB Profile ID before purchasing.');
        return;
      }
    } else if (phoneNumber && phoneNumber.length !== 11) {
      Alert.alert('Invalid Phone', 'Please enter a valid 11-digit phone number.');
      return;
    }

    setConfirmModal(true);
  };

  const processTransaction = async () => {
    setConfirmModal(false);
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const effectiveExamType = exam === 'jamb' ? jambType : exam;
      const purchasedName = selectedExam.name;
      const purchasedQty = quantity;
      const purchasedAmt = total;

      const result: any = await api.education.purchase(user.id, {
        examType: effectiveExamType,
        quantity,
        amount: total,
        profileId: exam === 'jamb' ? profileId : undefined,
        phone: phoneNumber,
      });

      if (result?.success) {
        try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
        const extractedPin =
          result?.pin ||
          result?.token ||
          result?.data?.pin ||
          result?.data?.token ||
          (Array.isArray(result?.pins) ? result.pins.join('\n') : undefined);

        setReceiptModal({
          visible: true,
          examName: purchasedName,
          qty: purchasedQty,
          amount: purchasedAmt,
          pinText: extractedPin,
        });
        setQuantity(1);
        setProfileId('');
        setProfileVerified(false);
        setCandidateName('');
        fetchInitialData();
      } else {
        Alert.alert('Failed', result?.message || 'Could not purchase PIN.');
      }
    } catch (error: any) {
      console.error(error);
      Alert.alert('Error', error.message || 'An error occurred');
    }
    setLoading(false);
  };

  const jambOptions = prices.filter((p) => ['de', 'utme_mock', 'utme'].includes(p.id));
  const phoneReady = phoneNumber.length === 11;
  const readyToPay = total > 0 && (exam !== 'jamb' || (profileVerified && phoneReady));

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Exam PIN Portal"
        badge="INSTANT PIN"
        icon="school"
        balance={walletBalance}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
        steps={[
          { n: '1', label: 'Board', done: Boolean(exam) },
          { n: '2', label: 'Details', done: phoneReady && (exam !== 'jamb' || profileVerified), active: !phoneReady },
          { n: '3', label: 'Pay PIN', done: false, active: readyToPay },
        ]}
        progressRatio={readyToPay ? 1 : phoneReady ? 0.68 : 0.35}
        progressComplete={readyToPay}
        subBar={
          <View style={s.tickerContainer}>
            <View style={s.tickerDot} />
            <Text style={s.tickerText} numberOfLines={1}>
              {TICKERS[tickerIndex]}
            </Text>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={[
          { padding: 14, paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60 },
          isWeb && windowWidth >= 680 ? { width: '100%', maxWidth: 680, alignSelf: 'center' } : {},
        ]}
      >
        <DynamicBanners placement="education" />

        {/* 🌟 3D FLIPPABLE EXAM SCRATCH CARD 🌟 */}
        <Animated.View
          ref={guide.registerTarget('hero')}
          onLayout={guide.registerLayoutY('hero')}
          collapsable={false}
          style={[{ marginBottom: 14 }, guide.getSpotlightAnimStyle('hero')]}
        >
          <Animated.View style={{ transform: [{ scale: cardScale }, { rotate: cardTilt }] }}>
            <LinearGradient
              colors={isCardFlipped ? ['#050C24', '#0D1F4D', '#183B8C'] : selectedExam.gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.scratchCard3D}
            >
              <View pointerEvents="none" style={s.cardOrbGold} />
              <View pointerEvents="none" style={s.cardTopGlint} />
              <Animated.View
                pointerEvents="none"
                style={[s.cardSheenBeam, { transform: [{ translateX: cardSheen }, { rotate: '22deg' }] }]}
              />

              {!isCardFlipped ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <View style={s.cardLogoWrap}>
                        <Image source={selectedExam.image} style={{ width: 28, height: 28 }} resizeMode="contain" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: '#FDE68A', fontSize: 8.5, fontWeight: '900', letterSpacing: 1 }}>
                          OFFICIAL DIGITAL SCRATCH CARD
                        </Text>
                        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '900', marginTop: 1 }} numberOfLines={1}>
                          {selectedExam.fullName}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity onPress={handleFlipCard} activeOpacity={0.82} style={s.flipBtn}>
                      <Ionicons name="sync" size={11.5} color="#FDE68A" />
                      <Text style={s.flipBtnTxt}>Flip</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Metallic Gold Scratch Foil Strip */}
                  <LinearGradient
                    colors={['rgba(253, 224, 71, 0.25)', 'rgba(245, 166, 35, 0.16)', 'rgba(255, 255, 255, 0.1)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={s.scratchFoilBox}
                  >
                    <View>
                      <Text style={{ color: '#FDE68A', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.8 }}>
                        INSTANT E-PIN & SERIAL
                      </Text>
                      <Text style={s.scratchPinMask}>••••  ••••  ••••</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ color: '#CBD5E1', fontSize: 9.5, fontWeight: '700' }}>Qty: {quantity}x</Text>
                      <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '900' }}>
                        {total > 0 ? `₦${total.toLocaleString()}` : '...'}
                      </Text>
                    </View>
                  </LinearGradient>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="flash" size={12.5} color="#4ADE80" />
                      <Text style={{ color: '#E2E8F0', fontSize: 10.5, fontWeight: '700' }}>
                        Delivered Immediately After Payment
                      </Text>
                    </View>
                    {isBulk && (
                      <View style={{ backgroundColor: '#22C55E', paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8 }}>
                        <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontWeight: '900' }}>5% BULK OFF</Text>
                      </View>
                    )}
                  </View>
                </>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                      <Ionicons name="globe" size={16} color="#F5A623" />
                      <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' }}>
                        How to Use {selectedExam.name} PIN
                      </Text>
                    </View>
                    <TouchableOpacity onPress={handleFlipCard} activeOpacity={0.82} style={s.flipBtn}>
                      <Ionicons name="return-up-back" size={11.5} color="#FDE68A" />
                      <Text style={s.flipBtnTxt}>Front</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={{ color: '#CBD5E1', fontSize: 12, lineHeight: 18, fontWeight: '600', marginBottom: 12 }}>
                    {selectedExam.guide}
                  </Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' }}>
                    <Text style={{ color: '#4ADE80', fontSize: 10.5, fontWeight: '800' }}>100% Authentic Board PIN</Text>
                    <TouchableOpacity
                      onPress={() => Linking.openURL(selectedExam.portal)}
                      activeOpacity={0.85}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F5A623', paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10 }}
                    >
                      <Text style={{ color: '#060D21', fontSize: 11, fontWeight: '900' }}>Open {selectedExam.name} Portal</Text>
                      <Ionicons name="open-outline" size={12} color="#060D21" />
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </LinearGradient>
          </Animated.View>
        </Animated.View>

        {/* 4-COLUMN 3D EXAM BOARD SELECTOR */}
        <Animated.View
          ref={guide.registerTarget('providers')}
          onLayout={guide.registerLayoutY('providers')}
          collapsable={false}
          style={guide.getSpotlightAnimStyle('providers')}
        >
          <View style={s.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: '#0D1B3E', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="school" size={13} color="#F5A623" />
              </View>
              <Text style={s.sectionTitle}>SELECT EXAM BOARD</Text>
            </View>
            {fetchingPrices && <ActivityIndicator size="small" color={T.gold} />}
          </View>

          <View style={s.examGrid}>
            {STATIC_EXAMS.map((e) => {
              const isSelected = exam === e.id;
              const liveData = prices.find((p) => p.id === e.id || p.id === (e.id === 'waec' ? 'waecdirect' : e.id));
              return (
                <TouchableOpacity
                  key={e.id}
                  onPress={() => {
                    try { Haptics.selectionAsync(); } catch {}
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    setExam(e.id);
                    setIsCardFlipped(false);
                  }}
                  style={[s.examCard, isSelected && s.examCardSelected]}
                  activeOpacity={0.82}
                >
                  <View style={s.examImageContainer}>
                    <Image source={e.image} style={s.examImage} resizeMode="contain" />
                  </View>

                  <LinearGradient
                    colors={isSelected ? ['#060F29', '#1D3E8A'] : ['#F1F5F9', '#E2E8F0']}
                    style={s.examCardFooter}
                  >
                    <Text style={[s.examName, isSelected && s.examNameSelected]}>{e.name}</Text>
                    <Text style={[s.examPrice, isSelected && s.examPriceSelected]}>
                      {liveData ? `₦${liveData.price.toLocaleString()}` : '...'}
                    </Text>
                  </LinearGradient>

                  {isSelected && (
                    <View style={[s.checkmarkBubble, { backgroundColor: T.gold }]}>
                      <Ionicons name="checkmark" size={11} color={T.navy} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>

        {/* 3D BEVELED PURCHASE ACTION CARD */}
        {selectedExam && (
          <Animated.View
            ref={guide.registerTarget('form')}
            onLayout={guide.registerLayoutY('form')}
            collapsable={false}
            style={[s.actionBlock, guide.getSpotlightAnimStyle('form')]}
          >
            {exam === 'jamb' ? (
              <View style={s.inputGroup}>
                <Text style={s.label}>SELECT JAMB PACKAGE</Text>
                <View style={{ gap: 8 }}>
                  {jambOptions.length > 0 ? (
                    jambOptions.map((opt) => (
                      <TouchableOpacity
                        key={opt.id}
                        onPress={() => setJambType(opt.id)}
                        style={[s.jambOption, jambType === opt.id && s.jambOptionSelected]}
                      >
                        <Text style={[s.jambOptionText, jambType === opt.id && s.jambOptionTextSelected]}>
                          {opt.name}
                        </Text>
                        <Text style={[s.jambOptionPrice, jambType === opt.id && s.jambOptionTextSelected]}>
                          ₦{opt.price.toLocaleString()}
                        </Text>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <Text style={s.errorText}>Loading JAMB prices...</Text>
                  )}
                </View>
              </View>
            ) : (
              <View style={s.inputGroup}>
                <Text style={s.label}>SELECTED EXAM PIN</Text>
                <View style={s.infoBox}>
                  <Text style={s.infoBoxText}>
                    {selectedExam.name} • ₦{unitPrice.toLocaleString()} / PIN
                  </Text>
                </View>
              </View>
            )}

            {exam === 'jamb' && (
              <View style={s.inputGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Text style={[s.label, { marginBottom: 0 }]}>JAMB PROFILE ID ({profileId.length}/10)</Text>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        const txt = await ExpoClipboard.getStringAsync();
                        const cleaned = String(txt || '').replace(/\D/g, '').slice(0, 10);
                        if (cleaned) {
                          setProfileId(cleaned);
                          setProfileVerified(false);
                          setCandidateName('');
                        }
                      } catch (_) {}
                    }}
                    style={s.pastePill}
                  >
                    <Ionicons name="clipboard-outline" size={11} color="#1D4ED8" />
                    <Text style={s.pastePillTxt}>Paste</Text>
                  </TouchableOpacity>
                </View>
                <View style={s.verifyRowContainer}>
                  <TextInput
                    style={s.input}
                    placeholder="Enter 10-digit Profile ID"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    value={profileId}
                    onChangeText={(text) => {
                      setProfileId(text.replace(/\D/g, '').slice(0, 10));
                      setProfileVerified(false);
                      setCandidateName('');
                    }}
                  />
                  <TouchableOpacity
                    disabled={profileId.length !== 10 || verifyingProfile || profileVerified}
                    onPress={async () => {
                      setVerifyingProfile(true);
                      try {
                        const result = await (api.education as any).verifyProfile(exam, profileId);
                        if (result.isValid) {
                          setProfileVerified(true);
                          setCandidateName(result.customerName || 'Verified Candidate');
                          Alert.alert('Success', `Profile Verified: ${result.customerName || 'Valid ID'}`);
                        } else {
                          Alert.alert('Invalid', result.message || 'Profile ID not found');
                        }
                      } catch {
                        Alert.alert('Error', 'Verification failed');
                      }
                      setVerifyingProfile(false);
                    }}
                    style={[
                      s.verifyBtn,
                      profileVerified ? s.verifyBtnSuccess : s.verifyBtnDefault,
                      profileId.length !== 10 && { opacity: 0.5 },
                    ]}
                  >
                    {verifyingProfile ? (
                      <ActivityIndicator color={T.white} size="small" />
                    ) : profileVerified ? (
                      <Ionicons name="checkmark" size={20} color={T.white} />
                    ) : (
                      <Text style={s.verifyBtnText}>Verify</Text>
                    )}
                  </TouchableOpacity>
                </View>
                {candidateName ? (
                  <View style={s.verifyResultCard}>
                    <View style={s.verifyResultHeader}>
                      <Ionicons name="checkmark-circle" size={18} color="#16a34a" style={{ marginRight: 6 }} />
                      <Text style={s.verifyResultTitle}>Profile Verified Successfully</Text>
                    </View>
                    <View style={s.verifyResultDivider} />
                    <View style={s.verifyResultRow}>
                      <Text style={s.verifyResultLabel}>Candidate Name:</Text>
                      <Text style={s.verifyResultValue}>{candidateName}</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            )}

            {/* SMART PHONE NUMBER INPUT */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[s.label, { marginBottom: 0 }]}>PHONE NUMBER ({phoneNumber.length}/11)</Text>
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const txt = await ExpoClipboard.getStringAsync();
                    const cleaned = cleanNigerianDigits(txt, 'phone');
                    if (cleaned) setPhoneNumber(cleaned);
                  } catch (_) {}
                }}
                style={s.pastePill}
              >
                <Ionicons name="clipboard-outline" size={11} color="#1D4ED8" />
                <Text style={s.pastePillTxt}>Smart Paste</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={[s.input, { marginBottom: 18 }]}
              placeholder="08012345678 or +234..."
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
              value={phoneNumber}
              onChangeText={(t) => setPhoneNumber(cleanNigerianDigits(t, 'phone'))}
            />

            {/* QUANTITY STEPPER */}
            <View style={s.quantityContainer}>
              <Text style={[s.label, { marginBottom: 0 }]}>QUANTITY</Text>
              <View style={s.quantityControls}>
                <TouchableOpacity onPress={() => quantity > 1 && setQuantity((q) => q - 1)} style={s.quantityBtn}>
                  <Ionicons name="remove" size={20} color={T.navy} />
                </TouchableOpacity>
                <Text style={s.quantityText}>{quantity}</Text>
                <TouchableOpacity onPress={() => setQuantity((q) => q + 1)} style={s.quantityBtn}>
                  <Ionicons name="add" size={20} color={T.navy} />
                </TouchableOpacity>
              </View>
            </View>

            {/* GAMIFIED 5% BULK DISCOUNT TRACKER */}
            <View style={s.discountTrackerContainer}>
              <View style={s.discountTrackerHeader}>
                <Ionicons name="gift" size={16} color={isBulk ? '#16a34a' : T.gold} style={{ marginRight: 6 }} />
                <Text style={[s.discountTrackerTitle, isBulk && { color: '#16a34a' }]}>
                  {isBulk ? 'Bulk Discount Active (5% OFF)!' : 'Bulk Discount Progress'}
                </Text>
              </View>
              <View style={s.progressBarBackground}>
                <View
                  style={[
                    s.progressBarFill,
                    {
                      width: `${Math.min((quantity / 4) * 100, 100)}%`,
                      backgroundColor: isBulk ? '#16a34a' : T.gold,
                    },
                  ]}
                />
              </View>
              <Text style={[s.discountTrackerHint, isBulk && { color: '#16a34a', fontWeight: '800' }]}>
                {isBulk
                  ? `You saved ₦${discount.toLocaleString()} on this order!`
                  : `Buy ${4 - quantity} more PIN${4 - quantity > 1 ? 's' : ''} to unlock 5% Bulk Discount!`}
              </Text>
            </View>

            {/* AUTO RENEW TOGGLE */}
            <Text style={s.label}>EARLY BOOKING / AUTO RENEW</Text>
            <TouchableOpacity
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setAutoRenew(!autoRenew);
              }}
              style={[s.autoRenewBtn, autoRenew && s.autoRenewBtnActive]}
            >
              <Text style={[s.autoRenewText, autoRenew && s.autoRenewTextActive]}>
                {autoRenew ? 'Yes, Reserve Early Next Season' : 'No (One-Time Purchase)'}
              </Text>
              <View style={[s.autoRenewToggle, autoRenew && s.autoRenewToggleActive]}>
                <View style={s.autoRenewToggleThumb} />
              </View>
            </TouchableOpacity>

            {/* 3D NAVY & GOLD PAY BUTTON */}
            <TouchableOpacity
              onPress={handleOpenConfirm}
              disabled={loading || total <= 0}
              activeOpacity={0.86}
              style={{
                borderRadius: 16,
                overflow: 'hidden',
                borderBottomWidth: 4,
                borderBottomColor: total <= 0 ? '#94A3B8' : '#F5A623',
                opacity: loading || total <= 0 ? 0.65 : 1,
                marginTop: 6,
              }}
            >
              <LinearGradient
                colors={total <= 0 ? ['#94A3B8', '#64748B'] : ['#060F29', '#0D1B3E', '#1D3E8A']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#F5A623" />
                ) : (
                  <>
                    <Ionicons name="shield-checkmark" size={18} color="#F5A623" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14, letterSpacing: 0.5 }}>
                      PAY NOW • ₦{total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* RESULT-CHECKING GUIDES & PORTALS */}
        <View style={s.guideContainer}>
          <TouchableOpacity
            onPress={() => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setShowGuide(!showGuide);
            }}
            style={s.guideHeader}
            activeOpacity={0.8}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="school" size={18} color={T.navy} />
              <Text style={s.guideHeaderTitle}>Result-Checking Guides & Official Portals</Text>
            </View>
            <Ionicons name={showGuide ? 'chevron-up' : 'chevron-down'} size={16} color={T.textLight} />
          </TouchableOpacity>

          {showGuide && (
            <View style={s.guideContent}>
              {STATIC_EXAMS.map((ex) => (
                <View key={ex.id} style={s.guideItem}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                    <Image source={ex.image} style={{ width: 18, height: 18, marginRight: 6 }} resizeMode="contain" />
                    <Text style={s.guideItemTitle}>{ex.name} Result Check Guide</Text>
                  </View>
                  <Text style={s.guideItemDesc}>{ex.guide}</Text>
                  <TouchableOpacity
                    onPress={() => Linking.openURL(ex.portal)}
                    style={[s.portalButton, { backgroundColor: T.navy }]}
                  >
                    <Text style={s.portalButtonText}>Launch {ex.name} Portal</Text>
                    <Ionicons name="open-outline" size={12} color={T.gold} style={{ marginLeft: 4 }} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 3D CONFIRM PURCHASE MODAL */}
      <Modal visible={confirmModal} transparent animationType="fade" onRequestClose={() => setConfirmModal(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
              <Ionicons name="school" size={24} color="#0D1B3E" />
            </View>
            <Text style={s.modalTitle}>Confirm Exam PIN Order</Text>
            <Text style={s.modalSub}>
              {quantity}x {selectedExam.name} PIN{quantity > 1 ? 's' : ''}
              {isBulk ? ' (5% Bulk Discount Applied)' : ''}
            </Text>

            <View style={s.modalFeeRow}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Total Charge</Text>
              <Text style={{ fontSize: 16, fontWeight: '900', color: '#0D1B3E' }}>₦{total.toLocaleString()}</Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 14 }}>
              <TouchableOpacity
                onPress={() => setConfirmModal(false)}
                style={{ flex: 1, height: 46, borderRadius: 13, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CBD5E1' }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#334155' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={processTransaction}
                style={{ flex: 1.3, height: 46, borderRadius: 13, backgroundColor: '#0D1B3E', borderBottomWidth: 3, borderBottomColor: '#F5A623', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 13, fontWeight: '900', color: '#FDE68A' }}>Confirm & Pay</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 3D SUCCESS E-PIN RECEIPT MODAL */}
      <Modal visible={receiptModal.visible} transparent animationType="fade" onRequestClose={() => setReceiptModal((p) => ({ ...p, visible: false }))}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Ionicons name="checkmark-circle" size={50} color="#10B981" style={{ marginBottom: 8 }} />
            <Text style={s.modalTitle}>Exam PIN Generated!</Text>
            <Text style={s.modalSub}>
              {receiptModal.qty}x {receiptModal.examName} (₦{receiptModal.amount.toLocaleString()})
            </Text>

            {receiptModal.pinText ? (
              <View style={{ width: '100%', backgroundColor: '#F8FAFC', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#CBD5E1', marginTop: 12 }}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B', marginBottom: 4 }}>YOUR EXAM PIN / TOKEN</Text>
                <Text style={{ fontSize: 14, fontWeight: '900', color: '#0D1B3E', letterSpacing: 1 }} selectable>
                  {receiptModal.pinText}
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await ExpoClipboard.setStringAsync(receiptModal.pinText || '');
                    Alert.alert('Copied!', 'Exam PIN copied to clipboard.');
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 10, backgroundColor: '#EFF6FF', paddingVertical: 8, borderRadius: 10 }}
                >
                  <Ionicons name="copy-outline" size={14} color="#1D4ED8" />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#1D4ED8' }}>Copy PIN</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={{ fontSize: 11.5, color: '#64748B', textAlign: 'center', marginTop: 8 }}>
                Your PIN receipt is also saved inside your Transaction History.
              </Text>
            )}

            <TouchableOpacity
              onPress={() => setReceiptModal((p) => ({ ...p, visible: false }))}
              style={{ width: '100%', height: 46, borderRadius: 13, backgroundColor: '#0D1B3E', borderBottomWidth: 3, borderBottomColor: '#F5A623', alignItems: 'center', justifyContent: 'center', marginTop: 16 }}
            >
              <Text style={{ fontSize: 13, fontWeight: '900', color: '#FDE68A' }}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

export default function EducationScreen() {
  return (
    <ErrorBoundary>
      <EducationScreenContent />
    </ErrorBoundary>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: T.bg,
  },
  tickerContainer: {
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  tickerDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: T.gold,
    marginRight: 8,
  },
  tickerText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },

  // 3D Flippable Scratch Card
  scratchCard3D: {
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    borderBottomWidth: 5,
    borderBottomColor: '#D97706',
    shadowColor: '#040A1C',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 8,
  },
  cardOrbGold: {
    position: 'absolute',
    right: -28,
    top: -28,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 14,
    borderColor: 'rgba(245, 166, 35, 0.14)',
  },
  cardTopGlint: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  cardSheenBeam: {
    position: 'absolute',
    top: -45,
    bottom: -45,
    width: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  cardLogoWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#F5A623',
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  flipBtnTxt: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },
  scratchFoilBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.35)',
  },
  scratchPinMask: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: T.navy,
    letterSpacing: 0.6,
  },
  examGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    width: '100%',
  },
  examCard: {
    width: '23.4%',
    padding: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  examCardSelected: {
    borderColor: T.gold,
    shadowColor: T.gold,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 5,
  },
  examImageContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    width: '100%',
  },
  examImage: {
    width: 34,
    height: 34,
  },
  examCardFooter: {
    borderRadius: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginTop: 5,
  },
  examName: {
    fontSize: 9.5,
    fontWeight: '900',
    color: T.navy,
    textAlign: 'center',
  },
  examNameSelected: {
    color: T.white,
  },
  examPrice: {
    fontSize: 9,
    fontWeight: '800',
    color: T.textLight,
    marginTop: 2,
  },
  examPriceSelected: {
    color: T.goldLight,
  },
  checkmarkBubble: {
    position: 'absolute',
    top: -6,
    right: -6,
    borderRadius: 10,
    width: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: T.white,
  },

  actionBlock: {
    backgroundColor: T.white,
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    marginBottom: 16,
  },
  label: {
    color: '#334155',
    fontWeight: '900',
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 9,
  },
  pastePillTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  inputGroup: {
    marginBottom: 16,
  },
  jambOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  jambOptionSelected: {
    backgroundColor: '#FFFBEB',
    borderColor: T.gold,
  },
  jambOptionText: {
    fontWeight: '800',
    color: T.text,
    fontSize: 12.5,
  },
  jambOptionTextSelected: {
    color: T.navy,
  },
  jambOptionPrice: {
    fontWeight: '900',
    color: T.textLight,
    fontSize: 12.5,
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 13,
  },
  infoBoxText: {
    fontWeight: '800',
    color: T.navy,
    fontSize: 13,
  },
  verifyRowContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    fontWeight: '800',
    fontSize: 14,
    color: T.navy,
  },
  verifyBtn: {
    paddingHorizontal: 16,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    height: 48,
  },
  verifyBtnDefault: {
    backgroundColor: T.navy,
  },
  verifyBtnSuccess: {
    backgroundColor: '#16a34a',
  },
  verifyBtnText: {
    color: T.white,
    fontWeight: '800',
    fontSize: 12,
  },
  verifyResultCard: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
  },
  verifyResultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  verifyResultTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#166534',
  },
  verifyResultDivider: {
    height: 1,
    backgroundColor: '#dcfce7',
    marginVertical: 6,
  },
  verifyResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  verifyResultLabel: {
    fontSize: 11,
    color: '#475569',
  },
  verifyResultValue: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1e293b',
  },
  quantityContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  quantityBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.white,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quantityText: {
    width: 44,
    textAlign: 'center',
    fontWeight: '900',
    color: T.navy,
    fontSize: 16,
  },
  discountTrackerContainer: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
  },
  discountTrackerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 7,
  },
  discountTrackerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: T.navy,
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 7,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  discountTrackerHint: {
    fontSize: 10.5,
    fontWeight: '700',
    color: T.textLight,
    textAlign: 'center',
  },
  autoRenewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
  },
  autoRenewBtnActive: {
    backgroundColor: '#FFFBEB',
    borderColor: T.gold,
  },
  autoRenewText: {
    fontWeight: '800',
    fontSize: 12.5,
    color: T.text,
  },
  autoRenewTextActive: {
    color: T.navy,
  },
  autoRenewToggle: {
    width: 40,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: 'center',
    backgroundColor: '#cbd5e1',
    alignItems: 'flex-start',
  },
  autoRenewToggleActive: {
    backgroundColor: T.gold,
    alignItems: 'flex-end',
  },
  autoRenewToggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: T.white,
  },
  guideContainer: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
    borderRadius: 20,
    overflow: 'hidden',
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  guideHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: T.navy,
  },
  guideContent: {
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#F1F5F9',
  },
  guideItem: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 10,
  },
  guideItemTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: T.navy,
  },
  guideItemDesc: {
    fontSize: 11,
    color: T.textLight,
    lineHeight: 15,
    marginTop: 2,
    marginBottom: 8,
  },
  portalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
  },
  portalButtonText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: T.white,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 13, 33, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: '#CBD5E1',
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: '#0D1B3E',
    textAlign: 'center',
  },
  modalSub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  modalFeeRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});
