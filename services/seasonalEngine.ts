import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// ─── ABU MAFHAL Royal Navy & 24K Gold Brand Identity Tokens ───────────────────
export const SEASONAL_BRAND = {
  navyDeep: '#041036',
  navyMid: '#0A1C4E',
  navyLight: '#132A6B',
  goldPrimary: '#F5B82E',
  goldBright: '#FDE047',
  goldDeep: '#B45309',
  silver: '#E2E8F0',
  silverMuted: '#CBD5E1',
  white: '#FFFFFF',
};

export type BuiltInCelebrationId =
  | 'ramadan'
  | 'eid_fitr'
  | 'eid_adha'
  | 'muharram'
  | 'new_year'
  | 'independence'
  | 'christmas'
  | 'anniversary';

export type CelebrationId = BuiltInCelebrationId | 'custom';

export type VisualStyle = 'islamic_lanterns' | 'fireworks_gold' | 'festive_lights' | 'royal_anniversary';

export type AnimationIntensity = 'low' | 'medium' | 'high';

export interface HijriDate {
  year: number;
  month: number; // 1..12
  day: number;   // 1..30
  monthName: string;
  formatted: string;
}

export interface CustomDateWindow {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface CustomCelebration {
  id: string;
  name: string;
  badge: string;
  title: string;
  subtitle: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  visualStyle: VisualStyle;
  accentColor: string;
  decorationImageUrl?: string;
  enabled: boolean;
}

export interface SeasonalThemePreset {
  id: CelebrationId;
  customId?: string;
  name: string;
  badge: string;
  title: string;
  subtitle: string;
  calendarType: 'hijri' | 'gregorian' | 'custom';
  visualStyle: VisualStyle;
  icon: string;
  gradientColors: [string, string, string];
  accentGold: string;
  accentSecondary: string;
  particleColors: string[];
  garlandColors: string[];
  decorationImageUrl?: string;
  defaultWindowLabel: string;
}

export interface SeasonalEngineConfig {
  enabled: boolean;
  /** Strictly false until Admin explicitly saves & publishes; when false or enabled=false, NOTHING renders */
  isPublished?: boolean;
  overrideMode: 'auto' | 'manual';
  manualCelebrationId: CelebrationId;
  manualCustomId?: string;
  manualStartDate?: string; // Optional YYYY-MM-DD window when manual
  manualEndDate?: string;
  hijriDayOffset: number;   // -2 | -1 | 0 | 1 | 2 for moon-sighting adjustments
  intensity: AnimationIntensity;
  enableButtonEffects: boolean;
  enableBottomGarland: boolean;
  enableFireworks: boolean;
  enableFloatingParticles: boolean;
  enableTopDecorations: boolean;
  anniversaryMonth: number; // 1..12 (default 10 = October)
  anniversaryDay: number;   // 1..31 (default 1)
  anniversaryDurationDays: number; // default 3
  customDecorationUrl?: string;
  dateOverrides: Partial<Record<BuiltInCelebrationId, CustomDateWindow>>;
  customCelebrations: CustomCelebration[];
  updatedAt?: string;
}

export interface UpcomingCelebrationInfo {
  id: CelebrationId;
  name: string;
  daysUntil: number;
  startsLabel: string;
}

export interface ResolvedSeasonalState {
  isActive: boolean;
  activeTheme: SeasonalThemePreset | null;
  matchSource: 'disabled' | 'manual' | 'custom_schedule' | 'date_override' | 'auto_hijri' | 'auto_gregorian' | 'none';
  hijriToday: HijriDate;
  gregorianToday: string;
  upcomingCelebration: UpcomingCelebrationInfo | null;
}

export const SEASONAL_SETTINGS_KEY = 'seasonal_celebration_config';
const LOCAL_CACHE_KEY = '@abumafhal_seasonal_engine_config_v1';

// ─── Built-In Luxury Presets (Distinct Per-Celebration Palettes anchored to ABU MAFHAL Navy & Gold) ───
export const SEASONAL_PRESETS: Record<BuiltInCelebrationId, SeasonalThemePreset> = {
  ramadan: {
    id: 'ramadan',
    name: 'Ramadan Kareem',
    badge: 'RAMADAN KAREEM',
    title: 'Ramadan Kareem',
    subtitle: 'Wishing you peace, blessings, and effortless transactions this holy month.',
    calendarType: 'hijri',
    visualStyle: 'islamic_lanterns',
    icon: 'moon',
    gradientColors: ['#041036', '#063B32', '#0A1C4E'],
    accentGold: '#FDE047',
    accentSecondary: '#10B981',
    particleColors: ['#FDE047', '#10B981', '#F5B82E', '#FFFFFF', '#34D399'],
    garlandColors: ['#FACC15', '#10B981', '#FFFFFF', '#F59E0B', '#34D399'],
    defaultWindowLabel: '1–30 Ramadan (Hijri)',
  },
  eid_fitr: {
    id: 'eid_fitr',
    name: 'Eid al-Fitr',
    badge: 'EID AL-FITR MUBARAK',
    title: 'Eid al-Fitr Mubarak',
    subtitle: 'May your Eid shine with joy, barakah, and prosperity.',
    calendarType: 'hijri',
    visualStyle: 'islamic_lanterns',
    icon: 'sparkles',
    gradientColors: ['#041036', '#0C3559', '#1A3478'],
    accentGold: '#FDE047',
    accentSecondary: '#2DD4BF',
    particleColors: ['#FDE047', '#2DD4BF', '#38BDF8', '#FFFFFF', '#F5B82E'],
    garlandColors: ['#FACC15', '#2DD4BF', '#FFFFFF', '#38BDF8', '#F59E0B'],
    defaultWindowLabel: '1–4 Shawwal (Hijri)',
  },
  eid_adha: {
    id: 'eid_adha',
    name: 'Eid al-Adha',
    badge: 'EID AL-ADHA MUBARAK',
    title: 'Eid al-Adha Mubarak',
    subtitle: 'Celebrating faith, gratitude, and shared blessings with you.',
    calendarType: 'hijri',
    visualStyle: 'islamic_lanterns',
    icon: 'star',
    gradientColors: ['#041036', '#2A1B3D', '#0A1C4E'],
    accentGold: '#F59E0B',
    accentSecondary: '#FB7185',
    particleColors: ['#F59E0B', '#FDE047', '#FB7185', '#FFFFFF', '#FDBA74'],
    garlandColors: ['#F59E0B', '#FB7185', '#FFFFFF', '#FACC15', '#FDBA74'],
    defaultWindowLabel: '9–13 Dhul-Hijjah (Hijri)',
  },
  muharram: {
    id: 'muharram',
    name: 'Islamic New Year',
    badge: 'HAPPY HIJRI NEW YEAR',
    title: 'Islamic New Year (Muharram)',
    subtitle: 'Wishing you a blessed, peaceful, and prosperous new Hijri year.',
    calendarType: 'hijri',
    visualStyle: 'islamic_lanterns',
    icon: 'moon-outline',
    gradientColors: ['#041036', '#0B1E52', '#172E6E'],
    accentGold: '#F5B82E',
    accentSecondary: '#60A5FA',
    particleColors: ['#E2E8F0', '#60A5FA', '#FDE047', '#FFFFFF', '#93C5FD'],
    garlandColors: ['#E2E8F0', '#60A5FA', '#FFFFFF', '#FACC15', '#93C5FD'],
    defaultWindowLabel: '1–3 Muharram (Hijri)',
  },
  new_year: {
    id: 'new_year',
    name: 'Gregorian New Year',
    badge: 'HAPPY NEW YEAR',
    title: 'Happy New Year!',
    subtitle: 'Cheers to a luminous year of growth, breakthroughs, and instant banking.',
    calendarType: 'gregorian',
    visualStyle: 'fireworks_gold',
    icon: 'sparkles',
    gradientColors: ['#041036', '#0E1F54', '#1E3170'],
    accentGold: '#FDE047',
    accentSecondary: '#38BDF8',
    particleColors: ['#FDE047', '#38BDF8', '#FFFFFF', '#FB923C', '#60A5FA'],
    garlandColors: ['#38BDF8', '#FACC15', '#FFFFFF', '#FB923C', '#60A5FA'],
    defaultWindowLabel: 'Dec 30 – Jan 3',
  },
  independence: {
    id: 'independence',
    name: 'Independence Day',
    badge: 'HAPPY INDEPENDENCE DAY',
    title: 'Happy Independence Day!',
    subtitle: 'Celebrating Nigerian pride, unity, and seamless financial freedom.',
    calendarType: 'gregorian',
    visualStyle: 'fireworks_gold',
    icon: 'flag',
    gradientColors: ['#041036', '#064E3B', '#008751'],
    accentGold: '#22C55E',
    accentSecondary: '#FFFFFF',
    particleColors: ['#008751', '#22C55E', '#FFFFFF', '#FDE047', '#86EFAC'],
    garlandColors: ['#008751', '#FFFFFF', '#22C55E', '#FDE047', '#FFFFFF'],
    defaultWindowLabel: 'Sep 29 – Oct 3',
  },
  christmas: {
    id: 'christmas',
    name: 'Christmas',
    badge: 'SEASON GREETINGS',
    title: 'Merry Christmas!',
    subtitle: 'Warm wishes of joy, peace, and celebration to you and your loved ones.',
    calendarType: 'gregorian',
    visualStyle: 'festive_lights',
    icon: 'gift',
    gradientColors: ['#041036', '#3B0F26', '#0A2E2A'],
    accentGold: '#EF4444',
    accentSecondary: '#22C55E',
    particleColors: ['#EF4444', '#22C55E', '#FDE047', '#FFFFFF', '#38BDF8'],
    garlandColors: ['#EF4444', '#FACC15', '#22C55E', '#FFFFFF', '#38BDF8'],
    defaultWindowLabel: 'Dec 20 – Dec 26',
  },
  anniversary: {
    id: 'anniversary',
    name: 'App Launch Anniversary',
    badge: 'ABU MAFHAL ANNIVERSARY',
    title: 'Happy Anniversary!',
    subtitle: 'Celebrating another milestone of excellence and global fintech innovation.',
    calendarType: 'gregorian',
    visualStyle: 'royal_anniversary',
    icon: 'trophy',
    gradientColors: ['#041036', '#1D1554', '#0A1C4E'],
    accentGold: '#FDE047',
    accentSecondary: '#A855F7',
    particleColors: ['#FDE047', '#A855F7', '#38BDF8', '#FFFFFF', '#F5B82E'],
    garlandColors: ['#FACC15', '#A855F7', '#FFFFFF', '#38BDF8', '#F59E0B'],
    defaultWindowLabel: 'Oct 1 – Oct 3 (Configurable)',
  },
};

export const DEFAULT_SEASONAL_CONFIG: SeasonalEngineConfig = {
  enabled: false,
  isPublished: false,
  overrideMode: 'auto',
  manualCelebrationId: 'new_year',
  hijriDayOffset: 0,
  intensity: 'medium',
  enableButtonEffects: true,
  enableBottomGarland: true,
  enableFireworks: true,
  enableFloatingParticles: true,
  enableTopDecorations: true,
  anniversaryMonth: 10,
  anniversaryDay: 1,
  anniversaryDurationDays: 3,
  dateOverrides: {},
  customCelebrations: [],
};

// ─── Pure-JS Gregorian ↔ Hijri Calendar Converter (Kuwaiti / Tabular Islamic) ─
const HIJRI_MONTH_NAMES = [
  'Muharram',
  'Safar',
  'Rabi al-Awwal',
  'Rabi al-Thani',
  'Jumada al-Ula',
  'Jumada al-Akhirah',
  'Rajab',
  'Shaban',
  'Ramadan',
  'Shawwal',
  'Dhul-Qadah',
  'Dhul-Hijjah',
];

export function gregorianToHijri(date: Date, dayOffset = 0): HijriDate {
  const adjusted = new Date(date.getFullYear(), date.getMonth(), date.getDate() + Math.round(dayOffset));
  let day = adjusted.getDate();
  let month = adjusted.getMonth() + 1;
  let year = adjusted.getFullYear();

  let m = month;
  let y = year;
  if (m < 3) {
    y -= 1;
    m += 12;
  }

  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd =
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    b -
    1524;

  const iyear = 10631 / 30;
  const epochastro = 1948084;
  const shift1 = 8.01 / 60;

  let z = jd - epochastro;
  const cyc = Math.floor(z / 10631);
  z = z - 10631 * cyc;
  const j = Math.floor((z - shift1) / iyear);
  const iy = 30 * cyc + j;
  z = z - Math.floor(j * iyear + shift1);
  let im = Math.floor((z + 28.5001) / 29.5);
  if (im === 13) im = 12;
  const id = Math.max(1, Math.min(30, Math.floor(z - Math.floor(29.5001 * im - 29))));

  const monthName = HIJRI_MONTH_NAMES[im - 1] || 'Muharram';
  return {
    year: iy,
    month: im,
    day: id,
    monthName,
    formatted: `${id} ${monthName} ${iy} AH`,
  };
}

// ─── Date Window Helpers ──────────────────────────────────────────────────────
export function formatISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isDateInISOWindow(todayISO: string, startISO?: string, endISO?: string): boolean {
  if (!startISO || !endISO) return false;
  const cleanStart = startISO.trim();
  const cleanEnd = endISO.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanStart) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
    return false;
  }
  return todayISO >= cleanStart && todayISO <= cleanEnd;
}

