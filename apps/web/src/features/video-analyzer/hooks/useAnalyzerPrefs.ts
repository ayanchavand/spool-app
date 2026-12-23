import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_VIEW_FILTERS,
  type CompositionGuidesConfig,
  type InspectorTab,
  type OnionSkinConfig,
  type PlaybackCadence,
  type ViewFilters,
} from "../types";

/**
 * Per-viewer analyzer preferences (guides, onion skin, playback, drawing defaults, filters,
 * panel layout). Stored in localStorage as a convenience only: every read/write is guarded,
 * and the analyzer works with defaults when storage is unavailable.
 */
export interface AnalyzerPrefs {
  guides: CompositionGuidesConfig;
  onionSkin: OnionSkinConfig;
  playRate: number;
  cadence: PlaybackCadence;
  isMuted: boolean;
  drawColor: string;
  strokeSize: number;
  filters: ViewFilters;
  inspectorOpen: boolean;
  inspectorTab: InspectorTab;
  inspectorWidth: number;
  showFilmstrip: boolean;
  timecodeMode: "time" | "frames";
}

export const DEFAULT_ANALYZER_PREFS: AnalyzerPrefs = {
  guides: {
    centerCrosshair: false,
    ruleOfThirds: false,
    horizonLine: false,
    horizonY: 0.5,
    goldenRatio: false,
    goldenSpiral: false,
    spiralRotation: 0,
    diagonals: false,
    letterbox: "off",
  },
  onionSkin: {
    enabled: true,
    mode: "frames",
    ghostVideo: false,
    prevFrames: 1,
    nextFrames: 1,
    prevColor: "#f43f5e",
    nextColor: "#06b6d4",
    opacity: 0.35,
  },
  playRate: 1,
  cadence: 1,
  isMuted: true,
  drawColor: "#ef4444",
  strokeSize: 4,
  filters: DEFAULT_VIEW_FILTERS,
  inspectorOpen: true,
  inspectorTab: "frame",
  inspectorWidth: 320,
  showFilmstrip: true,
  timecodeMode: "time",
};

const STORAGE_KEY = "spool.analyzer.prefs.v1";

function readPrefs(): AnalyzerPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ANALYZER_PREFS;
    const parsed = JSON.parse(raw) as Partial<AnalyzerPrefs>;
    // Shallow-merge nested objects so newly added fields keep their defaults.
    return {
      ...DEFAULT_ANALYZER_PREFS,
      ...parsed,
      guides: { ...DEFAULT_ANALYZER_PREFS.guides, ...(parsed.guides ?? {}) },
      onionSkin: { ...DEFAULT_ANALYZER_PREFS.onionSkin, ...(parsed.onionSkin ?? {}) },
      filters: { ...DEFAULT_ANALYZER_PREFS.filters, ...(parsed.filters ?? {}) },
    };
  } catch {
    return DEFAULT_ANALYZER_PREFS;
  }
}

type Updater<T> = T | ((prev: T) => T);

export function useAnalyzerPrefs() {
  const [prefs, setPrefs] = useState<AnalyzerPrefs>(readPrefs);
  const firstRenderRef = useRef(true);

  // Debounced persistence.
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        // Storage unavailable (private window, blocked site data): prefs stay in memory.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [prefs]);

  /** Typed setter for one preference key; accepts a value or an updater function. */
  const setPref = useCallback(<K extends keyof AnalyzerPrefs>(key: K, value: Updater<AnalyzerPrefs[K]>) => {
    setPrefs((prev) => {
      const next =
        typeof value === "function" ? (value as (p: AnalyzerPrefs[K]) => AnalyzerPrefs[K])(prev[key]) : value;
      if (Object.is(next, prev[key])) return prev;
      return { ...prev, [key]: next };
    });
  }, []);

  return { prefs, setPref };
}
