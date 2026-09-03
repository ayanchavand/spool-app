import { getPaletteSync } from "colorthief";

export interface RGBColor {
  r: number;
  g: number;
  b: number;
}

export interface HSLColor {
  h: number;
  s: number;
  l: number;
}

export interface OKLCHColor {
  l: number; // 0..1
  c: number; // 0..~0.37
  h: number; // 0..360
}

export interface ColorFormats {
  hex: string;
  rgb: RGBColor;
  hsl: HSLColor;
  oklch: OKLCHColor;
  formattedRgb: string;
  formattedHsl: string;
  formattedOklch: string;
}

// ----------------------------------------------------------------------
// Color Space Conversions
// ----------------------------------------------------------------------

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): RGBColor {
  let c = hex.replace(/^#/, "");
  if (c.length === 3) {
    c = c.split("").map((x) => x + x).join("");
  }
  const num = parseInt(c, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHsl(r: number, g: number, b: number): HSLColor {
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      case bNorm:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb(h: number, s: number, l: number): RGBColor {
  const hNorm = h / 360;
  const sNorm = s / 100;
  const lNorm = l / 100;

  if (sNorm === 0) {
    const v = Math.round(lNorm * 255);
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tAdj = t;
    if (tAdj < 0) tAdj += 1;
    if (tAdj > 1) tAdj -= 1;
    if (tAdj < 1 / 6) return p + (q - p) * 6 * tAdj;
    if (tAdj < 1 / 2) return q;
    if (tAdj < 2 / 3) return p + (q - p) * (2 / 3 - tAdj) * 6;
    return p;
  };

  const q = lNorm < 0.5 ? lNorm * (1 + sNorm) : lNorm + sNorm - lNorm * sNorm;
  const p = 2 * lNorm - q;

  const r = hue2rgb(p, q, hNorm + 1 / 3);
  const g = hue2rgb(p, q, hNorm);
  const b = hue2rgb(p, q, hNorm - 1 / 3);

  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  };
}

// Convert sRGB (0..255) to OKLCH
export function rgbToOklch(r: number, g: number, b: number): OKLCHColor {
  const sR = r / 255;
  const sG = g / 255;
  const sB = b / 255;

  const rLin = sR > 0.04045 ? Math.pow((sR + 0.055) / 1.055, 2.4) : sR / 12.92;
  const gLin = sG > 0.04045 ? Math.pow((sG + 0.055) / 1.055, 2.4) : sG / 12.92;
  const bLin = sB > 0.04045 ? Math.pow((sB + 0.055) / 1.055, 2.4) : sB / 12.92;

  const l = 0.4122214708 * rLin + 0.5363325363 * gLin + 0.0514459929 * bLin;
  const m = 0.2119034982 * rLin + 0.6806995451 * gLin + 0.1073969566 * bLin;
  const s = 0.0883024619 * rLin + 0.2817188376 * gLin + 0.6299787005 * bLin;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  const L = 0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot;
  const a = 1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot;
  const bOk = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.8086757973 * sRoot;

  const C = Math.sqrt(a * a + bOk * bOk);
  let H = (Math.atan2(bOk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return {
    l: Number(L.toFixed(4)),
    c: Number(C.toFixed(4)),
    h: Number(H.toFixed(1)),
  };
}

// Convert OKLCH to sRGB (0..255)
export function oklchToRgb(l: number, c: number, h: number): RGBColor {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const bOk = c * Math.sin(rad);

  const lRoot = l + 0.3963377774 * a + 0.2158037573 * bOk;
  const mRoot = l - 0.1055613458 * a - 0.0638541728 * bOk;
  const sRoot = l - 0.0894841775 * a - 1.291485548 * bOk;

  const lLin = lRoot * lRoot * lRoot;
  const mLin = mRoot * mRoot * mRoot;
  const sLin = sRoot * sRoot * sRoot;

  const rLin = +4.0767416621 * lLin - 3.3077115913 * mLin + 0.2309699292 * sLin;
  const gLin = -1.2684380046 * lLin + 2.6097574011 * mLin - 0.3413193965 * sLin;
  const bLin = -0.0041960863 * lLin - 0.7034186147 * mLin + 1.707614701 * sLin;

  const toSrgb = (x: number) => {
    const clamped = Math.max(0, Math.min(1, x));
    return clamped > 0.0031308 ? 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055 : 12.92 * clamped;
  };

  return {
    r: Math.round(toSrgb(rLin) * 255),
    g: Math.round(toSrgb(gLin) * 255),
    b: Math.round(toSrgb(bLin) * 255),
  };
}

export function createColorFormats(rgb: RGBColor): ColorFormats {
  const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const oklch = rgbToOklch(rgb.r, rgb.g, rgb.b);

  return {
    hex,
    rgb,
    hsl,
    oklch,
    formattedRgb: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
    formattedHsl: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    formattedOklch: `oklch(${oklch.l} ${oklch.c} ${oklch.h})`,
  };
}

export function createColorFormatsFromOklch(oklch: OKLCHColor): ColorFormats {
  const rgb = oklchToRgb(oklch.l, oklch.c, oklch.h);
  return createColorFormats(rgb);
}

// Calculate perceptual distance in OKLab space
export function calculateDeltaE(oklchA: OKLCHColor, oklchB: OKLCHColor): number {
  const radA = (oklchA.h * Math.PI) / 180;
  const aA = oklchA.c * Math.cos(radA);
  const bA = oklchA.c * Math.sin(radA);

  const radB = (oklchB.h * Math.PI) / 180;
  const aB = oklchB.c * Math.cos(radB);
  const bB = oklchB.c * Math.sin(radB);

  const dL = oklchA.l - oklchB.l;
  const dA = aA - aB;
  const dB = bA - bB;

  return Math.sqrt(dL * dL + dA * dA + dB * dB);
}

// ----------------------------------------------------------------------
// Color Thief & Base Extraction Engine
// ----------------------------------------------------------------------

export function extractCanvasPalette(imgElement: HTMLImageElement, sampleCount = 36): RGBColor[] {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];

  const size = 120;
  canvas.width = size;
  canvas.height = size;

  ctx.drawImage(imgElement, 0, 0, size, size);
  const imageData = ctx.getImageData(0, 0, size, size).data;
  const colors: RGBColor[] = [];

  const step = Math.floor(imageData.length / (sampleCount * 4));
  for (let i = 0; i < imageData.length; i += step * 4) {
    const r = imageData[i] ?? 0;
    const g = imageData[i + 1] ?? 0;
    const b = imageData[i + 2] ?? 0;
    const a = imageData[i + 3] ?? 255;

    if (a >= 128) {
      colors.push({ r, g, b });
    }
  }

  return colors;
}

export async function extractRepresentativePalette(
  imageSrc: string,
  minColors = 8,
  maxColors = 12
): Promise<ColorFormats[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";

    const processImage = () => {
      let rawRgbPalette: [number, number, number][] = [];

      try {
        const thiefPalette = getPaletteSync(img, { colorCount: 18 });
        if (thiefPalette && thiefPalette.length > 0) {
          rawRgbPalette = thiefPalette.map((c: any) => {
            const { r, g, b } = c.rgb();
            return [r, g, b] as [number, number, number];
          });
        }
      } catch (err) {
        console.warn("ColorThief getPaletteSync failed or blocked by CORS, using canvas fallback", err);
      }

      let candidateColors: RGBColor[] = [];

      if (rawRgbPalette.length > 0) {
        candidateColors = rawRgbPalette.map(([r, g, b]) => ({ r, g, b }));
      } else {
        candidateColors = extractCanvasPalette(img, 40);
      }

      // Convert candidates to OKLCH
      const oklchCandidates = candidateColors.map((rgb) => ({
        rgb,
        oklch: rgbToOklch(rgb.r, rgb.g, rgb.b),
      }));

      // Sort candidates by a combination of chroma vibrancy & distinctness
      oklchCandidates.sort((a, b) => b.oklch.c - a.oklch.c);

      const selected: typeof oklchCandidates = [];

      // Perceptual deduplication algorithm using Delta E in OKLab space
      let minThreshold = 0.07;

      for (const item of oklchCandidates) {
        if (selected.length >= maxColors) break;

        const isDuplicate = selected.some(
          (sel) => calculateDeltaE(sel.oklch, item.oklch) < minThreshold
        );

        if (!isDuplicate) {
          selected.push(item);
        }
      }

      // If we got fewer than minColors due to tight threshold, relax threshold and add best remaining
      if (selected.length < minColors) {
        minThreshold = 0.04;
        for (const item of oklchCandidates) {
          if (selected.length >= minColors) break;
          const isDuplicate = selected.some(
            (sel) => calculateDeltaE(sel.oklch, item.oklch) < minThreshold
          );
          if (!isDuplicate && !selected.includes(item)) {
            selected.push(item);
          }
        }
      }

      // Fill remaining if still needed
      for (const item of oklchCandidates) {
        if (selected.length >= minColors) break;
        if (!selected.includes(item)) {
          selected.push(item);
        }
      }

      // Format selected colors
      const finalPalette = selected.map((item) => createColorFormats(item.rgb));

      resolve(finalPalette);
    };

    img.onload = processImage;
    img.onerror = () => {
      // Fallback palette on image load error
      const defaultColors: RGBColor[] = [
        { r: 251, g: 191, b: 36 },
        { r: 245, g: 158, b: 11 },
        { r: 217, g: 119, b: 6 },
        { r: 180, g: 83, b: 9 },
        { r: 30, g: 41, b: 59 },
        { r: 51, g: 65, b: 85 },
        { r: 71, g: 85, b: 105 },
        { r: 148, g: 163, b: 184 },
      ];
      resolve(defaultColors.map(createColorFormats));
    };

    img.src = imageSrc;
  });
}

// ----------------------------------------------------------------------
// Helper functions for Palette Transformations
// ----------------------------------------------------------------------

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function blendHue(hSrc: number, hTarget: number, weight: number): number {
  let diff = hTarget - hSrc;
  while (diff < -180) diff += 360;
  while (diff > 180) diff -= 360;
  let newH = hSrc + diff * weight;
  if (newH < 0) newH += 360;
  if (newH >= 360) newH -= 360;
  return newH;
}

function closestHue(hSrc: number, targets: number[]): number {
  let minDiff = 999;
  let best = targets[0] ?? hSrc;

  for (const t of targets) {
    let diff = Math.abs(t - hSrc);
    if (diff > 180) diff = 360 - diff;
    if (diff < minDiff) {
      minDiff = diff;
      best = t;
    }
  }
  return best;
}

// ----------------------------------------------------------------------
// 10 Palette Variation Generators
// ----------------------------------------------------------------------

export type CinematicSubStyle =
  | "Teal & Orange"
  | "Dune"
  | "Blade Runner"
  | "The Batman"
  | "Warm Sunset"
  | "Cold Winter"
  | "Noir";

export type FantasySubStyle =
  | "Enchanted Forest"
  | "Magic"
  | "Dreamscape"
  | "Fairy Tale";

export type SeasonalSubStyle = "Spring" | "Summer" | "Autumn" | "Winter";

export type ColorHarmonySubStyle =
  | "Complementary"
  | "Analogous"
  | "Triadic"
  | "Split Complementary"
  | "Tetradic"
  | "Monochromatic";

export type VariationType =
  | "Original"
  | "Vibrant"
  | "Muted"
  | "Pastel"
  | "Dark"
  | "Cinematic"
  | "Fantasy"
  | "Cyberpunk"
  | "Seasonal"
  | "Color Harmony";

// 1. Original Palette
export function generateOriginalPalette(base: ColorFormats[]): ColorFormats[] {
  return base.map((c) => ({ ...c }));
}

// 2. Vibrant Palette (Increase saturation/chroma, slight contrast enhancement)
export function generateVibrantPalette(base: ColorFormats[]): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };
    // Boost Chroma by 40% (max ~0.32)
    oklch.c = Math.min(0.32, oklch.c * 1.4);
    // Slightly expand contrast
    oklch.l = oklch.l > 0.5 ? Math.min(0.95, oklch.l * 1.06) : Math.max(0.08, oklch.l * 0.92);
    return createColorFormatsFromOklch(oklch);
  });
}

