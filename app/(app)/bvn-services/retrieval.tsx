import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Platform, Modal, Image, StyleSheet, Linking, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../../services/supabase';
import { api } from '../../../services/api';
import { verificationHistory } from '../../../services/verificationHistory';

import BrandAlertModal, { AlertType } from '../../../components/BrandAlertModal';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import { useNinSpotlightGuide, NinSpotlightGuideOverlay, NinTourStep, cleanNigerianDigits } from '../../../components/nin/NinSpotlightGuide';

const BVN_RETRIEVAL_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#F5A623', '#D97706'],
        accentColor: '#F5A623',
        tag: 'STEP 1 • WALLET BALANCE',
        title: 'Live Retrieval Balance',
        desc: 'Check your balance right at the top before submitting a CRM or Phone BVN retrieval request.',
    },
    {
        key: 'tabs',
        icon: 'layers',
        accent: ['#2563EB', '#1D4ED8'],
        accentColor: '#2563EB',
        tag: 'STEP 2 • RETRIEVAL MODE',
        title: 'CRM, Phone or Free Track',
        desc: 'Switch effortlessly between CRM Ticket retrieval, Registered Phone lookup, or free Real-Time Status tracking.',
    },
    {
        key: 'form',
        icon: 'shield-checkmark',
        accent: ['#10B981', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 3 • SUBMIT & RECOVER',
        title: 'Smart Paste & Auto-Refund',
        desc: 'Fill your CRM ticket or paste any +234 phone number (auto-cleaned to 11 digits). Unsuccessful lookups are auto-refunded.',
        finishLabel: 'Start Retrieval',
    },
];

