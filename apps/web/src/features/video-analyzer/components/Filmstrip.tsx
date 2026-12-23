import { useEffect, useMemo, useRef, useState } from "react";
import { apiUrl } from "../../../lib/api";

interface FilmstripProps {
  rootPath: string;
  mediaPath: string;
  /** Visible time window the strip covers. */
  viewStart: number;
  viewEnd: number;
  /** Width / height of the video. */
  aspect: number;
  height: number;
}

const TILE_HEIGHT = 72; // server-side tile height (px); scaled down in CSS
const MAX_TILES = 160;

/**
 * Thumbnail strip under the timeline. The server renders one JPG sprite (a single row of
 * evenly spaced frames across [viewStart, viewEnd]) and caches it in `.vault/filmstrips`;
 * each cell shows one tile via background-position.
 */
export function Filmstrip({ rootPath, mediaPath, viewStart, viewEnd, aspect, height }: FilmstripProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [request, setRequest] = useState<{ url: string; count: number } | null>(null);
  const [loaded, setLoaded] = useState<{ url: string; count: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Number of tiles so each cell keeps roughly the video's aspect ratio.
  const count = useMemo(() => {
    if (width <= 0 || !(aspect > 0)) return 0;
    const cellW = height * aspect;
    return Math.max(2, Math.min(MAX_TILES, Math.round(width / cellW)));
  }, [width, height, aspect]);

  // Debounce sprite requests while the window or size is changing.
  useEffect(() => {
    if (count <= 0 || !(viewEnd > viewStart)) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        rootPath,
        mediaPath,
        start: viewStart.toFixed(3),
        end: viewEnd.toFixed(3),
        count: String(count),
        height: String(TILE_HEIGHT),
      });
      setFailed(false);
      setRequest({ url: apiUrl(`/api/videos/filmstrip?${params.toString()}`), count });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rootPath, mediaPath, viewStart, viewEnd, count]);

  // Preload so the old strip stays visible until the new one is ready.
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLoaded(request);
    };
    img.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    img.src = request.url;
    return () => {
      cancelled = true;
    };
  }, [request]);

  const shown = loaded;
  const isStale = !!request && loaded?.url !== request.url;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 flex overflow-hidden bg-[var(--surface-0)] pointer-events-none"
      style={{ height }}
      aria-hidden="true"
    >
      {shown &&
        !failed &&
        Array.from({ length: shown.count }, (_, i) => (
          <div
            key={i}
            className="h-full flex-1 border-r border-black/40 last:border-r-0"
            style={{
              backgroundImage: `url("${shown.url}")`,
              backgroundSize: `${shown.count * 100}% 100%`,
              backgroundPosition: `${shown.count > 1 ? (i / (shown.count - 1)) * 100 : 0}% 0`,
              opacity: isStale ? 0.5 : 0.85,
            }}
          />
        ))}
      {failed && (
        <div className="flex-1 flex items-center justify-center text-[10px] text-[var(--text-ghost)]">
          Filmstrip unavailable
        </div>
      )}
    </div>
  );
}
