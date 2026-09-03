import type {
  CensorPreset,
  CensorPresetConfig,
} from "@reference-vault/shared";
import { DEFAULT_STYLE_OPTIONS } from "./CensorStyleCustomizer";

export const BUILTIN_CENSOR_PRESETS: CensorPreset[] = [
  {
    id: "builtin_jav_mosaic",
    name: "JAV Classic Mosaic",
    description: "Standard pixel mosaic for genitals & insertions with adaptive contouring",
    icon: "👾",
    isBuiltin: true,
    config: {
      style: "pixelate",
      shape: "ellipse",
      targets: ["genitals"],
      scale: 1.0,
      margin: 0.10,
      feather: 0.15,
      adaptive: true,
      styleOptions: {
        ...(DEFAULT_STYLE_OPTIONS["pixelate"] || {}),
        pixelSize: 18,
      },
    },
  },
  {
    id: "builtin_subtle_blur",
    name: "Subtle Natural Blur",
    description: "Soft feathered Gaussian blur across all detected anatomy",
    icon: "🌫️",
    isBuiltin: true,
    config: {
      style: "blur",
      shape: "ellipse",
      targets: ["all"],
      scale: 1.0,
      margin: 0.12,
      feather: 0.35,
      adaptive: true,
      styleOptions: {
        ...(DEFAULT_STYLE_OPTIONS["blur"] || {}),
        blurRadius: 40,
      },
    },
  },
  {
    id: "builtin_frosted_glass",
    name: "Frosted Glass",
    description: "Textured icy glass refraction with smooth edges",
    icon: "🧊",
    isBuiltin: true,
    config: {
      style: "frosted_glass",
      shape: "ellipse",
      targets: ["all"],
      scale: 1.0,
      margin: 0.10,
      feather: 0.25,
      adaptive: true,
      styleOptions: DEFAULT_STYLE_OPTIONS["frosted_glass"] || {},
    },
  },
  {
    id: "builtin_solid_blackout",
    name: "Solid Blackout",
    description: "Total opaque solid blocking for complete censorship coverage",
    icon: "⬛",
    isBuiltin: true,
    config: {
      style: "blackout",
      shape: "rect",
      targets: ["all"],
      scale: 1.15,
      margin: 0.20,
      feather: 0.0,
      adaptive: false,
      styleOptions: DEFAULT_STYLE_OPTIONS["blackout"] || {},
    },
  },
  {
    id: "builtin_manga_halftone",
    name: "Manga Halftone",
    description: "Stylized comic dot matrix halftone aesthetic",
    icon: "📰",
    isBuiltin: true,
    config: {
      style: "halftone",
      shape: "ellipse",
      targets: ["all"],
      scale: 1.0,
      margin: 0.12,
      feather: 0.20,
      adaptive: true,
      styleOptions: DEFAULT_STYLE_OPTIONS["halftone"] || {},
    },
  },
  {
    id: "builtin_cyber_glitch",
    name: "Cyber Glitch",
    description: "Cyberpunk RGB color channel shift & horizontal slice distortion",
    icon: "⚡",
    isBuiltin: true,
    config: {
      style: "glitch",
      shape: "rect",
      targets: ["all"],
      scale: 1.05,
      margin: 0.15,
      feather: 0.10,
      adaptive: false,
      styleOptions: DEFAULT_STYLE_OPTIONS["glitch"] || {},
    },
  },
  {
    id: "builtin_breasts_blur",
    name: "Breasts Only Blur",
    description: "Feathered Gaussian blur targeted exclusively at nipples & breasts",
    icon: "👙",
    isBuiltin: true,
    config: {
      style: "blur",
      shape: "ellipse",
      targets: ["nipples"],
      scale: 1.0,
      margin: 0.10,
      feather: 0.30,
      adaptive: true,
      styleOptions: DEFAULT_STYLE_OPTIONS["blur"] || {},
    },
  },
  {
    id: "builtin_genitals_mosaic",
    name: "Genitals Only Mosaic",
    description: "Adaptive mosaic targeted exclusively at genitals and penetrations",
    icon: "🛡️",
    isBuiltin: true,
    config: {
      style: "pixelate",
      shape: "ellipse",
      targets: ["genitals"],
      scale: 1.0,
      margin: 0.10,
      feather: 0.15,
      adaptive: true,
      styleOptions: DEFAULT_STYLE_OPTIONS["pixelate"] || {},
    },
  },
];

const STORAGE_KEY_PRESETS = "reference-vault.censor-presets";
const STORAGE_KEY_ACTIVE_PRESET = "reference-vault.active-censor-preset";

/**
 * Loads all built-in and user custom presets from localStorage.
 */
export function loadCensorPresets(): CensorPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS);
    if (!raw) {
      return [...BUILTIN_CENSOR_PRESETS];
    }
    const custom: CensorPreset[] = JSON.parse(raw);
    if (!Array.isArray(custom)) {
      return [...BUILTIN_CENSOR_PRESETS];
    }
    return [...BUILTIN_CENSOR_PRESETS, ...custom];
  } catch {
    return [...BUILTIN_CENSOR_PRESETS];
  }
}

/**
 * Saves a new custom censor preset to localStorage.
 */
export function saveCensorPreset(
  name: string,
  config: CensorPresetConfig,
  icon: string = "⚙️",
  description?: string
): CensorPreset {
  const newPreset: CensorPreset = {
    id: `custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    name: name.trim() || "Custom Preset",
    description: description?.trim() || "User defined censor preset",
    icon,
    isBuiltin: false,
    config: JSON.parse(JSON.stringify(config)),
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS);
    const existing: CensorPreset[] = raw ? JSON.parse(raw) : [];
    const updated = [...existing.filter((p) => p.id !== newPreset.id), newPreset];
    localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(updated));
    setLastUsedPresetId(newPreset.id);
  } catch (err) {
    console.error("Failed to save censor preset:", err);
  }

  return newPreset;
}

/**
 * Deletes a custom preset by ID.
 */
export function deleteCensorPreset(id: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS);
    if (!raw) return;
    const existing: CensorPreset[] = JSON.parse(raw);
    const updated = existing.filter((p) => p.id !== id);
    localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(updated));
  } catch (err) {
    console.error("Failed to delete censor preset:", err);
  }
}

/**
 * Retrieves the last used preset ID from localStorage.
 */
export function getLastUsedPresetId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_PRESET) || "builtin_jav_mosaic";
  } catch {
    return "builtin_jav_mosaic";
  }
}

/**
 * Saves the active preset ID to localStorage.
 */
export function setLastUsedPresetId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_ACTIVE_PRESET, id);
  } catch {
    // Ignore
  }
}

/**
 * Compares current config against a preset config to check if settings were modified.
 */
export function isConfigMatchingPreset(
  current: CensorPresetConfig,
  preset: CensorPreset
): boolean {
  const p = preset.config;
  if (current.style !== p.style) return false;
  if (current.shape !== p.shape) return false;
  if (current.scale !== p.scale) return false;
  if (Math.abs(current.margin - p.margin) > 0.01) return false;
  if (Math.abs(current.feather - p.feather) > 0.01) return false;
  if (current.adaptive !== p.adaptive) return false;

  const curTargets = [...(current.targets || [])].sort().join(",");
  const pTargets = [...(p.targets || [])].sort().join(",");
  if (curTargets !== pTargets) return false;

  return true;
}
