import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Palette,
  X,
  Copy,
  Check,
  Download,
  Sparkles,
  Sliders,
  Sun,
  Moon,
  Film,
  Zap,
  Leaf,
  Layers,
  Loader2,
  Code2,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { motionPhysics, staggerContainerVariants } from "../../lib/motionTokens";
import {
  extractRepresentativePalette,
  generateOriginalPalette,
  generateVibrantPalette,
  generateMutedPalette,
  generatePastelPalette,
  generateDarkPalette,
  generateCinematicPalette,
  generateFantasyPalette,
  generateCyberpunkPalette,
  generateSeasonalPalette,
  generateColorHarmonyPalette,
  type ColorFormats,
  type VariationType,
  type CinematicSubStyle,
  type FantasySubStyle,
  type SeasonalSubStyle,
  type ColorHarmonySubStyle,
} from "../../lib/colorUtils";

interface PaletteViewerModalProps {
  imageSrc: string;
  imageTitle: string;
  onClose: () => void;
  onDeleteMedia?: () => Promise<void> | void;
}

type ColorFormatMode = "hex" | "rgb" | "hsl" | "oklch";

export function PaletteViewerModal({
  imageSrc,
  imageTitle,
  onClose,
  onDeleteMedia,
}: PaletteViewerModalProps) {
  const [basePalette, setBasePalette] = useState<ColorFormats[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeVariation, setActiveVariation] = useState<VariationType>("Original");
  const [formatMode, setFormatMode] = useState<ColorFormatMode>("hex");
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  // Delete confirm state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sub-style selections
  const [cinematicSub, setCinematicSub] = useState<CinematicSubStyle>("Teal & Orange");
  const [fantasySub, setFantasySub] = useState<FantasySubStyle>("Enchanted Forest");
  const [seasonalSub, setSeasonalSub] = useState<SeasonalSubStyle>("Spring");
  const [harmonySub, setHarmonySub] = useState<ColorHarmonySubStyle>("Complementary");

  // Extract base palette on mount
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    extractRepresentativePalette(imageSrc, 8, 12).then((palette) => {
      if (isMounted) {
        setBasePalette(palette);
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [imageSrc]);

  // Lock body scroll while modal is open
  useEffect(() => {
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  // Compute active derived palette
  const activePalette = useMemo<ColorFormats[]>(() => {
    if (basePalette.length === 0) return [];

    switch (activeVariation) {
      case "Original":
        return generateOriginalPalette(basePalette);
      case "Vibrant":
        return generateVibrantPalette(basePalette);
      case "Muted":
        return generateMutedPalette(basePalette);
      case "Pastel":
        return generatePastelPalette(basePalette);
      case "Dark":
        return generateDarkPalette(basePalette);
      case "Cinematic":
        return generateCinematicPalette(basePalette, cinematicSub);
      case "Fantasy":
        return generateFantasyPalette(basePalette, fantasySub);
      case "Cyberpunk":
        return generateCyberpunkPalette(basePalette);
      case "Seasonal":
        return generateSeasonalPalette(basePalette, seasonalSub);
      case "Color Harmony":
        return generateColorHarmonyPalette(basePalette, harmonySub);
      default:
        return basePalette;
    }
  }, [basePalette, activeVariation, cinematicSub, fantasySub, seasonalSub, harmonySub]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedValue(text);
    setTimeout(() => setCopiedValue(null), 2000);
  };

  const getFormattedValue = (color: ColorFormats): string => {
    switch (formatMode) {
      case "hex":
        return color.hex;
      case "rgb":
        return color.formattedRgb;
      case "hsl":
        return color.formattedHsl;
      case "oklch":
        return color.formattedOklch;
    }
  };

  const copyAllFormatted = () => {
    const text = activePalette.map((c) => getFormattedValue(c)).join(", ");
    copyToClipboard(text);
  };

  const copyCssVariables = () => {
    const css = activePalette
      .map((c, i) => `  --color-${i + 1}: ${c.hex}; /* ${c.formattedOklch} */`)
      .join("\n");
    const formatted = `:root {\n${css}\n}`;
    copyToClipboard(formatted);
  };

  const downloadJson = () => {
    const jsonStr = JSON.stringify(
      {
        title: imageTitle,
        variation: activeVariation,
        paletteCount: activePalette.length,
        colors: activePalette,
      },
      null,
      2
    );
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `palette-${activeVariation.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (!onDeleteMedia) return;
    try {
      setIsDeleting(true);
      await onDeleteMedia();
    } finally {
      setIsDeleting(false);
    }
  };

  const variationsList: { id: VariationType; label: string; icon: React.ReactNode }[] = [
    { id: "Original", label: "1. Original", icon: <Palette className="h-3.5 w-3.5" /> },
    { id: "Vibrant", label: "2. Vibrant", icon: <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" /> },
    { id: "Muted", label: "3. Muted", icon: <Sliders className="h-3.5 w-3.5 text-slate-400" /> },
    { id: "Pastel", label: "4. Pastel", icon: <Sun className="h-3.5 w-3.5 text-pink-300" /> },
    { id: "Dark", label: "5. Dark", icon: <Moon className="h-3.5 w-3.5 text-indigo-400" /> },
    { id: "Cinematic", label: "6. Cinematic", icon: <Film className="h-3.5 w-3.5 text-cyan-400" /> },
    { id: "Fantasy", label: "7. Fantasy", icon: <Sparkles className="h-3.5 w-3.5 text-purple-400" /> },
    { id: "Cyberpunk", label: "8. Cyberpunk", icon: <Zap className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "Seasonal", label: "9. Seasonal", icon: <Leaf className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "Color Harmony", label: "10. Harmony", icon: <Layers className="h-3.5 w-3.5 text-blue-400" /> },
  ];

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={motionPhysics.gentle}
      onClick={onClose}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        transition={motionPhysics.fluid}
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-3xl border border-white/15 bg-[var(--surface-1)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] shadow-md">
              <Palette className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Color Thief Palette & Transformations
              </h3>
              <p className="font-mono text-[0.68rem] text-white/50 line-clamp-1">
                Dominant OKLCH extraction • {imageTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onDeleteMedia && !showDeleteConfirm && (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setShowDeleteConfirm(true)}
                title="Delete this media file"
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </motion.button>
            )}

            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.15] hover:text-white transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </motion.button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 space-y-3 font-mono text-xs text-white/60">
              <Loader2 className="h-10 w-10 animate-spin text-[var(--accent)]" />
              <p className="mt-4 font-mono text-xs text-white/60 uppercase tracking-widest">
                Running Color Thief & OKLCH Deduplication…
              </p>
            </div>
          ) : (
            <>
              {/* Delete Confirmation Banner if active */}
              {showDeleteConfirm && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/15 p-4"
                >
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
                    <div>
                      <h4 className="text-sm font-bold text-rose-200">
                        Delete this media file permanently?
                      </h4>
                      <p className="text-xs text-rose-300/80 font-mono">
                        This will remove the file from your library filesystem.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <button
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-white font-bold hover:bg-rose-500 transition disabled:opacity-50 shadow-md cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Confirm Delete
                    </button>
                    <button
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={isDeleting}
                      className="rounded-xl border border-white/10 bg-white/10 px-3.5 py-2 text-white hover:bg-white/20 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </motion.div>
              )}

              {/* Image & Base Summary Banner */}
              <div className="flex flex-col md:flex-row gap-4 items-center rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <img
                  src={imageSrc}
                  alt={imageTitle}
                  className="h-28 w-28 rounded-xl object-cover border border-white/15 shadow-md"
                />
                <div className="flex-1 space-y-2 text-center md:text-left">
                  <div className="flex items-center gap-2 justify-center md:justify-start">
                    <span className="rounded-full bg-emerald-400/10 border border-emerald-400/30 px-2.5 py-0.5 font-mono text-[0.65rem] text-emerald-300 font-semibold uppercase">
                      Extracted Base Palette ({basePalette.length} Colors)
                    </span>
                    <span className="font-mono text-[0.65rem] text-white/40">
                      Perceptual OKLab $\Delta E$ Filter
                    </span>
                  </div>
                  {/* Continuous Base Strip */}
                  <div className="flex h-5 w-full overflow-hidden rounded-lg border border-white/15 shadow-inner">
                    {basePalette.map((c, i) => (
                      <div
                        key={i}
                        className="flex-1 h-full transition-transform hover:scale-105"
                        style={{ backgroundColor: c.hex }}
                        title={`${c.hex} • ${c.formattedOklch}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Variation Tabs Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[0.7rem] uppercase tracking-wider text-[var(--accent)] font-semibold flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" /> Select Palette Transformation:
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[0.72rem]">
                  {variationsList.map((tab) => (
                    <motion.button
                      key={tab.id}
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => setActiveVariation(tab.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 border transition-all cursor-pointer ${
                        activeVariation === tab.id
                          ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] font-bold shadow-[var(--shadow-glow-sm)] scale-[1.02]"
                          : "bg-white/[0.04] text-white/70 border-white/10 hover:bg-white/[0.08] hover:text-white"
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Sub-style Controls for Specific Variations */}
              {activeVariation === "Cinematic" && (
                <div className="flex items-center gap-2 overflow-x-auto py-1 font-mono text-[0.68rem] bg-cyan-950/20 border border-cyan-500/20 rounded-xl p-3">
                  <span className="text-cyan-400 uppercase font-semibold shrink-0">Cinematic Grade:</span>
                  {(
                    [
                      "Teal & Orange",
                      "Dune",
                      "Blade Runner",
                      "The Batman",
                      "Warm Sunset",
                      "Cold Winter",
                      "Noir",
                    ] as CinematicSubStyle[]
                  ).map((style) => (
                    <button
                      key={style}
                      onClick={() => setCinematicSub(style)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        cinematicSub === style
                          ? "bg-cyan-400 text-black font-bold shadow-md"
                          : "bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              )}

              {activeVariation === "Fantasy" && (
                <div className="flex items-center gap-2 overflow-x-auto py-1 font-mono text-[0.68rem] bg-purple-950/20 border border-purple-500/20 rounded-xl p-3">
                  <span className="text-purple-400 uppercase font-semibold shrink-0">Fantasy Look:</span>
                  {(
                    ["Enchanted Forest", "Magic", "Dreamscape", "Fairy Tale"] as FantasySubStyle[]
                  ).map((style) => (
                    <button
                      key={style}
                      onClick={() => setFantasySub(style)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        fantasySub === style
                          ? "bg-purple-400 text-black font-bold shadow-md"
                          : "bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              )}

              {activeVariation === "Seasonal" && (
                <div className="flex items-center gap-2 overflow-x-auto py-1 font-mono text-[0.68rem] bg-emerald-950/20 border border-emerald-500/20 rounded-xl p-3">
                  <span className="text-emerald-400 uppercase font-semibold shrink-0">Season:</span>
                  {(["Spring", "Summer", "Autumn", "Winter"] as SeasonalSubStyle[]).map((style) => (
                    <button
                      key={style}
                      onClick={() => setSeasonalSub(style)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        seasonalSub === style
                          ? "bg-emerald-400 text-black font-bold shadow-md"
                          : "bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              )}

              {activeVariation === "Color Harmony" && (
                <div className="flex items-center gap-2 overflow-x-auto py-1 font-mono text-[0.68rem] bg-blue-950/20 border border-blue-500/20 rounded-xl p-3">
                  <span className="text-blue-400 uppercase font-semibold shrink-0">Theory Rule:</span>
                  {(
                    [
                      "Complementary",
                      "Analogous",
                      "Triadic",
                      "Split Complementary",
                      "Tetradic",
                      "Monochromatic",
                    ] as ColorHarmonySubStyle[]
                  ).map((style) => (
                    <button
                      key={style}
                      onClick={() => setHarmonySub(style)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        harmonySub === style
                          ? "bg-blue-400 text-black font-bold shadow-md"
                          : "bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              )}

              {/* Active Palette Preview Bar & Format Bar */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-white/10 pb-2">
                  <h4 className="font-mono text-xs text-white uppercase tracking-wider font-semibold flex items-center gap-2">
                    Active Palette: <span className="text-[var(--accent)]">{activeVariation}</span>
                  </h4>

                  {/* Format Selector Pills */}
                  <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.03] p-1 font-mono text-[0.65rem]">
                    <span className="px-2 text-white/40 uppercase">Format:</span>
                    {(["hex", "rgb", "hsl", "oklch"] as ColorFormatMode[]).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFormatMode(f)}
                        className={`rounded px-2 py-0.5 uppercase transition cursor-pointer ${
                          formatMode === f
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Continuous Active Palette Bar */}
                <div className="flex h-10 w-full overflow-hidden rounded-xl border border-white/15 shadow-lg">
                  {activePalette.map((c, i) => (
                    <div
                      key={i}
                      onClick={() => copyToClipboard(getFormattedValue(c))}
                      className="group relative flex-1 h-full cursor-pointer transition-transform hover:scale-105"
                      style={{ backgroundColor: c.hex }}
                    >
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Copy className="h-3.5 w-3.5 text-white" />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Color Cards Grid with Staggered Cascades */}
                <motion.div
                  key={`${activeVariation}-${cinematicSub}-${fantasySub}-${seasonalSub}-${harmonySub}`}
                  variants={staggerContainerVariants}
                  initial="hidden"
                  animate="visible"
                  className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2"
                >
                  {activePalette.map((color, idx) => {
                    const formatted = getFormattedValue(color);
                    const isCopied = copiedValue === formatted;

                    return (
                      <motion.div
                        key={idx}
                        variants={{
                          hidden: { opacity: 0, y: 16, scale: 0.9 },
                          visible: { opacity: 1, y: 0, scale: 1, transition: motionPhysics.bouncy },
                        }}
                        whileHover={{ y: -4, scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => copyToClipboard(formatted)}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[var(--surface-3)] shadow-md hover:border-[var(--accent)] hover:shadow-xl cursor-pointer"
                      >
                        <div
                          className="h-20 w-full relative flex items-end justify-end p-2"
                          style={{ backgroundColor: color.hex }}
                        >
                          <span className="rounded bg-black/60 backdrop-blur-md px-1.5 py-0.5 font-mono text-[0.6rem] text-white/90">
                            #{idx + 1}
                          </span>
                        </div>

                        <div className="p-3 space-y-1 font-mono text-[0.7rem]">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white truncate max-w-[130px]">
                              {formatted}
                            </span>
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-white/40 group-hover:text-[var(--accent)] transition" />
                            )}
                          </div>
                          <div className="text-[0.6rem] text-white/40 space-y-0.5">
                            <div>OKLCH: {color.formattedOklch}</div>
                            <div>RGB: ({color.rgb.r}, {color.rgb.g}, {color.rgb.b})</div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </motion.div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-white/10 bg-[var(--surface-2)] px-6 py-4 font-mono text-xs">
          {copiedValue && (
            <span className="text-emerald-400 flex items-center gap-1.5 animate-pulse">
              <Check className="h-4 w-4" /> Copied "{copiedValue}" to clipboard!
            </span>
          )}
          {!copiedValue && (
            <span className="text-white/50 text-[0.7rem]">
              Click any color swatch or values above to copy.
            </span>
          )}

          <div className="flex items-center gap-2">
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={copyAllFormatted}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-white hover:bg-white/[0.1] transition cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Palette ({formatMode.toUpperCase()})
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={copyCssVariables}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-white hover:bg-white/[0.1] transition cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5 text-cyan-400" />
              Copy CSS Variables
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={downloadJson}
              className="flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-[var(--accent-text)] font-semibold hover:opacity-90 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </motion.button>
          </div>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}