function isBuiltInActiveOnDate(
  id: BuiltInCelebrationId,
  date: Date,
  hijri: HijriDate,
  config: SeasonalEngineConfig
): boolean {
  const todayISO = formatISODate(date);
  const override = config.dateOverrides?.[id];
  if (override?.startDate && override?.endDate) {
    return isDateInISOWindow(todayISO, override.startDate, override.endDate);
  }

  const gMonth = date.getMonth() + 1;
  const gDay = date.getDate();

  switch (id) {
    case 'ramadan':
      return hijri.month === 9 && hijri.day >= 1 && hijri.day <= 30;
    case 'eid_fitr':
      return hijri.month === 10 && hijri.day >= 1 && hijri.day <= 4;
    case 'eid_adha':
      return hijri.month === 12 && hijri.day >= 9 && hijri.day <= 13;
    case 'muharram':
      return hijri.month === 1 && hijri.day >= 1 && hijri.day <= 3;
    case 'new_year':
      return (gMonth === 12 && gDay >= 30) || (gMonth === 1 && gDay <= 3);
    case 'independence':
      return (gMonth === 9 && gDay >= 29) || (gMonth === 10 && gDay <= 3);
    case 'christmas':
      return gMonth === 12 && gDay >= 20 && gDay <= 26;
    case 'anniversary': {
      const start = new Date(date.getFullYear(), (config.anniversaryMonth || 10) - 1, config.anniversaryDay || 1);
      const dur = Math.max(1, Math.min(14, config.anniversaryDurationDays || 3));
      const diffMs = date.getTime() - start.getTime();
      const diffDays = Math.floor(diffMs / 86400000);
      return diffDays >= 0 && diffDays < dur;
    }
    default:
      return false;
  }
}

