import React, { useEffect } from 'react';
import { View, Text, Image, StyleSheet, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Svg, {
  Path,
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Stop,
  Ellipse,
  G,
  Circle,
} from 'react-native-svg';
import Animated, {
  SharedValue,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withDelay,
  withSpring,
  interpolate,
  Easing,
} from 'react-native-reanimated';

const { width: SW } = Dimensions.get('window');

const FALLBACK_LOGO = require('../assets/images/logo.png');
const MASCOT_MALE_IMG = require('../assets/images/splash_mascot_2027.png');
const MASCOT_FEMALE_IMG = require('../assets/images/splash_mascot_female_2027.png');
const WORLD_MAP_BG = require('../assets/images/splash_world_map_bg.png');

const PHONE_TILES: { icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { icon: 'call', label: 'Airtime' },
  { icon: 'wifi', label: 'Data' },
  { icon: 'tv-outline', label: 'TV' },
  { icon: 'school', label: 'Education\nPIN' },
  { icon: 'sync', label: 'Airtime\nto Cash' },
  { icon: 'grid', label: 'More\nServices' },
];

export function TopLeftSilkRibbon({ dark = false }: { dark?: boolean }) {
  const w = Math.min(SW * 0.62, 240);
  const h = Math.round(w * 0.58);
  return (
    <View pointerEvents="none" style={[st.topLeftWrap, { width: w, height: h }]}>
      <Svg width="100%" height="100%" viewBox="0 0 240 140" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id="tlNavy" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={dark ? '#02081B' : '#030E30'} />
            <Stop offset="65%" stopColor={dark ? '#091E54' : '#0A215C'} />
            <Stop offset="100%" stopColor={dark ? '#112E78' : '#13317A'} />
          </SvgLinearGradient>
          <SvgLinearGradient id="tlGold" x1="0%" y1="100%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#92400E" />
            <Stop offset="35%" stopColor="#F5B82E" />
            <Stop offset="68%" stopColor="#FEF08A" />
            <Stop offset="100%" stopColor="#D97706" />
          </SvgLinearGradient>
          <SvgLinearGradient id="tlShadow" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={dark ? 'rgba(253,224,71,0.16)' : 'rgba(15,23,42,0.14)'} />
            <Stop offset="100%" stopColor="rgba(15,23,42,0)" />
          </SvgLinearGradient>
        </Defs>
        {/* Soft ribbon shadow */}
        <Path
          d="M 0,0 L 218,0 C 165,58 95,88 0,136 Z"
          fill="url(#tlShadow)"
        />
        {/* 24K Liquid Gold sweeping ribbon */}
        <Path
          d="M 0,0 L 204,0 C 152,50 82,78 0,120 Z"
          fill="url(#tlGold)"
        />
        {/* Royal Navy upper drape */}
        <Path
          d="M 0,0 L 176,0 C 126,44 64,66 0,104 Z"
          fill="url(#tlNavy)"
        />
        {/* Subtle gold hairline accent inside navy */}
        <Path
          d="M 0,94 C 58,60 116,40 162,0"
          stroke="rgba(254, 240, 138, 0.45)"
          strokeWidth="1.5"
          fill="none"
        />
      </Svg>
    </View>
  );
}

export function BottomSilkWave({ dark = false }: { dark?: boolean }) {
  return (
    <View pointerEvents="none" style={st.bottomWaveWrap}>
      <Svg width="100%" height="100%" viewBox="0 0 400 108" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id="bwNavy1" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={dark ? '#02081B' : '#030E30'} />
            <Stop offset="55%" stopColor="#081C4F" />
            <Stop offset="100%" stopColor="#041033" />
          </SvgLinearGradient>
          <SvgLinearGradient id="bwGold" x1="0%" y1="60%" x2="100%" y2="20%">
            <Stop offset="0%" stopColor="#92400E" />
            <Stop offset="25%" stopColor="#FEF08A" />
            <Stop offset="55%" stopColor="#F5B82E" />
            <Stop offset="85%" stopColor="#FDE047" />
            <Stop offset="100%" stopColor="#B45309" />
          </SvgLinearGradient>
          <SvgLinearGradient id="bwNavy2" x1="0%" y1="100%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#02091E" />
            <Stop offset="100%" stopColor="#0C2461" />
          </SvgLinearGradient>
        </Defs>
        {/* Back sweeping 24K Gold ribbon */}
        <Path
          d="M 0,68 C 95,46 190,82 290,54 C 342,39 376,22 400,6 L 400,108 L 0,108 Z"
          fill="url(#bwGold)"
        />
        {/* Left Royal Navy wave */}
        <Path
          d="M 0,24 C 78,26 146,72 246,84 C 318,92 365,68 400,48 L 400,108 L 0,108 Z"
          fill="url(#bwNavy1)"
        />
        {/* Front Liquid Gold luminous crest */}
        <Path
          d="M 0,94 C 66,58 148,58 240,78 C 316,94 366,64 400,26 L 400,52 C 358,86 300,100 226,90 C 142,78 72,76 0,106 Z"
          fill="url(#bwGold)"
        />
        {/* Deepest bottom-right Navy anchor */}
        <Path
          d="M 155,108 C 245,92 330,86 400,48 L 400,108 Z"
          fill="url(#bwNavy2)"
        />
      </Svg>
    </View>
  );
}

export function Edition2027Badge({ dark = false }: { dark?: boolean }) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, []);

  const badgeAnim = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 1.035]) }],
  }));

  return (
    <Animated.View style={[st.editionWrap, badgeAnim]}>
      <Svg width={78} height={58} viewBox="0 0 96 72">
        <Defs>
          <SvgLinearGradient id="edGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FEF08A" />
            <Stop offset="50%" stopColor="#F5B82E" />
            <Stop offset="100%" stopColor="#B45309" />
          </SvgLinearGradient>
        </Defs>
        {/* Royal Crown */}
        <Path
          d="M 38,16 L 41,7 L 48,13 L 55,7 L 58,16 Z"
          fill="url(#edGold)"
        />
        <Circle cx="41" cy="6.5" r="1.6" fill="#FDE047" />
        <Circle cx="48" cy="5.5" r="1.9" fill="#FEF08A" />
        <Circle cx="55" cy="6.5" r="1.6" fill="#FDE047" />

        {/* Left Laurel Wreath */}
        <Path
          d="M 27,60 C 12,50 11,29 24,18"
          stroke="url(#edGold)"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <Path d="M 19,25 C 12,23 11,17 17,17 C 19,20 19,22 19,25 Z" fill="url(#edGold)" />
        <Path d="M 15,35 C 8,33 8,27 14,27 C 16,30 16,32 15,35 Z" fill="url(#edGold)" />
        <Path d="M 16,46 C 9,46 10,39 15,39 C 17,42 17,44 16,46 Z" fill="url(#edGold)" />
        <Path d="M 22,55 C 15,57 16,50 21,49 C 23,51 23,53 22,55 Z" fill="url(#edGold)" />

        {/* Right Laurel Wreath */}
        <Path
          d="M 69,60 C 84,50 85,29 72,18"
          stroke="url(#edGold)"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <Path d="M 77,25 C 84,23 85,17 79,17 C 77,20 77,22 77,25 Z" fill="url(#edGold)" />
        <Path d="M 81,35 C 88,33 88,27 82,27 C 80,30 80,32 81,35 Z" fill="url(#edGold)" />
        <Path d="M 80,46 C 87,46 86,39 81,39 C 79,42 79,44 80,46 Z" fill="url(#edGold)" />
        <Path d="M 74,55 C 81,57 80,50 75,49 C 73,51 73,53 74,55 Z" fill="url(#edGold)" />
      </Svg>
      <View style={st.editionTextOverlay}>
        <Text style={[st.editionYear, { color: dark ? '#FEF08A' : '#061A4D' }]}>2027</Text>
        <Text style={[st.editionSub, { color: dark ? '#E2E8F0' : '#0B2466' }]}>EDITION</Text>
      </View>
    </Animated.View>
  );
}

