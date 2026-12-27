import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    TextInput,
    KeyboardAvoidingView,
    Platform,
    Modal,
    Animated,
    StyleSheet,
    RefreshControl,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';

import { supabase } from '../../services/supabase';
import ReceiptExportModal from '../../components/ReceiptExportModal';
import { ReceiptData } from '../../services/receiptGenerator';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
    useNinSpotlightGuide,
    NinSpotlightGuideOverlay,
    NinTourStep,
    cleanNigerianDigits,
} from '../../components/nin/NinSpotlightGuide';

// Theme Tokens
const C = {
    bg: '#F8FAFC',
    card: '#FFFFFF',
    border: '#CBD5E1',
    navy: '#0D1B3E',
    navyMid: '#19357A',
    gold: '#F5A623',
    goldDk: '#B45309',
    goldBg: '#FFFBEB',
    emerald: '#059669',
    emeraldBg: '#ECFDF5',
    emeraldBorder: '#A7F3D0',
    blue: '#2563EB',
    blueBg: '#EFF6FF',
    purple: '#7C3AED',
    purpleBg: '#F5F3FF',
    rose: '#DC2626',
    roseBg: '#FEF2F2',
    textMain: '#0F172A',
    textSub: '#475569',
    textMuted: '#64748B',
};

const QUICK_TEMPLATES: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    bg: string;
    text: string;
}[] = [
    {
        key: 'Promo',
        icon: 'pricetag',
        color: '#D97706',
        bg: '#FFFBEB',
        text: 'Special Offer! Get {discount}% off your next purchase at our store. Valid until {date}. Visit us today!',
    },
    {
        key: 'Wedding',
        icon: 'heart',
        color: '#DB2777',
        bg: '#FDF2F8',
        text: 'We cordially invite you to the wedding ceremony of our beloved family member. Date: {date}, Venue: {venue}. Your presence will honor us!',
    },
    {
        key: 'Meeting',
        icon: 'calendar',
        color: '#2563EB',
        bg: '#EFF6FF',
        text: 'Reminder: Our scheduled meeting holds on {date} at {time}. Venue: {venue}. Please be punctual.',
    },
    {
        key: 'Greeting',
        icon: 'sparkles',
        color: '#059669',
        bg: '#ECFDF5',
        text: 'Wishing you a very happy and prosperous {holiday}! May this season bring you joy, success, and peace.',
    },
    {
        key: 'Alert',
        icon: 'notifications',
        color: '#7C3AED',
        bg: '#F5F3FF',
        text: 'Important Notice: Dear customer, please be informed of our updated service hours starting {date}. Thank you for your patronage.',
    },
];

const AI_QUICK_PROMPTS = [
    'Promo for cheap MTN & Airtel data bundles',
    'Wedding invitation for Saturday at 10am',
    'Shop discount sale 20% off this weekend',
    'Barka da Sallah greeting to customers',
];

const BULK_SMS_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#0D1B3E', '#1E3A8A'],
        accentColor: '#F59E0B',
        tag: 'STEP 1 • WALLET & 3-STEP TRACKER',
        title: 'Live Wallet & Campaign Tracker',
        desc: 'Your balance syncs automatically and the 3-step tracker updates as you fill your Sender ID, Recipients, and SMS Message.',
    },
    {
        key: 'campaignPass',
        icon: 'chatbubbles',
        accent: ['#065F46', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 2 • 3D LIVE SMS PREVIEW PASS',
        title: 'Live Message Preview & Rates',
        desc: 'See exactly how your SMS will appear on recipients’ phones on the front. Tap Flip 3D to check per-page pricing and DND delivery rules.',
    },
    {
        key: 'composer',
        icon: 'sparkles',
        accent: ['#4C1D95', '#7C3AED'],
        accentColor: '#8B5CF6',
        tag: 'STEP 3 • SMART PASTE, CSV & AI WRITE',
        title: 'Paste Numbers, Import CSV or AI Write',
        desc: 'Paste numbers in 1 tap (auto-cleans +234 & duplicates), import a CSV list, or tap AI Write to generate persuasive marketing copy in seconds.',
        finishLabel: 'Launch SMS Studio 🚀',
    },
];

// Extracts & normalizes Nigerian phone numbers from any pasted text or CSV content
const extractCleanedNumbers = (raw: string): string[] => {
    const tokens = String(raw || '')
        .split(/[\n\r,;]+/)
        .map(t => t.trim())
        .filter(Boolean);

    const out: string[] = [];
    for (const tok of tokens) {
        const cleaned = cleanNigerianDigits(tok, 'phone');
        if (cleaned.length >= 10) {
            out.push(cleaned);
            continue;
        }
        // Fallback: scan embedded numbers separated by spaces
        const matches = tok.match(/(?:\+?234|0)?[789]\d{9}/g);
        if (matches) {
            for (const m of matches) {
                const c = cleanNigerianDigits(m, 'phone');
                if (c.length >= 10) out.push(c);
            }
        }
    }
    return Array.from(new Set(out));
};