export default function BVNRetrievalScreen() {
    const insets = useSafeAreaInsets();
    const guide = useNinSpotlightGuide('@bvn_retrieval_spotlight_v1', BVN_RETRIEVAL_TOUR_STEPS);
    const [activeTab, setActiveTab] = useState<'crm' | 'phone' | 'track'>('crm');
    
    // Method 1: By Phone (Code: 630)
    const [phoneNumber, setPhoneNumber] = useState('');
    const [fullName, setFullName] = useState('');

    // Method 2: By CRM (Code: 631)
    const [agentCode, setAgentCode] = useState('');
    const [ticketId, setTicketId] = useState('');
    const [bmsTicket, setBmsTicket] = useState('');
    const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
    const [screenshotUri, setScreenshotUri] = useState<string | null>(null);

    // Track Status Tab
    const [trackQuery, setTrackQuery] = useState('');
    const [trackLoading, setTrackLoading] = useState(false);
    const [trackResult, setTrackResult] = useState<any>(null);

    const [loading, setLoading] = useState(false);
    const [userBalance, setUserBalance] = useState<number | null>(null);
    const [servicePrice, setServicePrice] = useState<number>(250);
    const [submittedData, setSubmittedData] = useState<any>(null);
    const [showTermsModal, setShowTermsModal] = useState(false);
    const [copiedBvn, setCopiedBvn] = useState(false);
    const [copiedRequestId, setCopiedRequestId] = useState(false);
    const [alertConfig, setAlertConfig] = useState<{
        visible: boolean;
        title: string;
        message: string;
        type: AlertType;
    }>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
    });

    const fetchWalletBalance = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase.from('profiles').select('balance').eq('id', user.id).single();
                if (data) setUserBalance(Number(data.balance));
            }
        } catch (e) {
            console.warn('Failed to load wallet balance', e);
        }
    };

    const [tabStatus, setTabStatus] = useState<'active' | 'maintenance' | 'hidden'>('active');
    const [tabMaintMsg, setTabMaintMsg] = useState('');

    const fetchServicePrice = async (currentTab: 'crm' | 'phone' | 'track' = activeTab) => {
        try {
            const targetId = currentTab === 'crm' ? 'bvn_retrieval_crm' : 'bvn_retrieval_phone';
            const { data } = await supabase
                .from('service_pricing')
                .select('id, cost_price, markup_price, status, maintenance_msg')
                .in('id', [targetId, 'bvn_phone_basic', 'bvn_central_risk']);

            if (data && data.length > 0) {
                const specific = data.find(d => d.id === targetId) || data[0];
                const total = Number(specific.cost_price || 0) + Number(specific.markup_price || 0);
                if (total > 0) setServicePrice(total);
                if (specific.status) setTabStatus(specific.status as any);
                if (specific.maintenance_msg) setTabMaintMsg(specific.maintenance_msg);
            }
        } catch (e) {
            console.warn('Failed to load BVN retrieval price', e);
        }
    };

    useEffect(() => {
        fetchWalletBalance();
        fetchServicePrice(activeTab);
    }, [activeTab]);

    const showAlert = (title: string, message: string, type: AlertType = 'error') => {
        setAlertConfig({
            visible: true,
            title,
            message,
            type,
        });
    };

    const handlePickImage = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                showAlert('Permission Denied', 'Camera roll permissions are required to upload screenshot.');
                return;
            }

            const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                quality: 0.7,
                base64: true,
            });

            if (!res.canceled && res.assets && res.assets.length > 0) {
                const asset = res.assets[0];
                setScreenshotUri(asset.uri);
                if (asset.base64) {
                    setScreenshotBase64(`data:image/jpeg;base64,${asset.base64}`);
                } else {
                    setScreenshotBase64(asset.uri);
                }
            }
        } catch (e: any) {
            showAlert('Error', e.message || 'Failed to select image');
        }
    };

    const handleSubmitRetrieval = async () => {
        if (tabStatus === 'maintenance') {
            showAlert("Service Under Maintenance", tabMaintMsg || "This retrieval channel is currently undergoing routine maintenance. Please try again shortly.", "warning");
            return;
        }
        if (tabStatus === 'hidden') {
            showAlert("Service Unavailable", "This retrieval channel is currently disabled.", "error");
            return;
        }

        if (userBalance !== null && userBalance < servicePrice) {
            showAlert("Insufficient Balance", `Your balance is ₦${userBalance.toLocaleString()}. Required fee is ₦${servicePrice.toLocaleString()}. Please fund your wallet to continue.`, "error");
            return;
        }

        const ref = `REF-RET-${Date.now()}`;

        if (activeTab === 'crm') {
            if (!agentCode.trim()) {
                showAlert("Agent Code Required", "Please enter your Agent Code.");
                return;
            }
            if (!ticketId.trim()) {
                showAlert("Ticket ID Required", "Please enter the CRM Support Ticket ID.");
                return;
            }
            if (!screenshotBase64 && !screenshotUri) {
                showAlert("Screenshot Required", "Please upload a clear screenshot of the CRM dashboard.");
                return;
            }
        } else {
            const cleanPhone = phoneNumber.trim().replace(/\D/g, '');
            if (!cleanPhone || cleanPhone.length < 10) {
                showAlert("Invalid Phone Number", "Please enter a valid 11-digit registered phone number.");
                return;
            }
            if (!fullName.trim()) {
                showAlert("Full Name Required", "Please enter the owner's full name.");
                return;
            }
        }

        setLoading(true);
        setSubmittedData(null);

        try {
            let extraData: any = {};
            let identifier = '';

            if (activeTab === 'crm') {
                identifier = ticketId.trim();
                extraData = {
                    service_code: '631',
                    reference: ref,
                    agent_code: agentCode.trim(),
                    ticket_id: ticketId.trim(),
                    bms_ticket: bmsTicket.trim() || '',
                    screenshot: screenshotBase64 || screenshotUri,
                };
            } else {
                identifier = phoneNumber.trim().replace(/\D/g, '');
                extraData = {
                    service_code: '630',
                    reference: ref,
                    phone_number: identifier,
                    full_name: fullName.trim(),
                };
            }

            const res = await api.identity.retrieveBVN(identifier, 'bvn_retrieval', extraData);

            if (res && res.isValid) {
                const data = res.data?.data || res.data || {};
                const reqId = data.request_id || data.requestId || ref;
                
                setSubmittedData({
                    requestId: reqId,
                    reference: data.reference || ref,
                    status: data.status || 'PROCESSING',
                    service: data.service || (activeTab === 'crm' ? 'BVN Retrieval: CRM' : 'BVN Retrieval: Phone'),
                });

                showAlert("Submitted", "BVN Retrieval request submitted for processing.", "success");

                await verificationHistory.save({
                    service_category: 'bvn',
                    service_type: activeTab === 'crm' ? 'bvn_retrieval_crm' : 'bvn_retrieval_phone',
                    search_number: activeTab === 'crm' ? ticketId.trim() : identifier,
                    holder_name: fullName.trim() || `Agent ${agentCode.trim()}`,
                    details: {
                        ...data,
                        request_id: reqId,
                        reference: ref,
                        method: activeTab,
                        status: 'PROCESSING'
                    },
                });

                fetchWalletBalance();
            } else {
                showAlert("Submission Failed", res?.message || "Could not submit retrieval request.");
            }
        } catch (e: any) {
            showAlert("Error", e.message || "An error occurred while connecting to the server.");
        } finally {
            setLoading(false);
        }
    };

    const handleCheckStatus = async () => {
        const query = trackQuery.trim();
        if (!query) {
            showAlert("Required", "Please enter a Request ID or Reference.");
            return;
        }

        setTrackLoading(true);
        setTrackResult(null);

        try {
            const res = await api.identity.checkBVNRetrievalStatus(query);
            if (res && res.data) {
                const raw = res.data?.data || res.data;
                const status = (res.data.request_status || res.data.current_status || res.data.status || 'PROCESSING').toUpperCase();
                setTrackResult({
                    status,
                    message: res.data.response || res.data.message || 'Status retrieved',
                    bvn: res.data.bvn || raw.bvn || raw.BVN || null,
                    searchedPhone: raw.searched_phone || raw.searchedPhone || null,
                    searchedName: raw.searched_name || raw.searchedName || null,
                    attachments: res.data.attachments || raw.attachments || [],
                    slip_url: res.data.slip_url || raw.slip_url || (Array.isArray(res.data.attachments) && res.data.attachments[0]) || null,
                    refunded: res.data.refunded || raw.refunded || false,
                    lastUpdated: res.data.updated_at || res.data.last_updated || new Date().toISOString()
                });
            } else {
                showAlert("Status", res?.message || "No record found.");
            }
        } catch (e: any) {
            showAlert("Error", e.message || "Failed to check status.");
        } finally {
            setTrackLoading(false);
        }
    };

    const copyToClipboard = async (text: string, type: 'bvn' | 'requestId') => {
        await Clipboard.setStringAsync(text);
        if (type === 'bvn') {
            setCopiedBvn(true);
            setTimeout(() => setCopiedBvn(false), 2000);
        } else {
            setCopiedRequestId(true);
            setTimeout(() => setCopiedRequestId(false), 2000);
        }
    };

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <NinFlagshipHeader
                title="BVN Retrieval"
                badge="CRM & PHONE"
                icon="search"
                balance={userBalance}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
                subBar={
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
                        <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '700' }}>
                            Recover BVN via CRM, Phone or Track
                        </Text>
                        <TouchableOpacity 
                            style={styles.noticeBadge}
                            onPress={() => setShowTermsModal(true)}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="information-circle-outline" size={13} color="#FDE68A" style={{ marginRight: 3 }} />
                            <Text style={styles.noticeBadgeText}>Guidelines</Text>
                        </TouchableOpacity>
                    </View>
                }
            />

            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                style={styles.content}
                contentContainerStyle={{
                    paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60,
                }}
            >
                {/* Method Selector */}
                <Animated.View
                    ref={guide.registerTarget('tabs')}
                    onLayout={guide.registerLayoutY('tabs')}
                    collapsable={false}
                    style={[styles.tabBar, guide.getSpotlightAnimStyle('tabs')]}
                >
                    <TouchableOpacity
                        style={[styles.tabItem, activeTab === 'crm' && styles.tabItemActive]}
                        onPress={() => setActiveTab('crm')}
                        activeOpacity={0.8}
                    >
                        <Text style={[styles.tabItemText, activeTab === 'crm' && styles.tabItemTextActive]}>By CRM</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.tabItem, activeTab === 'phone' && styles.tabItemActive]}
                        onPress={() => setActiveTab('phone')}
                        activeOpacity={0.8}
                    >
                        <Text style={[styles.tabItemText, activeTab === 'phone' && styles.tabItemTextActive]}>By Phone</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.tabItem, activeTab === 'track' && styles.tabItemActive]}
                        onPress={() => setActiveTab('track')}
                        activeOpacity={0.8}
                    >
                        <Ionicons name="time-outline" size={12} color={activeTab === 'track' ? '#F5A623' : '#64748b'} style={{ marginRight: 3 }} />
                        <Text style={[styles.tabItemText, activeTab === 'track' && styles.tabItemTextActive]}>Track Status</Text>
                    </TouchableOpacity>
                </Animated.View>

                <Animated.View
                    ref={guide.registerTarget('form')}
                    onLayout={guide.registerLayoutY('form')}
                    collapsable={false}
                    style={guide.getSpotlightAnimStyle('form')}
                >
                {/* TAB 1: BY CRM (Code: 631) */}
                {activeTab === 'crm' && (
                    <View style={styles.formCard}>
                        <View style={styles.rowTwo}>
                            <View style={{ flex: 1, marginRight: 6 }}>
                                <Text style={styles.inputLabel}>Agent Code</Text>
                                <TextInput
                                    style={styles.input}
                                    placeholder="Agent ID"
                                    placeholderTextColor="#94a3b8"
                                    value={agentCode}
                                    onChangeText={setAgentCode}
                                />
                            </View>
                            <View style={{ flex: 1, marginLeft: 6 }}>
                                <Text style={styles.inputLabel}>Ticket ID</Text>
                                <TextInput
                                    style={styles.input}
                                    placeholder="Ticket ID"
                                    placeholderTextColor="#94a3b8"
                                    value={ticketId}
                                    onChangeText={setTicketId}
                                />
                            </View>
                        </View>

                        <Text style={[styles.inputLabel, { marginTop: 10 }]}>BMS Ticket Reference (Optional)</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="BMS Ticket Number"
                            placeholderTextColor="#94a3b8"
                            value={bmsTicket}
                            onChangeText={setBmsTicket}
                        />

                        <Text style={[styles.inputLabel, { marginTop: 10 }]}>Screenshot Proof</Text>
                        {screenshotUri ? (
                            <View style={styles.uploadPreviewContainer}>
                                <Image source={{ uri: screenshotUri }} style={styles.uploadPreviewImage} />
                                <TouchableOpacity 
                                    style={styles.removeImageBtn}
                                    onPress={() => { setScreenshotUri(null); setScreenshotBase64(null); }}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name="trash" size={14} color="#ef4444" />
                                    <Text style={styles.removeImageText}>Remove Image</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <TouchableOpacity 
                                style={styles.uploadBox}
                                onPress={handlePickImage}
                                activeOpacity={0.8}
                            >
                                <Ionicons name="cloud-upload-outline" size={22} color="#D4AF37" />
                                <Text style={styles.uploadText}>Upload Proof (Max 5MB)</Text>
                            </TouchableOpacity>
                        )}

                        <TouchableOpacity
                            onPress={handleSubmitRetrieval}
                            disabled={loading}
                            activeOpacity={0.86}
                            style={{ marginTop: 14, borderRadius: 16, overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: '#F5A623', opacity: loading ? 0.7 : 1 }}
                        >
                            <LinearGradient colors={['#060F29', '#0D1B3E', '#1D3E8A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                {loading ? (
                                    <ActivityIndicator color="#F5A623" size="small" />
                                ) : (
                                    <>
                                        <Ionicons name="shield-checkmark" size={17} color="#F5A623" />
                                        <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' }}>SUBMIT CRM • ₦{servicePrice.toLocaleString()}</Text>
                                    </>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                )}

                {/* TAB 2: BY PHONE (Code: 630) */}
                {activeTab === 'phone' && (
                    <View style={styles.formCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <Text style={styles.inputLabel}>Registered Phone ({phoneNumber.length}/11)</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <TouchableOpacity
                                    onPress={async () => {
                                        try {
                                            const txt = await Clipboard.getStringAsync();
                                            const cleaned = cleanNigerianDigits(txt, 'phone');
                                            if (cleaned) setPhoneNumber(cleaned);
                                        } catch (_) {}
                                    }}
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}
                                >
                                    <Ionicons name="clipboard-outline" size={11} color="#1D4ED8" />
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#1D4ED8' }}>Smart Paste</Text>
                                </TouchableOpacity>
                                <View style={{ backgroundColor: '#FEF9E7', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(212,175,55,0.45)' }}>
                                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#B45309' }}>₦{servicePrice.toLocaleString()}</Text>
                                </View>
                            </View>
                        </View>
                        <TextInput
                            style={styles.input}
                            placeholder="08012345678 or +234..."
                            placeholderTextColor="#94a3b8"
                            keyboardType="phone-pad"
                            value={phoneNumber}
                            onChangeText={(t) => setPhoneNumber(cleanNigerianDigits(t, 'phone'))}
                        />

                        <Text style={[styles.inputLabel, { marginTop: 10 }]}>Full Name (As on record)</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="First Last"
                            placeholderTextColor="#94a3b8"
                            value={fullName}
                            onChangeText={setFullName}
                            autoCapitalize="words"
                        />

                        <TouchableOpacity
                            onPress={handleSubmitRetrieval}
                            disabled={loading}
                            activeOpacity={0.86}
                            style={{ marginTop: 14, borderRadius: 16, overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: '#F5A623', opacity: loading ? 0.7 : 1 }}
                        >
                            <LinearGradient colors={['#060F29', '#0D1B3E', '#1D3E8A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                {loading ? (
                                    <ActivityIndicator color="#F5A623" size="small" />
                                ) : (
                                    <>
                                        <Ionicons name="call" size={17} color="#F5A623" />
                                        <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' }}>RETRIEVE BVN • ₦{servicePrice.toLocaleString()}</Text>
                                    </>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                )}

                {/* TAB 3: TRACK STATUS */}
                {activeTab === 'track' && (
                    <View style={styles.formCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <Text style={styles.inputLabel}>Request ID or Reference</Text>
                            <TouchableOpacity
                                onPress={async () => {
                                    try {
                                        const txt = await Clipboard.getStringAsync();
                                        if (txt && txt.trim()) setTrackQuery(txt.trim());
                                    } catch (_) {}
                                }}
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}
                            >
                                <Ionicons name="clipboard-outline" size={11} color="#1D4ED8" />
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#1D4ED8' }}>Paste</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.trackInputRow}>
                            <TextInput
                                style={[styles.input, { flex: 1, marginRight: 8 }]}
                                placeholder="e.g. cml0k3xrd... or REF-..."
                                placeholderTextColor="#94a3b8"
                                value={trackQuery}
                                onChangeText={setTrackQuery}
                                autoCapitalize="none"
                            />
                            <TouchableOpacity
                                style={styles.trackBtn}
                                onPress={handleCheckStatus}
                                disabled={trackLoading}
                                activeOpacity={0.8}
                            >
                                {trackLoading ? (
                                    <ActivityIndicator size="small" color="#F5A623" />
                                ) : (
                                    <Text style={styles.trackBtnText}>Check</Text>
                                )}
                            </TouchableOpacity>
                        </View>

                        {/* Track Result */}
                        {trackResult && (
                            <View style={styles.trackResultCard}>
                                <View style={styles.trackStatusHeader}>
                                    <Text style={styles.trackStatusLabel}>Status:</Text>
                                    <View style={[
                                        styles.statusPill,
                                        trackResult.status === 'COMPLETED' ? styles.statusPillSuccess :
                                        trackResult.status === 'FAILED' ? styles.statusPillFailed : styles.statusPillProcessing
                                    ]}>
                                        <Text style={[
                                            styles.statusPillText,
                                            trackResult.status === 'COMPLETED' ? styles.statusPillTextSuccess :
                                            trackResult.status === 'FAILED' ? styles.statusPillTextFailed : styles.statusPillTextProcessing
                                        ]}>
                                            {trackResult.status}
                                        </Text>
                                    </View>
                                </View>

                                {trackResult.bvn ? (
                                    <View style={styles.bvnFoundBox}>
                                        <Text style={styles.bvnFoundLabel}>RETRIEVED BVN</Text>
                                        <Text style={styles.bvnFoundValue}>{trackResult.bvn}</Text>
                                        <TouchableOpacity
                                            style={styles.copyPill}
                                            onPress={() => copyToClipboard(trackResult.bvn, 'bvn')}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons name={copiedBvn ? "checkmark" : "copy-outline"} size={12} color="#0B192C" />
                                            <Text style={styles.copyPillText}>{copiedBvn ? "Copied!" : "Copy BVN"}</Text>
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <View style={{ marginTop: 6, marginBottom: 4 }}>
                                        <Text style={[
                                            styles.trackPendingText,
                                            trackResult.status === 'FAILED' && { color: '#DC2626', fontWeight: '600' }
                                        ]}>
                                            {trackResult.status === 'PROCESSING' 
                                                ? "Your retrieval request is being processed. Please check back shortly."
                                                : trackResult.message}
                                        </Text>
                                        {trackResult.refunded && (
                                            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FEF2F2', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginTop: 6, borderWidth: 1, borderColor: '#FEE2E2' }}>
                                                <Ionicons name="wallet-outline" size={14} color="#DC2626" style={{ marginRight: 6 }} />
                                                <Text style={{ color: '#DC2626', fontSize: 11, fontWeight: '700' }}>Service fee automatically refunded to your wallet.</Text>
                                            </View>
                                        )}
                                    </View>
                                )}

                                {((trackResult.attachments && trackResult.attachments.length > 0) || trackResult.slip_url) && (
                                    <TouchableOpacity
                                        style={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            backgroundColor: '#059669',
                                            paddingVertical: 10,
                                            paddingHorizontal: 14,
                                            borderRadius: 8,
                                            marginTop: 10,
                                        }}
                                        onPress={() => {
                                            const url = trackResult.slip_url || trackResult.attachments[0];
                                            if (url && typeof url === 'string') Linking.openURL(url);
                                        }}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="document-text-outline" size={16} color="#ffffff" style={{ marginRight: 6 }} />
                                        <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 12 }}>Download Slip / Document</Text>
                                    </TouchableOpacity>
                                )}

                                {trackResult.searchedName && (
                                    <Text style={styles.trackMetaText}>Name: {trackResult.searchedName}</Text>
                                )}
                                {trackResult.searchedPhone && (
                                    <Text style={styles.trackMetaText}>Phone: {trackResult.searchedPhone}</Text>
                                )}
                            </View>
                        )}
                    </View>
                )}
                </Animated.View>

                {/* Successful Submission Card */}
                {submittedData && (
                    <View style={styles.successSubmitCard}>
                        <View style={styles.successHeader}>
                            <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                            <Text style={styles.successHeaderText}>Request Submitted</Text>
                        </View>
                        <Text style={styles.successDesc}>Your request is queued for processing.</Text>

                        <View style={styles.successDetailBox}>
                            <View style={styles.successRow}>
                                <Text style={styles.successRowLabel}>Request ID:</Text>
                                <Text style={styles.successRowVal}>{submittedData.requestId}</Text>
                            </View>
                            <View style={styles.successRow}>
                                <Text style={styles.successRowLabel}>Status:</Text>
                                <Text style={[styles.successRowVal, { color: '#B45309' }]}>{submittedData.status}</Text>
                            </View>
                        </View>

                        <View style={styles.successActions}>
                            <TouchableOpacity
                                style={styles.copyReqBtn}
                                onPress={() => copyToClipboard(submittedData.requestId, 'requestId')}
                                activeOpacity={0.8}
                            >
                                <Ionicons name={copiedRequestId ? "checkmark" : "copy-outline"} size={12} color="#0B192C" />
                                <Text style={styles.copyReqBtnText}>{copiedRequestId ? "Copied ID" : "Copy ID"}</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.trackNowBtn}
                                onPress={() => {
                                    setTrackQuery(submittedData.requestId);
                                    setActiveTab('track');
                                    handleCheckStatus();
                                }}
                                activeOpacity={0.8}
                            >
                                <Text style={styles.trackNowBtnText}>Track Status</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Helper Cards in Navy & Gold */}
                <View style={styles.sideCard}>
                    <View style={styles.sideCardHeader}>
                        <View style={styles.sideIconBox}>
                            <Ionicons name="server-outline" size={16} color="#D4AF37" />
                        </View>
                        <View style={{ flex: 1, marginLeft: 8 }}>
                            <Text style={styles.sideTitle}>Admin Processing</Text>
                            <Text style={styles.sideDesc}>Retrievals are processed by admin. Check history log once completed.</Text>
                        </View>
                    </View>
                    <TouchableOpacity 
                        style={styles.historyBtn}
                        onPress={() => router.push('/(app)/bvn-services/history')}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.historyBtnText}>View History</Text>
                        <Ionicons name="arrow-forward" size={13} color="#0B192C" />
                    </TouchableOpacity>
                </View>

                <View style={styles.rulesCard}>
                    <View style={styles.rulesHeader}>
                        <Ionicons name="information-circle-outline" size={14} color="#64748b" />
                        <Text style={styles.rulesHeaderText}>Important Guidelines</Text>
                    </View>
                    <Text style={styles.ruleItem}>• CRM requests require a valid screenshot proof.</Text>
                    <Text style={styles.ruleItem}>• Unsuccessful retrievals are automatically refunded to your wallet.</Text>
                </View>
            </ScrollView>

            {/* Retrieval Terms Modal */}
            <Modal
                visible={showTermsModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setShowTermsModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalIconBox}>
                            <Ionicons name="warning-outline" size={22} color="#D4AF37" />
                        </View>
                        <Text style={styles.modalTitle}>Retrieval Guidelines</Text>
                        <Text style={styles.modalBody}>
                            You are submitting a request to manually retrieve a BVN record from the database.
                        </Text>

                        <View style={styles.modalCallout}>
                            <Text style={styles.modalCalloutHeader}>CRM REQUIREMENT</Text>
                            <Text style={styles.modalCalloutText}>
                                For CRM retrievals, upload a clear screenshot as proof.
                            </Text>
                        </View>

                        <Text style={[styles.modalBody, { marginTop: 6 }]}>
                            Requests are processed by admins. You can check the final retrieved BVN in your history log.
                        </Text>

                        <TouchableOpacity
                            style={styles.modalBtn}
                            onPress={() => setShowTermsModal(false)}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.modalBtnText}>I Understand</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            <NinSpotlightGuideOverlay {...guide.overlayProps} />

            <BrandAlertModal
                visible={alertConfig.visible}
                title={alertConfig.title}
                message={alertConfig.message}
                type={alertConfig.type}
                onClose={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F1F5F9' },
    headerGradient: { paddingHorizontal: 16, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    backButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
    noticeBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(245, 166, 35, 0.2)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)' },
    noticeBadgeText: { color: '#FDE68A', fontSize: 10.5, fontWeight: '800' },
    titleText: { color: '#ffffff', fontSize: 18, fontWeight: '900' },
    subText: { color: '#94a3b8', fontSize: 11, marginTop: 1 },
    content: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
    tabBar: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 4, marginBottom: 14, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1' },
    tabItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 11 },
    tabItemActive: { backgroundColor: '#0D1B3E', borderWidth: 1, borderColor: '#F5A623' },
    tabItemText: { fontSize: 11.5, fontWeight: '800', color: '#64748b' },
    tabItemTextActive: { color: '#FFFFFF', fontWeight: '900' },
    formCard: { backgroundColor: '#ffffff', borderRadius: 22, padding: 16, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1', marginBottom: 14, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 4 },
    rowTwo: { flexDirection: 'row', alignItems: 'center' },
    inputLabel: { fontSize: 10.5, fontWeight: '900', color: '#334155', marginBottom: 6 },
    input: { borderWidth: 1.5, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, height: 46, fontSize: 13.5, fontWeight: '700', color: '#0B192C', backgroundColor: '#F8FAFC' },
    uploadBox: { borderWidth: 1.5, borderColor: 'rgba(212,175,55,0.5)', borderStyle: 'dashed', borderRadius: 14, padding: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FEF9E7', marginVertical: 6 },
    uploadText: { fontSize: 11.5, fontWeight: '800', color: '#B45309', marginTop: 4 },
    uploadPreviewContainer: { marginVertical: 6, alignItems: 'center' },
    uploadPreviewImage: { width: '100%', height: 130, borderRadius: 12, resizeMode: 'cover' },
    removeImageBtn: { flexDirection: 'row', alignItems: 'center', marginTop: 4, paddingVertical: 2 },
    removeImageText: { fontSize: 11, color: '#ef4444', fontWeight: '700', marginLeft: 4 },
    submitBtn: { backgroundColor: '#D4AF37', height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
    submitBtnText: { color: '#0B192C', fontSize: 13, fontWeight: '800' },
    trackInputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
    trackBtn: { backgroundColor: '#0D1B3E', height: 46, paddingHorizontal: 16, borderRadius: 12, borderBottomWidth: 3, borderBottomColor: '#F5A623', alignItems: 'center', justifyContent: 'center' },
    trackBtnText: { color: '#FDE68A', fontSize: 12, fontWeight: '900' },
    trackResultCard: { backgroundColor: '#FEF9E7', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    trackStatusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    trackStatusLabel: { fontSize: 11, fontWeight: '700', color: '#475569' },
    statusPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    statusPillProcessing: { backgroundColor: '#fef3c7' },
    statusPillSuccess: { backgroundColor: '#dcfce7' },
    statusPillFailed: { backgroundColor: '#fee2e2' },
    statusPillText: { fontSize: 9, fontWeight: '800' },
    statusPillTextProcessing: { color: '#d97706' },
    statusPillTextSuccess: { color: '#15803d' },
    statusPillTextFailed: { color: '#b91c1c' },
    bvnFoundBox: { backgroundColor: '#ffffff', borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', marginVertical: 6 },
    bvnFoundLabel: { fontSize: 9, fontWeight: '800', color: '#B45309', letterSpacing: 0.5 },
    bvnFoundValue: { fontSize: 18, fontWeight: '900', color: '#0B192C', letterSpacing: 2, marginVertical: 2 },
    copyPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FEF9E7', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, marginTop: 4, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    copyPillText: { fontSize: 10, fontWeight: '700', color: '#0B192C', marginLeft: 3 },
    trackPendingText: { fontSize: 11, color: '#64748b', lineHeight: 16, marginVertical: 2 },
    trackMetaText: { fontSize: 10, color: '#B45309', marginTop: 2 },
    successSubmitCard: { backgroundColor: '#ffffff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', marginBottom: 12 },
    successHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
    successHeaderText: { fontSize: 13, fontWeight: '800', color: '#10B981', marginLeft: 6 },
    successDesc: { fontSize: 11, color: '#64748b', marginBottom: 8 },
    successDetailBox: { backgroundColor: '#f8fafc', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 10 },
    successRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 1 },
    successRowLabel: { fontSize: 10, color: '#64748b' },
    successRowVal: { fontSize: 10, fontWeight: '700', color: '#0B192C' },
    successActions: { flexDirection: 'row', justifyContent: 'space-between' },
    copyReqBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FEF9E7', paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', marginRight: 4 },
    copyReqBtnText: { fontSize: 11, fontWeight: '700', color: '#0B192C', marginLeft: 3 },
    trackNowBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B192C', paddingVertical: 8, borderRadius: 6, marginLeft: 4 },
    trackNowBtnText: { fontSize: 11, fontWeight: '800', color: '#D4AF37' },
    sideCard: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1', marginBottom: 14 },
    sideCardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
    sideIconBox: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#FEF9E7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.25)' },
    sideTitle: { fontSize: 12, fontWeight: '800', color: '#0B192C' },
    sideDesc: { fontSize: 10, color: '#64748b', lineHeight: 14, marginTop: 1 },
    historyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FEF9E7', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    historyBtnText: { fontSize: 11, fontWeight: '700', color: '#0B192C' },
    rulesCard: { backgroundColor: '#ffffff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#f1f5f9' },
    rulesHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    rulesHeaderText: { fontSize: 11, fontWeight: '800', color: '#475569', marginLeft: 4 },
    ruleItem: { fontSize: 10, color: '#64748b', lineHeight: 15, marginBottom: 2 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalCard: { width: '100%', maxWidth: 360, backgroundColor: '#ffffff', borderRadius: 16, padding: 16, alignItems: 'center' },
    modalIconBox: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FEF9E7', alignItems: 'center', justifyContent: 'center', marginBottom: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    modalTitle: { fontSize: 16, fontWeight: '900', color: '#0B192C', marginBottom: 4 },
    modalBody: { fontSize: 11, color: '#475569', textAlign: 'center', lineHeight: 16 },
    modalCallout: { backgroundColor: '#FEF9E7', borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', borderRadius: 8, padding: 8, marginVertical: 8, width: '100%' },
    modalCalloutHeader: { fontSize: 10, fontWeight: '900', color: '#B45309', marginBottom: 1 },
    modalCalloutText: { fontSize: 10, color: '#78350f', lineHeight: 14 },
    modalBtn: { backgroundColor: '#0B192C', width: '100%', height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
    modalBtnText: { color: '#D4AF37', fontSize: 12, fontWeight: '800' },
});
