import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Animated,
  Easing,
  ScrollView,
  Image,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../services/supabase';
import { useAppSettings } from '../../hooks/useAppSettings';
import InAppVoiceBridge, { VoiceBridgeStatus } from '../../components/InAppVoiceBridge';
import NinFlagshipHeader from '../../components/nin/NinFlagshipHeader';
import {
  useNinSpotlightGuide,
  NinSpotlightGuideOverlay,
  NinTourStep,
} from '../../components/nin/NinSpotlightGuide';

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
  tint: string;
  bg: string;
}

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
  emeraldDk: '#065F46',
  crimson: '#E11D48',
  crimsonDk: '#9F1239',
  sky: '#0284C7',
  skyBg: '#E0F2FE',
  textPrimary: '#0A1628',
  textSecondary: '#475569',
  textMuted: '#64748B',
};

const SERVICE_OPTIONS: ServiceOption[] = [
  { key: '1', id: 'data', labelEn: 'Data Support', labelHa: 'Taimakon Data', spokenHa: 'taimakon data', icon: 'wifi', tint: '#0284C7', bg: '#E0F2FE' },
  { key: '2', id: 'airtime', labelEn: 'Airtime', labelHa: 'Katin Kira', spokenHa: 'taimakon katin kira', icon: 'call', tint: '#059669', bg: '#ECFDF5' },
  { key: '3', id: 'nin', labelEn: 'NIN Services', labelHa: 'Aikin NIN', spokenHa: 'ayyukan NIN', icon: 'card', tint: '#D97706', bg: '#FEF3C7' },
  { key: '4', id: 'bvn', labelEn: 'BVN Services', labelHa: 'Aikin BVN', spokenHa: 'ayyukan BVN', icon: 'finger-print', tint: '#7C3AED', bg: '#F3E8FF' },
  { key: '5', id: 'cac', labelEn: 'CAC Reg', labelHa: 'Rajistar CAC', spokenHa: 'rajistar kasuwanci ta CAC', icon: 'business', tint: '#0F766E', bg: '#CCFBF1' },
  { key: '6', id: 'wallet', labelEn: 'Wallet & More', labelHa: 'Walet & Wasu', spokenHa: 'walet da sauran ayyuka', icon: 'wallet', tint: '#B45309', bg: '#FFEDD5' },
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

// Authentic DTMF frequency pairs (Hz)
const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

const VOICE_TOUR_STEPS: NinTourStep[] = [
  {
    key: 'wallet',
    icon: 'shield-checkmark',
    accent: ['#10B981', '#059669'],
    accentColor: '#10B981',
    tag: '100% FREE CALL',
    title: 'Zero Airtime Charged',
    desc: 'Calling Abu Mafhal Voice Care runs cleanly over your internet connection — your wallet balance and SIM airtime stay completely untouched.',
  },
  {
    key: 'pass',
    icon: 'call',
    accent: ['#D4A017', '#F59E0B'],
    accentColor: '#D4A017',
    tag: 'TAP TO FLIP',
    title: '3D Executive Voice Care Pass',
    desc: 'Switch between English & Hausa voice prompts, read live on-screen captions, tap Start HD Call, or flip the card for our direct GSM helpline.',
  },
  {
    key: 'controls',
    icon: 'keypad',
    accent: ['#0284C7', '#0369A1'],
    accentColor: '#0284C7',
    tag: 'SMART IVR',
    title: '1-Tap Departments & 3D Keypad',
    desc: 'Tap any support department directly or press 1–6 on the DTMF keypad during a call to connect straight to a live specialist or request a callback.',
    finishLabel: 'Ready to Call',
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

export default function InAppVoiceCallScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;
  const { settings } = useAppSettings();

  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [phase, setPhase] = useState<CallPhase>('IDLE');
  const [preferredIntroLang, setPreferredIntroLang] = useState<'en' | 'ha'>('en');
  const [selectedService, setSelectedService] = useState<ServiceOption | null>(null);
  const [selectedLang, setSelectedLang] = useState<'en' | 'ha' | null>(null);
  const [agentName, setAgentName] = useState<string>('');
  const [statusHeadline, setStatusHeadline] = useState('Abu Mafhal Voice Care');
  const [ivrSubtitle, setIvrSubtitle] = useState('HD Encrypted IVR & Direct Live Support');
  const [spokenCaption, setSpokenCaption] = useState(
    'Welcome to Abu Mafhal Care. Tap Start HD Call below to speak with our support team.'
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(true);
  const [isOnHold, setIsOnHold] = useState(false);
  const [rating, setRating] = useState<number>(0);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [showKeypad, setShowKeypad] = useState(true);
  const [callSeconds, setCallSeconds] = useState(0);
  const [ringCountdown, setRingCountdown] = useState(25);
  const [lkCreds, setLkCreds] = useState<{ wsUrl: string; token: string } | null>(null);
  const [audioStatus, setAudioStatus] = useState<string>('');
  const [ivrPath, setIvrPath] = useState<any[]>([]);
  const [dialedDigits, setDialedDigits] = useState<string>('');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 3D Flippable Pass & Entrance animations
  const [isFlipped, setIsFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const callIdRef = useRef<string | null>(null);
  const phaseRef = useRef<CallPhase>('IDLE');
  const ringTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringbackTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const realtimeChannelRef = useRef<any>(null);
  const activeSoundRef = useRef<Audio.Sound | null>(null);
  const activeWebAudioRef = useRef<any>(null);
  const audioCtxRef = useRef<any>(null);
  const speechEpochRef = useRef<number>(0);

  // Native-only smooth voice animations (zero 60fps JS ticks on Web!)
  const sonar1 = useRef(new Animated.Value(0)).current;
  const eqBars = useRef([
    new Animated.Value(0.35),
    new Animated.Value(0.7),
    new Animated.Value(0.95),
    new Animated.Value(0.6),
    new Animated.Value(0.4),
  ]).current;

  // Luminous 3D Frosted-Glass Spotlight Guide
  const guide = useNinSpotlightGuide('@voice_call_spotlight_v1', VOICE_TOUR_STEPS);

  const supportPhone = String(settings?.support_phone || settings?.support_whatsapp || '09065645747').trim();

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Fetch wallet balance for Flagship Header
  useEffect(() => {
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data: prof } = await supabase
          .from('profiles')
          .select('balance')
          .eq('id', user.id)
          .maybeSingle();
        if (prof) setWalletBalance(Number(prof.balance || 0));
      } catch {}
    })();

    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 8,
      tension: 50,
      useNativeDriver: true,
    }).start();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [entranceAnim]);

  // Native-only sonar ring (guarded for Web 60fps)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!['RINGING', 'CONNECTED', 'ROUTING', 'IVR_SERVICE', 'IVR_LANGUAGE'].includes(phase)) {
      sonar1.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sonar1, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sonar1, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [phase, sonar1]);

  // Native-only equalizer bars while speaking or connected (guarded for Web 60fps)
  useEffect(() => {
    if (Platform.OS === 'web') {
      const rest = isSpeaking || phase === 'CONNECTED' ? [0.5, 0.85, 1.0, 0.75, 0.45] : [0.3, 0.45, 0.6, 0.45, 0.3];
      eqBars.forEach((b, idx) => b.setValue(rest[idx]));
      return;
    }
    if (!isSpeaking && phase !== 'CONNECTED' && phase !== 'RINGING') {
      eqBars.forEach((b) => b.setValue(0.32));
      return;
    }
    const anims = eqBars.map((bar, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(bar, {
            toValue: 0.96,
            duration: 240 + i * 70,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(bar, {
            toValue: 0.28,
            duration: 260 + i * 60,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [isSpeaking, phase, eqBars]);

  const toggleFlipPass = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const next = !isFlipped;
    setIsFlipped(next);
    Animated.spring(flipAnim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 55,
      useNativeDriver: true,
    }).start();
  };

  const frontRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const frontOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flipAnim.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [0, 0, 1, 1] });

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
  const speakPrompt = useCallback(
    async (text: string, lang: 'en' | 'ha' = 'en') => {
      await stopSpeech();
      const myEpoch = speechEpochRef.current;
      setSpokenCaption(text);
      setIsSpeaking(true);

      // 1. Server-Side Neural HD Voice (crystal clear Hausa & English MP3)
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

      // 2. Fallback: Crisp slowed device TTS
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          const voices = window.speechSynthesis.getVoices() || [];
          const preferred =
            voices.find((v) => v.lang.toLowerCase().startsWith(lang === 'ha' ? 'ha' : 'en-ng')) ||
            voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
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
    },
    [isSpeaker, stopSpeech]
  );

  const clearAllTimers = useCallback(() => {
    if (ringTimerRef.current) {
      clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (ringbackTimerRef.current) {
      clearInterval(ringbackTimerRef.current);
      ringbackTimerRef.current = null;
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
        supabase.functions
          .invoke('voice-call-center', {
            body: { action: 'end_call', callId: callIdRef.current, reason: 'caller_left_screen' },
          })
          .catch(() => {});
      }
    };
  }, [stopSpeech, clearAllTimers, cleanupRealtime]);

  const playWelcomeAndServiceMenu = useCallback(
    (langOverride?: 'en' | 'ha') => {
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
    },
    [preferredIntroLang, speakPrompt]
  );

  const playLanguageMenu = useCallback(
    (service: ServiceOption) => {
      setPhase('IVR_LANGUAGE');
      setStatusHeadline(preferredIntroLang === 'ha' ? service.labelHa : service.labelEn);
      setIvrSubtitle('For English press 1  •  Domin Hausa danna 2');
      speakPrompt(
        `You selected ${service.labelEn}. ` +
          'Please choose your preferred language. ' +
          'For English, press 1. ' +
          'Domin yaren Hausa, danna biyu. ' +
          'Press star to go back.',
        'en'
      );
    },
    [preferredIntroLang, speakPrompt]
  );

  const enterApologyState = useCallback(
    (lang: 'en' | 'ha') => {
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
    },
    [clearAllTimers, speakPrompt]
  );

  const startConnectedTimer = useCallback(() => {
    clearAllTimers();
    setCallSeconds(0);
    callTimerRef.current = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
  }, [clearAllTimers]);

  const handleConnectedState = useCallback(
    async (cId: string, connectedAgentName: string, lang: 'en' | 'ha') => {
      clearAllTimers();
      setPhase('CONNECTED');
      setAgentName(connectedAgentName || 'Support Agent');
      setShowKeypad(false);
      setStatusHeadline(connectedAgentName || 'Support Agent');
      setIvrSubtitle(lang === 'ha' ? 'An haɗa kiranku • Murya a kunne' : 'Connected • HD Voice Active');
      startConnectedTimer();

      speakPrompt(
        lang === 'ha'
          ? `An haɗa kiranku da ${connectedAgentName || 'wakilinmu'} lafiya. Lura cewa ana iya ɗaukar wannan kira don inganta hidima. Kuna iya fara magana yanzu.`
          : `You are now connected with ${connectedAgentName || 'our support specialist'}. Please note this call may be recorded for quality and training purposes. You may speak now.`,
        lang
      );

      try {
        const { data } = await supabase.functions.invoke('voice-call-center', {
          body: { action: 'get_token', callId: cId },
        });
        if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
          setAudioStatus('Connecting audio...');
          setLkCreds({ wsUrl: data.livekit.wsUrl, token: data.livekit.token });
        } else {
          setAudioStatus('Voice server standby');
        }
      } catch (_) {
        setAudioStatus('Audio connection failed');
      }
    },
    [clearAllTimers, speakPrompt, startConnectedTimer]
  );

  const playRingbackPulse = useCallback(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        [440, 480].forEach((f) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = f;
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.85);
        });
      } catch {}
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, []);

  const startRingCountdownAndOverflow = useCallback(
    (cId: string, timeoutSecs: number, lang: 'en' | 'ha') => {
      clearAllTimers();
      let remaining = timeoutSecs;
      setRingCountdown(remaining);
      playRingbackPulse();
      ringbackTimerRef.current = setInterval(() => {
        playRingbackPulse();
      }, 2800);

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
    },
    [clearAllTimers, enterApologyState, playRingbackPulse, speakPrompt]
  );

  const subscribeToCallUpdates = useCallback(
    (cId: string, lang: 'en' | 'ha') => {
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
              setIvrSubtitle(
                lang === 'ha' ? 'Mun gode da kiran Abu Mafhal Sub.' : 'Thank you for calling Abu Mafhal Sub.'
              );
            }
          }
        )
        .subscribe();

      realtimeChannelRef.current = channel;
    },
    [cleanupRealtime, clearAllTimers, enterApologyState, handleConnectedState, stopSpeech]
  );

  const routeCallToAgent = useCallback(
    async (service: ServiceOption, lang: 'en' | 'ha', pathLog: any[]) => {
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
    },
    [enterApologyState, speakPrompt, startRingCountdownAndOverflow, subscribeToCallUpdates]
  );

  const handleStartCall = async (preselectedService?: ServiceOption) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }
    if (isFlipped) toggleFlipPass();

    setLkCreds(null);
    setAudioStatus('');
    setIsOnHold(false);
    setRating(0);
    setReviewSubmitted(false);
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

      if (preselectedService) {
        setSelectedService(preselectedService);
        setIvrPath([{ step: 'service', key: preselectedService.key, label: preselectedService.labelEn }]);
        playLanguageMenu(preselectedService);
      } else {
        playWelcomeAndServiceMenu(preferredIntroLang);
      }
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
      await supabase.functions
        .invoke('voice-call-center', {
          body: { action: 'end_call', callId: activeId, reason: 'caller_hangup' },
        })
        .catch(() => {});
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

    await supabase.functions
      .invoke('voice-call-center', {
        body: {
          action: 'request_callback',
          callId: activeId,
          note: `IVR Callback requested for ${selectedService?.labelEn || 'Support'} (${lang === 'ha' ? 'Hausa' : 'English'})`,
        },
      })
      .catch(() => {});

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
    setDialedDigits((prev) => (prev + digit).slice(-12));

    if (phase === 'IVR_SERVICE') {
      if (digit === '0') {
        playWelcomeAndServiceMenu();
        return;
      }
      const found = SERVICE_OPTIONS.find((s) => s.key === digit);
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

  const handleToggleSpeaker = () => {
    const next = !isSpeaker;
    setIsSpeaker(next);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: !next,
      }).catch(() => {});
    }
    showToast(next ? 'Speakerphone enabled' : 'Earpiece audio mode');
  };

  const handleCopyHotline = async () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const ok = await copyStringSafely(supportPhone);
    if (ok) {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2400);
      showToast(`Helpline ${supportPhone} copied!`);
    }
  };

  const handleDialGsm = () => {
    const cleaned = supportPhone.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${cleaned}`).catch(() => {
      showToast('Copy number to dial from your phone.');
    });
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const isActiveCall = ['IVR_SERVICE', 'IVR_LANGUAGE', 'ROUTING', 'RINGING', 'CONNECTED', 'APOLOGY'].includes(phase);
  const activeLang = selectedLang || preferredIntroLang;

  const liveBadgeText =
    phase === 'CONNECTED'
      ? `LIVE • ${formatTimer(callSeconds)}`
      : phase === 'RINGING'
        ? `RINGING ${ringCountdown}s`
        : phase === 'ROUTING'
          ? 'ROUTING...'
          : phase === 'IVR_SERVICE' || phase === 'IVR_LANGUAGE'
            ? 'IVR MENU'
            : phase === 'APOLOGY'
              ? 'CALLBACK READY'
              : 'HD VOICE READY';

  const headerSteps = [
    { n: '1', label: 'Start Call', done: isActiveCall || phase === 'CALLBACK_DONE' || phase === 'ENDED', active: phase === 'IDLE' },
    { n: '2', label: 'Choose Dept', done: Boolean(selectedService), active: phase === 'IVR_SERVICE' || phase === 'IVR_LANGUAGE' },
    { n: '3', label: 'Live Agent', done: phase === 'CONNECTED' || phase === 'CALLBACK_DONE', active: phase === 'ROUTING' || phase === 'RINGING' },
  ];
  const progressRatio =
    phase === 'CONNECTED' || phase === 'CALLBACK_DONE'
      ? 1
      : selectedService
        ? 0.68
        : isActiveCall
          ? 0.38
          : 0.16;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />

      {/* Flagship 3D Motion Navy & Gold Header */}
      <NinFlagshipHeader
        title="Voice Care"
        badge={phase === 'CONNECTED' ? 'LIVE HD' : isActiveCall ? 'IN CALL' : 'FREE HD IVR'}
        badgeColor={phase === 'CONNECTED' ? '#4ADE80' : '#FDE047'}
        icon="call"
        balance={walletBalance}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(app)/support'))}
        onGuidePress={guide.openGuide}
        walletRef={guide.registerTarget('wallet')}
        walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
        onHeaderLayout={(bottomY) => {
          guide.headerBottomRef.current = bottomY;
        }}
        steps={headerSteps}
        progressRatio={progressRatio}
        progressComplete={phase === 'CONNECTED' || phase === 'CALLBACK_DONE'}
        subBar={
          <View style={styles.headerSubBar}>
            {/* Intro Language Switcher (English / Hausa) */}
            <View style={styles.langToggleTrack}>
              {(['en', 'ha'] as const).map((lng) => {
                const active = preferredIntroLang === lng;
                return (
                  <TouchableOpacity
                    key={lng}
                    onPress={() => {
                      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                      setPreferredIntroLang(lng);
                      if (phase === 'IVR_SERVICE') {
                        playWelcomeAndServiceMenu(lng);
                      } else if (phase === 'IDLE') {
                        setSpokenCaption(
                          lng === 'ha'
                            ? 'Barka da zuwa Abu Mafhal Care. Danna maɓallin Kira a ƙasa domin magana da wakilinmu.'
                            : 'Welcome to Abu Mafhal Care. Tap Start HD Call below to speak with our support team.'
                        );
                      }
                    }}
                    activeOpacity={0.85}
                    style={[styles.langTogglePill, active && styles.langTogglePillActive]}
                  >
                    <Text style={[styles.langToggleText, active && styles.langToggleTextActive]}>
                      {lng === 'en' ? '🇬🇧 English' : '🇳🇬 Hausa'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View
              style={[
                styles.liveStatusChip,
                phase === 'CONNECTED' && { backgroundColor: 'rgba(34, 197, 94, 0.24)', borderColor: '#4ADE80' },
              ]}
            >
              <View
                style={[
                  styles.liveStatusDot,
                  { backgroundColor: phase === 'CONNECTED' ? '#4ADE80' : isActiveCall ? '#FDE047' : '#38BDF8' },
                ]}
              />
              <Text style={styles.liveStatusText}>{liveBadgeText}</Text>
            </View>
          </View>
        }
      />

      <ScrollView
        ref={guide.scrollViewRef}
        onScroll={guide.handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          isTabletOrDesktop && styles.desktopScrollContent,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: entranceAnim,
            transform: [
              {
                translateY: entranceAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
          {/* 1. 3D FLIPPABLE METALLIC EXECUTIVE VOICE CARE PASS */}
          <Animated.View
            ref={guide.registerTarget('pass')}
            onLayout={guide.registerLayoutY('pass')}
            style={[styles.passWrapper, guide.getSpotlightAnimStyle('pass')]}
          >
            {/* FRONT FACE: LIVE HD STUDIO & CAPTION STAGE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[
                styles.passFace,
                {
                  opacity: frontOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: frontRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#0A1628', '#152C52', '#0B1B36']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.passGradient}
              >
                <View style={styles.goldOrbTop} />
                <View style={styles.goldTopHairline} />

                {/* Top Row: Live Status + Flip Button */}
                <View style={styles.passTopRow}>
                  <View style={styles.codecBadge}>
                    <Ionicons
                      name={phase === 'CONNECTED' ? 'radio' : 'shield-checkmark'}
                      size={12}
                      color={phase === 'CONNECTED' ? '#4ADE80' : '#FDE047'}
                    />
                    <Text style={styles.codecBadgeText}>
                      {phase === 'CONNECTED'
                        ? `REC • ${audioStatus || 'HD Voice Live'}`
                        : 'END-TO-END HD VOICE'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipBtn}
                  >
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={styles.flipBtnText}>Direct Line</Text>
                  </TouchableOpacity>
                </View>

                {/* Portrait + Caller / Agent Identity + Equalizer */}
                <View style={styles.callerRow}>
                  <View style={styles.portraitWrap}>
                    {Platform.OS !== 'web' && isActiveCall && (
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.sonarHalo,
                          {
                            opacity: sonar1.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
                            transform: [
                              {
                                scale: sonar1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.48] }),
                              },
                            ],
                          },
                        ]}
                      />
                    )}
                    <View
                      style={[
                        styles.portraitRing,
                        phase === 'CONNECTED' && { borderColor: '#4ADE80' },
                      ]}
                    >
                      <Image source={CALL_BG_PORTRAIT} style={styles.portraitImg} resizeMode="cover" />
                    </View>
                    <View
                      style={[
                        styles.portraitStatusDot,
                        { backgroundColor: phase === 'CONNECTED' ? '#22C55E' : isActiveCall ? '#F59E0B' : '#38BDF8' },
                      ]}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.callerHeadline} numberOfLines={1}>
                      {phase === 'RINGING' || phase === 'CONNECTED' ? agentName || statusHeadline : statusHeadline}
                    </Text>
                    <Text style={styles.callerSubtitle} numberOfLines={2}>
                      {ivrSubtitle}
                    </Text>

                    {/* Compact Equalizer + Dialed Digits */}
                    <View style={styles.eqMetaRow}>
                      <View style={styles.eqRow}>
                        {eqBars.map((bar, idx) => (
                          <Animated.View
                            key={idx}
                            style={[
                              styles.eqBar,
                              {
                                backgroundColor:
                                  phase === 'CONNECTED' ? '#4ADE80' : isSpeaking ? '#FDE047' : 'rgba(255,255,255,0.35)',
                                transform: [{ scaleY: bar }],
                              },
                            ]}
                          />
                        ))}
                      </View>
                      <Text style={styles.eqStatusTxt}>
                        {phase === 'CONNECTED'
                          ? formatTimer(callSeconds)
                          : isSpeaking
                            ? activeLang === 'ha'
                              ? 'IVR na magana...'
                              : 'Voice speaking...'
                            : dialedDigits
                              ? `Dialed: ${dialedDigits}`
                              : `Line: ${supportPhone}`}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Live Closed-Caption Transcript Strip (Accessible even on silent!) */}
                <View style={styles.captionBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.captionEyebrow}>
                      {isSpeaking ? 'LIVE VOICE TRANSCRIPT' : 'VOICE GUIDE'}
                    </Text>
                    <Text style={styles.captionText} numberOfLines={3}>
                      {spokenCaption}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => speakPrompt(spokenCaption, activeLang)}
                    activeOpacity={0.82}
                    style={styles.replayVoiceBtn}
                  >
                    <Ionicons name="volume-high" size={16} color="#FDE047" />
                  </TouchableOpacity>
                </View>

                {/* Primary Launch Button when not currently in an active call */}
                {!isActiveCall && (
                  <TouchableOpacity
                    onPress={() => handleStartCall()}
                    activeOpacity={0.86}
                    style={styles.startCallCta}
                  >
                    <LinearGradient
                      colors={['#22C55E', '#16A34A']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.startCallGrad}
                    >
                      <Ionicons name="call" size={18} color="#FFFFFF" />
                      <Text style={styles.startCallText}>
                        {phase === 'ENDED' || phase === 'CALLBACK_DONE'
                          ? preferredIntroLang === 'ha'
                            ? 'Sake Kiran Murya Kyauta (HD)'
                            : 'Start New HD Voice Call'
                          : preferredIntroLang === 'ha'
                            ? 'Fara Kiran Murya Kyauta (HD)'
                            : 'Start Free HD Voice Call'}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>
                )}
              </LinearGradient>
            </Animated.View>

            {/* BACK FACE: DIRECT GSM HELPLINE & SPECS */}
            <Animated.View
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[
                styles.passFace,
                styles.passBackFace,
                {
                  opacity: backOpacity,
                  transform: [{ perspective: 1000 }, { rotateY: backRotateY }],
                },
              ]}
            >
              <LinearGradient
                colors={['#081224', '#162C51', '#0B1A33']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.passGradient, { justifyContent: 'space-between' }]}
              >
                <View style={styles.goldTopHairline} />

                <View style={styles.passTopRow}>
                  <View style={styles.codecBadge}>
                    <Ionicons name="headset" size={12} color="#FDE047" />
                    <Text style={styles.codecBadgeText}>DIRECT GSM HELPLINE</Text>
                  </View>

                  <TouchableOpacity
                    onPress={toggleFlipPass}
                    activeOpacity={0.82}
                    style={styles.flipBtn}
                  >
                    <Ionicons name="sync" size={12.5} color="#FDE68A" />
                    <Text style={styles.flipBtnText}>Back to Studio</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.backHotlineBox}>
                  <Text style={styles.backHotlineEyebrow}>OFFICIAL ABU MAFHAL CARE LINE</Text>
                  <Text style={styles.backHotlineNumber}>{supportPhone}</Text>
                  <Text style={styles.backHotlineNote}>
                    In-App HD Voice runs free over Wi-Fi/Data with live EN & Hausa Neural IVR. Need regular phone network? Dial directly below.
                  </Text>
                </View>

                <View style={styles.backActionRow}>
                  <TouchableOpacity
                    onPress={handleCopyHotline}
                    activeOpacity={0.85}
                    style={styles.backGoldBtn}
                  >
                    <Ionicons name={copiedPhone ? 'checkmark-circle' : 'copy-outline'} size={15} color={L.navy} />
                    <Text style={styles.backGoldBtnTxt}>{copiedPhone ? 'Copied!' : 'Copy Number'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleDialGsm}
                    activeOpacity={0.85}
                    style={styles.backSkyBtn}
                  >
                    <Ionicons name="call-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.backSkyBtnTxt}>Dial Phone</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </Animated.View>
          </Animated.View>

          {/* 2. POST-CALL 5-STAR RATING CARD (WHEN CALL ENDS AFTER SPEAKING WITH AN AGENT) */}
          {phase === 'ENDED' && agentName ? (
            <View style={styles.ratingCard3D}>
              <View style={styles.ratingBadge}>
                <Ionicons name="star" size={14} color={L.goldDk} />
                <Text style={styles.ratingBadgeText}>CALL FEEDBACK</Text>
              </View>
              <Text style={styles.ratingTitle}>
                {reviewSubmitted ? 'Thank you for rating our specialist!' : `How was your call with ${agentName}?`}
              </Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity
                    key={star}
                    disabled={reviewSubmitted}
                    onPress={async () => {
                      setRating(star);
                      setReviewSubmitted(true);
                      if (callIdRef.current) {
                        try {
                          await supabase
                            .from('voice_calls')
                            .update({ callback_note: `Rating: ${star}/5 stars` })
                            .eq('id', callIdRef.current);
                        } catch {}
                      }
                      showToast(`Rated ${star}/5 stars — thank you!`);
                    }}
                    style={styles.starBtn}
                  >
                    <Ionicons
                      name={star <= rating ? 'star' : 'star-outline'}
                      size={30}
                      color={star <= rating ? '#F59E0B' : '#CBD5E1'}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          {/* 3. SMART CONTROLS, CONTEXTUAL IVR & 3D KEYPAD */}
          <Animated.View
            ref={guide.registerTarget('controls')}
            onLayout={guide.registerLayoutY('controls')}
            style={guide.getSpotlightAnimStyle('controls')}
          >
            {isActiveCall ? (
              <>
                {/* Contextual 1-Tap IVR Choices (No blind keypad guessing!) */}
                {phase === 'IVR_SERVICE' && (
                  <View style={styles.card3D}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>
                        {preferredIntroLang === 'ha' ? 'Zaɓi Sashen Taimako (1–6)' : 'Select Support Department (1–6)'}
                      </Text>
                      <TouchableOpacity onPress={() => handleKeypadPress('0')} style={styles.miniActionPill}>
                        <Ionicons name="refresh" size={12} color={L.goldDk} />
                        <Text style={styles.miniActionText}>0 Repeat</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.deptGrid}>
                      {SERVICE_OPTIONS.map((opt) => (
                        <TouchableOpacity
                          key={opt.key}
                          onPress={() => handleKeypadPress(opt.key)}
                          activeOpacity={0.84}
                          style={styles.deptTile3D}
                        >
                          <View style={[styles.deptIconBox, { backgroundColor: opt.bg }]}>
                            <Ionicons name={opt.icon} size={17} color={opt.tint} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.deptTileTitle} numberOfLines={1}>
                              {preferredIntroLang === 'ha' ? opt.labelHa : opt.labelEn}
                            </Text>
                            <Text style={styles.deptKeyHint}>Press {opt.key}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                {phase === 'IVR_LANGUAGE' && (
                  <View style={styles.card3D}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>Choose Call Language</Text>
                      <TouchableOpacity onPress={() => handleKeypadPress('*')} style={styles.miniActionPill}>
                        <Ionicons name="arrow-back" size={12} color={L.goldDk} />
                        <Text style={styles.miniActionText}>* Back</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        onPress={() => handleKeypadPress('1')}
                        activeOpacity={0.85}
                        style={[styles.langChoiceCard, { backgroundColor: L.skyBg, borderColor: '#38BDF8', borderBottomColor: L.sky }]}
                      >
                        <Text style={styles.langChoiceNum}>1</Text>
                        <Text style={[styles.langChoiceTitle, { color: '#0369A1' }]}>English</Text>
                        <Text style={styles.langChoiceSub}>Connect in English</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleKeypadPress('2')}
                        activeOpacity={0.85}
                        style={[styles.langChoiceCard, { backgroundColor: L.emeraldBg, borderColor: '#34D399', borderBottomColor: L.emerald }]}
                      >
                        <Text style={styles.langChoiceNum}>2</Text>
                        <Text style={[styles.langChoiceTitle, { color: L.emeraldDk }]}>Hausa</Text>
                        <Text style={styles.langChoiceSub}>Magana da Hausa</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {phase === 'APOLOGY' && (
                  <View style={styles.card3D}>
                    <Text style={[styles.sectionTitle, { marginBottom: 10 }]}>
                      {activeLang === 'ha' ? 'Zaɓi Mataki na Gaba' : 'Choose Next Option'}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        onPress={() => handleKeypadPress('1')}
                        activeOpacity={0.85}
                        style={styles.callbackGoldCta}
                      >
                        <Ionicons name="call-outline" size={16} color={L.navy} />
                        <Text style={styles.callbackGoldTxt}>
                          {activeLang === 'ha' ? '1 • Sake Kirana' : '1 • Priority Callback'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleKeypadPress('0')}
                        activeOpacity={0.85}
                        style={styles.callbackOutlineCta}
                      >
                        <Ionicons name="home-outline" size={15} color={L.navy} />
                        <Text style={styles.callbackOutlineTxt}>0 • Main Menu</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* 3D Tactile DTMF Keypad */}
                {showKeypad && (
                  <View style={styles.card3D}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>DTMF Keypad</Text>
                      <TouchableOpacity onPress={() => setShowKeypad(false)} style={styles.miniActionPill}>
                        <Text style={styles.miniActionText}>Hide</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.keypadGrid}>
                      {KEYPAD_ROWS.map((row, rIdx) => (
                        <View key={rIdx} style={styles.keypadRow}>
                          {row.map((item) => (
                            <TouchableOpacity
                              key={item.digit}
                              onPress={() => handleKeypadPress(item.digit)}
                              activeOpacity={0.72}
                              style={styles.dialKey3D}
                            >
                              <Text style={styles.dialDigit3D}>{item.digit}</Text>
                              <Text style={styles.dialSub3D}>{item.sub}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* 3D In-Call Console + Crimson Hangup */}
                <View style={styles.consoleCard3D}>
                  <View style={styles.consoleGrid}>
                    <TouchableOpacity
                      onPress={handleToggleSpeaker}
                      activeOpacity={0.82}
                      style={[styles.consoleTile, isSpeaker && styles.consoleTileActive]}
                    >
                      <Ionicons
                        name={isSpeaker ? 'volume-high' : 'volume-medium'}
                        size={20}
                        color={isSpeaker ? '#FDE047' : L.navy}
                      />
                      <Text style={[styles.consoleTileLabel, isSpeaker && styles.consoleTileLabelActive]}>
                        Speaker
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        setIsMuted((m) => !m);
                        showToast(!isMuted ? 'Microphone muted' : 'Microphone live');
                      }}
                      activeOpacity={0.82}
                      style={[styles.consoleTile, isMuted && styles.consoleTileDanger]}
                    >
                      <Ionicons
                        name={isMuted ? 'mic-off' : 'mic'}
                        size={20}
                        color={isMuted ? '#FFFFFF' : L.navy}
                      />
                      <Text style={[styles.consoleTileLabel, isMuted && { color: '#FFFFFF' }]}>
                        {isMuted ? 'Muted' : 'Mute'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setIsOnHold((h) => !h)}
                      activeOpacity={0.82}
                      style={[styles.consoleTile, isOnHold && styles.consoleTileActive]}
                    >
                      <Ionicons
                        name={isOnHold ? 'play' : 'pause'}
                        size={20}
                        color={isOnHold ? '#FDE047' : L.navy}
                      />
                      <Text style={[styles.consoleTileLabel, isOnHold && styles.consoleTileLabelActive]}>
                        {isOnHold ? 'Resume' : 'Hold'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setShowKeypad((k) => !k)}
                      activeOpacity={0.82}
                      style={[styles.consoleTile, showKeypad && styles.consoleTileActive]}
                    >
                      <Ionicons
                        name="keypad"
                        size={19}
                        color={showKeypad ? '#FDE047' : L.navy}
                      />
                      <Text style={[styles.consoleTileLabel, showKeypad && styles.consoleTileLabelActive]}>
                        Keypad
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => speakPrompt(spokenCaption, activeLang)}
                      activeOpacity={0.82}
                      style={styles.consoleTile}
                    >
                      <Ionicons name="refresh-circle" size={21} color={L.navy} />
                      <Text style={styles.consoleTileLabel}>Replay</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={handleEndCall}
                      activeOpacity={0.85}
                      style={styles.hangupTile3D}
                    >
                      <Ionicons
                        name="call"
                        size={20}
                        color="#FFFFFF"
                        style={{ transform: [{ rotate: '135deg' }] }}
                      />
                      <Text style={styles.hangupTileLabel}>End Call</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            ) : (
              <>
                {/* IDLE / POST-CALL: QUICK-LAUNCH DEPARTMENT DIRECTORY */}
                <View style={styles.card3D}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionTitle}>Quick-Dial Support Desk</Text>
                      <Text style={styles.sectionSub}>
                        Tap any department to start a direct routed HD call
                      </Text>
                    </View>
                  </View>

                  <View style={styles.deptGrid}>
                    {SERVICE_OPTIONS.map((opt) => (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => handleStartCall(opt)}
                        activeOpacity={0.84}
                        style={styles.deptTile3D}
                      >
                        <View style={[styles.deptIconBox, { backgroundColor: opt.bg }]}>
                          <Ionicons name={opt.icon} size={17} color={opt.tint} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.deptTileTitle} numberOfLines={1}>
                            {preferredIntroLang === 'ha' ? opt.labelHa : opt.labelEn}
                          </Text>
                          <Text style={styles.deptKeyHint}>Key {opt.key} • Direct</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* COMPACT VOICE STUDIO FEATURES */}
                <View style={styles.card3D}>
                  <Text style={[styles.sectionTitle, { marginBottom: 11 }]}>
                    Why Use Abu Mafhal HD Voice?
                  </Text>

                  {[
                    {
                      icon: 'globe-outline' as const,
                      title: '100% Free Internet Calling',
                      desc: 'Connect directly over mobile data or Wi-Fi with zero SIM airtime deduction.',
                      tint: L.emerald,
                      bg: L.emeraldBg,
                    },
                    {
                      icon: 'chatbubbles-outline' as const,
                      title: 'Bilingual Neural IVR (English & Hausa)',
                      desc: 'Crystal-clear automated guidance in English or Hausa with live readable captions.',
                      tint: L.goldDk,
                      bg: L.goldLight,
                    },
                    {
                      icon: 'flash-outline' as const,
                      title: 'Smart Overflow & Priority Callback',
                      desc: 'Auto-transfers to the next available specialist in 25s or logs an instant callback.',
                      tint: L.sky,
                      bg: L.skyBg,
                    },
                  ].map((feat, idx) => (
                    <View
                      key={feat.title}
                      style={[styles.featureRow, idx === 2 && { marginBottom: 0 }]}
                    >
                      <View style={[styles.featureIcon, { backgroundColor: feat.bg }]}>
                        <Ionicons name={feat.icon} size={17} color={feat.tint} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.featureTitle}>{feat.title}</Text>
                        <Text style={styles.featureDesc}>{feat.desc}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </>
            )}
          </Animated.View>
        </Animated.View>
      </ScrollView>

      {/* Non-blocking Floating Toast */}
      {toastMsg && (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Ionicons name="checkmark-circle" size={15} color="#4ADE80" />
            <Text style={styles.toastText} numberOfLines={1}>
              {toastMsg}
            </Text>
          </View>
        </View>
      )}

      {/* In-App HD Voice Bridge (LiveKit — stays inside app, never opens browser) */}
      {phase === 'CONNECTED' && lkCreds ? (
        <InAppVoiceBridge
          wsUrl={lkCreds.wsUrl}
          token={lkCreds.token}
          muted={isMuted || isOnHold}
          onStatus={(st: VoiceBridgeStatus, detail?: string) => {
            const isHa = activeLang === 'ha';
            const map: Record<VoiceBridgeStatus, string> = {
              requesting_mic: isHa ? 'Ana neman izinin makirofo...' : 'Requesting microphone...',
              mic_denied: isHa ? 'Ba a ba da izinin makirofo ba' : 'Microphone permission denied',
              connecting: isHa ? 'Ana haɗa murya...' : 'Connecting audio...',
              connected: isHa ? 'Ana jiran wakili ya shigo...' : 'Waiting for agent audio...',
              peer_joined: isHa ? 'Murya a kunne • HD' : 'HD Voice • Live',
              peer_left: isHa ? 'Wakili ya fita daga kiran' : 'Agent left the call',
              reconnecting: isHa ? 'Ana sake haɗawa...' : 'Reconnecting...',
              disconnected: isHa ? 'An katse murya' : 'Audio disconnected',
              error: detail ? `Audio error: ${detail}` : 'Audio error',
            };
            setAudioStatus(map[st] || '');
          }}
        />
      ) : null}

      {/* Luminous 3D Frosted Light-Glass Spotlight Guide */}
      <NinSpotlightGuideOverlay {...guide.overlayProps} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 124,
  },
  desktopScrollContent: {
    maxWidth: 680,
    alignSelf: 'center',
    width: '100%',
  },

  // Header subBar
  headerSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  langToggleTrack: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  langTogglePill: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  langTogglePillActive: {
    backgroundColor: '#FDE047',
  },
  langToggleText: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '800',
  },
  langToggleTextActive: {
    color: L.navy,
    fontWeight: '900',
  },
  liveStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 11,
  },
  liveStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveStatusText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },

  // 3D Flippable Executive Pass
  passWrapper: {
    marginBottom: 16,
    minHeight: 276,
    position: 'relative',
  },
  passFace: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 160, 23, 0.48)',
    borderBottomWidth: 5,
    borderBottomColor: '#B4830E',
    backgroundColor: L.navy,
    shadowColor: '#0A1628',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 9,
    backfaceVisibility: 'hidden',
  },
  passBackFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  passGradient: {
    padding: 17,
    minHeight: 272,
    position: 'relative',
  },
  goldOrbTop: {
    position: 'absolute',
    top: -36,
    right: -28,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  goldTopHairline: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    backgroundColor: 'rgba(253, 224, 71, 0.55)',
  },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  codecBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  codecBadgeText: {
    color: '#FDE047',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  flipBtnText: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
  },

  callerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
  },
  portraitWrap: {
    width: 70,
    height: 70,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sonarHalo: {
    position: 'absolute',
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 2,
    borderColor: '#FDE047',
  },
  portraitRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2.5,
    borderColor: '#F59E0B',
    overflow: 'hidden',
    backgroundColor: '#1E293B',
  },
  portraitImg: {
    width: '100%',
    height: '100%',
  },
  portraitStatusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2.5,
    borderColor: L.navy,
  },
  callerHeadline: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 2,
  },
  callerSubtitle: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 15.5,
    marginBottom: 7,
  },
  eqMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 18,
  },
  eqBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
  },
  eqStatusTxt: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '800',
  },

  captionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 13,
  },
  captionEyebrow: {
    color: '#94A3B8',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  captionText: {
    color: '#F8FAFC',
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  replayVoiceBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  startCallCta: {
    borderRadius: 15,
    overflow: 'hidden',
    borderBottomWidth: 3.5,
    borderBottomColor: '#15803D',
  },
  startCallGrad: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  startCallText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 0.2,
  },

  // Back face
  backHotlineBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.25)',
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
  },
  backHotlineEyebrow: {
    color: '#94A3B8',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 4,
  },
  backHotlineNumber: {
    color: '#FDE047',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  backHotlineNote: {
    color: '#CBD5E1',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 15.5,
  },
  backActionRow: {
    flexDirection: 'row',
    gap: 9,
  },
  backGoldBtn: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backGoldBtnTxt: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  backSkyBtn: {
    flex: 1,
    height: 41,
    borderRadius: 13,
    backgroundColor: '#0284C7',
    borderBottomWidth: 3,
    borderBottomColor: '#0369A1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backSkyBtnTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },

  // 3D Cards
  card3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 15,
    marginBottom: 15,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 11,
    gap: 8,
  },
  sectionTitle: {
    color: L.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },
  sectionSub: {
    color: L.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  miniActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: L.goldLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 9,
  },
  miniActionText: {
    color: L.goldDk,
    fontSize: 10.5,
    fontWeight: '900',
  },

  // Department 2x3 Grid
  deptGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  deptTile3D: {
    width: '48.2%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#F8FAFC',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
    padding: 10,
  },
  deptIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptTileTitle: {
    color: L.textPrimary,
    fontSize: 12,
    fontWeight: '900',
  },
  deptKeyHint: {
    color: L.textMuted,
    fontSize: 9.5,
    fontWeight: '700',
    marginTop: 1,
  },

  // Language Choice Cards
  langChoiceCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  langChoiceNum: {
    fontSize: 11,
    fontWeight: '900',
    color: L.navy,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 8,
    marginBottom: 6,
    overflow: 'hidden',
  },
  langChoiceTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  langChoiceSub: {
    fontSize: 10.5,
    color: L.textSecondary,
    fontWeight: '600',
    marginTop: 2,
  },

  // Apology / Callback buttons
  callbackGoldCta: {
    flex: 1.2,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#F59E0B',
    borderBottomWidth: 3.5,
    borderBottomColor: '#B45309',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  callbackGoldTxt: {
    color: L.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  callbackOutlineCta: {
    flex: 0.9,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderBottomWidth: 3,
    borderBottomColor: '#94A3B8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  callbackOutlineTxt: {
    color: L.navy,
    fontSize: 11.5,
    fontWeight: '800',
  },

  // 3D DTMF Keypad
  keypadGrid: {
    gap: 9,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dialKey3D: {
    flex: 1,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomWidth: 3.5,
    borderBottomColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialDigit3D: {
    color: L.navy,
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
  },
  dialSub3D: {
    color: L.textMuted,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 1,
  },

  // 3D In-Call Console
  consoleCard3D: {
    backgroundColor: L.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: L.cardBorder,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    padding: 14,
    marginBottom: 15,
  },
  consoleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  consoleTile: {
    width: '31%',
    height: 62,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  consoleTileActive: {
    backgroundColor: L.navy,
    borderColor: L.navy,
    borderBottomColor: L.goldAmber,
  },
  consoleTileDanger: {
    backgroundColor: '#EF4444',
    borderColor: '#DC2626',
    borderBottomColor: '#991B1B',
  },
  consoleTileLabel: {
    color: L.textPrimary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  consoleTileLabelActive: {
    color: '#FDE047',
    fontWeight: '900',
  },
  hangupTile3D: {
    width: '31%',
    height: 62,
    borderRadius: 16,
    backgroundColor: L.crimson,
    borderWidth: 1,
    borderColor: L.crimson,
    borderBottomWidth: 3.5,
    borderBottomColor: L.crimsonDk,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  hangupTileLabel: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
  },

  // Post-call Rating Card
  ratingCard3D: {
    backgroundColor: '#FFFBEB',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderBottomWidth: 4,
    borderBottomColor: '#D97706',
    padding: 16,
    marginBottom: 15,
    alignItems: 'center',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginBottom: 6,
  },
  ratingBadgeText: {
    color: L.goldDk,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  ratingTitle: {
    color: L.navy,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 8,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starBtn: {
    padding: 4,
  },

  // Feature Strip
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    marginBottom: 12,
  },
  featureIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  featureTitle: {
    color: L.textPrimary,
    fontSize: 12.5,
    fontWeight: '900',
    marginBottom: 2,
  },
  featureDesc: {
    color: L.textSecondary,
    fontSize: 11,
    lineHeight: 15.5,
  },

  // Toast
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 94,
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