export default function UserBulkSMS() {
    const router = useRouter();
    const guide = useNinSpotlightGuide('@bulk_sms_spotlight_v1', BULK_SMS_TOUR_STEPS);

    const [loading, setLoading] = useState(false);
    const [initializing, setInitializing] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    // User & Pricing State
    const [userBalance, setUserBalance] = useState(0);
    const [userId, setUserId] = useState('');
    const [pricePerPage, setPricePerPage] = useState(10);

    // Tabs & History
    const [activeTab, setActiveTab] = useState<'Send' | 'Templates' | 'History'>('Send');
    const [history, setHistory] = useState<any[]>([]);

    // Form State
    const [senderId, setSenderId] = useState('SMS_ALERT');
    const [message, setMessage] = useState('');
    const [recipients, setRecipients] = useState('');

    // Feedback Banner & Modals
    const [toastBanner, setToastBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
    const [confirmModalVisible, setConfirmModalVisible] = useState(false);
    const [successModalVisible, setSuccessModalVisible] = useState(false);
    const [lastCampaign, setLastCampaign] = useState<{
        reference: string;
        senderId: string;
        recipientCount: number;
        pageCount: number;
        totalCost: number;
        date: Date;
    } | null>(null);
    const [exportModalVisible, setExportModalVisible] = useState(false);
    const [exportReceiptData, setExportReceiptData] = useState<ReceiptData | null>(null);

    // AI State
    const [showAIModal, setShowAIModal] = useState(false);
    const [aiPrompt, setAiPrompt] = useState('');
    const [aiLoading, setAiLoading] = useState(false);

    // 3D Flippable Campaign Studio Pass State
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

    const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
        setToastBanner({ type, text });
        if (Platform.OS !== 'web') {
            try {
                Haptics.notificationAsync(
                    type === 'error'
                        ? Haptics.NotificationFeedbackType.Error
                        : Haptics.NotificationFeedbackType.Success
                );
            } catch {}
        }
        setTimeout(() => {
            setToastBanner(prev => (prev?.text === text ? null : prev));
        }, 3500);
    }, []);

    useEffect(() => {
        loadInitialData();
    }, []);

    const loadInitialData = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Not authenticated');
            setUserId(user.id);

            const [profileRes, settingsRes] = await Promise.all([
                supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle(),
                supabase.from('app_settings').select('value').eq('key', 'user_bulk_sms_price').maybeSingle(),
            ]);

            if (profileRes.data) {
                setUserBalance(Number(profileRes.data.balance || 0));
            }
            if (settingsRes.data?.value) {
                setPricePerPage(Number(settingsRes.data.value) || 10);
            } else {
                setPricePerPage(10);
            }
        } catch (e: any) {
            console.error('Bulk SMS init error:', e.message);
        } finally {
            setInitializing(false);
            setRefreshing(false);
        }
    };

    const fetchHistory = async () => {
        if (!userId) return;
        setLoading(true);
        try {
            const { data } = await supabase
                .from('transactions')
                .select('id, description, amount, status, reference, created_at')
                .eq('user_id', userId)
                .eq('type', 'payment')
                .like('description', '%Bulk SMS%')
                .order('created_at', { ascending: false })
                .limit(25);
            if (data) setHistory(data);
        } catch (_) {}
        finally {
            setLoading(false);
        }
    };

    const handleTabChange = (tab: 'Send' | 'Templates' | 'History') => {
        if (Platform.OS !== 'web') {
            try { Haptics.selectionAsync(); } catch {}
        }
        setActiveTab(tab);
        if (tab === 'History') fetchHistory();
    };

    const applyTemplate = (text: string) => {
        setMessage(text);
        handleTabChange('Send');
        showToast('info', 'Template applied to composer ✓');
    };

    // Smart 1-Tap Clipboard Paste with +234 & duplicate cleanup
    const handleSmartPasteNumbers = async () => {
        try {
            let raw = '';
            if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
                raw = await navigator.clipboard.readText();
            } else {
                raw = await Clipboard.getStringAsync();
            }
            const cleaned = extractCleanedNumbers(raw);
            if (cleaned.length === 0) {
                showToast('error', 'No valid phone numbers found in clipboard.');
                return;
            }
            const existing = extractCleanedNumbers(recipients);
            const merged = Array.from(new Set([...existing, ...cleaned]));
            setRecipients(merged.join(', '));
            showToast('success', `Pasted & cleaned ${cleaned.length} number(s) (${merged.length} total) ✓`);
        } catch {
            showToast('error', 'Could not read clipboard. Please paste directly into the box.');
        }
    };

    const handleImportCSV = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['text/csv', 'text/plain', 'application/vnd.ms-excel', 'application/csv', '*/*'],
                copyToCacheDirectory: true,
            });

            if (result.canceled === false && result.assets && result.assets.length > 0) {
                const asset = result.assets[0];
                let content = '';
                if (Platform.OS === 'web') {
                    const res = await fetch(asset.uri);
                    content = await res.text();
                } else {
                    content = await FileSystem.readAsStringAsync(asset.uri, { encoding: 'utf8' as any });
                }

                if (!content) {
                    showToast('error', 'File is empty or could not be read.');
                    return;
                }

                const extracted = extractCleanedNumbers(content);
                if (extracted.length > 0) {
                    const existing = extractCleanedNumbers(recipients);
                    const merged = Array.from(new Set([...existing, ...extracted]));
                    setRecipients(merged.join(', '));
                    showToast('success', `Imported ${extracted.length} unique number(s) from file ✓`);
                } else {
                    showToast('error', 'No valid phone numbers found in the selected file.');
                }
            }
        } catch (error: any) {
            showToast('error', 'Failed to read file: ' + (error?.message || 'Unknown error'));
        }
    };

    const handleValidateNumbers = () => {
        if (!recipients.trim()) {
            showToast('info', 'Enter or paste phone numbers first.');
            return;
        }
        const cleaned = extractCleanedNumbers(recipients);
        if (cleaned.length > 0) {
            setRecipients(cleaned.join(', '));
            showToast('success', `Cleaned & deduplicated ${cleaned.length} valid number(s) ✓`);
        } else {
            setRecipients('');
            showToast('error', 'No valid Nigerian phone numbers found.');
        }
    };

    const handleAIGenerate = async () => {
        if (!aiPrompt.trim()) {
            showToast('info', 'Please describe what your SMS should say.');
            return;
        }
        setAiLoading(true);
        let generatedMessage: string | null = null;

        try {
            const { data: secretData } = await supabase.from('system_secrets').select('value').eq('key', 'OPENAI_API_KEY').maybeSingle();
            const rawApiKey = secretData?.value || process.env.EXPO_PUBLIC_OPENAI_API_KEY;
            const apiKey = rawApiKey && !rawApiKey.includes('123456') ? rawApiKey.trim() : null;

            if (apiKey) {
                const systemPrompt = `You are a world-class SMS copywriter & marketing genius for 'Abu Mafhal Sub'.
Your task: Craft an EXTREMELY BEAUTIFUL, HIGHLY PERSUASIVE, and ENGAGING SMS message based on the user's prompt.
RULES:
1. Keep it concise, punchy, and attractive (ideally 1-2 SMS pages).
2. Use relevant emojis sparingly if helpful.
3. Match the user's language (Hausa, English, or mixed Hausa-English).
4. Include a clear Call To Action.
5. Output ONLY the exact SMS text without quotes or commentary.`;

                const response = await fetch('https://api.openai.com/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`,
                    },
                    body: JSON.stringify({
                        model: 'gpt-4o-mini',
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: aiPrompt },
                        ],
                        max_tokens: 300,
                        temperature: 0.7,
                    }),
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.choices && data.choices[0]?.message?.content) {
                        generatedMessage = data.choices[0].message.content.trim();
                    }
                }
            }
        } catch (error) {
            console.warn('OpenAI Bulk SMS fallback:', error);
        }

        if (!generatedMessage) {
            const p = aiPrompt.trim();
            const lower = p.toLowerCase();
            if (lower.includes('discount') || lower.includes('sale') || lower.includes('offer') || lower.includes('promo') || lower.includes('ragin') || lower.includes('sauki')) {
                generatedMessage = `SPECIAL OFFER! ${p}. Don't miss out — enjoy instant discounts & fast service today on Abu Mafhal Sub: https://abumafhal.com.ng`;
            } else if (lower.includes('data') || lower.includes('bundle') || lower.includes('mtn') || lower.includes('glo') || lower.includes('airtel')) {
                generatedMessage = `CHEAPEST DATA BUNDLES! ${p}. Get instant MTN, Airtel, Glo & 9mobile data at unbeatable prices on Abu Mafhal Sub!`;
            } else if (lower.includes('wedding') || lower.includes('aure') || lower.includes('invite')) {
                generatedMessage = `You are warmly invited! ${p}. Your presence and prayers will make our celebration complete. Thank you!`;
            } else if (lower.includes('sallah') || lower.includes('barka') || lower.includes('eid') || lower.includes('greeting')) {
                generatedMessage = `Barka da Sallah! ${p}. Wishing you joy, peace, and abundant blessings from all of us.`;
            } else {
                generatedMessage = `NOTICE: ${p.charAt(0).toUpperCase() + p.slice(1)}. Thank you for choosing Abu Mafhal Sub!`;
            }
        }

        setMessage(generatedMessage);
        setShowAIModal(false);
        setAiPrompt('');
        setAiLoading(false);
        showToast('success', 'AI message drafted into composer ✨');
    };

    // Derived live metrics
    const numbersArray = useMemo(() => {
        return recipients
            .split(/[\s,;\n\r]+/)
            .map(n => n.trim())
            .filter(n => n.length >= 9);
    }, [recipients]);

    const recipientCount = numbersArray.length;
    const pageCount = message.length > 0 ? Math.ceil(message.length / 160) : 0;
    const totalCost = recipientCount * pageCount * pricePerPage;
    const charsInCurrentPage = message.length === 0 ? 0 : message.length % 160 || 160;
    const pageFillPercent = Math.min(100, Math.round((charsInCurrentPage / 160) * 100));

    const senderReady = senderId.trim().length >= 3;
    const recipientsReady = recipientCount > 0;
    const messageReady = message.trim().length > 0;
    const canSubmit = senderReady && recipientsReady && messageReady && !loading;
    const progressRatio = canSubmit ? 1 : recipientsReady ? 0.66 : senderReady ? 0.35 : 0.15;

    const handleOpenConfirm = () => {
        if (!senderReady) {
            showToast('error', 'Sender ID is required (at least 3 characters).');
            return;
        }
        if (!recipientsReady) {
            showToast('error', 'Please enter or paste at least one valid phone number.');
            return;
        }
        if (!messageReady) {
            showToast('error', 'Message cannot be empty.');
            return;
        }
        if (userBalance < totalCost) {
            showToast('error', `Insufficient balance. Needed ₦${totalCost.toLocaleString()}, available ₦${userBalance.toLocaleString()}.`);
            return;
        }
        setConfirmModalVisible(true);
    };

    const sendSMSLogic = async () => {
        setConfirmModalVisible(false);
        setLoading(true);
        try {
            const cleanSender = senderId.trim().substring(0, 11);
            const payload = {
                sender_id: cleanSender,
                sender: cleanSender,
                message: message,
                recipients: numbersArray,
            };

            const { data: result, error: invokeError } = await supabase.functions.invoke('send-bigisub-sms', {
                body: {
                    payload,
                    BIGIHUB_API_URL: process.env.EXPO_PUBLIC_BIGIHUB_SMS_URL || 'https://api.bigisub.ng/api/v2/communications/sms/send/',
                },
            });

            if (invokeError) throw new Error(invokeError.message || 'Failed to call SMS gateway');

            if (result && result.status === 'success') {
                const { data: updatedBal } = await supabase.rpc('deduct_balance', {
                    user_id: userId,
                    amount: totalCost,
                });
                const finalBalance = typeof updatedBal === 'number' ? updatedBal : Math.max(0, userBalance - totalCost);
                setUserBalance(finalBalance);

                const smsRef = `SMS-${Date.now()}`;
                await supabase.from('transactions').insert({
                    user_id: userId,
                    type: 'payment',
                    amount: totalCost,
                    status: 'successful',
                    description: `Bulk SMS (${pageCount} pages to ${recipientCount} numbers)`,
                    reference: smsRef,
                });

                setLastCampaign({
                    reference: smsRef,
                    senderId: cleanSender,
                    recipientCount,
                    pageCount,
                    totalCost,
                    date: new Date(),
                });

                setMessage('');
                setRecipients('');
                setSuccessModalVisible(true);

                if (Platform.OS !== 'web') {
                    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
                }
            } else {
                let errorMsg = result?.message || 'SMS gateway returned an error';
                if (result?.errors) errorMsg += ' - ' + JSON.stringify(result.errors);
                throw new Error(errorMsg);
            }
        } catch (error: any) {
            console.error('SMS Send Error:', error);
            showToast('error', error?.message || 'Failed to dispatch Bulk SMS.');
        } finally {
            setLoading(false);
        }
    };

    if (initializing) {
        return (
            <View style={[s.container, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color={C.navy} />
                <Text style={{ marginTop: 10, color: C.textSub, fontSize: 12.5, fontWeight: '700' }}>
                    Loading Bulk SMS Studio...
                </Text>
            </View>
        );
    }

    return (
        <View style={s.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* ── FLAGSHIP 3D MOTION ROYAL NAVY & GOLD HEADER ── */}
            <NinFlagshipHeader
                title="Bulk SMS Studio"
                badge="INSTANT DND"
                badgeColor="#4ADE80"
                icon="chatbubbles"
                balance={userBalance}
                onBack={() => router.back()}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(y) => {
                    guide.headerBottomRef.current = y;
                }}
                steps={[
                    { n: '1', label: 'Sender ID', done: senderReady, active: !senderReady },
                    { n: '2', label: 'Numbers', done: recipientsReady, active: senderReady && !recipientsReady },
                    { n: '3', label: 'Broadcast', done: messageReady && recipientsReady, active: recipientsReady },
                ]}
                progressRatio={progressRatio}
                progressComplete={canSubmit}
            />

            {/* Floating In-App Toast Banner */}
            {toastBanner && (
                <View
                    style={[
                        s.toastBanner,
                        toastBanner.type === 'error'
                            ? { backgroundColor: '#7F1D1D', borderColor: '#FCA5A5' }
                            : toastBanner.type === 'info'
                                ? { backgroundColor: '#1E3A8A', borderColor: '#93C5FD' }
                                : { backgroundColor: '#064E3B', borderColor: '#6EE7B7' },
                    ]}
                >
                    <Ionicons
                        name={toastBanner.type === 'error' ? 'alert-circle' : toastBanner.type === 'info' ? 'sparkles' : 'checkmark-circle'}
                        size={16}
                        color="#FFFFFF"
                    />
                    <Text style={s.toastBannerTxt} numberOfLines={2}>
                        {toastBanner.text}
                    </Text>
                </View>
            )}

            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    ref={guide.scrollViewRef}
                    onScroll={guide.handleScroll}
                    scrollEventThrottle={16}
                    contentContainerStyle={[s.scrollContent, Platform.OS === 'web' && s.webContainer]}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => {
                                setRefreshing(true);
                                loadInitialData();
                                if (activeTab === 'History') fetchHistory();
                            }}
                            tintColor={C.navy}
                        />
                    }
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* ── 3D FLIPPABLE METALLIC LIVE SMS STUDIO PASS ── */}
                    <Animated.View
                        ref={guide.registerTarget('campaignPass')}
                        collapsable={false}
                        onLayout={guide.registerLayoutY('campaignPass')}
                        style={[s.passOuter, guide.getSpotlightAnimStyle('campaignPass')]}
                    >
                        {/* FRONT FACE: LIVE SMS PHONE BUBBLE PREVIEW */}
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
                            <TouchableOpacity activeOpacity={0.95} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                                <LinearGradient
                                    colors={['#050C1F', '#0F2254', '#1B3880']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.passFrontGrad}
                                >
                                    <View pointerEvents="none" style={s.passOrbTopRight} />
                                    <View pointerEvents="none" style={s.passOrbBottomLeft} />

                                    <View style={s.passTopRow}>
                                        <View style={s.passRatePill}>
                                            <Ionicons name="radio" size={11} color="#4ADE80" />
                                            <Text style={s.passRatePillTxt}>
                                                LIVE PREVIEW • ₦{pricePerPage.toFixed(0)}/PAGE
                                            </Text>
                                        </View>
                                        <View style={s.passFlipChip}>
                                            <Ionicons name="sync" size={11} color="#FDE68A" />
                                            <Text style={s.passFlipChipTxt}>Rates 3D</Text>
                                        </View>
                                    </View>

                                    {/* Live SMS Phone Bubble */}
                                    <View style={s.smsPreviewBubble}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                                            <Text style={s.smsPreviewSender}>
                                                FROM: {(senderId || 'SMS_ALERT').toUpperCase()}
                                            </Text>
                                            <Text style={s.smsPreviewNow}>Now • DND Route</Text>
                                        </View>
                                        <Text style={s.smsPreviewText} numberOfLines={2}>
                                            {message.trim()
                                                ? message.trim()
                                                : 'Your live broadcast message preview appears right here as you type...'}
                                        </Text>
                                    </View>

                                    {/* Bottom 3-Metric Strip */}
                                    <View style={s.passMetricsRow}>
                                        <View style={s.passMetricChip}>
                                            <Text style={s.passMetricVal}>{recipientCount}</Text>
                                            <Text style={s.passMetricLbl}>Recipients</Text>
                                        </View>
                                        <View style={s.passMetricChip}>
                                            <Text style={s.passMetricVal}>{pageCount}</Text>
                                            <Text style={s.passMetricLbl}>Page{pageCount === 1 ? '' : 's'}</Text>
                                        </View>
                                        <View style={[s.passMetricChip, { borderColor: 'rgba(245, 166, 35, 0.50)' }]}>
                                            <Text style={[s.passMetricVal, { color: '#FDE68A' }]}>
                                                ₦{totalCost.toLocaleString()}
                                            </Text>
                                            <Text style={s.passMetricLbl}>Total Cost</Text>
                                        </View>
                                    </View>
                                </LinearGradient>
                            </TouchableOpacity>
                        </Animated.View>

                        {/* BACK FACE: PRICING & DELIVERY GUARANTEE */}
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
                            <TouchableOpacity activeOpacity={0.95} onPress={handleTogglePassFlip} style={{ flex: 1 }}>
                                <LinearGradient
                                    colors={['#061A2C', '#0A2E47', '#064E3B']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={s.passBackGrad}
                                >
                                    <View style={s.passTopRow}>
                                        <Text style={[s.passRatePillTxt, { color: '#A7F3D0' }]}>SMS BROADCAST SPECIFICATIONS</Text>
                                        <View style={s.passFlipChip}>
                                            <Ionicons name="return-up-back" size={11} color="#A7F3D0" />
                                            <Text style={[s.passFlipChipTxt, { color: '#A7F3D0' }]}>Preview</Text>
                                        </View>
                                    </View>

                                    <View style={{ gap: 5 }}>
                                        <Text style={s.backBullet}>• Rate: ₦{pricePerPage.toFixed(2)} per 160-character SMS page</Text>
                                        <Text style={s.backBullet}>• Delivery: High-Priority Nigerian GSM &amp; Corporate Route</Text>
                                        <Text style={s.backBullet}>• Tools: 1-Tap Paste Cleaner, CSV Import &amp; AI Copywriter</Text>
                                    </View>

                                    <Text style={{ color: '#4ADE80', fontSize: 10, fontWeight: '900' }}>
                                        ✓ Sender ID max 11 chars • Instant Wallet Billing
                                    </Text>
                                </LinearGradient>
                            </TouchableOpacity>
                        </Animated.View>
                    </Animated.View>

                    {/* ── 3D BEVELED 3-TAB NAVIGATION ── */}
                    <View style={s.tabsBar}>
                        {(
                            [
                                { id: 'Send', label: 'Compose', icon: 'paper-plane' },
                                { id: 'Templates', label: 'Templates', icon: 'document-text' },
                                { id: 'History', label: 'Campaigns', icon: 'time' },
                            ] as const
                        ).map(tab => {
                            const isActive = activeTab === tab.id;
                            return (
                                <TouchableOpacity
                                    key={tab.id}
                                    onPress={() => handleTabChange(tab.id)}
                                    style={[s.tabPill, isActive && s.tabPillActive]}
                                    activeOpacity={0.82}
                                >
                                    <Ionicons
                                        name={tab.icon}
                                        size={13.5}
                                        color={isActive ? '#FDE68A' : C.textSub}
                                    />
                                    <Text style={[s.tabPillTxt, isActive && s.tabPillTxtActive]}>
                                        {tab.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* ── TAB 1: SEND / COMPOSER ── */}
                    {activeTab === 'Send' && (
                        <Animated.View
                            ref={guide.registerTarget('composer')}
                            collapsable={false}
                            onLayout={guide.registerLayoutY('composer')}
                            style={guide.getSpotlightAnimStyle('composer')}
                        >
                            <View style={s.card3D}>
                                {/* 1. SENDER ID */}
                                <View style={s.fieldHeaderRow}>
                                    <Text style={s.fieldLabel}>1. SENDER ID (MAX 11 CHARS)</Text>
                                    <Text style={[s.counterPill, senderReady && { color: C.emerald }]}>
                                        {senderId.length}/11
                                    </Text>
                                </View>
                                <View style={s.inputWrap}>
                                    <Ionicons name="megaphone-outline" size={16} color={C.goldDk} style={{ marginRight: 8 }} />
                                    <TextInput
                                        style={s.inputField}
                                        value={senderId}
                                        onChangeText={(t) => setSenderId(t.substring(0, 11))}
                                        placeholder="e.g. MAFHAL"
                                        placeholderTextColor="#94A3B8"
                                        maxLength={11}
                                    />
                                </View>

                                {/* 2. RECIPIENTS WITH SMART PASTE, CLEAN & CSV */}
                                <View style={[s.fieldHeaderRow, { marginTop: 14 }]}>
                                    <Text style={s.fieldLabel}>2. RECIPIENTS</Text>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <TouchableOpacity onPress={handleSmartPasteNumbers} style={[s.miniToolChip, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                                            <Ionicons name="clipboard-outline" size={11} color="#92400E" />
                                            <Text style={[s.miniToolTxt, { color: '#92400E' }]}>Paste</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={handleValidateNumbers} style={[s.miniToolChip, { backgroundColor: '#ECFDF5', borderColor: '#34D399' }]}>
                                            <Ionicons name="checkmark-done" size={11} color="#065F46" />
                                            <Text style={[s.miniToolTxt, { color: '#065F46' }]}>Clean</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={handleImportCSV} style={[s.miniToolChip, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}>
                                            <Ionicons name="document-attach-outline" size={11} color="#1D4ED8" />
                                            <Text style={[s.miniToolTxt, { color: '#1D4ED8' }]}>CSV</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <TextInput
                                    style={s.multilineInput}
                                    value={recipients}
                                    onChangeText={setRecipients}
                                    placeholder="08031234567, 09012345678 (comma or space separated)"
                                    placeholderTextColor="#94A3B8"
                                    multiline
                                    textAlignVertical="top"
                                    keyboardType="numbers-and-punctuation"
                                />
                                <View style={s.helperRow}>
                                    <Text style={s.helperTxt}>Auto-removes +234 &amp; duplicate numbers on Paste/Clean</Text>
                                    <View style={[s.countBadge, recipientCount > 0 && { backgroundColor: C.emeraldBg, borderColor: C.emeraldBorder }]}>
                                        <Text style={[s.countBadgeTxt, recipientCount > 0 && { color: C.emerald }]}>
                                            {recipientCount} Valid
                                        </Text>
                                    </View>
                                </View>

                                {/* 3. MESSAGE COMPOSER WITH AI WRITE */}
                                <View style={[s.fieldHeaderRow, { marginTop: 14 }]}>
                                    <Text style={s.fieldLabel}>3. MESSAGE CONTENT</Text>
                                    <TouchableOpacity
                                        onPress={() => setShowAIModal(true)}
                                        style={s.aiWriteBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="sparkles" size={12} color="#FFFFFF" />
                                        <Text style={s.aiWriteBtnTxt}>AI Write</Text>
                                    </TouchableOpacity>
                                </View>

                                <TextInput
                                    style={[s.multilineInput, { minHeight: 105 }]}
                                    value={message}
                                    onChangeText={setMessage}
                                    placeholder="Type your SMS message or tap AI Write above..."
                                    placeholderTextColor="#94A3B8"
                                    multiline
                                    textAlignVertical="top"
                                />

                                {/* Live Character Page Meter */}
                                <View style={s.charBarTrack}>
                                    <View
                                        style={[
                                            s.charBarFill,
                                            {
                                                width: `${pageFillPercent}%`,
                                                backgroundColor: pageCount > 1 ? '#F59E0B' : '#10B981',
                                            },
                                        ]}
                                    />
                                </View>
                                <View style={s.helperRow}>
                                    <Text style={[s.helperTxt, pageCount > 1 && { color: '#D97706', fontWeight: '800' }]}>
                                        {message.length} chars • {pageCount} page{pageCount !== 1 ? 's' : ''}
                                    </Text>
                                    <Text style={s.helperTxt}>160 chars = 1 SMS page</Text>
                                </View>
                            </View>

                            {/* Live Cost Summary & 3D Broadcast CTA */}
                            <View style={[s.card3D, { marginTop: 12 }]}>
                                <View style={s.costHighlightBox}>
                                    <View>
                                        <Text style={s.costHighlightLbl}>TOTAL BROADCAST COST</Text>
                                        <Text style={s.costHighlightFormula}>
                                            {recipientCount} numbers × {pageCount} page{pageCount === 1 ? '' : 's'} × ₦{pricePerPage}
                                        </Text>
                                    </View>
                                    <Text style={s.costHighlightAmt}>₦{totalCost.toLocaleString()}</Text>
                                </View>

                                {totalCost > userBalance && (
                                    <TouchableOpacity
                                        onPress={() => router.push('/(app)/wallet')}
                                        style={s.lowBalAlert}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="wallet-outline" size={15} color={C.rose} />
                                        <Text style={s.lowBalTxt}>
                                            Balance low (₦{userBalance.toLocaleString()}). Tap to Fund Wallet →
                                        </Text>
                                    </TouchableOpacity>
                                )}

                                <TouchableOpacity
                                    onPress={handleOpenConfirm}
                                    disabled={!canSubmit}
                                    style={[s.sendCtaBtn, !canSubmit && s.sendCtaBtnDisabled]}
                                    activeOpacity={0.86}
                                >
                                    {loading ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <>
                                            <Ionicons name="send" size={16} color={canSubmit ? '#FDE68A' : '#94A3B8'} />
                                            <Text style={[s.sendCtaTxt, !canSubmit && { color: '#94A3B8' }]}>
                                                {canSubmit
                                                    ? `Broadcast SMS • ₦${totalCost.toLocaleString()}`
                                                    : 'Complete Fields to Broadcast'}
                                            </Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </Animated.View>
                    )}

                    {/* ── TAB 2: TEMPLATES ── */}
                    {activeTab === 'Templates' && (
                        <View style={s.card3D}>
                            <Text style={s.sectionTitle}>Ready-to-Use Message Templates</Text>
                            <Text style={s.sectionSub}>Tap any template to load it instantly into your SMS composer.</Text>

                            <View style={{ gap: 10, marginTop: 10 }}>
                                {QUICK_TEMPLATES.map(tpl => (
                                    <TouchableOpacity
                                        key={tpl.key}
                                        onPress={() => applyTemplate(tpl.text)}
                                        style={s.templateCard}
                                        activeOpacity={0.8}
                                    >
                                        <View style={[s.templateIconBox, { backgroundColor: tpl.bg, borderColor: `${tpl.color}40` }]}>
                                            <Ionicons name={tpl.icon} size={18} color={tpl.color} />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.templateKey}>{tpl.key} Campaign</Text>
                                            <Text style={s.templatePreview} numberOfLines={2}>
                                                {tpl.text}
                                            </Text>
                                        </View>
                                        <Ionicons name="arrow-forward-circle" size={20} color={C.navy} />
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    )}

                    {/* ── TAB 3: CAMPAIGN HISTORY ── */}
                    {activeTab === 'History' && (
                        <View style={s.card3D}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <View>
                                    <Text style={s.sectionTitle}>Recent SMS Campaigns</Text>
                                    <Text style={s.sectionSub}>Verified broadcast records from your ledger</Text>
                                </View>
                                <TouchableOpacity onPress={fetchHistory} style={s.refreshMiniBtn}>
                                    <Ionicons name="refresh" size={16} color={C.navy} />
                                </TouchableOpacity>
                            </View>

                            {loading ? (
                                <ActivityIndicator color={C.gold} style={{ marginVertical: 24 }} />
                            ) : history.length === 0 ? (
                                <View style={{ alignItems: 'center', paddingVertical: 26 }}>
                                    <View style={s.emptyHistoryIcon}>
                                        <Ionicons name="chatbubbles-outline" size={30} color={C.goldDk} />
                                    </View>
                                    <Text style={{ color: C.navy, fontWeight: '900', fontSize: 14, marginTop: 8 }}>
                                        No SMS Campaigns Yet
                                    </Text>
                                    <Text style={{ color: C.textMuted, fontSize: 11.5, marginTop: 3 }}>
                                        Your dispatched bulk SMS broadcasts will appear here.
                                    </Text>
                                </View>
                            ) : (
                                history.map((item, index) => (
                                    <View
                                        key={item.id || index}
                                        style={[
                                            s.historyRow,
                                            index === history.length - 1 && { borderBottomWidth: 0 },
                                        ]}
                                    >
                                        <View style={s.historyIconBox}>
                                            <Ionicons name="checkmark-done" size={16} color={C.emerald} />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.historyDesc} numberOfLines={1}>
                                                {item.description}
                                            </Text>
                                            <Text style={s.historyDate}>
                                                {new Date(item.created_at).toLocaleDateString()} • {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </Text>
                                        </View>
                                        <Text style={s.historyAmt}>
                                            -₦{Number(item.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                        </Text>
                                    </View>
                                ))
                            )}
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>

            {/* ── 3D CONFIRM BROADCAST MODAL ── */}
            <Modal visible={confirmModalVisible} transparent animationType="fade" onRequestClose={() => setConfirmModalVisible(false)}>
                <View style={s.modalBackdrop}>
                    <View style={s.modalCard3D}>
                        <View style={s.modalHeaderRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Ionicons name="megaphone" size={18} color={C.goldDk} />
                                <Text style={s.modalTitle}>Confirm SMS Broadcast</Text>
                            </View>
                            <TouchableOpacity onPress={() => setConfirmModalVisible(false)}>
                                <Ionicons name="close-circle" size={22} color={C.textMuted} />
                            </TouchableOpacity>
                        </View>

                        <View style={s.confirmSummaryBox}>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLbl}>Sender ID</Text>
                                <Text style={s.confirmVal}>{senderId.trim().toUpperCase()}</Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLbl}>Recipients</Text>
                                <Text style={s.confirmVal}>{recipientCount} Phone Number{recipientCount === 1 ? '' : 's'}</Text>
                            </View>
                            <View style={s.confirmRow}>
                                <Text style={s.confirmLbl}>SMS Pages</Text>
                                <Text style={s.confirmVal}>{pageCount} Page{pageCount === 1 ? '' : 's'} ({message.length} chars)</Text>
                            </View>
                            <View style={[s.confirmRow, { borderBottomWidth: 0 }]}>
                                <Text style={[s.confirmLbl, { color: C.navy, fontWeight: '900' }]}>Total Wallet Debit</Text>
                                <Text style={[s.confirmVal, { color: C.emerald, fontSize: 16 }]}>₦{totalCost.toLocaleString()}</Text>
                            </View>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity
                                onPress={() => setConfirmModalVisible(false)}
                                style={s.modalCancelBtn}
                                activeOpacity={0.8}
                            >
                                <Text style={s.modalCancelTxt}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={sendSMSLogic}
                                style={s.modalConfirmBtn}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="send" size={15} color="#0D1B3E" />
                                <Text style={s.modalConfirmTxt}>Send Now</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── 3D SUCCESS & RECEIPT MODAL ── */}
            <Modal visible={successModalVisible} transparent animationType="fade" onRequestClose={() => setSuccessModalVisible(false)}>
                <View style={s.modalBackdrop}>
                    <View style={[s.modalCard3D, { alignItems: 'center' }]}>
                        <View style={s.successCircle}>
                            <Ionicons name="checkmark" size={34} color="#FFFFFF" />
                        </View>
                        <Text style={[s.modalTitle, { fontSize: 18, marginTop: 10 }]}>Broadcast Dispatched! 🚀</Text>
                        <Text style={{ color: C.textSub, fontSize: 12, textAlign: 'center', marginTop: 4, marginBottom: 14 }}>
                            Your SMS campaign has been delivered to {lastCampaign?.recipientCount || 0} recipient(s).
                        </Text>

                        {lastCampaign && (
                            <View style={[s.confirmSummaryBox, { width: '100%' }]}>
                                <View style={s.confirmRow}>
                                    <Text style={s.confirmLbl}>Sender ID</Text>
                                    <Text style={s.confirmVal}>{lastCampaign.senderId}</Text>
                                </View>
                                <View style={s.confirmRow}>
                                    <Text style={s.confirmLbl}>Reference</Text>
                                    <Text style={s.confirmVal}>{lastCampaign.reference}</Text>
                                </View>
                                <View style={[s.confirmRow, { borderBottomWidth: 0 }]}>
                                    <Text style={s.confirmLbl}>Amount Paid</Text>
                                    <Text style={[s.confirmVal, { color: C.emerald }]}>₦{lastCampaign.totalCost.toLocaleString()}</Text>
                                </View>
                            </View>
                        )}

                        <TouchableOpacity
                            onPress={() => {
                                if (!lastCampaign) return;
                                setExportReceiptData({
                                    reference: lastCampaign.reference,
                                    type: 'Bulk SMS Campaign',
                                    description: `Bulk SMS from ${lastCampaign.senderId} (${lastCampaign.pageCount} pages to ${lastCampaign.recipientCount} numbers)`,
                                    amount: lastCampaign.totalCost,
                                    status: 'SUCCESSFUL',
                                    date: lastCampaign.date,
                                    paymentMethod: 'Wallet Balance',
                                });
                                setExportModalVisible(true);
                            }}
                            style={[s.modalConfirmBtn, { width: '100%', flex: undefined, marginBottom: 10 }]}
                            activeOpacity={0.85}
                        >
                            <Ionicons name="download-outline" size={16} color="#0D1B3E" />
                            <Text style={s.modalConfirmTxt}>Download Official Receipt (PDF / PNG)</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setSuccessModalVisible(false)}
                            style={[s.modalCancelBtn, { width: '100%', flex: undefined }]}
                            activeOpacity={0.8}
                        >
                            <Text style={s.modalCancelTxt}>Done</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── 3D AI COPYWRITER MODAL ── */}
            <Modal visible={showAIModal} transparent animationType="slide" onRequestClose={() => setShowAIModal(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.aiModalBackdrop}>
                    <View style={s.aiModalSheet}>
                        <View style={s.modalDragBar} />
                        <View style={s.modalHeaderRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <View style={s.aiBadgeIcon}>
                                    <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                                </View>
                                <View>
                                    <Text style={s.modalTitle}>AI SMS Copywriter</Text>
                                    <Text style={{ fontSize: 10.5, color: C.textMuted, fontWeight: '600' }}>
                                        Hausa &amp; English marketing generator
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setShowAIModal(false)}>
                                <Ionicons name="close-circle" size={24} color={C.textMuted} />
                            </TouchableOpacity>
                        </View>

                        {/* 1-Tap Quick Prompt Chips */}
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 12 }}>
                            {AI_QUICK_PROMPTS.map(qp => (
                                <TouchableOpacity
                                    key={qp}
                                    onPress={() => setAiPrompt(qp)}
                                    style={s.aiQuickChip}
                                    activeOpacity={0.8}
                                >
                                    <Text style={s.aiQuickChipTxt}>{qp}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>

                        <TextInput
                            value={aiPrompt}
                            onChangeText={setAiPrompt}
                            style={[s.multilineInput, { minHeight: 95, marginBottom: 14 }]}
                            placeholder="Describe your SMS (e.g. Write a promo for MTN 1GB at ₦250)..."
                            placeholderTextColor="#94A3B8"
                            multiline
                            textAlignVertical="top"
                        />

                        <TouchableOpacity
                            onPress={handleAIGenerate}
                            disabled={aiLoading}
                            style={[s.sendCtaBtn, aiLoading && { opacity: 0.7 }]}
                            activeOpacity={0.85}
                        >
                            {aiLoading ? (
                                <ActivityIndicator size="small" color="#FDE68A" />
                            ) : (
                                <>
                                    <Ionicons name="flash" size={16} color="#FDE68A" />
                                    <Text style={s.sendCtaTxt}>Generate Message ✨</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Official PDF / PNG Receipt Export Modal */}
            <ReceiptExportModal
                visible={exportModalVisible}
                onClose={() => setExportModalVisible(false)}
                receiptData={exportReceiptData}
            />

            {/* Luminous 3D Frosted Light-Glass Spotlight Guide */}
            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: C.bg,
    },
    scrollContent: {
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 125,
    },
    webContainer: {
        alignSelf: 'center',
        width: '100%',
        maxWidth: 680,
    },
    toastBanner: {
        position: 'absolute',
        top: 128,
        left: 16,
        right: 16,
        zIndex: 90,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 6,
    },
    toastBannerTxt: {
        flex: 1,
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '800',
    },

    // 3D Flippable Campaign Studio Pass
    passOuter: {
        height: 176,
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
    passRatePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255, 255, 255, 0.10)',
        paddingHorizontal: 8,
        paddingVertical: 3.5,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    passRatePillTxt: {
        color: '#E2E8F0',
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
    passFlipChipTxt: {
        color: '#FDE68A',
        fontSize: 9.5,
        fontWeight: '900',
    },
    smsPreviewBubble: {
        backgroundColor: 'rgba(255, 255, 255, 0.10)',
        borderRadius: 13,
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    smsPreviewSender: {
        color: '#FDE68A',
        fontSize: 9.5,
        fontWeight: '900',
        letterSpacing: 0.4,
    },
    smsPreviewNow: {
        color: '#94A3B8',
        fontSize: 8.5,
        fontWeight: '700',
    },
    smsPreviewText: {
        color: '#F8FAFC',
        fontSize: 11,
        fontWeight: '600',
        lineHeight: 15,
    },
    passMetricsRow: {
        flexDirection: 'row',
        gap: 8,
    },
    passMetricChip: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'center',
        gap: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.14)',
    },
    passMetricVal: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '900',
    },
    passMetricLbl: {
        color: '#94A3B8',
        fontSize: 8.5,
        fontWeight: '700',
    },
    backBullet: {
        color: '#E2E8F0',
        fontSize: 11,
        fontWeight: '700',
        lineHeight: 16,
    },

    // Tabs Bar
    tabsBar: {
        flexDirection: 'row',
        backgroundColor: C.card,
        borderRadius: 16,
        padding: 4,
        gap: 6,
        marginBottom: 12,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: C.border,
    },
    tabPill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 10,
        borderRadius: 11,
    },
    tabPillActive: {
        backgroundColor: C.navy,
        borderBottomWidth: 2.5,
        borderBottomColor: C.gold,
    },
    tabPillTxt: {
        color: C.textSub,
        fontSize: 11.5,
        fontWeight: '800',
    },
    tabPillTxtActive: {
        color: '#FFFFFF',
        fontWeight: '900',
    },

    // 3D Beveled Card
    card3D: {
        backgroundColor: C.card,
        borderRadius: 20,
        padding: 16,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: C.border,
        shadowColor: C.navy,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
        elevation: 2,
    },
    fieldHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 7,
    },
    fieldLabel: {
        fontSize: 10,
        fontWeight: '900',
        color: C.navy,
        letterSpacing: 0.5,
    },
    counterPill: {
        fontSize: 10.5,
        fontWeight: '800',
        color: C.textMuted,
    },
    inputWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 13,
        paddingHorizontal: 12,
        height: 44,
        borderWidth: 1,
        borderBottomWidth: 2.5,
        borderColor: C.border,
    },
    inputField: {
        flex: 1,
        fontSize: 13.5,
        fontWeight: '800',
        color: C.navy,
    },
    miniToolChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        borderWidth: 1,
        borderBottomWidth: 2,
    },
    miniToolTxt: {
        fontSize: 10,
        fontWeight: '900',
    },
    multilineInput: {
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        padding: 12,
        fontSize: 13,
        fontWeight: '600',
        color: C.navy,
        borderWidth: 1,
        borderBottomWidth: 2.5,
        borderColor: C.border,
        minHeight: 78,
    },
    helperRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 6,
    },
    helperTxt: {
        fontSize: 10,
        color: C.textMuted,
        fontWeight: '600',
    },
    countBadge: {
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 8,
    },
    countBadgeTxt: {
        fontSize: 10,
        fontWeight: '900',
        color: C.textSub,
    },
    aiWriteBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: C.purple,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 10,
        borderBottomWidth: 2.5,
        borderBottomColor: '#4C1D95',
    },
    aiWriteBtnTxt: {
        color: '#FFFFFF',
        fontSize: 10.5,
        fontWeight: '900',
    },
    charBarTrack: {
        height: 5,
        borderRadius: 3,
        backgroundColor: '#E2E8F0',
        overflow: 'hidden',
        marginTop: 8,
    },
    charBarFill: {
        height: '100%',
        borderRadius: 3,
    },
    costHighlightBox: {
        backgroundColor: C.emeraldBg,
        borderRadius: 14,
        padding: 13,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: C.emeraldBorder,
        marginBottom: 12,
    },
    costHighlightLbl: {
        color: '#065F46',
        fontSize: 9.5,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    costHighlightFormula: {
        color: '#047857',
        fontSize: 10.5,
        fontWeight: '700',
        marginTop: 2,
    },
    costHighlightAmt: {
        color: '#047857',
        fontSize: 20,
        fontWeight: '900',
    },
    lowBalAlert: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: C.roseBg,
        borderWidth: 1,
        borderColor: '#FECACA',
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderRadius: 11,
        marginBottom: 12,
    },
    lowBalTxt: {
        flex: 1,
        color: C.rose,
        fontSize: 11,
        fontWeight: '800',
    },
    sendCtaBtn: {
        backgroundColor: C.navy,
        height: 50,
        borderRadius: 16,
        borderBottomWidth: 4,
        borderBottomColor: C.gold,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    sendCtaBtnDisabled: {
        backgroundColor: '#E2E8F0',
        borderBottomColor: '#CBD5E1',
    },
    sendCtaTxt: {
        color: '#FFFFFF',
        fontSize: 13.5,
        fontWeight: '900',
    },

    // Templates & History
    sectionTitle: {
        color: C.navy,
        fontSize: 14.5,
        fontWeight: '900',
    },
    sectionSub: {
        color: C.textMuted,
        fontSize: 11,
        fontWeight: '600',
        marginTop: 2,
    },
    templateCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        backgroundColor: '#F8FAFC',
        borderRadius: 16,
        padding: 12,
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: C.border,
    },
    templateIconBox: {
        width: 40,
        height: 40,
        borderRadius: 13,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    templateKey: {
        color: C.navy,
        fontSize: 13,
        fontWeight: '900',
    },
    templatePreview: {
        color: C.textSub,
        fontSize: 11,
        marginTop: 2,
        lineHeight: 15,
    },
    refreshMiniBtn: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyHistoryIcon: {
        width: 56,
        height: 56,
        borderRadius: 18,
        backgroundColor: C.goldBg,
        borderWidth: 1,
        borderColor: '#FDE68A',
        alignItems: 'center',
        justifyContent: 'center',
    },
    historyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 11,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
        gap: 10,
    },
    historyIconBox: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: C.emeraldBg,
        borderWidth: 1,
        borderColor: C.emeraldBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    historyDesc: {
        color: C.navy,
        fontSize: 12.5,
        fontWeight: '800',
    },
    historyDate: {
        color: C.textMuted,
        fontSize: 10,
        fontWeight: '600',
        marginTop: 2,
    },
    historyAmt: {
        color: C.rose,
        fontSize: 13,
        fontWeight: '900',
    },

    // Modals
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 28, 0.65)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    modalCard3D: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        padding: 20,
        borderWidth: 1.5,
        borderBottomWidth: 5,
        borderColor: C.gold,
    },
    modalHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 14,
    },
    modalTitle: {
        color: C.navy,
        fontSize: 15.5,
        fontWeight: '900',
    },
    confirmSummaryBox: {
        backgroundColor: '#F8FAFC',
        borderRadius: 16,
        paddingHorizontal: 13,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: C.border,
        marginBottom: 16,
    },
    confirmRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    confirmLbl: {
        color: C.textMuted,
        fontSize: 11.5,
        fontWeight: '700',
    },
    confirmVal: {
        color: C.navy,
        fontSize: 12.5,
        fontWeight: '900',
    },
    modalCancelBtn: {
        flex: 1,
        height: 46,
        borderRadius: 14,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalCancelTxt: {
        color: C.textSub,
        fontSize: 13,
        fontWeight: '800',
    },
    modalConfirmBtn: {
        flex: 1.4,
        height: 46,
        borderRadius: 14,
        backgroundColor: C.gold,
        borderBottomWidth: 4,
        borderBottomColor: C.goldDk,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    modalConfirmTxt: {
        color: '#0D1B3E',
        fontSize: 13,
        fontWeight: '900',
    },
    successCircle: {
        width: 62,
        height: 62,
        borderRadius: 31,
        backgroundColor: C.emerald,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: C.emerald,
        shadowOpacity: 0.35,
        shadowRadius: 8,
        elevation: 5,
    },
    aiModalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 28, 0.65)',
        justifyContent: 'flex-end',
    },
    aiModalSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        padding: 20,
        paddingBottom: Platform.OS === 'ios' ? 38 : 24,
        borderTopWidth: 3,
        borderColor: C.purple,
        maxWidth: 560,
        width: '100%',
        alignSelf: 'center',
    },
    modalDragBar: {
        width: 36,
        height: 4,
        backgroundColor: '#CBD5E1',
        borderRadius: 2,
        alignSelf: 'center',
        marginBottom: 14,
    },
    aiBadgeIcon: {
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: C.purple,
        alignItems: 'center',
        justifyContent: 'center',
    },
    aiQuickChip: {
        backgroundColor: C.purpleBg,
        borderWidth: 1,
        borderColor: '#DDD6FE',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
    },
    aiQuickChipTxt: {
        color: C.purple,
        fontSize: 11,
        fontWeight: '800',
    },
});
