import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Platform,
    StatusBar,
    Animated,
    Easing,
    ScrollView,
    Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { buildLiveKitMeetUrl } from '../../services/livekit';

type CallPhase =
    | 'IDLE'
    | 'IVR_SERVICE'
    | 'IVR_LANGUAGE'
    | 'ROUTING'
    | 'RINGING'
    | 'CONNECTED'
    | 'APOLOGY'
    | 'CALLBACK_DONE'
    | 'ENDED';

interface ServiceOption {
    key: string;
    id: string;
    labelEn: string;
    labelHa: string;
    icon: keyof typeof Ionicons.glyphMap;
}

const SERVICE_OPTIONS: ServiceOption[] = [
    { key: '1', id: 'data', labelEn: 'Data Support', labelHa: 'Taimakon Data', icon: 'wifi' },
    { key: '2', id: 'airtime', labelEn: 'Airtime Support', labelHa: 'Taimakon Airtime', icon: 'call' },
    { key: '3', id: 'nin', labelEn: 'NIN Services', labelHa: 'Ayyukan NIN', icon: 'card' },
    { key: '4', id: 'bvn', labelEn: 'BVN Services', labelHa: 'Ayyukan BVN', icon: 'finger-print' },
    { key: '5', id: 'cac', labelEn: 'CAC Registration', labelHa: 'Rajistar CAC', icon: 'business' },
    { key: '6', id: 'wallet', labelEn: 'Wallet & Others', labelHa: 'Walet & Sauransu', icon: 'wallet' },
];

const KEYPAD_ROWS = [
    [
        { digit: '1', sub: 'DATA / EN' },
        { digit: '2', sub: 'AIR / HA' },
        { digit: '3', sub: 'NIN' },
    ],
    [
        { digit: '4', sub: 'BVN' },
        { digit: '5', sub: 'CAC' },
        { digit: '6', sub: 'WALLET' },
    ],
    [
        { digit: '7', sub: 'PQRS' },
        { digit: '8', sub: 'TUV' },
        { digit: '9', sub: 'WXYZ' },
    ],
    [
        { digit: '*', sub: 'BACK' },
        { digit: '0', sub: 'REPEAT' },
        { digit: '#', sub: 'HELP' },
    ],
];

