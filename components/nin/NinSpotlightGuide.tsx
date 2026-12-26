import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Animated,
  Easing,
  Platform,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface NinTourStep {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: [string, string];
  accentColor: string;
  tag: string;
  title: string;
  desc: string;
  finishLabel?: string;
}

type SpotRect = { x: number; y: number; width: number; height: number };

/**
 * Cleans pasted Nigerian phone numbers (+234 / 00234 / spaces / dashes) or 11-digit NINs
 */
export function cleanNigerianDigits(raw: string, mode: 'nin' | 'phone' = 'nin'): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (mode === 'nin') {
    return str.replace(/\D/g, '').slice(0, 11);
  }
  const embeddedMatch = str.match(
    /(?:\+?0{0,2}234|0)[\s\-().\u200B-\u200F\u202A-\u202E]*0?[789]\d{2}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{3}[\s\-().\u200B-\u200F\u202A-\u202E]*\d{4}/
  );
  const source = embeddedMatch ? embeddedMatch[0] : str;
  let p = source.replace(/\D/g, '');
  if (p.startsWith('002340')) p = '0' + p.slice(6);
  else if (p.startsWith('00234')) p = '0' + p.slice(5);
  else if (p.startsWith('2340') && p.length >= 12) p = '0' + p.slice(4);
  else if (p.startsWith('234') && (p.length >= 11 || source.includes('+'))) {
    const rest = p.slice(3);
    p = rest.startsWith('0') ? rest : '0' + rest;
  } else if (p.length === 10 && /^[789]/.test(p)) {
    p = '0' + p;
  }
  return p.slice(0, 11);
}

