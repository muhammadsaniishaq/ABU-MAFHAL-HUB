import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Platform } from 'react-native';
import Svg, {
  Path,
  Polygon,
  Circle,
  Line,
  Rect,
  Defs,
  RadialGradient,
  LinearGradient as SvgGradient,
  Stop,
  G,
} from 'react-native-svg';
import { useSeasonalCelebration } from '../contexts/SeasonalContext';

/**
 * Celebration-Specific 3D Luxury Artwork for the Dashboard Balance Card:
 * - Ramadan Kareem: Hanging Illuminated 3D Gold Moroccan Lantern (Fanous) + Glowing Crescent Moon (NO party balloons!)
 * - Eid al-Fitr / Eid al-Adha: Golden Mosque Dome Silhouette + Glowing Crescent + Shimmering Eid Starburst
 * - Islamic New Year (Muharram): Celestial Silver & Gold Crescent Moon + 8-Point Star Constellation
 * - Gregorian New Year: Ultra-Modern Photorealistic 3D Teardrop Glossy Metallic Balloons (Gold + Sky Blue) + 3D Faceted Star
 * - App Launch Anniversary: 3D Metallic 24K Gold Trophy & Royal Crown Milestone Crest (completely distinct from New Year!)
 * - Christmas: Glossy 3D Crimson & Gold Bauble Ornaments + Snowflakes
 * Strictly pointerEvents="none" — never blocks touches or overlaps balance text.
 */