export function buildCustomPreset(custom: CustomCelebration): SeasonalThemePreset {
  const accent = custom.accentColor || SEASONAL_BRAND.goldPrimary;
  return {
    id: 'custom',
    customId: custom.id,
    name: custom.name || 'Custom Celebration',
    badge: (custom.badge || custom.name || 'SPECIAL EVENT').toUpperCase(),
    title: custom.title || custom.name || 'Special Celebration',
    subtitle: custom.subtitle || 'Celebrating with ABU MAFHAL premium digital finance.',
    calendarType: 'custom',
    visualStyle: custom.visualStyle || 'fireworks_gold',
    icon: 'sparkles',
    gradientColors: ['#041036', '#0A1C4E', '#162A6A'],
    accentGold: accent,
    accentSecondary: '#E2E8F0',
    particleColors: [accent, '#FDE047', '#FFFFFF', '#CBD5E1'],
    garlandColors: [accent, '#FFFFFF', '#FDE047', '#CBD5E1'],
    decorationImageUrl: custom.decorationImageUrl,
    defaultWindowLabel: `${custom.startDate} → ${custom.endDate}`,
  };
}

function findUpcomingCelebration(config: SeasonalEngineConfig, now: Date): UpcomingCelebrationInfo | null {
  const builtInOrder: BuiltInCelebrationId[] = [
    'ramadan',
    'eid_fitr',
    'eid_adha',
    'muharram',
    'new_year',
    'independence',
    'christmas',
    'anniversary',
  ];

  const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let offset = 1; offset <= 90; offset++) {
    const probe = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offset);
    const probeISO = formatISODate(probe);
    const probeHijri = gregorianToHijri(probe, config.hijriDayOffset || 0);

    // Check custom scheduled celebrations first
    const matchedCustom = (config.customCelebrations || []).find(
      (c) => c.enabled && isDateInISOWindow(probeISO, c.startDate, c.endDate)
    );
    if (matchedCustom) {
      return {
        id: 'custom',
        name: matchedCustom.name,
        daysUntil: offset,
        startsLabel: probeISO,
      };
    }

    for (const id of builtInOrder) {
      if (isBuiltInActiveOnDate(id, probe, probeHijri, config)) {
        return {
          id,
          name: SEASONAL_PRESETS[id].name,
          daysUntil: offset,
          startsLabel: probeISO,
        };
      }
    }
  }
  return null;
}

