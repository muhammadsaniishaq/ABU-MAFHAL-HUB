import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { AccessibilityInfo, AppState, AppStateStatus, Platform } from 'react-native';
import { supabase } from '../services/supabase';
import {
  DEFAULT_SEASONAL_CONFIG,
  ResolvedSeasonalState,
  SEASONAL_SETTINGS_KEY,
  SeasonalEngineConfig,
  fetchRemoteSeasonalConfig,
  loadCachedSeasonalConfig,
  normalizeSeasonalConfig,
  resolveSeasonalState,
  subscribeSeasonalConfig,
  triggerSeasonalFireworkShow,
  triggerSeasonalTapBurst,
} from '../services/seasonalEngine';

interface SeasonalContextValue extends ResolvedSeasonalState {
  config: SeasonalEngineConfig;
  isReducedMotion: boolean;
  isAppActive: boolean;
  canAnimate: boolean;
  triggerTapBurst: (x?: number, y?: number, force?: boolean) => void;
  triggerFireworkShow: () => void;
  refreshConfig: () => Promise<void>;
}

const SeasonalContext = createContext<SeasonalContextValue | null>(null);

export function SeasonalProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SeasonalEngineConfig>(DEFAULT_SEASONAL_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [isReducedMotion, setIsReducedMotion] = useState(false);
  const [isAppActive, setIsAppActive] = useState(true);
  const [clockTick, setClockTick] = useState(() => Date.now());

  // 1. Respect system Reduced Motion accessibility setting
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setIsReducedMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setIsReducedMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  // 2. Pause animations when app moves to background to save battery & CPU
  useEffect(() => {
    const handleState = (nextState: AppStateStatus) => {
      const active = nextState === 'active';
      setIsAppActive(active);
      if (active) {
        // Re-evaluate date window whenever user returns to app
        setClockTick(Date.now());
      }
    };
    const sub = AppState.addEventListener('change', handleState);
    return () => sub.remove();
  }, []);

  // 3. Load cached config immediately, then fetch live remote config + subscribe to Realtime
  const refreshConfig = useCallback(async () => {
    const fresh = await fetchRemoteSeasonalConfig();
    setConfig(fresh);
    setClockTick(Date.now());
  }, []);

  useEffect(() => {
    let mounted = true;
    loadCachedSeasonalConfig().then((cached) => {
      if (mounted) {
        setConfig(cached);
        setConfigLoaded(true);
      }
    });
    fetchRemoteSeasonalConfig().then((remote) => {
      if (mounted) {
        setConfig(remote);
        setConfigLoaded(true);
      }
    });

    const unsubLocal = subscribeSeasonalConfig((nextCfg) => {
      if (mounted) {
        setConfig(nextCfg);
        setClockTick(Date.now());
      }
    });

    const channel = supabase
      .channel('seasonal_engine_live_sync')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `key=eq.${SEASONAL_SETTINGS_KEY}`,
        },
        (payload: any) => {
          if (payload?.new?.value && mounted) {
            try {
              const raw =
                typeof payload.new.value === 'string'
                  ? JSON.parse(payload.new.value)
                  : payload.new.value;
              setConfig(normalizeSeasonalConfig(raw));
              setClockTick(Date.now());
            } catch {}
          }
        }
      )
      .subscribe();

    // Auto-check calendar rollover every 15 minutes so celebrations activate/deactivate automatically
    const rolloverTimer = setInterval(() => {
      setClockTick(Date.now());
    }, 15 * 60 * 1000);

    return () => {
      mounted = false;
      unsubLocal();
      clearInterval(rolloverTimer);
      supabase.removeChannel(channel);
    };
  }, []);

  const resolved = useMemo(
    () =>
      configLoaded
        ? resolveSeasonalState(config, new Date(clockTick))
        : resolveSeasonalState({ ...DEFAULT_SEASONAL_CONFIG, enabled: false, isPublished: false }, new Date(clockTick)),
    [config, configLoaded, clockTick]
  );

  const canAnimate = resolved.isActive && !isReducedMotion && isAppActive;

  const triggerTapBurst = useCallback(
    (x?: number, y?: number, force = false) => {
      if (!force) {
        if (!resolved.isActive || !config.enableButtonEffects || isReducedMotion || !isAppActive) {
          return;
        }
      }
      if (Platform.OS === 'web' && isReducedMotion) return;
      triggerSeasonalTapBurst(x, y, force);
    },
    [resolved.isActive, config.enableButtonEffects, isReducedMotion, isAppActive]
  );

  const value = useMemo<SeasonalContextValue>(
    () => ({
      ...resolved,
      config,
      isReducedMotion,
      isAppActive,
      canAnimate,
      triggerTapBurst,
      triggerFireworkShow: triggerSeasonalFireworkShow,
      refreshConfig,
    }),
    [resolved, config, isReducedMotion, isAppActive, canAnimate, triggerTapBurst, refreshConfig]
  );

  return <SeasonalContext.Provider value={value}>{children}</SeasonalContext.Provider>;
}

export function useSeasonalCelebration(): SeasonalContextValue {
  const ctx = useContext(SeasonalContext);
  if (!ctx) {
    const fallbackResolved = resolveSeasonalState(DEFAULT_SEASONAL_CONFIG);
    return {
      ...fallbackResolved,
      config: DEFAULT_SEASONAL_CONFIG,
      isReducedMotion: false,
      isAppActive: true,
      canAnimate: false,
      triggerTapBurst: () => {},
      triggerFireworkShow: () => {},
      refreshConfig: async () => {},
    };
  }
  return ctx;
}