export default function SeasonalBalanceCardDecor() {
  const ctx = useSeasonalCelebration();
  const visible = Boolean(ctx.isActive && ctx.activeTheme && ctx.config.enableTopDecorations);
  const shouldAnimate = visible && !ctx.isReducedMotion && ctx.isAppActive;

  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;
  const sparkleOp = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      floatA.setValue(0);
      floatB.setValue(0);
      sparkleOp.setValue(0.9);
      return;
    }

    const useNative = Platform.OS !== 'web';
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(floatA, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(floatA, {
          toValue: 0,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const loopB = Animated.loop(
      Animated.sequence([
        Animated.delay(450),
        Animated.timing(floatB, {
          toValue: 1,
          duration: 2500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(floatB, {
          toValue: 0,
          duration: 2500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const loopSpark = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkleOp, {
          toValue: 1,
          duration: 1150,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(sparkleOp, {
          toValue: 0.38,
          duration: 1150,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: useNative,
        }),
      ])
    );

    loopA.start();
    loopB.start();
    loopSpark.start();

    return () => {
      loopA.stop();
      loopB.stop();
      loopSpark.stop();
    };
  }, [shouldAnimate, floatA, floatB, sparkleOp]);

  if (!visible || !ctx.activeTheme) return null;

  const theme = ctx.activeTheme;
  const id = theme.id;

  const translateYA = floatA.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  const rotateA = floatA.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] });
  const translateYB = floatB.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const rotateB = floatB.interpolate({ inputRange: [0, 1], outputRange: ['4deg', '-3deg'] });

  // ── 1. RAMADAN KAREEM: Swinging 3D Moroccan Lantern (Fanous) + Warm Crescent Moon ──
  if (id === 'ramadan') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ rotate: rotateA }] }]}>
          <Svg width={44} height={64} viewBox="0 0 44 64">
            <Defs>
              <SvgGradient id="ramLanternGold" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FEF08A" />
                <Stop offset="50%" stopColor="#F5B82E" />
                <Stop offset="100%" stopColor="#92400E" />
              </SvgGradient>
              <RadialGradient id="ramCandleGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="45%" stopColor="#FDE047" />
                <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0.15" />
              </RadialGradient>
            </Defs>
            <Line x1="22" y1="0" x2="22" y2="11" stroke="#FDE047" strokeWidth="1.5" />
            <Circle cx="22" cy="12" r="2.4" fill="url(#ramLanternGold)" />
            <Path d="M13 21 C13 14 31 14 31 21 Z" fill="url(#ramLanternGold)" />
            <Path d="M12 21 L32 21 L28.5 46 L15.5 46 Z" fill="#041036" stroke="url(#ramLanternGold)" strokeWidth="1.7" />
            <Circle cx="22" cy="34" r="9.5" fill="url(#ramCandleGlow)" />
            <Path d="M14.5 46 L29.5 46 L25 52 L19 52 Z" fill="url(#ramLanternGold)" />
            <Line x1="22" y1="52" x2="22" y2="60" stroke="#FDE047" strokeWidth="1.3" />
            <Circle cx="22" cy="61" r="1.8" fill="#FEF08A" />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.secondarySlot, { opacity: sparkleOp, transform: [{ translateY: translateYB }] }]}>
          <Svg width={28} height={28} viewBox="0 0 32 32">
            <Path
              d="M21 5 C13.5 5.8 8.5 12.2 9.6 19.6 C10.7 26.8 17.6 31 24.5 28 C19.4 28.6 15 24.9 14.4 19.7 C13.8 14.4 16.9 8.9 21 5 Z"
              fill="#FDE047"
            />
            <Polygon points="24,8 24.9,10.2 27.3,10.4 25.5,11.9 26,14.2 24,13 22,14.2 22.5,11.9 20.7,10.4 23.1,10.2" fill="#34D399" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 2. EID AL-FITR & EID AL-ADHA: Golden Mosque Dome + Glowing Crescent + Turquoise/Rose Glow ──
  if (id === 'eid_fitr' || id === 'eid_adha') {
    const jewel = id === 'eid_fitr' ? '#2DD4BF' : '#FB7185';
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }] }]}>
          <Svg width={56} height={58} viewBox="0 0 56 58">
            <Defs>
              <SvgGradient id="eidDomeGold" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#FEF08A" />
                <Stop offset="55%" stopColor="#F5B82E" />
                <Stop offset="100%" stopColor="#B45309" />
              </SvgGradient>
            </Defs>
            {/* Glowing Crescent Above Dome */}
            <Path
              d="M32 6 C26.5 6.6 23 11 23.8 16.2 C24.6 21.2 29.5 24 34.4 22 C30.8 22.4 27.7 19.8 27.3 16.2 C26.9 12.6 29.1 8.8 32 6 Z"
              fill="#FDE047"
            />
            {/* Royal Mosque Dome Silhouette */}
            <Line x1="28" y1="22" x2="28" y2="27" stroke="#FEF08A" strokeWidth="1.5" />
            <Path d="M12 45 C12 31 20 27 28 24 C36 27 44 31 44 45 Z" fill="url(#eidDomeGold)" />
            {/* Twin Minarets */}
            <Rect x="6" y="34" width="4.5" height="18" rx="1.5" fill={jewel} opacity="0.85" />
            <Polygon points="8.25,28 5.5,34 11,34" fill="#FDE047" />
            <Rect x="45.5" y="34" width="4.5" height="18" rx="1.5" fill={jewel} opacity="0.85" />
            <Polygon points="47.75,28 45,34 50.5,34" fill="#FDE047" />
            {/* Base */}
            <Rect x="4" y="45" width="48" height="7" rx="2.5" fill="#041036" stroke="#FDE047" strokeWidth="1.1" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 3. ISLAMIC NEW YEAR (MUHARRAM): Celestial Silver & Sapphire Crescent + 8-Point Star ──
  if (id === 'muharram') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }, { rotate: rotateA }] }]}>
          <Svg width={52} height={52} viewBox="0 0 52 52">
            <Defs>
              <SvgGradient id="muharramSilver" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="50%" stopColor="#E2E8F0" />
                <Stop offset="100%" stopColor="#60A5FA" />
              </SvgGradient>
            </Defs>
            <Path
              d="M32 7 C20 8.5 12 18.8 13.8 30.8 C15.6 42.5 26.8 49.4 38 44.6 C29.8 45.6 22.5 39.6 21.5 31 C20.5 22.4 25.5 13.4 32 7 Z"
              fill="url(#muharramSilver)"
            />
            <Polygon points="36,14 38,20 44,22 38,24 36,30 34,24 28,22 34,20" fill="#FDE047" />
            <Circle cx="42" cy="12" r="1.8" fill="#FFFFFF" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 4. APP LAUNCH ANNIVERSARY: 3D Metallic 24K Gold Trophy & Royal Crown Milestone Crest ──
  if (id === 'anniversary') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }] }]}>
          <Svg width={52} height={60} viewBox="0 0 52 60">
            <Defs>
              <SvgGradient id="trophyGold3D" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFBEB" />
                <Stop offset="35%" stopColor="#FDE047" />
                <Stop offset="75%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#92400E" />
              </SvgGradient>
            </Defs>
            {/* Trophy Handles */}
            <Path d="M14 16 C6 16 6 29 15 30" fill="none" stroke="#FDE047" strokeWidth="2.6" />
            <Path d="M38 16 C46 16 46 29 37 30" fill="none" stroke="#F59E0B" strokeWidth="2.6" />
            {/* Trophy Cup */}
            <Path d="M13 12 L39 12 L36 30 C35 37 31 41 26 41 C21 41 17 37 16 30 Z" fill="url(#trophyGold3D)" />
            {/* Specular Cup Highlight */}
            <Path d="M18 15 L21 15 L20 31 C19 33 18 30 18 15 Z" fill="#FFFFFF" opacity="0.45" />
            {/* Stem & Pedestal */}
            <Rect x="23" y="40" width="6" height="9" fill="#D97706" />
            <Path d="M15 49 L37 49 L40 55 L12 55 Z" fill="url(#trophyGold3D)" />
            {/* Diamond Crown Sparkle Above */}
            <Polygon points="26,1 28,6 33,7.5 28,9 26,14 24,9 19,7.5 24,6" fill="#A855F7" />
            <Circle cx="26" cy="7.5" r="1.8" fill="#FFFFFF" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 5. CHRISTMAS: 3D Glossy Crimson & Gold Bauble Ornaments + Snowflake ──
  if (id === 'christmas') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ rotate: rotateA }] }]}>
          <Svg width={44} height={58} viewBox="0 0 44 58">
            <Defs>
              <RadialGradient id="xmasRed3D" cx="35%" cy="30%" r="65%">
                <Stop offset="0%" stopColor="#FCA5A5" />
                <Stop offset="35%" stopColor="#EF4444" />
                <Stop offset="85%" stopColor="#991B1B" />
                <Stop offset="100%" stopColor="#450A0A" />
              </RadialGradient>
            </Defs>
            <Line x1="22" y1="0" x2="22" y2="14" stroke="#FDE047" strokeWidth="1.3" />
            <Rect x="18" y="13" width="8" height="4.5" rx="1.5" fill="#FDE047" />
            <Circle cx="22" cy="31" r="14.5" fill="url(#xmasRed3D)" />
            <Path d="M14 24 C14.5 20.5 17.5 18.5 20.5 19" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
            <Polygon points="22,25 23.5,29.5 28,31 23.5,32.5 22,37 20.5,32.5 16,31 20.5,29.5" fill="#FDE047" opacity="0.9" />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.secondarySlot, { opacity: sparkleOp }]}>
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Line x1="12" y1="2" x2="12" y2="22" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
            <Line x1="2" y1="12" x2="22" y2="12" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
            <Line x1="5" y1="5" x2="19" y2="19" stroke="#38BDF8" strokeWidth="1.3" strokeLinecap="round" />
            <Line x1="19" y1="5" x2="5" y2="19" stroke="#38BDF8" strokeWidth="1.3" strokeLinecap="round" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 6. GREGORIAN NEW YEAR & CUSTOM: Ultra-Modern Real 3D Teardrop Glossy Metallic Balloons + 3D Faceted Gold Star ──
  const primaryBalloon = theme.accentGold || '#FDE047';
  const secondaryBalloon = theme.accentSecondary || '#38BDF8';

  return (
    <View pointerEvents="none" style={styles.container}>
      {/* Primary Real 3D Teardrop Metallic Gold Balloon */}
      <Animated.View
        style={[
          styles.primarySlot,
          { transform: [{ translateY: translateYA }, { rotate: rotateA }] },
        ]}
      >
        <Svg width={44} height={64} viewBox="0 0 44 64">
          <Defs>
            <RadialGradient id="realBalloonGold" cx="32%" cy="24%" r="72%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="22%" stopColor="#FEF08A" />
              <Stop offset="58%" stopColor={primaryBalloon} />
              <Stop offset="88%" stopColor="#B45309" />
              <Stop offset="100%" stopColor="#78350F" />
            </RadialGradient>
          </Defs>
          {/* Realistic S-Curved Metallic Ribbon String */}
          <Path
            d="M22 40 C18 46 25 51 20 57 C18 60 21 62 23 64"
            fill="none"
            stroke="#FEF08A"
            strokeWidth="1.25"
            strokeOpacity="0.82"
          />
          {/* Realistic Pinched Neck & Collar */}
          <Path d="M19.5 39.5 L24.5 39.5 L23 36.5 L21 36.5 Z" fill="#D97706" />
          <Rect x="20.2" y="36.2" width="3.6" height="1.4" rx="0.7" fill="#FEF08A" />
          {/* Authentic Teardrop / Ovoid 3D Balloon Silhouette */}
          <Path
            d="M22 4 C31.5 4 37.5 11.5 37.5 20.5 C37.5 29.8 30.2 35.8 22 36.8 C13.8 35.8 6.5 29.8 6.5 20.5 C6.5 11.5 12.5 4 22 4 Z"
            fill="url(#realBalloonGold)"
          />
          {/* Curved Glossy Window Reflection Specular Highlight */}
          <Path
            d="M13 13 C13.5 9.2 16.5 6.8 20 6.8"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.92"
          />
          <Circle cx="12.5" cy="17.2" r="1.5" fill="#FFFFFF" opacity="0.82" />
          {/* Subtle Rim Bounce Light on Bottom-Right */}
          <Path
            d="M33.5 23 C33 27 30.5 30.5 27.5 32"
            fill="none"
            stroke="#FEF08A"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.5"
          />
        </Svg>
      </Animated.View>

      {/* Secondary Real 3D Teardrop Electric Sky-Blue Balloon */}
      <Animated.View
        style={[
          styles.secondarySlot,
          { transform: [{ translateY: translateYB }, { rotate: rotateB }] },
        ]}
      >
        <Svg width={36} height={54} viewBox="0 0 36 54">
          <Defs>
            <RadialGradient id="realBalloonSky" cx="32%" cy="24%" r="72%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="24%" stopColor="#BAE6FD" />
              <Stop offset="60%" stopColor={secondaryBalloon} />
              <Stop offset="90%" stopColor="#0369A1" />
              <Stop offset="100%" stopColor="#0C4A6E" />
            </RadialGradient>
          </Defs>
          <Path
            d="M18 33 C21 38 15 43 19 48 C20 50 18 52 17 54"
            fill="none"
            stroke="#E0F2FE"
            strokeWidth="1.1"
            strokeOpacity="0.72"
          />
          <Path d="M16 32.5 L20 32.5 L18.8 30 L17.2 30 Z" fill="#0284C7" />
          <Path
            d="M18 3.5 C25.8 3.5 30.8 9.8 30.8 17 C30.8 24.6 24.8 29.4 18 30.2 C11.2 29.4 5.2 24.6 5.2 17 C5.2 9.8 10.2 3.5 18 3.5 Z"
            fill="url(#realBalloonSky)"
          />
          <Path
            d="M10.8 11 C11.2 8 13.5 6 16.2 6"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity="0.92"
          />
          <Circle cx="10.4" cy="14.4" r="1.2" fill="#FFFFFF" opacity="0.82" />
        </Svg>
      </Animated.View>

      {/* Real 3D Faceted Beveled Gold Star Floating Beside Balloons */}
      <Animated.View style={[styles.sparkleSlot, { opacity: sparkleOp }]}>
        <Svg width={22} height={22} viewBox="0 0 24 24">
          <Polygon points="12,12 12,2 14.8,8.8" fill="#FEF08A" />
          <Polygon points="12,12 14.8,8.8 22,9.2" fill="#D97706" />
          <Polygon points="12,12 22,9.2 16.4,14" fill="#FEF08A" />
          <Polygon points="12,12 16.4,14 18.2,21" fill="#D97706" />
          <Polygon points="12,12 18.2,21 12,17.2" fill="#FEF08A" />
          <Polygon points="12,12 12,17.2 5.8,21" fill="#D97706" />
          <Polygon points="12,12 5.8,21 7.6,14" fill="#FEF08A" />
          <Polygon points="12,12 7.6,14 2,9.2" fill="#D97706" />
          <Polygon points="12,12 2,9.2 9.2,8.8" fill="#FEF08A" />
          <Polygon points="12,12 9.2,8.8 12,2" fill="#D97706" />
          <Circle cx="11.2" cy="11.2" r="1.4" fill="#FFFFFF" opacity="0.9" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 4,
    right: 118,
    width: 78,
    height: 66,
    zIndex: 2,
    opacity: 0.94,
  },
  primarySlot: {
    position: 'absolute',
    right: 18,
    top: 0,
  },
  secondarySlot: {
    position: 'absolute',
    right: 0,
    top: 10,
  },
  sparkleSlot: {
    position: 'absolute',
    left: 0,
    top: 6,
  },
});
