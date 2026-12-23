import type { ViewFilters } from "./types";

/** DOM id of the SVG filter used for posterize / notan value studies. */
export const VALUE_FILTER_ID = "spool-analyzer-value-filter";

/** CSS `filter` string for the video layer (also usable as a canvas `ctx.filter`). */
export function buildCssFilter(f: ViewFilters): string {
  const parts: string[] = [];
  if (f.brightness !== 1) parts.push(`brightness(${f.brightness})`);
  if (f.contrast !== 1) parts.push(`contrast(${f.contrast})`);
  if (f.mode === "color" && f.saturation !== 1) parts.push(`saturate(${f.saturation})`);
  if (f.mode === "gray") parts.push("grayscale(1)");
  if (f.mode === "posterize" || f.mode === "notan") parts.push(`url(#${VALUE_FILTER_ID})`);
  if (f.invert) parts.push("invert(1)");
  return parts.length ? parts.join(" ") : "none";
}

/** CSS transform for mirror / flip. */
export function buildFlipTransform(f: Pick<ViewFilters, "flipH" | "flipV">): string | undefined {
  if (!f.flipH && !f.flipV) return undefined;
  return `scale(${f.flipH ? -1 : 1}, ${f.flipV ? -1 : 1})`;
}

export function hasActiveFilters(f: ViewFilters): boolean {
  return (
    f.flipH ||
    f.flipV ||
    f.invert ||
    f.mode !== "color" ||
    f.saturation !== 1 ||
    f.contrast !== 1 ||
    f.brightness !== 1
  );
}

/** Lookup table for feComponentTransfer: posterize bands or a notan threshold. */
function valueTable(f: ViewFilters): string {
  if (f.mode === "notan") {
    const steps = 100;
    const cut = Math.round(Math.max(0.02, Math.min(0.98, f.notanThreshold)) * steps);
    return Array.from({ length: steps }, (_, i) => (i < cut ? 0 : 1)).join(" ");
  }
  const levels = Math.max(2, Math.min(8, Math.round(f.posterizeLevels)));
  return Array.from({ length: levels }, (_, i) => (i / (levels - 1)).toFixed(4)).join(" ");
}

/**
 * Hidden SVG holding the value-study filter: luminance → discrete bands (posterize) or a
 * single threshold (notan, two values). Rendered once per analyzer.
 */
export function ValueFilterDefs({ filters }: { filters: ViewFilters }) {
  const table = valueTable(filters);
  return (
    <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true" focusable="false">
      <defs>
        <filter id={VALUE_FILTER_ID} colorInterpolationFilters="sRGB">
          {/* Rec. 709 luminance into all channels */}
          <feColorMatrix
            type="matrix"
            values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"
          />
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues={table} />
            <feFuncG type="discrete" tableValues={table} />
            <feFuncB type="discrete" tableValues={table} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
