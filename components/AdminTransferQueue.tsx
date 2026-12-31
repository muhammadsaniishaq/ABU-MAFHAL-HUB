import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    TouchableOpacity,
    Pressable,
    ActivityIndicator,
    Modal,
    TextInput,
    RefreshControl,
    ScrollView,
    Platform,
    useWindowDimensions,
    StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../services/supabase';

const L = {
    bg: '#F3F6FB',
    card: '#FFFFFF',
    navyDark: '#041036',
    navyHeader: '#0A1C4E',
    navyMid: '#132968',
    gold: '#F5B82E',
    goldBright: '#FDE047',
    goldDk: '#D97706',
    goldAmber: '#92400E',
    goldLight: '#FEF3C7',
    textPrimary: '#0B1739',
    textSecondary: '#334155',
    textMuted: '#64748B',
    border: '#E2E8F0',
    emerald: '#059669',
    emeraldBg: '#ECFDF5',
    emeraldBorder: '#A7F3D0',
    rose: '#E11D48',
    roseBg: '#FFF1F2',
    roseBorder: '#FECDD3',
    cyan: '#0891B2',
    cyanBg: '#ECFEFF',
    cyanBorder: '#A5F3FC',
    blue: '#2563EB',
    blueBg: '#EFF6FF',
    blueBorder: '#BFDBFE',
    purple: '#7C3AED',
    purpleBg: '#F5F3FF',
};

const QUICK_REJECTION_REASONS = [
    'Unverified Identity / BVN mismatch',
    'Incomplete Source of Funds / Purpose details',
    'Suspicious or high-risk account activity detected',
    'Invalid or mismatched settlement bank details',
    'Account requires additional KYC verification',
];

interface AdminTransferQueueProps {
    onShowToast?: (msg: string) => void;
}

interface UserTxItem {
    id: string;
    type: string;
    amount: number;
    status: string;
    description: string;
    reference: string;
    created_at: string;
}

