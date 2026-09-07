import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeId =
  | "obsidian-violet"
  | "cyber-neon"
  | "midnight-amber"
  | "crimson-dusk"
  | "titanium-minimal"
  | "monochrome-light"
  | "monochrome-dark";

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
    name: "Obsidian Violet",
    description: "Deep obsidian purple-black base with electric amethyst & glowing cyan accents.",
    primaryColor: "#8B5CF6",
    accentGradient: "linear-gradient(135deg, #A855F7 0%, #6366F1 50%, #06B6D4 100%)",
    bgPreview: "#0B0C16",
  },
  {
    id: "cyber-neon",
    name: "Cyber Neon",
    description: "Deep emerald slate base with high-octane mint-neon & cyber cyan highlights.",
    primaryColor: "#10B981",
    accentGradient: "linear-gradient(135deg, #34D399 0%, #059669 50%, #06B6D4 100%)",
    bgPreview: "#091210",
  },
  {
    id: "midnight-amber",
    name: "Midnight Amber",
    description: "Sleek charcoal dark chrome with warm gold & champagne amber glow.",
    primaryColor: "#F59E0B",
    accentGradient: "linear-gradient(135deg, #FBBF24 0%, #F59E0B 50%, #D97706 100%)",
    bgPreview: "#0F0F12",
  },
  {
    id: "crimson-dusk",
    name: "Crimson Dusk",
    description: "Deep ruby dusk with electric coral & fiery crimson accents.",
    primaryColor: "#F43F5E",
    accentGradient: "linear-gradient(135deg, #FB7185 0%, #E11D48 50%, #FF6B00 100%)",
    bgPreview: "#120A0E",
  },
  {
    id: "titanium-minimal",
    name: "Titanium Minimal",
    description: "Apple-inspired clean charcoal titanium with crisp electric sapphire accent.",
    primaryColor: "#3B82F6",
    accentGradient: "linear-gradient(135deg, #60A5FA 0%, #2563EB 100%)",
    bgPreview: "#111318",
  },
  {
    id: "monochrome-light",
    name: "Monochrome Light",
    description: "Classic high-clarity black and white minimal light theme with zero color accents.",
    primaryColor: "#000000",
    accentGradient: "linear-gradient(135deg, #000000 0%, #222222 50%, #444444 100%)",
    bgPreview: "#FFFFFF",
  },
  {
    id: "monochrome-dark",
    name: "Monochrome Dark",
    description: "Classic obsidian black and white minimal dark theme with crisp silver-white contrast.",
    primaryColor: "#FFFFFF",
    accentGradient: "linear-gradient(135deg, #FFFFFF 0%, #F0F0F2 50%, #D4D4D8 100%)",
    bgPreview: "#000000",
  },
];

const STORAGE_KEY = "reference-vault.theme-id";

interface ThemeContextType {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  themeMeta: ThemeMeta;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && THEME_PRESETS.some((t) => t.id === saved)) {
        return saved as ThemeId;
      }
    } catch {
      // Safe fallback: private browsing or strict cookies may block localStorage access
    }
    return "obsidian-violet";
  });

  const setTheme = (newTheme: ThemeId) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem(STORAGE_KEY, newTheme);
    } catch {
      // Non-critical: theme will remain in React state for the current session
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const themeMeta: ThemeMeta = THEME_PRESETS.find((t) => t.id === theme) || THEME_PRESETS[0]!;

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themeMeta }}>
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