// 3. Muted Palette (Reduce saturation while keeping lightness stable)
export function generateMutedPalette(base: ColorFormats[]): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };
    // Reduce Chroma by 45%
    oklch.c = oklch.c * 0.55;
    return createColorFormatsFromOklch(oklch);
  });
}

// 4. Pastel Palette (Increase lightness while reducing saturation)
export function generatePastelPalette(base: ColorFormats[]): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };
    oklch.l = Math.min(0.94, oklch.l * 1.25 + 0.15);
    oklch.c = oklch.c * 0.45;
    return createColorFormatsFromOklch(oklch);
  });
}

// 5. Dark Palette (Reduce luminance while preserving relative color relationships)
export function generateDarkPalette(base: ColorFormats[]): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };
    oklch.l = Math.max(0.08, oklch.l * 0.52);
    return createColorFormatsFromOklch(oklch);
  });
}

// 6. Cinematic Palette Transformations
export function generateCinematicPalette(
  base: ColorFormats[],
  subStyle: CinematicSubStyle = "Teal & Orange"
): ColorFormats[] {
  return base.map((item, idx) => {
    const oklch = { ...item.oklch };

    switch (subStyle) {
      case "Teal & Orange":
        if (oklch.l < 0.55) {
          // Shadows & mid-darks -> Teal (~195)
          oklch.h = blendHue(oklch.h, 195, 0.65);
          oklch.c = Math.min(0.25, oklch.c * 1.1);
        } else {
          // Highlights & warm midtones -> Orange (~38)
          oklch.h = blendHue(oklch.h, 38, 0.65);
          oklch.c = Math.min(0.25, oklch.c * 1.15);
        }
        break;

      case "Dune":
        // Warm desert amber sand tones
        oklch.h = blendHue(oklch.h, 45, 0.7);
        oklch.c = oklch.c * 0.65;
        oklch.l = lerp(oklch.l, 0.55, 0.15);
        break;

      case "Blade Runner":
        // High contrast neon pink/amber/cyan grade
        const targetH = closestHue(oklch.h, [195, 325, 35]);
        oklch.h = blendHue(oklch.h, targetH, 0.75);
        oklch.c = Math.min(0.32, oklch.c * 1.35);
        break;

      case "The Batman":
        // Dark moody black/gray with intense crimson red accent
        if (idx === 0 || oklch.c === Math.max(...base.map((b) => b.oklch.c))) {
          oklch.h = 15; // Deep crimson accent
          oklch.c = Math.min(0.3, oklch.c * 1.5);
          oklch.l = 0.45;
        } else {
          oklch.c = oklch.c * 0.15; // Dark desaturated slate
          oklch.l = Math.max(0.08, oklch.l * 0.4);
        }
        break;

      case "Warm Sunset":
        oklch.h = blendHue(oklch.h, 32, 0.7);
        oklch.l = Math.min(0.92, oklch.l * 1.1);
        oklch.c = Math.min(0.28, oklch.c * 1.2);
        break;

      case "Cold Winter":
        oklch.h = blendHue(oklch.h, 215, 0.7);
        oklch.c = oklch.c * 0.75;
        break;

      case "Noir":
        // Extreme contrast monochromatic split-tone
        oklch.c = oklch.c * 0.05;
        if (oklch.l < 0.5) {
          oklch.h = 220; // Subtle cool shadow tint
        } else {
          oklch.h = 40; // Subtle warm highlight tint
        }
        break;
    }

    return createColorFormatsFromOklch(oklch);
  });
}

