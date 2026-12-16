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
    Animated,
    Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { supabase } from '../services/supabase';
import InAppVoiceBridge, { VoiceBridgeStatus } from './InAppVoiceBridge';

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
    const [isRecording, setIsRecording] = useState(false);
    const [lkCreds, setLkCreds] = useState<{ wsUrl: string; token: string } | null>(null);
    const [audioStatus, setAudioStatus] = useState('');
    const [minimized, setMinimized] = useState(false);
    const tokenRequestedForRef = useRef<string | null>(null);

    const dismissedCallIdsRef = useRef<Set<string>>(new Set());
    const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const ringSoundRef = useRef<Audio.Sound | null>(null);
    const recordingRef = useRef<Audio.Recording | null>(null);
    const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const pulseAnim = useRef(new Animated.Value(0)).current;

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
        if (ringSoundRef.current) {
            const snd = ringSoundRef.current;
            ringSoundRef.current = null;
            snd.stopAsync().then(() => snd.unloadAsync()).catch(() => {});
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
            // Play audible looping ringtone via expo-av
            (async () => {
                try {
                    await Audio.setAudioModeAsync({
                        allowsRecordingIOS: false,
                        playsInSilentModeIOS: true,
                        staysActiveInBackground: true,
                        shouldDuckAndroid: false,
                        playThroughEarpieceAndroid: false,
                    });
                    const { sound } = await Audio.Sound.createAsync(
                        { uri: 'https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3' },
                        { shouldPlay: true, isLooping: true, volume: 1.0 }
                    );
                    ringSoundRef.current = sound;
                } catch {}
            })();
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
                setLkCreds(null);
                setAudioStatus('');
                setMinimized(false);
                tokenRequestedForRef.current = null;
            }
        } catch {}
    }, [userId, isAgentOrAdmin, isAdmin]);

    // If a call becomes connected to me (e.g. answered from the Console), fetch my in-app audio token
    useEffect(() => {
        if (!activeCall || activeCall.status !== 'connected' || lkCreds) return;
        if (activeCall.assigned_agent_user_id && activeCall.assigned_agent_user_id !== userId) return;
        if (tokenRequestedForRef.current === activeCall.id) return;
        tokenRequestedForRef.current = activeCall.id;
        (async () => {
            try {
                const { data } = await supabase.functions.invoke('voice-call-center', {
                    body: { action: 'get_token', callId: activeCall.id, asAgent: true },
                });
                if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
                    setLkCreds({ wsUrl: data.livekit.wsUrl, token: data.livekit.token });
                } else {
                    setAudioStatus('Voice server not configured');
                }
            } catch {
                setAudioStatus('Audio connection failed');
            }
        })();
    }, [activeCall?.id, activeCall?.status, lkCreds, userId]);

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

    // Pulse animation for incoming ring halo
    useEffect(() => {
        if (!activeCall) {
            pulseAnim.setValue(0);
            return;
        }
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, {
                    toValue: 1,
                    duration: 1200,
                    easing: Easing.out(Easing.ease),
                    useNativeDriver: true,
                }),
                Animated.timing(pulseAnim, {
                    toValue: 0,
                    duration: 0,
                    useNativeDriver: true,
                }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, [activeCall?.id, activeCall?.status, pulseAnim]);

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
            tokenRequestedForRef.current = activeCall.id;
            setActiveCall({ ...activeCall, status: 'connected', assigned_agent_user_id: userId });
            if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
                setAudioStatus('Connecting audio...');
                setLkCreds({ wsUrl: data.livekit.wsUrl, token: data.livekit.token });
            } else {
                setAudioStatus('Voice server not configured');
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
            setLkCreds(null);
            setMinimized(false);
        } finally {
            setBusy(false);
        }
    };

    const stopAndSaveRecording = useCallback(async (callObj: any) => {
        if (!recordingRef.current) return;
        const rec = recordingRef.current;
        recordingRef.current = null;
        try {
            await rec.stopAndUnloadAsync();
            const uri = rec.getURI();
            if (!uri || !callObj?.id) return;

            let savedUrl = uri;
            try {
                const resp = await fetch(uri);
                const blob = await resp.blob();
                const filePath = `call-recordings/${callObj.id}_${Date.now()}.m4a`;
                const { error: upErr } = await supabase.storage
                    .from('files')
                    .upload(filePath, blob, { contentType: 'audio/m4a', upsert: true });
                if (!upErr) {
                    const { data: pub } = supabase.storage.from('files').getPublicUrl(filePath);
                    if (pub?.publicUrl) savedUrl = pub.publicUrl;
                }
            } catch {}

            const prevNote = String(callObj.callback_note || '').replace(/\s*•?\s*REC_URL:\S+/g, '').trim();
            const tag = `[Recorded] REC_URL:${savedUrl}`;
            const newNote = prevNote && !prevNote.includes('[Recorded]') ? `${prevNote} • ${tag}` : tag;
            await supabase.from('voice_calls').update({ callback_note: newNote }).eq('id', callObj.id);
        } catch {}
    }, []);

    const handleEndCall = async () => {
        if (!activeCall || busy) return;
        setBusy(true);
        stopRingingFeedback();
        await stopAndSaveRecording(activeCall);
        setIsRecording(false);
        try {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'end_call', callId: activeCall.id, reason: 'agent_hangup' },
            });
            setActiveCall(null);
            setLkCreds(null);
            setMinimized(false);
        } finally {
            setBusy(false);
        }
    };

    if (!isAgentOrAdmin || !activeCall) return null;

    const isRinging = activeCall.status === 'ringing';
    const deptLabel = String(activeCall.department || 'support').toUpperCase();
    const langLabel = activeCall.language === 'ha' ? 'Hausa' : 'English';

    const haloScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] });
    const haloOpacity = pulseAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.55, 0.18, 0] });

    const handleBridgeStatus = (st: VoiceBridgeStatus, detail?: string) => {
        const map: Record<VoiceBridgeStatus, string> = {
            requesting_mic: 'Requesting microphone...',
            mic_denied: 'Microphone permission denied',
            connecting: 'Connecting audio...',
            connected: 'Waiting for caller audio...',
            peer_joined: 'HD Voice • Live',
            peer_left: 'Caller left the call',
            reconnecting: 'Reconnecting...',
            disconnected: 'Audio disconnected',
            error: detail ? `Audio error: ${detail}` : 'Audio error',
        };
        setAudioStatus(map[st] || '');
    };

    return (
        <>
        {!isRinging && lkCreds ? (
            <InAppVoiceBridge
                wsUrl={lkCreds.wsUrl}
                token={lkCreds.token}
                muted={isMuted || isOnHold}
                onStatus={handleBridgeStatus}
            />
        ) : null}

        {minimized && !isRinging ? (
            <TouchableOpacity
                onPress={() => setMinimized(false)}
                activeOpacity={0.9}
                style={[styles.minPill, { top: Math.max(insets.top + 8, 16) }]}
            >
                <View style={styles.minPillDot} />
                <Ionicons name="call" size={14} color="#FFFFFF" />
                <Text style={styles.minPillText} numberOfLines={1}>
                    {activeCall.caller_name || 'Customer'}  •  {formatTimer(callSeconds)}
                </Text>
                <Text style={styles.minPillReturn}>Return</Text>
            </TouchableOpacity>
        ) : null}

        <Modal
            visible={Boolean(activeCall) && (!minimized || isRinging)}
            animationType="slide"
            presentationStyle="fullScreen"
            statusBarTranslucent
            onRequestClose={() => {
                if (!isRinging) setMinimized(true);
            }}
        >
            <View style={styles.root}>
                <Image source={CALL_BG_PORTRAIT} style={StyleSheet.absoluteFillObject} resizeMode="cover" />

                <LinearGradient
                    colors={['rgba(2, 6, 23, 0.62)', 'rgba(2, 6, 23, 0.12)', 'rgba(2, 6, 23, 0.35)', 'rgba(2, 6, 23, 0.82)']}
                    locations={[0, 0.3, 0.65, 1]}
                    style={StyleSheet.absoluteFillObject}
                    pointerEvents="none"
                />

                {/* Modern Top Caller Header */}
                <View style={[styles.topHeader, { paddingTop: Math.max(insets.top + 16, 30) }]}>
                    <View style={styles.topStatusPill}>
                        <View
                            style={[
                                styles.topStatusDot,
                                { backgroundColor: isRinging ? '#F5A623' : '#22C55E' },
                            ]}
                        />
                        <Text style={styles.topCallingText}>
                            {isRinging ? 'INCOMING VOICE CALL' : `HD VOICE  •  ${formatTimer(callSeconds)}`}
                        </Text>
                    </View>

                    <Text style={styles.callerName} numberOfLines={1}>
                        {activeCall.caller_name || 'Customer'}
                    </Text>
                    <Text style={styles.callerPhone} numberOfLines={1}>
                        {!isRinging
                            ? `${isRecording ? 'REC • ' : ''}${audioStatus || activeCall.caller_phone || 'HD Voice'}`
                            : activeCall.caller_phone || 'Abu Mafhal App User'}
                    </Text>

                    <View style={styles.metaBadgeRow}>
                        <View style={styles.metaPill}>
                            <Ionicons name="layers-outline" size={12} color="#FDE68A" />
                            <Text style={styles.metaPillText}>{deptLabel}</Text>
                        </View>
                        <View style={styles.metaPill}>
                            <Ionicons name="language-outline" size={12} color="#38BDF8" />
                            <Text style={styles.metaPillText}>{langLabel}</Text>
                        </View>
                        {!isRinging && isRecording ? (
                            <View style={[styles.metaPill, { backgroundColor: 'rgba(220, 38, 38, 0.85)', borderColor: '#FCA5A5' }]}>
                                <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#FFFFFF' }} />
                                <Text style={styles.metaPillText}>REC</Text>
                            </View>
                        ) : null}
                    </View>
                </View>

                <View style={{ flex: 1 }} />

                {/* Modern Floating Frosted Glass Dock */}
                <View style={{ paddingBottom: Math.max(insets.bottom + 14, 24), paddingHorizontal: 20 }}>
                    <View style={styles.frostedDockCard}>
                        {Platform.OS === 'ios' ? (
                            <BlurView intensity={58} tint="dark" style={StyleSheet.absoluteFillObject} />
                        ) : (
                            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(17, 22, 34, 0.76)' }]} />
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
                                    <Text style={styles.ringBtnLabel}>Next Agent</Text>
                                </View>

                                <View style={styles.ringBtnWrap}>
                                    <View style={styles.answerHaloWrap}>
                                        <Animated.View
                                            style={[
                                                styles.answerHalo,
                                                { opacity: haloOpacity, transform: [{ scale: haloScale }] },
                                            ]}
                                        />
                                        <TouchableOpacity
                                            onPress={handleAnswer}
                                            disabled={busy}
                                            style={[styles.circleActionBtn, { backgroundColor: '#22C55E' }]}
                                            activeOpacity={0.85}
                                        >
                                            <Ionicons name="call" size={28} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    </View>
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
                                        <Ionicons name="swap-horizontal" size={24} color="rgba(255,255,255,0.82)" />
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
                                            color={isOnHold ? '#F5A623' : 'rgba(255,255,255,0.82)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isOnHold && { color: '#FDE68A' }]}>
                                            {isOnHold ? 'On Hold' : 'Hold'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={async () => {
                                            const next = !isRecording;
                                            setIsRecording(next);
                                            if (next) {
                                                if (Platform.OS !== 'web') {
                                                    try {
                                                        await Audio.requestPermissionsAsync();
                                                        await Audio.setAudioModeAsync({
                                                            allowsRecordingIOS: true,
                                                            playsInSilentModeIOS: true,
                                                            staysActiveInBackground: true,
                                                        });
                                                        const { recording } = await Audio.Recording.createAsync(
                                                            Audio.RecordingOptionsPresets.HIGH_QUALITY
                                                        );
                                                        recordingRef.current = recording;
                                                    } catch {}
                                                }
                                                if (activeCall?.id) {
                                                    try {
                                                        const prevNote = String(activeCall.callback_note || '');
                                                        if (!prevNote.includes('[Recorded]')) {
                                                            const newNote = prevNote ? `${prevNote} • [Recorded]` : '[Recorded]';
                                                            await supabase
                                                                .from('voice_calls')
                                                                .update({ callback_note: newNote })
                                                                .eq('id', activeCall.id);
                                                        }
                                                    } catch {}
                                                }
                                            } else {
                                                await stopAndSaveRecording(activeCall);
                                            }
                                        }}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons
                                            name={isRecording ? 'radio-button-on' : 'radio-button-off'}
                                            size={24}
                                            color={isRecording ? '#EF4444' : 'rgba(255,255,255,0.82)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isRecording && { color: '#FCA5A5', fontWeight: '700' }]}>
                                            {isRecording ? 'Recording' : 'Record'}
                                        </Text>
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
                                            name={isMuted ? 'mic-off' : 'mic'}
                                            size={24}
                                            color={isMuted ? '#F87171' : 'rgba(255,255,255,0.82)'}
                                        />
                                        <Text style={[styles.glassGridLabel, isMuted && { color: '#FCA5A5' }]}>
                                            {isMuted ? 'Unmute' : 'Mute'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        onPress={() => setMinimized(true)}
                                        style={styles.glassGridBtn}
                                        activeOpacity={0.75}
                                    >
                                        <Ionicons name="contract" size={22} color="#FFFFFF" />
                                        <Text style={styles.glassGridLabel}>Minimize</Text>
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
        </>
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
    topStatusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 20,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
        marginBottom: 24,
    },
    topStatusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    topCallingText: {
        fontSize: 12,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 1,
    },
    callerName: {
        fontSize: 34,
        fontWeight: '800',
        color: '#FFFFFF',
        textAlign: 'center',
        letterSpacing: 0.2,
        textShadowColor: 'rgba(0,0,0,0.55)',
        textShadowOffset: { width: 0, height: 2 },
        textShadowRadius: 6,
    },
    callerPhone: {
        marginTop: 5,
        fontSize: 15,
        fontWeight: '500',
        color: 'rgba(255,255,255,0.88)',
        textAlign: 'center',
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },
    metaBadgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 12,
    },
    metaPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 14,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.15)',
    },
    metaPillText: {
        fontSize: 11.5,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    frostedDockCard: {
        borderRadius: 30,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
        paddingVertical: 22,
        paddingHorizontal: 18,
    },
    ringingDockRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        paddingVertical: 10,
    },
    ringBtnWrap: {
        alignItems: 'center',
        gap: 10,
    },
    ringBtnLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: '#FFFFFF',
    },
    answerHaloWrap: {
        justifyContent: 'center',
        alignItems: 'center',
    },
    answerHalo: {
        position: 'absolute',
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: '#22C55E',
    },
    circleActionBtn: {
        width: 66,
        height: 66,
        borderRadius: 33,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
        elevation: 6,
    },
    activeGlassGrid: {
        gap: 20,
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
        fontWeight: '500',
        color: 'rgba(255,255,255,0.82)',
    },
    glassGridLabelActive: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    hangupRow: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 4,
    },
    minPill: {
        position: 'absolute',
        left: 16,
        right: 16,
        zIndex: 9999,
        elevation: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#16A34A',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 22,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
    },
    minPillDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#BBF7D0',
    },
    minPillText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    minPillReturn: {
        fontSize: 12,
        fontWeight: '800',
        color: '#DCFCE7',
    },
});
