import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeId =
  | "obsidian-violet"
  | "oled-black"
  | "cyber-neon"
  | "midnight-amber"
  | "crimson-dusk"
  | "titanium-minimal"
  | "monochrome-light"
  | "monochrome-dark"
  | "studio-espresso";

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  primaryColor: string;
  accentGradient: string;
  bgPreview: string;
}

export const THEME_PRESETS: ThemeMeta[] = [
  {
    id: "obsidian-violet",
    name: "Obsidian Slate",
    description: "Deep obsidian dark charcoal base with crisp refined slate-teal accents.",
    primaryColor: "#7fb0bf",
    accentGradient: "#7fb0bf",
    bgPreview: "#0B0C16",
  },
  {
    id: "oled-black",
    name: "OLED Pitch Black",
    description: "True pure #000000 pitch-black background with ultra-high contrast dark graphite surfaces and electric cyan accents.",
    primaryColor: "#00F0FF",
    accentGradient: "#00F0FF",
    bgPreview: "#000000",
  },
  {
    id: "cyber-neon",
    name: "Cyber Neon",
    description: "Deep emerald slate base with high-octane mint-neon & cyber cyan highlights.",
    primaryColor: "#10B981",
    accentGradient: "#10B981",
    bgPreview: "#091210",
  },
  {
    id: "midnight-amber",
    name: "Midnight Amber",
    description: "Sleek charcoal dark chrome with warm gold & champagne amber glow.",
    primaryColor: "#F59E0B",
    accentGradient: "#F59E0B",
    bgPreview: "#0F0F12",
  },
  {
    id: "crimson-dusk",
    name: "Crimson Dusk",
    description: "Deep ruby dusk with electric coral & fiery crimson accents.",
    primaryColor: "#F43F5E",
    accentGradient: "#F43F5E",
    bgPreview: "#120A0E",
  },
  {
    id: "titanium-minimal",
    name: "Titanium Minimal",
    description: "Apple-inspired clean charcoal titanium with crisp electric sapphire accent.",
    primaryColor: "#3B82F6",
    accentGradient: "#3B82F6",
    bgPreview: "#111318",
  },
  {
    id: "monochrome-light",
    name: "Monochrome Light",
    description: "Classic high-clarity black and white minimal light theme with zero color accents.",
    primaryColor: "#000000",
    accentGradient: "#000000",
    bgPreview: "#FFFFFF",
  },
  {
    id: "monochrome-dark",
    name: "Monochrome Dark",
    description: "Classic obsidian black and white minimal dark theme with crisp silver-white contrast.",
    primaryColor: "#FFFFFF",
    accentGradient: "#FFFFFF",
    bgPreview: "#000000",
  },
  {
    id: "studio-espresso",
    name: "Studio Espresso",
    description: "Rich roasted cacao & warm basalt chrome with burnished copper & champagne accents.",
    primaryColor: "#EA580C",
    accentGradient: "#EA580C",
    bgPreview: "#100D0B",
  },
];

const THEME_STORAGE_KEY = "reference-vault.theme-id";
const OLED_STORAGE_KEY = "reference-vault.oled-mode-enabled";
const MONO_STORAGE_KEY = "reference-vault.mono-mode";
const MONO_PROFILE_STORAGE_KEY = "reference-vault.mono-profile";

export type MonoMode = "off" | "media" | "full";
export type MonoProfile = "standard" | "matte" | "warm" | "silhouette";

export interface MonoProfileMeta {
  id: MonoProfile;
  name: string;
  shortName: string;
  description: string;
  sensoryFocus: string;
}