// 7. Fantasy Palette Transformations
export function generateFantasyPalette(
  base: ColorFormats[],
  subStyle: FantasySubStyle = "Enchanted Forest"
): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };

    switch (subStyle) {
      case "Enchanted Forest":
        const forestTarget = closestHue(oklch.h, [140, 70, 165, 45]);
        oklch.h = blendHue(oklch.h, forestTarget, 0.7);
        oklch.c = Math.min(0.28, oklch.c * 1.25);
        break;

      case "Magic":
        const magicTarget = closestHue(oklch.h, [285, 325, 240]);
        oklch.h = blendHue(oklch.h, magicTarget, 0.75);
        oklch.c = Math.min(0.3, oklch.c * 1.3);
        break;

      case "Dreamscape":
        const dreamTarget = closestHue(oklch.h, [270, 340, 210, 40]);
        oklch.h = blendHue(oklch.h, dreamTarget, 0.65);
        oklch.l = Math.min(0.9, oklch.l * 1.15);
        oklch.c = oklch.c * 0.7;
        break;

      case "Fairy Tale":
        const fairyTarget = closestHue(oklch.h, [25, 160, 50, 330]);
        oklch.h = blendHue(oklch.h, fairyTarget, 0.7);
        oklch.l = Math.min(0.92, oklch.l * 1.1);
        oklch.c = Math.min(0.26, oklch.c * 1.15);
        break;
    }

    return createColorFormatsFromOklch(oklch);
  });
}

