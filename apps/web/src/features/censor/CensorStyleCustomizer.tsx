import React from "react";
import { Sliders } from "lucide-react";
import type { CensorStyle, CensorStyleOptions } from "@reference-vault/shared";

export const DEFAULT_STYLE_OPTIONS: Record<CensorStyle, CensorStyleOptions> = {
  blur: {
    blurRadius: 35,
    feather: 0.25,
  },
  pixelate: {
    pixelSize: 18,
    feather: 0.15,
  },
  blackout: {
    blackoutColor: "#000000",
    blackoutOpacity: 1.0,
  },
  frosted_glass: {
    blurRadius: 25,
    frostNoise: 14,
    feather: 0.20,
  },
  stamp: {
    stampText: "CENSORED",
    stampColor: "#e11d48",
    stampBgColor: "#141416",
    stampTextColor: "#ffffff",
    stampAngle: 0,
  },
  vignette: {
    vignetteStrength: 0.95,
    feather: 0.35,
  },
  heart: {
    heartColor: "#ec4899",
    heartOutline: true,
  },
  star: {
    starPoints: 8,
    starColor: "#f59e0b",
    starAura: true,
  },
  glitch: {
    glitchShift: 10,
    glitchSlices: 8,
    feather: 0.15,
  },
  halftone: {
    dotSpacing: 6,
    dotColor: "#18181b",
  },
  neon: {
    neonColor: "#00ffff",
    neonSecondaryColor: "#ff00ff",
    glowIntensity: 25,
  },
  debug: {},
};

interface CensorStyleCustomizerProps {
  style: CensorStyle;
  options: CensorStyleOptions;
  onChange: (options: CensorStyleOptions) => void;
  compact?: boolean;
}

