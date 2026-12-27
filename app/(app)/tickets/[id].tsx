import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Modal,
  Linking,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { decode } from 'base64-arraybuffer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../../services/supabase';
import { useAppSettings, formatWhatsAppPhone } from '../../../hooks/useAppSettings';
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
  coral: '#EF4444',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

type TicketMessage = {
  id: string;
  ticket_id: string;
  sender_id: string;
  message: string;
  created_at: string;
};

const QUICK_RESPONSES = [
  'Payment receipt attached 📄',
  'Checking my bank app now ⏳',
  'Verified and working, thank you! 👍',
  'Please re-check the account 🔍',
];

const CHAT_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'shield-checkmark',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: 'LIVE RESOLUTION',
    title: 'Real-Time Agent Channel',
    desc: 'Messages sync live with our support team. If a wallet adjustment is completed, your updated balance reflects immediately here.',
  },
  {
    key: 'chat',
    icon: 'attach',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'RECEIPTS & RATING',
    title: 'Attach Receipts & Quick Replies',
    desc: 'Tap the paperclip icon to send payment screenshots, use 1-tap Quick Replies, long-press any bubble to copy, or tap Resolve when sorted.',
    finishLabel: 'Start Chatting',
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

export default function UserTicketChatScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && width >= 768;
  const { settings } = useAppSettings();

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [ticketDetails, setTicketDetails] = useState<any>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const scrollViewRef = useRef<ScrollView>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@ticket_chat_spotlight_v1', CHAT_TOUR_STEPS);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const fetchTicketDetails = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.from('tickets').select('*').eq('id', id).single();
    if (data) setTicketDetails(data);
  }, [id]);

  const fetchMessages = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase
      .from('ticket_messages')
      .select('*')
      .eq('ticket_id', id)
      .order('created_at', { ascending: true });
    if (data) {
      setMessages(data as TicketMessage[]);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: false }), 60);
    }
  }, [id]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
        const [, , profRes] = await Promise.all([
          fetchTicketDetails(),
          fetchMessages(),
          supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle(),
        ]);
        if (profRes?.data) setWalletBalance(Number(profRes.data.balance || 0));
      }
      setLoading(false);
    })();

    if (!id) return;

    const msgChannel = supabase
      .channel(`ticket_chat:${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ticket_messages',
          filter: `ticket_id=eq.${id}`,
        },
        (payload) => {
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.new.id)) return prev;
            return [...prev, payload.new as TicketMessage];
          });
          setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
        }
      )
      .subscribe();

    const ticketChannel = supabase
      .channel(`ticket_status:${id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tickets',
          filter: `id=eq.${id}`,
        },
        (payload) => {
          if (payload.new) setTicketDetails(payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(msgChannel);
      supabase.removeChannel(ticketChannel);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [id, fetchTicketDetails, fetchMessages]);

  const sendMessage = async (textOverride?: string) => {
    const textToSend = textOverride || reply.trim();
    if (!textToSend || !userId || !id) return;

    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    setSending(true);
    if (!textOverride) setReply('');

    try {
      const { error } = await supabase.from('ticket_messages').insert({
        ticket_id: id as string,
        sender_id: userId,
        message: textToSend,
      });

      if (error) {
        Alert.alert('Failed to Send', error.message);
      } else {
        fetchMessages();
      }
    } finally {
      setSending(false);
    }
  };

  const handleMarkResolved = async () => {
    const proceed = async () => {
      try {
        await supabase.from('tickets').update({ status: 'resolved' }).eq('id', id);
        await sendMessage('✅ User marked this ticket as Resolved.');
        await fetchTicketDetails();
        setShowRatingModal(true);
      } catch {}
    };

    if (Platform.OS === 'web') {
      await proceed();
      return;
    }

    Alert.alert(
      'Mark Ticket as Resolved',
      'Are you satisfied with the resolution and wish to close this ticket?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Yes, Resolve & Rate', onPress: proceed },
      ]
    );
  };

  const submitRating = async () => {
    try {
      await sendMessage(
        `⭐ Satisfaction Rating: ${rating}/5 Stars.${feedbackComment.trim() ? ` Feedback: "${feedbackComment.trim()}"` : ''}`
      );
      setShowRatingModal(false);
      showToast('Thank you for your feedback! ⭐');
    } catch {}
  };

  const pickImage = async () => {
    if (!userId || !id) return;
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted' && Platform.OS !== 'web') {
        Alert.alert(
          'Permission Required',
          'Please grant access to your photo library to attach receipts or screenshots.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.6,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const base64Data = asset.base64;
        const mimeType = asset.mimeType || 'image/jpeg';

        if (!base64Data) {
          Alert.alert('Notice', 'Unable to read selected image data.');
          return;
        }

        setSending(true);
        const filePath = `tickets/${id}/${Date.now()}.jpg`;

        // 1. Try Supabase Storage Upload
        try {
          const { error: uploadError } = await supabase.storage
            .from('chat_images')
            .upload(filePath, decode(base64Data), {
              contentType: mimeType,
              upsert: true,
            });

          if (!uploadError) {
            const {
              data: { publicUrl },
            } = supabase.storage.from('chat_images').getPublicUrl(filePath);
            await sendMessage(`[IMAGE] ${publicUrl}`);
            return;
          }
        } catch (storageErr) {
          console.warn('Storage upload fallback to Data URI:', storageErr);
        }

        // 2. Reliable Data URI Fallback
        const dataUri = `data:${mimeType};base64,${base64Data}`;
        await sendMessage(`[IMAGE] ${dataUri}`);
      }
    } catch (e: any) {
      Alert.alert('Upload Error', e?.message || 'Failed to attach image');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (text: string) => {
    const ok = await copyStringSafely(text);
    if (ok) showToast('Message copied to clipboard!');
  };

  const escalateToWhatsApp = async () => {
    const shortIdLocal = id ? String(id).split('-')[0].toUpperCase() : '';
    const text = `Hello Abu Mafhal Support, I am following up on Ticket #${shortIdLocal}: ${ticketDetails?.subject || ''}`;
    const rawWa = settings?.support_whatsapp || '2348145853539';
    const cleanWa = formatWhatsAppPhone(rawWa, '2348145853539');
    const webUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(text)}`;
    const nativeUrl = `whatsapp://send?phone=${cleanWa}&text=${encodeURIComponent(text)}`;
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') window.open(webUrl, '_blank');
      } else {
        const canOpen = await Linking.canOpenURL(nativeUrl).catch(() => false);
        await Linking.openURL(canOpen ? nativeUrl : webUrl);
      }
    } catch {
      Linking.openURL(webUrl).catch(() => {});
    }
  };

  const isResolved = ticketDetails?.status === 'resolved';
  const shortId = id ? String(id).split('-')[0].toUpperCase() : '';

  // Clean bottom clearance above floating ModernTabBar on mobile/web-mobile
  const bottomDockClearance = isDesktopWeb
    ? 14
    : Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 14) + 74;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={s.container}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title={`Ticket #${shortId}`}
        badge={
          isResolved
            ? 'RESOLVED'
            : ticketDetails?.status === 'in_progress'
              ? 'AGENT LIVE'
              : 'OPEN CASE'
        }
        badgeColor={
          isResolved
            ? '#4ADE80'
            : ticketDetails?.status === 'in_progress'
              ? '#38BDF8'
              : '#FDE047'
        }
        icon="chatbubble-ellipses"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/tickets' as any))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        subBar={
          <View style={s.headerSubBar}>
            <View style={{ flex: 1 }}>
              <Text style={s.headerSubject} numberOfLines={1}>
                {ticketDetails?.subject || 'Live Support Conversation'}
              </Text>
              <Text style={s.headerMeta} numberOfLines={1}>
                Priority: {(ticketDetails?.priority || 'Normal').toUpperCase()} • Tap refresh for latest
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity
                onPress={fetchMessages}
                activeOpacity={0.8}
                style={s.headerIconPill}
              >
                <Ionicons name="refresh" size={13} color="#FDE047" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={escalateToWhatsApp}
                activeOpacity={0.8}
                style={[s.headerIconPill, { backgroundColor: 'rgba(37, 211, 102, 0.22)', borderColor: '#25D366' }]}
              >
                <Ionicons name="logo-whatsapp" size={14} color="#4ADE80" />
              </TouchableOpacity>

              {!isResolved ? (
                <TouchableOpacity
                  onPress={handleMarkResolved}
                  activeOpacity={0.85}
                  style={s.headerResolvePill}
                >
                  <Ionicons name="checkmark-done" size={13} color={L.navy} />
                  <Text style={s.headerResolveTxt}>Resolve</Text>
                </TouchableOpacity>
              ) : (
                <View style={s.headerClosedBadge}>
                  <Ionicons name="checkmark-circle" size={12} color="#4ADE80" />
                  <Text style={s.headerClosedTxt}>Closed</Text>
                </View>
              )}
            </View>
          </View>
        }
      />

      <View style={[s.chatShell, isDesktopWeb && s.desktopCenter]}>
        {loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator size="small" color={L.goldAmber} />
            <Text style={s.loadingText}>Connecting to live support thread...</Text>
          </View>
        ) : (
          <>
            {/* MESSAGES THREAD */}
            <ScrollView
              ref={scrollViewRef}
              style={s.messagesScroll}
              contentContainerStyle={s.messagesContent}
              showsVerticalScrollIndicator={false}
            >
              {messages.length > 0 ? (
                messages.map((m) => {
                  const isUser = m.sender_id === userId;
                  const isImage = m.message.startsWith('[IMAGE]');
                  const imageUrl = isImage ? m.message.replace('[IMAGE]', '').trim() : null;

                  return (
                    <View key={m.id} style={[s.msgRow, isUser ? s.msgRowUser : s.msgRowAgent]}>
                      {!isUser && (
                        <View style={s.agentAvatar}>
                          <Ionicons name="shield-checkmark" size={13} color={L.goldDk} />
                        </View>
                      )}

                      <View style={[s.msgBubble, isUser ? s.msgBubbleUser : s.msgBubbleAgent]}>
                        {!isUser && (
                          <View style={s.agentHeaderLine}>
                            <Ionicons name="headset" size={10.5} color={L.goldDk} />
                            <Text style={s.agentLabel}>Abu Mafhal Support Agent</Text>
                          </View>
                        )}

                        <TouchableOpacity
                          onLongPress={() => handleCopy(m.message)}
                          onPress={() => isImage && imageUrl && setPreviewImage(imageUrl)}
                          activeOpacity={0.9}
                        >
                          {isImage && imageUrl ? (
                            <View style={s.imageWrap}>
                              <Image source={{ uri: imageUrl }} style={s.msgImage} resizeMode="cover" />
                              <View style={s.zoomOverlay}>
                                <Ionicons name="scan-outline" size={12} color="#FFFFFF" />
                                <Text style={s.zoomText}>Tap to zoom</Text>
                              </View>
                            </View>
                          ) : (
                            <Text style={[s.msgText, isUser ? s.msgTextUser : s.msgTextAgent]}>
                              {m.message}
                            </Text>
                          )}
                        </TouchableOpacity>

                        <View style={s.msgFooter}>
                          <Text
                            style={[
                              s.msgTimeText,
                              isUser && { color: 'rgba(255, 255, 255, 0.68)' },
                            ]}
                          >
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Text>
                          {isUser && (
                            <Ionicons
                              name="checkmark-done"
                              size={12}
                              color="#FDE047"
                              style={{ marginLeft: 4 }}
                            />
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={s.emptyChatCard3D}>
                  <View style={s.emptyChatIconHalo}>
                    <Ionicons name="chatbubbles-outline" size={26} color={L.goldDk} />
                  </View>
                  <Text style={s.emptyChatTitle}>Live Channel Ready</Text>
                  <Text style={s.emptyChatDesc}>
                    Send your message or attach payment screenshots below. Our dedicated specialist will respond right here.
                  </Text>
                </View>
              )}
            </ScrollView>

            {/* COMPOSER & QUICK REPLIES DOCK */}
            <Animated.View
              ref={guide.registerTarget('chat')}
              onLayout={guide.registerLayoutY('chat')}
              style={[
                s.bottomDockWrap,
                { paddingBottom: bottomDockClearance },
                guide.getSpotlightAnimStyle('chat'),
              ]}
            >
              {!isResolved && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.quickChipStrip}
                  style={{ marginBottom: 8 }}
                >
                  {QUICK_RESPONSES.map((chip) => (
                    <TouchableOpacity
                      key={chip}
                      onPress={() => sendMessage(chip)}
                      activeOpacity={0.8}
                      style={s.quickChip3D}
                    >
                      <Text style={s.quickChipText}>{chip}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {isResolved ? (
                <View style={s.resolvedNoticeBar}>
                  <Ionicons name="checkmark-circle" size={16} color={L.emerald} />
                  <Text style={s.resolvedNoticeText}>
                    This support ticket has been resolved and closed.
                  </Text>
                </View>
              ) : (
                <View style={s.composerBar3D}>
                  <TouchableOpacity
                    onPress={pickImage}
                    activeOpacity={0.82}
                    style={s.attachBtn3D}
                  >
                    <Ionicons name="attach" size={18} color={L.navy} />
                  </TouchableOpacity>

                  <TextInput
                    placeholder="Type message to support agent..."
                    placeholderTextColor="#94A3B8"
                    style={s.composerInput}
                    value={reply}
                    onChangeText={setReply}
                    multiline
                    selectionColor={L.goldAmber}
                  />

                  <TouchableOpacity
                    onPress={() => sendMessage()}
                    disabled={sending || !reply.trim()}
                    activeOpacity={0.85}
                    style={[
                      s.sendBtn3D,
                      (sending || !reply.trim()) && s.sendBtnDisabled,
                    ]}
                  >
                    {sending ? (
                      <ActivityIndicator color={L.navy} size="small" />
                    ) : (
                      <Ionicons
                        name="paper-plane"
                        size={15}
                        color={!reply.trim() ? '#94A3B8' : L.navy}
                      />
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </Animated.View>
          </>
        )}
      </View>

      {/* FULLSCREEN IMAGE PREVIEW MODAL */}
      <Modal
        visible={!!previewImage}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={s.imageModalOverlay}>
          <TouchableOpacity
            onPress={() => setPreviewImage(null)}
            style={s.imageModalCloseBtn}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImage && (
            <Image source={{ uri: previewImage }} style={s.imageModalImg} resizeMode="contain" />
          )}
        </View>
      </Modal>

      {/* 3D SATISFACTION RATING MODAL */}
      <Modal
        visible={showRatingModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRatingModal(false)}
      >
        <View style={s.ratingModalOverlay}>
          <View style={s.ratingModalCard3D}>
            <View style={s.ratingIconHalo}>
              <Ionicons name="star" size={24} color={L.goldDk} />
            </View>
            <Text style={s.ratingTitle}>Rate Support Experience</Text>
            <Text style={s.ratingSubtitle}>
              How satisfied are you with our specialist's resolution?
            </Text>

            <View style={s.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity
                  key={star}
                  onPress={() => setRating(star)}
                  activeOpacity={0.75}
                  style={{ padding: 4 }}
                >
                  <Ionicons
                    name={star <= rating ? 'star' : 'star-outline'}
                    size={30}
                    color={star <= rating ? '#F59E0B' : '#CBD5E1'}
                  />
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={s.feedbackInput}
              placeholder="Leave an optional comment..."
              placeholderTextColor="#94A3B8"
              value={feedbackComment}
              onChangeText={setFeedbackComment}
              multiline
            />

            <TouchableOpacity
              onPress={submitRating}
              activeOpacity={0.85}
              style={s.submitRatingCta}
            >
              <Text style={s.submitRatingTxt}>Submit Review</Text>
            </TouchableOpacity>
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
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  chatShell: {
    flex: 1,
  },
  desktopCenter: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },

  // Header subBar
  headerSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  headerSubject: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  headerMeta: {
    color: '#CBD5E1',
    fontSize: 9.5,
    fontWeight: '700',
    marginTop: 1,
  },
  headerIconPill: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerResolvePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4ADE80',
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  headerResolveTxt: {
    color: L.navy,
    fontSize: 10.5,
    fontWeight: '900',
  },
  headerClosedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.45)',
    height: 32,
    paddingHorizontal: 9,
    borderRadius: 10,
  },
  headerClosedTxt: {
    color: '#86EFAC',
    fontSize: 10,
    fontWeight: '900',
  },

  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    color: L.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },

  // Messages
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 18,
  },
  msgRow: {
    flexDirection: 'row',
    marginBottom: 10,
    width: '100%',
  },
  msgRowUser: {
    justifyContent: 'flex-end',
  },
  msgRowAgent: {
    justifyContent: 'flex-start',
  },
  agentAvatar: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginTop: 2,
  },
  msgBubble: {
    maxWidth: '82%',
    borderRadius: 18,
    padding: 12,
  },
  msgBubbleUser: {
    backgroundColor: L.navy,
    borderBottomRightRadius: 4,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.navyMid,
    borderBottomColor: '#050C18',
  },
  msgBubbleAgent: {
    backgroundColor: L.card,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: L.cardBorder,
    borderBottomColor: '#CBD5E1',
  },
  agentHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 5,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  agentLabel: {
    color: L.goldDk,
    fontWeight: '900',
    fontSize: 9.5,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  msgText: {
    fontSize: 13,
    lineHeight: 18.5,
    fontWeight: '500',
  },
  msgTextUser: {
    color: '#FFFFFF',
  },
  msgTextAgent: {
    color: L.textPrimary,
  },
  imageWrap: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  msgImage: {
    width: 196,
    height: 196,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  zoomOverlay: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(10, 22, 40, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  zoomText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  msgFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 5,
  },
  msgTimeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: L.textMuted,
  },
  emptyChatCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 24,
    alignItems: 'center',
    marginTop: 24,
  },
  emptyChatIconHalo: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  emptyChatTitle: {
    color: L.textPrimary,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 4,
  },
  emptyChatDesc: {
    color: L.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },

  // Bottom Dock
  bottomDockWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: L.bg,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  quickChipStrip: {
    gap: 7,
    paddingVertical: 2,
  },
  quickChip3D: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 2.5,
    borderColor: L.cardBorder,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 12,
  },
  quickChipText: {
    color: L.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  resolvedNoticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: L.emeraldBg,
    borderWidth: 1,
    borderColor: L.emeraldBorder,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  resolvedNoticeText: {
    color: L.emeraldDk,
    fontSize: 12,
    fontWeight: '800',
  },
  composerBar3D: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 7,
  },
  attachBtn3D: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 96,
    color: L.textPrimary,
    fontSize: 13,
    fontWeight: '500',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  sendBtn3D: {
    width: 40,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#E2E8F0',
    borderBottomColor: '#CBD5E1',
  },

  // Fullscreen Image Modal
  imageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 14, 27, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  imageModalCloseBtn: {
    position: 'absolute',
    top: 44,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  imageModalImg: {
    width: '100%',
    height: '80%',
  },

  // Rating Modal
  ratingModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 14, 27, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  ratingModalCard3D: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 5,
    borderBottomColor: '#CBD5E1',
    padding: 22,
    alignItems: 'center',
  },
  ratingIconHalo: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: L.goldLight,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  ratingTitle: {
    color: L.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 4,
  },
  ratingSubtitle: {
    color: L.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  feedbackInput: {
    width: '100%',
    minHeight: 72,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderRadius: 14,
    padding: 12,
    color: L.textPrimary,
    fontSize: 12.5,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  submitRatingCta: {
    width: '100%',
    height: 44,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3.5,
    borderBottomColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitRatingTxt: {
    color: L.navy,
    fontSize: 13,
    fontWeight: '900',
  },

  // Toast
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 160,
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
