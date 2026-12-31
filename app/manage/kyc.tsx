import { 
    View, Text, FlatList, TouchableOpacity, Image, 
    ActivityIndicator, Alert, Modal, TextInput, RefreshControl, 
    ScrollView, Platform, KeyboardAvoidingView, useWindowDimensions 
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '../../services/supabase';
import * as Clipboard from 'expo-clipboard';
import AdminTransferQueue from '../../components/AdminTransferQueue';

// Executive Light Navy & Gold Design System Tokens
const L = {
    bg: '#F4F6FB',
    card: '#FFFFFF',
    cardBorder: 'rgba(245, 166, 35, 0.35)',
    navyHeader: '#0F172A',
    navyMid: '#1C2541',
    navyDark: '#0B132B',
    gold: '#F5A623',
    goldDk: '#D97706',
    goldAmber: '#B45309',
    goldLight: '#FEF3C7',
    goldBg: 'rgba(254, 243, 199, 0.75)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    inputBg: '#FFFFFF',
    inputBorder: '#E2E8F0',
    emerald: '#10B981',
    emeraldBg: '#ECFDF5',
    emeraldBorder: '#A7F3D0',
    rose: '#E11D48',
    roseBg: '#FFF1F2',
    roseBorder: '#FECDD3',
    blue: '#3B82F6',
    blueBg: '#EFF6FF',
    blueBorder: '#BFDBFE'
};

export default function KYCManagerScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
    const isTabletWeb = Platform.OS === 'web' && width >= 768 && width < 1024;
    
    // Core Data States
    const [kycQueue, setKycQueue] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [approvedToday, setApprovedToday] = useState(0);
    const [totalApprovedCount, setTotalApprovedCount] = useState(0);
    const [totalRejectedCount, setTotalRejectedCount] = useState(0);
    
    // Filter & Search States
    const [sectionMode, setSectionMode] = useState<'kyc' | 'transfer_requests'>('kyc');
    const [showControlsPanel, setShowControlsPanel] = useState(false);
    const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
    const [filterType, setFilterType] = useState<string>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [toastMsg, setToastMsg] = useState<string | null>(null);

    // Inspector & Rejection Modal States
    const [inspectorItem, setInspectorItem] = useState<any | null>(null);
    const [inspectorDocUrl, setInspectorDocUrl] = useState<string | null>(null);
    const [loadingDocImage, setLoadingDocImage] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [isActionProcessing, setIsActionProcessing] = useState(false);

    // Automation & Virtual Account States
    const [autoKycEnabled, setAutoKycEnabled] = useState(false);
    const [autoVirtualAccEnabled, setAutoVirtualAccEnabled] = useState(true);
    const [isBulkProcessing, setIsBulkProcessing] = useState(false);

    // KYC Verification Fee States
    const [kycFee, setKycFee] = useState<number>(150);
    const [kycFeeInput, setKycFeeInput] = useState<string>('150');
    const [kycFeeEnabled, setKycFeeEnabled] = useState<boolean>(true);
    const [isSavingKycFee, setIsSavingKycFee] = useState<boolean>(false);
    const [apiWalletAlert, setApiWalletAlert] = useState<any>(null);

    useEffect(() => {
        fetchKYCData();
        fetchAutoSettings();
    }, []);

    const fetchAutoSettings = async () => {
        try {
            const { data: kycSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'auto_kyc_verification_enabled')
                .maybeSingle();

            if (kycSetting?.value != null) {
                const val = typeof kycSetting.value === 'string' ? JSON.parse(kycSetting.value) : kycSetting.value;
                setAutoKycEnabled(Boolean(val));
            }

            const { data: dvaSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'auto_generate_virtual_account_enabled')
                .maybeSingle();

            if (dvaSetting?.value != null) {
                const val = typeof dvaSetting.value === 'string' ? JSON.parse(dvaSetting.value) : dvaSetting.value;
                setAutoVirtualAccEnabled(Boolean(val));
            }

            // Fetch KYC Verification Fee
            const { data: feeSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'kyc_verification_fee')
                .maybeSingle();

            if (feeSetting?.value != null) {
                const parsed = Number(feeSetting.value);
                if (!isNaN(parsed)) {
                    setKycFee(parsed);
                    setKycFeeInput(String(parsed));
                }
            }

            // Fetch KYC Fee Enabled
            const { data: feeEnabledSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'kyc_fee_enabled')
                .maybeSingle();

            if (feeEnabledSetting?.value != null) {
                setKycFeeEnabled(feeEnabledSetting.value === 'true' || feeEnabledSetting.value === true);
            }

            // Fetch Payvessel API Wallet Alert
            const { data: alertSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'payvessel_api_wallet_alert')
                .maybeSingle();

            if (alertSetting?.value != null) {
                const parsed = typeof alertSetting.value === 'string' ? JSON.parse(alertSetting.value) : alertSetting.value;
                if (parsed?.lowBalance) {
                    setApiWalletAlert(parsed);
                }
            }
        } catch (e) {
            console.error("Error fetching auto settings:", e);
        }
    };

    const handleSaveKycFee = async (newVal?: number) => {
        const feeToSave = newVal !== undefined ? Math.max(0, newVal) : Math.max(0, Number(kycFeeInput) || 0);
        setIsSavingKycFee(true);
        try {
            await supabase.from('app_settings').upsert({
                key: 'kyc_verification_fee',
                value: String(feeToSave),
                updated_at: new Date().toISOString()
            });
            setKycFee(feeToSave);
            setKycFeeInput(String(feeToSave));
            showToast(`KYC verification fee updated to ₦${feeToSave.toLocaleString()}! ✓`);
            Alert.alert(
                "KYC Fee Updated 💰",
                `KYC verification fee successfully set to ₦${feeToSave.toLocaleString()}.\n\nPayvessel Cost: ₦70\nNet Margin: ₦${Math.max(0, feeToSave - 70)} per KYC.`
            );
        } catch (e: any) {
            Alert.alert("Setting Error", e.message || "Failed to update KYC fee");
        } finally {
            setIsSavingKycFee(false);
        }
    };

    const handleToggleKycFeeEnabled = async (enabled: boolean) => {
        setKycFeeEnabled(enabled);
        try {
            await supabase.from('app_settings').upsert({
                key: 'kyc_fee_enabled',
                value: String(enabled),
                updated_at: new Date().toISOString()
            });
            showToast(enabled ? `KYC fee enabled (₦${kycFee})! 💰` : "KYC fee disabled (Free KYC now)!");
        } catch (e: any) {
            Alert.alert("Setting Error", e.message || "Failed to update setting");
        }
    };

    const adjustKycFee = (delta: number) => {
        const current = Number(kycFeeInput) || kycFee || 150;
        const updated = Math.max(0, current + delta);
        setKycFee(updated);
        setKycFeeInput(String(updated));
    };

    const toggleAutoKycSetting = async (newValue: boolean) => {
        setAutoKycEnabled(newValue);
        try {
            await supabase.from('app_settings').upsert({
                key: 'auto_kyc_verification_enabled',
                value: JSON.stringify(newValue),
                updated_at: new Date().toISOString()
            });
            showToast(newValue ? "Auto-KYC Verification Enabled! ⚡" : "Auto-KYC Disabled. Manual Mode Active.");
        } catch (e: any) {
            Alert.alert("Setting Error", e.message);
        }
    };

    const toggleAutoVirtualAccSetting = async (newValue: boolean) => {
        setAutoVirtualAccEnabled(newValue);
        try {
            await supabase.from('app_settings').upsert({
                key: 'auto_generate_virtual_account_enabled',
                value: JSON.stringify(newValue),
                updated_at: new Date().toISOString()
            });
            showToast(newValue ? "Auto Virtual Account Issue Enabled! 🏦" : "Auto Virtual Account Disabled.");
        } catch (e: any) {
            Alert.alert("Setting Error", e.message);
        }
    };

    const triggerVirtualAccountGeneration = async (userId: string, bvn?: string) => {
        try {
            const { data, error } = await supabase.functions.invoke('create-virtual-account', {
                body: { userId, bvn }
            });
            if (error) console.warn("Virtual account invocation warning:", error);
            return data;
        } catch (e) {
            console.error("Virtual account error:", e);
        }
    };

    const showToast = (msg: string) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 3500);
    };

    const fetchKYCData = async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('kyc_requests')
                .select('*, profiles(full_name, kyc_tier, phone, email)')
                .order('created_at', { ascending: false });

            if (error) throw error;
            setKycQueue(data || []);

            // Calculate Today's Approved Metrics
            const startOfDay = new Date();
            startOfDay.setHours(0, 0, 0, 0);
            
            const approvedTodayList = (data || []).filter(k => 
                k.status === 'approved' && new Date(k.updated_at || k.created_at) >= startOfDay
            );
            setApprovedToday(approvedTodayList.length);

            const approvedAll = (data || []).filter(k => k.status === 'approved').length;
            const rejectedAll = (data || []).filter(k => k.status === 'rejected').length;
            setTotalApprovedCount(approvedAll);
            setTotalRejectedCount(rejectedAll);

        } catch (error: any) {
            console.error("KYC Fetch error:", error);
            Alert.alert('Error', error.message || "Failed to load KYC requests");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        fetchKYCData();
    }, []);

    const copyToClipboard = (text: string, label: string) => {
        if (!text) return;
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(text);
        } else {
            Clipboard.setString(text);
        }
        showToast(`Copied ${label} to clipboard! ✨`);
    };

    // Open Inspector Modal with Signed Storage Document URL
    const openInspector = async (item: any) => {
        setInspectorItem(item);
        setInspectorDocUrl(null);
        setRejectionReason('');
        setShowRejectModal(false);

        if (item.document_url) {
            setLoadingDocImage(true);
            try {
                // If it's already a full HTTP URL
                if (item.document_url.startsWith('http')) {
                    setInspectorDocUrl(item.document_url);
                } else {
                    const { data, error } = await supabase.storage
                        .from('kyc-documents')
                        .createSignedUrl(item.document_url, 60 * 60);
                    if (data?.signedUrl) {
                        setInspectorDocUrl(data.signedUrl);
                    }
                }
            } catch (e) {
                console.log("Error resolving document image:", e);
            } finally {
                setLoadingDocImage(false);
            }
        }
    };

    const closeInspector = () => {
        setInspectorItem(null);
        setInspectorDocUrl(null);
        setShowRejectModal(false);
        setRejectionReason('');
    };

    const handleBulkAutoApprove = async () => {
        const pendingItems = kycQueue.filter(k => k.status === 'pending');
        if (pendingItems.length === 0) {
            Alert.alert("Queue Empty", "There are no pending KYC requests to approve.");
            return;
        }

        Alert.alert(
            "Bulk Auto-Approval & Virtual Accounts",
            `Are you sure you want to Auto-Approve ${pendingItems.length} pending KYC request(s) and issue Virtual Bank Accounts for each user?`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Confirm Bulk Approve",
                    style: "default",
                    onPress: async () => {
                        setIsBulkProcessing(true);
                        try {
                            let processed = 0;
                            for (const item of pendingItems) {
                                await handleAction(item, 'approved');
                                processed++;
                            }
                            showToast(`Processed ${processed} KYC requests & issued virtual accounts! 🚀`);
                            fetchKYCData();
                        } catch (e: any) {
                            Alert.alert("Bulk Approval Error", e.message);
                        } finally {
                            setIsBulkProcessing(false);
                        }
                    }
                }
            ]
        );
    };

    // Process Approval or Rejection
    const handleAction = async (request: any, status: 'approved' | 'rejected') => {
        setIsActionProcessing(true);
        try {
            // 1. Update KYC Request Status
            const updatePayload: any = { status, updated_at: new Date().toISOString() };
            if (status === 'rejected' && rejectionReason.trim()) {
                updatePayload.rejection_reason = rejectionReason.trim();
            }

            const { error: reqError } = await supabase
                .from('kyc_requests')
                .update(updatePayload)
                .eq('id', request.id);

            if (reqError) throw reqError;

            let emailSubject = "";
            let emailBody = "";

            // 2. If Approved, Upgrade User Tier
            if (status === 'approved') {
                let currentTier = request.profiles?.kyc_tier || 1;
                let targetTier = currentTier;
                
                switch (request.document_type) {
                    case 'bvn':
                    case 'nin':
                    case 'voters_card':
                    case 'drivers_license':
                        if (targetTier < 2) targetTier = 2;
                        break;
                    case 'utility_bill':
                    case 'bank_statement':
                        if (targetTier < 3) targetTier = 3;
                        break;
                    case 'face_biometric':
                    case 'liveness':
                        if (targetTier < 3) targetTier = 3;
                        break;
                    default:
                        if (targetTier < 2) targetTier = 2;
                        break;
                }

                if (targetTier > currentTier) {
                    const { error: profileError } = await supabase
                        .from('profiles')
                        .update({ kyc_tier: targetTier })
                        .eq('id', request.user_id);

                    if (profileError) {
                        console.warn("Tier upgrade warning:", profileError.message);
                    }
                }

                // 3. Auto Generate Virtual Bank Account if enabled or approved
                if (autoVirtualAccEnabled) {
                    triggerVirtualAccountGeneration(request.user_id, request.document_number);
                }

                emailSubject = "KYC Verification Approved & Virtual Account Issued! 🎉";
                emailBody = `Dear ${request.profiles?.full_name || 'User'},\n\nWe are pleased to inform you that your ${request.document_type?.toUpperCase().replace(/_/g, ' ')} verification has been successfully approved.\n\nYour account has been upgraded to Tier ${targetTier} and your dedicated Reserved Virtual Bank Account (Wema/Payvessel) has been issued for automated wallet funding.\n\nThank you for choosing Abu Mafhal Hub.`;

                await supabase.from('notifications').insert({
                    user_id: request.user_id,
                    title: "KYC Approved & Virtual Account Issued! 🎉",
                    body: `Your ${request.document_type?.toUpperCase().replace(/_/g, ' ')} verification was approved. Tier ${targetTier} & Virtual Bank Account activated!`,
                    data: { type: 'kyc_approved' }
                });

                showToast(`Verification Approved! Tier ${targetTier} & Virtual Account Issued ✨`);
            } else {
                // Rejection Logic
                const reasonText = rejectionReason.trim() ? `Reason: ${rejectionReason.trim()}` : "Reason: Document requirements not met.";
                emailSubject = "KYC Verification Declined Update ⚠️";

                // Downgrade if previously approved
                if (request.status === 'approved') {
                    await supabase.from('profiles').update({ kyc_tier: 1 }).eq('id', request.user_id);
                    emailSubject = "KYC Verification Revoked ⚠️";
                }

                emailBody = `Dear ${request.profiles?.full_name || 'User'},\n\nYour ${request.document_type?.toUpperCase().replace(/_/g, ' ')} verification request was declined.\n\n${reasonText}\n\nPlease re-submit clear documents adhering to our guidelines in the app.\n\nThank you.`;

                await supabase.from('notifications').insert({
                    user_id: request.user_id,
                    title: request.status === 'approved' ? "KYC Revoked ⚠️" : "KYC Verification Declined ❌",
                    body: `Your ${request.document_type?.toUpperCase().replace(/_/g, ' ')} verification was declined. ${reasonText}`,
                    data: { type: 'kyc_rejected' }
                });

                showToast(`Request Declined. Notification sent to user.`);
            }

            // 3. Send Email Notification
            if (request.profiles?.email && emailSubject) {
                supabase.functions.invoke('send-communication', {
                    body: {
                        type: 'email',
                        recipient: request.profiles.email,
                        recipient_mode: 'single',
                        subject: emailSubject,
                        body: emailBody
                    }
                }).then(({ error }) => {
                    if (error) console.warn("KYC email dispatch warning:", error);
                });
            }

            closeInspector();
            fetchKYCData();
        } catch (error: any) {
            Alert.alert('Error', error.message || "Failed to complete action");
        } finally {
            setIsActionProcessing(false);
        }
    };

    const getTierLabel = (type: string) => {
        switch(type) {
            case 'bvn': return 'Tier 2 (Identity)';
            case 'nin': return 'Tier 2 (Identity)';
            case 'voters_card': return 'Tier 2 (Identity)';
            case 'drivers_license': return 'Tier 2 (Identity)';
            case 'utility_bill': return 'Tier 3 (Address)';
            case 'bank_statement': return 'Tier 3 (Address)';
            case 'face_biometric': return 'Tier 3 (Face Biometric)';
            case 'liveness': return 'Tier 3 (Face Biometric)';
            default: return 'Tier 2';
        }
    };

    const targetTierNumber = (type: string) => {
        switch(type) {
            case 'bvn':
            case 'nin':
            case 'voters_card':
            case 'drivers_license': return 2;
            case 'utility_bill':
            case 'bank_statement': return 3;
            case 'face_biometric':
            case 'liveness': return 3;
            default: return 2;
        }
    };

    // Filter & Sort Logic
    const filteredQueue = useMemo(() => {
        return kycQueue.filter(item => {
            const matchesTab = activeTab === 'pending' 
                ? item.status === 'pending'
                : item.status !== 'pending';
            
            const q = searchQuery.toLowerCase().trim();
            const matchesSearch = !q || 
                item.profiles?.full_name?.toLowerCase().includes(q) || 
                item.profiles?.email?.toLowerCase().includes(q) ||
                item.profiles?.phone?.includes(q) ||
                item.document_number?.toLowerCase().includes(q);

            const matchesFilter = filterType === 'all' || item.document_type === filterType;

            return matchesTab && matchesSearch && matchesFilter;
        }).sort((a, b) => {
            const dateA = new Date(a.created_at).getTime();
            const dateB = new Date(b.created_at).getTime();
            return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
        });
    }, [kycQueue, activeTab, searchQuery, filterType, sortOrder]);

    const filters = [
        { id: 'all', label: 'All Documents' },
        { id: 'face_biometric', label: 'Face Biometric' },
        { id: 'bvn', label: 'BVN' },
        { id: 'nin', label: 'NIN' },
        { id: 'voters_card', label: 'Voters Card' },
        { id: 'drivers_license', label: 'License' },
        { id: 'utility_bill', label: 'Utility' },
        { id: 'bank_statement', label: 'Bank Stmt' },
        { id: 'liveness', label: 'Liveness' },
    ];

    const presetRejectionReasons = [
        "Blurry or unreadable photo document",
        "Document name does not match user profile",
        "Expired identification document",
        "Invalid BVN / NIN format submitted",
        "Unclear selfie or liveness verification failure"
    ];

    const pendingCount = kycQueue.filter(k => k.status === 'pending').length;

    return (
        <View style={{ flex: 1, backgroundColor: L.bg }}>
            <Stack.Screen options={{ headerShown: false }} />

            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                
                {/* Toast Notification Bar */}
                {toastMsg && (
                    <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, zIndex: 60, backgroundColor: L.navyHeader, borderColor: L.gold, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 8 }}>
                        <Ionicons name="sparkles" size={14} color={L.gold} />
                        <Text style={{ color: L.goldLight, fontWeight: 'bold', fontSize: 10, flex: 1 }}>{toastMsg}</Text>
                    </View>
                )}

                {/* 2026 Royal Navy & 24K Gold Executive Header */}
                <LinearGradient
                    colors={['#041036', '#0A1C4E', '#132968']}
                    style={{
                        paddingTop: Math.max(insets.top + 10, 18),
                        paddingBottom: 14,
                        paddingHorizontal: 16,
                        borderBottomWidth: 1.5,
                        borderColor: 'rgba(245, 184, 46, 0.45)',
                    }}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <TouchableOpacity
                            onPress={() => router.back()}
                            style={{
                                width: 38,
                                height: 38,
                                borderRadius: 12,
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                borderWidth: 1,
                                borderColor: 'rgba(245, 184, 46, 0.55)',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                        >
                            <Ionicons name="arrow-back" size={18} color="#FDE047" />
                        </TouchableOpacity>

                        <View style={{ alignItems: 'center', flex: 1, paddingHorizontal: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <Ionicons name="shield-checkmark" size={14} color="#FDE047" />
                                <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 0.2 }}>
                                    {sectionMode === 'kyc' ? 'KYC & Compliance Hub' : 'Transfer Access Queue'}
                                </Text>
                            </View>
                            <Text style={{ color: '#CBD5E1', fontSize: 10.5, marginTop: 2 }} numberOfLines={1}>
                                {sectionMode === 'kyc'
                                    ? 'Verify identities, BVN, NIN & tier upgrades'
                                    : 'Audit user activity, approve 24h lock or unlock instantly'}
                            </Text>
                        </View>

                        <TouchableOpacity
                            onPress={fetchKYCData}
                            style={{
                                width: 38,
                                height: 38,
                                borderRadius: 12,
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderWidth: 1,
                                borderColor: 'rgba(255,255,255,0.20)',
                            }}
                        >
                            <Ionicons name="refresh" size={17} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>

                    {/* Sleek Segmented Mode Switcher */}
                    <View
                        style={{
                            flexDirection: 'row',
                            backgroundColor: 'rgba(255,255,255,0.09)',
                            borderRadius: 13,
                            padding: 4,
                            marginBottom: sectionMode === 'kyc' ? 10 : 0,
                            borderWidth: 1,
                            borderColor: 'rgba(245, 184, 46, 0.35)',
                        }}
                    >
                        <TouchableOpacity
                            onPress={() => setSectionMode('kyc')}
                            activeOpacity={0.85}
                            style={{
                                flex: 1,
                                paddingVertical: 8,
                                borderRadius: 10,
                                backgroundColor: sectionMode === 'kyc' ? L.gold : 'transparent',
                                alignItems: 'center',
                                flexDirection: 'row',
                                justifyContent: 'center',
                                gap: 6,
                            }}
                        >
                            <Ionicons name="id-card" size={14} color={sectionMode === 'kyc' ? '#041036' : '#CBD5E1'} />
                            <Text style={{ fontSize: 11, fontWeight: '900', color: sectionMode === 'kyc' ? '#041036' : '#E2E8F0' }}>
                                Identity KYC
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setSectionMode('transfer_requests')}
                            activeOpacity={0.85}
                            style={{
                                flex: 1,
                                paddingVertical: 8,
                                borderRadius: 10,
                                backgroundColor: sectionMode === 'transfer_requests' ? L.gold : 'transparent',
                                alignItems: 'center',
                                flexDirection: 'row',
                                justifyContent: 'center',
                                gap: 6,
                            }}
                        >
                            <Ionicons name="shield-checkmark" size={14} color={sectionMode === 'transfer_requests' ? '#041036' : '#CBD5E1'} />
                            <Text style={{ fontSize: 11, fontWeight: '900', color: sectionMode === 'transfer_requests' ? '#041036' : '#E2E8F0' }}>
                                Transfer Queue
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {sectionMode === 'kyc' && (
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: 'rgba(255,255,255,0.10)',
                                borderRadius: 11,
                                borderWidth: 1,
                                borderColor: 'rgba(245, 184, 46, 0.35)',
                                paddingHorizontal: 11,
                                height: 38,
                            }}
                        >
                            <Ionicons name="search" size={15} color="#FDE047" />
                            <TextInput
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                placeholder="Search user name, email, BVN or NIN..."
                                placeholderTextColor="#94A3B8"
                                style={{ flex: 1, marginLeft: 8, color: '#FFFFFF', fontWeight: '600', fontSize: 12 }}
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')}>
                                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>
                    )}
                </LinearGradient>

                {sectionMode === 'transfer_requests' ? (
                    <AdminTransferQueue onShowToast={(msg) => showToast(msg)} />
                ) : (
                    <>
                {/* Collapsible Automation & Fee Control Bar (Clean & Uncluttered!) */}
                <View style={{ backgroundColor: '#07143A', borderBottomWidth: 1, borderColor: 'rgba(245, 184, 46, 0.35)' }}>
                    <TouchableOpacity
                        onPress={() => setShowControlsPanel((v) => !v)}
                        activeOpacity={0.85}
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 9,
                            paddingHorizontal: 14,
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                            <Ionicons name="options" size={14} color="#FDE047" />
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }} numberOfLines={1}>
                                Automation &amp; Fee Controls •{' '}
                                <Text style={{ color: autoKycEnabled ? '#34D399' : '#94A3B8' }}>
                                    Auto-KYC {autoKycEnabled ? 'ON' : 'OFF'}
                                </Text>
                                {' • '}
                                <Text style={{ color: '#FDE047' }}>
                                    Fee ₦{(Number(kycFeeInput) || kycFee).toLocaleString()}
                                </Text>
                            </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Text style={{ color: '#FDE047', fontSize: 10, fontWeight: '800' }}>
                                {showControlsPanel ? 'Hide' : 'Manage'}
                            </Text>
                            <Ionicons name={showControlsPanel ? 'chevron-up' : 'chevron-down'} size={14} color="#FDE047" />
                        </View>
                    </TouchableOpacity>
                </View>

                {showControlsPanel && (
                /* Master Automation & Virtual Account Control Bar */
                <View style={{ backgroundColor: '#0F172A', paddingVertical: 8, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: L.goldDk }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Ionicons name="hardware-chip-outline" size={12} color={L.gold} />
                            <Text style={{ color: L.gold, fontWeight: '900', fontSize: 9, textTransform: 'uppercase' }}>KYC Automation Engine</Text>
                        </View>

                        <TouchableOpacity 
                            onPress={handleBulkAutoApprove}
                            disabled={isBulkProcessing}
                            style={{ backgroundColor: L.gold, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, flexDirection: 'row', alignItems: 'center', gap: 2 }}
                        >
                            {isBulkProcessing ? (
                                <ActivityIndicator size="small" color="#0F172A" />
                            ) : (
                                <>
                                    <Ionicons name="flash-sharp" size={9} color="#0F172A" />
                                    <Text style={{ color: '#0F172A', fontWeight: '900', fontSize: 8, textTransform: 'uppercase' }}>Bulk Approve & Issue</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 6 }}>
                        {/* Auto-KYC Verification Toggle */}
                        <TouchableOpacity 
                            onPress={() => toggleAutoKycSetting(!autoKycEnabled)}
                            style={{
                                flex: 1, backgroundColor: autoKycEnabled ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.05)',
                                padding: 5, borderRadius: 6, borderWidth: 1,
                                borderColor: autoKycEnabled ? L.emerald : 'rgba(255,255,255,0.15)',
                                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'
                            }}
                        >
                            <View style={{ flex: 1, marginRight: 4 }}>
                                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 8 }}>Auto-Verify KYC</Text>
                                <Text style={{ color: autoKycEnabled ? L.emerald : '#94A3B8', fontSize: 7 }}>{autoKycEnabled ? '⚡ Instant Approve' : 'Manual Mode'}</Text>
                            </View>
                            <View style={{ width: 24, height: 14, borderRadius: 7, backgroundColor: autoKycEnabled ? L.emerald : '#475569', padding: 1.5, alignItems: autoKycEnabled ? 'flex-end' : 'flex-start' }}>
                                <View style={{ width: 11, height: 11, borderRadius: 5.5, backgroundColor: '#FFFFFF' }} />
                            </View>
                        </TouchableOpacity>

                        {/* Auto-Virtual Account Generation Toggle */}
                        <TouchableOpacity 
                            onPress={() => toggleAutoVirtualAccSetting(!autoVirtualAccEnabled)}
                            style={{
                                flex: 1, backgroundColor: autoVirtualAccEnabled ? 'rgba(255, 215, 0, 0.15)' : 'rgba(255,255,255,0.05)',
                                padding: 5, borderRadius: 6, borderWidth: 1,
                                borderColor: autoVirtualAccEnabled ? L.gold : 'rgba(255,255,255,0.15)',
                                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'
                            }}
                        >
                            <View style={{ flex: 1, marginRight: 4 }}>
                                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 8 }}>Auto Virtual Acc</Text>
                                <Text style={{ color: autoVirtualAccEnabled ? L.gold : '#94A3B8', fontSize: 7 }}>{autoVirtualAccEnabled ? '🏦 Wema / Payvessel' : 'Off'}</Text>
                            </View>
                            <View style={{ width: 24, height: 14, borderRadius: 7, backgroundColor: autoVirtualAccEnabled ? L.gold : '#475569', padding: 1.5, alignItems: autoVirtualAccEnabled ? 'flex-end' : 'flex-start' }}>
                                <View style={{ width: 11, height: 11, borderRadius: 5.5, backgroundColor: '#0F172A' }} />
                            </View>
                        </TouchableOpacity>
                    </View>

                    {/* Executive KYC Verification Fee Controller */}
                    <View style={{
                        marginTop: 6,
                        backgroundColor: 'rgba(255, 255, 255, 0.04)',
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: 'rgba(245, 166, 35, 0.35)',
                        padding: 8,
                    }}>
                        {/* Payvessel API Low Balance Alert Banner for Admin */}
                        {apiWalletAlert && (
                            <View style={{
                                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                borderColor: '#EF4444',
                                borderWidth: 1,
                                borderRadius: 6,
                                padding: 7,
                                marginBottom: 7,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between'
                            }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 }}>
                                    <Ionicons name="alert-circle" size={14} color="#F87171" />
                                    <Text style={{ color: '#FECACA', fontSize: 8, fontWeight: '700', flex: 1 }}>
                                        Payvessel merchant wallet balance is low. Seamless user fallback is active so users are not blocked. Please top up Payvessel dashboard.
                                    </Text>
                                </View>
                                <TouchableOpacity
                                    onPress={async () => {
                                        await supabase.from('app_settings').delete().eq('key', 'payvessel_api_wallet_alert');
                                        setApiWalletAlert(null);
                                    }}
                                    style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 }}
                                >
                                    <Text style={{ color: '#FFFFFF', fontSize: 7, fontWeight: '800' }}>DISMISS</Text>
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Title & Status Row */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <Ionicons name="cash-outline" size={13} color={L.gold} />
                                <Text style={{ color: L.gold, fontWeight: '900', fontSize: 9, textTransform: 'uppercase' }}>
                                    KYC Verification Fee Control
                                </Text>
                            </View>

                            <TouchableOpacity 
                                onPress={() => handleToggleKycFeeEnabled(!kycFeeEnabled)}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 5,
                                    backgroundColor: kycFeeEnabled ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 255, 255, 0.08)',
                                    paddingHorizontal: 6,
                                    paddingVertical: 2,
                                    borderRadius: 6,
                                    borderWidth: 1,
                                    borderColor: kycFeeEnabled ? L.emerald : '#64748B'
                                }}
                            >
                                <Text style={{ color: kycFeeEnabled ? L.emerald : '#94A3B8', fontSize: 8, fontWeight: '800' }}>
                                    {kycFeeEnabled ? 'CHARGES: ACTIVE' : 'FEE: DISABLED (FREE)'}
                                </Text>
                                <View style={{ width: 18, height: 10, borderRadius: 5, backgroundColor: kycFeeEnabled ? L.emerald : '#475569', padding: 1, alignItems: kycFeeEnabled ? 'flex-end' : 'flex-start' }}>
                                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' }} />
                                </View>
                            </TouchableOpacity>
                        </View>

                        {/* Price & Economics Row */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, backgroundColor: 'rgba(0,0,0,0.25)', padding: 6, borderRadius: 6 }}>
                            <View>
                                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
                                    <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '900' }}>
                                        ₦{(Number(kycFeeInput) || kycFee).toLocaleString()}
                                    </Text>
                                    <Text style={{ color: '#94A3B8', fontSize: 8 }}>/ verification</Text>
                                </View>
                                <Text style={{ color: '#CBD5E1', fontSize: 7, marginTop: 1 }}>
                                    Payvessel Cost: <Text style={{ color: '#F87171', fontWeight: 'bold' }}>₦70</Text> • Net Margin: <Text style={{ color: L.emerald, fontWeight: 'bold' }}>₦{Math.max(0, (Number(kycFeeInput) || kycFee) - 70)}</Text>
                                </Text>
                            </View>

                            {/* Quick Adjust Buttons */}
                            <View style={{ flexDirection: 'row', gap: 4 }}>
                                <TouchableOpacity 
                                    onPress={() => adjustKycFee(-50)}
                                    style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}
                                >
                                    <Text style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '800' }}>-50</Text>
                                </TouchableOpacity>
                                <TouchableOpacity 
                                    onPress={() => adjustKycFee(-10)}
                                    style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}
                                >
                                    <Text style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '800' }}>-10</Text>
                                </TouchableOpacity>
                                <TouchableOpacity 
                                    onPress={() => adjustKycFee(10)}
                                    style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}
                                >
                                    <Text style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '800' }}>+10</Text>
                                </TouchableOpacity>
                                <TouchableOpacity 
                                    onPress={() => adjustKycFee(50)}
                                    style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}
                                >
                                    <Text style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '800' }}>+50</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Presets & Input + Save Row */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {/* Preset Buttons */}
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, alignItems: 'center' }}>
                                {[
                                    { label: '₦0 (Free)', val: 0 },
                                    { label: '₦100', val: 100 },
                                    { label: '₦150 (Standard)', val: 150 },
                                    { label: '₦200', val: 200 },
                                    { label: '₦250', val: 250 },
                                    { label: '₦500', val: 500 },
                                ].map((p) => {
                                    const isSel = (Number(kycFeeInput) || kycFee) === p.val;
                                    return (
                                        <TouchableOpacity
                                            key={p.val}
                                            onPress={() => {
                                                setKycFeeInput(String(p.val));
                                                setKycFee(p.val);
                                            }}
                                            style={{
                                                backgroundColor: isSel ? L.gold : 'rgba(255,255,255,0.06)',
                                                paddingHorizontal: 6,
                                                paddingVertical: 3,
                                                borderRadius: 4,
                                                borderWidth: 1,
                                                borderColor: isSel ? L.gold : 'rgba(255,255,255,0.12)'
                                            }}
                                        >
                                            <Text style={{ color: isSel ? '#0F172A' : '#CBD5E1', fontSize: 8, fontWeight: '800' }}>
                                                {p.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>

                            {/* Direct Amount Input */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 5, paddingHorizontal: 6, height: 26, width: 80 }}>
                                <Text style={{ color: '#0F172A', fontSize: 9, fontWeight: '800', marginRight: 2 }}>₦</Text>
                                <TextInput
                                    value={kycFeeInput}
                                    onChangeText={(txt) => setKycFeeInput(txt.replace(/\D/g, ''))}
                                    keyboardType="numeric"
                                    placeholder="150"
                                    placeholderTextColor="#94A3B8"
                                    style={{ flex: 1, color: '#0F172A', fontSize: 9, fontWeight: '800', padding: 0 }}
                                />
                            </View>

                            {/* Save Price Button */}
                            <TouchableOpacity
                                onPress={() => handleSaveKycFee()}
                                disabled={isSavingKycFee}
                                style={{
                                    backgroundColor: L.gold,
                                    paddingHorizontal: 8,
                                    height: 26,
                                    borderRadius: 5,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexDirection: 'row',
                                    gap: 3
                                }}
                            >
                                {isSavingKycFee ? (
                                    <ActivityIndicator size="small" color="#0F172A" />
                                ) : (
                                    <>
                                        <Ionicons name="save-outline" size={10} color="#0F172A" />
                                        <Text style={{ color: '#0F172A', fontWeight: '900', fontSize: 8, textTransform: 'uppercase' }}>
                                            Save Fee
                                        </Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
                )}

                {/* Modern Metrics Summary Strip */}
                <View style={{ backgroundColor: L.card, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: L.inputBorder, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
                    <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ color: L.textMuted, fontSize: 8.5, fontWeight: '800', textTransform: 'uppercase' }}>Pending</Text>
                        <Text style={{ color: pendingCount > 0 ? L.rose : L.navyHeader, fontSize: 15, fontWeight: '900', marginTop: 1 }}>{pendingCount}</Text>
                    </View>
                    <View style={{ width: 1, height: 22, backgroundColor: L.inputBorder }} />
                    <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ color: L.textMuted, fontSize: 8.5, fontWeight: '800', textTransform: 'uppercase' }}>Today</Text>
                        <Text style={{ color: L.emerald, fontSize: 15, fontWeight: '900', marginTop: 1 }}>{approvedToday}</Text>
                    </View>
                    <View style={{ width: 1, height: 22, backgroundColor: L.inputBorder }} />
                    <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ color: L.textMuted, fontSize: 8.5, fontWeight: '800', textTransform: 'uppercase' }}>Approved</Text>
                        <Text style={{ color: L.navyHeader, fontSize: 15, fontWeight: '900', marginTop: 1 }}>{totalApprovedCount}</Text>
                    </View>
                    <View style={{ width: 1, height: 22, backgroundColor: L.inputBorder }} />
                    <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ color: L.textMuted, fontSize: 8.5, fontWeight: '800', textTransform: 'uppercase' }}>Rejected</Text>
                        <Text style={{ color: L.rose, fontSize: 15, fontWeight: '900', marginTop: 1 }}>{totalRejectedCount}</Text>
                    </View>
                </View>

                {/* Tabs & Sort Controls */}
                <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity 
                            onPress={() => setActiveTab('pending')}
                            style={{
                                paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1,
                                backgroundColor: activeTab === 'pending' ? L.navyHeader : L.card,
                                borderColor: activeTab === 'pending' ? L.navyHeader : L.inputBorder
                            }}
                        >
                            <Text style={{ fontSize: 10, fontWeight: '900', color: activeTab === 'pending' ? L.gold : L.textSecondary }}>
                                Pending Queue ({pendingCount})
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                            onPress={() => setActiveTab('history')}
                            style={{
                                paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1,
                                backgroundColor: activeTab === 'history' ? L.navyHeader : L.card,
                                borderColor: activeTab === 'history' ? L.navyHeader : L.inputBorder
                            }}
                        >
                            <Text style={{ fontSize: 10, fontWeight: '900', color: activeTab === 'history' ? L.gold : L.textSecondary }}>
                                Verification Log
                            </Text>
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity 
                        onPress={() => setSortOrder(s => s === 'desc' ? 'asc' : 'desc')}
                        style={{ backgroundColor: L.card, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: L.inputBorder, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                    >
                        <Text style={{ color: L.navyHeader, fontSize: 9, fontWeight: 'bold' }}>{sortOrder === 'desc' ? 'Newest' : 'Oldest'}</Text>
                        <Ionicons name={sortOrder === 'desc' ? "arrow-down" : "arrow-up"} size={10} color={L.navyHeader} />
                    </TouchableOpacity>
                </View>

                {/* Category Document Filters Bar */}
                <View style={{ borderBottomWidth: 1, borderColor: L.inputBorder, paddingVertical: 4 }}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ paddingHorizontal: 12 }} contentContainerStyle={{ gap: 5 }}>
                        {filters.map((f) => {
                            const isSelected = filterType === f.id;
                            return (
                                <TouchableOpacity
                                    key={f.id}
                                    onPress={() => setFilterType(f.id)}
                                    style={{
                                        paddingHorizontal: 8,
                                        paddingVertical: 3,
                                        borderRadius: 8,
                                        borderWidth: 1,
                                        backgroundColor: isSelected ? L.navyHeader : L.card,
                                        borderColor: isSelected ? L.navyHeader : L.inputBorder
                                    }}
                                >
                                    <Text style={{ fontSize: 9, fontWeight: '800', color: isSelected ? L.gold : L.textSecondary }}>
                                        {f.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>

                {/* KYC Requests List */}
                <ScrollView 
                    style={{ flex: 1, paddingHorizontal: 12, paddingTop: 8 }} 
                    contentContainerStyle={{ paddingBottom: 90 }} 
                    showsVerticalScrollIndicator={false}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={L.navyHeader} />}
                >
                    {loading && !refreshing && kycQueue.length === 0 ? (
                        <ActivityIndicator color={L.goldDk} size="small" style={{ marginTop: 30 }} />
                    ) : filteredQueue.length === 0 ? (
                        <View style={{ backgroundColor: L.card, padding: 24, borderRadius: 16, alignItems: 'center', borderWidth: 1, borderColor: L.inputBorder, marginTop: 10 }}>
                            <Ionicons name="shield-outline" size={32} color={L.textMuted} />
                            <Text style={{ color: L.navyHeader, fontWeight: '900', fontSize: 12, marginTop: 8 }}>No KYC Requests Found</Text>
                            <Text style={{ color: L.textMuted, fontSize: 10, textAlign: 'center', marginTop: 2 }}>
                                {activeTab === 'pending' ? 'All pending verification requests have been processed.' : 'No records match your active search filter.'}
                            </Text>
                        </View>
                    ) : (
                        <View style={[(isDesktopWeb || isTabletWeb) && { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }]}>
                        {filteredQueue.map((item: any, idx: number) => {
                            const isPending = item.status === 'pending';
                            const isApproved = item.status === 'approved';
                            const targetTier = targetTierNumber(item.document_type);

                            return (
                                <View 
                                    key={item.id || idx}
                                    style={{
                                        backgroundColor: L.card,
                                        borderRadius: 14,
                                        padding: 12,
                                        marginBottom: 10,
                                        borderWidth: 1,
                                        borderColor: isPending ? L.cardBorder : L.inputBorder,
                                        elevation: 2,
                                        width: (isDesktopWeb || isTabletWeb) ? '48.8%' : '100%'
                                    }}
                                >
                                    {/* Card Header Row */}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                                            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: L.navyHeader, alignItems: 'center', justifyContent: 'center' }}>
                                                <Text style={{ color: L.gold, fontWeight: '900', fontSize: 12 }}>
                                                    {item.profiles?.full_name?.[0]?.toUpperCase() || 'U'}
                                                </Text>
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ color: L.textPrimary, fontWeight: '900', fontSize: 11 }} numberOfLines={1}>
                                                    {item.profiles?.full_name || 'Anonymous User'}
                                                </Text>
                                                <Text style={{ color: L.textMuted, fontSize: 8.5 }} numberOfLines={1}>
                                                    {item.profiles?.email || item.profiles?.phone || 'No Contact'}
                                                </Text>
                                            </View>
                                        </View>

                                        {/* Status Badge */}
                                        <View style={{ 
                                            paddingHorizontal: 7, 
                                            paddingVertical: 2, 
                                            borderRadius: 6, 
                                            backgroundColor: isPending ? L.goldBg : isApproved ? L.emeraldBg : L.roseBg,
                                            borderWidth: 1,
                                            borderColor: isPending ? L.goldAmber : isApproved ? L.emeraldBorder : L.roseBorder 
                                        }}>
                                            <Text style={{ 
                                                fontSize: 8, 
                                                fontWeight: '900', 
                                                textTransform: 'uppercase',
                                                color: isPending ? L.goldAmber : isApproved ? L.emerald : L.rose 
                                            }}>
                                                {item.status}
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Document Type & Tier Upgrade Banner */}
                                    <View style={{ backgroundColor: L.bg, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: L.inputBorder, marginBottom: 8 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <Ionicons 
                                                    name={item.document_type === 'face_biometric' || item.document_type === 'liveness' ? 'scan-outline' : item.document_type === 'utility_bill' ? 'home' : 'card'} 
                                                    size={12} 
                                                    color={L.navyHeader} 
                                                />
                                                <Text style={{ color: L.navyHeader, fontWeight: '900', fontSize: 10, textTransform: 'uppercase' }}>
                                                    {item.document_type?.replace(/_/g, ' ')}
                                                </Text>
                                            </View>
                                            <View style={{ backgroundColor: L.blueBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: L.blueBorder }}>
                                                <Text style={{ color: L.blue, fontSize: 8, fontWeight: '900' }}>Upgrades to Tier {targetTier}</Text>
                                            </View>
                                        </View>

                                        {item.document_number && (
                                            <TouchableOpacity onPress={() => copyToClipboard(item.document_number, 'Doc Number')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                                                <Text style={{ color: L.textSecondary, fontSize: 9, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: 'bold' }}>
                                                    No: {item.document_number}
                                                </Text>
                                                <Ionicons name="copy-outline" size={10} color={L.textMuted} />
                                            </TouchableOpacity>
                                        )}
                                    </View>

                                    {/* Action Buttons Row */}
                                    <View style={{ flexDirection: 'row', gap: 6 }}>
                                        <TouchableOpacity 
                                            onPress={() => openInspector(item)}
                                            style={{ flex: 1, backgroundColor: L.navyHeader, paddingVertical: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, borderWidth: 1, borderColor: L.gold }}
                                        >
                                            <Ionicons name="eye-outline" size={12} color={L.gold} />
                                            <Text style={{ color: L.gold, fontWeight: '900', fontSize: 9 }}>Inspect Details</Text>
                                        </TouchableOpacity>

                                        {isPending && (
                                            <>
                                                <TouchableOpacity 
                                                    onPress={() => handleAction(item, 'approved')}
                                                    style={{ flex: 1, backgroundColor: L.emeraldBg, paddingVertical: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, borderWidth: 1, borderColor: L.emeraldBorder }}
                                                >
                                                    <Ionicons name="checkmark-circle" size={12} color={L.emerald} />
                                                    <Text style={{ color: L.emerald, fontWeight: '900', fontSize: 9 }}>Approve Tier</Text>
                                                </TouchableOpacity>

                                                <TouchableOpacity 
                                                    onPress={() => { setInspectorItem(item); setShowRejectModal(true); }}
                                                    style={{ backgroundColor: L.roseBg, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.roseBorder }}
                                                >
                                                    <Ionicons name="close-circle" size={12} color={L.rose} />
                                                </TouchableOpacity>
                                            </>
                                        )}

                                        {!isPending && isApproved && (
                                            <TouchableOpacity 
                                                onPress={() => { setInspectorItem(item); setShowRejectModal(true); }}
                                                style={{ backgroundColor: L.roseBg, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 3, borderWidth: 1, borderColor: L.roseBorder }}
                                            >
                                                <Ionicons name="alert-circle" size={10} color={L.rose} />
                                                <Text style={{ color: L.rose, fontWeight: '900', fontSize: 8 }}>Revoke</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </View>
                            );
                        })}
                        </View>
                    )}
                </ScrollView>
                </>
                )}
            </KeyboardAvoidingView>

            {/* DOCUMENT INSPECTOR MODAL */}
            <Modal visible={inspectorItem !== null && !showRejectModal} transparent animationType="fade" onRequestClose={closeInspector}>
                <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.85)', justifyContent: 'center', padding: 14 }}>
                    <View style={{ backgroundColor: L.card, borderRadius: 18, padding: 14, borderWidth: 1.5, borderColor: L.goldDk, maxHeight: '90%', width: '100%', maxWidth: 720, alignSelf: 'center' }}>
                        <ScrollView showsVerticalScrollIndicator={false}>
                            
                            {/* Modal Header */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, borderBottomWidth: 1, borderColor: L.inputBorder, paddingBottom: 6 }}>
                                <View>
                                    <Text style={{ color: L.navyHeader, fontWeight: '900', fontSize: 13 }}>KYC Inspector & Audit</Text>
                                    <Text style={{ color: L.textMuted, fontSize: 9 }}>User: {inspectorItem?.profiles?.full_name || 'System User'}</Text>
                                </View>
                                <TouchableOpacity onPress={closeInspector}>
                                    <Ionicons name="close-circle" size={20} color={L.textMuted} />
                                </TouchableOpacity>
                            </View>

                            {/* User Profile Information Card */}
                            <View style={{ backgroundColor: L.bg, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: L.inputBorder, marginBottom: 10 }}>
                                <Text style={{ color: L.navyHeader, fontWeight: '900', fontSize: 10, textTransform: 'uppercase', marginBottom: 4 }}>Applicant Details</Text>
                                <Text style={{ color: L.textSecondary, fontSize: 9, fontWeight: 'bold' }}>Email: {inspectorItem?.profiles?.email || 'N/A'}</Text>
                                <Text style={{ color: L.textSecondary, fontSize: 9, fontWeight: 'bold', marginTop: 2 }}>Phone: {inspectorItem?.profiles?.phone || 'N/A'}</Text>
                                <Text style={{ color: L.textSecondary, fontSize: 9, fontWeight: 'bold', marginTop: 2 }}>Current Tier: Tier {inspectorItem?.profiles?.kyc_tier || 1}</Text>
                                <Text style={{ color: L.goldAmber, fontSize: 9, fontWeight: '900', marginTop: 2 }}>Document Type: {inspectorItem?.document_type?.toUpperCase().replace(/_/g, ' ')}</Text>
                                {inspectorItem?.document_number && (
                                    <TouchableOpacity onPress={() => copyToClipboard(inspectorItem.document_number, 'Doc Number')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                                        <Text style={{ color: L.navyHeader, fontSize: 10, fontWeight: '900', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>Doc Number: {inspectorItem.document_number}</Text>
                                        <Ionicons name="copy-outline" size={10} color={L.goldDk} />
                                    </TouchableOpacity>
                                )}

                                {/* Direct WhatsApp / Call / SMS Action Row */}
                                {inspectorItem?.profiles?.phone && (
                                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                                        <TouchableOpacity 
                                            onPress={() => {
                                                const phone = inspectorItem.profiles.phone.replace(/\D/g, '');
                                                const formattedPhone = phone.startsWith('0') ? '234' + phone.slice(1) : phone;
                                                const url = `https://wa.me/${formattedPhone}?text=Hello%20${encodeURIComponent(inspectorItem.profiles.full_name || 'User')},%20regarding%20your%20KYC%20verification%20on%20Abu%20Mafhal%20Hub:`;
                                                if (Platform.OS === 'web') window.open(url, '_blank');
                                                else router.push(url as any);
                                            }}
                                            style={{ backgroundColor: '#25D366', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                        >
                                            <Ionicons name="logo-whatsapp" size={11} color="#FFFFFF" />
                                            <Text style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '900' }}>WhatsApp</Text>
                                        </TouchableOpacity>

                                        <TouchableOpacity 
                                            onPress={() => {
                                                copyToClipboard(inspectorItem.profiles.phone, 'Phone Number');
                                            }}
                                            style={{ backgroundColor: L.navyHeader, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                        >
                                            <Ionicons name="call" size={11} color={L.gold} />
                                            <Text style={{ color: L.gold, fontSize: 8, fontWeight: '900' }}>Copy Phone</Text>
                                        </TouchableOpacity>
                                    </View>
                                )}
                            </View>

                            {/* Document Photo Image Preview */}
                            <Text style={{ color: L.navyHeader, fontWeight: '900', fontSize: 10, textTransform: 'uppercase', marginBottom: 4 }}>Uploaded Document Attachment</Text>
                            <View style={{ height: 200, backgroundColor: L.navyHeader, borderRadius: 12, overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginBottom: 12, borderWidth: 1, borderColor: L.goldDk }}>
                                {loadingDocImage ? (
                                    <ActivityIndicator size="small" color={L.gold} />
                                ) : inspectorDocUrl ? (
                                    <Image source={{ uri: inspectorDocUrl }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                                ) : (
                                    <View style={{ alignItems: 'center', padding: 10 }}>
                                        <Ionicons name="document-text-outline" size={32} color={L.gold} />
                                        <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: 'bold', marginTop: 4 }}>No Photo Document Uploaded</Text>
                                        <Text style={{ color: '#CBD5E1', fontSize: 8 }}>Text-based verification request</Text>
                                    </View>
                                )}
                            </View>

                            {/* Action Buttons inside Modal */}
                            {inspectorItem?.status === 'pending' ? (
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    <TouchableOpacity 
                                        onPress={() => handleAction(inspectorItem, 'approved')}
                                        disabled={isActionProcessing}
                                        style={{ flex: 1, backgroundColor: L.emerald, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}
                                    >
                                        {isActionProcessing ? (
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                        ) : (
                                            <>
                                                <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
                                                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 10, textTransform: 'uppercase' }}>Approve Verification</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>

                                    <TouchableOpacity 
                                        onPress={() => setShowRejectModal(true)}
                                        disabled={isActionProcessing}
                                        style={{ flex: 1, backgroundColor: L.rose, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}
                                    >
                                        <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                                        <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 10, textTransform: 'uppercase' }}>Decline Request</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    <TouchableOpacity onPress={closeInspector} style={{ flex: 1, backgroundColor: L.navyHeader, paddingVertical: 9, borderRadius: 10, alignItems: 'center' }}>
                                        <Text style={{ color: L.gold, fontWeight: '900', fontSize: 10 }}>Close Inspector</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => setShowRejectModal(true)} style={{ backgroundColor: L.roseBg, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: L.roseBorder }}>
                                        <Text style={{ color: L.rose, fontWeight: '900', fontSize: 9 }}>Revoke Approval</Text>
                                    </TouchableOpacity>
                                </View>
                            )}

                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* REJECTION REASON MODAL */}
            <Modal visible={showRejectModal} transparent animationType="fade" onRequestClose={() => setShowRejectModal(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.85)', justifyContent: 'center', padding: 14 }}>
                    <View style={{ backgroundColor: L.card, borderRadius: 18, padding: 14, borderWidth: 1.5, borderColor: L.roseBorder, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <Text style={{ color: L.rose, fontWeight: '900', fontSize: 12 }}>Decline / Revoke Verification</Text>
                            <TouchableOpacity onPress={() => setShowRejectModal(false)}>
                                <Ionicons name="close-circle" size={18} color={L.textMuted} />
                            </TouchableOpacity>
                        </View>

                        <Text style={{ color: L.textMuted, fontSize: 9, marginBottom: 6 }}>Select or enter a reason for declining this request:</Text>

                        {/* Preset Rejection Reason Chips */}
                        <View style={{ gap: 4, marginBottom: 10 }}>
                            {presetRejectionReasons.map((preset, idx) => (
                                <TouchableOpacity 
                                    key={idx}
                                    onPress={() => setRejectionReason(preset)}
                                    style={{
                                        backgroundColor: rejectionReason === preset ? L.roseBg : L.bg,
                                        paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6,
                                        borderWidth: 1, borderColor: rejectionReason === preset ? L.roseBorder : L.inputBorder
                                    }}
                                >
                                    <Text style={{ fontSize: 8, fontWeight: 'bold', color: rejectionReason === preset ? L.rose : L.textSecondary }}>
                                        • {preset}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text style={{ color: L.textMuted, fontSize: 8, fontWeight: 'bold', marginBottom: 2 }}>Custom Reason Note:</Text>
                        <View style={{ backgroundColor: L.inputBg, borderRadius: 8, borderWidth: 1, borderColor: L.inputBorder, paddingHorizontal: 8, height: 44, marginBottom: 10 }}>
                            <TextInput
                                value={rejectionReason}
                                onChangeText={setRejectionReason}
                                placeholder="Enter reason details..."
                                placeholderTextColor="#94A3B8"
                                style={{ flex: 1, color: L.textPrimary, fontWeight: '600', fontSize: 10 }}
                            />
                        </View>

                        <TouchableOpacity 
                            onPress={() => handleAction(inspectorItem, 'rejected')}
                            disabled={isActionProcessing}
                            style={{ backgroundColor: L.rose, paddingVertical: 9, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
                        >
                            {isActionProcessing ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 10, textTransform: 'uppercase' }}>Confirm Decline & Notify User</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
}
