import { useEffect, useRef, useState } from "react";

/**
 * Caps how many hidden <video> elements can be decoding a frame at once.
 * Without this, a grid of 20+ cards would all start downloading video
 * just to render a thumbnail, competing for bandwidth and CPU.
 */
const MAX_CONCURRENT_THUMBNAILS = 8;

/** If a held slot isn't released within this window, force-release it. */
const SLOT_TIMEOUT_MS = 8000;

let activeCount = 0;
const waiters: Array<() => void> = [];

/**
 * Helper to open and retrieve list of frames from the client-side Cache Storage.
 */
async function getFromClientCache(key: string): Promise<string[] | null> {
  try {
    const cache = await caches.open("thumbnail-extraction-cache-v2");
    const response = await cache.match(key);
    if (response) {
      const data = await response.json();
      return data.frames || null;
    }
  } catch {
    // Ignore cache errors (e.g. private browsing mode)
  }
  return null;
}

/**
 * Helper to save extracted frames to the client-side Cache Storage.
 */
async function saveToClientCache(key: string, frames: string[]): Promise<void> {
  try {
    const cache = await caches.open("thumbnail-extraction-cache-v2");
    const response = new Response(JSON.stringify({ frames }), {
      headers: { "Content-Type": "application/json" },
    });
    await cache.put(key, response);
  } catch {
    // Ignore cache errors
  }
}

/**
 * Acquires a decoding slot with a customizable concurrency limit.
 * Returns a release function that:
 *  - is idempotent (safe to call more than once, or never)
 *  - auto-fires after SLOT_TIMEOUT_MS so a stuck decode/seek/network
 *    stall can never hold a slot forever.
 */
function acquireSlotWithLimit(
  limit: number,
  timeoutMs: number = SLOT_TIMEOUT_MS,
): Promise<() => void> {
  const promise =
    activeCount < limit
      ? ((activeCount += 1), Promise.resolve())
      : new Promise<void>((resolve) => {
          waiters.push(() => {
            activeCount += 1;
            resolve();
          });
        });

  return promise.then(() => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      activeCount = Math.max(0, activeCount - 1);
      const next = waiters.shift();
      if (next) {
        next();
      }
    };
    const timer = setTimeout(release, timeoutMs);
    return release;
  });
}

interface UseLazyThumbnailOptions {
  mediaUrl: string;
  posterUrl?: string;
  /** How far outside the viewport to start decoding, e.g. "200px" */
  rootMargin?: string;
}

/**
 * Only starts client-side thumbnail generation once the element is
 * scrolled near the viewport, and queues behind a global concurrency
 * cap so at most a few decode at once.
 */
