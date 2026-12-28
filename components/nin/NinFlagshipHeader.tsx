import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface NinHeaderStep {
  n: string;
  label: string;
  done: boolean;
  active?: boolean;
}

interface NinFlagshipHeaderProps {
  title: string;
  badge?: string;
  badgeColor?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  balance?: number | null;
  hideBalance?: boolean;
  onToggleBalance?: () => void;
  onBack?: () => void;
  onGuidePress?: () => void;
  walletRef?: (el: any) => void;
  walletAnimStyle?: any;
  onHeaderLayout?: (bottomY: number) => void;
  steps?: NinHeaderStep[];
  progressRatio?: number;
  progressComplete?: boolean;
  subBar?: React.ReactNode;
}

const formatNaira = (val: number | string | null | undefined): string => {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '0.00';
  try {
    return num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
};

export default function NinFlagshipHeader({
  title,
  badge = 'NIMC',
  badgeColor = '#4ADE80',
  icon = 'finger-print',
  balance,
  hideBalance = false,
  onToggleBalance,
  onBack,
  onGuidePress,
  walletRef,
  walletAnimStyle,
  onHeaderLayout,
  steps,
  progressRatio = 0.33,
  progressComplete = false,
  subBar,
}: NinFlagshipHeaderProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const headerTopPadding = Math.max(insets?.top || 0, Platform.OS === 'android' ? 32 : 20) + 12;

  const headerShimmer = useRef(new Animated.Value(-1)).current;
  const progressAnim = useRef(new Animated.Value(progressRatio)).current;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const shimmer = Animated.loop(
      Animated.sequence([
        Animated.timing(headerShimmer, { toValue: 1.5, duration: 2800, useNativeDriver: true }),
        Animated.delay(2400),
        Animated.timing(headerShimmer, { toValue: -1, duration: 0, useNativeDriver: true }),
      ])
    );
    shimmer.start();
    return () => shimmer.stop();
  }, [headerShimmer]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: Math.max(0.08, Math.min(1, progressRatio)),
      duration: 300,
      useNativeDriver: false,
    }).start();
  }, [progressRatio, progressAnim]);

  return (
    <LinearGradient
      onLayout={(e) => {
        if (onHeaderLayout) {
          onHeaderLayout(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
        }
      }}
      colors={['#040A1C', '#0D1B3E', '#19357A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        {
          paddingTop: headerTopPadding,
          paddingBottom: 14,
          paddingHorizontal: 16,
          borderBottomLeftRadius: 28,
          borderBottomRightRadius: 28,
          borderBottomWidth: 3,
          borderBottomColor: 'rgba(245, 166, 35, 0.42)',
          overflow: 'hidden',
          shadowColor: '#040A1C',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.28,
          shadowRadius: 16,
          elevation: 10,
        },
        isWeb && windowWidth >= 680 ? { width: '100%', maxWidth: 680, alignSelf: 'center' } : {},
      ]}
    >
      {/* Layered 3D Decorative Orbs & Specular Sheen */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: -28,
          top: -26,
          width: 132,
          height: 132,
          borderRadius: 66,
          borderWidth: 14,
          borderColor: 'rgba(245, 166, 35, 0.12)',
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -34,
          bottom: -36,
          width: 110,
          height: 110,
          borderRadius: 55,
          backgroundColor: 'rgba(16, 185, 129, 0.10)',
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 24,
          right: 24,
          height: 1.5,
          backgroundColor: 'rgba(255, 255, 255, 0.16)',
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -40,
          bottom: -40,
          width: 68,
          backgroundColor: 'rgba(255, 255, 255, 0.07)',
          transform: [
            {
              translateX: headerShimmer.interpolate({
                inputRange: [-1, 1.5],
                outputRange: [-220, 420],
              }),
            },
            { rotate: '22deg' },
          ],
        }}
      />

      {/* Top Row: 3D Back • Title & Live Wallet Pill • 3D Guide Button */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <TouchableOpacity
          onPress={onBack || (() => router.back())}
          style={{
            width: 40,
            height: 40,
            borderRadius: 13,
            backgroundColor: 'rgba(255,255,255,0.11)',
            borderWidth: 1,
            borderBottomWidth: 3,
            borderColor: 'rgba(255,255,255,0.20)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={19} color="#FFFFFF" />
        </TouchableOpacity>

        <Animated.View
          ref={walletRef}
          collapsable={false}
          style={[{ alignItems: 'center', paddingHorizontal: 6, paddingVertical: 2, flex: 1 }, walletAnimStyle]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name={icon} size={14.5} color="#F5A623" />
            <Text style={{ fontSize: 16, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.2 }} numberOfLines={1}>
              {title}
            </Text>
            {badge ? (
              <View
                style={{
                  backgroundColor: 'rgba(34, 197, 94, 0.22)',
                  borderWidth: 1,
                  borderColor: 'rgba(74, 222, 128, 0.45)',
                  paddingHorizontal: 5.5,
                  paddingVertical: 1.5,
                  borderRadius: 7,
                }}
              >
                <Text style={{ fontSize: 8, fontWeight: '900', color: badgeColor, letterSpacing: 0.5 }}>{badge}</Text>
              </View>
            ) : null}
          </View>

          {balance !== undefined && balance !== null && (
            <TouchableOpacity
              onPress={onToggleBalance || (() => router.push('/(app)/wallet'))}
              activeOpacity={0.82}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: 4,
                backgroundColor: 'rgba(245, 166, 35, 0.18)',
                paddingHorizontal: 11,
                paddingVertical: 3,
                borderRadius: 13,
                borderWidth: 1,
                borderBottomWidth: 2,
                borderColor: 'rgba(245, 166, 35, 0.45)',
              }}
            >
              <Ionicons name="wallet" size={11.5} color="#F5A623" style={{ marginRight: 5 }} />
              <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#FDE68A', letterSpacing: hideBalance ? 1.2 : 0.2 }}>
                {hideBalance ? '₦ ••••••' : `₦${formatNaira(balance)}`}
              </Text>
              {onToggleBalance && (
                <Ionicons
                  name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
                  size={11.5}
                  color="#FDE68A"
                  style={{ marginLeft: 6 }}
                />
              )}
            </TouchableOpacity>
          )}
        </Animated.View>

        {onGuidePress ? (
          <TouchableOpacity
            onPress={onGuidePress}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 38,
              paddingHorizontal: 10,
              borderRadius: 13,
              backgroundColor: 'rgba(245, 166, 35, 0.20)',
              borderWidth: 1,
              borderBottomWidth: 3,
              borderColor: 'rgba(245, 166, 35, 0.52)',
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="sparkles" size={14} color="#FDE047" />
            <Text style={{ fontSize: 11, fontWeight: '900', color: '#FDE68A' }}>Guide</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Optional Live 3-Step Animated Progress Tracker */}
      {steps && steps.length > 0 && (
        <View
          style={{
            marginTop: 11,
            backgroundColor: 'rgba(255,255,255,0.08)',
            borderRadius: 14,
            paddingVertical: 7.5,
            paddingHorizontal: 11,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            {steps.map((st, idx) => (
              <View key={st.n} style={{ flexDirection: 'row', alignItems: 'center', gap: 4.5 }}>
                <View
                  style={{
                    width: 17,
                    height: 17,
                    borderRadius: 8.5,
                    backgroundColor: st.done ? '#22C55E' : st.active ? '#F5A623' : 'rgba(255,255,255,0.18)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {st.done ? (
                    <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                  ) : (
                    <Text style={{ fontSize: 9, fontWeight: '900', color: st.active ? '#060D21' : '#FFFFFF' }}>
                      {st.n}
                    </Text>
                  )}
                </View>
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: st.done || st.active ? '800' : '600',
                    color: st.done || st.active ? '#FFFFFF' : 'rgba(255,255,255,0.68)',
                  }}
                >
                  {st.label}
                </Text>
                {idx < steps.length - 1 ? (
                  <Ionicons name="chevron-forward" size={10} color="rgba(255,255,255,0.32)" style={{ marginLeft: 2 }} />
                ) : null}
              </View>
            ))}
          </View>
          <View style={{ height: 3.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
            <Animated.View
              style={{
                height: '100%',
                borderRadius: 2,
                backgroundColor: progressComplete ? '#4ADE80' : '#F5A623',
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['8%', '100%'],
                }),
              }}
            />
          </View>
        </View>
      )}

      {subBar ? <View style={{ marginTop: 10 }}>{subBar}</View> : null}
    </LinearGradient>
  );
}
