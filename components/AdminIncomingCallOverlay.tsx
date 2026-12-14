import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Modal,
    Image,
    Platform,
    Vibration,
    Linking,
    AppState,
    Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { supabase } from '../services/supabase';
import { buildLiveKitMeetUrl } from '../services/livekit';

const CALL_BG_PORTRAIT = require('../assets/images/ceo.jpg');

interface AdminIncomingCallOverlayProps {
    userId?: string | null;
    isAdmin: boolean;
}

export default function AdminIncomingCallOverlay({ userId, isAdmin }: AdminIncomingCallOverlayProps) {
    const insets = useSafeAreaInsets();
    const router = useRouter();

    const [isAgentOrAdmin, setIsAgentOrAdmin] = useState(isAdmin);
    const [activeCall, setActiveCall] = useState<any | null>(null);
    const [busy, setBusy] = useState(false);
    const [callSeconds, setCallSeconds] = useState(0);
    const [isMuted, setIsMuted] = useState(false);
    const [isSpeaker, setIsSpeaker] = useState(true);
    const [isOnHold, setIsOnHold] = useState(false);
    const [livekitUrl, setLivekitUrl] = useState<string | null>(null);

    const dismissedCallIdsRef = useRef<Set<string>>(new Set());
    const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Verify if current user is an admin or registered call_center_agent
    useEffect(() => {
        if (!userId) {
            setIsAgentOrAdmin(false);
            setActiveCall(null);
            return;
        }
        if (isAdmin) {
            setIsAgentOrAdmin(true);
            return;
        }
        let mounted = true;
        supabase
            .from('call_center_agents')
            .select('id')
            .eq('user_id', userId)
            .maybeSingle()
            .then(
                ({ data }) => {
                    if (mounted) setIsAgentOrAdmin(Boolean(data?.id));
                },
                () => {}
            );
        return () => {
            mounted = false;
        };
    }, [userId, isAdmin]);

    const stopRingingFeedback = useCallback(() => {
        if (ringIntervalRef.current) {
            clearInterval(ringIntervalRef.current);
            ringIntervalRef.current = null;
        }
        if (Platform.OS !== 'web') {
            try {
                Vibration.cancel();
            } catch {}
        }
    }, []);

    const startRingingFeedback = useCallback(() => {
        stopRingingFeedback();
        if (Platform.OS !== 'web') {
            try {
                Vibration.vibrate([450, 900], true);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            } catch {}
            ringIntervalRef.current = setInterval(() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            }, 1500);
        }
    }, [stopRingingFeedback]);

    const fetchActiveCallForMe = useCallback(async () => {
        if (!userId || !isAgentOrAdmin) return;
        try {
            const { data } = await supabase
                .from('voice_calls')
                .select('*')
                .in('status', ['ringing', 'connected'])
                .order('created_at', { ascending: false })
                .limit(5);

            const rows = data || [];
            // Prioritize calls explicitly assigned to this user; if admin, also pick up unassigned/admin-routed ringing calls
            const mine =
                rows.find(c => c.assigned_agent_user_id === userId && !dismissedCallIdsRef.current.has(c.id)) ||
                (isAdmin
                    ? rows.find(c => c.status === 'ringing' && !dismissedCallIdsRef.current.has(c.id))
                    : null);

            if (mine) {
                setActiveCall((prev: any) => {
                    if (prev?.id === mine.id && prev?.status === mine.status) return prev;
                    if (mine.status === 'connected' && prev?.id !== mine.id) {
                        setCallSeconds(0);
                    }
                    return mine;
                });
            } else {
                setActiveCall(null);
                setLivekitUrl(null);
            }
        } catch {}
    }, [userId, isAgentOrAdmin, isAdmin]);

    // Realtime subscription + AppState sync
    useEffect(() => {
        if (!userId || !isAgentOrAdmin) return;
        fetchActiveCallForMe();

        const ch = supabase
            .channel(`admin-incoming-calls-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_calls' }, () => {
                fetchActiveCallForMe();
            })
            .subscribe();

        const appSub = AppState.addEventListener('change', state => {
            if (state === 'active') fetchActiveCallForMe();
        });

        return () => {
            supabase.removeChannel(ch);
            appSub.remove();
            stopRingingFeedback();
        };
    }, [userId, isAgentOrAdmin, fetchActiveCallForMe, stopRingingFeedback]);

    // Manage ringing vibration & connected call timer
    useEffect(() => {
        if (!activeCall) {
            stopRingingFeedback();
            if (timerIntervalRef.current) {
                clearInterval(timerIntervalRef.current);
                timerIntervalRef.current = null;
            }
            return;
        }

        if (activeCall.status === 'ringing') {
            startRingingFeedback();
            if (timerIntervalRef.current) {
                clearInterval(timerIntervalRef.current);
                timerIntervalRef.current = null;
            }
        } else if (activeCall.status === 'connected') {
            stopRingingFeedback();
            if (!timerIntervalRef.current) {
                timerIntervalRef.current = setInterval(() => {
                    setCallSeconds(s => s + 1);
                }, 1000);
            }
        }
    }, [activeCall?.id, activeCall?.status, startRingingFeedback, stopRingingFeedback]);

    const formatTimer = (sec: number) => {
        const m = Math.floor(sec / 60).toString().padStart(2, '0');
        const s = (sec % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const handleAnswer = async () => {
        if (!activeCall || busy) return;
        setBusy(true);
        stopRingingFeedback();
        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'accept_call', callId: activeCall.id },
            });
            if (error || !data?.success) {
                Alert.alert('Call Unavailable', data?.error || error?.message || 'This call has already ended.');
                setActiveCall(null);
                return;
            }
            setCallSeconds(0);
            setActiveCall({ ...activeCall, status: 'connected' });
            if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
                const url = buildLiveKitMeetUrl(data.livekit.token, data.livekit.wsUrl);
                setLivekitUrl(url);
                Linking.openURL(url).catch(() => {});
            }
        } finally {
            setBusy(false);
        }
    };

    const handleDeclineOrTransfer = async () => {
        if (!activeCall || busy) return;
        setBusy(true);
        stopRingingFeedback();
        dismissedCallIdsRef.current.add(activeCall.id);
        try {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'reroute_next_agent', callId: activeCall.id },
            });
            setActiveCall(null);
            setLivekitUrl(null);
        } finally {
            setBusy(false);
        }
    };

    const handleEndCall = async () => {
        if (!activeCall || busy) return;
        setBusy(true);
        stopRingingFeedback();
        try {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'end_call', callId: activeCall.id, reason: 'agent_hangup' },
            });
            setActiveCall(null);
            setLivekitUrl(null);
        } finally {
            setBusy(false);
        }
    };

    if (!isAgentOrAdmin || !activeCall) return null;

    const isRinging = activeCall.status === 'ringing';
    const deptLabel = String(activeCall.department || 'support').toUpperCase();
    const langLabel = activeCall.language === 'ha' ? 'Hausa' : 'English';

    return (
        <Modal visible={Boolean(activeCall)} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent>
            <View style={styles.root}>
                <Image source={CALL_BG_PORTRAIT} style={StyleSheet.absoluteFillObject} resizeMode="cover" />

                <LinearGradient
                    colors={['rgba(0, 0, 0, 0.42)', 'rgba(0, 0, 0, 0.0)', 'rgba(0, 0, 0, 0.08)', 'rgba(0, 0, 0, 0.52)']}
                    locations={[0, 0.28, 0.65, 1]}
                    style={StyleSheet.absoluteFillObject}
                    pointerEvents="none"
                />

                {/* Top Header */}
                <View style={[styles.topHeader, { paddingTop: Math.max(insets.top + 16, 30) }]}>
                    <View style={styles.topCallingRow}>
                        <View
                            style={[
                                styles.topStatusBadge,
                                { backgroundColor: isRinging ? '#F5A623' : '#22C55E' },
                            ]}
                        >
                            <Ionicons name="call" size={10} color="#FFFFFF" />
                        </View>
                        <Text style={styles.topCallingText}>
                            {isRinging ? 'Incoming Call...' : formatTimer(callSeconds)}
                        </Text>
                    </View>

                    <Text style={styles.callerName} numberOfLines={1}>
                        {activeCall.caller_name || 'Customer'}
                    </Text>
                    <Text style={styles.callerSub} numberOfLines={1}>
                        {activeCall.caller_phone || 'App Caller'}  •  {deptLabel} ({langLabel})
                    </Text>
                </View>

                <View style={{ flex: 1 }} />

                {/* Floating Frosted Glass Dock */}
                <View style={{ paddingBottom: Math.max(insets.bottom + 14, 24), paddingHorizontal: 22 }}>
                    <View style={styles.frostedDockCard}>
                        {Platform.OS === 'ios' ? (
                            <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFillObject} />
                        ) : (
                            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(24, 26, 32, 0.65)' }]} />
                        )}

                        {isRinging ? (
                            <View style={styles.ringingDockRow}>
                                <View style={styles.ringBtnWrap}>
                                    <TouchableOpacity
                                        onPress={handleDeclineOrTransfer}
                                        disabled={busy}
                                        style={[styles.circleActionBtn, { backgroundColor: '#E13B30' }]}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons
                                            name="call"
                                            size={28}
                                            color="#FFFFFF"
                                            style={{ transform: [{ rotate: '135deg' }] }}
                                        />
                                    </TouchableOpacity>
                                    <Text style={styles.ringBtnLabel}>Decline</Text>
                                </View>

                                <View style={styles.ringBtnWrap}>
                                    <TouchableOpacity
                                        onPress={handleAnswer}
                                        disabled={busy}
                                        style={[styles.circleActionBtn, { backgroundColor: '#22C55E' }]}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons name="call" size={28} color="#FFFFFF" />
                                    </TouchableOpacity>
                                    <Text style={styles.ringBtnLabel}>Answer</Text>
                                </View>
                            </View>
                        ) : (
                            <View style={styles.activeGlassGrid}>
                                <View style={styles.glassControlRow}>
                                    <TouchableOpacity
                                        onPress={handleDeclineOrTransfer}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons name="swap-horizontal" size={24} color="rgba(255,255,255,0.75)" />
                                        <Text style={styles.glassGridLabel}>Transfer</Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => setIsOnHold(h => !h)}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons
                                            name="pause"
                                            size={24}
                                            color={isOnHold ? '#F5A623' : 'rgba(255,255,255,0.75)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isOnHold && { color: '#FDE68A' }]}>
                                            {isOnHold ? 'On Hold' : 'Hold call'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => {
                                            if (livekitUrl) Linking.openURL(livekitUrl).catch(() => {});
                                        }}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons name="bluetooth" size={24} color="#22C55E" />
                                        <Text style={styles.glassGridLabel}>HD Audio</Text>
                                    </TouchableOpacity>
                                </View>

                                <View style={styles.glassControlRow}>
                                    <TouchableOpacity
                                        onPress={() => setIsSpeaker(s => !s)}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons
                                            name={isSpeaker ? 'volume-high' : 'volume-medium'}
                                            size={24}
                                            color={isSpeaker ? '#FFFFFF' : 'rgba(255,255,255,0.65)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isSpeaker && styles.glassGridLabelActive]}>
                                            Speaker
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => setIsMuted(m => !m)}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons
                                            name="mic-off"
                                            size={24}
                                            color={isMuted ? '#F87171' : 'rgba(255,255,255,0.7)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isMuted && { color: '#FCA5A5' }]}>
                                            Mute
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => {
                                            dismissedCallIdsRef.current.add(activeCall.id);
                                            setActiveCall(null);
                                            router.push('/manage/call-center' as any);
                                        }}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons name="grid" size={22} color="#FFFFFF" />
                                        <Text style={styles.glassGridLabel}>Console</Text>
                                    </TouchableOpacity>
                                </View>

                                <View style={styles.hangupRow}>
                                    <TouchableOpacity
                                        onPress={handleEndCall}
                                        disabled={busy}
                                        style={[styles.circleActionBtn, { backgroundColor: '#E13B30' }]}
                                        activeOpacity={0.85}
                                    >
                                        <Ionicons
                                            name="call"
                                            size={28}
                                            color="#FFFFFF"
                                            style={{ transform: [{ rotate: '135deg' }] }}
                                        />
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#020617',
    },
    topHeader: {
        paddingHorizontal: 20,
        alignItems: 'center',
    },
    topCallingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 42,
    },
    topStatusBadge: {
        width: 18,
        height: 18,
        borderRadius: 5,
        justifyContent: 'center',
        alignItems: 'center',
    },
    topCallingText: {
        fontSize: 15,
        fontWeight: '500',
        color: '#FFFFFF',
        textShadowColor: 'rgba(0,0,0,0.45)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
    },
    callerName: {
        fontSize: 36,
        fontWeight: '700',
        color: '#FFFFFF',
        textAlign: 'center',
        letterSpacing: 0.2,
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowOffset: { width: 0, height: 2 },
        textShadowRadius: 6,
    },
    callerSub: {
        marginTop: 6,
        fontSize: 15,
        fontWeight: '400',
        color: 'rgba(255,255,255,0.92)',
        textAlign: 'center',
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },
    frostedDockCard: {
        borderRadius: 28,
        overflow: 'hidden',
        paddingVertical: 22,
        paddingHorizontal: 18,
    },
    ringingDockRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        paddingVertical: 8,
    },
    ringBtnWrap: {
        alignItems: 'center',
        gap: 8,
    },
    ringBtnLabel: {
        fontSize: 13,
        fontWeight: '500',
        color: '#FFFFFF',
    },
    circleActionBtn: {
        width: 66,
        height: 66,
        borderRadius: 33,
        justifyContent: 'center',
        alignItems: 'center',
    },
    activeGlassGrid: {
        gap: 22,
    },
    glassControlRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
    },
    glassGridBtn: {
        width: 82,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 4,
    },
    glassGridLabel: {
        fontSize: 12,
        fontWeight: '400',
        color: 'rgba(255,255,255,0.78)',
    },
    glassGridLabelActive: {
        color: '#FFFFFF',
        fontWeight: '600',
    },
    hangupRow: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 4,
    },
});