export function useLazyThumbnail({
  mediaUrl,
  posterUrl,
  rootMargin = "200px",
}: UseLazyThumbnailOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [poster, setPoster] = useState<string | undefined>(undefined);
  const [isCached, setIsCached] = useState(false);

  // Reset state when mediaUrl or posterUrl changes
  useEffect(() => {
    setIsVisible(false);
    setIsCached(false);
    if (posterUrl) {
      setPoster(posterUrl);
    } else {
      setPoster(undefined);
    }
  }, [mediaUrl, posterUrl]);

  // Listen for thumbnail regeneration events to force cache invalidation
  useEffect(() => {
    function handleRefresh() {
      setIsCached(false);
      if (posterUrl) {
        const sep = posterUrl.includes("?") ? "&" : "?";
        setPoster(`${posterUrl}${sep}_t=${Date.now()}`);
      }
    }
    window.addEventListener("rv-thumbnails-regenerated", handleRefresh);
    return () => window.removeEventListener("rv-thumbnails-regenerated", handleRefresh);
  }, [posterUrl]);

  // Watch for the card entering (or nearing) the viewport
  useEffect(() => {
    const node = containerRef.current;
    if (!node || posterUrl) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [mediaUrl, posterUrl, rootMargin]);

  // Try loading from client-side Cache Storage
  useEffect(() => {
    if (posterUrl || !isVisible || isCached) {
      return;
    }

    let active = true;
    getFromClientCache(mediaUrl).then((cachedFrames) => {
      if (active && cachedFrames && cachedFrames.length > 0) {
        setPoster(cachedFrames[0]);
        setIsCached(true);
      }
    });

    return () => {
      active = false;
    };
  }, [isVisible, mediaUrl, posterUrl, isCached]);

  // Client-side extraction fallback
  useEffect(() => {
    if (posterUrl || !isVisible || isCached) {
      return;
    }

    let cancelled = false;
    const videoElement = document.createElement("video");
    const canvas = document.createElement("canvas");

    const cleanupVideo = () => {
      videoElement.pause();
      videoElement.removeAttribute("src");
      videoElement.load();
    };

    acquireSlotWithLimit(MAX_CONCURRENT_THUMBNAILS).then((release) => {
      if (cancelled) {
        cleanupVideo();
        release();
        return;
      }

      videoElement.src = mediaUrl;
      videoElement.muted = true;
      videoElement.preload = "metadata";
      videoElement.crossOrigin = "anonymous";
      videoElement.playsInline = true;
      videoElement.setAttribute("playsinline", "true");

      const onSeeked = () => {
        if (cancelled) {
          cleanupVideo();
          release();
          return;
        }

        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext("2d");

        if (!ctx) {
          cleanupVideo();
          release();
          return;
        }

        try {
          ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
          setPoster(dataUrl);
          setIsCached(true);
          saveToClientCache(mediaUrl, [dataUrl]);
        } catch (e) {
          if (!cancelled) {
            setPoster(undefined);
          }
        } finally {
          cleanupVideo();
          release();
        }
      };

      const onLoadedMetadata = () => {
        if (cancelled) {
          cleanupVideo();
          release();
          return;
        }
        const duration = videoElement.duration;
        let targetTime = 1.0;
        if (duration && duration > 0) {
          targetTime = Math.min(Math.max(duration * 0.20, 1.0), Math.max(duration - 0.5, 0.1));
        }
        videoElement.currentTime = targetTime;
      };

      const onError = () => {
        if (!cancelled) {
          setPoster(undefined);
        }
        cleanupVideo();
        release();
      };

      videoElement.addEventListener("loadedmetadata", onLoadedMetadata);
      videoElement.addEventListener("seeked", onSeeked);
      videoElement.addEventListener("error", onError);

      videoElement.load();
    });

    return () => {
      cancelled = true;
      cleanupVideo();
    };
  }, [mediaUrl, posterUrl, isVisible, isCached]);

  return { containerRef, poster };
}

interface UseDynamicThumbnailOptions extends UseLazyThumbnailOptions {
  frameCount?: number;
  isHovering?: boolean;
}

/**
 * Hook that extracts and cycles through multiple frames from a video when hovering,
 * changing the displayed frame every 2-3 seconds for a dynamic effect.
 *
 * Optimized for mobile: skips dynamic cycling and limits concurrent extraction.
 * Optimized for desktop: only extracts additional frames when the user actually hovers.
 */
export function useDynamicThumbnail({
  mediaUrl,
  posterUrl,
  rootMargin = "200px",
  frameCount = 4,
  isHovering = false,
}: UseDynamicThumbnailOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [poster, setPoster] = useState<string | undefined>(undefined);
  const [frames, setFrames] = useState<string[]>([]);
  const currentFrameIndexRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const firstFrameRef = useRef<string | undefined>(undefined);
  const [isMobile, setIsMobile] = useState(false);
  const [shouldExtract, setShouldExtract] = useState(false);

  // Check if this is a touch device (no hover capability)
  useEffect(() => {
    setIsMobile(window.matchMedia("(hover: none)").matches);
  }, []);

  // Watch for the card entering (or nearing) the viewport
  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [mediaUrl, posterUrl, rootMargin, isMobile]);

  // Reset state and set initial poster when mediaUrl or posterUrl changes
  useEffect(() => {
    setFrames([]);
    firstFrameRef.current = undefined;
    currentFrameIndexRef.current = 0;
    setShouldExtract(false);
    setIsVisible(false);
    if (posterUrl) {
      setPoster(posterUrl);
    } else {
      setPoster(undefined);
    }
  }, [mediaUrl, posterUrl]);

  // Listen for thumbnail regeneration events to force cache invalidation
  useEffect(() => {
    function handleRefresh() {
      setFrames([]);
      firstFrameRef.current = undefined;
      currentFrameIndexRef.current = 0;
      if (posterUrl) {
        const sep = posterUrl.includes("?") ? "&" : "?";
        setPoster(`${posterUrl}${sep}_t=${Date.now()}`);
      }
    }
    window.addEventListener("rv-thumbnails-regenerated", handleRefresh);
    return () => window.removeEventListener("rv-thumbnails-regenerated", handleRefresh);
  }, [posterUrl]);

  // Load from client-side Cache Storage if available
  useEffect(() => {
    if (!isVisible || frames.length > 0) {
      return;
    }

    let active = true;
    getFromClientCache(mediaUrl).then((cachedFrames) => {
      if (active && cachedFrames && cachedFrames.length > 0) {
        setFrames(cachedFrames);
        const randomIndex =
          cachedFrames.length > 1
            ? 1 + Math.floor(Math.random() * (cachedFrames.length - 1))
            : 0;
        firstFrameRef.current = cachedFrames[randomIndex];
        setPoster(cachedFrames[randomIndex]);
        currentFrameIndexRef.current = randomIndex;
      }
    });

    return () => {
      active = false;
    };
  }, [isVisible, mediaUrl, frames.length]);

  // Determine when to extract frames client-side:
  // Skip client-side decoding if posterUrl exists and user is NOT hovering.
  useEffect(() => {
    if (!isVisible || frames.length > 0) {
      return;
    }
    if (posterUrl && !isHovering) {
      return;
    }
    setShouldExtract(true);
  }, [isVisible, frames.length, posterUrl, isHovering]);

  // Client-side extraction effect
  useEffect(() => {
    if (!shouldExtract || frames.length > 0) {
      return;
    }

    let cancelled = false;
    const videoElement = document.createElement("video");
    const canvas = document.createElement("canvas");

    // Reduce concurrent decodes on mobile to prevent blocking UI thread
    const maxConcurrency = isMobile ? 3 : MAX_CONCURRENT_THUMBNAILS;

    acquireSlotWithLimit(maxConcurrency).then((release) => {
      if (cancelled) {
        release();
        return;
      }

      videoElement.src = mediaUrl;
      videoElement.muted = true;
      videoElement.preload = "metadata";
      videoElement.crossOrigin = "anonymous";
      videoElement.playsInline = true;
      videoElement.setAttribute("playsinline", "true");

      const cleanupVideo = () => {
        videoElement.pause();
        videoElement.removeAttribute("src");
        videoElement.load();
      };

      const onLoadedMetadata = () => {
        if (cancelled) {
          cleanupVideo();
          release();
          return;
        }

        const duration = videoElement.duration;
        if (!duration || duration === Infinity) {
          cleanupVideo();
          release();
          return;
        }

        const actualFrameCount = frameCount;

        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext("2d");

        if (!ctx) {
          cleanupVideo();
          release();
          return;
        }

        const extractedFrames: string[] = [];
        let framesExtracted = 0;

        const captureCurrentFrame = (): string => {
          ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", 0.75);
        };

        const finish = () => {
          if (!cancelled && extractedFrames.length > 0) {
            const randomIndex =
              extractedFrames.length > 1
                ? 1 + Math.floor(Math.random() * (extractedFrames.length - 1))
                : 0;
            
            setFrames(extractedFrames);
            firstFrameRef.current = extractedFrames[randomIndex];
            setPoster(extractedFrames[randomIndex]);
            currentFrameIndexRef.current = randomIndex;

            // Cache generated frames
            saveToClientCache(mediaUrl, extractedFrames);
          }
          cleanupVideo();
          release();
          videoElement.removeEventListener("seeked", onSeeked);
        };

        const advance = () => {
          if (framesExtracted < actualFrameCount) {
            const startRatio = 0.15;
            const endRatio = 0.85;
            const stepRatio = actualFrameCount > 1 ? (endRatio - startRatio) / (actualFrameCount - 1) : 0;
            const seekRatio = actualFrameCount > 1 ? startRatio + stepRatio * framesExtracted : 0.25;
            const seekTime = Math.min(Math.max(duration * seekRatio, 0.5), Math.max(duration - 0.5, 0.1));

            videoElement.currentTime = seekTime;
            framesExtracted += 1;
          } else {
            finish();
          }
        };

        const onSeeked = () => {
          if (cancelled) {
            cleanupVideo();
            release();
            return;
          }
          try {
            extractedFrames.push(captureCurrentFrame());
            advance();
          } catch (e) {
            cleanupVideo();
            release();
            videoElement.removeEventListener("seeked", onSeeked);
          }
        };

        videoElement.addEventListener("seeked", onSeeked);
        videoElement.addEventListener("error", () => {
          if (!cancelled && posterUrl) {
            setPoster(posterUrl);
          }
          cleanupVideo();
          release();
          videoElement.removeEventListener("seeked", onSeeked);
        });

        // Start the process
        advance();
      };

      videoElement.addEventListener("loadedmetadata", onLoadedMetadata);

      videoElement.load();
    });

    return () => {
      cancelled = true;
      videoElement.pause();
      videoElement.removeAttribute("src");
      videoElement.load();
    };
  }, [mediaUrl, shouldExtract, frameCount, isMobile, posterUrl, frames.length]);

  // Start/stop cycling based on hover state
  useEffect(() => {
    if (!isHovering || frames.length === 0) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (firstFrameRef.current) {
        setPoster(firstFrameRef.current);
      } else if (posterUrl) {
        setPoster(posterUrl);
      }
      return;
    }

    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      currentFrameIndexRef.current = (currentFrameIndexRef.current + 1) % frames.length;
      setPoster(frames[currentFrameIndexRef.current]);
    }, 2500);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isHovering, frames, posterUrl]);

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  return { containerRef, poster };
}

// Avoid warming the same URL twice in one session.
const prefetchedUrls = new Set<string>();

/**
 * Warms the browser's connection/cache for a media URL on hover or focus,
 * so playback starts faster if the user actually clicks. Uses
 * preload="metadata" rather than a full fetch, so it stays cheap.
 */
export function usePrefetchOnHover(mediaUrl: string) {
  function prefetch() {
    if (!mediaUrl || prefetchedUrls.has(mediaUrl)) {
      return;
    }
    prefetchedUrls.add(mediaUrl);

    acquireSlotWithLimit(MAX_CONCURRENT_THUMBNAILS).then((release) => {
      const warmupVideo = document.createElement("video");
      warmupVideo.preload = "metadata";
      warmupVideo.muted = true;

      const cleanup = () => {
        warmupVideo.pause();
        warmupVideo.removeAttribute("src");
        warmupVideo.load();
        release();
      };
      warmupVideo.addEventListener("loadedmetadata", cleanup, { once: true });
      warmupVideo.addEventListener("error", cleanup, { once: true });

      warmupVideo.src = mediaUrl;
    });
  }

  return {
    onMouseEnter: prefetch,
    onFocus: prefetch,
  };
}