export function useNinSpotlightGuide(storageKey: string, steps: NinTourStep[]) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: winHeight } = useWindowDimensions();
  const isWebDesktop = Platform.OS === 'web' && windowWidth >= 768;
  const hasBottomTabBar = !isWebDesktop;

  const [showTour, setShowTour] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
  const [tooltipHeight, setTooltipHeight] = useState<number>(232);

  const scrollViewRef = useRef<ScrollView | null>(null);
  const scrollOffsetRef = useRef<number>(0);
  const headerBottomRef = useRef<number>(180);
  const targetRefs = useRef<Record<string, any>>({});
  const sectionYRef = useRef<Record<string, number>>({});
  const hasMeasuredOnceRef = useRef(false);

  const spotlightScale = useRef(new Animated.Value(1)).current;
  const spotX = useRef(new Animated.Value(16)).current;
  const spotY = useRef(new Animated.Value(60)).current;
  const spotW = useRef(new Animated.Value(140)).current;
  const spotH = useRef(new Animated.Value(60)).current;
  const radarScale = useRef(new Animated.Value(1)).current;
  const radarOpacity = useRef(new Animated.Value(0)).current;
  const tooltipSlide = useRef(new Animated.Value(22)).current;
  const tooltipScale = useRef(new Animated.Value(0.92)).current;
  const tooltipFade = useRef(new Animated.Value(0)).current;
  const glintAnim = useRef(new Animated.Value(-140)).current;
  const arrowBounce = useRef(new Animated.Value(0)).current;
  const staticOne = useRef(new Animated.Value(1)).current;

  const measureTarget = useCallback(
    (key: string, rawForScroll = false): Promise<SpotRect | null> => {
      return new Promise((resolve) => {
        const node = targetRefs.current[key];
        if (!node) {
          resolve(null);
          return;
        }

        const pad = 6;
        const isScrollSection = key !== 'wallet';
        const minTopEdge = isScrollSection ? Math.max(headerBottomRef.current - 2, 130) : 6;
        const maxBottomEdge = isScrollSection
          ? Math.max(minTopEdge + 80, winHeight - (hasBottomTabBar ? 95 : 24))
          : winHeight - 6;

        const clampRect = (rx: number, ry: number, rw: number, rh: number): SpotRect | null => {
          if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 4 || rh <= 4) return null;
          if (rawForScroll) {
            return { x: rx, y: ry, width: rw, height: rh };
          }
          const x = Math.max(4, Math.min(windowWidth - 28, rx - pad));
          const visibleTop = Math.max(minTopEdge, Math.min(winHeight - 40, ry - pad));
          const visibleBottom = Math.min(maxBottomEdge, ry + rh + pad);
          const w = Math.min(windowWidth - x - 4, rw + pad * 2);
          const rawH = Math.max(32, visibleBottom - visibleTop);
          const maxCapH = isScrollSection ? Math.round(winHeight * 0.36) : Math.round(winHeight * 0.44);
          const h = Math.min(rawH, Math.max(72, maxCapH));
          return { x, y: visibleTop, width: Math.max(24, w), height: Math.max(28, h) };
        };

        if (Platform.OS === 'web') {
          try {
            const domNode = node.getBoundingClientRect ? node : (node._nativeTag || node.getNode?.());
            if (domNode && typeof domNode.getBoundingClientRect === 'function') {
              const r = domNode.getBoundingClientRect();
              const clamped = clampRect(r.left, r.top, r.width, r.height);
              if (clamped) {
                resolve(clamped);
                return;
              }
            }
          } catch (_) {}
        }

        if (typeof node.measureInWindow === 'function') {
          try {
            node.measureInWindow((x: number, y: number, w: number, h: number) => {
              resolve(clampRect(x, y, w, h));
            });
            return;
          } catch (_) {}
        }

        resolve(null);
      });
    },
    [winHeight, windowWidth, hasBottomTabBar]
  );

  useEffect(() => {
    if (!showTour) {
      spotlightScale.setValue(1);
      hasMeasuredOnceRef.current = false;
      setSpotRect(null);
      return;
    }

    let cancelled = false;
    const safeIdx = Math.min(tourStep, Math.max(0, steps.length - 1));
    const activeStep = steps[safeIdx];
    const activeKey = activeStep?.key;

    const isTopItem = activeKey === 'wallet';
    const scrollTargetIntoView = async () => {
      if (isTopItem) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (!activeKey) return;
      const desiredTop = Math.max(headerBottomRef.current, 165) + 12;
      const preMeasured = await measureTarget(activeKey, true);
      if (preMeasured) {
        const nextY = Math.max(0, scrollOffsetRef.current + (preMeasured.y - desiredTop));
        scrollViewRef.current?.scrollTo({ y: nextY, animated: true });
      } else if (sectionYRef.current[activeKey] !== undefined) {
        const fallbackY = Math.max(0, sectionYRef.current[activeKey] - 12);
        scrollViewRef.current?.scrollTo({ y: fallbackY, animated: true });
      }
    };
    scrollTargetIntoView();

    const runStepLockAndAnimate = async () => {
      if (cancelled || !activeKey) return;
      const measured = await measureTarget(activeKey, false);
      if (cancelled) return;

      if (measured) {
        setSpotRect(measured);
        if (!hasMeasuredOnceRef.current) {
          hasMeasuredOnceRef.current = true;
          spotX.setValue(measured.x);
          spotY.setValue(measured.y);
          spotW.setValue(measured.width);
          spotH.setValue(measured.height);
        } else {
          Animated.parallel([
            Animated.spring(spotX, { toValue: measured.x, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotY, { toValue: measured.y, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotW, { toValue: measured.width, friction: 8, tension: 72, useNativeDriver: false }),
            Animated.spring(spotH, { toValue: measured.height, friction: 8, tension: 72, useNativeDriver: false }),
          ]).start();
        }
      }

      spotlightScale.setValue(0.96);
      tooltipSlide.setValue(14);
      tooltipScale.setValue(0.95);
      tooltipFade.setValue(0.9);
      glintAnim.setValue(-140);
      arrowBounce.setValue(0);

      Animated.parallel([
        Animated.spring(spotlightScale, { toValue: 1.02, friction: 5.5, tension: 82, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(tooltipSlide, { toValue: 0, friction: 7, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(tooltipScale, { toValue: 1, friction: 6.5, tension: 80, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(tooltipFade, { toValue: 1, duration: 240, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(glintAnim, { toValue: 480, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
        Animated.sequence([
          ...[0, 1, 2].map(() =>
            Animated.sequence([
              Animated.parallel([
                Animated.timing(radarScale, { toValue: 1.01, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0.75, duration: 10, useNativeDriver: Platform.OS !== 'web' }),
              ]),
              Animated.parallel([
                Animated.timing(radarScale, { toValue: 1.08, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
                Animated.timing(radarOpacity, { toValue: 0, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
              ]),
            ])
          ),
        ]),
        Animated.sequence([
          ...[0, 1, 2].map(() =>
            Animated.sequence([
              Animated.timing(arrowBounce, { toValue: -5, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
              Animated.timing(arrowBounce, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
            ])
          ),
        ]),
      ]).start();
    };

    const delayMs = isTopItem ? 100 : 320;
    const t1 = setTimeout(runStepLockAndAnimate, delayMs);
    const t2 = !isTopItem
      ? setTimeout(async () => {
          if (cancelled || !activeKey) return;
          const recheck = await measureTarget(activeKey, false);
          if (cancelled || !recheck) return;
          setSpotRect(recheck);
          Animated.parallel([
            Animated.spring(spotX, { toValue: recheck.x, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotY, { toValue: recheck.y, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotW, { toValue: recheck.width, friction: 9, tension: 80, useNativeDriver: false }),
            Animated.spring(spotH, { toValue: recheck.height, friction: 9, tension: 80, useNativeDriver: false }),
          ]).start();
        }, 620)
      : null;

    return () => {
      cancelled = true;
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [showTour, tourStep, steps, measureTarget, spotlightScale, spotX, spotY, spotW, spotH, radarScale, radarOpacity, tooltipSlide, tooltipScale, tooltipFade, glintAnim, arrowBounce]);

  useEffect(() => {
    AsyncStorage.getItem(storageKey)
      .then((val) => {
        if (!val) {
          setTimeout(() => setShowTour(true), 850);
        }
      })
      .catch(() => {});
  }, [storageKey]);

  const openGuide = useCallback(() => {
    setTourStep(0);
    setShowTour(true);
  }, []);

  const closeTour = useCallback(() => {
    setShowTour(false);
    setSpotRect(null);
    hasMeasuredOnceRef.current = false;
    spotlightScale.setValue(1);
    AsyncStorage.setItem(storageKey, '1').catch(() => {});
  }, [storageKey, spotlightScale]);

  const handleScroll = useCallback((e: any) => {
    scrollOffsetRef.current = e?.nativeEvent?.contentOffset?.y || 0;
  }, []);

  const registerTarget = useCallback((key: string) => {
    return (el: any) => {
      targetRefs.current[key] = el;
    };
  }, []);

  const registerLayoutY = useCallback((key: string) => {
    return (e: any) => {
      sectionYRef.current[key] = e?.nativeEvent?.layout?.y || 0;
    };
  }, []);

  const getSpotlightAnimStyle = useCallback(
    (key: string) => {
      const activeKey = steps[Math.min(tourStep, Math.max(0, steps.length - 1))]?.key;
      const isCurrent = showTour && activeKey === key;
      if (isCurrent) {
        return { transform: [{ scale: spotlightScale }], zIndex: 45 } as any;
      }
      return { transform: [{ scale: staticOne }] } as any;
    },
    [showTour, tourStep, steps, spotlightScale, staticOne]
  );

  return {
    showTour,
    tourStep,
    setTourStep,
    openGuide,
    closeTour,
    scrollViewRef,
    headerBottomRef,
    handleScroll,
    registerTarget,
    registerLayoutY,
    getSpotlightAnimStyle,
    hasBottomTabBar,
    overlayProps: {
      visible: showTour,
      steps,
      tourStep,
      setTourStep,
      closeTour,
      spotRect,
      tooltipHeight,
      setTooltipHeight,
      windowWidth,
      winHeight,
      isWebDesktop,
      bottomInset: insets.bottom,
      spotX,
      spotY,
      spotW,
      spotH,
      radarScale,
      radarOpacity,
      tooltipSlide,
      tooltipScale,
      tooltipFade,
      glintAnim,
      arrowBounce,
    },
  };
}

export function NinSpotlightGuideOverlay(props: ReturnType<typeof useNinSpotlightGuide>['overlayProps']) {
  const {
    visible,
    steps,
    tourStep,
    setTourStep,
    closeTour,
    spotRect,
    tooltipHeight,
    setTooltipHeight,
    windowWidth,
    winHeight,
    isWebDesktop,
    bottomInset,
    spotX,
    spotY,
    spotW,
    spotH,
    radarScale,
    radarOpacity,
    tooltipSlide,
    tooltipScale,
    tooltipFade,
    glintAnim,
    arrowBounce,
  } = props;

  if (!visible || !steps.length) return null;

  const safeStep = Math.min(tourStep, steps.length - 1);
  const totalSteps = steps.length;
  const activeInfo = steps[safeStep];
  if (!activeInfo) return null;

  const progressPct = `${Math.round(((safeStep + 1) / totalSteps) * 100)}%`;
  const cardW = Math.min(windowWidth - 24, 420);
  const cardLeft = Math.round((windowWidth - cardW) / 2);
  const measuredCardH = Math.max(195, Math.min(tooltipHeight, winHeight - 100));

  const rect = spotRect || {
    x: Math.round(windowWidth / 2 - 90),
    y: 110,
    width: 180,
    height: 60,
  };
  const targetCenterX = rect.x + rect.width / 2;
  const isWalletStep = activeInfo.key === 'wallet';
  const safeBottomDock = isWebDesktop ? 26 : Math.max(bottomInset, 14) + 18;
  const maxTop = Math.max(72, winHeight - safeBottomDock - measuredCardH);

  const useTopPosition = isWalletStep && rect.y + rect.height + 16 <= maxTop;
  const anchoredTop = Math.max(72, Math.min(maxTop, rect.y + rect.height + 16));
  const arrowLeft = Math.max(24, Math.min(cardW - 42, Math.round(targetCenterX - cardLeft - 9)));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={closeTour}>
      <View pointerEvents="box-none" style={{ flex: 1, position: 'relative' }}>
        {spotRect && (
          <>
            <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, spotRect.y), backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
            <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y + spotRect.height, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
            <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: 0, width: Math.max(0, spotRect.x), height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
            <View pointerEvents="auto" style={{ position: 'absolute', top: spotRect.y, left: spotRect.x + spotRect.width, right: 0, height: spotRect.height, backgroundColor: 'rgba(15, 23, 42, 0.34)' }} />
          </>
        )}

        {spotRect && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: spotX,
              top: spotY,
              width: spotW,
              height: spotH,
              borderRadius: 20,
              borderWidth: 2.5,
              borderColor: activeInfo.accentColor,
              shadowColor: activeInfo.accentColor,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.65,
              shadowRadius: 18,
              elevation: 18,
              zIndex: 101,
            }}
          >
            <Animated.View
              style={{
                position: 'absolute',
                top: -6,
                left: -6,
                right: -6,
                bottom: -6,
                borderRadius: 26,
                borderWidth: 3,
                borderColor: activeInfo.accentColor,
                opacity: radarOpacity,
                transform: [{ scale: radarScale }],
              }}
            />

            <View style={{ position: 'absolute', top: -3, left: -3, width: 16, height: 16, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderTopLeftRadius: 8 }} />
            <View style={{ position: 'absolute', top: -3, right: -3, width: 16, height: 16, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderTopRightRadius: 8 }} />
            <View style={{ position: 'absolute', bottom: -3, left: -3, width: 16, height: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FDE047', borderBottomLeftRadius: 8 }} />
            <View style={{ position: 'absolute', bottom: -3, right: -3, width: 16, height: 16, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FDE047', borderBottomRightRadius: 8 }} />

            <View
              style={{
                position: 'absolute',
                top: spotRect.y > 32 ? -13 : undefined,
                bottom: spotRect.y <= 32 ? -13 : undefined,
                left: 12,
                backgroundColor: activeInfo.accentColor,
                paddingHorizontal: 9,
                paddingVertical: 2.5,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: '#FFFFFF',
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.2,
                shadowRadius: 4,
                elevation: 6,
              }}
            >
              <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.6 }} numberOfLines={1}>
                ✨ {activeInfo.tag}
              </Text>
            </View>
          </Animated.View>
        )}

        <Animated.View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 80 && Math.abs(h - tooltipHeight) > 4) setTooltipHeight(h);
          }}
          style={[
            {
              position: 'absolute',
              left: cardLeft,
              ...(useTopPosition ? { top: anchoredTop } : { bottom: safeBottomDock }),
              width: cardW,
              zIndex: 105,
              elevation: 26,
              opacity: tooltipFade,
              transform: [{ translateY: tooltipSlide }, { scale: tooltipScale }],
            },
          ]}
        >
          <Animated.View style={{ marginLeft: arrowLeft, marginBottom: -8, zIndex: 4, transform: [{ translateY: arrowBounce }] }}>
            <View
              style={{
                width: 18,
                height: 18,
                backgroundColor: 'rgba(255, 255, 255, 0.96)',
                borderTopWidth: 2,
                borderLeftWidth: 2,
                borderColor: activeInfo.accentColor + '85',
                borderTopLeftRadius: 4,
                transform: [{ rotate: '45deg' }],
              }}
            />
          </Animated.View>

          <LinearGradient
            colors={['rgba(255, 255, 255, 0.96)', 'rgba(246, 250, 255, 0.92)', 'rgba(255, 251, 240, 0.95)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              {
                borderRadius: 26,
                padding: 17,
                borderWidth: 1.5,
                borderColor: 'rgba(255, 255, 255, 0.98)',
                borderBottomWidth: 5,
                borderBottomColor: activeInfo.accentColor + '88',
                shadowColor: '#0D1B3E',
                shadowOffset: { width: 0, height: 14 },
                shadowOpacity: 0.2,
                shadowRadius: 28,
                elevation: 20,
                overflow: 'hidden',
              },
              Platform.OS === 'web'
                ? ({
                    backdropFilter: 'blur(28px) saturate(195%)',
                    WebkitBackdropFilter: 'blur(28px) saturate(195%)',
                    boxShadow: '0 20px 48px rgba(13, 27, 62, 0.18), inset 0 1.5px 0 rgba(255, 255, 255, 0.98)',
                  } as any)
                : {},
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -40,
                bottom: -40,
                width: 64,
                backgroundColor: 'rgba(255, 255, 255, 0.58)',
                transform: [{ translateX: glintAnim }, { rotate: '20deg' }],
              }}
            />
            <View pointerEvents="none" style={{ position: 'absolute', top: -28, right: -24, width: 112, height: 112, borderRadius: 56, backgroundColor: activeInfo.accentColor + '16' }} />
            <View pointerEvents="none" style={{ position: 'absolute', bottom: -34, left: -20, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(245, 166, 35, 0.13)' }} />

            <View style={{ height: 4.5, borderRadius: 4, backgroundColor: 'rgba(13, 27, 62, 0.08)', marginBottom: 12, overflow: 'hidden' }}>
              <LinearGradient colors={activeInfo.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: progressPct as any, height: '100%', borderRadius: 4 }} />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <LinearGradient
                  colors={activeInfo.accent}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 15,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1.5,
                    borderColor: 'rgba(255, 255, 255, 0.8)',
                    shadowColor: activeInfo.accentColor,
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.38,
                    shadowRadius: 10,
                    elevation: 6,
                  }}
                >
                  <Ionicons name={activeInfo.icon} size={20} color="#FFFFFF" />
                </LinearGradient>

                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ backgroundColor: activeInfo.accentColor + '18', borderWidth: 1, borderColor: activeInfo.accentColor + '38', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 }}>
                      <Text style={{ fontSize: 9, fontWeight: '900', color: activeInfo.accentColor, letterSpacing: 0.7 }}>
                        {activeInfo.tag}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B' }}>
                      Step {safeStep + 1} of {totalSteps}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 15.5, fontWeight: '900', color: '#0A1633', marginTop: 2 }} numberOfLines={1}>
                    {activeInfo.title}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={closeTour}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ backgroundColor: 'rgba(13, 27, 62, 0.06)', borderWidth: 1, borderColor: 'rgba(13, 27, 62, 0.1)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginLeft: 6 }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569' }}>Skip</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 19, fontWeight: '500', marginBottom: 14 }}>
              {activeInfo.desc}
            </Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                {steps.map((stItem, idx) => {
                  const isDotActive = safeStep === idx;
                  return (
                    <TouchableOpacity
                      key={stItem.key}
                      onPress={() => setTourStep(idx)}
                      hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                      style={{ width: isDotActive ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: isDotActive ? activeInfo.accentColor : 'rgba(13, 27, 62, 0.16)' }}
                    />
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {safeStep > 0 && (
                  <TouchableOpacity
                    onPress={() => setTourStep((st) => Math.max(0, st - 1))}
                    activeOpacity={0.82}
                    style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, backgroundColor: 'rgba(255, 255, 255, 0.9)', borderWidth: 1, borderBottomWidth: 3, borderColor: '#CBD5E1' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>← Back</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => {
                    if (safeStep < totalSteps - 1) setTourStep((st) => st + 1);
                    else closeTour();
                  }}
                  activeOpacity={0.88}
                  style={{ borderRadius: 13, overflow: 'hidden', borderBottomWidth: 3, borderBottomColor: '#B45309', shadowColor: '#F5A623', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.34, shadowRadius: 10, elevation: 6 }}
                >
                  <LinearGradient
                    colors={['#FCD34D', '#F5A623', '#D97706']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ paddingHorizontal: 15, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#0A1633' }}>
                      {safeStep < totalSteps - 1 ? 'Next' : activeInfo.finishLabel || 'Got It'}
                    </Text>
                    <Ionicons name={safeStep < totalSteps - 1 ? 'arrow-forward' : 'checkmark-circle'} size={14} color="#0A1633" />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}
