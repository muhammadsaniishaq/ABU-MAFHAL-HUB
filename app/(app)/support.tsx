import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Linking,
  TextInput,
  StyleSheet,
  Platform,
  Animated,
  Alert,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';

import { supabase } from '../../services/supabase';
import { useAppSettings, formatWhatsAppPhone } from '../../hooks/useAppSettings';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

// Flagship Executive Design Tokens
const L = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardBorder: '#CBD5E1',
  navy: '#0D1B3E',
  navyMid: '#19357A',
  gold: '#F5A623',
  goldDk: '#B45309',
  goldAmber: '#D97706',
  goldLight: '#FEF3C7',
  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  emerald: '#059669',
  emeraldBg: '#ECFDF5',
  emeraldBorder: '#A7F3D0',
  sky: '#0284C7',
  skyBg: '#F0F9FF',
  coral: '#DC2626',
};

const SUPPORT_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'search',
    accent: ['#0D1B3E', '#1E3A8A'],
    accentColor: '#F59E0B',
    tag: 'STEP 1 • INSTANT SEARCH & TICKETS',
    title: 'Find Answers or Open Tickets',
    desc: 'Search any question instantly in the top bar, or tap the Tickets pill on the right to view and track your open support chats.',
  },
  {
    key: 'concierge',
    icon: 'headset',
    accent: ['#065F46', '#059669'],
    accentColor: '#10B981',
    tag: 'STEP 2 • 3D VIP CONCIERGE PASS',
    title: 'AI Chat, Voice Care & Flip 3D',
    desc: 'Launch Cortex AI or In-App IVR Voice Care (English & Hausa) in 1 tap. Tap Flip 3D to copy our official support email and helpline.',
  },
  {
    key: 'channels',
    icon: 'logo-whatsapp',
    accent: ['#92400E', '#D97706'],
    accentColor: '#F59E0B',
    tag: 'STEP 3 • 24/7 HUMAN & BOT CHANNELS',
    title: 'WhatsApp Bot, Community & Direct Care',
    desc: 'Buy data via our 24/7 WhatsApp Bot, join our official Telegram/WhatsApp updates, or speak directly with human specialists.',
    finishLabel: 'Explore Helpdesk 🛡️',
  },
];

const FAQS = [
  {
    cat: 'Wallet',
    q: 'How do I fund my wallet?',
    a: "Navigate to the 'Wallet' tab and copy your dedicated virtual account number. Any bank transfer to that account credits your wallet automatically in under 15 seconds.",
  },
  {
    cat: 'Services',
    q: 'What if my airtime or data purchase delays?',
    a: "Data and airtime are delivered instantly. If a network delay occurs, your status updates automatically. You can also tap 'My Tickets' with your transaction reference for priority review.",
  },
  {
    cat: 'Services',
    q: 'How do I print NIN or BVN verification slips?',
    a: "Open NIN or BVN Services from the Dashboard, verify the number, then tap 'Download Official Slip' to export a print-ready high-resolution PDF slip.",
  },
  {
    cat: 'Security',
    q: 'How do I upgrade my KYC limit & unlock Transfers?',
    a: 'Open Profile → KYC Verification to complete your NIN, BVN, and biometric upgrade. Once verified to Tier 3, submit your Transfer Activation in the Transfer Hub.',
  },
  {
    cat: 'Security',
    q: 'Are my card and account details safe?',
    a: 'Yes. All operations use 256-bit encryption, 4-digit Transaction PIN protection, and Device 2FA. We never store full card CVVs or banking passwords on your device.',
  },
];