export function CensorStyleCustomizer({
  style,
  options,
  onChange,
  compact = false,
}: CensorStyleCustomizerProps) {
  const updateOption = <K extends keyof CensorStyleOptions>(key: K, value: CensorStyleOptions[K]) => {
    onChange({
      ...options,
      [key]: value,
    });
  };

  const renderColorChips = (
    currentColor: string | undefined,
    presetColors: { label: string; hex: string }[],
    onSelect: (hex: string) => void
  ) => (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {presetColors.map((c) => {
        const isSelected = (currentColor || "").toLowerCase() === c.hex.toLowerCase();
        return (
          <button
            key={c.hex}
            type="button"
            onClick={() => onSelect(c.hex)}
            title={c.label}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-all ${
              isSelected
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-sm shadow-cyan-500/20 scale-105"
                : "border-white/10 bg-white/5 hover:border-white/20 text-white/70 hover:text-white"
            }`}
          >
            <span
              className="w-3 h-3 rounded-full border border-white/20 shrink-0"
              style={{ backgroundColor: c.hex }}
            />
            <span>{c.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={`space-y-4 rounded-xl border border-white/[0.08] bg-black/30 p-3.5 backdrop-blur-md ${compact ? "text-xs" : ""}`}>
      <div className="flex items-center justify-between border-b border-white/5 pb-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-semibold text-white/90 text-xs font-mono uppercase tracking-wider">
            {style.replace("_", " ")} Customization
          </span>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...options, ...DEFAULT_STYLE_OPTIONS[style] })}
          className="text-[10px] font-mono text-white/40 hover:text-cyan-300 transition underline hover:no-underline cursor-pointer"
        >
          Reset Defaults
        </button>
      </div>

      {/* 1. Gaussian Blur */}
      {style === "blur" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Blur Radius (Intensity)</span>
              <span className="text-cyan-400 font-bold">{options.blurRadius ?? 35} px</span>
            </div>
            <input
              type="range"
              min="10"
              max="95"
              step="5"
              value={options.blurRadius ?? 35}
              onChange={(e) => updateOption("blurRadius", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Edge Feather Softness</span>
              <span className="text-cyan-400 font-bold">{Math.round((options.feather ?? 0.25) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="0.8"
              step="0.05"
              value={options.feather ?? 0.25}
              onChange={(e) => updateOption("feather", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}

      {/* 2. Pixel Mosaic */}
      {style === "pixelate" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Mosaic Pixel Size (Blockiness)</span>
              <span className="text-cyan-400 font-bold">{options.pixelSize ?? 18} px</span>
            </div>
            <input
              type="range"
              min="4"
              max="48"
              step="2"
              value={options.pixelSize ?? 18}
              onChange={(e) => updateOption("pixelSize", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
            <div className="flex justify-between text-[10px] text-white/40 font-mono pt-0.5">
              <span>Fine (4px)</span>
              <span>Retro (18px)</span>
              <span>Heavy (48px)</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. Solid Blackout */}
      {style === "blackout" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Color Preset</label>
            {renderColorChips(
              options.blackoutColor ?? "#000000",
              [
                { label: "Pitch Black", hex: "#000000" },
                { label: "Matte Zinc", hex: "#18181b" },
                { label: "Crimson Red", hex: "#dc2626" },
                { label: "Caution Amber", hex: "#d97706" },
                { label: "Pure White", hex: "#ffffff" },
              ],
              (hex) => updateOption("blackoutColor", hex)
            )}
          </div>

          <div className="space-y-1 pt-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Opacity</span>
              <span className="text-cyan-400 font-bold">{Math.round((options.blackoutOpacity ?? 1.0) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.3"
              max="1.0"
              step="0.05"
              value={options.blackoutOpacity ?? 1.0}
              onChange={(e) => updateOption("blackoutOpacity", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}

      {/* 4. Frosted Glass */}
      {style === "frosted_glass" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Refraction Diffusion Blur</span>
              <span className="text-cyan-400 font-bold">{options.blurRadius ?? 25} px</span>
            </div>
            <input
              type="range"
              min="10"
              max="65"
              step="5"
              value={options.blurRadius ?? 25}
              onChange={(e) => updateOption("blurRadius", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Ice Frost Noise Grain</span>
              <span className="text-cyan-400 font-bold">{options.frostNoise ?? 14}</span>
            </div>
            <input
              type="range"
              min="4"
              max="36"
              step="2"
              value={options.frostNoise ?? 14}
              onChange={(e) => updateOption("frostNoise", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}

      {/* 5. Anime / Redacted Stamp */}
      {style === "stamp" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Stamp Text</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={options.stampText ?? "CENSORED"}
                onChange={(e) => updateOption("stampText", e.target.value.toUpperCase())}
                placeholder="CENSORED"
                maxLength={20}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-mono font-bold text-white uppercase focus:border-cyan-400 focus:outline-none"
              />
            </div>
            {/* Quick text presets */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["CENSORED", "REDACTED", "NSFW", "18+", "RESTRICTED", "TOP SECRET"].map((txt) => (
                <button
                  key={txt}
                  type="button"
                  onClick={() => updateOption("stampText", txt)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border transition cursor-pointer ${
                    (options.stampText ?? "CENSORED") === txt
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-white/10 bg-white/5 text-white/60 hover:text-white"
                  }`}
                >
                  {txt}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Border Color Theme</label>
            {renderColorChips(
              options.stampColor ?? "#e11d48",
              [
                { label: "Red Alert", hex: "#e11d48" },
                { label: "Dark Stealth", hex: "#18181b" },
                { label: "Luxury Gold", hex: "#f59e0b" },
                { label: "Cyber Cyan", hex: "#06b6d4" },
                { label: "Pure White", hex: "#ffffff" },
              ],
              (hex) => updateOption("stampColor", hex)
            )}
          </div>
        </div>
      )}

      {/* 6. Vignette Halo */}
      {style === "vignette" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Shadow Depth & Darkness</span>
              <span className="text-cyan-400 font-bold">{Math.round((options.vignetteStrength ?? 0.95) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.3"
              max="1.0"
              step="0.05"
              value={options.vignetteStrength ?? 0.95}
              onChange={(e) => updateOption("vignetteStrength", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}

      {/* 7. Heart Sticker */}
      {style === "heart" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Heart Color</label>
            {renderColorChips(
              options.heartColor ?? "#ec4899",
              [
                { label: "Hot Pink", hex: "#ec4899" },
                { label: "Crimson Red", hex: "#e11d48" },
                { label: "Cyber Violet", hex: "#a855f7" },
                { label: "Gold", hex: "#f59e0b" },
                { label: "Matte Onyx", hex: "#18181b" },
              ],
              (hex) => updateOption("heartColor", hex)
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-white/70 font-mono">White Outline & Sparkle</span>
            <button
              type="button"
              role="switch"
              aria-checked={options.heartOutline ?? true}
              onClick={() => updateOption("heartOutline", !(options.heartOutline ?? true))}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                (options.heartOutline ?? true) ? "bg-cyan-500" : "bg-white/20"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  (options.heartOutline ?? true) ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>
      )}

      {/* 8. Sparkle Star */}
      {style === "star" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Star Geometry</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { pts: 8, label: "8-Point Anime" },
                { pts: 4, label: "4-Point Glint" },
                { pts: 5, label: "5-Point Classic" },
              ].map((geom) => {
                const isSelected = (options.starPoints ?? 8) === geom.pts;
                return (
                  <button
                    key={geom.pts}
                    type="button"
                    onClick={() => updateOption("starPoints", geom.pts)}
                    className={`py-1.5 px-2 rounded-lg border text-center text-xs font-mono transition cursor-pointer ${
                      isSelected
                        ? "border-amber-400 bg-amber-400/20 text-amber-200 font-semibold"
                        : "border-white/10 bg-white/5 text-white/60 hover:text-white"
                    }`}
                  >
                    {geom.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Star Color</label>
            {renderColorChips(
              options.starColor ?? "#f59e0b",
              [
                { label: "Gold Sparkle", hex: "#f59e0b" },
                { label: "Neon Cyan", hex: "#06b6d4" },
                { label: "Platinum", hex: "#e2e8f0" },
                { label: "Ruby Red", hex: "#f43f5e" },
              ],
              (hex) => updateOption("starColor", hex)
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-white/70 font-mono">Glowing Outer Aura</span>
            <button
              type="button"
              role="switch"
              aria-checked={options.starAura ?? true}
              onClick={() => updateOption("starAura", !(options.starAura ?? true))}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                (options.starAura ?? true) ? "bg-amber-400" : "bg-white/20"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  (options.starAura ?? true) ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>
      )}

      {/* 9. Cyberpunk Glitch */}
      {style === "glitch" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">RGB Aberration Shift</span>
              <span className="text-cyan-400 font-bold">{options.glitchShift ?? 10} px</span>
            </div>
            <input
              type="range"
              min="3"
              max="28"
              step="1"
              value={options.glitchShift ?? 10}
              onChange={(e) => updateOption("glitchShift", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Glitch Scanline Slices</span>
              <span className="text-cyan-400 font-bold">{options.glitchSlices ?? 8} slices</span>
            </div>
            <input
              type="range"
              min="3"
              max="16"
              step="1"
              value={options.glitchSlices ?? 8}
              onChange={(e) => updateOption("glitchSlices", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}

      {/* 10. Manga Halftone */}
      {style === "halftone" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Dot Pitch Grid Spacing</span>
              <span className="text-cyan-400 font-bold">{options.dotSpacing ?? 6} px</span>
            </div>
            <input
              type="range"
              min="3"
              max="18"
              step="1"
              value={options.dotSpacing ?? 6}
              onChange={(e) => updateOption("dotSpacing", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
            <div className="flex justify-between text-[10px] text-white/40 font-mono pt-0.5">
              <span>Fine Screen (3px)</span>
              <span>Classic Manga (6px)</span>
              <span>Pop Art (18px)</span>
            </div>
          </div>
        </div>
      )}

      {/* 11. Cyber Neon */}
      {style === "neon" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/70 font-mono block">Neon Color Theme</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Cyberpunk", p: "#00ffff", s: "#ff00ff" },
                { label: "Laser Grid", p: "#22c55e", s: "#a855f7" },
                { label: "Electric Blue", p: "#3b82f6", s: "#f59e0b" },
                { label: "Solar Flare", p: "#f97316", s: "#e11d48" },
              ].map((theme) => {
                const isSelected =
                  (options.neonColor ?? "#00ffff").toLowerCase() === theme.p.toLowerCase() &&
                  (options.neonSecondaryColor ?? "#ff00ff").toLowerCase() === theme.s.toLowerCase();
                return (
                  <button
                    key={theme.label}
                    type="button"
                    onClick={() => {
                      onChange({
                        ...options,
                        neonColor: theme.p,
                        neonSecondaryColor: theme.s,
                      });
                    }}
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-mono transition cursor-pointer ${
                      isSelected
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-sm shadow-cyan-500/20"
                        : "border-white/10 bg-white/5 text-white/70 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center -space-x-1">
                      <span className="w-3 h-3 rounded-full border border-white/20" style={{ backgroundColor: theme.p }} />
                      <span className="w-3 h-3 rounded-full border border-white/20" style={{ backgroundColor: theme.s }} />
                    </div>
                    <span>{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-white/70">Bloom Glow Radius</span>
              <span className="text-cyan-400 font-bold">{options.glowIntensity ?? 25} px</span>
            </div>
            <input
              type="range"
              min="10"
              max="45"
              step="5"
              value={options.glowIntensity ?? 25}
              onChange={(e) => updateOption("glowIntensity", Number(e.target.value))}
              className="w-full accent-cyan-400 bg-white/10 rounded-lg cursor-pointer h-1.5"
            />
          </div>
        </div>
      )}
    </div>
  );
}