export default function InAppVoiceCallScreen() {
    const router = useRouter();

    const [phase, setPhase] = useState<CallPhase>('IDLE');
    const [callId, setCallId] = useState<string | null>(null);
    const [selectedService, setSelectedService] = useState<ServiceOption | null>(null);
    const [selectedLang, setSelectedLang] = useState<'en' | 'ha' | null>(null);
    const [agentName, setAgentName] = useState<string>('');
    const [agentRole, setAgentRole] = useState<string>('agent');
    const [statusHeadline, setStatusHeadline] = useState('Abu Mafhal Voice Care');
    const [ivrSubtitle, setIvrSubtitle] = useState('Tap Start Call to connect with our automated IVR & live support team');
    const [isMuted, setIsMuted] = useState(false);
    const [isSpeaker, setIsSpeaker] = useState(true);
    const [showKeypad, setShowKeypad] = useState(true);
    const [callSeconds, setCallSeconds] = useState(0);
    const [ringCountdown, setRingCountdown] = useState(25);
    const [livekitUrl, setLivekitUrl] = useState<string>('');
    const [ivrPath, setIvrPath] = useState<any[]>([]);

    const callIdRef = useRef<string | null>(null);
    const phaseRef = useRef<CallPhase>('IDLE');
    const ringTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const realtimeChannelRef = useRef<any>(null);
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        phaseRef.current = phase;
    }, [phase]);

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.18, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, []);

    // Safe TTS voice prompt helper (Mobile Expo Speech + Web Speech API)
    const speakPrompt = useCallback((text: string, lang: 'en' | 'ha' = 'en') => {
        try {
            if (Platform.OS === 'web') {
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                    const utter = new SpeechSynthesisUtterance(text);
                    utter.lang = lang === 'ha' ? 'ha-NG' : 'en-NG';
                    utter.rate = 0.94;
                    utter.pitch = 1.0;
                    window.speechSynthesis.speak(utter);
                }
                return;
            }
            Speech.stop();
            Speech.speak(text, {
                language: lang === 'ha' ? 'en-NG' : 'en-US',
                rate: 0.92,
                pitch: 1.0,
            });
        } catch (err) {
            console.warn('[VoiceCall] TTS note:', err);
        }
    }, []);

    const stopSpeech = useCallback(() => {
        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
            } else {
                Speech.stop();
            }
        } catch (_) {}
    }, []);

    const clearAllTimers = useCallback(() => {
        if (ringTimerRef.current) {
            clearInterval(ringTimerRef.current);
            ringTimerRef.current = null;
        }
        if (callTimerRef.current) {
            clearInterval(callTimerRef.current);
            callTimerRef.current = null;
        }
    }, []);

    const cleanupRealtime = useCallback(() => {
        if (realtimeChannelRef.current) {
            supabase.removeChannel(realtimeChannelRef.current);
            realtimeChannelRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            stopSpeech();
            clearAllTimers();
            cleanupRealtime();
            if (callIdRef.current && phaseRef.current !== 'ENDED' && phaseRef.current !== 'CALLBACK_DONE') {
                supabase.functions.invoke('voice-call-center', {
                    body: { action: 'end_call', callId: callIdRef.current, reason: 'caller_left_screen' },
                }).catch(() => {});
            }
        };
    }, [stopSpeech, clearAllTimers, cleanupRealtime]);

    const playWelcomeAndServiceMenu = useCallback(() => {
        setPhase('IVR_SERVICE');
        setSelectedService(null);
        setSelectedLang(null);
        setStatusHeadline('Welcome to Abu Mafhal Sub');
        setIvrSubtitle('Press 1: Data • 2: Airtime • 3: NIN • 4: BVN • 5: CAC • 6: Wallet');
        speakPrompt(
            'Welcome to Abu Mafhal Sub Customer Care. ' +
            'For Data support, press 1. ' +
            'For Airtime support, press 2. ' +
            'For NIN services, press 3. ' +
            'For BVN services, press 4. ' +
            'For CAC registration, press 5. ' +
            'For Wallet and other support, press 6. ' +
            'Press 0 to repeat this menu.',
            'en'
        );
    }, [speakPrompt]);

    const playLanguageMenu = useCallback((service: ServiceOption) => {
        setPhase('IVR_LANGUAGE');
        setStatusHeadline(`${service.labelEn} Selected`);
        setIvrSubtitle('For English press 1 • Domin Hausa danna 2 • Press * to go back');
        speakPrompt(
            `You selected ${service.labelEn}. ` +
            'Please choose your preferred language. ' +
            'For English, press 1. ' +
            'Domin Hausa, danna 2. ' +
            'Press star to go back, or 0 to repeat.',
            'en'
        );
    }, [speakPrompt]);

    const enterApologyState = useCallback((lang: 'en' | 'ha') => {
        clearAllTimers();
        setPhase('APOLOGY');
        setShowKeypad(true);
        if (lang === 'ha') {
            setStatusHeadline('Muna Ba Ka Haƙuri');
            setIvrSubtitle('Dukkan wakilanmu suna aiki. Danna 1 don mu sake kiranka, ko 0 don komawa farko.');
            speakPrompt(
                'Muna ba ka hakuri sosai. Dukkan wakilanmu suna tare da wasu kwastomomi ko ba su kusa a wannan lokacin. ' +
                'Danna 1 domin mu sake kiranka da zarar sun samu dama, ko danna 0 don komawa farko.',
                'ha'
            );
        } else {
            setStatusHeadline('All Agents Currently Busy');
            setIvrSubtitle('Press 1 to request an instant callback • Press 0 for main menu');
            speakPrompt(
                'We sincerely apologize. All our support agents are currently assisting other customers or unavailable right now. ' +
                'Press 1 to request a priority callback from our team, or press 0 to return to the main menu.',
                'en'
            );
        }
    }, [clearAllTimers, speakPrompt]);

    const startConnectedTimer = useCallback(() => {
        clearAllTimers();
        setCallSeconds(0);
        callTimerRef.current = setInterval(() => {
            setCallSeconds(prev => prev + 1);
        }, 1000);
    }, [clearAllTimers]);

    const handleConnectedState = useCallback(async (cId: string, connectedAgentName: string, lang: 'en' | 'ha') => {
        clearAllTimers();
        setPhase('CONNECTED');
        setAgentName(connectedAgentName || 'Support Agent');
        setShowKeypad(false);
        setStatusHeadline(`Connected • ${connectedAgentName || 'Support Agent'}`);
        setIvrSubtitle(lang === 'ha' ? 'An haɗa kiranka da wakilinmu cikin nasara' : 'Live voice session active');
        startConnectedTimer();

        speakPrompt(
            lang === 'ha'
                ? `An hada kiranka da ${connectedAgentName || 'wakilinmu'}. Kana iya magana yanzu.`
                : `You are now connected to ${connectedAgentName || 'a support agent'}.`,
            lang
        );

        // Fetch LiveKit room token if configured in Admin Vault
        try {
            const { data } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'get_token', callId: cId },
            });
            if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
                const meetUrl = buildLiveKitMeetUrl(data.livekit.token, data.livekit.wsUrl);
                setLivekitUrl(meetUrl);
            }
        } catch (_) {}
    }, [clearAllTimers, speakPrompt, startConnectedTimer]);

    const startRingCountdownAndOverflow = useCallback((cId: string, timeoutSecs: number, lang: 'en' | 'ha') => {
        clearAllTimers();
        let remaining = timeoutSecs;
        setRingCountdown(remaining);

        ringTimerRef.current = setInterval(async () => {
            remaining -= 1;
            setRingCountdown(Math.max(0, remaining));
            if (remaining <= 0) {
                clearAllTimers();
                if (phaseRef.current !== 'RINGING') return;

                // Automatically overflow to NEXT available agent or Admin!
                try {
                    const { data } = await supabase.functions.invoke('voice-call-center', {
                        body: { action: 'reroute_next_agent', callId: cId },
                    });

                    if (data?.alreadyResolved) return;

                    if (data?.routed && data?.agent) {
                        setAgentName(data.agent.name);
                        setAgentRole(data.agent.role || 'agent');
                        setStatusHeadline(`Transferring to ${data.agent.name}...`);
                        setIvrSubtitle(
                            lang === 'ha'
                                ? 'Wakilin farko bai ɗaga ba — muna tura kiranka zuwa wani wakili...'
                                : 'Agent busy — transferring to next available support agent...'
                        );
                        speakPrompt(
                            lang === 'ha'
                                ? 'Wakilinmu yana tare da wani. Muna tura kiranka zuwa wani wakili, da fatan a dan jira.'
                                : 'Our agent is currently busy. Transferring your call to the next available agent. Please hold.',
                            lang
                        );
                        startRingCountdownAndOverflow(cId, data.ringTimeoutSeconds || 25, lang);
                    } else {
                        enterApologyState(lang);
                    }
                } catch (_) {
                    enterApologyState(lang);
                }
            }
        }, 1000);
    }, [clearAllTimers, enterApologyState, speakPrompt]);

    const subscribeToCallUpdates = useCallback((cId: string, lang: 'en' | 'ha') => {
        cleanupRealtime();
        const channel = supabase
            .channel(`voice-call-${cId}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'voice_calls', filter: `id=eq.${cId}` },
                (payload: any) => {
                    const updated = payload?.new;
                    if (!updated) return;

                    if (updated.status === 'connected' && phaseRef.current !== 'CONNECTED') {
                        handleConnectedState(cId, updated.assigned_agent_name || 'Support Agent', lang);
                    } else if (updated.status === 'missed_apology' && phaseRef.current !== 'APOLOGY') {
                        enterApologyState(lang);
                    } else if (updated.status === 'ended' && phaseRef.current !== 'ENDED') {
                        clearAllTimers();
                        stopSpeech();
                        setPhase('ENDED');
                        setStatusHeadline(lang === 'ha' ? 'An Yanke Kira' : 'Call Ended');
                        setIvrSubtitle(lang === 'ha' ? 'Mun gode da kiran Abu Mafhal Sub.' : 'Thank you for calling Abu Mafhal Sub.');
                    }
                }
            )
            .subscribe();

        realtimeChannelRef.current = channel;
    }, [cleanupRealtime, clearAllTimers, enterApologyState, handleConnectedState, stopSpeech]);

    const routeCallToAgent = useCallback(async (service: ServiceOption, lang: 'en' | 'ha', pathLog: any[]) => {
        const activeCallId = callIdRef.current;
        if (!activeCallId) return;

        setPhase('ROUTING');
        setStatusHeadline(lang === 'ha' ? 'Ana Haɗa Kira...' : 'Connecting to Agent...');
        setIvrSubtitle(
            lang === 'ha'
                ? `${service.labelHa} • Yaren Hausa`
                : `${service.labelEn} • English`
        );

        speakPrompt(
            lang === 'ha'
                ? `Mun gode. Da fatan za ka dan jira yayin da muke hada kiranka na ${service.labelHa} da wakilinmu.`
                : `Thank you. Please hold while we connect your ${service.labelEn} call to an available support agent.`,
            lang
        );

        subscribeToCallUpdates(activeCallId, lang);

        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: {
                    action: 'route_call',
                    callId: activeCallId,
                    department: service.id,
                    language: lang,
                    ivrPath: pathLog,
                },
            });

            if (error || !data?.success) {
                enterApologyState(lang);
                return;
            }

            if (data.routed && data.agent) {
                setPhase('RINGING');
                setAgentName(data.agent.name);
                setAgentRole(data.agent.role || 'agent');
                setStatusHeadline(`Ringing ${data.agent.name}...`);
                setIvrSubtitle(
                    lang === 'ha'
                        ? `Ana kiran ${data.agent.role === 'admin' ? 'Admin' : 'Wakili'} • ${service.labelHa}`
                        : `Calling ${data.agent.role === 'admin' ? 'Admin Support' : 'Department Agent'} • ${service.labelEn}`
                );
                startRingCountdownAndOverflow(activeCallId, data.ringTimeoutSeconds || 25, lang);
            } else {
                enterApologyState(lang);
            }
        } catch (_) {
            enterApologyState(lang);
        }
    }, [enterApologyState, speakPrompt, startRingCountdownAndOverflow, subscribeToCallUpdates]);

    const handleStartCall = async () => {
        if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }
        setLivekitUrl('');
        setIvrPath([]);
        setAgentName('');
        setShowKeypad(true);
        setStatusHeadline('Dialing Abu Mafhal Care...');
        setIvrSubtitle('Establishing secure voice gateway...');

        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'start_call' },
            });
            if (error || !data?.success || !data?.call?.id) {
                setStatusHeadline('Connection Notice');
                setIvrSubtitle(data?.error || error?.message || 'Unable to start call session. Please try again.');
                return;
            }
            setCallId(data.call.id);
            callIdRef.current = data.call.id;
            playWelcomeAndServiceMenu();
        } catch (err: any) {
            setStatusHeadline('Connection Error');
            setIvrSubtitle(err?.message || 'Please check your internet connection and retry.');
        }
    };

    const handleEndCall = async () => {
        if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }
        stopSpeech();
        clearAllTimers();
        cleanupRealtime();

        const activeId = callIdRef.current;
        if (activeId) {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'end_call', callId: activeId, reason: 'caller_hangup' },
            }).catch(() => {});
        }
        setPhase('ENDED');
        setStatusHeadline(selectedLang === 'ha' ? 'An Yanke Kira' : 'Call Ended');
        setIvrSubtitle(selectedLang === 'ha' ? 'Mun gode da amfani da Abu Mafhal Sub.' : 'Thank you for calling Abu Mafhal Sub.');
    };

    const handleRequestCallback = async () => {
        const activeId = callIdRef.current;
        const lang = selectedLang || 'en';
        if (!activeId) return;

        await supabase.functions.invoke('voice-call-center', {
            body: {
                action: 'request_callback',
                callId: activeId,
                note: `IVR Callback requested for ${selectedService?.labelEn || 'Support'} (${lang === 'ha' ? 'Hausa' : 'English'})`,
            },
        }).catch(() => {});

        setPhase('CALLBACK_DONE');
        setShowKeypad(false);
        if (lang === 'ha') {
            setStatusHeadline('An Karɓi Buƙatar Sake Kira ✅');
            setIvrSubtitle('Wakilinmu ko Admin zai sake kiranka da zarar ya samu dama.');
            speakPrompt('Mun gode. An karbi bukatarka. Wakilinmu zai sake kiranka nan ba da dadewa ba.', 'ha');
        } else {
            setStatusHeadline('Callback Request Confirmed ✅');
            setIvrSubtitle('A support agent or admin will contact you shortly.');
            speakPrompt('Thank you. Your callback request has been received. Our support team will reach out to you shortly.', 'en');
        }
    };

    const handleKeypadPress = (digit: string) => {
        if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }

        if (phase === 'IVR_SERVICE') {
            if (digit === '0') {
                playWelcomeAndServiceMenu();
                return;
            }
            const found = SERVICE_OPTIONS.find(s => s.key === digit);
            if (found) {
                setSelectedService(found);
                const nextPath = [...ivrPath, { step: 'service', key: digit, label: found.labelEn }];
                setIvrPath(nextPath);
                playLanguageMenu(found);
            } else {
                speakPrompt('Invalid selection. Please press a number from 1 to 6, or 0 to repeat.', 'en');
            }
            return;
        }

        if (phase === 'IVR_LANGUAGE') {
            if (digit === '*') {
                playWelcomeAndServiceMenu();
                return;
            }
            if (digit === '0' && selectedService) {
                playLanguageMenu(selectedService);
                return;
            }
            if ((digit === '1' || digit === '2') && selectedService) {
                const chosenLang: 'en' | 'ha' = digit === '2' ? 'ha' : 'en';
                setSelectedLang(chosenLang);
                const nextPath = [
                    ...ivrPath,
                    { step: 'language', key: digit, label: chosenLang === 'ha' ? 'Hausa' : 'English' },
                ];
                setIvrPath(nextPath);
                routeCallToAgent(selectedService, chosenLang, nextPath);
            } else {
                speakPrompt('Invalid choice. For English press 1. Domin Hausa, danna 2.', 'en');
            }
            return;
        }

        if (phase === 'APOLOGY') {
            if (digit === '1') {
                handleRequestCallback();
            } else if (digit === '0') {
                playWelcomeAndServiceMenu();
            }
        }
    };

    const formatTimer = (sec: number) => {
        const m = Math.floor(sec / 60).toString().padStart(2, '0');
        const s = (sec % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const isActiveCall = ['IVR_SERVICE', 'IVR_LANGUAGE', 'ROUTING', 'RINGING', 'CONNECTED', 'APOLOGY'].includes(phase);

    return (
        <SafeAreaView style={styles.safeArea}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar barStyle="light-content" backgroundColor="#030816" />

            <LinearGradient
                colors={['#030816', '#0A1936', '#061126']}
                style={StyleSheet.absoluteFillObject}
            />

            {/* Top Bar */}
            <View style={styles.topBar}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
                    <Ionicons name="chevron-back" size={20} color="#E2E8F0" />
                </TouchableOpacity>
                <View style={styles.securePill}>
                    <View style={[styles.liveDot, { backgroundColor: phase === 'CONNECTED' ? '#22C55E' : '#F5A623' }]} />
                    <Text style={styles.securePillText}>ABU MAFHAL VOICE IVR</Text>
                </View>
                <TouchableOpacity
                    onPress={() => setShowKeypad(k => !k)}
                    style={[styles.backBtn, showKeypad && { borderColor: '#F5A623' }]}
                >
                    <Ionicons name="keypad" size={18} color={showKeypad ? '#F5A623' : '#94A3B8'} />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {/* Caller / IVR Status Header */}
                <View style={styles.avatarSection}>
                    <Animated.View
                        style={[
                            styles.pulseRing,
                            {
                                transform: [{ scale: isActiveCall ? pulseAnim : 1 }],
                                borderColor: phase === 'CONNECTED' ? 'rgba(34,197,94,0.45)' : 'rgba(245,166,35,0.4)',
                            },
                        ]}
                    />
                    <LinearGradient
                        colors={phase === 'CONNECTED' ? ['#10B981', '#047857'] : ['#F5A623', '#B45309']}
                        style={styles.avatarCircle}
                    >
                        <Ionicons
                            name={phase === 'CONNECTED' ? 'headset' : phase === 'APOLOGY' ? 'time' : 'call'}
                            size={34}
                            color="#FFFFFF"
                        />
                    </LinearGradient>

                    <Text style={styles.headline}>{statusHeadline}</Text>
                    <Text style={styles.subtitle}>{ivrSubtitle}</Text>

                    {/* Live Call Timer / Ring Countdown */}
                    {phase === 'RINGING' && (
                        <View style={styles.timerBadge}>
                            <Ionicons name="radio" size={13} color="#F5A623" />
                            <Text style={styles.timerText}>Ringing {agentName} • {ringCountdown}s</Text>
                        </View>
                    )}
                    {phase === 'CONNECTED' && (
                        <View style={[styles.timerBadge, { borderColor: 'rgba(34,197,94,0.4)', backgroundColor: 'rgba(34,197,94,0.12)' }]}>
                            <Ionicons name="mic" size={13} color="#22C55E" />
                            <Text style={[styles.timerText, { color: '#4ADE80' }]}>{formatTimer(callSeconds)}</Text>
                        </View>
                    )}
                </View>

                {/* Interactive On-Screen IVR Menu Guide */}
                {phase === 'IVR_SERVICE' && (
                    <View style={styles.ivrMenuCard}>
                        <Text style={styles.ivrMenuTitle}>Select Department (Press Keypad or Tap)</Text>
                        <View style={styles.serviceGrid}>
                            {SERVICE_OPTIONS.map(opt => (
                                <TouchableOpacity
                                    key={opt.key}
                                    onPress={() => handleKeypadPress(opt.key)}
                                    style={styles.serviceChip}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.serviceKeyBadge}>
                                        <Text style={styles.serviceKeyText}>{opt.key}</Text>
                                    </View>
                                    <Ionicons name={opt.icon} size={14} color="#F5A623" style={{ marginRight: 5 }} />
                                    <Text style={styles.serviceLabel} numberOfLines={1}>{opt.labelEn}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                )}

                {phase === 'IVR_LANGUAGE' && (
                    <View style={styles.ivrMenuCard}>
                        <Text style={styles.ivrMenuTitle}>Choose Language / Zaɓi Yare</Text>
                        <View style={styles.langRow}>
                            <TouchableOpacity
                                onPress={() => handleKeypadPress('1')}
                                style={styles.langBtn}
                                activeOpacity={0.85}
                            >
                                <Text style={styles.langNum}>1</Text>
                                <Text style={styles.langName}>English</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => handleKeypadPress('2')}
                                style={styles.langBtn}
                                activeOpacity={0.85}
                            >
                                <Text style={styles.langNum}>2</Text>
                                <Text style={styles.langName}>Hausa</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {phase === 'APOLOGY' && (
                    <View style={styles.ivrMenuCard}>
                        <Text style={styles.ivrMenuTitle}>
                            {selectedLang === 'ha' ? 'Zaɓin Gaba' : 'Next Options'}
                        </Text>
                        <View style={styles.langRow}>
                            <TouchableOpacity
                                onPress={handleRequestCallback}
                                style={[styles.langBtn, { borderColor: '#22C55E', backgroundColor: 'rgba(34,197,94,0.12)' }]}
                                activeOpacity={0.85}
                            >
                                <Text style={[styles.langNum, { color: '#4ADE80' }]}>1</Text>
                                <Text style={styles.langName}>
                                    {selectedLang === 'ha' ? 'Ku Sake Kirana' : 'Request Callback'}
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={playWelcomeAndServiceMenu}
                                style={styles.langBtn}
                                activeOpacity={0.85}
                            >
                                <Text style={styles.langNum}>0</Text>
                                <Text style={styles.langName}>
                                    {selectedLang === 'ha' ? 'Koma Farko' : 'Main Menu'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Live Audio Bridge Button when LiveKit Room is active */}
                {phase === 'CONNECTED' && livekitUrl ? (
                    <TouchableOpacity
                        onPress={() => Linking.openURL(livekitUrl)}
                        style={styles.audioBridgeBtn}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="volume-high" size={18} color="#030816" />
                        <Text style={styles.audioBridgeText}>Open Live HD Voice Channel</Text>
                    </TouchableOpacity>
                ) : null}

                {/* DTMF Interactive Keypad */}
                {isActiveCall && showKeypad && (
                    <View style={styles.keypadContainer}>
                        {KEYPAD_ROWS.map((row, rIdx) => (
                            <View key={rIdx} style={styles.keypadRow}>
                                {row.map(item => (
                                    <TouchableOpacity
                                        key={item.digit}
                                        onPress={() => handleKeypadPress(item.digit)}
                                        style={styles.keypadBtn}
                                        activeOpacity={0.65}
                                    >
                                        <Text style={styles.keypadDigit}>{item.digit}</Text>
                                        <Text style={styles.keypadSub}>{item.sub}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        ))}
                    </View>
                )}

                {/* Call Controls Footer */}
                <View style={styles.controlsRow}>
                    {!isActiveCall ? (
                        <TouchableOpacity
                            onPress={handleStartCall}
                            style={styles.startCallBtn}
                            activeOpacity={0.85}
                        >
                            <Ionicons name="call" size={22} color="#FFFFFF" />
                            <Text style={styles.startCallText}>
                                {phase === 'ENDED' || phase === 'CALLBACK_DONE' ? 'Call Again' : 'Start Voice Call'}
                            </Text>
                        </TouchableOpacity>
                    ) : (
                        <>
                            <TouchableOpacity
                                onPress={() => setIsMuted(m => !m)}
                                style={[styles.controlCircle, isMuted && styles.controlCircleActive]}
                            >
                                <Ionicons name={isMuted ? 'mic-off' : 'mic'} size={22} color="#FFFFFF" />
                                <Text style={styles.controlLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={handleEndCall}
                                style={styles.endCallCircle}
                                activeOpacity={0.85}
                            >
                                <Ionicons name="call" size={26} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => setIsSpeaker(s => !s)}
                                style={[styles.controlCircle, isSpeaker && styles.controlCircleActive]}
                            >
                                <Ionicons name={isSpeaker ? 'volume-high' : 'volume-medium'} size={22} color="#FFFFFF" />
                                <Text style={styles.controlLabel}>Speaker</Text>
                            </TouchableOpacity>
                        </>
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#030816',
    },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    backBtn: {
        width: 38,
        height: 38,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    securePill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.06)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    liveDot: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
        marginRight: 7,
    },
    securePillText: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#E2E8F0',
        letterSpacing: 1.2,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingBottom: 28,
    },
    avatarSection: {
        alignItems: 'center',
        marginTop: 10,
        marginBottom: 14,
    },
    pulseRing: {
        position: 'absolute',
        top: -8,
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 2,
    },
    avatarCircle: {
        width: 80,
        height: 80,
        borderRadius: 40,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#F5A623',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 14,
        elevation: 10,
    },
    headline: {
        marginTop: 14,
        fontSize: 20,
        fontWeight: '800',
        color: '#FFFFFF',
        textAlign: 'center',
    },
    subtitle: {
        marginTop: 5,
        fontSize: 12.5,
        color: '#94A3B8',
        textAlign: 'center',
        lineHeight: 18,
        paddingHorizontal: 10,
    },
    timerBadge: {
        marginTop: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 16,
        backgroundColor: 'rgba(245,166,35,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(245,166,35,0.35)',
    },
    timerText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#FCD34D',
    },
    ivrMenuCard: {
        backgroundColor: 'rgba(255,255,255,0.05)',
        borderRadius: 16,
        padding: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
        marginBottom: 14,
    },
    ivrMenuTitle: {
        fontSize: 11.5,
        fontWeight: '700',
        color: '#F5A623',
        marginBottom: 10,
        textAlign: 'center',
        letterSpacing: 0.5,
    },
    serviceGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    serviceChip: {
        width: '48.5%',
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(15,23,42,0.85)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        borderRadius: 11,
        paddingVertical: 8,
        paddingHorizontal: 8,
    },
    serviceKeyBadge: {
        width: 22,
        height: 22,
        borderRadius: 6,
        backgroundColor: '#F5A623',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 7,
    },
    serviceKeyText: {
        fontSize: 12,
        fontWeight: '900',
        color: '#030816',
    },
    serviceLabel: {
        flex: 1,
        fontSize: 11.5,
        fontWeight: '700',
        color: '#F1F5F9',
    },
    langRow: {
        flexDirection: 'row',
        gap: 10,
    },
    langBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: 'rgba(15,23,42,0.85)',
        borderWidth: 1,
        borderColor: 'rgba(245,166,35,0.35)',
        borderRadius: 12,
        paddingVertical: 12,
    },
    langNum: {
        fontSize: 16,
        fontWeight: '900',
        color: '#F5A623',
    },
    langName: {
        fontSize: 14,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    audioBridgeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#F5A623',
        borderRadius: 14,
        paddingVertical: 13,
        marginBottom: 14,
    },
    audioBridgeText: {
        fontSize: 14,
        fontWeight: '800',
        color: '#030816',
    },
    keypadContainer: {
        alignItems: 'center',
        gap: 10,
        marginBottom: 18,
    },
    keypadRow: {
        flexDirection: 'row',
        gap: 18,
    },
    keypadBtn: {
        width: 72,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'rgba(255,255,255,0.07)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    keypadDigit: {
        fontSize: 22,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    keypadSub: {
        fontSize: 8.5,
        fontWeight: '700',
        color: '#94A3B8',
        letterSpacing: 0.6,
        marginTop: 1,
    },
    controlsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 28,
        marginTop: 6,
    },
    startCallBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: '#16A34A',
        paddingHorizontal: 32,
        paddingVertical: 15,
        borderRadius: 30,
        shadowColor: '#16A34A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 12,
        elevation: 8,
    },
    startCallText: {
        fontSize: 16,
        fontWeight: '800',
        color: '#FFFFFF',
    },
    controlCircle: {
        width: 58,
        height: 58,
        borderRadius: 29,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    controlCircleActive: {
        backgroundColor: 'rgba(245,166,35,0.22)',
        borderColor: '#F5A623',
    },
    controlLabel: {
        fontSize: 9.5,
        color: '#CBD5E1',
        marginTop: 2,
        fontWeight: '600',
    },
    endCallCircle: {
        width: 66,
        height: 66,
        borderRadius: 33,
        backgroundColor: '#DC2626',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#DC2626',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 12,
        elevation: 10,
    },
});