export function resolveSeasonalState(
  config: SeasonalEngineConfig,
  now: Date = new Date()
): ResolvedSeasonalState {
  const todayISO = formatISODate(now);
  const hijriToday = gregorianToHijri(now, config.hijriDayOffset || 0);
  const upcomingCelebration = findUpcomingCelebration(config, now);

  if (!config.enabled || config.isPublished === false) {
    return {
      isActive: false,
      activeTheme: null,
      matchSource: 'disabled',
      hijriToday,
      gregorianToday: todayISO,
      upcomingCelebration,
    };
  }

  // 1. Manual Override Mode
  if (config.overrideMode === 'manual') {
    const hasManualWindow = Boolean(config.manualStartDate && config.manualEndDate);
    if (hasManualWindow && !isDateInISOWindow(todayISO, config.manualStartDate, config.manualEndDate)) {
      return {
        isActive: false,
        activeTheme: null,
        matchSource: 'none',
        hijriToday,
        gregorianToday: todayISO,
        upcomingCelebration,
      };
    }

    let preset: SeasonalThemePreset | null = null;
    if (config.manualCelebrationId === 'custom') {
      const found = (config.customCelebrations || []).find((c) => c.id === config.manualCustomId)
        || (config.customCelebrations || [])[0];
      preset = found
        ? buildCustomPreset(found)
        : buildCustomPreset({
            id: 'default_custom',
            name: 'Special Celebration',
            badge: 'SPECIAL EVENT',
            title: 'ABU MAFHAL Celebration',
            subtitle: 'Enjoy seamless, instant digital finance.',
            startDate: todayISO,
            endDate: todayISO,
            visualStyle: 'royal_anniversary',
            accentColor: SEASONAL_BRAND.goldPrimary,
            decorationImageUrl: config.customDecorationUrl,
            enabled: true,
          });
    } else {
      const base = SEASONAL_PRESETS[config.manualCelebrationId] || SEASONAL_PRESETS.new_year;
      preset = {
        ...base,
        decorationImageUrl: config.customDecorationUrl || base.decorationImageUrl,
      };
    }

    return {
      isActive: true,
      activeTheme: preset,
      matchSource: 'manual',
      hijriToday,
      gregorianToday: todayISO,
      upcomingCelebration,
    };
  }

  // 2. Auto Mode: Check Custom Admin-Scheduled Celebrations first
  const activeCustom = (config.customCelebrations || []).find(
    (c) => c.enabled && isDateInISOWindow(todayISO, c.startDate, c.endDate)
  );
  if (activeCustom) {
    return {
      isActive: true,
      activeTheme: {
        ...buildCustomPreset(activeCustom),
        decorationImageUrl: activeCustom.decorationImageUrl || config.customDecorationUrl,
      },
      matchSource: 'custom_schedule',
      hijriToday,
      gregorianToday: todayISO,
      upcomingCelebration,
    };
  }

  // 3. Auto Mode: Check Built-In Hijri & Gregorian Celebrations (with Admin date override support)
  const priorityOrder: BuiltInCelebrationId[] = [
    'eid_fitr',
    'eid_adha',
    'ramadan',
    'muharram',
    'independence',
    'new_year',
    'christmas',
    'anniversary',
  ];

  for (const id of priorityOrder) {
    if (isBuiltInActiveOnDate(id, now, hijriToday, config)) {
      const base = SEASONAL_PRESETS[id];
      const hasOverride = Boolean(config.dateOverrides?.[id]?.startDate && config.dateOverrides?.[id]?.endDate);
      return {
        isActive: true,
        activeTheme: {
          ...base,
          decorationImageUrl: config.customDecorationUrl || base.decorationImageUrl,
        },
        matchSource: hasOverride
          ? 'date_override'
          : base.calendarType === 'hijri'
          ? 'auto_hijri'
          : 'auto_gregorian',
        hijriToday,
        gregorianToday: todayISO,
        upcomingCelebration,
      };
    }
  }

  return {
    isActive: false,
    activeTheme: null,
    matchSource: 'none',
    hijriToday,
    gregorianToday: todayISO,
    upcomingCelebration,
  };
}

