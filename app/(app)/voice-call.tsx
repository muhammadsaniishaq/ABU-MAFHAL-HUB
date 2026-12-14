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
const CALL_BG_PORTRAIT = require('../../assets/images/ceo.jpg');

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

    const activeLang = selectedLang || preferredIntroLang;
    const topStatusLabel =
        phase === 'CONNECTED'
            ? formatTimer(callSeconds)
            : phase === 'RINGING'
            ? `Calling ${agentName}... ${ringCountdown}s`
            : phase === 'ROUTING'
            ? 'Connecting...'
            : isActiveCall
            ? 'Calling...'
            : phase === 'CALLBACK_DONE'
            ? 'Callback Scheduled'
            : phase === 'ENDED'
            ? 'Call Ended'
            : 'Abu Mafhal Care';

    const keypadHint =
        phase === 'IVR_SERVICE'
            ? activeLang === 'ha'
                ? '1 NIN  •  2 BVN  •  3 CAC  •  4 Data  •  5 Airtime'
                : '1 NIN  •  2 BVN  •  3 CAC  •  4 Data  •  5 Airtime'
            : phase === 'IVR_LANGUAGE'
            ? '1 English   •   2 Hausa'
            : phase === 'APOLOGY'
            ? activeLang === 'ha'
                ? '1 Ku Sake Kirana   •   0 Koma Farko'
                : '1 Request Callback   •   0 Main Menu'
            : dialedDigits
            ? `#${dialedDigits}`
            : '';

    return (
        <View style={styles.root}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            {/* Full-Bleed Portrait Background */}
            <Image source={CALL_BG_PORTRAIT} style={StyleSheet.absoluteFillObject} resizeMode="cover" />

            {/* Subtle Top & Bottom Vignette */}
            <LinearGradient
                colors={['rgba(0, 0, 0, 0.48)', 'rgba(0, 0, 0, 0.02)', 'rgba(0, 0, 0, 0.22)', 'rgba(0, 0, 0, 0.68)']}
                locations={[0, 0.28, 0.65, 1]}
                style={StyleSheet.absoluteFillObject}
                pointerEvents="none"
            />

            {/* Minimal Top Status & Caller Title (No noisy boxes) */}
            <View style={[styles.topHeader, { paddingTop: Math.max(insets.top + 10, 24) }]}>
                <View style={styles.topActionRow}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.topBackBtn} activeOpacity={0.7}>
                        <Ionicons name="chevron-down" size={22} color="rgba(255,255,255,0.85)" />
                    </TouchableOpacity>

                    <View style={styles.topCallingRow}>
                        <View
                            style={[
                                styles.topStatusDot,
                                {
                                    backgroundColor:
                                        phase === 'CONNECTED' ? '#22C55E' : isActiveCall ? '#EC4899' : '#F5A623',
                                },
                            ]}
                        />
                        <Text style={styles.topCallingText}>{topStatusLabel}</Text>
                    </View>

                    <View style={styles.topBackSpacer} />
                </View>

                <Text style={styles.callerName} numberOfLines={1}>
                    {phase === 'RINGING' || phase === 'CONNECTED' ? agentName : 'Abu Mafhal Care'}
                </Text>
                <Text style={styles.callerSub} numberOfLines={1}>
                    {phase === 'CONNECTED'
                        ? `${selectedService ? (activeLang === 'ha' ? selectedService.labelHa : selectedService.labelEn) : 'Customer Care'}  •  HD`
                        : isActiveCall
                        ? ivrSubtitle
                        : 'Mobile  09065645747'}
                </Text>
            </View>

            {/* Open Portrait Stage — Only shows clean Keypad or Callback pill when needed */}
            <View style={styles.middleStage} pointerEvents="box-none">
                {phase === 'APOLOGY' && !showKeypad && (
                    <TouchableOpacity
                        onPress={handleRequestCallback}
                        style={styles.cleanCallbackPill}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="call-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.cleanCallbackText}>
                            {activeLang === 'ha' ? 'Ku Sake Kirana (Press 1)' : 'Request Callback (Press 1)'}
                        </Text>
                    </TouchableOpacity>
                )}

                {isActiveCall && showKeypad && (
                    <View style={styles.keypadOverlay}>
                        {keypadHint ? <Text style={styles.keypadHintText}>{keypadHint}</Text> : null}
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
                    </View>
                )}
            </View>

            {/* Floating Frosted Glass Call Dock */}
            <View style={{ paddingBottom: Math.max(insets.bottom + 10, 18), paddingHorizontal: 18 }}>
                <View style={styles.frostedDockCard}>
                    {Platform.OS === 'ios' ? (
                        <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFillObject} />
                    ) : (
                        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(20, 24, 34, 0.70)' }]} />
                    )}

                    {!isActiveCall ? (
                        <View style={styles.idleDockContent}>
                            <View style={styles.preLangBar}>
                                <TouchableOpacity
                                    onPress={() => setPreferredIntroLang('ha')}
                                    style={[styles.preLangChip, preferredIntroLang === 'ha' && styles.preLangChipActive]}
                                >
                                    <Text style={[styles.preLangText, preferredIntroLang === 'ha' && styles.preLangTextActive]}>
                                        Hausa
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => setPreferredIntroLang('en')}
                                    style={[styles.preLangChip, preferredIntroLang === 'en' && styles.preLangChipActive]}
                                >
                                    <Text style={[styles.preLangText, preferredIntroLang === 'en' && styles.preLangTextActive]}>
                                        English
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
                                    <Ionicons name="call" size={22} color="#FFFFFF" />
                                    <Text style={styles.callStartText}>
                                        {phase === 'ENDED' || phase === 'CALLBACK_DONE' ? 'Call Again' : 'Call'}
                                    </Text>
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.activeGlassGrid}>
                            {/* Row 1 */}
                            <View style={styles.glassControlRow}>
                                <TouchableOpacity
                                    onPress={() => speakPrompt(spokenCaption, activeLang)}
                                    style={styles.glassGridBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons name="refresh" size={23} color="#FFFFFF" />
                                    <Text style={styles.glassGridLabel}>Repeat</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => {
                                        const next = preferredIntroLang === 'ha' ? 'en' : 'ha';
                                        setPreferredIntroLang(next);
                                        playWelcomeAndServiceMenu(next);
                                    }}
                                    style={styles.glassGridBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons name="pause" size={23} color="rgba(255,255,255,0.8)" />
                                    <Text style={styles.glassGridLabel}>
                                        {preferredIntroLang === 'ha' ? 'Hausa' : 'English'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => {
                                        if (phase === 'CONNECTED' && livekitUrl) {
                                            Linking.openURL(livekitUrl);
                                        } else {
                                            setIsSpeaker(s => !s);
                                        }
                                    }}
                                    style={styles.glassGridBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons name="bluetooth" size={23} color="#22C55E" />
                                    <Text style={styles.glassGridLabel}>HD Audio</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Row 2 */}
                            <View style={styles.glassControlRow}>
                                <TouchableOpacity
                                    onPress={() => setIsSpeaker(s => !s)}
                                    style={styles.glassGridBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons
                                        name={isSpeaker ? 'volume-high' : 'volume-medium'}
                                        size={23}
                                        color={isSpeaker ? '#FFFFFF' : 'rgba(255,255,255,0.72)'}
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
                                        size={23}
                                        color={isMuted ? '#F87171' : 'rgba(255,255,255,0.82)'}
                                    />
                                    <Text style={[styles.glassGridLabel, isMuted && { color: '#FCA5A5' }]}>
                                        {isMuted ? 'Unmute' : 'Mute'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setShowKeypad(k => !k)}
                                    style={styles.glassGridBtn}
                                    activeOpacity={0.75}
                                >
                                    <Ionicons
                                        name="keypad"
                                        size={22}
                                        color={showKeypad ? '#F5A623' : '#FFFFFF'}
                                    />
                                    <Text style={[styles.glassGridLabel, showKeypad && { color: '#FDE68A' }]}>
                                        Keypad
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* Red Hangup Button */}
                            <View style={styles.hangupRow}>
                                <TouchableOpacity onPress={handleEndCall} style={styles.hangupBtn} activeOpacity={0.85}>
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
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#020617',
    },
    topHeader: {
        paddingHorizontal: 18,
        alignItems: 'center',
    },
    topActionRow: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 16,
    },
    topBackBtn: {
        width: 36,
        height: 36,
        justifyContent: 'center',
        alignItems: 'flex-start',
    },
    topBackSpacer: {
        width: 36,
    },
    topCallingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    topStatusDot: {
        width: 10,
        height: 10,
        borderRadius: 3,
    },
    topCallingText: {
        fontSize: 14.5,
        fontWeight: '600',
        color: '#FFFFFF',
        textShadowColor: 'rgba(0,0,0,0.45)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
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
    callerSub: {
        marginTop: 4,
        fontSize: 15,
        fontWeight: '500',
        color: 'rgba(255,255,255,0.9)',
        textAlign: 'center',
        textShadowColor: 'rgba(0,0,0,0.55)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },
    middleStage: {
        flex: 1,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingBottom: 14,
    },
    cleanCallbackPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'rgba(22, 163, 74, 0.85)',
        paddingHorizontal: 18,
        paddingVertical: 11,
        borderRadius: 24,
    },
    cleanCallbackText: {
        fontSize: 13.5,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    keypadOverlay: {
        width: '100%',
        alignItems: 'center',
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        borderRadius: 24,
        paddingVertical: 12,
        paddingHorizontal: 10,
    },
    keypadHintText: {
        fontSize: 11.5,
        fontWeight: '600',
        color: 'rgba(255,255,255,0.88)',
        marginBottom: 10,
        textAlign: 'center',
    },
    keypadGrid: {
        alignItems: 'center',
        gap: 8,
    },
    keypadRow: {
        flexDirection: 'row',
        gap: 18,
    },
    dialKey: {
        width: 64,
        height: 52,
        borderRadius: 26,
        backgroundColor: 'rgba(255,255,255,0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    dialDigit: {
        fontSize: 21,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    dialSub: {
        fontSize: 8,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.72)',
        letterSpacing: 0.5,
    },
    frostedDockCard: {
        borderRadius: 28,
        overflow: 'hidden',
        paddingVertical: 18,
        paddingHorizontal: 18,
    },
    idleDockContent: {
        gap: 12,
    },
    preLangBar: {
        flexDirection: 'row',
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 12,
        padding: 4,
        gap: 6,
    },
    preLangChip: {
        flex: 1,
        paddingVertical: 7,
        borderRadius: 9,
        alignItems: 'center',
    },
    preLangChipActive: {
        backgroundColor: 'rgba(255,255,255,0.22)',
    },
    preLangText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: 'rgba(255,255,255,0.75)',
    },
    preLangTextActive: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    callStartPill: {
        borderRadius: 30,
        overflow: 'hidden',
    },
    callStartGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingVertical: 15,
    },
    callStartText: {
        fontSize: 16.5,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.3,
    },
    activeGlassGrid: {
        gap: 18,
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
        marginTop: 2,
    },
    hangupBtn: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: '#E1382B',
        justifyContent: 'center',
        alignItems: 'center',
    },
});
