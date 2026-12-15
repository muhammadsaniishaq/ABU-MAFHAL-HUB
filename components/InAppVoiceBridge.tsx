import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { Audio } from 'expo-av';

/**
 * InAppVoiceBridge
 * Audio-only LiveKit room that runs INSIDE the app (hidden WebView on native,
 * hidden iframe on web). The user never leaves the app and never sees meet.livekit.io.
 * - Publishes the microphone (echo cancellation / noise suppression)
 * - Auto-plays every remote audio track
 * - Supports mute/unmute and clean disconnect on unmount
 */

export type VoiceBridgeStatus =
    | 'requesting_mic'
    | 'mic_denied'
    | 'connecting'
    | 'connected'
    | 'peer_joined'
    | 'peer_left'
    | 'reconnecting'
    | 'disconnected'
    | 'error';

interface Props {
    wsUrl: string;
    token: string;
    muted: boolean;
    onStatus?: (status: VoiceBridgeStatus, detail?: string) => void;
}

function buildHtml(wsUrl: string, token: string) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<script src="https://cdn.jsdelivr.net/npm/livekit-client@2/dist/livekit-client.umd.js"></script>
</head><body style="margin:0;background:transparent">
<script>
(function(){
  var WS = ${JSON.stringify(wsUrl)};
  var TOKEN = ${JSON.stringify(token)};
  var room = null;
  function post(status, detail){
    var msg = JSON.stringify({ __voiceBridge: true, status: status, detail: detail || '' });
    try { if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(msg); return; } } catch(e){}
    try { window.parent.postMessage(msg, '*'); } catch(e){}
  }
  window.__setMuted = function(m){
    try { if (room) room.localParticipant.setMicrophoneEnabled(!m); } catch(e){}
  };
  window.__leave = function(){ try { if (room) room.disconnect(); } catch(e){} };
  window.addEventListener('message', function(e){
    try {
      var d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      if (!d || !d.__voiceCmd) return;
      if (d.type === 'mute') window.__setMuted(!!d.value);
      if (d.type === 'leave') window.__leave();
    } catch(err){}
  });
  async function start(){
    if (!window.LivekitClient) { post('error', 'Voice engine failed to load. Check internet.'); return; }
    var LK = window.LivekitClient;
    room = new LK.Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    room.on(LK.RoomEvent.TrackSubscribed, function(track){
      if (track.kind === 'audio') {
        var el = track.attach();
        el.autoplay = true; el.setAttribute('playsinline', 'true'); el.volume = 1.0;
        document.body.appendChild(el);
        var p = el.play(); if (p && p.catch) p.catch(function(){});
      }
    });
    room.on(LK.RoomEvent.TrackUnsubscribed, function(track){
      try { track.detach().forEach(function(el){ el.remove(); }); } catch(e){}
    });
    room.on(LK.RoomEvent.ParticipantConnected, function(){ post('peer_joined'); });
    room.on(LK.RoomEvent.ParticipantDisconnected, function(){ post('peer_left'); });
    room.on(LK.RoomEvent.Reconnecting, function(){ post('reconnecting'); });
    room.on(LK.RoomEvent.Reconnected, function(){ post('connected'); });
    room.on(LK.RoomEvent.Disconnected, function(){ post('disconnected'); });
    try {
      post('connecting');
      await room.connect(WS, TOKEN, { autoSubscribe: true });
      try { await room.startAudio(); } catch(e){}
      await room.localParticipant.setMicrophoneEnabled(true);
      post(room.remoteParticipants && room.remoteParticipants.size > 0 ? 'peer_joined' : 'connected');
    } catch (err) {
      var m = (err && err.message) ? err.message : String(err);
      if (/permission|NotAllowed/i.test(m)) post('mic_denied', m); else post('error', m);
    }
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
</script></body></html>`;
}

export default function InAppVoiceBridge({ wsUrl, token, muted, onStatus }: Props) {
    const webRef = useRef<WebView | null>(null);
    const iframeRef = useRef<any>(null);
    const onStatusRef = useRef(onStatus);
    onStatusRef.current = onStatus;
    const [micReady, setMicReady] = React.useState(Platform.OS === 'web');

    const html = useMemo(() => buildHtml(wsUrl, token), [wsUrl, token]);

    // Request microphone permission + call-grade audio mode on native
    useEffect(() => {
        if (Platform.OS === 'web') return;
        let cancelled = false;
        (async () => {
            onStatusRef.current?.('requesting_mic');
            try {
                const perm = await Audio.requestPermissionsAsync();
                if (!perm.granted) {
                    if (!cancelled) onStatusRef.current?.('mic_denied', 'Microphone permission denied');
                    return;
                }
                await Audio.setAudioModeAsync({
                    allowsRecordingIOS: true,
                    playsInSilentModeIOS: true,
                    staysActiveInBackground: true,
                    shouldDuckAndroid: false,
                    playThroughEarpieceAndroid: false,
                }).catch(() => {});
                if (!cancelled) setMicReady(true);
            } catch (e: any) {
                if (!cancelled) onStatusRef.current?.('error', e?.message || 'Microphone unavailable');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    // Web: listen for iframe messages
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const handler = (e: MessageEvent) => {
            if (iframeRef.current && e.source !== iframeRef.current.contentWindow) return;
            try {
                const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
                if (d?.__voiceBridge) onStatusRef.current?.(d.status, d.detail);
            } catch {}
        };
        window.addEventListener('message', handler);
        return () => window.removeEventListener('message', handler);
    }, []);

    // Mute sync
    useEffect(() => {
        if (Platform.OS === 'web') {
            try {
                iframeRef.current?.contentWindow?.postMessage(
                    JSON.stringify({ __voiceCmd: true, type: 'mute', value: muted }),
                    '*'
                );
            } catch {}
        } else {
            webRef.current?.injectJavaScript(`window.__setMuted && window.__setMuted(${muted ? 'true' : 'false'}); true;`);
        }
    }, [muted]);

    // Clean disconnect on unmount
    useEffect(() => {
        return () => {
            if (Platform.OS === 'web') {
                try {
                    iframeRef.current?.contentWindow?.postMessage(
                        JSON.stringify({ __voiceCmd: true, type: 'leave' }),
                        '*'
                    );
                } catch {}
            } else {
                try {
                    webRef.current?.injectJavaScript('window.__leave && window.__leave(); true;');
                } catch {}
            }
        };
    }, []);

    if (Platform.OS === 'web') {
        return React.createElement('iframe', {
            ref: iframeRef,
            srcDoc: html,
            allow: 'microphone; autoplay',
            title: 'voice-bridge',
            style: { position: 'absolute', width: 1, height: 1, border: 0, opacity: 0, pointerEvents: 'none' },
        });
    }

    if (!micReady) return null;

    return (
        <View style={styles.hidden} pointerEvents="none">
            <WebView
                ref={webRef}
                originWhitelist={['*']}
                source={{ html, baseUrl: 'https://abumafhal.com.ng' }}
                javaScriptEnabled
                domStorageEnabled
                mediaPlaybackRequiresUserAction={false}
                allowsInlineMediaPlayback
                mediaCapturePermissionGrantType="grant"
                onMessage={e => {
                    try {
                        const d = JSON.parse(e.nativeEvent.data);
                        if (d?.__voiceBridge) onStatusRef.current?.(d.status, d.detail);
                    } catch {}
                }}
                onError={e => onStatusRef.current?.('error', e.nativeEvent?.description || 'Voice engine error')}
                style={styles.webview}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    hidden: {
        position: 'absolute',
        width: 2,
        height: 2,
        left: 0,
        top: 0,
        opacity: 0.01,
        overflow: 'hidden',
    },
    webview: {
        width: 2,
        height: 2,
        backgroundColor: 'transparent',
    },
});
