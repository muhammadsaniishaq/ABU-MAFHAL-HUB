import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Switch,
  TextInput,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
  Platform,
  StatusBar,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AnimationIntensity,
  BuiltInCelebrationId,
  CustomCelebration,
  DEFAULT_SEASONAL_CONFIG,
  SEASONAL_BRAND,
  SEASONAL_PRESETS,
  SeasonalEngineConfig,
  SeasonalThemePreset,
  VisualStyle,
  buildCustomPreset,
  fetchRemoteSeasonalConfig,
  formatISODate,
  gregorianToHijri,
  resolveSeasonalState,
  saveRemoteSeasonalConfig,
  triggerSeasonalFireworkShow,
} from '../../services/seasonalEngine';
import SeasonalOverlay from '../../components/SeasonalOverlay';
import SeasonalGarlandBar from '../../components/SeasonalGarlandBar';
import { safeLaunchPicker } from '../../services/systemPickerTracker';
import { uploadMediaFile } from '../../services/mediaUpload';

const BUILT_IN_IDS: BuiltInCelebrationId[] = [
  'ramadan',
  'eid_fitr',
  'eid_adha',
  'muharram',
  'new_year',
  'independence',
  'christmas',
  'anniversary',
];

const VISUAL_STYLES: { id: VisualStyle; label: string; icon: string }[] = [
  { id: 'islamic_lanterns', label: 'Crescent & Lanterns', icon: 'moon' },
  { id: 'fireworks_gold', label: 'Gold Fireworks', icon: 'sparkles' },
  { id: 'festive_lights', label: 'Glowing Lights', icon: 'star' },
  { id: 'royal_anniversary', label: 'Royal Gold Crest', icon: 'trophy' },
];

const ACCENT_SWATCHES = ['#F5B82E', '#FDE047', '#E2E8F0', '#38BDF8', '#34D399', '#F472B6'];

export default function AdminSeasonalCelebrationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [config, setConfig] = useState<SeasonalEngineConfig>(DEFAULT_SEASONAL_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingDecor, setUploadingDecor] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Preview selection state (lets admin preview any celebration even in Auto mode)
  const [previewSelectionId, setPreviewSelectionId] = useState<BuiltInCelebrationId | 'custom'>('ramadan');
  const [previewCustomId, setPreviewCustomId] = useState<string | undefined>(undefined);
  const [previewFireSignal, setPreviewFireSignal] = useState(0);
  const [previewTapPoint, setPreviewTapPoint] = useState<{ x: number; y: number; seq: number } | null>(null);

  // Per-celebration Date Override editor modal
  const [dateModalTarget, setDateModalTarget] = useState<BuiltInCelebrationId | null>(null);
  const [overrideStart, setOverrideStart] = useState('');
  const [overrideEnd, setOverrideEnd] = useState('');

  // Custom Celebration CRUD modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cBadge, setCBadge] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cSubtitle, setCSubtitle] = useState('');
  const [cStartDate, setCStartDate] = useState(formatISODate(new Date()));
  const [cEndDate, setCEndDate] = useState(formatISODate(new Date(Date.now() + 3 * 86400000)));
  const [cVisualStyle, setCVisualStyle] = useState<VisualStyle>('fireworks_gold');
  const [cAccentColor, setCAccentColor] = useState(SEASONAL_BRAND.goldPrimary);
  const [cDecorUrl, setCDecorUrl] = useState('');

  useEffect(() => {
    let mounted = true;
    fetchRemoteSeasonalConfig()
      .then((loaded) => {
        if (!mounted) return;
        setConfig(loaded);
        if (loaded.manualCelebrationId) {
          setPreviewSelectionId(loaded.manualCelebrationId);
          setPreviewCustomId(loaded.manualCustomId);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const liveResolved = useMemo(() => resolveSeasonalState(config, new Date()), [config]);
  const liveHijri = useMemo(() => gregorianToHijri(new Date(), config.hijriDayOffset), [config.hijriDayOffset]);

  const previewTheme: SeasonalThemePreset = useMemo(() => {
    if (previewSelectionId === 'custom') {
      const found =
        config.customCelebrations.find((c) => c.id === previewCustomId) ||
        config.customCelebrations[0];
      if (found) {
        return {
          ...buildCustomPreset(found),
          decorationImageUrl: found.decorationImageUrl || config.customDecorationUrl,
        };
      }
      return {
        ...SEASONAL_PRESETS.anniversary,
        name: 'Custom Celebration',
        decorationImageUrl: config.customDecorationUrl,
      };
    }
    const base = SEASONAL_PRESETS[previewSelectionId] || SEASONAL_PRESETS.ramadan;
    return {
      ...base,
      decorationImageUrl: config.customDecorationUrl || base.decorationImageUrl,
    };
  }, [previewSelectionId, previewCustomId, config.customCelebrations, config.customDecorationUrl]);

  const handleSave = async () => {
    setSaving(true);
    setStatusBanner(null);
    const res = await saveRemoteSeasonalConfig(config);
    setSaving(false);
    if (res.ok) {
      setStatusBanner({
        type: 'success',
        text: 'Seasonal configuration published live to all user devices!',
      });
    } else {
      setStatusBanner({
        type: 'error',
        text: res.error || 'Could not save seasonal settings.',
      });
    }
  };

  const handlePickCustomDecoration = async (forCustomModal = false) => {
    try {
      setUploadingDecor(true);
      const result = await safeLaunchPicker(() =>
        ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        })
      );

      if (result.canceled || !result.assets?.[0]?.uri) {
        setUploadingDecor(false);
        return;
      }

      const uri = result.assets[0].uri;
      const uploaded = await uploadMediaFile({
        uri,
        folder: 'seasonal-decorations',
        mimeType: 'image/jpeg',
      });

      if (uploaded?.success && uploaded.publicUrl) {
        if (forCustomModal) {
          setCDecorUrl(uploaded.publicUrl);
        } else {
          setConfig((prev) => ({ ...prev, customDecorationUrl: uploaded.publicUrl }));
        }
        setStatusBanner({ type: 'success', text: 'Custom decoration uploaded successfully.' });
      } else {
        Alert.alert('Upload Failed', uploaded?.error || 'Could not upload decoration image. You can also paste an image URL.');
      }
    } catch (e: any) {
      Alert.alert('Upload Error', e?.message || 'Unable to select image.');
    } finally {
      setUploadingDecor(false);
    }
  };

  const openDateOverrideModal = (id: BuiltInCelebrationId) => {
    const existing = config.dateOverrides?.[id];
    setDateModalTarget(id);
    setOverrideStart(existing?.startDate || '');
    setOverrideEnd(existing?.endDate || '');
  };

  const saveDateOverride = () => {
    if (!dateModalTarget) return;
    const s = overrideStart.trim();
    const e = overrideEnd.trim();
    if ((!s && e) || (s && !e)) {
      Alert.alert('Invalid Dates', 'Provide both Start Date and End Date (YYYY-MM-DD), or clear both to use automatic detection.');
      return;
    }
    if (s && e && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e))) {
      Alert.alert('Format Required', 'Use YYYY-MM-DD format (e.g., 2027-02-18).');
      return;
    }

    setConfig((prev) => {
      const nextOverrides = { ...(prev.dateOverrides || {}) };
      if (!s && !e) {
        delete nextOverrides[dateModalTarget];
      } else {
        nextOverrides[dateModalTarget] = { startDate: s, endDate: e };
      }
      return { ...prev, dateOverrides: nextOverrides };
    });
    setDateModalTarget(null);
  };

  const openNewCustomModal = () => {
    setEditingCustomId(null);
    setCName('');
    setCBadge('');
    setCTitle('');
    setCSubtitle('');
    setCStartDate(formatISODate(new Date()));
    setCEndDate(formatISODate(new Date(Date.now() + 3 * 86400000)));
    setCVisualStyle('fireworks_gold');
    setCAccentColor(SEASONAL_BRAND.goldPrimary);
    setCDecorUrl('');
    setCustomModalOpen(true);
  };

  const openEditCustomModal = (item: CustomCelebration) => {
    setEditingCustomId(item.id);
    setCName(item.name);
    setCBadge(item.badge);
    setCTitle(item.title);
    setCSubtitle(item.subtitle);
    setCStartDate(item.startDate);
    setCEndDate(item.endDate);
    setCVisualStyle(item.visualStyle);
    setCAccentColor(item.accentColor || SEASONAL_BRAND.goldPrimary);
    setCDecorUrl(item.decorationImageUrl || '');
    setCustomModalOpen(true);
  };

  const saveCustomCelebration = () => {
    if (!cName.trim()) {
      Alert.alert('Name Required', 'Please enter a name for this celebration.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cStartDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(cEndDate.trim())) {
      Alert.alert('Date Format', 'Start Date and End Date must be in YYYY-MM-DD format.');
      return;
    }

    const item: CustomCelebration = {
      id: editingCustomId || `custom_${Date.now()}`,
      name: cName.trim(),
      badge: (cBadge.trim() || cName.trim()).toUpperCase(),
      title: cTitle.trim() || cName.trim(),
      subtitle: cSubtitle.trim() || 'Celebrating with ABU MAFHAL digital finance.',
      startDate: cStartDate.trim(),
      endDate: cEndDate.trim(),
      visualStyle: cVisualStyle,
      accentColor: cAccentColor,
      decorationImageUrl: cDecorUrl.trim() || undefined,
      enabled: true,
    };

    setConfig((prev) => {
      const list = prev.customCelebrations || [];
      const exists = list.some((x) => x.id === item.id);
      return {
        ...prev,
        customCelebrations: exists ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list],
      };
    });
    setPreviewSelectionId('custom');
    setPreviewCustomId(item.id);
    setCustomModalOpen(false);
  };

  const deleteCustomCelebration = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      customCelebrations: prev.customCelebrations.filter((c) => c.id !== id),
    }));
  };

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="light-content" backgroundColor={SEASONAL_BRAND.navyDeep} />

      {/* Luxury Navy & 24K Gold Header */}
      <LinearGradient
        colors={[SEASONAL_BRAND.navyDeep, SEASONAL_BRAND.navyMid]}
        style={[styles.header, { paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 28 : 44) + 8 }]}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={styles.headerBadgeRow}>
              <Ionicons name="sparkles" size={11} color={SEASONAL_BRAND.goldBright} />
              <Text style={styles.headerBadge}>SMART REMOTE ENGINE</Text>
            </View>
            <Text style={styles.headerTitle}>Seasonal Celebration Manager</Text>
          </View>
          <TouchableOpacity
            onPress={handleSave}
            disabled={saving || loading}
            activeOpacity={0.85}
            style={styles.saveHeaderBtn}
          >
            {saving ? (
              <ActivityIndicator size="small" color={SEASONAL_BRAND.navyDeep} />
            ) : (
              <>
                <Ionicons name="cloud-upload" size={15} color={SEASONAL_BRAND.navyDeep} />
                <Text style={styles.saveHeaderTxt}>Publish</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={SEASONAL_BRAND.goldPrimary} />
          <Text style={styles.loadingTxt}>Loading remote seasonal configuration...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {statusBanner && (
            <View
              style={[
                styles.banner,
                statusBanner.type === 'success' ? styles.bannerSuccess : styles.bannerError,
              ]}
            >
              <Ionicons
                name={statusBanner.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
                size={18}
                color={statusBanner.type === 'success' ? '#15803D' : '#DC2626'}
              />
              <Text
                style={[
                  styles.bannerTxt,
                  { color: statusBanner.type === 'success' ? '#166534' : '#991B1B' },
                ]}
              >
                {statusBanner.text}
              </Text>
            </View>
          )}

          {/* 1. LIVE STATUS & CALENDAR INTELLIGENCE CARD */}
          <LinearGradient
            colors={[SEASONAL_BRAND.navyDeep, SEASONAL_BRAND.navyMid, SEASONAL_BRAND.navyLight]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.statusCard}
          >
            <View style={styles.statusTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.statusEyebrow}>LIVE ENGINE STATUS</Text>
                <Text style={styles.statusHeadline}>
                  {liveResolved.isActive && liveResolved.activeTheme
                    ? liveResolved.activeTheme.name
                    : config.enabled
                    ? 'Standby (No Active Holiday Today)'
                    : 'Seasonal Engine Paused'}
                </Text>
                <Text style={styles.statusMeta}>
                  Hijri: {liveHijri.formatted}  •  Gregorian: {liveResolved.gregorianToday}
                </Text>
                {liveResolved.upcomingCelebration && (
                  <Text style={styles.statusUpcoming}>
                    Next Auto Event: {liveResolved.upcomingCelebration.name} (in {liveResolved.upcomingCelebration.daysUntil} days)
                  </Text>
                )}
              </View>
              <Switch
                value={config.enabled}
                onValueChange={async (val) => {
                  const next = { ...config, enabled: val, isPublished: val };
                  setConfig(next);
                  // Auto-sync immediately when Admin hides/disables so nothing stays visible
                  if (!val) {
                    const res = await saveRemoteSeasonalConfig(next);
                    if (res.ok) {
                      setStatusBanner({ type: 'success', text: 'Seasonal celebrations hidden across all devices.' });
                    }
                  }
                }}
                trackColor={{ false: '#334155', true: SEASONAL_BRAND.goldPrimary }}
                thumbColor="#FFFFFF"
              />
            </View>
          </LinearGradient>

          {/* 2. LIVE INTERACTIVE THEME PREVIEW STAGE */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Live Theme Preview</Text>
                <Text style={styles.sectionSub}>
                  Previewing: {previewTheme.name} ({previewTheme.defaultWindowLabel})
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setPreviewFireSignal((n) => n + 1);
                  triggerSeasonalFireworkShow();
                }}
                style={styles.testBurstBtn}
                activeOpacity={0.82}
              >
                <Ionicons name="sparkles" size={13} color={SEASONAL_BRAND.navyDeep} />
                <Text style={styles.testBurstTxt}>Launch Fireworks</Text>
              </TouchableOpacity>
            </View>

            {/* Miniature App Preview Stage (Tap anywhere to fire a burst!) */}
            <TouchableOpacity
              activeOpacity={0.96}
              onPress={(e) => {
                const lx = e?.nativeEvent?.locationX ?? 160;
                const ly = e?.nativeEvent?.locationY ?? 80;
                setPreviewTapPoint({ x: lx, y: ly, seq: Date.now() });
              }}
            >
              <LinearGradient
                colors={previewTheme.gradientColors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.previewStage}
              >
                <SeasonalOverlay
                  previewTheme={previewTheme}
                  previewConfig={config}
                  isPreviewStage
                  stageWidth={320}
                  stageHeight={206}
                  previewFireSignal={previewFireSignal}
                  previewTapPoint={previewTapPoint}
                />

                <View pointerEvents="none" style={styles.previewCenterContent}>
                  <View style={styles.previewBadge}>
                    <Ionicons name="sparkles" size={10} color={SEASONAL_BRAND.goldBright} />
                    <Text style={styles.previewBadgeTxt}>{previewTheme.badge}</Text>
                  </View>
                  <Text style={styles.previewTitle}>{previewTheme.title}</Text>
                  <Text style={styles.previewSub} numberOfLines={2}>
                    {previewTheme.subtitle}
                  </Text>
                </View>

                {/* Simulated Bottom Navigation with Live Garland Above It */}
                <View pointerEvents="none" style={styles.previewBottomWrap}>
                  {config.enableBottomGarland && (
                    <View style={{ marginBottom: -6 }}>
                      <SeasonalGarlandBar previewTheme={previewTheme} forceVisible widthOverride={250} variant="tabbar" />
                    </View>
                  )}
                  <View style={styles.previewMiniNav}>
                    <Ionicons name="grid" size={14} color={SEASONAL_BRAND.navyDeep} />
                    <Ionicons name="wallet-outline" size={14} color="#64748B" />
                    <View style={styles.previewCenterFab}>
                      <Ionicons name="paper-plane" size={12} color={SEASONAL_BRAND.goldBright} />
                    </View>
                    <Ionicons name="receipt-outline" size={14} color="#64748B" />
                    <Ionicons name="person-outline" size={14} color="#64748B" />
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* 3. AUTOMATIC CALENDAR DETECTION VS MANUAL OVERRIDE + MOON SIGHTING */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Calendar Detection & Moon-Sighting</Text>
            <Text style={styles.sectionSub}>
              Automatically detect Gregorian & Hijri holidays or override manually.
            </Text>

            <View style={styles.segmentRow}>
              <TouchableOpacity
                onPress={() => setConfig((p) => ({ ...p, overrideMode: 'auto' }))}
                style={[styles.segmentBtn, config.overrideMode === 'auto' && styles.segmentBtnActive]}
              >
                <Ionicons
                  name="calendar"
                  size={15}
                  color={config.overrideMode === 'auto' ? '#FFFFFF' : '#475569'}
                />
                <Text style={[styles.segmentTxt, config.overrideMode === 'auto' && styles.segmentTxtActive]}>
                  Auto Calendar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setConfig((p) => ({ ...p, overrideMode: 'manual' }))}
                style={[styles.segmentBtn, config.overrideMode === 'manual' && styles.segmentBtnActive]}
              >
                <Ionicons
                  name="hand-left"
                  size={15}
                  color={config.overrideMode === 'manual' ? '#FFFFFF' : '#475569'}
                />
                <Text style={[styles.segmentTxt, config.overrideMode === 'manual' && styles.segmentTxtActive]}>
                  Manual Override
                </Text>
              </TouchableOpacity>
            </View>

            {/* Moon-Sighting Offset Stepper (-2..+2) */}
            <View style={styles.moonBox}>
              <View style={{ flex: 1 }}>
                <Text style={styles.moonTitle}>Hijri Moon-Sighting Adjustment</Text>
                <Text style={styles.moonSub}>Adjusted Hijri Date: {liveHijri.formatted}</Text>
              </View>
              <View style={styles.stepperRow}>
                {[-2, -1, 0, 1, 2].map((off) => {
                  const active = config.hijriDayOffset === off;
                  return (
                    <TouchableOpacity
                      key={off}
                      onPress={() => setConfig((p) => ({ ...p, hijriDayOffset: off }))}
                      style={[styles.offsetPill, active && styles.offsetPillActive]}
                    >
                      <Text style={[styles.offsetTxt, active && styles.offsetTxtActive]}>
                        {off > 0 ? `+${off}` : `${off}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Optional Manual Activation Window */}
            {config.overrideMode === 'manual' && (
              <View style={styles.manualWindowBox}>
                <Text style={styles.smallLabel}>Optional Manual Start & End Date (YYYY-MM-DD)</Text>
                <View style={styles.dateRow}>
                  <TextInput
                    style={styles.dateInput}
                    placeholder="Start (e.g. 2027-01-01)"
                    placeholderTextColor="#94A3B8"
                    value={config.manualStartDate || ''}
                    onChangeText={(t) => setConfig((p) => ({ ...p, manualStartDate: t }))}
                  />
                  <TextInput
                    style={styles.dateInput}
                    placeholder="End (e.g. 2027-01-05)"
                    placeholderTextColor="#94A3B8"
                    value={config.manualEndDate || ''}
                    onChangeText={(t) => setConfig((p) => ({ ...p, manualEndDate: t }))}
                  />
                </View>
              </View>
            )}
          </View>

          {/* 4. SUPPORTED CELEBRATIONS SELECTOR & DATE OVERRIDES */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Supported Celebrations</Text>
            <Text style={styles.sectionSub}>
              Tap any celebration to preview (and select for Manual Override). Tap the calendar icon to set custom dates.
            </Text>

            <View style={styles.presetGrid}>
              {BUILT_IN_IDS.map((id) => {
                const p = SEASONAL_PRESETS[id];
                const isSelected = previewSelectionId === id;
                const isManualActive = config.overrideMode === 'manual' && config.manualCelebrationId === id;
                const customWin = config.dateOverrides?.[id];

                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => {
                      setPreviewSelectionId(id);
                      setConfig((prev) => ({
                        ...prev,
                        enabled: true,
                        overrideMode: 'manual',
                        manualCelebrationId: id,
                      }));
                    }}
                    activeOpacity={0.85}
                    style={[
                      styles.presetTile,
                      isSelected && styles.presetTileSelected,
                    ]}
                  >
                    <View style={styles.presetTileTop}>
                      <View style={[styles.presetIconWrap, isSelected && { backgroundColor: SEASONAL_BRAND.goldPrimary }]}>
                        <Ionicons
                          name={p.icon as any}
                          size={16}
                          color={isSelected ? SEASONAL_BRAND.navyDeep : SEASONAL_BRAND.goldPrimary}
                        />
                      </View>
                      <TouchableOpacity
                        onPress={() => openDateOverrideModal(id)}
                        style={styles.dateEditBtn}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Ionicons
                          name="calendar-outline"
                          size={14}
                          color={customWin ? '#D97706' : '#64748B'}
                        />
                      </TouchableOpacity>
                    </View>

                    <Text style={[styles.presetName, isSelected && { color: '#FFFFFF' }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={[styles.presetWindow, isSelected && { color: '#CBD5E1' }]} numberOfLines={1}>
                      {customWin ? `${customWin.startDate} → ${customWin.endDate}` : p.defaultWindowLabel}
                    </Text>

                    {isManualActive && (
                      <View style={styles.manualTag}>
                        <Text style={styles.manualTagTxt}>ACTIVE OVERRIDE</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 5. ANIMATION INTENSITY & INTERACTIVE EFFECTS */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Animation Intensity & Effects</Text>
            <Text style={styles.sectionSub}>
              Respects system Reduced Motion & pauses automatically in background.
            </Text>

            <View style={styles.segmentRow}>
              {(['low', 'medium', 'high'] as AnimationIntensity[]).map((lvl) => {
                const active = config.intensity === lvl;
                return (
                  <TouchableOpacity
                    key={lvl}
                    onPress={() => setConfig((p) => ({ ...p, intensity: lvl }))}
                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  >
                    <Text style={[styles.segmentTxt, active && styles.segmentTxtActive]}>
                      {lvl === 'low' ? 'Low (Eco)' : lvl === 'medium' ? 'Medium (60fps)' : 'High (Festive)'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ToggleRow
              icon="hand-left-outline"
              label="Button Tap Interaction Effects"
              sub="Lightweight sparkle burst on eligible button taps"
              value={config.enableButtonEffects}
              onChange={(v) => setConfig((p) => ({ ...p, enableButtonEffects: v }))}
            />
            <ToggleRow
              icon="ribbon-outline"
              label="Bottom Navigation Garland"
              sub="Animated gold & silver festoon above tab bar"
              value={config.enableBottomGarland}
              onChange={(v) => setConfig((p) => ({ ...p, enableBottomGarland: v }))}
            />
            <ToggleRow
              icon="sparkles-outline"
              label="Interactive Fireworks"
              sub="Ambient gold fireworks for New Year, Eid & Anniversary"
              value={config.enableFireworks}
              onChange={(v) => setConfig((p) => ({ ...p, enableFireworks: v }))}
            />
            <ToggleRow
              icon="snow-outline"
              label="Floating Ambient Particles"
              sub="Gentle drifting gold/silver sparkles & stars"
              value={config.enableFloatingParticles}
              onChange={(v) => setConfig((p) => ({ ...p, enableFloatingParticles: v }))}
            />
            <ToggleRow
              icon="moon-outline"
              label="Top Corner Decorations"
              sub="Swinging Islamic lanterns, crescent moon & stars"
              value={config.enableTopDecorations}
              onChange={(v) => setConfig((p) => ({ ...p, enableTopDecorations: v }))}
            />
          </View>

          {/* 6. CUSTOM DECORATION UPLOAD */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Custom Decoration Emblem</Text>
            <Text style={styles.sectionSub}>
              Upload a custom seasonal badge/image displayed gently at top-center during active events.
            </Text>

            <View style={styles.uploadRow}>
              {config.customDecorationUrl ? (
                <Image source={{ uri: config.customDecorationUrl }} style={styles.decorPreviewImg} />
              ) : (
                <View style={styles.decorPlaceholder}>
                  <Ionicons name="image-outline" size={22} color="#94A3B8" />
                </View>
              )}
              <View style={{ flex: 1, marginLeft: 12, gap: 8 }}>
                <TouchableOpacity
                  onPress={() => handlePickCustomDecoration(false)}
                  disabled={uploadingDecor}
                  style={styles.uploadBtn}
                >
                  {uploadingDecor ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.uploadBtnTxt}>Upload Custom Decoration</Text>
                    </>
                  )}
                </TouchableOpacity>

                {Boolean(config.customDecorationUrl) && (
                  <TouchableOpacity
                    onPress={() => setConfig((p) => ({ ...p, customDecorationUrl: undefined }))}
                    style={styles.clearDecorBtn}
                  >
                    <Text style={styles.clearDecorTxt}>Remove Decoration</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>

          {/* 7. SCHEDULED & CUSTOM ADMIN CELEBRATIONS */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Custom & Scheduled Celebrations</Text>
                <Text style={styles.sectionSub}>
                  Create and schedule future custom events with dedicated dates & visuals.
                </Text>
              </View>
              <TouchableOpacity onPress={openNewCustomModal} style={styles.addCustomBtn} activeOpacity={0.85}>
                <Ionicons name="add" size={16} color={SEASONAL_BRAND.navyDeep} />
                <Text style={styles.addCustomTxt}>Schedule</Text>
              </TouchableOpacity>
            </View>

            {config.customCelebrations.length === 0 ? (
              <View style={styles.emptyCustomBox}>
                <Ionicons name="calendar-outline" size={22} color="#94A3B8" />
                <Text style={styles.emptyCustomTxt}>No custom celebrations scheduled yet.</Text>
              </View>
            ) : (
              config.customCelebrations.map((item) => (
                <View key={item.id} style={styles.customItemRow}>
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() => {
                      setPreviewSelectionId('custom');
                      setPreviewCustomId(item.id);
                      setConfig((p) => ({
                        ...p,
                        manualCelebrationId: 'custom',
                        manualCustomId: item.id,
                      }));
                    }}
                  >
                    <Text style={styles.customItemName}>{item.name}</Text>
                    <Text style={styles.customItemDates}>
                      {item.startDate} → {item.endDate}  •  {item.visualStyle.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => openEditCustomModal(item)} style={styles.iconActionBtn}>
                    <Ionicons name="create-outline" size={17} color="#0F172A" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteCustomCelebration(item.id)} style={styles.iconActionBtn}>
                    <Ionicons name="trash-outline" size={17} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          {/* Bottom Publish CTA */}
          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.88}
            style={styles.publishCta}
          >
            <LinearGradient
              colors={[SEASONAL_BRAND.goldBright, SEASONAL_BRAND.goldPrimary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.publishCtaGrad}
            >
              {saving ? (
                <ActivityIndicator color={SEASONAL_BRAND.navyDeep} />
              ) : (
                <>
                  <Ionicons name="rocket" size={18} color={SEASONAL_BRAND.navyDeep} />
                  <Text style={styles.publishCtaTxt}>Save & Broadcast Seasonal Config Live</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* MODAL 1: Per-Celebration Manual Date Override */}
      <Modal visible={Boolean(dateModalTarget)} transparent animationType="fade" onRequestClose={() => setDateModalTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Configure Dates — {dateModalTarget ? SEASONAL_PRESETS[dateModalTarget].name : ''}
            </Text>
            <Text style={styles.modalSub}>
              Leave both blank to use automatic Hijri/Gregorian calendar detection.
            </Text>

            <Text style={styles.smallLabel}>Start Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="2027-03-01"
              placeholderTextColor="#94A3B8"
              value={overrideStart}
              onChangeText={setOverrideStart}
            />

            <Text style={styles.smallLabel}>End Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="2027-03-30"
              placeholderTextColor="#94A3B8"
              value={overrideEnd}
              onChangeText={setOverrideEnd}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setDateModalTarget(null)} style={styles.modalCancelBtn}>
                <Text style={styles.modalCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={saveDateOverride} style={styles.modalSaveBtn}>
                <Text style={styles.modalSaveTxt}>Apply Dates</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: Create / Edit Custom Scheduled Celebration */}
      <Modal visible={customModalOpen} transparent animationType="slide" onRequestClose={() => setCustomModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollWrap}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                {editingCustomId ? 'Edit Custom Celebration' : 'Schedule Custom Celebration'}
              </Text>

              <Text style={styles.smallLabel}>Celebration Name *</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g., Independence Day Special"
                placeholderTextColor="#94A3B8"
                value={cName}
                onChangeText={setCName}
              />

              <Text style={styles.smallLabel}>Greeting Headline</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g., Happy Independence Day!"
                placeholderTextColor="#94A3B8"
                value={cTitle}
                onChangeText={setCTitle}
              />

              <Text style={styles.smallLabel}>Subtitle</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Short festive message..."
                placeholderTextColor="#94A3B8"
                value={cSubtitle}
                onChangeText={setCSubtitle}
              />

              <View style={styles.dateRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.smallLabel}>Start Date *</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="YYYY-MM-DD"
                    value={cStartDate}
                    onChangeText={setCStartDate}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.smallLabel}>End Date *</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="YYYY-MM-DD"
                    value={cEndDate}
                    onChangeText={setCEndDate}
                  />
                </View>
              </View>

              <Text style={styles.smallLabel}>Visual Effect Style</Text>
              <View style={styles.styleChipsRow}>
                {VISUAL_STYLES.map((st) => {
                  const active = cVisualStyle === st.id;
                  return (
                    <TouchableOpacity
                      key={st.id}
                      onPress={() => setCVisualStyle(st.id)}
                      style={[styles.styleChip, active && styles.styleChipActive]}
                    >
                      <Ionicons name={st.icon as any} size={13} color={active ? '#FFFFFF' : '#334155'} />
                      <Text style={[styles.styleChipTxt, active && { color: '#FFFFFF' }]}>{st.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.smallLabel}>Accent Glow Color</Text>
              <View style={styles.swatchRow}>
                {ACCENT_SWATCHES.map((hex) => (
                  <TouchableOpacity
                    key={hex}
                    onPress={() => setCAccentColor(hex)}
                    style={[
                      styles.swatch,
                      { backgroundColor: hex },
                      cAccentColor === hex && styles.swatchSelected,
                    ]}
                  />
                ))}
              </View>

              <Text style={styles.smallLabel}>Custom Decoration Image (Optional)</Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 14 }}>
                <TextInput
                  style={[styles.modalInput, { flex: 1, marginBottom: 0 }]}
                  placeholder="https://..."
                  placeholderTextColor="#94A3B8"
                  value={cDecorUrl}
                  onChangeText={setCDecorUrl}
                />
                <TouchableOpacity onPress={() => handlePickCustomDecoration(true)} style={styles.miniUploadBtn}>
                  <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity onPress={() => setCustomModalOpen(false)} style={styles.modalCancelBtn}>
                  <Text style={styles.modalCancelTxt}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={saveCustomCelebration} style={styles.modalSaveBtn}>
                  <Text style={styles.modalSaveTxt}>Save Event</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function ToggleRow({
  icon,
  label,
  sub,
  value,
  onChange,
}: {
  icon: string;
  label: string;
  sub: string;
  value: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleIconBox}>
        <Ionicons name={icon as any} size={17} color={SEASONAL_BRAND.navyDeep} />
      </View>
      <View style={{ flex: 1, marginHorizontal: 10 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleSub}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#CBD5E1', true: SEASONAL_BRAND.goldPrimary }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F6FA',
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerBadge: {
    fontSize: 9.5,
    fontWeight: '900',
    color: SEASONAL_BRAND.goldBright,
    letterSpacing: 0.9,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 1,
  },
  saveHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SEASONAL_BRAND.goldPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  saveHeaderTxt: {
    fontSize: 12,
    fontWeight: '900',
    color: SEASONAL_BRAND.navyDeep,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingTxt: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
    gap: 14,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  bannerSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  bannerError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  bannerTxt: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1.2,
    borderColor: 'rgba(245, 184, 46, 0.4)',
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusEyebrow: {
    fontSize: 10,
    fontWeight: '900',
    color: SEASONAL_BRAND.goldBright,
    letterSpacing: 1,
  },
  statusHeadline: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 3,
  },
  statusMeta: {
    fontSize: 11.5,
    color: '#CBD5E1',
    fontWeight: '600',
    marginTop: 4,
  },
  statusUpcoming: {
    fontSize: 11,
    color: SEASONAL_BRAND.goldPrimary,
    fontWeight: '700',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
  },
  sectionSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 10,
  },
  testBurstBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SEASONAL_BRAND.goldBright,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  testBurstTxt: {
    fontSize: 11,
    fontWeight: '900',
    color: SEASONAL_BRAND.navyDeep,
  },
  previewStage: {
    height: 206,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 184, 46, 0.5)',
    justifyContent: 'space-between',
    paddingTop: 32,
    paddingBottom: 10,
    paddingHorizontal: 14,
  },
  previewCenterContent: {
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(245,184,46,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.5)',
    marginBottom: 6,
  },
  previewBadgeTxt: {
    fontSize: 9,
    fontWeight: '900',
    color: SEASONAL_BRAND.goldBright,
    letterSpacing: 0.7,
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  previewSub: {
    fontSize: 11,
    color: '#E2E8F0',
    textAlign: 'center',
    marginTop: 3,
  },
  previewBottomWrap: {
    alignItems: 'center',
  },
  previewMiniNav: {
    width: 248,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 10,
  },
  previewCenterFab: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: SEASONAL_BRAND.navyDeep,
    borderWidth: 1.5,
    borderColor: SEASONAL_BRAND.goldPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -10,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  segmentBtnActive: {
    backgroundColor: SEASONAL_BRAND.navyDeep,
    borderColor: SEASONAL_BRAND.goldPrimary,
  },
  segmentTxt: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
  },
  segmentTxtActive: {
    color: '#FFFFFF',
  },
  moonBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  moonTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  moonSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 4,
  },
  offsetPill: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offsetPillActive: {
    backgroundColor: SEASONAL_BRAND.goldPrimary,
    borderColor: SEASONAL_BRAND.goldDeep,
  },
  offsetTxt: {
    fontSize: 11,
    fontWeight: '900',
    color: '#334155',
  },
  offsetTxtActive: {
    color: SEASONAL_BRAND.navyDeep,
  },
  manualWindowBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  smallLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 5,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
    color: '#0F172A',
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetTile: {
    width: '48%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
  },
  presetTileSelected: {
    backgroundColor: '#041036',
    borderColor: SEASONAL_BRAND.goldPrimary,
  },
  presetTileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  presetIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(4,16,54,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateEditBtn: {
    padding: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  presetName: {
    fontSize: 13,
    fontWeight: '900',
    color: '#0F172A',
  },
  presetWindow: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 2,
  },
  manualTag: {
    marginTop: 6,
    alignSelf: 'flex-start',
    backgroundColor: SEASONAL_BRAND.goldPrimary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  manualTagTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    color: SEASONAL_BRAND.navyDeep,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  toggleIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  toggleSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  decorPreviewImg: {
    width: 56,
    height: 56,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: SEASONAL_BRAND.goldPrimary,
  },
  decorPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SEASONAL_BRAND.navyDeep,
    paddingVertical: 10,
    borderRadius: 12,
  },
  uploadBtnTxt: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  clearDecorBtn: {
    alignSelf: 'flex-start',
  },
  clearDecorTxt: {
    fontSize: 11.5,
    color: '#DC2626',
    fontWeight: '700',
  },
  addCustomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SEASONAL_BRAND.goldPrimary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addCustomTxt: {
    fontSize: 11.5,
    fontWeight: '900',
    color: SEASONAL_BRAND.navyDeep,
  },
  emptyCustomBox: {
    alignItems: 'center',
    paddingVertical: 18,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    gap: 6,
  },
  emptyCustomTxt: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  customItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  customItemName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  customItemDates: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  publishCta: {
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 4,
  },
  publishCtaGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
  },
  publishCtaTxt: {
    fontSize: 14,
    fontWeight: '900',
    color: SEASONAL_BRAND.navyDeep,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4,16,54,0.65)',
    justifyContent: 'center',
    padding: 18,
  },
  modalScrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 4,
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 12,
  },
  styleChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  styleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  styleChipActive: {
    backgroundColor: SEASONAL_BRAND.navyDeep,
  },
  styleChipTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchSelected: {
    borderColor: SEASONAL_BRAND.navyDeep,
  },
  miniUploadBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: SEASONAL_BRAND.navyDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  modalCancelTxt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569',
  },
  modalSaveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: SEASONAL_BRAND.navyDeep,
    alignItems: 'center',
  },
  modalSaveTxt: {
    fontSize: 13,
    fontWeight: '900',
    color: SEASONAL_BRAND.goldBright,
  },
});