export const MONO_PROFILES: MonoProfileMeta[] = [
  {
    id: "standard",
    name: "Standard B&W",
    shortName: "Standard",
    description: "Pure grayscale with 100% natural contrast.",
    sensoryFocus: "Value checking & luminance balance",
  },
  {
    id: "matte",
    name: "Matte E-Paper",
    shortName: "Matte",
    description: "Low-contrast newsprint tone. Eliminates harsh glares, flaring, and flicker shock.",
    sensoryFocus: "Anti-glare & eye-strain reduction",
  },
  {
    id: "warm",
    name: "Warm E-Ink",
    shortName: "Warm",
    description: "Amber/sepia tint with compressed contrast. Blocks stimulating cold blue-white light.",
    sensoryFocus: "Night sessions & sensory soothing",
  },
  {
    id: "silhouette",
    name: "Soft Silhouette",
    shortName: "Soft",
    description: "1px squint defocus blur over muted grayscale. Drops high-frequency noise & micro-textures.",
    sensoryFocus: "Gestures, silhouettes & major masses",
  },
];

interface ThemeContextType {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  themeMeta: ThemeMeta;
  isOledMode: boolean;
  setIsOledMode: (enabled: boolean) => void;
  toggleOledMode: () => void;
  monoMode: MonoMode;
  setMonoMode: (mode: MonoMode) => void;
  cycleMonoMode: () => MonoMode;
  monoProfile: MonoProfile;
  setMonoProfile: (profile: MonoProfile) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved && THEME_PRESETS.some((t) => t.id === saved)) {
        return saved as ThemeId;
      }
    } catch {
      // Safe fallback: private browsing or strict cookies may block localStorage access
    }
    return "obsidian-violet";
  });

  const [isOledMode, setIsOledModeState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OLED_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [monoMode, setMonoModeState] = useState<MonoMode>(() => {
    try {
      const saved = localStorage.getItem(MONO_STORAGE_KEY);
      if (saved === "media" || saved === "full") {
        return saved as MonoMode;
      }
    } catch {}
    return "off";
  });

  const [monoProfile, setMonoProfileState] = useState<MonoProfile>(() => {
    try {
      const saved = localStorage.getItem(MONO_PROFILE_STORAGE_KEY);
      if (saved && MONO_PROFILES.some((p) => p.id === saved)) {
        return saved as MonoProfile;
      }
    } catch {}
    return "standard";
  });

  const setTheme = (newTheme: ThemeId) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, newTheme);
    } catch {}
  };

  const setIsOledMode = (enabled: boolean) => {
    setIsOledModeState(enabled);
    try {
      localStorage.setItem(OLED_STORAGE_KEY, String(enabled));
    } catch {}
    window.dispatchEvent(new CustomEvent("oled-mode-changed", { detail: enabled }));
  };

  const toggleOledMode = () => {
    setIsOledMode(!isOledMode);
  };

  const setMonoMode = (mode: MonoMode) => {
    setMonoModeState(mode);
    try {
      localStorage.setItem(MONO_STORAGE_KEY, mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("mono-mode-changed", { detail: mode }));
  };

  const cycleMonoMode = (): MonoMode => {
    let next: MonoMode = "off";
    if (monoMode === "off") next = "media";
    else if (monoMode === "media") next = "full";
    else next = "off";
    setMonoMode(next);
    return next;
  };

  const setMonoProfile = (profile: MonoProfile) => {
    setMonoProfileState(profile);
    try {
      localStorage.setItem(MONO_PROFILE_STORAGE_KEY, profile);
    } catch {}
    window.dispatchEvent(new CustomEvent("mono-profile-changed", { detail: profile }));
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute("data-oled", isOledMode ? "true" : "false");
  }, [isOledMode]);

  useEffect(() => {
    document.documentElement.setAttribute("data-mono", monoMode);
  }, [monoMode]);

  useEffect(() => {
    document.documentElement.setAttribute("data-mono-profile", monoProfile);
  }, [monoProfile]);

  const themeMeta: ThemeMeta = THEME_PRESETS.find((t) => t.id === theme) || THEME_PRESETS[0]!;

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        themeMeta,
        isOledMode,
        setIsOledMode,
        toggleOledMode,
        monoMode,
        setMonoMode,
        cycleMonoMode,
        monoProfile,
        setMonoProfile,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