// ─── Remote Configuration Loader, Saver & In-Memory Pub/Sub ───────────────────
type ConfigListener = (cfg: SeasonalEngineConfig) => void;
const configListeners = new Set<ConfigListener>();

export function subscribeSeasonalConfig(listener: ConfigListener): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

function notifyConfigListeners(cfg: SeasonalEngineConfig) {
  configListeners.forEach((fn) => {
    try {
      fn(cfg);
    } catch {}
  });
}

export function normalizeSeasonalConfig(raw: any): SeasonalEngineConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SEASONAL_CONFIG };
  return {
    ...DEFAULT_SEASONAL_CONFIG,
    ...raw,
    hijriDayOffset: Math.max(-2, Math.min(2, Number(raw.hijriDayOffset) || 0)),
    dateOverrides: raw.dateOverrides && typeof raw.dateOverrides === 'object' ? raw.dateOverrides : {},
    customCelebrations: Array.isArray(raw.customCelebrations) ? raw.customCelebrations : [],
  };
}

export async function loadCachedSeasonalConfig(): Promise<SeasonalEngineConfig> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) {
      return normalizeSeasonalConfig(JSON.parse(raw));
    }
  } catch {}
  return { ...DEFAULT_SEASONAL_CONFIG };
}

export async function fetchRemoteSeasonalConfig(): Promise<SeasonalEngineConfig> {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', SEASONAL_SETTINGS_KEY)
      .maybeSingle();

    if (!error && data?.value) {
      const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      const normalized = normalizeSeasonalConfig(parsed);
      AsyncStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized)).catch(() => {});
      notifyConfigListeners(normalized);
      return normalized;
    }
  } catch {}
  return loadCachedSeasonalConfig();
}

