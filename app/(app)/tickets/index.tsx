import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Modal,
  Alert,
  StyleSheet,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../../services/supabase';
import { sendTicketCreatedEmail } from '../../../services/ticketEmail';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../../components/nin/NinSpotlightGuide';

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
  skyBorder: '#BAE6FD',
  coral: '#EF4444',
  coralBg: '#FFF1F2',
  coralBorder: '#FECDD3',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

type Ticket = {
  id: string;
  subject: string;
  status: string;
  priority: string;
  created_at: string;
  description?: string;
};

const CATEGORIES: Array<{ label: string; value: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { label: 'Wallet & Funding', value: 'Wallet Funding Issue', icon: 'wallet-outline' },
  { label: 'Data & Airtime', value: 'Data or Airtime Delay', icon: 'wifi-outline' },
  { label: 'NEPA & Utility', value: 'Bill Payment Issue', icon: 'flash-outline' },
  { label: 'CAC & Business', value: 'CAC Registration Inquiry', icon: 'briefcase-outline' },
  { label: 'Crypto Trading', value: 'Crypto Trading Issue', icon: 'logo-bitcoin' },
  { label: 'NIN / BVN Slip', value: 'NIN/BVN Inquiry', icon: 'finger-print-outline' },
  { label: 'Dollar Cards', value: 'Dollar Card Issue', icon: 'card-outline' },
  { label: 'General Support', value: 'General Inquiry', icon: 'help-buoy-outline' },
];

const PRIORITIES = [
  { key: 'normal', label: 'Standard', color: '#10B981', bg: '#ECFDF5' },
  { key: 'high', label: 'Urgent', color: '#D97706', bg: '#FEF3C7' },
  { key: 'critical', label: 'Critical', color: '#EF4444', bg: '#FFF1F2' },
];

