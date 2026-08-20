import type { GridDensity } from "./types";

interface FeedSkeletonProps {
  density: GridDensity;
  count?: number;
}

const SKELETON_RATIOS = [9 / 16, 16 / 9, 1, 4 / 3, 3 / 4, 16 / 9, 9 / 16, 1];

const densityClasses: Record<GridDensity, string> = {
  compact: "columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-3 space-y-3",
  balanced: "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5 gap-4 space-y-4",
  showcase: "columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6",
};

const densityCount: Record<GridDensity, number> = {
  compact: 24,
  balanced: 16,
  showcase: 9,
};

export function FeedSkeleton({ density, count }: FeedSkeletonProps) {
  const n = count ?? densityCount[density];
  return (
    <div className={densityClasses[density]} aria-busy="true" aria-label="Loading media items">
      {Array.from({ length: n }).map((_, i) => {
        const ratio = SKELETON_RATIOS[i % SKELETON_RATIOS.length]!;
        return (
          <div
            key={i}
            className="break-inside-avoid overflow-hidden rounded-2xl border border-white/[0.05] bg-[var(--surface-2)]"
            style={{ aspectRatio: `${ratio}` }}
          >
            <div className="relative w-full h-full overflow-hidden bg-[var(--surface-3)]">
              {/* Shimmer sweep */}
              <div
                className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.04] to-transparent -translate-x-full"
                style={{
                  animation: `rv-shimmer 1.8s ease-in-out ${(i * 0.07).toFixed(2)}s infinite`,
                }}
              />
              {/* Bottom label skeleton */}
              <div className="absolute bottom-0 inset-x-0 p-3">
                <div
                  className="h-2.5 rounded bg-white/[0.04] overflow-hidden"
                  style={{ width: `${55 + (i % 3) * 15}%` }}
                >
                  <div
                    className="h-full bg-gradient-to-r from-transparent via-white/[0.07] to-transparent -translate-x-full"
                    style={{ animation: `rv-shimmer 1.8s ease-in-out ${(i * 0.07 + 0.3).toFixed(2)}s infinite` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
