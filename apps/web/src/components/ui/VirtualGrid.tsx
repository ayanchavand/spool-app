import { useEffect, useRef, useState, useCallback, useMemo } from "react";

/**
 * VirtualGrid — Windowed virtualization for responsive grid layouts.
 *
 * Automatically measures grid columns and row heights dynamically.
 * Computes visible index range based on scroll offset + overscan buffer.
 * Unmounts off-screen DOM nodes above and below the viewport, replacing them
 * with top and bottom spacer elements so DOM node count remains constant (~30-60 nodes)
 * regardless of library size (e.g. 100,000 items).
 */

export interface VirtualGridProps {
  /** Total number of items available. */
  totalItems: number;
  /** Legacy batch size fallback / overscan hint. */
  batchSize?: number;
  /** Render function for a given index. */
  renderItem: (index: number) => React.ReactNode;
  /** CSS class applied to the grid container. */
  className?: string;
  /** Estimated row height in pixels (default: 320). */
  estimatedRowHeight?: number;
  /** Number of extra rows to render above and below viewport (default: 3). */
  overscanRows?: number;
}

export function VirtualGrid({
  totalItems,
  renderItem,
  className,
  estimatedRowHeight = 320,
  overscanRows = 10,
}: VirtualGridProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLUListElement>(null);
  const firstItemRef = useRef<HTMLDivElement>(null);

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(800);
  const [columns, setColumns] = useState(4);
  const [measuredRowHeight, setMeasuredRowHeight] = useState(estimatedRowHeight);

  // Measure columns and row height dynamically from container & items
  const updateLayoutMetrics = useCallback(() => {
    const wrapper = wrapperRef.current;
    const container = containerRef.current;
    if (!wrapper && !container) return;

    // Measure viewport height from window
    setViewportHeight(window.innerHeight);

    const targetEl = container || wrapper;
    if (targetEl) {
      // Compute column count by checking computed style grid-template-columns
      const computedStyle = window.getComputedStyle(targetEl);
      const gridCols = computedStyle.getPropertyValue("grid-template-columns");
      if (gridCols && gridCols !== "none") {
        const colCount = gridCols.trim().split(/\s+/).length;
        if (colCount > 0) setColumns(colCount);
      } else {
        // Fallback calculation based on clientWidth
        const width = targetEl.clientWidth;
        if (width < 640) setColumns(2);
        else if (width < 768) setColumns(3);
        else if (width < 1024) setColumns(4);
        else if (width < 1280) setColumns(5);
        else setColumns(6);
      }

      // Measure actual rendered row height if available
      if (firstItemRef.current) {
        const rect = firstItemRef.current.getBoundingClientRect();
        if (rect.height > 50) {
          // Add estimated vertical gap (~16px)
          const gap = parseFloat(computedStyle.rowGap || computedStyle.gap || "16");
          const newHeight = rect.height + gap;
          setMeasuredRowHeight((prev) => {
            // Only update if difference is meaningful to prevent state updates while scrolling
            if (Math.abs(prev - newHeight) > 8) {
              return newHeight;
            }
            return prev;
          });
        }
      }
    }
  }, []);

  // Track window & scroll container position
  useEffect(() => {
    updateLayoutMetrics();

    let scrollParent: HTMLElement | Window = window;
    const wrapper = wrapperRef.current;

    // Find scrollable parent if any
    let parent = wrapper?.parentElement;
    while (parent && parent !== document.body) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") {
        scrollParent = parent;
        break;
      }
      parent = parent.parentElement;
    }

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const currentWrapper = wrapperRef.current;
        if (!currentWrapper) return;

        let top = 0;
        if (scrollParent === window) {
          const rect = currentWrapper.getBoundingClientRect();
          top = Math.max(0, -rect.top);
        } else {
          const el = scrollParent as HTMLElement;
          const wrapperRect = currentWrapper.getBoundingClientRect();
          const parentRect = el.getBoundingClientRect();
          top = Math.max(0, parentRect.top - wrapperRect.top);
        }

        setScrollTop((prev) => {
          if (Math.abs(prev - top) >= 4) {
            return top;
          }
          return prev;
        });
      });
    };

    const handleResize = () => {
      updateLayoutMetrics();
      handleScroll();
    };

    handleScroll();

    scrollParent.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize);

    const resizeObserver = new ResizeObserver(() => {
      updateLayoutMetrics();
      handleScroll();
    });

    if (wrapper) {
      resizeObserver.observe(wrapper);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      scrollParent.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
    };
  }, [updateLayoutMetrics]);

  // Windowing range calculations
  const totalRows = Math.ceil(totalItems / columns);
  const rowHeight = measuredRowHeight || estimatedRowHeight;

  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - overscanRows);
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscanRows);

  const startIndex = Math.max(0, startRow * columns);
  const endIndex = Math.min(totalItems, endRow * columns);

  const topSpacerHeight = startRow * rowHeight;
  const bottomSpacerHeight = Math.max(0, (totalRows - endRow) * rowHeight);

  // Render visible items
  const visibleItems = useMemo(() => {
    const items: React.ReactNode[] = [];
    for (let i = startIndex; i < endIndex; i++) {
      const node = renderItem(i);
      if (i === startIndex) {
        items.push(
          <div key={`item-${i}`} ref={firstItemRef} style={{ display: "contents" }}>
            {node}
          </div>
        );
      } else {
        items.push(node);
      }
    }
    return items;
  }, [startIndex, endIndex, renderItem]);

  if (totalItems === 0) {
    return null;
  }

  return (
    <div ref={wrapperRef} className="rv-virtual-grid-wrapper" style={{ width: "100%", position: "relative" }}>
      {/* Top spacer for unmounted rows */}
      {topSpacerHeight > 0 && (
        <div
          aria-hidden="true"
          style={{ height: `${topSpacerHeight}px`, width: "100%", pointerEvents: "none" }}
        />
      )}

      {/* Grid container rendering only visible items */}
      <ul ref={containerRef} className={className}>
        {visibleItems}
      </ul>

      {/* Bottom spacer for unmounted rows */}
      {bottomSpacerHeight > 0 && (
        <div
          aria-hidden="true"
          style={{ height: `${bottomSpacerHeight}px`, width: "100%", pointerEvents: "none" }}
        />
      )}
    </div>
  );
}