const TICKETS_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'shield-checkmark',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'DISPUTE PROTECTION',
    title: 'Wallet-Backed Resolution',
    desc: 'Every refund or wallet credit approved through a Support Ticket reflects directly in your balance here with full audit tracking.',
  },
  {
    key: 'pass',
    icon: 'headset',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'TAP TO FLIP',
    title: '3D Ticket SLA & Status Pass',
    desc: 'Filter Open, Active, or Closed cases in one tap, open a brand-new ticket with your transaction ref, or flip the card for instant AI & Voice Care.',
  },
  {
    key: 'list',
    icon: 'chatbubbles',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'LIVE REALTIME CHAT',
    title: 'Track Cases & Live Replies',
    desc: 'Each ticket card shows live progress from Submitted → Assigned → Resolved. Tap any ticket to chat live with an agent or attach payment receipts.',
    finishLabel: 'Open Ticket Desk',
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

export default function UserTicketsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [filter, setFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [subject, setSubject] = useState('');
  const [txnRef, setTxnRef] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(CATEGORIES[0].value);
  const [selectedPriority, setSelectedPriority] = useState('high');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 3D Flippable SLA Pass & Entrance Animations
  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@tickets_hub_spotlight_v1', TICKETS_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const [{ data: ticketRows }, { data: prof }] = await Promise.all([
        supabase
          .from('tickets')
          .select('id, subject, status, priority, created_at, description')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle(),
      ]);

      if (ticketRows) setTickets(ticketRows as Ticket[]);
      if (prof) setWalletBalance(Number(prof.balance || 0));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    const channel = supabase
      .channel('public:tickets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, () => {
        fetchTickets();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchTickets, entranceAnim]);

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

  const handlePasteTxnRef = async () => {
    const pasted = (await readClipboardSafely()).trim();
    if (!pasted) {
      showToast('Clipboard is empty');
      return;
    }
    setTxnRef(pasted.slice(0, 64));
    showToast('Transaction Ref pasted!');
  };

  const handleCreateTicket = async () => {
    const mainTitle = subject.trim() || selectedCategory;
    const finalSubject = txnRef.trim() ? `${mainTitle} (Ref: ${txnRef.trim()})` : mainTitle;

    setIsCreating(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from('tickets')
        .insert({
          user_id: user.id,
          subject: finalSubject,
          status: 'open',
          priority: selectedPriority,
        })
        .select()
        .single();

      if (data && !error) {
        setShowCreateModal(false);
        setSubject('');
        setTxnRef('');

        // Automatic Email Notification
        sendTicketCreatedEmail(data.id, finalSubject, user.email, user.user_metadata?.full_name);

        router.push(`/(app)/tickets/${data.id}` as any);
      } else if (error) {
        Alert.alert('Error', error.message);
      }
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Unable to create ticket.');
    } finally {
      setIsCreating(false);
    }
  };

  const copyTicketId = async (id: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const shortId = id.split('-')[0].toUpperCase();
    const ok = await copyStringSafely(id);
    if (ok) showToast(`Ticket ID #${shortId} copied!`);
  };

  const openCount = tickets.filter((t) => t.status === 'open').length;
  const activeCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;

  const filteredTickets = tickets
    .filter((t) => {
      if (filter === 'all') return true;
      return t.status === filter;
    })
    .filter((t) => {
      if (selectedCategoryFilter === 'All') return true;
      return t.subject.toLowerCase().includes(selectedCategoryFilter.toLowerCase());
    })
    .filter((t) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return t.subject.toLowerCase().includes(q) || t.id.toLowerCase().includes(q);
    });

  return (
    <View style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Support Tickets"
        badge={openCount + activeCount > 0 ? `${openCount + activeCount} ACTIVE` : '3–5 MIN SLA'}
        badgeColor={openCount + activeCount > 0 ? '#FDE047' : '#4ADE80'}
        icon="chatbubbles"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/support'))}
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
                placeholder="Search Ticket ID or issue..."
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
              onPress={() => setShowCreateModal(true)}
              activeOpacity={0.85}
              style={s.headerNewPill}
            >
              <Ionicons name="add-circle" size={14} color={L.navy} />
              <Text style={s.headerNewPillTxt}>New</Text>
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
            onRefresh={fetchTickets}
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
          {/* 1. 3D FLIPPABLE METALLIC TICKET SLA & COMMAND PASS */}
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
                  <View style={s.slaBadge}>
                    <Ionicons name="flash" size={12} color="#FDE047" />
                    <Text style={s.slaBadgeTxt}>AVG REPLY ~3–5 MINS</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Quick Care</Text>
                  </TouchableOpacity>
                </View>

                {/* Interactive 4-Way Live Status Filters */}
                <View style={s.statsStrip}>
                  {[
                    { key: 'all' as const, label: 'ALL', val: tickets.length, color: '#FFFFFF' },
                    { key: 'open' as const, label: 'OPEN', val: openCount, color: '#FCA5A5' },
                    { key: 'in_progress' as const, label: 'ACTIVE', val: activeCount, color: '#7DD3FC' },
                    { key: 'resolved' as const, label: 'CLOSED', val: resolvedCount, color: '#86EFAC' },
                  ].map((st) => {
                    const selected = filter === st.key;
                    return (
                      <TouchableOpacity
                        key={st.key}
                        onPress={() => setFilter(st.key)}
                        activeOpacity={0.82}
                        style={[s.statCell, selected && s.statCellSelected]}
                      >
                        <Text style={[s.statVal, { color: st.color }]}>{st.val}</Text>
                        <Text style={[s.statLbl, selected && { color: '#FDE047' }]}>{st.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  onPress={() => setShowCreateModal(true)}
                  activeOpacity={0.86}
                  style={s.passCreateBtn}
                >
                  <Ionicons name="add-circle" size={17} color={L.navy} />
                  <Text style={s.passCreateTxt}>Open New Support Ticket</Text>
                </TouchableOpacity>
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE: INSTANT SELF-HELP & VOICE ESCALATION */}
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
                  <View style={s.slaBadge}>
                    <Ionicons name="sparkles" size={12} color="#FDE047" />
                    <Text style={s.slaBadgeTxt}>INSTANT RESOLUTION CHANNELS</Text>
                  </View>

                  <TouchableOpacity onPress={toggleFlipPass} activeOpacity={0.82} style={s.flipBtn}>
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={s.flipBtnTxt}>Ticket Stats</Text>
                  </TouchableOpacity>
                </View>

                <Text style={s.backSubtitle}>
                  Need an immediate answer before waiting for an agent? Launch our AI assistant or free HD Voice Care.
                </Text>

                <View style={{ flexDirection: 'row', gap: 9 }}>
                  <TouchableOpacity
                    onPress={() => router.push('/ai-chat' as any)}
                    activeOpacity={0.85}
                    style={s.backGoldBtn}
                  >
                    <Ionicons name="sparkles" size={15} color={L.navy} />
                    <Text style={s.backGoldBtnTxt}>Cortex AI Chat</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push('/(app)/voice-call' as any)}
                    activeOpacity={0.85}
                    style={s.backOutlineBtn}
                  >
                    <Ionicons name="call" size={14} color="#FDE68A" />
                    <Text style={s.backOutlineBtnTxt}>HD Voice Care</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. CATEGORY FILTER CHIPS */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.catStrip}
            style={{ marginBottom: 12 }}
          >
            {['All', 'Wallet', 'Data', 'Airtime', 'Bills', 'CAC', 'Crypto', 'NIN', 'Card'].map((cat) => {
              const isSelected = selectedCategoryFilter === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setSelectedCategoryFilter(cat)}
                  activeOpacity={0.8}
                  style={[s.catChip3D, isSelected && s.catChipActive]}
                >
                  <Text style={[s.catChipTxt, isSelected && s.catChipTxtActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 3. TICKET CASE LIST */}
          <Animated.View
            ref={guide.registerTarget('list')}
            onLayout={guide.registerLayoutY('list')}
            style={guide.getSpotlightAnimStyle('list')}
          >
            {loading && tickets.length === 0 ? (
              <View style={s.loadingBox}>
                <ActivityIndicator size="small" color={L.goldAmber} />
                <Text style={s.loadingText}>Loading your support tickets...</Text>
              </View>
            ) : filteredTickets.length === 0 ? (
              <View style={s.emptyCard3D}>
                <View style={s.emptyIconHalo}>
                  <Ionicons name="chatbubbles-outline" size={28} color={L.goldDk} />
                </View>
                <Text style={s.emptyTitle}>
                  {searchQuery ? 'No Matching Tickets Found' : 'No Support Tickets Yet'}
                </Text>
                <Text style={s.emptyDesc}>
                  {searchQuery
                    ? 'Try another Ticket ID, service keyword, or clear your filter.'
                    : 'Experiencing a transaction delay or need help? Open a ticket to chat live with our dedicated support team.'}
                </Text>
                <TouchableOpacity
                  onPress={() => setShowCreateModal(true)}
                  activeOpacity={0.85}
                  style={s.emptyCta3D}
                >
                  <Ionicons name="chatbubbles" size={15} color={L.navy} />
                  <Text style={s.emptyCtaTxt}>Open New Support Ticket</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredTickets.map((item) => {
                const isOpen = item.status === 'open';
                const isActive = item.status === 'in_progress';
                const isResolved = item.status === 'resolved';
                const statusColor = isOpen ? L.coral : isActive ? L.sky : L.emerald;
                const statusBg = isOpen ? L.coralBg : isActive ? L.skyBg : L.emeraldBg;
                const statusBorder = isOpen ? L.coralBorder : isActive ? L.skyBorder : L.emeraldBorder;
                const statusLabel = isOpen ? 'OPEN' : isActive ? 'AGENT ACTIVE' : 'RESOLVED';
                const shortId = item.id.split('-')[0].toUpperCase();
                const prio = PRIORITIES.find((p) => p.key === item.priority) || PRIORITIES[0];

                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => router.push(`/(app)/tickets/${item.id}` as any)}
                    activeOpacity={0.84}
                    style={s.ticketCard3D}
                  >
                    <View style={s.ticketTopRow}>
                      <View style={s.ticketSubjectRow}>
                        <View style={s.ticketIconTile}>
                          <Ionicons name="chatbubble-ellipses" size={14} color={L.goldDk} />
                        </View>
                        <Text style={s.ticketSubject} numberOfLines={1}>
                          {item.subject}
                        </Text>
                      </View>
                      <Text style={s.ticketDate}>
                        {new Date(item.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </Text>
                    </View>

                    {/* 3-Step Visual Progress Stepper */}
                    <View style={s.stepperStrip}>
                      <View style={s.stepperNode}>
                        <View style={[s.stepperDot, { backgroundColor: L.goldAmber }]} />
                        <Text style={s.stepperLbl}>Submitted</Text>
                      </View>
                      <View
                        style={[
                          s.stepperTrack,
                          { backgroundColor: isActive || isResolved ? L.sky : '#E2E8F0' },
                        ]}
                      />
                      <View style={s.stepperNode}>
                        <View
                          style={[
                            s.stepperDot,
                            { backgroundColor: isActive || isResolved ? L.sky : '#CBD5E1' },
                          ]}
                        />
                        <Text
                          style={[
                            s.stepperLbl,
                            (isActive || isResolved) && { color: L.sky },
                          ]}
                        >
                          Assigned
                        </Text>
                      </View>
                      <View
                        style={[
                          s.stepperTrack,
                          { backgroundColor: isResolved ? L.emerald : '#E2E8F0' },
                        ]}
                      />
                      <View style={s.stepperNode}>
                        <View
                          style={[
                            s.stepperDot,
                            { backgroundColor: isResolved ? L.emerald : '#CBD5E1' },
                          ]}
                        />
                        <Text style={[s.stepperLbl, isResolved && { color: L.emerald }]}>
                          Resolved
                        </Text>
                      </View>
                    </View>

                    <View style={s.ticketBottomRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={[
                            s.statusPill,
                            { backgroundColor: statusBg, borderColor: statusBorder },
                          ]}
                        >
                          <View style={[s.statusDot, { backgroundColor: statusColor }]} />
                          <Text style={[s.statusPillTxt, { color: statusColor }]}>{statusLabel}</Text>
                        </View>

                        <View style={[s.prioPill, { backgroundColor: prio.bg }]}>
                          <Text style={[s.prioPillTxt, { color: prio.color }]}>
                            {prio.label.toUpperCase()}
                          </Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                          onPress={() => copyTicketId(item.id)}
                          activeOpacity={0.75}
                          style={s.copyIdPill}
                        >
                          <Text style={s.copyIdTxt}>#{shortId}</Text>
                          <Ionicons name="copy-outline" size={11} color={L.textMuted} />
                        </TouchableOpacity>
                        <Ionicons name="chevron-forward" size={15} color={L.goldDk} />
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {/* 3D CREATE TICKET MODAL */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard3D}>
            <View style={s.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                <View style={s.modalIconOrb}>
                  <Ionicons name="headset" size={16} color="#FDE047" />
                </View>
                <View>
                  <Text style={s.modalTitle}>Open Support Ticket</Text>
                  <Text style={s.modalSub}>Live human agent response ~3–5 mins</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setShowCreateModal(false)}
                style={s.modalCloseBtn}
              >
                <Ionicons name="close" size={18} color={L.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
              <Text style={s.fieldLabel}>SERVICE CATEGORY</Text>
              <View style={s.catModalGrid}>
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.value;
                  return (
                    <TouchableOpacity
                      key={cat.value}
                      onPress={() => setSelectedCategory(cat.value)}
                      activeOpacity={0.8}
                      style={[s.catModalChip, active && s.catModalChipActive]}
                    >
                      <Ionicons
                        name={cat.icon}
                        size={13}
                        color={active ? '#FDE047' : L.textSecondary}
                      />
                      <Text
                        style={[s.catModalTxt, active && s.catModalTxtActive]}
                        numberOfLines={1}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={s.fieldLabel}>PRIORITY LEVEL</Text>
              <View style={s.priorityRow}>
                {PRIORITIES.map((p) => {
                  const selected = selectedPriority === p.key;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      onPress={() => setSelectedPriority(p.key)}
                      activeOpacity={0.8}
                      style={[
                        s.priorityChip3D,
                        selected && { backgroundColor: p.bg, borderColor: p.color, borderBottomColor: p.color },
                      ]}
                    >
                      <View style={[s.priorityDot, { backgroundColor: p.color }]} />
                      <Text style={[s.priorityTxt, selected && { color: p.color, fontWeight: '900' }]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={s.fieldHeaderRow}>
                <Text style={[s.fieldLabel, { marginBottom: 0 }]}>TRANSACTION REF (OPTIONAL)</Text>
                <TouchableOpacity onPress={handlePasteTxnRef} style={s.pasteRefBtn}>
                  <Ionicons name="clipboard-outline" size={11} color={L.goldDk} />
                  <Text style={s.pasteRefTxt}>Paste Ref</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={s.modalInput}
                placeholder="e.g. TXN-1728392 or PV_10283"
                placeholderTextColor="#94A3B8"
                value={txnRef}
                onChangeText={setTxnRef}
                selectionColor={L.goldAmber}
              />

              <Text style={s.fieldLabel}>SUBJECT / ISSUE SUMMARY</Text>
              <TextInput
                style={[s.modalInput, { height: 48 }]}
                placeholder="Briefly describe what you need help with..."
                placeholderTextColor="#94A3B8"
                value={subject}
                onChangeText={setSubject}
                selectionColor={L.goldAmber}
              />

              <TouchableOpacity
                onPress={handleCreateTicket}
                disabled={isCreating}
                activeOpacity={0.86}
                style={s.submitCta3D}
              >
                {isCreating ? (
                  <ActivityIndicator color={L.navy} size="small" />
                ) : (
                  <>
                    <Ionicons name="paper-plane" size={15} color={L.navy} />
                    <Text style={s.submitCtaTxt}>Connect to Live Support</Text>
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
  headerNewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE047',
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  headerNewPillTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '900',
  },

  // 3D Flippable Pass
  passWrapper: {
    marginBottom: 14,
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
    width: 120,
    height: 120,
    borderRadius: 60,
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
  slaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(253, 224, 71, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  slaBadgeTxt: {
    color: '#FDE047',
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
    gap: 7,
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
    fontSize: 17,
    fontWeight: '900',
  },
  statLbl: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 1,
  },
  passCreateBtn: {
    height: 42,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  passCreateTxt: {
    color: L.navy,
    fontSize: 12.5,
    fontWeight: '900',
  },
  backSubtitle: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
    marginVertical: 8,
  },
  backGoldBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backGoldBtnTxt: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  backOutlineBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backOutlineBtnTxt: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '800',
  },

  // Category Chips
  catStrip: {
    gap: 7,
    paddingVertical: 2,
  },
  catChip3D: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 12,
  },
  catChipActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  catChipTxt: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  catChipTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },

  // Loading & Empty
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    gap: 9,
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
    textAlign: 'center',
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

  // 3D Ticket Card
  ticketCard3D: {
    backgroundColor: L.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 14,
    marginBottom: 11,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  ticketTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  ticketSubjectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  ticketIconTile: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketSubject: {
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '900',
    flex: 1,
  },
  ticketDate: {
    color: L.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  stepperStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  stepperNode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stepperDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stepperLbl: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '800',
  },
  stepperTrack: {
    flex: 1,
    height: 2,
    marginHorizontal: 7,
    borderRadius: 1,
  },
  ticketBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 9,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPillTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  prioPill: {
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  prioPillTxt: {
    fontSize: 9,
    fontWeight: '900',
  },
  copyIdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  copyIdTxt: {
    color: L.textSecondary,
    fontSize: 10,
    fontWeight: '800',
  },

  // Create Ticket Modal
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
    marginBottom: 14,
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
    fontSize: 15,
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
  pasteRefBtn: {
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
  pasteRefTxt: {
    color: L.goldDk,
    fontSize: 10,
    fontWeight: '900',
  },
  catModalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  catModalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: L.cardBorder,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 11,
  },
  catModalChipActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  catModalTxt: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  catModalTxtActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  priorityChip3D: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  priorityDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  priorityTxt: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  modalInput: {
    height: 44,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: L.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 12,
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
    marginTop: 4,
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