export function Brand2027Header({
  adminLogo,
  dark = false,
  compact = false,
  squircle = false,
}: {
  adminLogo?: string | null;
  dark?: boolean;
  compact?: boolean;
  squircle?: boolean;
}) {
  const shimmerX = useSharedValue(-120);
  const crestScale = useSharedValue(0.86);

  useEffect(() => {
    crestScale.value = withSpring(1, { damping: 14, stiffness: 120 });
    shimmerX.value = withRepeat(
      withSequence(
        withDelay(700, withTiming(160, { duration: 1100, easing: Easing.inOut(Easing.cubic) })),
        withDelay(2800, withTiming(-120, { duration: 0 }))
      ),
      -1,
      false
    );
  }, []);

  const crestAnim = useAnimatedStyle(() => ({
    transform: [{ scale: crestScale.value }],
  }));

  const shimmerAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { rotate: '24deg' }],
  }));

  const crestSize = compact ? 64 : 88;
  const outerRadius = squircle ? Math.round(crestSize * 0.27) : crestSize / 2;
  const innerRadius = squircle ? Math.round((crestSize - 6) * 0.25) : (crestSize - 6) / 2;
  const wordSize = compact ? 22 : Math.min(28, SW * 0.072);

  return (
    <View style={st.brandHeader}>
      {/* Royal Navy & 24K Gold Crest (Squircle App Icon or Medallion) */}
      <Animated.View style={[st.crestShadow, { width: crestSize, height: crestSize, borderRadius: outerRadius }, crestAnim]}>
        <LinearGradient
          colors={['#FEF08A', '#F5B82E', '#92400E', '#FDE047']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[st.crestGoldRing, { borderRadius: outerRadius }]}
        >
          <LinearGradient
            colors={['#0A225C', '#041033', '#02091E']}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={[st.crestInner, { borderRadius: innerRadius }]}
          >
            {/* Top 3D curved glass gloss */}
            <LinearGradient
              colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              pointerEvents="none"
              style={[st.crestTopGloss, { borderTopLeftRadius: innerRadius, borderTopRightRadius: innerRadius }]}
            />
            <Image
              source={adminLogo ? { uri: adminLogo } : FALLBACK_LOGO}
              style={{ width: crestSize * 0.72, height: crestSize * 0.72 }}
              resizeMode="contain"
            />
            <Animated.View pointerEvents="none" style={[st.crestShimmer, shimmerAnim]} />
          </LinearGradient>
        </LinearGradient>
      </Animated.View>

      {/* ABU MAFHAL [SUB] Metallic Wordmark */}
      <View style={st.wordmarkRow}>
        <Text
          style={[
            st.wordmarkMain,
            {
              fontSize: wordSize,
              color: dark ? '#FFFFFF' : '#061A4D',
              textShadowColor: dark ? 'rgba(245,184,46,0.35)' : 'rgba(217,119,6,0.28)',
            },
          ]}
        >
          ABU MAFHAL
        </Text>

        <LinearGradient
          colors={['#FEF08A', '#F5B82E', '#B45309', '#FDE047']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={st.subOuterRim}
        >
          <LinearGradient
            colors={['#091F57', '#041033']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={st.subInnerBadge}
          >
            <Text style={[st.subBadgeTxt, { fontSize: compact ? 15 : Math.min(20, SW * 0.052) }]}>SUB</Text>
          </LinearGradient>
        </LinearGradient>
      </View>

      {/* Sweeping 24K Gold Swoosh Underline */}
      <View style={[st.swooshWrap, { width: compact ? 210 : Math.min(SW - 64, 290) }]}>
        <Svg width="100%" height={14} viewBox="0 0 290 14" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id="swooshG" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#B45309" />
              <Stop offset="25%" stopColor="#FEF08A" />
              <Stop offset="60%" stopColor="#F5B82E" />
              <Stop offset="100%" stopColor="#B45309" />
            </SvgLinearGradient>
          </Defs>
          <Path
            d="M 8,3 C 74,14 176,10 282,4 C 194,6 92,8 8,3 Z"
            fill="url(#swooshG)"
          />
          <Path
            d="M 16,6 C 88,13 180,10 270,5"
            stroke="#061A4D"
            strokeWidth="1.2"
            strokeOpacity={dark ? 0.35 : 0.65}
            fill="none"
          />
        </Svg>
      </View>

      {/* Tagline with Twin Gold Hairlines */}
      <View style={st.taglineRow}>
        <View style={st.goldHairline} />
        <Text style={[st.taglineTxt, { color: dark ? '#CBD5E1' : '#0A1E54' }]}>
          YOUR DIGITAL SERVICES HUB
        </Text>
        <View style={st.goldHairline} />
      </View>
    </View>
  );
}

export function MascotPhoneHero3D({
  adminLogo,
  dark = false,
  compact = false,
}: {
  adminLogo?: string | null;
  dark?: boolean;
  compact?: boolean;
}) {
  const mascotFloat = useSharedValue(0);
  const phoneFloat = useSharedValue(0);
  const ringPulse = useSharedValue(0);
  const phoneSheenX = useSharedValue(-160);
  const entryScale = useSharedValue(0.92);
  const entryOpacity = useSharedValue(0);

  useEffect(() => {
    entryOpacity.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
    entryScale.value = withSpring(1, { damping: 14, stiffness: 105 });

    mascotFloat.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    phoneFloat.value = withRepeat(
      withSequence(
        withTiming(4, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
        withTiming(-6, { duration: 2600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    ringPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    phoneSheenX.value = withRepeat(
      withSequence(
        withDelay(1100, withTiming(260, { duration: 1200, easing: Easing.inOut(Easing.cubic) })),
        withDelay(2700, withTiming(-160, { duration: 0 }))
      ),
      -1,
      false
    );
  }, []);

  const entryStyle = useAnimatedStyle(() => ({
    opacity: entryOpacity.value,
    transform: [{ scale: entryScale.value }],
  }));

  const mascotStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: mascotFloat.value },
      { scale: interpolate(mascotFloat.value, [-7, 2], [1.015, 0.995]) },
    ],
  }));

  const phoneStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { translateY: phoneFloat.value },
      { rotateY: '-14deg' },
      { rotateX: '4deg' },
      { rotateZ: '2deg' },
    ],
  }));

  const ringGlowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ringPulse.value, [0, 1], [0.78, 1]),
    transform: [{ scale: interpolate(ringPulse.value, [0, 1], [0.99, 1.02]) }],
  }));

  const phoneSheenStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: phoneSheenX.value }, { rotate: '22deg' }],
  }));

  const stageW = Math.min(SW - 16, compact ? 316 : 362);
  const stageH = compact ? 260 : 304;
  const scaleFactor = stageW / 362;

  return (
    <Animated.View style={[st.heroStage, { width: stageW, height: stageH }, entryStyle]}>
      {/* Dotted World Map Subtle Backdrop */}
      <Image
        source={WORLD_MAP_BG}
        style={[st.worldMapBg, { opacity: dark ? 0.14 : 0.13 }]}
        resizeMode="contain"
      />

      {/* BACK HALF of Glowing 3D Golden Orbital Light Ring */}
      <Animated.View pointerEvents="none" style={[st.orbitalLayerBack, ringGlowStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 360 150">
          <Defs>
            <SvgLinearGradient id="orbBack" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F5B82E" stopOpacity="0.85" />
              <Stop offset="50%" stopColor="#FEF08A" stopOpacity="0.95" />
              <Stop offset="100%" stopColor="#D97706" stopOpacity="0.85" />
            </SvgLinearGradient>
          </Defs>
          <G transform="rotate(-10 180 75)">
            {/* Soft outer golden bloom */}
            <Path
              d="M 22,78 A 158,42 0 0,1 338,78"
              stroke="#F5B82E"
              strokeWidth="12"
              strokeOpacity="0.22"
              fill="none"
              strokeLinecap="round"
            />
            <Path
              d="M 22,78 A 158,42 0 0,1 338,78"
              stroke="url(#orbBack)"
              strokeWidth="4.5"
              fill="none"
              strokeLinecap="round"
            />
          </G>
        </Svg>
      </Animated.View>

      {/* MAIN DUO: MASCOT (LEFT) + 3D TILTED SMARTPHONE (RIGHT) */}
      <View style={st.duoRow}>
        {/* Official ABU MAFHAL Mascot */}
        <Animated.View
          style={[
            st.mascotWrap,
            {
              width: Math.round(166 * scaleFactor),
              height: Math.round(256 * scaleFactor),
            },
            mascotStyle,
          ]}
        >
          <Image source={MASCOT_MALE_IMG} style={st.mascotImg} resizeMode="contain" />
        </Animated.View>

        {/* 3D Tilted Luxury Royal Navy Smartphone Mockup */}
        <Animated.View
          style={[
            st.phone3DWrap,
            {
              width: Math.round(168 * scaleFactor),
              height: Math.round(258 * scaleFactor),
            },
            phoneStyle,
          ]}
        >
          {/* Metallic Silver Outer Bezel */}
          <LinearGradient
            colors={['#F8FAFC', '#94A3B8', '#E2E8F0', '#475569']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={st.phoneMetallicFrame}
          >
            {/* Dark Obsidian Screen Bezel */}
            <View style={st.phoneBlackBezel}>
              {/* Royal Navy Interactive Screen */}
              <LinearGradient
                colors={['#030D2B', '#081D54', '#041236']}
                start={{ x: 0.2, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={st.phoneScreen}
              >
                {/* Top-Right Liquid Gold Curve inside Phone Header */}
                <Svg
                  width="100%"
                  height={62}
                  viewBox="0 0 160 62"
                  style={st.phoneGoldWave}
                  preserveAspectRatio="none"
                >
                  <Defs>
                    <SvgLinearGradient id="phWave" x1="0%" y1="0%" x2="100%" y2="0%">
                      <Stop offset="0%" stopColor="#B45309" />
                      <Stop offset="55%" stopColor="#F5B82E" />
                      <Stop offset="100%" stopColor="#FEF08A" />
                    </SvgLinearGradient>
                  </Defs>
                  <Path
                    d="M 86,58 C 118,52 142,40 160,22 L 160,38 C 142,50 116,58 86,58 Z"
                    fill="url(#phWave)"
                  />
                </Svg>

                {/* Status Bar */}
                <View style={st.phoneStatusBar}>
                  <Text style={st.phoneTime}>9:41</Text>
                  <View style={st.phoneNotch} />
                  <View style={st.phoneStatusIcons}>
                    <Ionicons name="cellular" size={7.5} color="#E2E8F0" />
                    <Ionicons name="wifi" size={7.5} color="#E2E8F0" />
                    <Ionicons name="battery-full" size={9} color="#E2E8F0" />
                  </View>
                </View>

                {/* Mini Circular AM Crest on Phone */}
                <LinearGradient
                  colors={['#FEF08A', '#F5B82E', '#B45309']}
                  style={st.phoneLogoRing}
                >
                  <View style={st.phoneLogoInner}>
                    <Image
                      source={adminLogo ? { uri: adminLogo } : FALLBACK_LOGO}
                      style={st.phoneLogoImg}
                      resizeMode="contain"
                    />
                  </View>
                </LinearGradient>

                {/* 2x3 Glowing 24K Gold Service Grid */}
                <View style={st.tilesGrid}>
                  {PHONE_TILES.map((tile, idx) => (
                    <LinearGradient
                      key={idx}
                      colors={['rgba(24, 54, 128, 0.72)', 'rgba(8, 24, 68, 0.9)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={st.serviceTile}
                    >
                      <Ionicons name={tile.icon} size={Math.max(13, Math.round(15 * scaleFactor))} color="#FDE047" />
                      <Text
                        numberOfLines={2}
                        style={[st.tileLabel, { fontSize: Math.max(6.8, 7.6 * scaleFactor) }]}
                      >
                        {tile.label}
                      </Text>
                    </LinearGradient>
                  ))}
                </View>

                {/* Animated Specular Glass Sheen across Phone */}
                <Animated.View pointerEvents="none" style={[st.phoneSheen, phoneSheenStyle]} />
              </LinearGradient>
            </View>
          </LinearGradient>
        </Animated.View>
      </View>

      {/* FRONT HALF of Glowing 3D Golden Orbital Light Ring (wraps in front of mascot & phone!) */}
      <Animated.View pointerEvents="none" style={[st.orbitalLayerFront, ringGlowStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 360 150">
          <Defs>
            <SvgLinearGradient id="orbFront" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F5B82E" />
              <Stop offset="32%" stopColor="#FFFBEB" />
              <Stop offset="62%" stopColor="#FDE047" />
              <Stop offset="100%" stopColor="#F5B82E" />
            </SvgLinearGradient>
            <SvgRadialGradient id="orbSpark" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="45%" stopColor="#FDE047" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#F5B82E" stopOpacity="0" />
            </SvgRadialGradient>
          </Defs>
          <G transform="rotate(-10 180 75)">
            {/* Wide warm ambient gold glow */}
            <Path
              d="M 22,78 A 158,42 0 0,0 338,78"
              stroke="#F5B82E"
              strokeWidth="18"
              strokeOpacity="0.22"
              fill="none"
              strokeLinecap="round"
            />
            {/* Mid luminous gold beam */}
            <Path
              d="M 22,78 A 158,42 0 0,0 338,78"
              stroke="#FDE047"
              strokeWidth="8.5"
              strokeOpacity="0.62"
              fill="none"
              strokeLinecap="round"
            />
            {/* Crisp white-gold specular core */}
            <Path
              d="M 24,78 A 156,42 0 0,0 336,78"
              stroke="url(#orbFront)"
              strokeWidth="3.8"
              fill="none"
              strokeLinecap="round"
            />
            {/* Bright energy flare on lower-left curve */}
            <Ellipse cx="132" cy="117" rx="34" ry="8" fill="url(#orbSpark)" />
            <Ellipse cx="242" cy="114" rx="26" ry="6" fill="url(#orbSpark)" />
          </G>
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

export function DualMascotHero3D({
  dark = false,
  compact = false,
}: {
  dark?: boolean;
  compact?: boolean;
}) {
  const maleFloat = useSharedValue(0);
  const femaleFloat = useSharedValue(0);
  const ringPulse = useSharedValue(0);
  const entryScale = useSharedValue(0.92);
  const entryOpacity = useSharedValue(0);

  useEffect(() => {
    entryOpacity.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
    entryScale.value = withSpring(1, { damping: 14, stiffness: 105 });

    maleFloat.value = withRepeat(
      withSequence(
        withTiming(-6, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    femaleFloat.value = withDelay(
      360,
      withRepeat(
        withSequence(
          withTiming(-6, { duration: 2300, easing: Easing.inOut(Easing.sin) }),
          withTiming(2, { duration: 2300, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      )
    );

    ringPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, []);

  const entryStyle = useAnimatedStyle(() => ({
    opacity: entryOpacity.value,
    transform: [{ scale: entryScale.value }],
  }));

  const maleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: maleFloat.value }],
  }));

  const femaleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: femaleFloat.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ringPulse.value, [0, 1], [0.82, 1]),
    transform: [{ scale: interpolate(ringPulse.value, [0, 1], [0.99, 1.02]) }],
  }));

  const stageW = Math.min(SW - 12, compact ? 316 : 368);
  const stageH = compact ? 252 : 308;
  const sc = stageW / 368;

  return (
    <Animated.View style={[st.heroStage, { width: stageW, height: stageH }, entryStyle]}>
      {/* Dotted World Map Subtle Backdrop */}
      <Image
        source={WORLD_MAP_BG}
        style={[st.worldMapBg, { opacity: dark ? 0.14 : 0.15 }]}
        resizeMode="contain"
      />

      {/* Glowing 3D Golden Pedestal Ring at Mascots' Feet */}
      <Animated.View pointerEvents="none" style={[st.pedestalWrap, ringStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 340 60">
          <Defs>
            <SvgLinearGradient id="pedGold" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#D97706" />
              <Stop offset="30%" stopColor="#FEF08A" />
              <Stop offset="55%" stopColor="#F5B82E" />
              <Stop offset="80%" stopColor="#FEF08A" />
              <Stop offset="100%" stopColor="#B45309" />
            </SvgLinearGradient>
            <SvgRadialGradient id="pedFill" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FEF08A" stopOpacity={dark ? '0.22' : '0.32'} />
              <Stop offset="70%" stopColor="#F5B82E" stopOpacity="0.1" />
              <Stop offset="100%" stopColor="#F5B82E" stopOpacity="0" />
            </SvgRadialGradient>
            <SvgRadialGradient id="pedSpark" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="50%" stopColor="#FDE047" stopOpacity="0.8" />
              <Stop offset="100%" stopColor="#F5B82E" stopOpacity="0" />
            </SvgRadialGradient>
          </Defs>
          <Ellipse cx="170" cy="30" rx="148" ry="18" fill="url(#pedFill)" />
          <Ellipse cx="170" cy="30" rx="142" ry="16" stroke="#F5B82E" strokeWidth="8" strokeOpacity="0.22" fill="none" />
          <Ellipse cx="170" cy="30" rx="142" ry="16" stroke="url(#pedGold)" strokeWidth="2.8" fill="none" />
          <Ellipse cx="222" cy="45" rx="28" ry="5.5" fill="url(#pedSpark)" />
        </Svg>
      </Animated.View>

      {/* BACK HALF of Glowing 3D Golden Orbital Ring */}
      <Animated.View pointerEvents="none" style={[st.dualOrbitalBack, ringStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 360 140">
          <Defs>
            <SvgLinearGradient id="dOrbB" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F5B82E" stopOpacity="0.8" />
              <Stop offset="50%" stopColor="#FEF08A" stopOpacity="0.95" />
              <Stop offset="100%" stopColor="#D97706" stopOpacity="0.8" />
            </SvgLinearGradient>
          </Defs>
          <G transform="rotate(-7 180 70)">
            <Path d="M 22,72 A 158,38 0 0,1 338,72" stroke="#F5B82E" strokeWidth="11" strokeOpacity="0.2" fill="none" strokeLinecap="round" />
            <Path d="M 22,72 A 158,38 0 0,1 338,72" stroke="url(#dOrbB)" strokeWidth="4" fill="none" strokeLinecap="round" />
          </G>
        </Svg>
      </Animated.View>

      {/* MALE & FEMALE ABU MAFHAL MASCOTS SIDE BY SIDE */}
      <View style={st.dualMascotRow}>
        <Animated.View
          style={[
            st.dualMascotSlot,
            {
              width: Math.round(166 * sc),
              height: Math.round(256 * sc),
              marginRight: Math.round(-16 * sc),
            },
            maleStyle,
          ]}
        >
          <Image source={MASCOT_MALE_IMG} style={st.mascotImg} resizeMode="contain" />
        </Animated.View>

        <Animated.View
          style={[
            st.dualMascotSlot,
            {
              width: Math.round(164 * sc),
              height: Math.round(248 * sc),
              marginLeft: Math.round(-10 * sc),
            },
            femaleStyle,
          ]}
        >
          <Image source={MASCOT_FEMALE_IMG} style={st.mascotImg} resizeMode="contain" />
        </Animated.View>
      </View>

      {/* FRONT HALF of Glowing 3D Golden Orbital Ring wrapping around BOTH mascots */}
      <Animated.View pointerEvents="none" style={[st.dualOrbitalFront, ringStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 360 140">
          <Defs>
            <SvgLinearGradient id="dOrbF" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F5B82E" />
              <Stop offset="32%" stopColor="#FFFBEB" />
              <Stop offset="66%" stopColor="#FDE047" />
              <Stop offset="100%" stopColor="#F5B82E" />
            </SvgLinearGradient>
            <SvgRadialGradient id="dOrbSpark" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="45%" stopColor="#FDE047" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#F5B82E" stopOpacity="0" />
            </SvgRadialGradient>
          </Defs>
          <G transform="rotate(-7 180 70)">
            <Path d="M 22,72 A 158,38 0 0,0 338,72" stroke="#F5B82E" strokeWidth="18" strokeOpacity="0.22" fill="none" strokeLinecap="round" />
            <Path d="M 22,72 A 158,38 0 0,0 338,72" stroke="#FDE047" strokeWidth="8.5" strokeOpacity="0.62" fill="none" strokeLinecap="round" />
            <Path d="M 24,72 A 156,38 0 0,0 336,72" stroke="url(#dOrbF)" strokeWidth="3.8" fill="none" strokeLinecap="round" />
            <Ellipse cx="152" cy="109" rx="34" ry="7.5" fill="url(#dOrbSpark)" />
          </G>
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

export function StripedGoldProgressBar({
  progress,
}: {
  progress: SharedValue<number>;
}) {
  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.max(8, Math.min(100, progress.value * 100))}%`,
  }));

  return (
    <View style={st.barTrack}>
      <Animated.View style={[st.barFillWrap, fillStyle]}>
        <LinearGradient
          colors={['#B45309', '#F5B82E', '#FEF08A', '#F5B82E']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFillObject}
        />
        {/* Crisp diagonal luxury gold stripes */}
        <View style={st.stripesRow} pointerEvents="none">
          {Array.from({ length: 14 }).map((_, i) => (
            <View key={i} style={st.stripeSlant} />
          ))}
        </View>
        {/* Glowing tip flare */}
        <View style={st.barTipGlow} pointerEvents="none" />
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  topLeftWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 1,
  },
  bottomWaveWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 92,
    zIndex: 1,
  },
  editionWrap: {
    width: 78,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editionTextOverlay: {
    position: 'absolute',
    top: 19,
    alignItems: 'center',
  },
  editionYear: {
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    lineHeight: 15,
  },
  editionSub: {
    fontSize: 6.8,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 1,
  },
  brandHeader: {
    alignItems: 'center',
    zIndex: 5,
  },
  crestShadow: {
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 10,
    marginBottom: 8,
  },
  crestGoldRing: {
    width: '100%',
    height: '100%',
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crestInner: {
    width: '100%',
    height: '100%',
    backgroundColor: '#041033',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  crestShimmer: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.26)',
  },
  crestTopGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wordmarkMain: {
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 0.8,
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  subOuterRim: {
    borderRadius: 12,
    padding: 2,
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  subInnerBadge: {
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  subBadgeTxt: {
    fontWeight: '900',
    fontStyle: 'italic',
    color: '#FDE047',
    letterSpacing: 0.9,
  },
  swooshWrap: {
    height: 14,
    marginTop: 1,
  },
  taglineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
  },
  goldHairline: {
    width: 24,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: '#EAB308',
  },
  taglineTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
  heroStage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  worldMapBg: {
    position: 'absolute',
    width: '108%',
    height: '86%',
    top: '4%',
  },
  orbitalLayerBack: {
    position: 'absolute',
    bottom: 22,
    left: -10,
    right: -10,
    height: 146,
    zIndex: 1,
  },
  orbitalLayerFront: {
    position: 'absolute',
    bottom: 22,
    left: -10,
    right: -10,
    height: 146,
    zIndex: 12,
  },
  duoRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    width: '100%',
    zIndex: 6,
    paddingHorizontal: 6,
  },
  mascotWrap: {
    marginRight: -16,
    zIndex: 8,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  mascotImg: {
    width: '100%',
    height: '100%',
  },
  phone3DWrap: {
    zIndex: 7,
    marginBottom: 14,
    shadowColor: '#041033',
    shadowOffset: { width: 8, height: 18 },
    shadowOpacity: 0.34,
    shadowRadius: 20,
    elevation: 16,
  },
  phoneMetallicFrame: {
    flex: 1,
    borderRadius: 24,
    padding: 3.2,
  },
  phoneBlackBezel: {
    flex: 1,
    borderRadius: 21,
    backgroundColor: '#020617',
    padding: 3.5,
  },
  phoneScreen: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 10,
    overflow: 'hidden',
    alignItems: 'center',
  },
  phoneGoldWave: {
    position: 'absolute',
    top: 16,
    left: 0,
    right: 0,
  },
  phoneStatusBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  phoneTime: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  phoneNotch: {
    width: 34,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#020617',
  },
  phoneStatusIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
  },
  phoneLogoRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    padding: 1.5,
    marginBottom: 10,
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
  },
  phoneLogoInner: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#041033',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  phoneLogoImg: {
    width: 24,
    height: 24,
  },
  tilesGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6.5,
  },
  serviceTile: {
    width: '47.5%',
    aspectRatio: 1.06,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    gap: 3,
  },
  tileLabel: {
    color: '#F1F5F9',
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 9.5,
  },
  phoneSheen: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 44,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  pedestalWrap: {
    position: 'absolute',
    bottom: 2,
    left: 4,
    right: 4,
    height: 56,
    zIndex: 2,
  },
  dualOrbitalBack: {
    position: 'absolute',
    bottom: 42,
    left: -10,
    right: -10,
    height: 136,
    zIndex: 2,
  },
  dualOrbitalFront: {
    position: 'absolute',
    bottom: 42,
    left: -10,
    right: -10,
    height: 136,
    zIndex: 12,
  },
  dualMascotRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    width: '100%',
    paddingBottom: 14,
    zIndex: 6,
  },
  dualMascotSlot: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: Math.min(SW - 92, 246),
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(254, 240, 138, 0.55)',
    overflow: 'hidden',
    padding: 1,
  },
  barFillWrap: {
    height: '100%',
    borderRadius: 5,
    overflow: 'hidden',
    position: 'relative',
  },
  stripesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -10,
    right: -10,
    gap: 10,
  },
  stripeSlant: {
    width: 7,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.26)',
    transform: [{ rotate: '28deg' }],
  },
  barTipGlow: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderRadius: 6,
  },
});
