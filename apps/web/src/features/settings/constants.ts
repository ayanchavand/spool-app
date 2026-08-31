import type { SortMediaAspectPreset } from "@reference-vault/shared";
import type { PresetSchema, SortPresetOption } from "./types";

export const showTitleInListKey = "reference-vault.show-title-in-list";
export const showTitleInBoardKey = "reference-vault.show-title-in-board";
export const focusBlurEnabledKey = "reference-vault.focus-blur-enabled";
export const defaultCensorStyleKey = "reference-vault.default-censor-style";
export const censorStyleOptionsKey = "reference-vault.censor-style-options";
export const onlyCensoredKey = "rv_clip_feed_only_censored";
export const featureCensoringKey = "reference-vault.feature.censoring";

export const PRESET_SCHEMAS: PresetSchema[] = [
  {
    name: "Lighting Setup",
    type: "video",
    isMulti: true,
    values: ["Daylight", "Golden Hour", "Neon / Cyberpunk", "Moody Low-Key", "High-Key Studio", "Practical Lights"],
    description: "Atmospheric and illumination styles across full videos",
  },
  {
    name: "Camera Motion",
    type: "clip",
    isMulti: false,
    values: ["Static / Fixed", "Pan / Tilt", "Tracking / Dolly", "Handheld", "FPV Drone", "Zoom"],
    description: "Camera movement and dynamic framing for clips",
  },
  {
    name: "Shot Type",
    type: "clip",
    isMulti: false,
    values: ["Wide / Extreme Wide", "Medium Shot", "Close-Up (CU)", "Extreme Close-Up (ECU)", "Over the Shoulder (OTS)"],
    description: "Framing distance and composition classification",
  },
  {
    name: "Color Palette & Tone",
    type: "video",
    isMulti: true,
    values: ["Teal & Orange", "Monochrome / B&W", "Warm Film Grain", "Desaturated Noir", "Vibrant Cyber", "Pastel Soft"],
    description: "Color grade, mood, and aesthetic signatures",
  },
];

export const SORT_PRESET_OPTIONS: SortPresetOption[] = [
  {
    id: "breast_only",
    title: "Breast Only Nudity",
    badge: "Topless",
    defaultFolder: "breast_only",
    icon: "👙",
    description: "Detects topless / breast nudity only (nipple present, zero genital or sexual detections).",
    ruleSummary: "nipple ONLY (no vagina, penis, anus, make_love)",
  },
  {
    id: "breast_and_vagina",
    title: "Breast & Vagina Only",
    badge: "Female Full Nude",
    defaultFolder: "breast_and_vagina",
    icon: "🌸",
    description: "Detects female nudity combining breast and vaginal regions (zero male genitalia or sexual acts).",
    ruleSummary: "nipple + vagina ONLY (no penis, make_love)",
  },
  {
    id: "breast_and_penis",
    title: "Breast & Penis Only",
    badge: "Male/Trans Full",
    defaultFolder: "breast_and_penis",
    icon: "🔥",
    description: "Detects nudity combining breast/chest with male genitalia (zero vaginal or sexual act detections).",
    ruleSummary: "nipple + penis ONLY (no vagina, make_love)",
  },
  {
    id: "genitals_only",
    title: "Genitals Only (Lower Body)",
    badge: "Genital Focus",
    defaultFolder: "genitals_only",
    icon: "🍑",
    description: "Detects lower-body genital nudity (penis or vagina present, zero breast/nipple detections).",
    ruleSummary: "vagina OR penis (no nipple)",
  },
  {
    id: "sexual_acts",
    title: "Explicit Sexual Acts",
    badge: "Erotic Action",
    defaultFolder: "sexual_acts",
    icon: "🔞",
    description: "Detects interactive erotic and explicit sexual encounters (make_love class present).",
    ruleSummary: "make_love present",
  },
  {
    id: "custom",
    title: "Custom Aspect Rule",
    badge: "Advanced",
    defaultFolder: "custom_aspect",
    icon: "⚙️",
    description: "Specify custom combinations of required and excluded anatomical classes.",
    ruleSummary: "Custom multi-class rules & match mode",
  },
];

export const HOVER_DELAY_OPTIONS: { label: string; value: number }[] = [
  { label: "Instant (0s)", value: 0 },
  { label: "1 second", value: 1000 },
  { label: "2 seconds", value: 2000 },
  { label: "3 seconds (default)", value: 3000 },
  { label: "4 seconds", value: 4000 },
  { label: "5 seconds", value: 5000 },
];
