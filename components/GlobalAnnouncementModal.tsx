import React, { useEffect, useState, useRef } from 'react';
import { 
    View, 
    Text, 
    Modal, 
    StyleSheet, 
    TouchableOpacity, 
    Image, 
    Dimensions, 
    Platform, 
    AppState,
    ScrollView,
    ActivityIndicator 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { supabase } from '../services/supabase';
import { Video, ResizeMode, Audio, InterruptionModeIOS, InterruptionModeAndroid } from 'expo-av';
import { useFocusEffect, usePathname } from 'expo-router';

const { width, height } = Dimensions.get('window');

interface AnnouncementConfig {
    text: string;
    mediaUrl: string;
    mediaType: 'image' | 'video';
    isActive: boolean;
    fitMode?: 'contain' | 'cover';
}

export default function GlobalAnnouncementModal() {
    const [visible, setVisible] = useState(false);
    const [config, setConfig] = useState<AnnouncementConfig | null>(null);
    const [mediaRatio, setMediaRatio] = useState<number | null>(null);
    const [isMuted, setIsMuted] = useState(false); // Unmuted with full volume by default
    const [isVideoPlaying, setIsVideoPlaying] = useState(true);
    const [isVideoLoading, setIsVideoLoading] = useState(true);
    const [playbackStatus, setPlaybackStatus] = useState<any>(null);
    const videoRef = useRef<Video>(null);
    const pathname = usePathname();

    const handleFullscreen = async () => {
        try {
            if (videoRef.current) {
                await videoRef.current.presentFullscreenPlayer();
            }
        } catch (err) {
            console.warn("Fullscreen error:", err);
        }
    };

    // Auto-detect video format regardless of whether type flag was set
    const isVideo = config?.mediaType === 'video' ||
        (typeof config?.mediaUrl === 'string' && (
            config.mediaUrl.toLowerCase().includes('.mp4') ||
            config.mediaUrl.toLowerCase().includes('.mov') ||
            config.mediaUrl.toLowerCase().includes('.webm') ||
            config.mediaUrl.toLowerCase().includes('.m4v')
        ));

    // Auto-measure media dimensions for 100% full uncropped display
    useEffect(() => {
        if (config?.mediaUrl) {
            if (!isVideo) {
                Image.getSize(
                    config.mediaUrl,
                    (w, h) => {
                        if (w > 0 && h > 0) {
                            setMediaRatio(w / h);
                        }
                    },
                    () => {
                        setMediaRatio(16 / 9);
                    }
                );
            } else {
                setIsVideoLoading(true);
                // On Web: probe video dimensions directly via HTML5 video element for zero zoom
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                    try {
                        const tempVideo = document.createElement('video');
                        tempVideo.src = config.mediaUrl;
                        tempVideo.onloadedmetadata = () => {
                            if (tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0) {
                                setMediaRatio(tempVideo.videoWidth / tempVideo.videoHeight);
                            }
                        };
                    } catch (e) {}
                }
            }
        } else {
            setMediaRatio(null);
        }
    }, [config?.mediaUrl, config?.mediaType, isVideo]);

    // Helper to safely extract natural aspect ratio from video events on all platforms
    const updateDimensionsFromEvent = (event: any) => {
        setIsVideoLoading(false);
        const natural = event?.naturalSize || event?.nativeEvent?.naturalSize || event?.status?.naturalSize;
        if (natural && natural.width > 0 && natural.height > 0) {
            if (natural.orientation === 'portrait' && natural.width > natural.height) {
                setMediaRatio(natural.height / natural.width);
            } else {
                setMediaRatio(natural.width / natural.height);
            }
            return;
        }
        const target = event?.target as any;
        if (target && target.videoWidth > 0 && target.videoHeight > 0) {
            setMediaRatio(target.videoWidth / target.videoHeight);
            return;
        }
        if (Platform.OS === 'web' && videoRef.current) {
            const el = (videoRef.current as any)?.getVideoElement?.() || (videoRef.current as any)?._video;
            if (el && el.videoWidth > 0 && el.videoHeight > 0) {
                setMediaRatio(el.videoWidth / el.videoHeight);
            }
        }
    };

    // Auto-Scroll Up Refs & State for long announcement text
    const scrollViewRef = useRef<ScrollView>(null);
    const scrollY = useRef(0);
    const contentHeight = useRef(0);
    const isInteracting = useRef(false);

    useEffect(() => {
        // Check when app comes to foreground safely
        let appStateSub: any;
        try {
            if (AppState && AppState.addEventListener) {
                appStateSub = AppState.addEventListener('change', (nextAppState) => {
                    if (nextAppState === 'active') {
                        checkAnnouncement();
                    } else {
                        setIsVideoPlaying(false);
                        setIsMuted(true);
                    }
                });
            }
        } catch (err) {
            console.log('AppState not available', err);
        }

        // Check when auth state changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
            checkAnnouncement();
        });

        return () => {
            if (appStateSub && appStateSub.remove) appStateSub.remove();
            subscription.unsubscribe();
        };
    }, []);

    // Configure non-intrusive Audio Mode so background music NEVER pauses or ducks on announcements
    useEffect(() => {
        if (visible && isVideo) {
            Audio.setAudioModeAsync({
                playsInSilentModeIOS: true,
                staysActiveInBackground: false,
                interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
                interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
                shouldDuckAndroid: false,
            }).catch(() => {});
            // Start video muted by default (user can tap speaker icon to unmute) so background music is never interrupted
            setIsMuted(true);
            setIsVideoPlaying(true);
        } else if (!visible) {
            setIsVideoPlaying(false);
            setIsMuted(true);
        }
    }, [visible, isVideo]);

    useFocusEffect(
        React.useCallback(() => {
            checkAnnouncement();
        }, [])
    );

    // Auto-Scroll Up Effect when text is long
    useEffect(() => {
        if (!visible || !config?.text) return;
        
        scrollY.current = 0;
        const interval = setInterval(() => {
            if (isInteracting.current || !scrollViewRef.current) return;
            
            // Only auto-scroll if text height exceeds visible area (130px)
            if (contentHeight.current > 130) {
                scrollY.current += 0.8;
                if (scrollY.current >= contentHeight.current - 120) {
                    // Reached end of text: pause 2s then loop back to top
                    setTimeout(() => {
                        scrollY.current = 0;
                        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                    }, 2000);
                } else {
                    scrollViewRef.current?.scrollTo({ y: scrollY.current, animated: false });
                }
            }
        }, 40);

        return () => clearInterval(interval);
    }, [visible, config?.text]);

    const checkAnnouncement = async () => {
        try {
            const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'global_announcement').maybeSingle();
            if (error) {
                console.log('Error fetching global announcement:', error.message || error);
                return;
            }
            if (!data || !data.value) return;

            let parsed: AnnouncementConfig;
            
            if (typeof data.value === 'object' && data.value !== null) {
                parsed = data.value as AnnouncementConfig;
                parsed.isActive = !!parsed.isActive;
                parsed.fitMode = parsed.fitMode || 'contain';
            } else if (typeof data.value === 'string' && data.value.trim().startsWith('{')) {
                try {
                    parsed = JSON.parse(data.value);
                    parsed.fitMode = parsed.fitMode || 'contain';
                } catch (e) {
                    parsed = {
                        text: data.value,
                        mediaUrl: '',
                        mediaType: 'image',
                        isActive: data.value.trim().length > 0,
                        fitMode: 'contain',
                    };
                }
            } else {
                parsed = {
                    text: typeof data.value === 'string' ? data.value : JSON.stringify(data.value),
                    mediaUrl: '',
                    mediaType: 'image',
                    isActive: data.value ? true : false,
                    fitMode: 'contain',
                };
            }
            
            if (!parsed.isActive) return;

            setConfig(parsed);
            setVisible(true);
        } catch (error) {
            console.log('Error fetching global announcement:', error);
        }
    };

    const handleClose = async () => {
        setIsVideoPlaying(false);
        setIsMuted(true);
        setVisible(false);
    };

    if (!config || !visible) return null;
    
    // Only render the Modal if we are currently on the dashboard
    if (pathname !== '/dashboard' && pathname !== '/') return null;

    return (
        <Modal visible={visible} transparent animationType="fade">
            <View style={styles.overlay}>
                {Platform.OS === 'ios' ? (
                    <BlurView intensity={20} style={StyleSheet.absoluteFill} tint="dark" />
                ) : (
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.8)' }]} />
                )}
                
                <View style={styles.modalContainer}>
                    <TouchableOpacity style={styles.closeBtn} onPress={handleClose} activeOpacity={0.8}>
                        <Ionicons name="close" size={20} color="#fff" />
                    </TouchableOpacity>

                    {/* Banner Image / Video Container (100% Original Natural Size & Zero Zoom/Crop) */}
                    {config.mediaUrl ? (
                        <View style={styles.mediaStage}>
                            {Platform.OS === 'web' && (
                                <style dangerouslySetInnerHTML={{ __html: `
                                    video {
                                        object-fit: contain !important;
                                        width: 100% !important;
                                        height: 100% !important;
                                        max-width: 100% !important;
                                        max-height: 100% !important;
                                    }
                                `}} />
                            )}
                            {isVideo ? (
                                <View 
                                    style={[
                                        styles.videoBox, 
                                        mediaRatio ? { aspectRatio: mediaRatio } : { aspectRatio: 16 / 9 },
                                        { maxHeight: Math.min(Math.round(height * 0.52), 440) }
                                    ]}
                                >
                                    <Video
                                        ref={videoRef}
                                        source={{ uri: config.mediaUrl }}
                                        style={styles.media}
                                        videoStyle={styles.videoElement}
                                        resizeMode={ResizeMode.CONTAIN} // STRICTLY CONTAIN: Zero zoom, 100% original full frame!
                                        shouldPlay={isVideoPlaying}
                                        isLooping
                                        isMuted={isMuted}
                                        volume={1.0}
                                        onPlaybackStatusUpdate={(status: any) => {
                                            setPlaybackStatus(status);
                                            if (status?.isLoaded) {
                                                const nat = status.naturalSize;
                                                if (nat?.width > 0 && nat?.height > 0 && (!mediaRatio || mediaRatio === 16 / 9)) {
                                                    if (nat.orientation === 'portrait' && nat.width > nat.height) {
                                                        setMediaRatio(nat.height / nat.width);
                                                    } else {
                                                        setMediaRatio(nat.width / nat.height);
                                                    }
                                                } else if (Platform.OS === 'web' && videoRef.current && !mediaRatio) {
                                                    const el = (videoRef.current as any)?.getVideoElement?.() || (videoRef.current as any)?._video;
                                                    if (el?.videoWidth > 0 && el?.videoHeight > 0) {
                                                        setMediaRatio(el.videoWidth / el.videoHeight);
                                                    }
                                                }
                                            }
                                        }}
                                        onLoadStart={() => setIsVideoLoading(true)}
                                        onLoad={(status: any) => {
                                            setIsVideoLoading(false);
                                            const nat = status?.naturalSize;
                                            if (nat?.width > 0 && nat?.height > 0) {
                                                if (nat.orientation === 'portrait' && nat.width > nat.height) {
                                                    setMediaRatio(nat.height / nat.width);
                                                } else {
                                                    setMediaRatio(nat.width / nat.height);
                                                }
                                            } else {
                                                updateDimensionsFromEvent(status);
                                            }
                                        }}
                                        onReadyForDisplay={updateDimensionsFromEvent}
                                        onError={(e) => {
                                            console.warn("Announcement video playback notice:", e);
                                            setIsVideoLoading(false);
                                        }}
                                    />

                                    {/* HD Video Badge (Top-Left) */}
                                    <View style={styles.youtubeBadge}>
                                        <Ionicons name="play-circle" size={12} color="#EF4444" />
                                        <Text style={styles.youtubeBadgeText}>HD Video</Text>
                                    </View>

                                    {/* Fullscreen Player Button (Top-Right) */}
                                    <TouchableOpacity
                                        onPress={handleFullscreen}
                                        style={styles.fullscreenBtn}
                                        activeOpacity={0.8}
                                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                    >
                                        <Ionicons name="scan-outline" size={14} color="#FFFFFF" />
                                    </TouchableOpacity>

                                    {/* Progress Bar (Bottom) */}
                                    {playbackStatus?.isLoaded && playbackStatus?.durationMillis ? (
                                        <View style={styles.youtubeProgressBarContainer}>
                                            <View 
                                                style={[
                                                    styles.youtubeProgressBarFill, 
                                                    { width: `${Math.min(100, ((playbackStatus.positionMillis || 0) / playbackStatus.durationMillis) * 100)}%` }
                                                ]} 
                                            />
                                        </View>
                                    ) : null}

                                    {/* Buffering Indicator */}
                                    {isVideoLoading && (
                                        <View style={styles.videoLoadingOverlay}>
                                            <ActivityIndicator size="small" color="#F59E0B" />
                                            <Text style={styles.videoLoadingText}>Loading video...</Text>
                                        </View>
                                    )}

                                    {/* Play/Pause Button (Bottom-Left) */}
                                    <TouchableOpacity
                                        onPress={() => setIsVideoPlaying(prev => !prev)}
                                        style={styles.videoPlayBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name={isVideoPlaying ? "pause" : "play"} size={13} color="#FFFFFF" />
                                        <Text style={styles.videoControlTxt}>{isVideoPlaying ? "Pause" : "Play"}</Text>
                                    </TouchableOpacity>

                                    {/* Sound Toggle Button (Bottom-Right) */}
                                    <TouchableOpacity
                                        onPress={() => setIsMuted(prev => !prev)}
                                        style={[styles.videoSoundBtn, !isMuted && styles.videoSoundBtnActive]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name={isMuted ? "volume-mute" : "volume-high"} size={13} color="#FFFFFF" />
                                        <Text style={styles.videoControlTxt}>{isMuted ? "Unmute" : "Mute"}</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <View 
                                    style={[
                                        styles.videoBox, 
                                        mediaRatio ? { aspectRatio: mediaRatio } : { aspectRatio: 16 / 9 },
                                        { maxHeight: Math.min(Math.round(height * 0.48), 420) }
                                    ]}
                                >
                                    <Image 
                                        source={{ uri: config.mediaUrl }} 
                                        style={styles.media} 
                                        resizeMode="cover" 
                                    />
                                </View>
                            )}
                        </View>
                    ) : null}

                    <View style={styles.textContainer}>
                        <View style={styles.badge}>
                            <Ionicons name="megaphone" size={14} color="#fff" />
                            <Text style={styles.badgeText}>Public Announcement</Text>
                        </View>

                        {/* Scroll Container with Auto-Scroll Up for Long Text */}
                        <View style={styles.scrollWrapper}>
                            <ScrollView 
                                ref={scrollViewRef}
                                style={{ maxHeight: 150 }}
                                contentContainerStyle={{ paddingVertical: 4 }}
                                showsVerticalScrollIndicator={false}
                                onContentSizeChange={(_, h) => { contentHeight.current = h; }}
                                onTouchStart={() => { isInteracting.current = true; }}
                                onTouchEnd={() => { setTimeout(() => { isInteracting.current = false; }, 3000); }}
                            >
                                <Text style={styles.announcementText}>{config.text}</Text>
                            </ScrollView>
                        </View>

                        <TouchableOpacity style={styles.gotItBtn} onPress={handleClose} activeOpacity={0.85}>
                            <Text style={styles.gotItText}>Got it!</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.65)',
        padding: 20
    },
    modalContainer: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: '#ffffff',
        borderRadius: 24,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 20 },
        shadowOpacity: 0.25,
        shadowRadius: 30,
        elevation: 10
    },
    closeBtn: {
        position: 'absolute',
        top: 14,
        right: 14,
        zIndex: 10,
        width: 32,
        height: 32,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center'
    },
    mediaStage: {
        width: '100%',
        backgroundColor: '#000000',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    videoBox: {
        width: '100%',
        alignSelf: 'center',
        position: 'relative',
        backgroundColor: '#000000',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    media: {
        width: '100%',
        height: '100%',
        backgroundColor: '#0F172A',
    },
    videoElement: {
        width: '100%',
        height: '100%',
        maxWidth: '100%',
        maxHeight: '100%',
        backgroundColor: '#000000',
        ...(Platform.OS === 'web' ? {
            objectFit: 'contain' as any,
        } : {}),
    },
    textContainer: {
        padding: 20,
        alignItems: 'center'
    },
    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#8B5CF6',
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 20,
        marginBottom: 12
    },
    badgeText: {
        color: '#fff',
        fontSize: 11,
        fontWeight: '800',
        marginLeft: 4,
        letterSpacing: 0.5
    },
    scrollWrapper: {
        width: '100%',
        maxHeight: 150,
        marginBottom: 20
    },
    announcementText: {
        fontSize: 15,
        fontWeight: '600',
        color: '#0F172A',
        textAlign: 'center',
        lineHeight: 23
    },
    gotItBtn: {
        backgroundColor: '#060d21',
        width: '100%',
        paddingVertical: 14,
        borderRadius: 16,
        alignItems: 'center'
    },
    gotItText: {
        color: '#fff',
        fontSize: 14,
        fontWeight: '800',
        letterSpacing: 0.5
    },
    videoLoadingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 5,
        gap: 6,
    },
    videoLoadingText: {
        color: '#CBD5E1',
        fontSize: 10.5,
        fontWeight: '600',
    },
    videoPlayBtn: {
        position: 'absolute',
        bottom: 10,
        left: 10,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        paddingHorizontal: 9,
        paddingVertical: 4.5,
        borderRadius: 20,
        gap: 4,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.2)',
        zIndex: 10,
    },
    videoSoundBtn: {
        position: 'absolute',
        bottom: 10,
        right: 10,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        paddingHorizontal: 9,
        paddingVertical: 4.5,
        borderRadius: 20,
        gap: 4,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.2)',
        zIndex: 10,
    },
    videoSoundBtnActive: {
        backgroundColor: 'rgba(16, 185, 129, 0.85)',
        borderColor: 'rgba(255, 255, 255, 0.4)',
    },
    videoControlTxt: {
        color: '#FFFFFF',
        fontSize: 9.5,
        fontWeight: '700',
    },
    youtubeBadge: {
        position: 'absolute',
        top: 10,
        left: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        paddingHorizontal: 8,
        paddingVertical: 3.5,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.5)',
        zIndex: 10,
    },
    youtubeBadgeText: {
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    fullscreenBtn: {
        position: 'absolute',
        top: 10,
        right: 10,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        padding: 6,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.3)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10,
    },
    youtubeProgressBarContainer: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 3,
        backgroundColor: 'rgba(255, 255, 255, 0.2)',
        zIndex: 8,
    },
    youtubeProgressBarFill: {
        height: '100%',
        backgroundColor: '#EF4444',
    }
});