export default function AdminTransferQueue({ onShowToast }: AdminTransferQueueProps) {
    const { width } = useWindowDimensions();
    const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
    const numColumns = isDesktopWeb ? 2 : 1;

    const [requests, setRequests] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [activeFilter, setActiveFilter] = useState<'pending' | 'cooldown' | 'unlocked' | 'rejected' | 'all'>('pending');
    const [searchQuery, setSearchQuery] = useState('');

    // Inspector Modal & Live User Activity Audit States
    const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
    const [inspectorTab, setInspectorTab] = useState<'profile' | 'transactions' | 'security'>('profile');
    const [userTxs, setUserTxs] = useState<UserTxItem[]>([]);
    const [userActivitySummary, setUserActivitySummary] = useState({
        totalCount: 0,
        totalInflow: 0,
        totalOutflow: 0,
        failedCount: 0,
        transferCount: 0,
        virtualAccountsCount: 0,
    });
    const [loadingAudit, setLoadingAudit] = useState(false);

    // Cross-Platform Action Modals (Works 100% on Android, iOS & Web!)
    const [approveTarget, setApproveTarget] = useState<any | null>(null);
    const [approvalMode, setApprovalMode] = useState<'24h' | 'instant'>('24h');
    const [unlockNowTarget, setUnlockNowTarget] = useState<any | null>(null);
    const [revokeTarget, setRevokeTarget] = useState<any | null>(null);
    const [rejectTarget, setRejectTarget] = useState<any | null>(null);
    const [rejectionReason, setRejectionReason] = useState('');
    const [isActionProcessing, setIsActionProcessing] = useState(false);
    const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

    const notify = useCallback(
        (msg: string, type: 'success' | 'error' = 'success') => {
            setActionBanner({ type, msg });
            if (onShowToast) onShowToast(msg);
            setTimeout(() => {
                setActionBanner((prev) => (prev?.msg === msg ? null : prev));
            }, 4500);
        },
        [onShowToast]
    );

    const fetchRequests = useCallback(async () => {
        try {
            setLoading(true);
            const { data, error } = await supabase
                .from('transfer_activation_requests')
                .select(`
                    *,
                    profiles:user_id (
                        id,
                        full_name,
                        email,
                        phone,
                        kyc_tier,
                        balance,
                        status,
                        created_at,
                        phone_verified,
                        transfer_status,
                        transfer_approved,
                        transfer_approved_at,
                        transfer_unlock_at,
                        transfer_rejection_reason
                    )
                `)
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Error fetching transfer activation requests:', error);
                notify(`Could not load queue: ${error.message}`, 'error');
            } else {
                setRequests(data || []);
            }
        } catch (e: any) {
            console.error('Exception fetching transfer activation requests:', e);
            notify(e?.message || 'Error loading transfer applications.', 'error');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [notify]);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    // Load live transactions & activity audit whenever an applicant is opened
    const loadUserAudit = useCallback(async (userId: string) => {
        if (!userId) return;
        setLoadingAudit(true);
        try {
            const [txRes, vaRes] = await Promise.all([
                supabase
                    .from('transactions')
                    .select('id, type, amount, status, description, reference, created_at')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(50),
                supabase
                    .from('virtual_accounts')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', userId),
            ]);

            const list: UserTxItem[] = (txRes.data || []).map((t: any) => ({
                id: String(t.id),
                type: String(t.type || 'transaction'),
                amount: Number(t.amount || 0),
                status: String(t.status || 'completed'),
                description: String(t.description || t.type || 'Transaction'),
                reference: String(t.reference || t.id || '').slice(0, 24),
                created_at: String(t.created_at || ''),
            }));

            let totalInflow = 0;
            let totalOutflow = 0;
            let failedCount = 0;
            let transferCount = 0;

            list.forEach((t) => {
                const st = t.status.toLowerCase();
                const tp = t.type.toLowerCase();
                if (st.includes('fail') || st.includes('declin') || st.includes('cancel')) {
                    failedCount++;
                    return;
                }
                if (tp === 'deposit' || tp === 'credit' || tp === 'refund' || tp === 'referral') {
                    totalInflow += t.amount;
                } else {
                    totalOutflow += t.amount;
                }
                if (tp.includes('transfer') || tp === 'withdrawal' || tp === 'p2p') {
                    transferCount++;
                }
            });

            setUserTxs(list);
            setUserActivitySummary({
                totalCount: list.length,
                totalInflow,
                totalOutflow,
                failedCount,
                transferCount,
                virtualAccountsCount: vaRes.count || 0,
            });
        } catch (err) {
            console.warn('Audit load warning:', err);
        } finally {
            setLoadingAudit(false);
        }
    }, []);

    const openApplicantInspector = (item: any, initialTab: 'profile' | 'transactions' | 'security' = 'profile') => {
        setSelectedRequest(item);
        setInspectorTab(initialTab);
        setUserTxs([]);
        loadUserAudit(item.user_id);
    };

    const getStatusClassification = (item: any) => {
        const reqStatus = String(item.status || '').toLowerCase();
        const profile = item.profiles;
        if (reqStatus === 'rejected' || profile?.transfer_status === 'rejected') {
            return 'rejected';
        }
        if (reqStatus === 'approved' || profile?.transfer_approved === true) {
            const unlockTime = profile?.transfer_unlock_at ? new Date(profile.transfer_unlock_at).getTime() : 0;
            if (Date.now() < unlockTime) {
                return 'cooldown';
            }
            return 'unlocked';
        }
        return 'pending';
    };

    const formatCooldownTime = (unlockAt: string | null) => {
        if (!unlockAt) return '24h 00m';
        const diffMs = new Date(unlockAt).getTime() - Date.now();
        if (diffMs <= 0) return 'Unlocked';
        const totalMinutes = Math.floor(diffMs / (1000 * 60));
        const hours = Math.floor(totalMinutes / 60);
        const mins = totalMinutes % 60;
        return `${hours}h ${mins}m left`;
    };

    const metrics = useMemo(() => {
        let pending = 0;
        let cooldown = 0;
        let unlocked = 0;
        let rejected = 0;
        requests.forEach((r) => {
            const c = getStatusClassification(r);
            if (c === 'pending') pending++;
            else if (c === 'cooldown') cooldown++;
            else if (c === 'unlocked') unlocked++;
            else if (c === 'rejected') rejected++;
        });
        return { pending, cooldown, unlocked, rejected, total: requests.length };
    }, [requests]);

    const filteredRequests = useMemo(() => {
        return requests.filter((item) => {
            const classification = getStatusClassification(item);
            if (activeFilter !== 'all' && classification !== activeFilter) return false;

            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const haystack = [
                    item.full_name,
                    item.profiles?.full_name,
                    item.email,
                    item.profiles?.email,
                    item.phone,
                    item.profiles?.phone,
                    item.occupation,
                    item.employer_business_name,
                    item.id_number,
                    item.bvn,
                    item.account_category,
                    item.destination_bank,
                    item.destination_account_number,
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [requests, activeFilter, searchQuery]);

    // ── GUARANTEED CROSS-PLATFORM APPROVE HANDLER ──
    const executeApprove = async () => {
        if (!approveTarget || isActionProcessing) return;
        const item = approveTarget;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

        try {
            setIsActionProcessing(true);
            const { data: { user } } = await supabase.auth.getUser();
            const now = new Date();
            const unlockTime =
                approvalMode === 'instant'
                    ? now
                    : new Date(now.getTime() + 24 * 60 * 60 * 1000);

            const { error: reqErr } = await supabase
                .from('transfer_activation_requests')
                .update({
                    status: 'approved',
                    reviewed_by: user?.id || null,
                    reviewed_at: now.toISOString(),
                    admin_notes:
                        approvalMode === 'instant'
                            ? 'Approved with Instant VIP Unlock via Admin Compliance Console.'
                            : 'Approved via Admin Compliance Console with mandatory 24-hour security cooldown.',
                    updated_at: now.toISOString(),
                })
                .eq('id', item.id);

            if (reqErr) throw reqErr;

            const { error: profErr } = await supabase
                .from('profiles')
                .update({
                    kyc_tier: Math.max(Number(item.profiles?.kyc_tier || 1), 3),
                    transfer_status: 'approved',
                    transfer_approved: true,
                    transfer_approved_at: now.toISOString(),
                    transfer_unlock_at: unlockTime.toISOString(),
                    transfer_rejection_reason: null,
                })
                .eq('id', item.user_id);

            if (profErr) throw profErr;

            await supabase
                .from('notifications')
                .insert({
                    user_id: item.user_id,
                    title: approvalMode === 'instant' ? '✅ Transfer Access Unlocked!' : '🛡️ Transfer Application Approved',
                    body:
                        approvalMode === 'instant'
                            ? 'Congratulations! Your transfer access has been approved and unlocked immediately.'
                            : 'Your transfer access application has been approved by compliance. For your account security, transfers will unlock in 24 hours.',
                    data: { type: 'transfer_approved', unlock_at: unlockTime.toISOString() },
                })
                .then(() => {}, () => {});

            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            const applicantName = item.full_name || item.profiles?.full_name || 'Applicant';
            notify(
                approvalMode === 'instant'
                    ? `✓ Approved & unlocked immediately for ${applicantName}!`
                    : `✓ Approved for ${applicantName} (24h security cooldown active).`,
                'success'
            );
            setApproveTarget(null);
            setSelectedRequest(null);
            await fetchRequests();
        } catch (e: any) {
            console.error('Approve error:', e);
            notify(`Approval failed: ${e?.message || 'Check admin permissions.'}`, 'error');
        } finally {
            setIsActionProcessing(false);
        }
    };

    // ── GUARANTEED CROSS-PLATFORM REJECT HANDLER ──
    const executeReject = async () => {
        if (!rejectTarget || isActionProcessing) return;
        const item = rejectTarget;
        const reason = rejectionReason.trim() || 'Compliance requirements not met or unverified details.';

        try {
            setIsActionProcessing(true);
            const { data: { user } } = await supabase.auth.getUser();
            const now = new Date();

            const { error: reqErr } = await supabase
                .from('transfer_activation_requests')
                .update({
                    status: 'rejected',
                    reviewed_by: user?.id || null,
                    reviewed_at: now.toISOString(),
                    admin_notes: reason,
                    updated_at: now.toISOString(),
                })
                .eq('id', item.id);

            if (reqErr) throw reqErr;

            const { error: profErr } = await supabase
                .from('profiles')
                .update({
                    transfer_status: 'rejected',
                    transfer_approved: false,
                    transfer_rejection_reason: reason,
                })
                .eq('id', item.user_id);

            if (profErr) throw profErr;

            await supabase
                .from('notifications')
                .insert({
                    user_id: item.user_id,
                    title: '⚠️ Transfer Application Declined',
                    body: `Your transfer access application was declined. Reason: ${reason}. You may re-apply with accurate details.`,
                    data: { type: 'transfer_rejected', reason },
                })
                .then(() => {}, () => {});

            notify(`Application declined for ${item.full_name || 'applicant'}. User notified.`, 'success');
            setRejectTarget(null);
            setRejectionReason('');
            setSelectedRequest(null);
            await fetchRequests();
        } catch (e: any) {
            notify(`Rejection failed: ${e?.message || 'Unable to decline application.'}`, 'error');
        } finally {
            setIsActionProcessing(false);
        }
    };

    // ── CONVERT 24H COOLDOWN TO INSTANT UNLOCK ──
    const executeInstantUnlock = async () => {
        if (!unlockNowTarget || isActionProcessing) return;
        const item = unlockNowTarget;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

        try {
            setIsActionProcessing(true);
            const now = new Date();

            const { error: profErr } = await supabase
                .from('profiles')
                .update({
                    kyc_tier: Math.max(Number(item.profiles?.kyc_tier || 1), 3),
                    transfer_status: 'approved',
                    transfer_approved: true,
                    transfer_unlock_at: now.toISOString(),
                    transfer_rejection_reason: null,
                })
                .eq('id', item.user_id);

            if (profErr) throw profErr;

            await supabase
                .from('transfer_activation_requests')
                .update({
                    status: 'approved',
                    admin_notes: '24-hour cooldown bypassed — unlocked instantly by Admin.',
                    updated_at: now.toISOString(),
                })
                .eq('id', item.id);

            await supabase
                .from('notifications')
                .insert({
                    user_id: item.user_id,
                    title: '⚡ Transfer Access Unlocked Immediately!',
                    body: 'Your 24-hour security cooldown has been lifted by compliance. You can now send Bank & Wallet transfers immediately.',
                    data: { type: 'transfer_unlocked_instantly', unlock_at: now.toISOString() },
                })
                .then(() => {}, () => {});

            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            notify(`⚡ Unlocked instantly for ${item.full_name || item.profiles?.full_name || 'user'}!`, 'success');
            setUnlockNowTarget(null);
            setSelectedRequest(null);
            await fetchRequests();
        } catch (e: any) {
            notify(`Instant unlock failed: ${e?.message || 'Unable to unlock.'}`, 'error');
        } finally {
            setIsActionProcessing(false);
        }
    };

    // ── GUARANTEED CROSS-PLATFORM REVOKE HANDLER ──
    const executeRevoke = async () => {
        if (!revokeTarget || isActionProcessing) return;
        const item = revokeTarget;

        try {
            setIsActionProcessing(true);
            const now = new Date();

            const { error: profErr } = await supabase
                .from('profiles')
                .update({
                    transfer_status: 'rejected',
                    transfer_approved: false,
                    transfer_rejection_reason: 'Revoked by compliance administration.',
                })
                .eq('id', item.user_id);

            if (profErr) throw profErr;

            await supabase
                .from('transfer_activation_requests')
                .update({
                    status: 'rejected',
                    admin_notes: 'Transfer privileges revoked by compliance administration.',
                    updated_at: now.toISOString(),
                })
                .eq('id', item.id);

            await supabase
                .from('notifications')
                .insert({
                    user_id: item.user_id,
                    title: '🔒 Transfer Privileges Suspended',
                    body: 'Your transfer access has been suspended by compliance administration. Please contact support.',
                    data: { type: 'transfer_revoked' },
                })
                .then(() => {}, () => {});

            notify(`Transfer access revoked for ${item.full_name || 'user'}.`, 'success');
            setRevokeTarget(null);
            setSelectedRequest(null);
            await fetchRequests();
        } catch (e: any) {
            notify(`Revoke failed: ${e?.message || 'Unable to revoke privileges.'}`, 'error');
        } finally {
            setIsActionProcessing(false);
        }
    };

    const getInitials = (name: string) => {
        const parts = String(name || 'U').trim().split(/\s+/);
        return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
    };

    const renderRequestCard = ({ item }: { item: any }) => {
        const classification = getStatusClassification(item);
        const profile = item.profiles;
        const displayName = item.full_name || profile?.full_name || 'Applicant';
        const displayContact = item.email || profile?.email || item.phone || profile?.phone || 'No contact';
        const walletBal = Number(profile?.balance || 0);
        const cooldownRemaining = formatCooldownTime(profile?.transfer_unlock_at);

        return (
            <View
                style={[
                    s.card,
                    {
                        borderColor:
                            classification === 'pending'
                                ? 'rgba(245, 184, 46, 0.7)'
                                : classification === 'unlocked'
                                ? L.emeraldBorder
                                : L.border,
                        flex: numColumns > 1 ? 1 / numColumns : undefined,
                    },
                ]}
            >
                {/* Top Identity Row */}
                <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => openApplicantInspector(item, 'profile')}
                    style={s.cardHeaderRow}
                >
                    <LinearGradient colors={['#0A1C4E', '#1D3A8A']} style={s.avatarCircle}>
                        <Text style={s.avatarTxt}>{getInitials(displayName)}</Text>
                    </LinearGradient>

                    <View style={{ flex: 1, marginLeft: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <Text style={s.applicantName} numberOfLines={1}>
                                {displayName}
                            </Text>
                            <View style={s.tierChip}>
                                <Text style={s.tierChipTxt}>TIER {profile?.kyc_tier ?? 3}</Text>
                            </View>
                            {item.bvn ? (
                                <View style={s.bvnChip}>
                                    <Text style={s.bvnChipTxt}>BVN ✓</Text>
                                </View>
                            ) : null}
                            {item.pep_declared ? (
                                <View style={s.pepChip}>
                                    <Text style={s.pepChipTxt}>PEP ⚠</Text>
                                </View>
                            ) : null}
                        </View>
                        <Text style={s.contactSub} numberOfLines={1}>
                            {displayContact}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 }}>
                            <Text style={s.walletMiniTxt}>
                                Wallet: ₦{walletBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </Text>
                            <Text style={s.dateMiniTxt}>
                                • {new Date(item.created_at).toLocaleDateString()}
                            </Text>
                        </View>
                    </View>

                    {/* Status Badge */}
                    <View
                        style={[
                            s.statusPill,
                            classification === 'pending'
                                ? { backgroundColor: L.goldLight, borderColor: L.goldDk }
                                : classification === 'cooldown'
                                ? { backgroundColor: L.cyanBg, borderColor: L.cyan }
                                : classification === 'unlocked'
                                ? { backgroundColor: L.emeraldBg, borderColor: L.emeraldBorder }
                                : { backgroundColor: L.roseBg, borderColor: L.roseBorder },
                        ]}
                    >
                        <Ionicons
                            name={
                                classification === 'pending'
                                    ? 'time'
                                    : classification === 'cooldown'
                                    ? 'hourglass'
                                    : classification === 'unlocked'
                                    ? 'shield-checkmark'
                                    : 'close-circle'
                            }
                            size={11}
                            color={
                                classification === 'pending'
                                    ? L.goldAmber
                                    : classification === 'cooldown'
                                    ? L.cyan
                                    : classification === 'unlocked'
                                    ? L.emerald
                                    : L.rose
                            }
                        />
                        <Text
                            style={[
                                s.statusPillTxt,
                                {
                                    color:
                                        classification === 'pending'
                                            ? L.goldAmber
                                            : classification === 'cooldown'
                                            ? L.cyan
                                            : classification === 'unlocked'
                                            ? L.emerald
                                            : L.rose,
                                },
                            ]}
                        >
                            {classification === 'pending'
                                ? 'PENDING'
                                : classification === 'cooldown'
                                ? cooldownRemaining.toUpperCase()
                                : classification === 'unlocked'
                                ? 'ACTIVE'
                                : 'DECLINED'}
                        </Text>
                    </View>
                </TouchableOpacity>

                {/* Compact Compliance Details Box */}
                <View style={s.infoBox}>
                    <View style={s.infoLine}>
                        <Text style={s.infoLbl}>Occupation</Text>
                        <Text style={s.infoVal} numberOfLines={1}>
                            {item.occupation || 'Individual'}{item.employer_business_name ? ` • ${item.employer_business_name}` : ''}
                        </Text>
                    </View>
                    <View style={s.infoLine}>
                        <Text style={s.infoLbl}>Source of Funds</Text>
                        <Text style={s.infoVal} numberOfLines={1}>{item.source_of_funds || 'Not specified'}</Text>
                    </View>
                    <View style={s.infoLine}>
                        <Text style={s.infoLbl}>Purpose</Text>
                        <Text style={s.infoVal} numberOfLines={1}>{item.purpose || 'Personal Transfers'}</Text>
                    </View>
                    <View style={s.infoLine}>
                        <Text style={s.infoLbl}>Est. Monthly Vol.</Text>
                        <Text style={[s.infoVal, { color: L.emerald, fontWeight: '900' }]} numberOfLines={1}>
                            {item.estimated_monthly_volume ? `₦${item.estimated_monthly_volume}` : 'Standard'}
                        </Text>
                    </View>
                </View>

                {/* Action Bar: Inspect Activity + Approve / Decline / Revoke */}
                <View style={s.cardActionsRow}>
                    <TouchableOpacity
                        onPress={() => openApplicantInspector(item, 'transactions')}
                        activeOpacity={0.82}
                        style={s.auditBtn}
                    >
                        <Ionicons name="pulse" size={13} color={L.blue} />
                        <Text style={s.auditBtnTxt}>Audit Activity</Text>
                    </TouchableOpacity>

                    <View style={{ flexDirection: 'row', gap: 6 }}>
                        {classification === 'pending' && (
                            <>
                                <TouchableOpacity
                                    onPress={() => {
                                        setRejectTarget(item);
                                        setRejectionReason('');
                                    }}
                                    activeOpacity={0.82}
                                    style={s.declineBtn}
                                >
                                    <Ionicons name="close" size={13} color={L.rose} />
                                    <Text style={s.declineBtnTxt}>Decline</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => {
                                        setApprovalMode('24h');
                                        setApproveTarget(item);
                                    }}
                                    activeOpacity={0.85}
                                    style={s.approveBtnOuter}
                                >
                                    <LinearGradient colors={['#0A1C4E', '#16327C']} style={s.approveBtnGrad}>
                                        <Ionicons name="shield-checkmark" size={13} color={L.goldBright} />
                                        <Text style={s.approveBtnTxt}>Approve</Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            </>
                        )}

                        {classification === 'cooldown' && (
                            <TouchableOpacity
                                onPress={() => setUnlockNowTarget(item)}
                                activeOpacity={0.85}
                                style={s.approveBtnOuter}
                            >
                                <LinearGradient colors={['#059669', '#047857']} style={s.approveBtnGrad}>
                                    <Ionicons name="flash" size={12} color="#FEF08A" />
                                    <Text style={[s.approveBtnTxt, { color: '#FFFFFF' }]}>Unlock Now</Text>
                                </LinearGradient>
                            </TouchableOpacity>
                        )}

                        {(classification === 'cooldown' || classification === 'unlocked') && (
                            <TouchableOpacity
                                onPress={() => setRevokeTarget(item)}
                                activeOpacity={0.82}
                                style={s.declineBtn}
                            >
                                <Ionicons name="lock-closed" size={12} color={L.rose} />
                                <Text style={s.declineBtnTxt}>Revoke</Text>
                            </TouchableOpacity>
                        )}

                        <TouchableOpacity
                            onPress={() => openApplicantInspector(item, 'profile')}
                            activeOpacity={0.82}
                            style={s.detailsBtn}
                        >
                            <Text style={s.detailsBtnTxt}>Full Profile</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    };

    const selectedClass = selectedRequest ? getStatusClassification(selectedRequest) : 'pending';
    const selectedProfile = selectedRequest?.profiles;

    return (
        <View style={{ flex: 1, backgroundColor: L.bg }}>
            {/* Live Feedback Banner */}
            {actionBanner && (
                <View
                    style={[
                        s.feedbackBanner,
                        {
                            backgroundColor: actionBanner.type === 'success' ? L.emeraldBg : L.roseBg,
                            borderColor: actionBanner.type === 'success' ? L.emeraldBorder : L.roseBorder,
                        },
                    ]}
                >
                    <Ionicons
                        name={actionBanner.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
                        size={16}
                        color={actionBanner.type === 'success' ? L.emerald : L.rose}
                    />
                    <Text
                        style={{
                            flex: 1,
                            fontSize: 11.5,
                            fontWeight: '800',
                            color: actionBanner.type === 'success' ? '#065F46' : '#9F1239',
                        }}
                    >
                        {actionBanner.msg}
                    </Text>
                </View>
            )}

            {/* Executive Royal Navy KPI Summary Bar */}
            <LinearGradient colors={['#041036', '#0D225E']} style={s.kpiStrip}>
                <View style={s.kpiCell}>
                    <Text style={s.kpiLbl}>PENDING</Text>
                    <Text style={[s.kpiNum, { color: metrics.pending > 0 ? L.goldBright : '#94A3B8' }]}>
                        {metrics.pending}
                    </Text>
                </View>
                <View style={s.kpiDiv} />
                <View style={s.kpiCell}>
                    <Text style={s.kpiLbl}>24H LOCK</Text>
                    <Text style={[s.kpiNum, { color: '#38BDF8' }]}>{metrics.cooldown}</Text>
                </View>
                <View style={s.kpiDiv} />
                <View style={s.kpiCell}>
                    <Text style={s.kpiLbl}>ACTIVE</Text>
                    <Text style={[s.kpiNum, { color: '#34D399' }]}>{metrics.unlocked}</Text>
                </View>
                <View style={s.kpiDiv} />
                <View style={s.kpiCell}>
                    <Text style={s.kpiLbl}>DECLINED</Text>
                    <Text style={[s.kpiNum, { color: '#FB7185' }]}>{metrics.rejected}</Text>
                </View>
            </LinearGradient>

            {/* Search & Filter Controls */}
            <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
                <View style={s.searchBox}>
                    <Ionicons name="search" size={15} color={L.goldDk} />
                    <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search applicant name, phone, email, occupation, BVN..."
                        placeholderTextColor={L.textMuted}
                        style={s.searchInput}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={16} color={L.textMuted} />
                        </TouchableOpacity>
                    )}
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, paddingVertical: 8 }}
                >
                    {[
                        { key: 'pending', label: `Pending (${metrics.pending})`, color: L.gold },
                        { key: 'cooldown', label: `24h Cooldown (${metrics.cooldown})`, color: L.cyan },
                        { key: 'unlocked', label: `Active (${metrics.unlocked})`, color: L.emerald },
                        { key: 'rejected', label: `Declined (${metrics.rejected})`, color: L.rose },
                        { key: 'all', label: `All (${metrics.total})`, color: '#94A3B8' },
                    ].map((tab) => {
                        const active = activeFilter === tab.key;
                        return (
                            <TouchableOpacity
                                key={tab.key}
                                onPress={() => setActiveFilter(tab.key as any)}
                                style={[
                                    s.filterPill,
                                    active && { backgroundColor: L.navyHeader, borderColor: tab.color },
                                ]}
                            >
                                <Text
                                    style={[
                                        s.filterPillTxt,
                                        active && { color: tab.key === 'pending' ? L.goldBright : '#FFFFFF' },
                                    ]}
                                >
                                    {tab.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* Main List */}
            {loading && !refreshing ? (
                <View style={s.centerBox}>
                    <ActivityIndicator size="large" color={L.navyHeader} />
                    <Text style={s.centerSub}>Loading Transfer Compliance Queue...</Text>
                </View>
            ) : (
                <FlatList
                    data={filteredRequests}
                    keyExtractor={(item) => String(item.id)}
                    renderItem={renderRequestCard}
                    numColumns={numColumns}
                    key={numColumns}
                    columnWrapperStyle={numColumns > 1 ? { gap: 10 } : undefined}
                    contentContainerStyle={{ padding: 12, paddingBottom: 80 }}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => {
                                setRefreshing(true);
                                fetchRequests();
                            }}
                            colors={[L.navyHeader, L.gold]}
                        />
                    }
                    ListEmptyComponent={
                        <View style={s.emptyBox}>
                            <View style={s.emptyIcon}>
                                <Ionicons name="shield-checkmark-outline" size={32} color={L.goldDk} />
                            </View>
                            <Text style={s.emptyTitle}>No Applications in This Queue</Text>
                            <Text style={s.emptySub}>
                                Switch tabs above or pull down to refresh live transfer activation requests.
                            </Text>
                        </View>
                    }
                />
            )}

            {/* ── EXECUTIVE APPLICANT INSPECTOR & LIVE ACTIVITY AUDIT MODAL ── */}
            <Modal
                visible={Boolean(selectedRequest)}
                transparent
                animationType="slide"
                onRequestClose={() => setSelectedRequest(null)}
            >
                <View style={s.modalBackdrop}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedRequest(null)} />
                    {selectedRequest && (
                        <View style={s.inspectorSheet}>
                            {/* Modal Navy Header */}
                            <LinearGradient colors={['#041036', '#0E2463']} style={s.inspectorHeader}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    <View style={s.inspectorAvatar}>
                                        <Text style={s.inspectorAvatarTxt}>
                                            {getInitials(selectedRequest.full_name || selectedProfile?.full_name || 'U')}
                                        </Text>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.inspectorName} numberOfLines={1}>
                                            {selectedRequest.full_name || selectedProfile?.full_name || 'Applicant'}
                                        </Text>
                                        <Text style={s.inspectorEmail} numberOfLines={1}>
                                            {selectedRequest.email || selectedProfile?.email || selectedRequest.phone}
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity
                                    onPress={() => setSelectedRequest(null)}
                                    style={s.inspectorClose}
                                >
                                    <Ionicons name="close" size={18} color="#FFFFFF" />
                                </TouchableOpacity>
                            </LinearGradient>

                            {/* 3-Tab Switcher: Application & KYC | Transactions & Activity | Risk & Security */}
                            <View style={s.inspectorTabBar}>
                                {[
                                    { key: 'profile', label: 'KYC & Details', icon: 'person-outline' },
                                    { key: 'transactions', label: `Activity (${userActivitySummary.totalCount})`, icon: 'pulse-outline' },
                                    { key: 'security', label: 'Risk & Lock', icon: 'shield-checkmark-outline' },
                                ].map((t) => {
                                    const active = inspectorTab === t.key;
                                    return (
                                        <TouchableOpacity
                                            key={t.key}
                                            onPress={() => setInspectorTab(t.key as any)}
                                            style={[s.inspectorTabBtn, active && s.inspectorTabBtnActive]}
                                        >
                                            <Ionicons
                                                name={t.icon as any}
                                                size={13}
                                                color={active ? L.navyHeader : L.textMuted}
                                            />
                                            <Text style={[s.inspectorTabTxt, active && { color: L.navyHeader }]}>
                                                {t.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <ScrollView style={{ maxHeight: 430 }} contentContainerStyle={{ padding: 14 }}>
                                {inspectorTab === 'profile' && (
                                    <View style={{ gap: 10 }}>
                                        {/* Wallet & Tier Quick Strip */}
                                        <View style={s.auditMiniStrip}>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>WALLET BALANCE</Text>
                                                <Text style={[s.auditMiniVal, { color: L.navyHeader }]}>
                                                    ₦{Number(selectedProfile?.balance || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                                </Text>
                                            </View>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>KYC TIER</Text>
                                                <Text style={[s.auditMiniVal, { color: L.goldDk }]}>
                                                    Tier {selectedProfile?.kyc_tier ?? 3}
                                                </Text>
                                            </View>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>ACCOUNT STATUS</Text>
                                                <Text style={[s.auditMiniVal, { color: L.emerald }]}>
                                                    {String(selectedProfile?.status || 'active').toUpperCase()}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={s.detailCard}>
                                            <Text style={s.detailSectionTitle}>APPLICANT & IDENTITY PROFILE</Text>
                                            {[
                                                ['Full Name', selectedRequest.full_name || selectedProfile?.full_name],
                                                ['Email Address', selectedRequest.email || selectedProfile?.email],
                                                ['Phone Number', selectedRequest.phone || selectedProfile?.phone],
                                                ['Account Category', selectedRequest.account_category || 'Individual'],
                                                ['BVN Provided', selectedRequest.bvn || 'Verified on Profile'],
                                                ['ID Type / Number', [selectedRequest.id_type, selectedRequest.id_number].filter(Boolean).join(' • ') || 'Verified'],
                                                ['Occupation', selectedRequest.occupation],
                                                ['Employer / Business', selectedRequest.employer_business_name],
                                                ['CAC Number', selectedRequest.cac_number],
                                                ['Primary Source of Funds', selectedRequest.source_of_funds],
                                                ['Primary Purpose', selectedRequest.purpose],
                                                ['Est. Monthly Volume', selectedRequest.estimated_monthly_volume ? `₦${selectedRequest.estimated_monthly_volume}` : null],
                                                ['Average Transaction', selectedRequest.average_transaction_amount ? `₦${selectedRequest.average_transaction_amount}` : null],
                                                ['Settlement Bank', selectedRequest.destination_bank],
                                                ['Settlement Account', selectedRequest.destination_account_number],
                                                ['Next of Kin', selectedRequest.next_of_kin_name ? `${selectedRequest.next_of_kin_name} (${selectedRequest.next_of_kin_relationship || 'Kin'})` : null],
                                                ['Next of Kin Phone', selectedRequest.next_of_kin_phone],
                                                ['Submitted On', selectedRequest.created_at ? new Date(selectedRequest.created_at).toLocaleString() : null],
                                            ]
                                                .filter(([, v]) => Boolean(v))
                                                .map(([k, v]) => (
                                                    <View key={String(k)} style={s.detailRow}>
                                                        <Text style={s.detailKey}>{k}</Text>
                                                        <Text style={s.detailVal}>{String(v)}</Text>
                                                    </View>
                                                ))}
                                        </View>
                                    </View>
                                )}

                                {inspectorTab === 'transactions' && (
                                    <View style={{ gap: 10 }}>
                                        {/* Live Financial Activity Summary */}
                                        <View style={s.auditMiniStrip}>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>INFLOWS</Text>
                                                <Text style={[s.auditMiniVal, { color: L.emerald }]}>
                                                    +₦{userActivitySummary.totalInflow.toLocaleString('en-NG')}
                                                </Text>
                                            </View>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>OUTFLOWS</Text>
                                                <Text style={[s.auditMiniVal, { color: L.navyHeader }]}>
                                                    -₦{userActivitySummary.totalOutflow.toLocaleString('en-NG')}
                                                </Text>
                                            </View>
                                            <View style={s.auditMiniCell}>
                                                <Text style={s.auditMiniLbl}>FAILED TXS</Text>
                                                <Text style={[s.auditMiniVal, { color: userActivitySummary.failedCount > 3 ? L.rose : L.textSecondary }]}>
                                                    {userActivitySummary.failedCount}
                                                </Text>
                                            </View>
                                        </View>

                                        {loadingAudit ? (
                                            <View style={{ padding: 28, alignItems: 'center' }}>
                                                <ActivityIndicator size="small" color={L.navyHeader} />
                                                <Text style={{ fontSize: 11, color: L.textMuted, marginTop: 8 }}>
                                                    Loading user transactions &amp; activities...
                                                </Text>
                                            </View>
                                        ) : userTxs.length === 0 ? (
                                            <View style={s.detailCard}>
                                                <Text style={{ fontSize: 12, fontWeight: '800', color: L.textSecondary, textAlign: 'center' }}>
                                                    No transactions recorded for this user yet.
                                                </Text>
                                                <Text style={{ fontSize: 10.5, color: L.textMuted, textAlign: 'center', marginTop: 4 }}>
                                                    New account with zero prior transaction history.
                                                </Text>
                                            </View>
                                        ) : (
                                            <View style={s.detailCard}>
                                                <Text style={s.detailSectionTitle}>
                                                    RECENT TRANSACTIONS &amp; ACTIVITIES ({userTxs.length})
                                                </Text>
                                                {userTxs.map((tx) => {
                                                    const st = tx.status.toLowerCase();
                                                    const isOk = st.includes('succ') || st.includes('comp');
                                                    const isFail = st.includes('fail') || st.includes('declin');
                                                    const isIn = ['deposit', 'credit', 'refund', 'referral'].includes(tx.type.toLowerCase());
                                                    return (
                                                        <View key={tx.id} style={s.txRow}>
                                                            <View
                                                                style={[
                                                                    s.txIcon,
                                                                    { backgroundColor: isIn ? L.emeraldBg : L.blueBg },
                                                                ]}
                                                            >
                                                                <Ionicons
                                                                    name={isIn ? 'arrow-down' : 'arrow-up'}
                                                                    size={13}
                                                                    color={isIn ? L.emerald : L.blue}
                                                                />
                                                            </View>
                                                            <View style={{ flex: 1 }}>
                                                                <Text style={s.txDesc} numberOfLines={1}>
                                                                    {tx.description}
                                                                </Text>
                                                                <Text style={s.txSub} numberOfLines={1}>
                                                                    {tx.type.toUpperCase()} • {tx.created_at ? new Date(tx.created_at).toLocaleString() : ''}
                                                                </Text>
                                                            </View>
                                                            <View style={{ alignItems: 'flex-end' }}>
                                                                <Text
                                                                    style={[
                                                                        s.txAmt,
                                                                        { color: isIn ? L.emerald : L.navyHeader },
                                                                    ]}
                                                                >
                                                                    {isIn ? '+' : '-'}₦{tx.amount.toLocaleString('en-NG')}
                                                                </Text>
                                                                <Text
                                                                    style={{
                                                                        fontSize: 8.5,
                                                                        fontWeight: '900',
                                                                        color: isOk ? L.emerald : isFail ? L.rose : L.goldDk,
                                                                    }}
                                                                >
                                                                    {tx.status.toUpperCase()}
                                                                </Text>
                                                            </View>
                                                        </View>
                                                    );
                                                })}
                                            </View>
                                        )}
                                    </View>
                                )}

                                {inspectorTab === 'security' && (
                                    <View style={s.detailCard}>
                                        <Text style={s.detailSectionTitle}>COMPLIANCE &amp; SECURITY AUDIT</Text>
                                        {[
                                            ['Current Clearance', selectedClass.toUpperCase()],
                                            ['PEP Declaration', selectedRequest.pep_declared ? 'YES — High Risk ⚠️' : 'No (Standard)'],
                                            ['Phone Verified', selectedProfile?.phone_verified ? 'Verified ✓' : 'Not Verified'],
                                            ['Virtual Accounts Linked', String(userActivitySummary.virtualAccountsCount)],
                                            ['Prior Transfers Count', String(userActivitySummary.transferCount)],
                                            ['Failed Transactions', String(userActivitySummary.failedCount)],
                                            ['Account Joined', selectedProfile?.created_at ? new Date(selectedProfile.created_at).toLocaleDateString() : 'Unknown'],
                                            ['Unlock Scheduled', selectedProfile?.transfer_unlock_at ? new Date(selectedProfile.transfer_unlock_at).toLocaleString() : 'Not scheduled'],
                                            ['Compliance Notes', selectedRequest.admin_notes || selectedProfile?.transfer_rejection_reason || 'None'],
                                        ].map(([k, v]) => (
                                            <View key={String(k)} style={s.detailRow}>
                                                <Text style={s.detailKey}>{k}</Text>
                                                <Text style={s.detailVal}>{String(v)}</Text>
                                            </View>
                                        ))}
                                    </View>
                                )}
                            </ScrollView>

                            {/* Sticky Bottom Compliance Action Bar */}
                            <View style={s.inspectorFooter}>
                                {selectedClass === 'pending' ? (
                                    <>
                                        <TouchableOpacity
                                            onPress={() => {
                                                setRejectTarget(selectedRequest);
                                                setRejectionReason('');
                                            }}
                                            style={s.footerDeclineBtn}
                                        >
                                            <Ionicons name="close-circle-outline" size={16} color={L.rose} />
                                            <Text style={s.footerDeclineTxt}>Decline</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => {
                                                setApprovalMode('24h');
                                                setApproveTarget(selectedRequest);
                                            }}
                                            style={s.footerApproveOuter}
                                        >
                                            <LinearGradient colors={['#041036', '#0E2463']} style={s.footerApproveGrad}>
                                                <Ionicons name="shield-checkmark" size={16} color={L.goldBright} />
                                                <Text style={s.footerApproveTxt}>Approve Transfer Access</Text>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </>
                                ) : selectedClass === 'cooldown' ? (
                                    <>
                                        <TouchableOpacity
                                            onPress={() => setRevokeTarget(selectedRequest)}
                                            style={s.footerDeclineBtn}
                                        >
                                            <Ionicons name="lock-closed" size={15} color={L.rose} />
                                            <Text style={s.footerDeclineTxt}>Revoke</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => setUnlockNowTarget(selectedRequest)}
                                            style={s.footerApproveOuter}
                                        >
                                            <LinearGradient colors={['#059669', '#047857']} style={s.footerApproveGrad}>
                                                <Ionicons name="flash" size={16} color="#FEF08A" />
                                                <Text style={[s.footerApproveTxt, { color: '#FFFFFF' }]}>Unlock Instantly Now</Text>
                                            </LinearGradient>
                                        </TouchableOpacity>
                                    </>
                                ) : selectedClass === 'unlocked' ? (
                                    <TouchableOpacity
                                        onPress={() => setRevokeTarget(selectedRequest)}
                                        style={[s.footerDeclineBtn, { flex: 1 }]}
                                    >
                                        <Ionicons name="lock-closed" size={15} color={L.rose} />
                                        <Text style={s.footerDeclineTxt}>Revoke / Suspend Transfer Access</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity
                                        onPress={() => {
                                            setApprovalMode('24h');
                                            setApproveTarget(selectedRequest);
                                        }}
                                        style={s.footerApproveOuter}
                                    >
                                        <LinearGradient colors={['#041036', '#0E2463']} style={s.footerApproveGrad}>
                                            <Ionicons name="refresh" size={15} color={L.goldBright} />
                                            <Text style={s.footerApproveTxt}>Re-Approve Applicant</Text>
                                        </LinearGradient>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    )}
                </View>
            </Modal>

            {/* ── CROSS-PLATFORM APPROVE CONFIRMATION MODAL (Works 100% on Android, iOS & Web!) ── */}
            <Modal
                visible={Boolean(approveTarget)}
                transparent
                animationType="fade"
                onRequestClose={() => !isActionProcessing && setApproveTarget(null)}
            >
                <View style={s.modalBackdrop}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => !isActionProcessing && setApproveTarget(null)} />
                    {approveTarget && (
                        <View style={s.confirmCard}>
                            <LinearGradient colors={['#041036', '#0D225E']} style={s.confirmHeader}>
                                <Ionicons name="shield-checkmark" size={22} color={L.goldBright} />
                                <Text style={s.confirmHeaderTitle}>Approve Transfer Access</Text>
                            </LinearGradient>

                            <View style={{ padding: 16 }}>
                                <Text style={s.confirmBody}>
                                    Confirm transfer clearance for{' '}
                                    <Text style={{ fontWeight: '900', color: L.navyHeader }}>
                                        {approveTarget.full_name || approveTarget.profiles?.full_name}
                                    </Text>
                                    . Choose activation security mode:
                                </Text>

                                <TouchableOpacity
                                    onPress={() => setApprovalMode('24h')}
                                    style={[s.modeOption, approvalMode === '24h' && s.modeOptionActive]}
                                >
                                    <Ionicons
                                        name={approvalMode === '24h' ? 'radio-button-on' : 'radio-button-off'}
                                        size={18}
                                        color={approvalMode === '24h' ? L.navyHeader : L.textMuted}
                                    />
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.modeTitle}>Standard 24-Hour Security Lock (Recommended)</Text>
                                        <Text style={s.modeSub}>
                                            Mandatory 24h fraud-prevention cooldown before transfers unlock.
                                        </Text>
                                    </View>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setApprovalMode('instant')}
                                    style={[s.modeOption, approvalMode === 'instant' && s.modeOptionActive]}
                                >
                                    <Ionicons
                                        name={approvalMode === 'instant' ? 'radio-button-on' : 'radio-button-off'}
                                        size={18}
                                        color={approvalMode === 'instant' ? L.emerald : L.textMuted}
                                    />
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.modeTitle}>Instant VIP Unlock (0h Cooldown)</Text>
                                        <Text style={s.modeSub}>
                                            Immediately unlocks Bank &amp; Wallet Transfers for verified trusted user.
                                        </Text>
                                    </View>
                                </TouchableOpacity>

                                <View style={s.confirmBtnRow}>
                                    <TouchableOpacity
                                        onPress={() => setApproveTarget(null)}
                                        disabled={isActionProcessing}
                                        style={s.cancelModalBtn}
                                    >
                                        <Text style={s.cancelModalTxt}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={executeApprove}
                                        disabled={isActionProcessing}
                                        style={s.confirmApproveOuter}
                                    >
                                        <LinearGradient colors={['#059669', '#047857']} style={s.confirmApproveGrad}>
                                            {isActionProcessing ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <>
                                                    <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
                                                    <Text style={s.confirmApproveTxt}>
                                                        {approvalMode === 'instant' ? 'Approve Now' : 'Approve (24h)'}
                                                    </Text>
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}
                </View>
            </Modal>

            {/* ── CROSS-PLATFORM REJECT MODAL ── */}
            <Modal
                visible={Boolean(rejectTarget)}
                transparent
                animationType="fade"
                onRequestClose={() => !isActionProcessing && setRejectTarget(null)}
            >
                <View style={s.modalBackdrop}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => !isActionProcessing && setRejectTarget(null)} />
                    {rejectTarget && (
                        <View style={s.confirmCard}>
                            <LinearGradient colors={['#881337', '#BE123C']} style={s.confirmHeader}>
                                <Ionicons name="close-circle" size={22} color="#FFFFFF" />
                                <Text style={s.confirmHeaderTitle}>Decline Application</Text>
                            </LinearGradient>

                            <View style={{ padding: 16 }}>
                                <Text style={s.confirmBody}>
                                    Select or type a reason for declining{' '}
                                    <Text style={{ fontWeight: '900', color: L.navyHeader }}>
                                        {rejectTarget.full_name || rejectTarget.profiles?.full_name}
                                    </Text>
                                    :
                                </Text>

                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                                    {QUICK_REJECTION_REASONS.map((r) => (
                                        <TouchableOpacity
                                            key={r}
                                            onPress={() => setRejectionReason(r)}
                                            style={[
                                                s.reasonChip,
                                                rejectionReason === r && { backgroundColor: L.roseBg, borderColor: L.rose },
                                            ]}
                                        >
                                            <Text
                                                style={{
                                                    fontSize: 10,
                                                    fontWeight: '700',
                                                    color: rejectionReason === r ? L.rose : L.textSecondary,
                                                }}
                                            >
                                                {r}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <TextInput
                                    value={rejectionReason}
                                    onChangeText={setRejectionReason}
                                    placeholder="Enter compliance reason..."
                                    placeholderTextColor={L.textMuted}
                                    multiline
                                    numberOfLines={3}
                                    style={s.reasonInput}
                                />

                                <View style={s.confirmBtnRow}>
                                    <TouchableOpacity
                                        onPress={() => setRejectTarget(null)}
                                        disabled={isActionProcessing}
                                        style={s.cancelModalBtn}
                                    >
                                        <Text style={s.cancelModalTxt}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={executeReject}
                                        disabled={isActionProcessing}
                                        style={[s.confirmApproveOuter, { backgroundColor: L.rose, borderRadius: 12 }]}
                                    >
                                        <View style={s.confirmApproveGrad}>
                                            {isActionProcessing ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <Text style={s.confirmApproveTxt}>Confirm Decline</Text>
                                            )}
                                        </View>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}
                </View>
            </Modal>

            {/* ── CROSS-PLATFORM INSTANT UNLOCK (BYPASS 24H LOCK) MODAL ── */}
            <Modal
                visible={Boolean(unlockNowTarget)}
                transparent
                animationType="fade"
                onRequestClose={() => !isActionProcessing && setUnlockNowTarget(null)}
            >
                <View style={s.modalBackdrop}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => !isActionProcessing && setUnlockNowTarget(null)} />
                    {unlockNowTarget && (
                        <View style={s.confirmCard}>
                            <LinearGradient colors={['#047857', '#059669']} style={s.confirmHeader}>
                                <Ionicons name="flash" size={20} color="#FEF08A" />
                                <Text style={s.confirmHeaderTitle}>Unlock Transfers Instantly?</Text>
                            </LinearGradient>

                            <View style={{ padding: 16 }}>
                                <Text style={s.confirmBody}>
                                    Bypass the remaining 24-hour security cooldown and unlock Bank &amp; Wallet Transfers immediately for{' '}
                                    <Text style={{ fontWeight: '900', color: L.navyHeader }}>
                                        {unlockNowTarget.full_name || unlockNowTarget.profiles?.full_name}
                                    </Text>
                                    ?
                                </Text>

                                <View style={s.confirmBtnRow}>
                                    <TouchableOpacity
                                        onPress={() => setUnlockNowTarget(null)}
                                        disabled={isActionProcessing}
                                        style={s.cancelModalBtn}
                                    >
                                        <Text style={s.cancelModalTxt}>Keep 24h Lock</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={executeInstantUnlock}
                                        disabled={isActionProcessing}
                                        style={s.confirmApproveOuter}
                                    >
                                        <LinearGradient colors={['#059669', '#047857']} style={s.confirmApproveGrad}>
                                            {isActionProcessing ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <>
                                                    <Ionicons name="flash" size={15} color="#FEF08A" />
                                                    <Text style={s.confirmApproveTxt}>Unlock Now</Text>
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}
                </View>
            </Modal>

            {/* ── CROSS-PLATFORM REVOKE MODAL ── */}
            <Modal
                visible={Boolean(revokeTarget)}
                transparent
                animationType="fade"
                onRequestClose={() => !isActionProcessing && setRevokeTarget(null)}
            >
                <View style={s.modalBackdrop}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => !isActionProcessing && setRevokeTarget(null)} />
                    {revokeTarget && (
                        <View style={s.confirmCard}>
                            <LinearGradient colors={['#881337', '#BE123C']} style={s.confirmHeader}>
                                <Ionicons name="lock-closed" size={20} color="#FFFFFF" />
                                <Text style={s.confirmHeaderTitle}>Revoke Transfer Access</Text>
                            </LinearGradient>

                            <View style={{ padding: 16 }}>
                                <Text style={s.confirmBody}>
                                    Immediately lock and suspend transfer privileges for{' '}
                                    <Text style={{ fontWeight: '900', color: L.navyHeader }}>
                                        {revokeTarget.full_name || revokeTarget.profiles?.full_name}
                                    </Text>
                                    ? They will not be able to send funds until re-approved.
                                </Text>

                                <View style={s.confirmBtnRow}>
                                    <TouchableOpacity
                                        onPress={() => setRevokeTarget(null)}
                                        disabled={isActionProcessing}
                                        style={s.cancelModalBtn}
                                    >
                                        <Text style={s.cancelModalTxt}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={executeRevoke}
                                        disabled={isActionProcessing}
                                        style={[s.confirmApproveOuter, { backgroundColor: L.rose, borderRadius: 12 }]}
                                    >
                                        <View style={s.confirmApproveGrad}>
                                            {isActionProcessing ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <Text style={s.confirmApproveTxt}>Revoke Now</Text>
                                            )}
                                        </View>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}
                </View>
            </Modal>
        </View>
    );
}

const s = StyleSheet.create({
    feedbackBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginHorizontal: 12,
        marginTop: 8,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 12,
        borderWidth: 1,
    },
    kpiStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 11,
        paddingHorizontal: 10,
        borderBottomWidth: 1.5,
        borderBottomColor: 'rgba(245, 184, 46, 0.35)',
    },
    kpiCell: { flex: 1, alignItems: 'center' },
    kpiLbl: { color: '#CBD5E1', fontSize: 8.5, fontWeight: '800', letterSpacing: 0.7 },
    kpiNum: { fontSize: 16, fontWeight: '900', marginTop: 2 },
    kpiDiv: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.14)' },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: L.border,
        paddingHorizontal: 12,
        height: 40,
        gap: 8,
    },
    searchInput: { flex: 1, color: L.textPrimary, fontSize: 12, fontWeight: '600' },
    filterPill: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: L.border,
    },
    filterPillTxt: { fontSize: 10.5, fontWeight: '800', color: L.textSecondary },
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 13,
        marginBottom: 10,
        borderWidth: 1.2,
        shadowColor: '#0A1C4E',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3,
    },
    cardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
    avatarCircle: {
        width: 40,
        height: 40,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.2,
        borderColor: L.gold,
    },
    avatarTxt: { color: L.goldBright, fontSize: 13.5, fontWeight: '900' },
    applicantName: { fontSize: 13.5, fontWeight: '900', color: L.textPrimary },
    tierChip: {
        backgroundColor: L.goldLight,
        paddingHorizontal: 6,
        paddingVertical: 1.5,
        borderRadius: 5,
        borderWidth: 0.8,
        borderColor: L.goldDk,
    },
    tierChipTxt: { fontSize: 8.5, fontWeight: '900', color: L.goldAmber },
    bvnChip: {
        backgroundColor: L.emeraldBg,
        paddingHorizontal: 5,
        paddingVertical: 1.5,
        borderRadius: 5,
        borderWidth: 0.8,
        borderColor: L.emeraldBorder,
    },
    bvnChipTxt: { fontSize: 8.5, fontWeight: '900', color: L.emerald },
    pepChip: {
        backgroundColor: L.roseBg,
        paddingHorizontal: 5,
        paddingVertical: 1.5,
        borderRadius: 5,
        borderWidth: 0.8,
        borderColor: L.roseBorder,
    },
    pepChipTxt: { fontSize: 8.5, fontWeight: '900', color: L.rose },
    contactSub: { fontSize: 10.5, color: L.textMuted, marginTop: 2 },
    walletMiniTxt: { fontSize: 10, fontWeight: '800', color: L.navyHeader },
    dateMiniTxt: { fontSize: 9.5, color: L.textMuted },
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        borderWidth: 1,
    },
    statusPillTxt: { fontSize: 8.5, fontWeight: '900' },
    infoBox: {
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        padding: 10,
        gap: 5,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: '#EEF2F7',
    },
    infoLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    infoLbl: { fontSize: 10.5, color: L.textMuted, fontWeight: '600' },
    infoVal: { fontSize: 10.5, color: L.textPrimary, fontWeight: '800', flex: 1, textAlign: 'right' },
    cardActionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        flexWrap: 'wrap',
    },
    auditBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: L.blueBg,
        borderWidth: 1,
        borderColor: L.blueBorder,
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
    },
    auditBtnTxt: { fontSize: 10, fontWeight: '900', color: L.blue },
    declineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: L.roseBg,
        borderWidth: 1,
        borderColor: L.roseBorder,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
    },
    declineBtnTxt: { fontSize: 10, fontWeight: '900', color: L.rose },
    approveBtnOuter: { borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: L.gold },
    approveBtnGrad: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 11,
        paddingVertical: 6,
    },
    approveBtnTxt: { fontSize: 10, fontWeight: '900', color: L.goldBright },
    detailsBtn: {
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: L.border,
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
    },
    detailsBtnTxt: { fontSize: 10, fontWeight: '800', color: L.textSecondary },
    centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36 },
    centerSub: { marginTop: 10, fontSize: 12, fontWeight: '700', color: L.textMuted },
    emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 54, paddingHorizontal: 24 },
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: L.goldLight,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    emptyTitle: { fontSize: 15, fontWeight: '900', color: L.textPrimary },
    emptySub: { fontSize: 12, color: L.textMuted, textAlign: 'center', marginTop: 5, lineHeight: 18 },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(4, 16, 54, 0.72)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 14,
    },
    inspectorSheet: {
        width: '100%',
        maxWidth: 520,
        backgroundColor: '#FFFFFF',
        borderRadius: 22,
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: 'rgba(245, 184, 46, 0.55)',
    },
    inspectorHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 14,
    },
    inspectorAvatar: {
        width: 40,
        height: 40,
        borderRadius: 13,
        backgroundColor: 'rgba(245, 184, 46, 0.18)',
        borderWidth: 1.2,
        borderColor: L.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },
    inspectorAvatarTxt: { color: L.goldBright, fontSize: 14, fontWeight: '900' },
    inspectorName: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
    inspectorEmail: { color: '#CBD5E1', fontSize: 11, marginTop: 1 },
    inspectorClose: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(255,255,255,0.14)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    inspectorTabBar: {
        flexDirection: 'row',
        backgroundColor: '#F1F5F9',
        padding: 4,
        gap: 4,
        borderBottomWidth: 1,
        borderBottomColor: L.border,
    },
    inspectorTabBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 8,
        borderRadius: 10,
    },
    inspectorTabBtnActive: {
        backgroundColor: '#FFFFFF',
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 4,
        elevation: 2,
    },
    inspectorTabTxt: { fontSize: 11, fontWeight: '800', color: L.textMuted },
    auditMiniStrip: {
        flexDirection: 'row',
        gap: 8,
    },
    auditMiniCell: {
        flex: 1,
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        padding: 10,
        borderWidth: 1,
        borderColor: L.border,
        alignItems: 'center',
    },
    auditMiniLbl: { fontSize: 8.5, fontWeight: '800', color: L.textMuted, letterSpacing: 0.4 },
    auditMiniVal: { fontSize: 12.5, fontWeight: '900', marginTop: 3 },
    detailCard: {
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        padding: 12,
        borderWidth: 1,
        borderColor: L.border,
    },
    detailSectionTitle: {
        fontSize: 9.5,
        fontWeight: '900',
        color: L.goldDk,
        letterSpacing: 0.8,
        marginBottom: 8,
    },
    detailRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
        gap: 10,
    },
    detailKey: { fontSize: 11, color: L.textMuted, fontWeight: '600' },
    detailVal: { fontSize: 11.5, color: L.textPrimary, fontWeight: '800', flex: 1, textAlign: 'right' },
    txRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    txIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    txDesc: { fontSize: 11.5, fontWeight: '800', color: L.textPrimary },
    txSub: { fontSize: 9.5, color: L.textMuted, marginTop: 1 },
    txAmt: { fontSize: 11.5, fontWeight: '900' },
    inspectorFooter: {
        flexDirection: 'row',
        gap: 8,
        padding: 12,
        borderTopWidth: 1,
        borderTopColor: L.border,
        backgroundColor: '#FFFFFF',
    },
    footerDeclineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        backgroundColor: L.roseBg,
        borderWidth: 1,
        borderColor: L.roseBorder,
        paddingVertical: 11,
        paddingHorizontal: 14,
        borderRadius: 12,
    },
    footerDeclineTxt: { fontSize: 12, fontWeight: '900', color: L.rose },
    footerApproveOuter: { flex: 1, borderRadius: 12, overflow: 'hidden', borderWidth: 1.2, borderColor: L.gold },
    footerApproveGrad: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 11,
    },
    footerApproveTxt: { fontSize: 12.5, fontWeight: '900', color: L.goldBright },
    confirmCard: {
        width: '100%',
        maxWidth: 420,
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        overflow: 'hidden',
        borderWidth: 1.2,
        borderColor: 'rgba(245, 184, 46, 0.5)',
    },
    confirmHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 14,
    },
    confirmHeaderTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
    confirmBody: { fontSize: 12.5, color: L.textSecondary, lineHeight: 19, marginBottom: 12 },
    modeOption: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 11,
        borderRadius: 12,
        borderWidth: 1.2,
        borderColor: L.border,
        backgroundColor: '#F8FAFC',
        marginBottom: 8,
    },
    modeOptionActive: {
        borderColor: L.navyHeader,
        backgroundColor: '#EFF6FF',
    },
    modeTitle: { fontSize: 12, fontWeight: '900', color: L.textPrimary },
    modeSub: { fontSize: 10.5, color: L.textMuted, marginTop: 2, lineHeight: 15 },
    reasonChip: {
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: L.border,
        backgroundColor: '#F8FAFC',
    },
    reasonInput: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: L.border,
        borderRadius: 12,
        padding: 10,
        fontSize: 12,
        color: L.textPrimary,
        minHeight: 72,
        textAlignVertical: 'top',
        marginBottom: 12,
    },
    confirmBtnRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
    cancelModalBtn: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        borderRadius: 12,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: L.border,
    },
    cancelModalTxt: { fontSize: 12.5, fontWeight: '800', color: L.textSecondary },
    confirmApproveOuter: { flex: 1.3, borderRadius: 12, overflow: 'hidden' },
    confirmApproveGrad: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 11,
    },
    confirmApproveTxt: { fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' },
});
