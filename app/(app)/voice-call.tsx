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
    Image,
    Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../services/supabase';
import { buildLiveKitMeetUrl } from '../../services/livekit';

const BRAND_LOGO = require('../../assets/images/logo.png');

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
    spokenHa: string;
    icon: keyof typeof Ionicons.glyphMap;
}

const SERVICE_OPTIONS: ServiceOption[] = [
    { key: '1', id: 'data', labelEn: 'Data Support', labelHa: 'Taimakon Data', spokenHa: 'taimakon data', icon: 'wifi' },
    { key: '2', id: 'airtime', labelEn: 'Airtime', labelHa: 'Katin Kira', spokenHa: 'taimakon katin kira', icon: 'call' },
    { key: '3', id: 'nin', labelEn: 'NIN Services', labelHa: 'Aikin NIN', spokenHa: 'ayyukan NIN', icon: 'card' },
    { key: '4', id: 'bvn', labelEn: 'BVN Services', labelHa: 'Aikin BVN', spokenHa: 'ayyukan BVN', icon: 'finger-print' },
    { key: '5', id: 'cac', labelEn: 'CAC Reg', labelHa: 'Rajistar CAC', spokenHa: 'rajistar kasuwanci ta CAC', icon: 'business' },
    { key: '6', id: 'wallet', labelEn: 'Wallet & More', labelHa: 'Walet & Wasu', spokenHa: 'walet da sauran ayyuka', icon: 'wallet' },
];