// 8. Cyberpunk Palette Transformations (Neon pink, cyan, electric blue, neon green, purple)
export function generateCyberpunkPalette(base: ColorFormats[]): ColorFormats[] {
  const neonHues = [330, 190, 240, 130, 280]; // Magenta, Cyan, Electric Blue, Neon Green, Purple

  return base.map((item, idx) => {
    const oklch = { ...item.oklch };
    const neonH = neonHues[idx % neonHues.length] ?? 330;
    oklch.h = blendHue(oklch.h, neonH, 0.85);
    oklch.c = Math.min(0.33, Math.max(0.18, oklch.c * 1.5));
    oklch.l = Math.min(0.88, Math.max(0.35, oklch.l * 1.05));
    return createColorFormatsFromOklch(oklch);
  });
}

// 9. Seasonal Palette Transformations
export function generateSeasonalPalette(
  base: ColorFormats[],
  subStyle: SeasonalSubStyle = "Spring"
): ColorFormats[] {
  return base.map((item) => {
    const oklch = { ...item.oklch };

    switch (subStyle) {
      case "Spring":
        const springTarget = closestHue(oklch.h, [130, 345, 60, 100]);
        oklch.h = blendHue(oklch.h, springTarget, 0.7);
        oklch.l = Math.min(0.9, oklch.l * 1.1);
        oklch.c = Math.min(0.26, oklch.c * 1.2);
        break;

      case "Summer":
        const summerTarget = closestHue(oklch.h, [180, 30, 210, 45]);
        oklch.h = blendHue(oklch.h, summerTarget, 0.7);
        oklch.c = Math.min(0.3, oklch.c * 1.3);
        break;

      case "Autumn":
        const autumnTarget = closestHue(oklch.h, [10, 30, 50, 40]);
        oklch.h = blendHue(oklch.h, autumnTarget, 0.75);
        oklch.c = Math.min(0.28, oklch.c * 1.2);
        break;

      case "Winter":
        const winterTarget = closestHue(oklch.h, [200, 220, 150, 250]);
        oklch.h = blendHue(oklch.h, winterTarget, 0.7);
        oklch.c = oklch.c * 0.6;
        break;
    }

    return createColorFormatsFromOklch(oklch);
  });
}