export async function saveRemoteSeasonalConfig(
  config: SeasonalEngineConfig
): Promise<{ ok: boolean; error?: string }> {
  const payload: SeasonalEngineConfig = {
    ...normalizeSeasonalConfig(config),
    // Strictly mark published ONLY when Admin saves with enabled=true; if hidden/disabled, mark isPublished=false
    isPublished: Boolean(config.enabled),
    updatedAt: new Date().toISOString(),
  };

  try {
    // Match app_settings exact schema: { key, value (JSON string), description }
    const { error } = await supabase
      .from('app_settings')
      .upsert(
        {
          key: SEASONAL_SETTINGS_KEY,
          value: JSON.stringify(payload),
          description: 'ABU MAFHAL Smart Seasonal Celebration Engine configuration',
        },
        { onConflict: 'key' }
      );

    if (error) {
      return { ok: false, error: error.message };
    }

    // Keep legacy celebration_event_settings cleanly in sync with show_banner forced OFF
    try {
      const legacyPayload = {
        is_enabled: payload.enabled,
        event_type: payload.manualCelebrationId || 'new_year',
        event_title: '',
        event_subtitle: '',
        confetti_on_tap: payload.enableButtonEffects,
        show_banner: false,
      };
      await supabase.from('app_settings').upsert(
        {
          key: 'celebration_event_settings',
          value: JSON.stringify(legacyPayload),
          description: 'Active holiday celebration and button confetti configuration',
        },
        { onConflict: 'key' }
      );
    } catch {}

    await AsyncStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(payload)).catch(() => {});
    notifyConfigListeners(payload);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Failed to save seasonal configuration' };
  }
}

// ─── Global Lightweight Tap Burst Event Bus (Zero-Blocking) ───────────────────
type TapBurstListener = (x?: number, y?: number, force?: boolean) => void;
type FireworkListener = () => void;

let tapBurstListener: TapBurstListener | null = null;
let fireworkListener: FireworkListener | null = null;
let lastTapBurstMs = 0;

export function registerSeasonalBurstHandlers(
  onTapBurst: TapBurstListener | null,
  onFirework: FireworkListener | null
) {
  tapBurstListener = onTapBurst;
  fireworkListener = onFirework;
}

export function triggerSeasonalTapBurst(x?: number, y?: number, force = false) {
  const now = Date.now();
  if (!force && now - lastTapBurstMs < 240) return;
  lastTapBurstMs = now;
  try {
    tapBurstListener?.(x, y, force);
  } catch {}
}

export function triggerSeasonalFireworkShow() {
  try {
    fireworkListener?.();
  } catch {}
}