const KEYPAD_ROWS = [
    [
        { digit: '1', sub: 'DATA • EN' },
        { digit: '2', sub: 'AIR • HA' },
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

// Authentic DTMF frequency pairs (Hz) used by flagship phone dialers
const DTMF_FREQS: Record<string, [number, number]> = {
    '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
    '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
    '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
    '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

export default function InAppVoiceCallScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();

    const [phase, setPhase] = useState<CallPhase>('IDLE');
    const [preferredIntroLang, setPreferredIntroLang] = useState<'en' | 'ha'>('ha');
    const [selectedService, setSelectedService] = useState<ServiceOption | null>(null);
    const [selectedLang, setSelectedLang] = useState<'en' | 'ha' | null>(null);
    const [agentName, setAgentName] = useState<string>('');
    const [statusHeadline, setStatusHeadline] = useState('Abu Mafhal Voice Care');
    const [ivrSubtitle, setIvrSubtitle] = useState('HD Encrypted IVR & Direct Support');
    const [spokenCaption, setSpokenCaption] = useState(
        'Zaɓi yaren maraba (Hausa ko English) sannan ka danna kiran waya domin magana da wakilinmu.'
    );
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [isSpeaker, setIsSpeaker] = useState(true);
    const [showKeypad, setShowKeypad] = useState(true);
    const [callSeconds, setCallSeconds] = useState(0);
    const [ringCountdown, setRingCountdown] = useState(25);
    const [livekitUrl, setLivekitUrl] = useState<string>('');
    const [ivrPath, setIvrPath] = useState<any[]>([]);
    const [dialedDigits, setDialedDigits] = useState<string>('');

    const callIdRef = useRef<string | null>(null);
    const phaseRef = useRef<CallPhase>('IDLE');
    const ringTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const realtimeChannelRef = useRef<any>(null);
    const activeSoundRef = useRef<Audio.Sound | null>(null);
    const activeWebAudioRef = useRef<any>(null);
    const audioCtxRef = useRef<any>(null);
    const speechEpochRef = useRef<number>(0);

    // Smooth flagship animations
    const sonar1 = useRef(new Animated.Value(0)).current;
    const sonar2 = useRef(new Animated.Value(0)).current;
    const eqBars = useRef([
        new Animated.Value(0.35),
        new Animated.Value(0.65),
        new Animated.Value(0.95),
        new Animated.Value(0.55),
        new Animated.Value(0.4),
    ]).current;

    useEffect(() => {
        phaseRef.current = phase;
    }, [phase]);

    // Continuous flagship sonar rings
    useEffect(() => {
        const makeRing = (val: Animated.Value, delayMs: number) =>
            Animated.loop(
                Animated.sequence([
                    Animated.delay(delayMs),
                    Animated.timing(val, { toValue: 1, duration: 2200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
                    Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true }),
                ])
            );

        const a1 = makeRing(sonar1, 0);
        const a2 = makeRing(sonar2, 1100);
        a1.start();
        a2.start();
        return () => {
            a1.stop();
            a2.stop();
        };
    }, [sonar1, sonar2]);

    // Animated voice equalizer bars while speaking or connected
    useEffect(() => {
        if (!isSpeaking && phase !== 'CONNECTED' && phase !== 'RINGING') {
            eqBars.forEach(b => b.setValue(0.3));
            return;
        }
        const anims = eqBars.map((bar, i) =>
            Animated.loop(
                Animated.sequence([
                    Animated.timing(bar, {
                        toValue: 0.95,
                        duration: 240 + i * 75,
                        easing: Easing.inOut(Easing.ease),
                        useNativeDriver: true,
                    }),
                    Animated.timing(bar, {
                        toValue: 0.25,
                        duration: 260 + i * 65,
                        easing: Easing.inOut(Easing.ease),
                        useNativeDriver: true,
                    }),
                ])
            )
        );
        anims.forEach(a => a.start());
        return () => anims.forEach(a => a.stop());
    }, [isSpeaking, phase, eqBars]);

    // Flagship Phone Keypad DTMF Tone Generator
    const playDtmfTone = useCallback((digit: string) => {
        if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            return;
        }
        try {
            const pair = DTMF_FREQS[digit];
            if (!pair || typeof window === 'undefined') return;
            const AudioContextCls = (window as any).AudioContext || (window as any).webkitAudioContext;
            if (!AudioContextCls) return;
            if (!audioCtxRef.current) {
                audioCtxRef.current = new AudioContextCls();
            }
            const ctx = audioCtxRef.current;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const osc1 = ctx.createOscillator();
            const osc2 = ctx.createOscillator();
            const gain = ctx.createGain();
            osc1.frequency.value = pair[0];
            osc2.frequency.value = pair[1];
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
            osc1.connect(gain);
            osc2.connect(gain);
            gain.connect(ctx.destination);
            osc1.start();
            osc2.start();
            osc1.stop(ctx.currentTime + 0.15);
            osc2.stop(ctx.currentTime + 0.15);
        } catch (_) {}
    }, []);

    const stopSpeech = useCallback(async () => {
        speechEpochRef.current += 1;
        setIsSpeaking(false);
        try {
            if (activeWebAudioRef.current) {
                activeWebAudioRef.current.pause();
                activeWebAudioRef.current.currentTime = 0;
                activeWebAudioRef.current = null;
            }
        } catch (_) {}

        try {
            if (activeSoundRef.current) {
                const s = activeSoundRef.current;
                activeSoundRef.current = null;
                await s.stopAsync().catch(() => {});
                await s.unloadAsync().catch(() => {});
            }
        } catch (_) {}

        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
            } else {
                Speech.stop();
            }
        } catch (_) {}
    }, []);

    // Crystal-Clear Neural HD TTS with automatic device speech fallback
    const speakPrompt = useCallback(async (text: string, lang: 'en' | 'ha' = 'en') => {
        await stopSpeech();
        const myEpoch = speechEpochRef.current;
        setSpokenCaption(text);
        setIsSpeaking(true);

        // 1. Try Server-Side Neural HD Voice (crystal clear Hausa & English MP3)
        try {
            const { data } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'tts', text, language: lang },
            });

            if (speechEpochRef.current !== myEpoch) return;

            if (data?.success && data?.audioBase64) {
                const dataUri = `data:${data.mimeType || 'audio/mpeg'};base64,${data.audioBase64}`;
                if (Platform.OS === 'web' && typeof window !== 'undefined' && (window as any).Audio) {
                    const audio = new (window as any).Audio(dataUri);
                    audio.volume = isSpeaker ? 1.0 : 0.6;
                    activeWebAudioRef.current = audio;
                    audio.onended = () => {
                        if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                        if (activeWebAudioRef.current === audio) activeWebAudioRef.current = null;
                    };
                    audio.onerror = () => {
                        if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                    };
                    await audio.play();
                    return;
                } else {
                    await Audio.setAudioModeAsync({
                        playsInSilentModeIOS: true,
                        staysActiveInBackground: false,
                        shouldDuckAndroid: true,
                        playThroughEarpieceAndroid: !isSpeaker,
                    }).catch(() => {});

                    const { sound } = await Audio.Sound.createAsync(
                        { uri: dataUri },
                        { shouldPlay: true, volume: 1.0 }
                    );
                    if (speechEpochRef.current !== myEpoch) {
                        await sound.unloadAsync().catch(() => {});
                        return;
                    }
                    activeSoundRef.current = sound;
                    sound.setOnPlaybackStatusUpdate((st) => {
                        if (st.isLoaded && !st.isPlaying && st.didJustFinish) {
                            if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                            sound.unloadAsync().catch(() => {});
                            if (activeSoundRef.current === sound) activeSoundRef.current = null;
                        }
                    });
                    return;
                }
            }
        } catch (neuralErr) {
            console.warn('[VoiceCall] Neural TTS note, using crisp device fallback:', neuralErr);
        }

        if (speechEpochRef.current !== myEpoch) return;

        // 2. Fallback: Crisp slowed device TTS (with best available Nigerian/UK/Hausa voice)
        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                const utter = new SpeechSynthesisUtterance(text);
                const voices = window.speechSynthesis.getVoices() || [];
                const preferred =
                    voices.find(v => v.lang.toLowerCase().startsWith(lang === 'ha' ? 'ha' : 'en-ng')) ||
                    voices.find(v => v.lang.toLowerCase().startsWith('en-gb')) ||
                    voices[0];
                if (preferred) utter.voice = preferred;
                utter.lang = lang === 'ha' ? 'ha-NG' : 'en-NG';
                utter.rate = lang === 'ha' ? 0.84 : 0.92;
                utter.onend = () => {
                    if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                };
                utter.onerror = () => {
                    if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                };
                window.speechSynthesis.speak(utter);
                return;
            }

            Speech.stop();
            Speech.speak(text, {
                language: lang === 'ha' ? 'en-NG' : 'en-US',
                rate: lang === 'ha' ? 0.82 : 0.9,
                pitch: 1.0,
                onDone: () => {
                    if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                },
                onError: () => {
                    if (speechEpochRef.current === myEpoch) setIsSpeaking(false);
                },
            });
        } catch (_) {
            setIsSpeaking(false);
        }
    }, [isSpeaker, stopSpeech]);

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

    const playWelcomeAndServiceMenu = useCallback((langOverride?: 'en' | 'ha') => {
        const promptLang = langOverride || preferredIntroLang;
        setPhase('IVR_SERVICE');
        setSelectedService(null);
        setSelectedLang(null);
        setDialedDigits('');
        setShowKeypad(true);

        if (promptLang === 'ha') {
            setStatusHeadline('Barka da Zuwa Abu Mafhal');
            setIvrSubtitle('Danna: 1 Data • 2 Airtime • 3 NIN • 4 BVN • 5 CAC • 6 Walet');
            speakPrompt(
                'Barka da zuwa cibiyar kula da abokan ciniki ta Abu Mafhal Sub. ' +
                'Domin taimakon Data, danna ɗaya. ' +
                'Domin taimakon katin kira na Airtime, danna biyu. ' +
                'Domin aikin NIN, danna uku. ' +
                'Domin aikin BVN, danna huɗu. ' +
                'Domin rajistar CAC, danna biyar. ' +
                'Domin Walet ko sauran ayyuka, danna shida. ' +
                'Danna sifili domin sake ji.',
                'ha'
            );
        } else {
            setStatusHeadline('Welcome to Abu Mafhal Care');
            setIvrSubtitle('Press: 1 Data • 2 Airtime • 3 NIN • 4 BVN • 5 CAC • 6 Wallet');
            speakPrompt(
                'Welcome to Abu Mafhal Sub Customer Care. ' +
                'For Data support, press 1. ' +
                'For Airtime support, press 2. ' +
                'For NIN services, press 3. ' +
                'For BVN services, press 4. ' +
                'For CAC registration, press 5. ' +
                'For Wallet and other enquiries, press 6. ' +
                'Press 0 to repeat.',
                'en'
            );
        }
    }, [preferredIntroLang, speakPrompt]);

    const playLanguageMenu = useCallback((service: ServiceOption) => {
        setPhase('IVR_LANGUAGE');
        setStatusHeadline(preferredIntroLang === 'ha' ? `${service.labelHa}` : `${service.labelEn}`);
        setIvrSubtitle('For English press 1  •  Domin Hausa danna 2');
        speakPrompt(
            `Kun zaɓi ${service.spokenHa}. ` +
            'Yanzu zaɓi yaren da kuke son magana da shi. ' +
            'For English, press 1. ' +
            'Domin yaren Hausa mai tsabta, danna biyu. ' +
            'Danna alamar tauraro domin komawa baya.',
            'ha'
        );
    }, [preferredIntroLang, speakPrompt]);

    const enterApologyState = useCallback((lang: 'en' | 'ha') => {
        clearAllTimers();
        setPhase('APOLOGY');
        setShowKeypad(true);
        if (lang === 'ha') {
            setStatusHeadline('Muna Ba Ku Haƙuri');
            setIvrSubtitle('Danna 1 domin mu sake kiranku • Danna 0 domin komawa farko');
            speakPrompt(
                'Muna ba ku haƙuri sosai. Dukkan wakilanmu suna tare da wasu kwastomomi ko ba su kusa a wannan lokacin. ' +
                'Danna ɗaya domin mu sake kiranku da zarar an samu dama, ko ku danna sifili don komawa menu na farko.',
                'ha'
            );
        } else {
            setStatusHeadline('All Agents Currently Busy');
            setIvrSubtitle('Press 1 to request priority callback • Press 0 for main menu');
            speakPrompt(
                'We sincerely apologize. All our support agents are currently busy with other customers or unavailable right now. ' +
                'Press 1 to request a priority callback, or press 0 to return to the main menu.',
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
        setStatusHeadline(connectedAgentName || 'Support Agent');
        setIvrSubtitle(lang === 'ha' ? 'An haɗa kiranku • Murya a kunne' : 'Connected • HD Voice Active');
        startConnectedTimer();

        speakPrompt(
            lang === 'ha'
                ? `An haɗa kiranku da ${connectedAgentName || 'wakilinmu'} lafiya. Kuna iya fara magana yanzu.`
                : `You are now connected with ${connectedAgentName || 'our support specialist'}. You may speak now.`,
            lang
        );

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

                try {
                    const { data } = await supabase.functions.invoke('voice-call-center', {
                        body: { action: 'reroute_next_agent', callId: cId },
                    });

                    if (data?.alreadyResolved) return;

                    if (data?.routed && data?.agent) {
                        setAgentName(data.agent.name);
                        setStatusHeadline(`Transferring • ${data.agent.name}`);
                        setIvrSubtitle(
                            lang === 'ha'
                                ? 'Wakilin farko yana tare da wani — ana tura kira zuwa wani wakili...'
                                : 'Agent busy — transferring to next available specialist...'
                        );
                        speakPrompt(
                            lang === 'ha'
                                ? 'Wakilinmu yana tare da wani kwastoma a yanzu. Muna tura kiranku zuwa wani wakili, da fatan a ɗan dakata.'
                                : 'Our agent is currently assisting another customer. Transferring your call to the next available agent, please hold.',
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
        setStatusHeadline(lang === 'ha' ? 'Ana Tura Kiranku...' : 'Connecting Your Call...');
        setIvrSubtitle(lang === 'ha' ? `${service.labelHa} • Yaren Hausa` : `${service.labelEn} • English`);

        speakPrompt(
            lang === 'ha'
                ? `Mun gode sosai. Da fatan za ku ɗan jira yayin da muke tura kiranku na ${service.spokenHa} zuwa ga wakilinmu.`
                : `Thank you. Please hold while we connect your ${service.labelEn} request to an available support agent.`,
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
                setStatusHeadline(data.agent.name);
                setIvrSubtitle(
                    lang === 'ha'
                        ? `Ana kira (${data.agent.role === 'admin' ? 'Admin Support' : 'Wakili'}) • ${service.labelHa}`
                        : `Ringing (${data.agent.role === 'admin' ? 'Admin Support' : 'Specialist'}) • ${service.labelEn}`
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
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        }
        setLivekitUrl('');
        setIvrPath([]);
        setAgentName('');
        setDialedDigits('');
        setShowKeypad(true);
        setStatusHeadline(preferredIntroLang === 'ha' ? 'Ana Haɗa Kira...' : 'Dialing Care Center...');
        setIvrSubtitle('Connecting to secure Abu Mafhal Voice Gateway...');

        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'start_call' },
            });
            if (error || !data?.success || !data?.call?.id) {
                setStatusHeadline('Connection Notice');
                setIvrSubtitle(data?.error || error?.message || 'Unable to connect right now. Please try again.');
                return;
            }
            callIdRef.current = data.call.id;
            playWelcomeAndServiceMenu(preferredIntroLang);
        } catch (err: any) {
            setStatusHeadline('Network Error');
            setIvrSubtitle(err?.message || 'Please check your internet connection.');
        }
    };

    const handleEndCall = async () => {
        if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }
        await stopSpeech();
        clearAllTimers();
        cleanupRealtime();

        const activeId = callIdRef.current;
        if (activeId) {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'end_call', callId: activeId, reason: 'caller_hangup' },
            }).catch(() => {});
        }
        setPhase('ENDED');
        const lang = selectedLang || preferredIntroLang;
        setStatusHeadline(lang === 'ha' ? 'An Yanke Kira' : 'Call Ended');
        setIvrSubtitle(lang === 'ha' ? 'Mun gode da kiran Abu Mafhal Sub.' : 'Thank you for calling Abu Mafhal Sub.');
        setSpokenCaption(lang === 'ha' ? 'Kira ya ƙare lafiya.' : 'Call ended cleanly.');
    };

    const handleRequestCallback = async () => {
        const activeId = callIdRef.current;
        const lang = selectedLang || preferredIntroLang;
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
            setIvrSubtitle('Wakilinmu ko Admin zai sake kiranku da zarar an samu dama.');
            speakPrompt('Mun gode. An karɓi buƙatarku. Wakilinmu ko Admin zai sake kiranku nan ba da daɗewa ba.', 'ha');
        } else {
            setStatusHeadline('Callback Request Confirmed ✅');
            setIvrSubtitle('A support specialist or admin will reach out to you shortly.');
            speakPrompt('Thank you. Your callback request has been received. Our team will reach out to you shortly.', 'en');
        }
    };

    const handleKeypadPress = (digit: string) => {
        playDtmfTone(digit);
        setDialedDigits(prev => (prev + digit).slice(-12));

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
                speakPrompt(
                    preferredIntroLang === 'ha'
                        ? 'Lambar da aka danna ba ta daidai ba. Ku danna ɗaya zuwa shida, ko sifili don sake ji.'
                        : 'Invalid key. Please press 1 to 6, or press 0 to repeat.',
                    preferredIntroLang
                );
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
                speakPrompt('Ba a gane wannan lambar ba. For English press 1. Domin Hausa, danna biyu.', 'ha');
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

    const sonarRingStyle = (anim: Animated.Value) => ({
        opacity: anim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.55, 0.18, 0] }),
        transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] }) }],
    });

    return (
        <View style={styles.root}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            {/* Flagship Phone Call Midnight Ambient Backdrop */}
            <LinearGradient
                colors={['#020617', '#0A193A', '#040B1C']}
                locations={[0, 0.45, 1]}
                style={StyleSheet.absoluteFillObject}
            />
            <View style={styles.ambientGlowTop} />
            <View style={styles.ambientGlowBottom} />

            {/* Top Safe Header */}
            <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 8, 18) }]}>
                <TouchableOpacity onPress={() => router.back()} style={styles.glassIconBtn} activeOpacity={0.8}>
                    <Ionicons name="chevron-down" size={20} color="#E2E8F0" />
                </TouchableOpacity>

                <View style={styles.hdPill}>
                    <View
                        style={[
                            styles.hdDot,
                            { backgroundColor: phase === 'CONNECTED' ? '#22C55E' : isActiveCall ? '#F5A623' : '#38BDF8' },
                        ]}
                    />
                    <Text style={styles.hdPillText}>
                        {phase === 'CONNECTED' ? 'HD VOICE ACTIVE' : '256-BIT ENCRYPTED IVR'}
                    </Text>
                </View>

                <TouchableOpacity
                    onPress={() => setShowKeypad(k => !k)}
                    style={[styles.glassIconBtn, showKeypad && isActiveCall && styles.glassIconBtnActive]}
                    activeOpacity={0.8}
                >
                    <Ionicons name="keypad" size={18} color={showKeypad && isActiveCall ? '#F5A623' : '#CBD5E1'} />
                </TouchableOpacity>
            </View>

            {/* Scrollable Center Stage (Leaves generous room above bottom call dock) */}
            <ScrollView
                style={styles.centerScroll}
                contentContainerStyle={styles.centerContent}
                showsVerticalScrollIndicator={false}
            >
                {/* Flagship Avatar Medallion with Multi-Wave Sonar */}
                <View style={styles.avatarStage}>
                    {isActiveCall && (
                        <>
                            <Animated.View
                                style={[
                                    styles.sonarCircle,
                                    sonarRingStyle(sonar1),
                                    { borderColor: phase === 'CONNECTED' ? '#22C55E' : '#F5A623' },
                                ]}
                            />
                            <Animated.View
                                style={[
                                    styles.sonarCircle,
                                    sonarRingStyle(sonar2),
                                    { borderColor: phase === 'CONNECTED' ? '#34D399' : '#38BDF8' },
                                ]}
                            />
                        </>
                    )}

                    <LinearGradient
                        colors={phase === 'CONNECTED' ? ['#22C55E', '#15803D'] : ['#FDE68A', '#F5A623', '#B45309']}
                        style={styles.medallionBorder}
                    >
                        <View style={styles.medallionInner}>
                            <Image source={BRAND_LOGO} style={styles.medallionLogo} resizeMode="cover" />
                        </View>
                    </LinearGradient>

                    <View style={styles.roleCornerBadge}>
                        <Ionicons
                            name={phase === 'CONNECTED' ? 'headset' : phase === 'APOLOGY' ? 'time' : 'call'}
                            size={12}
                            color="#020617"
                        />
                    </View>
                </View>

                {/* Equalizer Bars + Headline + Timer */}
                <View style={styles.eqRow}>
                    {eqBars.map((val, idx) => (
                        <Animated.View
                            key={idx}
                            style={[
                                styles.eqBar,
                                {
                                    backgroundColor: phase === 'CONNECTED' ? '#4ADE80' : '#F5A623',
                                    transform: [{ scaleY: val }],
                                },
                            ]}
                        />
                    ))}
                </View>

                <Text style={styles.headline}>{statusHeadline}</Text>
                <Text style={styles.subtitle}>{ivrSubtitle}</Text>

                {phase === 'RINGING' && (
                    <View style={styles.statusChipAmber}>
                        <Ionicons name="radio" size={13} color="#FCD34D" />
                        <Text style={styles.statusChipAmberText}>
                            Ringing {agentName} • {ringCountdown}s
                        </Text>
                    </View>
                )}

                {phase === 'CONNECTED' && (
                    <View style={styles.statusChipGreen}>
                        <Ionicons name="mic" size={13} color="#4ADE80" />
                        <Text style={styles.statusChipGreenText}>{formatTimer(callSeconds)} • Live Audio</Text>
                    </View>
                )}

                {/* Live Bilingual Voice Subtitle & Replay Glass Card */}
                <View style={styles.captionCard}>
                    <View style={styles.captionHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Ionicons name="volume-high" size={13} color="#F5A623" />
                            <Text style={styles.captionLabel}>
                                {isSpeaking ? 'SPEAKING NOW...' : 'VOICE GUIDE'}
                            </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            {dialedDigits ? (
                                <Text style={styles.dialedBadge}>#{dialedDigits}</Text>
                            ) : null}
                            {isActiveCall && (
                                <TouchableOpacity
                                    onPress={() => speakPrompt(spokenCaption, selectedLang || preferredIntroLang)}
                                    style={styles.repeatBtn}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name="refresh" size={12} color="#F5A623" />
                                    <Text style={styles.repeatText}>Repeat</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                    <Text style={styles.captionText}>{spokenCaption}</Text>
                </View>

                {/* Step 1 Quick Tap Chips + Keypad */}
                {phase === 'IVR_SERVICE' && (
                    <View style={styles.quickGrid}>
                        {SERVICE_OPTIONS.map(opt => (
                            <TouchableOpacity
                                key={opt.key}
                                onPress={() => handleKeypadPress(opt.key)}
                                style={styles.deptTile}
                                activeOpacity={0.8}
                            >
                                <View style={styles.deptNum}>
                                    <Text style={styles.deptNumText}>{opt.key}</Text>
                                </View>
                                <Ionicons name={opt.icon} size={14} color="#F5A623" style={{ marginRight: 5 }} />
                                <Text style={styles.deptName} numberOfLines={1}>
                                    {preferredIntroLang === 'ha' ? opt.labelHa : opt.labelEn}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}

                {phase === 'IVR_LANGUAGE' && (
                    <View style={styles.langSelectorCard}>
                        <TouchableOpacity onPress={() => handleKeypadPress('1')} style={styles.langPillBtn} activeOpacity={0.85}>
                            <View style={styles.deptNum}><Text style={styles.deptNumText}>1</Text></View>
                            <Text style={styles.langPillText}>English</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleKeypadPress('2')} style={styles.langPillBtn} activeOpacity={0.85}>
                            <View style={[styles.deptNum, { backgroundColor: '#22C55E' }]}><Text style={styles.deptNumText}>2</Text></View>
                            <Text style={styles.langPillText}>Hausa (Tsabta)</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {phase === 'APOLOGY' && (
                    <View style={styles.langSelectorCard}>
                        <TouchableOpacity
                            onPress={handleRequestCallback}
                            style={[styles.langPillBtn, { borderColor: '#22C55E', backgroundColor: 'rgba(34,197,94,0.14)' }]}
                            activeOpacity={0.85}
                        >
                            <View style={[styles.deptNum, { backgroundColor: '#22C55E' }]}><Text style={styles.deptNumText}>1</Text></View>
                            <Text style={styles.langPillText}>
                                {(selectedLang || preferredIntroLang) === 'ha' ? 'Ku Sake Kirana' : 'Request Callback'}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => playWelcomeAndServiceMenu()} style={styles.langPillBtn} activeOpacity={0.85}>
                            <View style={styles.deptNum}><Text style={styles.deptNumText}>0</Text></View>
                            <Text style={styles.langPillText}>
                                {(selectedLang || preferredIntroLang) === 'ha' ? 'Koma Farko' : 'Main Menu'}
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}

                {phase === 'CONNECTED' && livekitUrl ? (
                    <TouchableOpacity
                        onPress={() => Linking.openURL(livekitUrl)}
                        style={styles.hdBridgeBtn}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="mic-circle" size={20} color="#020617" />
                        <Text style={styles.hdBridgeText}>Join Live HD Audio Room</Text>
                    </TouchableOpacity>
                ) : null}

                {/* Flagship Circular Glass DTMF Keypad */}
                {isActiveCall && showKeypad && (
                    <View style={styles.keypadGrid}>
                        {KEYPAD_ROWS.map((row, rIdx) => (
                            <View key={rIdx} style={styles.keypadRow}>
                                {row.map(item => (
                                    <TouchableOpacity
                                        key={item.digit}
                                        onPress={() => handleKeypadPress(item.digit)}
                                        style={styles.dialKey}
                                        activeOpacity={0.6}
                                    >
                                        <Text style={styles.dialDigit}>{item.digit}</Text>
                                        <Text style={styles.dialSub}>{item.sub}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            {/* Fixed Safe-Area Bottom Flagship Call Dock (NEVER hidden behind bottom bar!) */}
            <View style={[styles.bottomDockWrapper, { paddingBottom: Math.max(insets.bottom + 14, 24) }]}>
                {Platform.OS === 'ios' ? (
                    <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFillObject} />
                ) : (
                    <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(6, 14, 34, 0.94)' }]} />
                )}

                {!isActiveCall ? (
                    <View style={styles.idleDockContent}>
                        {/* Pre-Call Language Selector Pill */}
                        <View style={styles.preLangBar}>
                            <TouchableOpacity
                                onPress={() => setPreferredIntroLang('ha')}
                                style={[styles.preLangChip, preferredIntroLang === 'ha' && styles.preLangChipActive]}
                            >
                                <Text style={[styles.preLangText, preferredIntroLang === 'ha' && styles.preLangTextActive]}>
                                    🇳🇬 Hausa IVR
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setPreferredIntroLang('en')}
                                style={[styles.preLangChip, preferredIntroLang === 'en' && styles.preLangChipActive]}
                            >
                                <Text style={[styles.preLangText, preferredIntroLang === 'en' && styles.preLangTextActive]}>
                                    🇬🇧 English IVR
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <TouchableOpacity onPress={handleStartCall} style={styles.callStartPill} activeOpacity={0.85}>
                            <LinearGradient
                                colors={['#22C55E', '#16A34A']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={styles.callStartGradient}
                            >
                                <View style={styles.callStartIconCircle}>
                                    <Ionicons name="call" size={20} color="#16A34A" />
                                </View>
                                <Text style={styles.callStartText}>
                                    {phase === 'ENDED' || phase === 'CALLBACK_DONE' ? 'Call Support Again' : 'Call Abu Mafhal Care'}
                                </Text>
                                <Ionicons name="chevron-forward" size={18} color="#DCFCE7" />
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.activeDockRow}>
                        <TouchableOpacity
                            onPress={() => setIsMuted(m => !m)}
                            style={[styles.dockCircleBtn, isMuted && styles.dockCircleActive]}
                            activeOpacity={0.8}
                        >
                            <Ionicons name={isMuted ? 'mic-off' : 'mic'} size={22} color="#FFFFFF" />
                            <Text style={styles.dockCircleLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={handleEndCall} style={styles.hangupBtn} activeOpacity={0.85}>
                            <Ionicons name="call" size={27} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setIsSpeaker(s => !s)}
                            style={[styles.dockCircleBtn, isSpeaker && styles.dockCircleActive]}
                            activeOpacity={0.8}
                        >
                            <Ionicons name={isSpeaker ? 'volume-high' : 'volume-medium'} size={22} color="#FFFFFF" />
                            <Text style={styles.dockCircleLabel}>{isSpeaker ? 'Speaker' : 'Earpiece'}</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#020617',
    },
    ambientGlowTop: {
        position: 'absolute',
        top: -80,
        alignSelf: 'center',
        width: 320,
        height: 320,
        borderRadius: 160,
        backgroundColor: 'rgba(245, 166, 35, 0.08)',
    },
    ambientGlowBottom: {
        position: 'absolute',
        bottom: 60,
        right: -60,
        width: 260,
        height: 260,
        borderRadius: 130,
        backgroundColor: 'rgba(56, 189, 248, 0.08)',
    },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingBottom: 8,
    },
    glassIconBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    glassIconBtnActive: {
        borderColor: '#F5A623',
        backgroundColor: 'rgba(245, 166, 35, 0.16)',
    },
    hdPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.07)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
    },
    hdDot: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
        marginRight: 7,
    },
    hdPillText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#E2E8F0',
        letterSpacing: 1.1,
    },
    centerScroll: {
        flex: 1,
    },
    centerContent: {
        paddingHorizontal: 18,
        paddingTop: 8,
        paddingBottom: 24,
        alignItems: 'center',
    },
    avatarStage: {
        width: 112,
        height: 112,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 4,
    },
    sonarCircle: {
        position: 'absolute',
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 1.8,
    },
    medallionBorder: {
        width: 88,
        height: 88,
        borderRadius: 44,
        padding: 3,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#F5A623',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 16,
        elevation: 10,
    },
    medallionInner: {
        width: '100%',
        height: '100%',
        borderRadius: 42,
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
    },
    medallionLogo: {
        width: '106%',
        height: '106%',
    },
    roleCornerBadge: {
        position: 'absolute',
        bottom: 10,
        right: 10,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#F5A623',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#020617',
    },
    eqRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        height: 18,
        marginTop: 8,
    },
    eqBar: {
        width: 3.5,
        height: 16,
        borderRadius: 2,
    },
    headline: {
        marginTop: 8,
        fontSize: 22,
        fontWeight: '900',
        color: '#FFFFFF',
        textAlign: 'center',
        letterSpacing: 0.2,
    },
    subtitle: {
        marginTop: 4,
        fontSize: 12.5,
        color: '#94A3B8',
        textAlign: 'center',
        lineHeight: 18,
    },
    statusChipAmber: {
        marginTop: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 5,
        borderRadius: 16,
        backgroundColor: 'rgba(245,166,35,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,166,35,0.35)',
    },
    statusChipAmberText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#FCD34D',
    },
    statusChipGreen: {
        marginTop: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 5,
        borderRadius: 16,
        backgroundColor: 'rgba(34,197,94,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(34,197,94,0.35)',
    },
    statusChipGreenText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#4ADE80',
    },
    captionCard: {
        width: '100%',
        marginTop: 14,
        backgroundColor: 'rgba(255,255,255,0.055)',
        borderRadius: 16,
        padding: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    captionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 5,
    },
    captionLabel: {
        fontSize: 10,
        fontWeight: '800',
        color: '#F5A623',
        letterSpacing: 0.8,
    },
    dialedBadge: {
        fontSize: 11,
        fontWeight: '800',
        color: '#38BDF8',
    },
    repeatBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(245,166,35,0.15)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 10,
    },
    repeatText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#FCD34D',
    },
    captionText: {
        fontSize: 12.5,
        color: '#E2E8F0',
        lineHeight: 18,
        fontWeight: '500',
    },
    quickGrid: {
        width: '100%',
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        gap: 8,
        marginTop: 12,
    },
    deptTile: {
        width: '48.5%',
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(15,23,42,0.85)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.11)',
        borderRadius: 12,
        paddingVertical: 9,
        paddingHorizontal: 10,
    },
    deptNum: {
        width: 22,
        height: 22,
        borderRadius: 7,
        backgroundColor: '#F5A623',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 7,
    },
    deptNumText: {
        fontSize: 11.5,
        fontWeight: '900',
        color: '#020617',
    },
    deptName: {
        flex: 1,
        fontSize: 12,
        fontWeight: '700',
        color: '#F8FAFC',
    },
    langSelectorCard: {
        width: '100%',
        flexDirection: 'row',
        gap: 10,
        marginTop: 12,
    },
    langPillBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(15,23,42,0.88)',
        borderWidth: 1,
        borderColor: 'rgba(245,166,35,0.4)',
        borderRadius: 14,
        paddingVertical: 13,
        paddingHorizontal: 10,
    },
    langPillText: {
        fontSize: 13.5,
        fontWeight: '800',
        color: '#FFFFFF',
    },
    hdBridgeBtn: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#F5A623',
        borderRadius: 14,
        paddingVertical: 13,
        marginTop: 12,
    },
    hdBridgeText: {
        fontSize: 14,
        fontWeight: '900',
        color: '#020617',
    },
    keypadGrid: {
        alignItems: 'center',
        gap: 10,
        marginTop: 14,
    },
    keypadRow: {
        flexDirection: 'row',
        gap: 20,
    },
    dialKey: {
        width: 72,
        height: 62,
        borderRadius: 31,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    dialDigit: {
        fontSize: 23,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    dialSub: {
        fontSize: 8,
        fontWeight: '700',
        color: '#94A3B8',
        letterSpacing: 0.6,
        marginTop: 1,
    },
    bottomDockWrapper: {
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.1)',
        paddingTop: 14,
        paddingHorizontal: 20,
        overflow: 'hidden',
    },
    idleDockContent: {
        gap: 12,
    },
    preLangBar: {
        flexDirection: 'row',
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderRadius: 12,
        padding: 4,
        gap: 6,
    },
    preLangChip: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 9,
        alignItems: 'center',
    },
    preLangChipActive: {
        backgroundColor: '#F5A623',
    },
    preLangText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#CBD5E1',
    },
    preLangTextActive: {
        color: '#020617',
        fontWeight: '800',
    },
    callStartPill: {
        borderRadius: 28,
        overflow: 'hidden',
        shadowColor: '#22C55E',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 14,
        elevation: 8,
    },
    callStartGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 10,
        paddingHorizontal: 14,
    },
    callStartIconCircle: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        justifyContent: 'center',
        alignItems: 'center',
    },
    callStartText: {
        fontSize: 15.5,
        fontWeight: '900',
        color: '#FFFFFF',
        letterSpacing: 0.3,
    },
    activeDockRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
    },
    dockCircleBtn: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    dockCircleActive: {
        backgroundColor: 'rgba(245,166,35,0.24)',
        borderColor: '#F5A623',
    },
    dockCircleLabel: {
        fontSize: 9.5,
        color: '#E2E8F0',
        marginTop: 2,
        fontWeight: '600',
    },
    hangupBtn: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: '#DC2626',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#EF4444',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.5,
        shadowRadius: 14,
        elevation: 10,
    },
});