// 10. Color Harmony Variants (Complementary, Analogous, Triadic, Split Complementary, Tetradic, Monochromatic)
export function generateColorHarmonyPalette(
  base: ColorFormats[],
  subStyle: ColorHarmonySubStyle = "Complementary"
): ColorFormats[] {
  if (base.length === 0) return [];

  // Pick the primary dominant color from base
  const primary = base.reduce((max, cur) => (cur.oklch.c > max.oklch.c ? cur : max), base[0]!);
  const baseH = primary.oklch.h;

  let targetHues: number[] = [];

  switch (subStyle) {
    case "Complementary":
      targetHues = [baseH, (baseH + 180) % 360];
      break;

    case "Analogous":
      targetHues = [
        (baseH - 30 + 360) % 360,
        (baseH - 15 + 360) % 360,
        baseH,
        (baseH + 15) % 360,
        (baseH + 30) % 360,
      ];
      break;

    case "Triadic":
      targetHues = [baseH, (baseH + 120) % 360, (baseH + 240) % 360];
      break;

    case "Split Complementary":
      targetHues = [baseH, (baseH + 150) % 360, (baseH + 210) % 360];
      break;

    case "Tetradic":
      targetHues = [baseH, (baseH + 90) % 360, (baseH + 180) % 360, (baseH + 270) % 360];
      break;

    case "Monochromatic":
      targetHues = Array(base.length).fill(baseH);
      break;
  }

  return base.map((item, idx) => {
    const oklch = { ...item.oklch };

    if (subStyle === "Monochromatic") {
      oklch.h = baseH;
      // Spread lightness evenly across item count
      const step = 0.75 / Math.max(1, base.length);
      oklch.l = Number((0.15 + idx * step).toFixed(4));
      oklch.c = Number((primary.oklch.c * (0.4 + (idx % 3) * 0.3)).toFixed(4));
    } else {
      const assignedH = targetHues[idx % targetHues.length] ?? baseH;
      oklch.h = assignedH;
    }

    return createColorFormatsFromOklch(oklch);
  });
}