export default function SupportScreen() {
  const { settings } = useAppSettings();
  const router = useRouter();
  const guide = useNinSpotlightGuide('@support_desk_spotlight_v1', SUPPORT_TOUR_STEPS);

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [faqCat, setFaqCat] = useState<'All' | 'Wallet' | 'Services' | 'Security'>('All');
  const [expandedFAQ, setExpandedFAQ] = useState<number | null>(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // 3D Flippable VIP Concierge Pass State
  const [passFlipped, setPassFlipped] = useState(false);
  const passFlipAnim = useRef(new Animated.Value(0)).current;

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

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase
        .from('profiles')
        .select('balance')
        .eq('id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.balance !== undefined) setWalletBalance(Number(data.balance) || 0);
        });
    });
  }, []);

  const adminPhoneRaw =
    settings.whatsapp_admin_call_phone ||
    (settings as any).WHATSAPP_ADMIN_CALL_PHONE ||
    settings.support_whatsapp ||
    '2348145853539';
  const whatsappNumber = formatWhatsAppPhone(adminPhoneRaw, '2348145853539');
  const emailAddress = settings.support_email || 'admin@abumafhal.com.ng';

  const handleCopy = async (val: string, key: string) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
      } else {
        await Clipboard.setStringAsync(val);
      }
    } catch {
      try { await Clipboard.setStringAsync(val); } catch {}
    }
    if (Platform.OS !== 'web') {
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 2200);
  };

  const handleContact = (
    type:
      | 'whatsapp'
      | 'email'
      | 'phone'
      | 'facebook'
      | 'twitter'
      | 'instagram'
      | 'telegram'
      | 'whatsapp_group'
      | 'whatsapp_channel'
  ) => {
    let url = '';
    switch (type) {
      case 'whatsapp':
        url = `whatsapp://send?phone=${whatsappNumber}&text=Hello%20Abu%20Mafhal%20Support,%20I%20need%20assistance`;
        break;
      case 'whatsapp_group':
        url = settings.support_whatsapp_group || settings.whatsapp_group_link || '';
        break;
      case 'whatsapp_channel':
        url = settings.support_whatsapp_channel || settings.whatsapp_channel_link || '';
        break;
      case 'email':
        url = `mailto:${emailAddress}?subject=Support%20Request%20-%20Abu%20Mafhal%20Hub`;
        break;
      case 'phone':
        url = `tel:+${whatsappNumber}`;
        break;
      case 'facebook':
        url = 'https://facebook.com/abumafhal';
        break;
      case 'twitter':
        url = 'https://twitter.com/abumafhal0';
        break;
      case 'instagram':
        url = 'https://instagram.com/abumafhal';
        break;
      case 'telegram':
        url = 'https://t.me/abumafhal';
        break;
    }
    if (!url) {
      Alert.alert('Coming Soon', 'This official link is being updated. Please use WhatsApp Support or Tickets.');
      return;
    }
    const target =
      url.startsWith('http') || url.startsWith('tel:') || url.startsWith('mailto:') || url.startsWith('whatsapp:')
        ? url
        : `https://${url}`;
    Linking.openURL(target).catch(() => {
      if (type === 'whatsapp') {
        Linking.openURL(`https://wa.me/${whatsappNumber}?text=Hello%20Abu%20Mafhal%20Support`).catch(() => {});
      }
    });
  };

  const filteredFAQs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQS.filter(f => {
      if (faqCat !== 'All' && f.cat !== faqCat) return false;
      if (q && !f.q.toLowerCase().includes(q) && !f.a.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [searchQuery, faqCat]);

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* ── FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER ── */}
      <NinFlagshipHeader
        title="Help & Support"
        badge="24/7 ONLINE"
        badgeColor="#4ADE80"
        icon="headset"
        balance={walletBalance}
        onBack={() => router.back()}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(y) => {
          guide.headerBottomRef.current = y;
        }}
        subBar={
          <View style={s.headerSearchRow}>
            <View style={s.searchBarWrapper}>
              <Ionicons name="search" size={14} color="#FDE68A" />
              <TextInput
                style={s.searchInput}
                placeholder="Search wallet, data, NIN, transfer..."
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
                selectionColor={L.gold}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={15} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/tickets')}
              style={s.headerTicketPill}
              activeOpacity={0.8}
            >
              <Ionicons name="ticket" size={13} color="#FDE68A" />
              <Text style={s.headerTicketTxt}>Tickets</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        style={s.scrollView}
        contentContainerStyle={[s.scrollContent, Platform.OS === 'web' && s.webContainer]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── 3D FLIPPABLE METALLIC VIP CONCIERGE CARE PASS ── */}
        <Animated.View
          ref={guide.registerTarget('concierge')}
          collapsable={false}
          onLayout={guide.registerLayoutY('concierge')}
          style={[s.passOuter, guide.getSpotlightAnimStyle('concierge')]}
        >
          {/* FRONT FACE */}
          <Animated.View
            pointerEvents={passFlipped ? 'none' : 'auto'}
            style={[
              s.passFace,
              {
                opacity: passFrontOpacity,
                transform: [{ perspective: 1100 }, { rotateY: passFrontRotate }],
              },
            ]}
          >
            <LinearGradient
              colors={['#050C1F', '#0F2254', '#1B3880']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.passFrontGrad}
            >
              <View pointerEvents="none" style={s.passOrbTopRight} />
              <View pointerEvents="none" style={s.passOrbBottomLeft} />

              <View style={s.passTopRow}>
                <View style={s.livePill}>
                  <View style={s.liveDot} />
                  <Text style={s.livePillTxt}>ALL SYSTEMS OPERATIONAL • 99.9%</Text>
                </View>
                <TouchableOpacity onPress={handleTogglePassFlip} style={s.passFlipChip} activeOpacity={0.8}>
                  <Ionicons name="sync" size={11} color="#FDE68A" />
                  <Text style={s.passFlipTxt}>Contacts 3D</Text>
                </TouchableOpacity>
              </View>

              <View>
                <Text style={s.passMainTitle}>24/7 VIP Concierge Care</Text>
                <Text style={s.passMainSub}>Instant AI resolution or direct In-App Voice Care (EN / Hausa)</Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 9 }}>
                <TouchableOpacity
                  onPress={() => router.push('/ai-chat')}
                  style={s.conciergePrimaryBtn}
                  activeOpacity={0.85}
                >
                  <Ionicons name="sparkles" size={14} color="#0D1B3E" />
                  <Text style={s.conciergePrimaryTxt}>Chat Cortex AI</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => router.push('/(app)/voice-call' as any)}
                  style={s.conciergeVoiceBtn}
                  activeOpacity={0.85}
                >
                  <Ionicons name="call" size={14} color="#4ADE80" />
                  <Text style={s.conciergeVoiceTxt}>Voice IVR Care</Text>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </Animated.View>

          {/* BACK FACE: DIRECT ESCALATION CREDENTIALS */}
          <Animated.View
            pointerEvents={passFlipped ? 'auto' : 'none'}
            style={[
              s.passFace,
              s.passFaceBack,
              {
                opacity: passBackOpacity,
                transform: [{ perspective: 1100 }, { rotateY: passBackRotate }],
              },
            ]}
          >
            <LinearGradient
              colors={['#061A2C', '#0A2E47', '#064E3B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.passBackGrad}
            >
              <View style={s.passTopRow}>
                <Text style={[s.livePillTxt, { color: '#A7F3D0' }]}>OFFICIAL ESCALATION DESK</Text>
                <TouchableOpacity onPress={handleTogglePassFlip} style={s.passFlipChip} activeOpacity={0.8}>
                  <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                  <Text style={[s.passFlipTxt, { color: '#A7F3D0' }]}>Return</Text>
                </TouchableOpacity>
              </View>

              <View style={{ gap: 7 }}>
                <TouchableOpacity
                  onPress={() => handleCopy(emailAddress, 'email')}
                  style={s.backCopyRow}
                  activeOpacity={0.8}
                >
                  <Ionicons name="mail" size={14} color="#FDE68A" />
                  <Text style={s.backCopyVal} numberOfLines={1}>{emailAddress}</Text>
                  <Text style={s.backCopyBadge}>{copiedKey === 'email' ? 'Copied ✓' : 'Copy'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleCopy(`+${whatsappNumber}`, 'phone')}
                  style={s.backCopyRow}
                  activeOpacity={0.8}
                >
                  <Ionicons name="call" size={14} color="#4ADE80" />
                  <Text style={s.backCopyVal}>+{whatsappNumber}</Text>
                  <Text style={s.backCopyBadge}>{copiedKey === 'phone' ? 'Copied ✓' : 'Copy'}</Text>
                </TouchableOpacity>
              </View>

              <Text style={{ color: '#A7F3D0', fontSize: 10, fontWeight: '800' }}>
                ⚡ Avg Response: &lt; 2 mins • Priority Human &amp; AI Support
              </Text>
            </LinearGradient>
          </Animated.View>
        </Animated.View>

        {/* ── CHANNELS & COMMUNITY HUB (SPOTLIGHT TARGET: channels) ── */}
        <Animated.View
          ref={guide.registerTarget('channels')}
          collapsable={false}
          onLayout={guide.registerLayoutY('channels')}
          style={guide.getSpotlightAnimStyle('channels')}
        >
          {/* 24/7 WHATSAPP VTU BOT 3D CARD */}
          <TouchableOpacity
            onPress={() => {
              const rawBotNum =
                settings.whatsapp_bot_number ||
                (settings as any).WHATSAPP_BOT_NUMBER ||
                (settings as any).WHATSAPP_NUMBER ||
                '2349065645747';
              const botNum = formatWhatsAppPhone(rawBotNum, '2349065645747');
              const target = `whatsapp://send?phone=${botNum}&text=Hi`;
              Linking.openURL(target).catch(() => {
                Linking.openURL(`https://wa.me/${botNum}?text=Hi`).catch(() => {});
              });
            }}
            activeOpacity={0.88}
            style={{ marginBottom: 12 }}
          >
            <LinearGradient
              colors={['#064E3B', '#065F46', '#047857']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.waBotCard3D}
            >
              <View style={{ flex: 1, marginRight: 10 }}>
                <View style={s.waBotPill}>
                  <Ionicons name="logo-whatsapp" size={11} color="#4ADE80" />
                  <Text style={s.waBotPillTxt}>WHATSAPP BOT • 24/7 AUTO</Text>
                </View>
                <Text style={s.waBotTitle}>Siyan Data a WhatsApp</Text>
                <Text style={s.waBotSub}>
                  Siya data, katin kira, kuma duba balance kai tsaye a WhatsApp chat.
                </Text>
              </View>
              <View style={s.waBotIconPod}>
                <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* 3D 2x2 ACTION GRID: TICKETS, TELEGRAM, WHATSAPP GROUP & CHANNEL */}
          <View style={s.twoGridRow}>
            <TouchableOpacity style={s.gridCard3D} onPress={() => router.push('/(app)/tickets')} activeOpacity={0.78}>
              <View style={s.gridTopRow}>
                <View style={[s.gridIconPod, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
                  <Ionicons name="ticket" size={17} color={L.coral} />
                </View>
                <View style={s.liveMiniBadge}>
                  <Text style={s.liveMiniBadgeTxt}>LIVE</Text>
                </View>
              </View>
              <Text style={s.gridCardTitle}>My Support Tickets</Text>
              <Text style={s.gridCardSub}>Open chats &amp; track resolution</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.gridCard3D} onPress={() => handleContact('telegram')} activeOpacity={0.78}>
              <View style={s.gridTopRow}>
                <View style={[s.gridIconPod, { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }]}>
                  <Ionicons name="paper-plane" size={17} color={L.sky} />
                </View>
                <Ionicons name="open-outline" size={13} color="#94A3B8" />
              </View>
              <Text style={s.gridCardTitle}>Telegram Hub</Text>
              <Text style={s.gridCardSub}>Official user community</Text>
            </TouchableOpacity>
          </View>

          <View style={s.twoGridRow}>
            <TouchableOpacity style={s.gridCard3D} onPress={() => handleContact('whatsapp_group')} activeOpacity={0.78}>
              <View style={s.gridTopRow}>
                <View style={[s.gridIconPod, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                  <Ionicons name="people" size={17} color="#0D9488" />
                </View>
                <View style={[s.liveMiniBadge, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                  <Text style={[s.liveMiniBadgeTxt, { color: '#0D9488' }]}>GROUP</Text>
                </View>
              </View>
              <Text style={s.gridCardTitle}>WhatsApp Group</Text>
              <Text style={s.gridCardSub}>Live customer discussions</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.gridCard3D} onPress={() => handleContact('whatsapp_channel')} activeOpacity={0.78}>
              <View style={s.gridTopRow}>
                <View style={[s.gridIconPod, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
                  <Ionicons name="megaphone" size={17} color="#16A34A" />
                </View>
                <View style={[s.liveMiniBadge, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
                  <Text style={[s.liveMiniBadgeTxt, { color: '#16A34A' }]}>NEWS</Text>
                </View>
              </View>
              <Text style={s.gridCardTitle}>WhatsApp Channel</Text>
              <Text style={s.gridCardSub}>Promos &amp; rate updates</Text>
            </TouchableOpacity>
          </View>

          {/* DIRECT HUMAN SPECIALISTS 3D DOCK */}
          <View style={s.sectionBox}>
            <View style={s.sectionHeaderRow}>
              <Text style={s.sectionHeading}>Direct Human Specialists</Text>
              <View style={s.humanBadge}>
                <Text style={s.humanBadgeText}>PRIORITY DESK</Text>
              </View>
            </View>

            <View style={s.channelsCard3D}>
              <TouchableOpacity style={s.channelBtn} onPress={() => handleContact('whatsapp')} activeOpacity={0.75}>
                <View style={[s.channelIconBox, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                  <Ionicons name="logo-whatsapp" size={19} color="#16A34A" />
                </View>
                <Text style={s.channelBtnText}>WhatsApp</Text>
                <Text style={s.channelSubText}>Instant Chat</Text>
              </TouchableOpacity>

              <View style={s.channelDivider} />

              <TouchableOpacity style={s.channelBtn} onPress={() => handleContact('email')} activeOpacity={0.75}>
                <View style={[s.channelIconBox, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                  <Ionicons name="mail" size={19} color={L.goldAmber} />
                </View>
                <Text style={s.channelBtnText}>Email Desk</Text>
                <Text style={s.channelSubText}>Official Mail</Text>
              </TouchableOpacity>

              <View style={s.channelDivider} />

              <TouchableOpacity style={s.channelBtn} onPress={() => handleContact('phone')} activeOpacity={0.75}>
                <View style={[s.channelIconBox, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                  <Ionicons name="call" size={19} color="#2563EB" />
                </View>
                <Text style={s.channelBtnText}>Helpline</Text>
                <Text style={s.channelSubText}>Direct Line</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>

        {/* ── SEARCHABLE 3D FAQ ACCORDION ── */}
        <View style={s.sectionBox}>
          <View style={s.sectionHeaderRow}>
            <Text style={s.sectionHeading}>Frequently Asked Questions</Text>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.faqCatRow}>
            {(['All', 'Wallet', 'Services', 'Security'] as const).map(cat => {
              const active = faqCat === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setFaqCat(cat)}
                  style={[s.faqCatPill, active && s.faqCatPillActive]}
                  activeOpacity={0.8}
                >
                  <Text style={[s.faqCatTxt, active && s.faqCatTxtActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={s.faqContainer3D}>
            {filteredFAQs.length === 0 ? (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <Text style={{ color: L.navy, fontWeight: '800', fontSize: 13 }}>No FAQ matched "{searchQuery}"</Text>
                <TouchableOpacity
                  onPress={() => router.push('/ai-chat')}
                  style={{ marginTop: 10, backgroundColor: L.navy, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 11 }}
                >
                  <Text style={{ color: '#FDE68A', fontSize: 11.5, fontWeight: '900' }}>Ask Cortex AI Instead →</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredFAQs.map((faq, index) => {
                const isExpanded = expandedFAQ === index;
                return (
                  <TouchableOpacity
                    key={faq.q}
                    onPress={() => setExpandedFAQ(isExpanded ? null : index)}
                    style={[s.faqItem, index !== filteredFAQs.length - 1 && s.faqItemBorder]}
                    activeOpacity={0.78}
                  >
                    <View style={s.faqHeaderRow}>
                      <View style={s.faqQBadge}>
                        <Text style={s.faqQText}>Q</Text>
                      </View>
                      <Text style={s.faqQuestion}>{faq.q}</Text>
                      <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color="#64748B" />
                    </View>
                    {isExpanded && (
                      <View style={s.faqAnswerWrap}>
                        <Text style={s.faqAnswer}>{faq.a}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </View>

        {/* ── OFFICIAL SOCIAL CHANNELS ── */}
        <View style={s.socialSection}>
          <Text style={s.socialTitle}>CONNECT WITH ABU MAFHAL HUB</Text>
          <View style={s.socialRow}>
            <TouchableOpacity onPress={() => handleContact('facebook')} style={[s.socialCircle, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
              <Ionicons name="logo-facebook" size={17} color="#1877F2" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleContact('twitter')} style={[s.socialCircle, { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }]}>
              <Ionicons name="logo-twitter" size={17} color="#1D9BF0" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleContact('instagram')} style={[s.socialCircle, { backgroundColor: '#FDF2F8', borderColor: '#FBCFE8' }]}>
              <Ionicons name="logo-instagram" size={17} color="#E1306C" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleContact('telegram')} style={[s.socialCircle, { backgroundColor: '#ECFEFF', borderColor: '#A5F3FC' }]}>
              <Ionicons name="paper-plane" size={16} color="#0891B2" />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* ── LUMINOUS 3D FROSTED LIGHT-GLASS SPOTLIGHT GUIDE ── */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  headerSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBarWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderRadius: 12,
    paddingHorizontal: 11,
    height: 38,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    marginLeft: 7,
    fontWeight: '600',
  },
  headerTicketPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 166, 35, 0.18)',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(245, 166, 35, 0.45)',
  },
  headerTicketTxt: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '900',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 120,
  },
  webContainer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
  },

  // 3D Flippable VIP Concierge Pass
  passOuter: {
    height: 174,
    marginBottom: 12,
    position: 'relative',
  },
  passFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backfaceVisibility: 'hidden',
  },
  passFaceBack: {
    zIndex: 2,
  },
  passFrontGrad: {
    flex: 1,
    borderRadius: 22,
    padding: 15,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: 'rgba(245, 166, 35, 0.55)',
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#050C1F',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 7,
  },
  passBackGrad: {
    flex: 1,
    borderRadius: 22,
    padding: 15,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: 'rgba(52, 211, 153, 0.52)',
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#061A2C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 7,
  },
  passOrbTopRight: {
    position: 'absolute',
    right: -28,
    top: -28,
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 12,
    borderColor: 'rgba(245, 166, 35, 0.14)',
  },
  passOrbBottomLeft: {
    position: 'absolute',
    left: -26,
    bottom: -30,
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
  },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4ADE80',
  },
  livePillTxt: {
    color: '#A7F3D0',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  passFlipChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 166, 35, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.45)',
  },
  passFlipTxt: {
    color: '#FDE68A',
    fontSize: 9.5,
    fontWeight: '900',
  },
  passMainTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  passMainSub: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  conciergePrimaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: L.gold,
    borderBottomWidth: 3,
    borderBottomColor: L.goldDk,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  conciergePrimaryTxt: {
    color: '#0D1B3E',
    fontSize: 12,
    fontWeight: '900',
  },
  conciergeVoiceBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: 'rgba(74, 222, 128, 0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  conciergeVoiceTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  backCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  backCopyVal: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  backCopyBadge: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '900',
  },

  // WhatsApp VTU Bot 3D Card
  waBotCard3D: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderRadius: 20,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: 'rgba(52, 211, 153, 0.55)',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  waBotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: 'rgba(37, 211, 102, 0.20)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.45)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    marginBottom: 5,
  },
  waBotPillTxt: {
    color: '#6EE7B7',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  waBotTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  waBotSub: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    lineHeight: 15,
  },
  waBotIconPod: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: '#25D366',
    borderBottomWidth: 3,
    borderBottomColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 2x2 3D Grid Cards
  twoGridRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  gridCard3D: {
    flex: 1,
    backgroundColor: L.card,
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: L.cardBorder,
    shadowColor: L.navy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  gridTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  gridIconPod: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    borderBottomWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveMiniBadge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  liveMiniBadgeTxt: {
    color: L.coral,
    fontSize: 8.5,
    fontWeight: '900',
  },
  gridCardTitle: {
    color: L.navy,
    fontWeight: '900',
    fontSize: 12.5,
  },
  gridCardSub: {
    color: L.textMuted,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },

  // Direct Human Channels
  sectionBox: {
    marginTop: 4,
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionHeading: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  humanBadge: {
    backgroundColor: L.goldLight,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  humanBadgeText: {
    color: L.goldDk,
    fontSize: 8.5,
    fontWeight: '900',
  },
  channelsCard3D: {
    flexDirection: 'row',
    backgroundColor: L.card,
    borderRadius: 20,
    paddingVertical: 12,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: L.cardBorder,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  channelBtn: {
    flex: 1,
    alignItems: 'center',
  },
  channelIconBox: {
    width: 42,
    height: 42,
    borderRadius: 15,
    borderWidth: 1,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  channelBtnText: {
    color: L.navy,
    fontWeight: '900',
    fontSize: 11.5,
  },
  channelSubText: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '600',
    marginTop: 1,
  },
  channelDivider: {
    width: 1,
    height: 36,
    backgroundColor: '#E2E8F0',
  },

  // FAQs
  faqCatRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 10,
  },
  faqCatPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 11,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
  },
  faqCatPillActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.gold,
  },
  faqCatTxt: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  faqCatTxtActive: {
    color: '#FDE68A',
    fontWeight: '900',
  },
  faqContainer3D: {
    backgroundColor: L.card,
    borderRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderColor: L.cardBorder,
    overflow: 'hidden',
  },
  faqItem: {
    padding: 13,
  },
  faqItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  faqHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  faqQBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: L.goldLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  faqQText: {
    color: L.goldDk,
    fontWeight: '900',
    fontSize: 11,
  },
  faqQuestion: {
    color: L.navy,
    fontWeight: '800',
    fontSize: 12.5,
    flex: 1,
    marginRight: 8,
  },
  faqAnswerWrap: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingLeft: 33,
  },
  faqAnswer: {
    color: L.textSecondary,
    fontSize: 11.5,
    lineHeight: 17,
    fontWeight: '500',
  },

  // Social Channels
  socialSection: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  socialTitle: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginBottom: 10,
  },
  socialRow: {
    flexDirection: 'row',
    gap: 12,
  },
  socialCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderBottomWidth: 3,
  },
});
