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
  overscanRows = 3,
}: VirtualGridProps) {
  const containerRef = useRef<HTMLUListElement>(null);
  const firstItemRef = useRef<HTMLDivElement>(null);

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(800);
  const [columns, setColumns] = useState(4);
  const [measuredRowHeight, setMeasuredRowHeight] = useState(estimatedRowHeight);

  // Measure columns and row height dynamically from container & items
  const updateLayoutMetrics = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    // Measure viewport height from window or scroll container
    setViewportHeight(window.innerHeight);

    // Compute column count by checking computed style grid-template-columns
    const computedStyle = window.getComputedStyle(container);
    const gridCols = computedStyle.getPropertyValue("grid-template-columns");
    if (gridCols && gridCols !== "none") {
      const colCount = gridCols.trim().split(/\s+/).length;
      if (colCount > 0) setColumns(colCount);
    } else {
      // Fallback calculation based on clientWidth
      const width = container.clientWidth;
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
        setMeasuredRowHeight(rect.height + gap);
      }
    }
  }, []);

  // Track window & scroll container position
  useEffect(() => {
    updateLayoutMetrics();

    let scrollParent: HTMLElement | Window = window;
    const container = containerRef.current;

    // Find scrollable parent if any
    let parent = container?.parentElement;
    while (parent && parent !== document.body) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") {
        scrollParent = parent;
        break;
      }
      parent = parent.parentElement;
    }

    const handleScroll = () => {
      if (scrollParent === window) {
        if (container) {
          const rect = container.getBoundingClientRect();
          const top = Math.max(0, -rect.top);
          setScrollTop(top);
        }
      } else {
        const el = scrollParent as HTMLElement;
        if (container) {
          const containerRect = container.getBoundingClientRect();
          const parentRect = el.getBoundingClientRect();
          const top = Math.max(0, parentRect.top - containerRect.top);
          setScrollTop(top);
        }
      }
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

    if (container) {
      resizeObserver.observe(container);
    }

    return () => {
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
    <div className="rv-virtual-grid-wrapper" style={{ width: "100%" }}>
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

