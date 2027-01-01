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
 * Ultra-Modern Celebration-Specific 3D Luxury Artwork for the Dashboard Balance Card:
 * - Ramadan Kareem: Twin Hanging 3D Illuminated Moroccan Filigree Lanterns (Fanous) + 3D Gold Crescent & Rub el Hizb Star
 * - Eid al-Fitr / Eid al-Adha: 3D Grand Royal Mosque Dome + Twin Minarets + Glowing Warm Arch + Large Radiant Crescent
 * - Islamic New Year (Muharram): 3D Sculpted Liquid-Silver Crescent + Celestial 8-Point Islamic Star Constellation
 * - App Launch Anniversary: 3D Sculpted 24K Gold Trophy + Floating Royal Crown + Diamond-Violet Sparkles
 * - Christmas: Twin 3D Glossy Crimson & Gold Bauble Ornaments + Crystal Snowflake
 * - Gregorian New Year & Custom: Real 3D Teardrop Glossy Metallic Balloons + 3D Faceted Gold Star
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
      sparkleOp.setValue(0.92);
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
        Animated.delay(480),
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
          toValue: 0.36,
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
  const rotateA = floatA.interpolate({ inputRange: [0, 1], outputRange: ['-4.5deg', '4.5deg'] });
  const translateYB = floatB.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const rotateB = floatB.interpolate({ inputRange: [0, 1], outputRange: ['4deg', '-3.5deg'] });

  // ── 1. RAMADAN KAREEM: Twin Hanging 3D Moroccan Filigree Lanterns (Fanous) + 3D Gold Crescent ──
  if (id === 'ramadan') {
    return (
      <View pointerEvents="none" style={styles.container}>
        {/* Primary Tall 3D Moroccan Fanous Lantern */}
        <Animated.View style={[styles.primarySlot, { transform: [{ rotate: rotateA }] }]}>
          <Svg width={42} height={66} viewBox="0 0 44 68">
            <Defs>
              <SvgGradient id="ramFiligreeGold" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFBEB" />
                <Stop offset="35%" stopColor="#FDE047" />
                <Stop offset="75%" stopColor="#D97706" />
                <Stop offset="100%" stopColor="#78350F" />
              </SvgGradient>
              <RadialGradient id="ramGlassGlow" cx="50%" cy="50%" r="52%">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="38%" stopColor="#FEF08A" />
                <Stop offset="78%" stopColor="#F59E0B" stopOpacity="0.85" />
                <Stop offset="100%" stopColor="#10B981" stopOpacity="0.25" />
              </RadialGradient>
            </Defs>
            {/* Hanging Gold Chain & Top Ring */}
            <Line x1="22" y1="0" x2="22" y2="10" stroke="#FDE047" strokeWidth="1.4" />
            <Circle cx="22" cy="11.5" r="2.6" fill="none" stroke="url(#ramFiligreeGold)" strokeWidth="1.5" />
            {/* Pointed Moorish Dome & Finial */}
            <Path d="M22 13 L25 17 C29 18 32 20 33 23 L11 23 C12 20 15 18 19 17 Z" fill="url(#ramFiligreeGold)" />
            {/* Lantern Body with Warm Candlelight & Arch Window */}
            <Path d="M11 23 L33 23 L29.5 47 L14.5 47 Z" fill="#041036" stroke="url(#ramFiligreeGold)" strokeWidth="1.6" />
            <Path d="M15 26 C15 24 29 24 29 26 L27 44 L17 44 Z" fill="url(#ramGlassGlow)" />
            {/* Filigree Lattice Crossbars */}
            <Line x1="22" y1="23" x2="22" y2="47" stroke="#D97706" strokeWidth="1.1" />
            <Path d="M16 33 Q22 28 28 33" fill="none" stroke="#B45309" strokeWidth="0.9" />
            {/* Sculpted Base & Silk Tassel */}
            <Path d="M13 47 L31 47 L26 53 L18 53 Z" fill="url(#ramFiligreeGold)" />
            <Line x1="22" y1="53" x2="22" y2="62" stroke="#FDE047" strokeWidth="1.4" />
            <Polygon points="20,62 24,62 22,67" fill="#10B981" />
          </Svg>
        </Animated.View>

        {/* Secondary Smaller Hanging Lantern + Glowing Crescent */}
        <Animated.View style={[styles.secondarySlot, { transform: [{ rotate: rotateB }] }]}>
          <Svg width={32} height={50} viewBox="0 0 34 52">
            <Line x1="17" y1="0" x2="17" y2="9" stroke="#FDE047" strokeWidth="1.1" />
            <Path d="M10 17 C10 12 24 12 24 17 Z" fill="#F5B82E" />
            <Path d="M9.5 17 L24.5 17 L22 35 L12 35 Z" fill="#041036" stroke="#FDE047" strokeWidth="1.3" />
            <Circle cx="17" cy="26" r="5.5" fill="#FEF08A" opacity="0.92" />
            <Path d="M11 35 L23 35 L19.5 39 L14.5 39 Z" fill="#D97706" />
            <Line x1="17" y1="39" x2="17" y2="46" stroke="#34D399" strokeWidth="1.2" />
          </Svg>
        </Animated.View>

        {/* Glowing Crescent & 8-Point Emerald Star */}
        <Animated.View style={[styles.sparkleSlot, { opacity: sparkleOp, transform: [{ translateY: translateYA }] }]}>
          <Svg width={26} height={26} viewBox="0 0 32 32">
            <Path
              d="M20 4 C12.5 4.8 7.5 11.4 8.6 18.8 C9.7 26 16.6 30.2 23.5 27.2 C18.4 27.8 14 24.1 13.4 18.9 C12.8 13.6 15.9 8.1 20 4 Z"
              fill="#FDE047"
            />
            <Polygon points="23,8 24.4,11.2 27.8,12 24.8,14 25.4,17.4 22.8,15.2 20,16.8 21,13.6 18.6,11.4 21.8,11.2" fill="#34D399" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 2. EID AL-FITR & EID AL-ADHA: 3D Grand Royal Mosque Dome + Twin Minarets + Radiant Crescent ──
  if (id === 'eid_fitr' || id === 'eid_adha') {
    const jewel = id === 'eid_fitr' ? '#2DD4BF' : '#FB7185';
    const jewelLight = id === 'eid_fitr' ? '#99F6E4' : '#FECDD3';
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.mosqueSlot, { transform: [{ translateY: translateYA }] }]}>
          <Svg width={72} height={64} viewBox="0 0 76 66">
            <Defs>
              <SvgGradient id="eidGrandGold" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFBEB" />
                <Stop offset="35%" stopColor="#FDE047" />
                <Stop offset="75%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#92400E" />
              </SvgGradient>
              <RadialGradient id="eidMoonAura" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#FEF08A" stopOpacity="0.65" />
                <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            {/* Soft Moon Halo Behind Dome */}
            <Circle cx="38" cy="18" r="17" fill="url(#eidMoonAura)" />
            {/* Radiant 3D Crescent Moon */}
            <Path
              d="M44 4 C36.5 4.8 31.8 10.6 32.8 17.6 C33.8 24.4 40.4 28.2 47 25.4 C42.2 26 38 22.4 37.4 17.6 C36.8 12.8 39.8 7.6 44 4 Z"
              fill="url(#eidGrandGold)"
            />
            {/* 8-Point Eid Star */}
            <Polygon points="53,8 54.4,11.6 58,13 54.4,14.4 53,18 51.6,14.4 48,13 51.6,11.6" fill={jewelLight} />

            {/* Left Minaret */}
            <Rect x="9" y="34" width="6" height="24" rx="1.5" fill="#0B1E4F" stroke={jewel} strokeWidth="1" />
            <Polygon points="12,26 8,34 16,34" fill="url(#eidGrandGold)" />
            <Circle cx="12" cy="24.5" r="1.4" fill="#FEF08A" />

            {/* Right Minaret */}
            <Rect x="61" y="34" width="6" height="24" rx="1.5" fill="#0B1E4F" stroke={jewel} strokeWidth="1" />
            <Polygon points="64,26 60,34 68,34" fill="url(#eidGrandGold)" />
            <Circle cx="64" cy="24.5" r="1.4" fill="#FEF08A" />

            {/* Main Sculpted Onion Dome */}
            <Line x1="38" y1="22" x2="38" y2="27" stroke="#FEF08A" strokeWidth="1.6" />
            <Circle cx="38" cy="21" r="1.6" fill="#FEF08A" />
            <Path
              d="M20 48 C19 36 27 30 38 26 C49 30 57 36 56 48 Z"
              fill="url(#eidGrandGold)"
            />
            {/* Specular Dome Highlight */}
            <Path
              d="M27 44 C27.5 36 31.5 31.5 36 29.5"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.55"
            />
            {/* Warm Illuminated Mosque Archway */}
            <Path d="M32 58 L32 48 Q38 42 44 48 L44 58 Z" fill={jewel} opacity="0.9" />
            <Path d="M34.5 58 L34.5 49.5 Q38 45.5 41.5 49.5 L41.5 58 Z" fill="#FEF08A" />
            {/* Royal Base Plinth */}
            <Rect x="6" y="56" width="64" height="5.5" rx="2.5" fill="#041036" stroke="#FDE047" strokeWidth="1.1" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 3. ISLAMIC NEW YEAR (MUHARRAM): Celestial Liquid-Silver Crescent + 8-Point Rub el Hizb Star ──
  if (id === 'muharram') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }, { rotate: rotateA }] }]}>
          <Svg width={56} height={58} viewBox="0 0 58 58">
            <Defs>
              <SvgGradient id="muharramLiquidSilver" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="42%" stopColor="#E2E8F0" />
                <Stop offset="78%" stopColor="#60A5FA" />
                <Stop offset="100%" stopColor="#1E3A8A" />
              </SvgGradient>
              <RadialGradient id="muhHalo" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#93C5FD" stopOpacity="0.45" />
                <Stop offset="100%" stopColor="#1E3A8A" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="28" cy="29" r="24" fill="url(#muhHalo)" />
            <Path
              d="M35 7 C21.5 8.5 12.5 19.5 14.5 32.5 C16.5 45.2 28.5 52.8 41 47.4 C32 48.6 24 42.2 22.8 32.8 C21.6 23.4 27.2 13.8 35 7 Z"
              fill="url(#muharramLiquidSilver)"
            />
            {/* 8-Point Islamic Star (Two Overlapping Rotated Squares) */}
            <Rect x="34" y="16" width="10" height="10" fill="#FDE047" opacity="0.92" />
            <G rotation="45" origin="39, 21">
              <Rect x="34" y="16" width="10" height="10" fill="#FEF08A" opacity="0.92" />
            </G>
            <Circle cx="39" cy="21" r="2" fill="#FFFFFF" />
            <Circle cx="48" cy="11" r="1.6" fill="#FFFFFF" />
            <Circle cx="46" cy="34" r="1.4" fill="#93C5FD" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 4. APP LAUNCH ANNIVERSARY: 3D Metallic 24K Gold Trophy + Floating Royal Crown ──
  if (id === 'anniversary') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }] }]}>
          <Svg width={56} height={64} viewBox="0 0 56 64">
            <Defs>
              <SvgGradient id="annTrophyGold" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FFFBEB" />
                <Stop offset="32%" stopColor="#FDE047" />
                <Stop offset="72%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#92400E" />
              </SvgGradient>
            </Defs>
            {/* Floating Royal Crown Above Trophy */}
            <Path
              d="M21 11 L20 4.5 L24.5 7.5 L28 3 L31.5 7.5 L36 4.5 L35 11 Z"
              fill="#FDE047"
              stroke="#B45309"
              strokeWidth="0.7"
            />
            <Circle cx="28" cy="3" r="1.3" fill="#A855F7" />
            {/* Trophy Handles */}
            <Path d="M15 20 C6 20 6 33 16 34" fill="none" stroke="#FDE047" strokeWidth="2.8" />
            <Path d="M41 20 C50 20 50 33 40 34" fill="none" stroke="#F59E0B" strokeWidth="2.8" />
            {/* Sculpted 3D Trophy Cup */}
            <Path d="M14 15 L42 15 L39 34 C38 41 33.5 45 28 45 C22.5 45 18 41 17 34 Z" fill="url(#annTrophyGold)" />
            <Path d="M19 18 L22.5 18 L21.5 34 C20.5 36.5 19 33 19 18 Z" fill="#FFFFFF" opacity="0.52" />
            {/* Stem & Pedestal */}
            <Rect x="25" y="44" width="6" height="9" fill="#D97706" />
            <Path d="M16 53 L40 53 L43 59 L13 59 Z" fill="url(#annTrophyGold)" />
            <Polygon points="48,10 49.5,14 53.5,15.5 49.5,17 48,21 46.5,17 42.5,15.5 46.5,14" fill="#38BDF8" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 5. CHRISTMAS: Twin 3D Glossy Crimson & Gold Bauble Ornaments + Crystal Snowflake ──
  if (id === 'christmas') {
    return (
      <View pointerEvents="none" style={styles.container}>
        <Animated.View style={[styles.primarySlot, { transform: [{ rotate: rotateA }] }]}>
          <Svg width={44} height={60} viewBox="0 0 44 60">
            <Defs>
              <RadialGradient id="xmasCrimson3D" cx="34%" cy="28%" r="68%">
                <Stop offset="0%" stopColor="#FECACA" />
                <Stop offset="32%" stopColor="#EF4444" />
                <Stop offset="82%" stopColor="#991B1B" />
                <Stop offset="100%" stopColor="#450A0A" />
              </RadialGradient>
            </Defs>
            <Line x1="22" y1="0" x2="22" y2="14" stroke="#FDE047" strokeWidth="1.3" />
            <Rect x="18" y="13" width="8" height="4.8" rx="1.5" fill="#FDE047" />
            <Circle cx="22" cy="32" r="15" fill="url(#xmasCrimson3D)" />
            <Path d="M14 25 C14.5 21 17.5 19 20.5 19.5" fill="none" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" opacity="0.88" />
            <Polygon points="22,26 23.6,30.4 28,32 23.6,33.6 22,38 20.4,33.6 16,32 20.4,30.4" fill="#FEF08A" opacity="0.92" />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.secondarySlot, { transform: [{ rotate: rotateB }] }]}>
          <Svg width={32} height={46} viewBox="0 0 34 48">
            <Defs>
              <RadialGradient id="xmasPineGold3D" cx="34%" cy="28%" r="68%">
                <Stop offset="0%" stopColor="#BBF7D0" />
                <Stop offset="35%" stopColor="#22C55E" />
                <Stop offset="85%" stopColor="#166534" />
                <Stop offset="100%" stopColor="#052E16" />
              </RadialGradient>
            </Defs>
            <Line x1="17" y1="0" x2="17" y2="12" stroke="#FDE047" strokeWidth="1.1" />
            <Rect x="14" y="11" width="6" height="3.5" rx="1" fill="#FDE047" />
            <Circle cx="17" cy="25" r="11" fill="url(#xmasPineGold3D)" />
            <Path d="M11 20 C11.4 17.5 13.5 16 15.8 16.4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 5b. NIGERIA INDEPENDENCE DAY: Waving 3D Metallic Nigerian Flag + Glossy Green & Pearl-White Balloons ──
  if (id === 'independence') {
    return (
      <View pointerEvents="none" style={styles.container}>
        {/* Waving 3D Silk Nigerian Flag on 24K Gold Flagpole */}
        <Animated.View style={[styles.primarySlot, { transform: [{ translateY: translateYA }, { rotate: rotateA }] }]}>
          <Svg width={52} height={64} viewBox="0 0 54 66">
            <Defs>
              <SvgGradient id="ngFlagPole" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor="#FEF08A" />
                <Stop offset="50%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#92400E" />
              </SvgGradient>
              <SvgGradient id="ngGreenSilk" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#22C55E" />
                <Stop offset="55%" stopColor="#008751" />
                <Stop offset="100%" stopColor="#064E3B" />
              </SvgGradient>
              <SvgGradient id="ngWhiteSilk" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="70%" stopColor="#F1F5F9" />
                <Stop offset="100%" stopColor="#CBD5E1" />
              </SvgGradient>
            </Defs>
            {/* 24K Gold Flagpole & Finial */}
            <Rect x="7" y="9" width="3" height="54" rx="1.5" fill="url(#ngFlagPole)" />
            <Circle cx="8.5" cy="7.5" r="3" fill="#FDE047" />
            <Circle cx="7.8" cy="6.8" r="1" fill="#FFFFFF" opacity="0.9" />
            {/* Left Green Panel (Waving Curve) */}
            <Path d="M10 12 Q16 9.5 22 12 L22 36 Q16 33.5 10 36 Z" fill="url(#ngGreenSilk)" />
            {/* Center Pearl-White Panel */}
            <Path d="M22 12 Q28 14.5 34 12 L34 36 Q28 38.5 22 36 Z" fill="url(#ngWhiteSilk)" />
            {/* Right Green Panel */}
            <Path d="M34 12 Q40 9.5 46 12 L46 36 Q40 33.5 34 36 Z" fill="url(#ngGreenSilk)" />
            {/* Subtle Specular Silk Sheen across Flag */}
            <Path d="M12 15 Q28 13 44 15" fill="none" stroke="#FFFFFF" strokeWidth="1.3" opacity="0.45" />
          </Svg>
        </Animated.View>

        {/* Glossy 3D Nigerian Emerald-Green Balloon Floating Beside Flag */}
        <Animated.View style={[styles.secondarySlot, { transform: [{ translateY: translateYB }, { rotate: rotateB }] }]}>
          <Svg width={36} height={54} viewBox="0 0 36 54">
            <Defs>
              <RadialGradient id="ngBalloonGreen3D" cx="32%" cy="24%" r="72%">
                <Stop offset="0%" stopColor="#DCFCE7" />
                <Stop offset="26%" stopColor="#22C55E" />
                <Stop offset="70%" stopColor="#008751" />
                <Stop offset="100%" stopColor="#064E3B" />
              </RadialGradient>
            </Defs>
            <Path d="M18 33 C21 38 15 43 19 48 C20 50 18 52 17 54" fill="none" stroke="#FDE047" strokeWidth="1.15" strokeOpacity="0.85" />
            <Path d="M16 32.5 L20 32.5 L18.8 30 L17.2 30 Z" fill="#008751" />
            <Path d="M18 3.5 C25.8 3.5 30.8 9.8 30.8 17 C30.8 24.6 24.8 29.4 18 30.2 C11.2 29.4 5.2 24.6 5.2 17 C5.2 9.8 10.2 3.5 18 3.5 Z" fill="url(#ngBalloonGreen3D)" />
            <Path d="M10.8 11 C11.2 8 13.5 6 16.2 6" fill="none" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" opacity="0.92" />
            <Circle cx="10.4" cy="14.4" r="1.2" fill="#FFFFFF" opacity="0.82" />
          </Svg>
        </Animated.View>

        {/* Twinkling 24K Gold Star */}
        <Animated.View style={[styles.sparkleSlot, { opacity: sparkleOp }]}>
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Polygon points="12,2 14.8,9 22,9.5 16.5,14.2 18.2,21.5 12,17.5 5.8,21.5 7.5,14.2 2,9.5 9.2,9" fill="#FDE047" />
          </Svg>
        </Animated.View>
      </View>
    );
  }

  // ── 6. GREGORIAN NEW YEAR & CUSTOM: Ultra-Modern Real 3D Teardrop Glossy Metallic Balloons + 3D Faceted Star ──
  const primaryBalloon = theme.accentGold || '#FDE047';
  const secondaryBalloon = theme.accentSecondary || '#38BDF8';

  return (
    <View pointerEvents="none" style={styles.container}>
      <Animated.View
        style={[
          styles.primarySlot,
          { transform: [{ translateY: translateYA }, { rotate: rotateA }] },
        ]}
      >
        <Svg width={44} height={64} viewBox="0 0 44 64">
          <Defs>
            <RadialGradient id="realBalloonGold2" cx="32%" cy="24%" r="72%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="22%" stopColor="#FEF08A" />
              <Stop offset="58%" stopColor={primaryBalloon} />
              <Stop offset="88%" stopColor="#B45309" />
              <Stop offset="100%" stopColor="#78350F" />
            </RadialGradient>
          </Defs>
          <Path
            d="M22 40 C18 46 25 51 20 57 C18 60 21 62 23 64"
            fill="none"
            stroke="#FEF08A"
            strokeWidth="1.25"
            strokeOpacity="0.82"
          />
          <Path d="M19.5 39.5 L24.5 39.5 L23 36.5 L21 36.5 Z" fill="#D97706" />
          <Rect x="20.2" y="36.2" width="3.6" height="1.4" rx="0.7" fill="#FEF08A" />
          <Path
            d="M22 4 C31.5 4 37.5 11.5 37.5 20.5 C37.5 29.8 30.2 35.8 22 36.8 C13.8 35.8 6.5 29.8 6.5 20.5 C6.5 11.5 12.5 4 22 4 Z"
            fill="url(#realBalloonGold2)"
          />
          <Path
            d="M13 13 C13.5 9.2 16.5 6.8 20 6.8"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.92"
          />
          <Circle cx="12.5" cy="17.2" r="1.5" fill="#FFFFFF" opacity="0.82" />
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.secondarySlot,
          { transform: [{ translateY: translateYB }, { rotate: rotateB }] },
        ]}
      >
        <Svg width={36} height={54} viewBox="0 0 36 54">
          <Defs>
            <RadialGradient id="realBalloonSky2" cx="32%" cy="24%" r="72%">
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
            fill="url(#realBalloonSky2)"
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
    right: 116,
    width: 82,
    height: 68,
    zIndex: 2,
    opacity: 0.95,
  },
  mosqueSlot: {
    position: 'absolute',
    right: 4,
    top: 0,
  },
  primarySlot: {
    position: 'absolute',
    right: 20,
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
