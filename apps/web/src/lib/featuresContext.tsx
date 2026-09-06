import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import { Shield, Flame, Box, Pin, type LucideIcon } from "lucide-react";

/**
 * App Feature Toggles Context & Event Bus.
 *
 * Manages runtime enablement of high-level application modules:
 * - censoring: AI NSFW detection & masking studio
 * - gestureDrawing: Timed gesture sketching practice HUD & sequences
 * - blenderBridge: Real-time 3D reference pusher to Blender
 * - pinterestImport: Web pinboard scraper and downloader
 *
 * Persists user preferences to localStorage and broadcasts changes
 * across tabs via `storage` events and across decoupled components
 * via the `rv-feature-change` CustomEvent.
 */
export type FeatureId = "censoring" | "gestureDrawing" | "blenderBridge" | "pinterestImport";

export interface FeatureMeta {
  id: FeatureId;
  name: string;
  badge?: string;
  category: "AI & Privacy" | "Studio & Practice" | "Integrations";
  description: string;
  disappliedEffect: string;
  icon: LucideIcon;
  defaultEnabled: boolean;
}

export const APP_FEATURES: FeatureMeta[] = [
  {
    id: "censoring",
    name: "AI Privacy Shield & NSFW Censoring",
    badge: "AI Privacy",
    category: "AI & Privacy",
    description: "Automatic AI & manual visual privacy tools, Censor Studio, video filter tools, and sensitive content shields.",
    disappliedEffect: "When disabled, all censor buttons, badges, modals, and privacy filter toggles are completely hidden across the app, and protected copies are hidden.",
    icon: Shield,
    defaultEnabled: true,
  },
  {
    id: "gestureDrawing",
    name: "Gesture Drawing Practice Studio",
    badge: "Practice",
    category: "Studio & Practice",
    description: "Timed sketching sessions with custom intervals, image flips, and HUD launcher integration.",
    disappliedEffect: "When disabled, quick practice buttons and gesture studio shortcuts are hidden.",
    icon: Flame,
    defaultEnabled: true,
  },
  {
    id: "blenderBridge",
    name: "Blender Workspace 3D Bridge",
    badge: "Bridge",
    category: "Integrations",
    description: "Send reference images and video frames directly to Blender in real time with one click.",
    disappliedEffect: "When disabled, 'Send to Blender' action buttons and context actions are hidden.",
    icon: Box,
    defaultEnabled: true,
  },
  {
    id: "pinterestImport",
    name: "Pinterest Board Importer",
    badge: "Import",
    category: "Integrations",
    description: "Import reference boards and pins directly from Pinterest into organized library folders.",
    disappliedEffect: "When disabled, Pinterest import buttons and modals are hidden.",
    icon: Pin,
    defaultEnabled: true,
  },
];

const STORAGE_PREFIX = "reference-vault.feature.";

export function getFeatureStorageKey(id: FeatureId): string {
  return `${STORAGE_PREFIX}${id}`;
}

export function readFeatureState(id: FeatureId): boolean {
  try {
    const meta = APP_FEATURES.find((f) => f.id === id);
    const defaultValue = meta ? meta.defaultEnabled : true;
    const stored = localStorage.getItem(getFeatureStorageKey(id));
    if (stored === null) return defaultValue;
    return stored === "true";
  } catch {
    return true;
  }
}

interface FeaturesContextType {
  features: Record<FeatureId, boolean>;
  isFeatureEnabled: (id: FeatureId) => boolean;
  setFeature: (id: FeatureId, enabled: boolean) => void;
  toggleFeature: (id: FeatureId) => void;
}

const FeaturesContext = createContext<FeaturesContextType | undefined>(undefined);

export function FeaturesProvider({ children }: { children: React.ReactNode }) {
  const [features, setFeatures] = useState<Record<FeatureId, boolean>>(() => {
    const state = {} as Record<FeatureId, boolean>;
    for (const item of APP_FEATURES) {
      state[item.id] = readFeatureState(item.id);
    }
    return state;
  });

  const setFeature = useCallback((id: FeatureId, enabled: boolean) => {
    setFeatures((prev) => {
      if (prev[id] === enabled) return prev;
      return { ...prev, [id]: enabled };
    });
    try {
      localStorage.setItem(getFeatureStorageKey(id), String(enabled));
      window.dispatchEvent(
        new CustomEvent("rv-feature-change", { detail: { id, enabled } })
      );
    } catch {
      // Safe to ignore: localStorage is unavailable in private browsing or restricted iframes
    }
  }, []);

  const toggleFeature = useCallback(
    (id: FeatureId) => {
      setFeatures((prev) => {
        const next = !prev[id];
        try {
          localStorage.setItem(getFeatureStorageKey(id), String(next));
          window.dispatchEvent(
            new CustomEvent("rv-feature-change", { detail: { id, enabled: next } })
          );
        } catch {
          // Safe to ignore: localStorage is unavailable in private browsing or restricted iframes
        }
        return { ...prev, [id]: next };
      });
    },
    []
  );

  const isFeatureEnabled = useCallback(
    (id: FeatureId): boolean => {
      return features[id] ?? true;
    },
    [features]
  );

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key && e.key.startsWith(STORAGE_PREFIX)) {
        const featId = e.key.replace(STORAGE_PREFIX, "") as FeatureId;
        if (APP_FEATURES.some((f) => f.id === featId)) {
          setFeatures((prev) => ({
            ...prev,
            [featId]: e.newValue === "true",
          }));
        }
      }
    };

    const handleCustomChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ id: FeatureId; enabled: boolean }>;
      if (customEvent.detail && customEvent.detail.id) {
        setFeatures((prev) => ({
          ...prev,
          [customEvent.detail.id]: customEvent.detail.enabled,
        }));
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("rv-feature-change", handleCustomChange);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("rv-feature-change", handleCustomChange);
    };
  }, []);

  const contextValue = useMemo(
    () => ({
      features,
      isFeatureEnabled,
      setFeature,
      toggleFeature,
    }),
    [features, isFeatureEnabled, setFeature, toggleFeature]
  );

  return (
    <FeaturesContext.Provider value={contextValue}>
      {children}
    </FeaturesContext.Provider>
  );
}

export function useFeatures() {
  const context = useContext(FeaturesContext);
  if (!context) {
    throw new Error("useFeatures must be used within a FeaturesProvider");
  }
  return context;
}

export function useFeature(id: FeatureId): boolean {
  const context = useContext(FeaturesContext);
  if (!context) {
    return readFeatureState(id);
  }
  return context.isFeatureEnabled(id);
}
