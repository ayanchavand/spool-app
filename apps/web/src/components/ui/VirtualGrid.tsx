import { useEffect, useRef, useState, useCallback } from "react";

/**
 * VirtualGrid — Sentinel-based progressive rendering for grid layouts.
 *
 * Rather than true virtualisation (which requires absolute positioning and
 * complex height math), this component renders items in batches. A sentinel
 * `<div>` sits at the end of the rendered items; when it enters the viewport
 * the next batch is loaded. Items that scroll out remain in the DOM — their
 * thumbnails are already lazy-loaded via IntersectionObserver anyway.
 *
 * This approach works well for libraries of up to ~2,000 items and avoids
 * adding a heavy dependency.
 */

export interface VirtualGridProps {
  /** Total number of items available. */
  totalItems: number;
  /** How many items to add per batch. */
  batchSize?: number;
  /** Render function for a given index. */
  renderItem: (index: number) => React.ReactNode;
  /** CSS class applied to the grid container. */
  className?: string;
}

export function VirtualGrid({
  totalItems,
  batchSize = 40,
  renderItem,
  className,
}: VirtualGridProps) {
  const [visibleCount, setVisibleCount] = useState(() =>
    Math.min(batchSize, totalItems),
  );
  const sentinelRef = useRef<HTMLLIElement>(null);

  // Reset visible count when totalItems changes (e.g. search filter applied)
  useEffect(() => {
    setVisibleCount(Math.min(batchSize, totalItems));
  }, [totalItems, batchSize]);

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(prev + batchSize, totalItems));
  }, [batchSize, totalItems]);

  // Observe sentinel to trigger loading the next batch
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    // No more items to load
    if (visibleCount >= totalItems) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "400px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, totalItems, loadMore]);

  const items: React.ReactNode[] = [];
  for (let i = 0; i < visibleCount; i++) {
    items.push(renderItem(i));
  }

  const hasMore = visibleCount < totalItems;

  return (
    <>
      <ul className={className}>
        {items}
        {hasMore && (
          <li className="rv-load-sentinel" ref={sentinelRef} aria-hidden>
            <span className="rv-spinner" style={{ width: 20, height: 20, border: "2px solid rgba(245,158,11,0.2)", borderTopColor: "var(--color-accent)", borderRadius: "9999px" }} />
          </li>
        )}
      </ul>
    </>
  );
}
