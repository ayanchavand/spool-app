/**
 * Utilities for extracting media (files, web image URLs, HTML sources, Data URIs)
 * from HTML5 Drag and Drop events across browsers (Chrome, Firefox, Safari, Edge).
 */

export interface ExtractedDragMedia {
  type: "files" | "web-urls" | "internal" | "none";
  files: File[];
  urls: string[];
  suggestedName?: string;
  internalPayload?: any;
}

export type DragSourceType = "local-files" | "web-media" | "internal" | "none";

/**
 * Global window-level tracker for drag operations initiated inside this application window.
 * External drags from OS Explorer or other browser windows never fire dragstart in this window.
 */
let isInternalDragActive = false;

if (typeof window !== "undefined") {
  window.addEventListener(
    "dragstart",
    () => {
      isInternalDragActive = true;
    },
    true
  );

  window.addEventListener(
    "dragend",
    () => {
      isInternalDragActive = false;
    },
    true
  );

  window.addEventListener(
    "drop",
    () => {
      setTimeout(() => {
        isInternalDragActive = false;
      }, 50);
    },
    true
  );

  window.addEventListener(
    "pointerup",
    () => {
      isInternalDragActive = false;
    },
    true
  );
}

export function isInternalDrag(): boolean {
  return isInternalDragActive;
}

export function setInternalDrag(active: boolean): void {
  isInternalDragActive = active;
}

/**
 * Extract normalized lowercase MIME types from DataTransfer.
 */
function getNormalizedDataTransferTypes(dt: DataTransfer | null): string[] {
  if (!dt || !dt.types) return [];
  try {
    const rawTypes: string[] = [];
    if (typeof (dt.types as any).length === "number") {
      for (let i = 0; i < dt.types.length; i++) {
        rawTypes.push(String(dt.types[i]));
      }
    } else if (Array.isArray(dt.types)) {
      rawTypes.push(...dt.types);
    } else {
      rawTypes.push(...Array.from(dt.types as any).map((x) => String(x)));
    }
    return rawTypes.map((t) => t.toLowerCase());
  } catch {
    return [];
  }
}

/**
 * Determine the drag source type during dragenter / dragover.
 */
export function getDragSourceType(dt: DataTransfer | null): DragSourceType {
  if (isInternalDragActive) return "internal";

  const types = getNormalizedDataTransferTypes(dt);
  if (types.length === 0) return "none";

  // Check for internal refvault drag marker types
  if (
    types.includes("application/x-refvault-item") ||
    types.includes("application/x-refvault-media") ||
    types.includes("application/x-refvault-folder") ||
    types.includes("application/x-refvault-clip") ||
    types.includes("application/vnd.refvault.item")
  ) {
    return "internal";
  }

  const hasFiles = types.includes("files") || types.includes("application/x-moz-file");

  if (types.includes("application/json") && !hasFiles) {
    return "internal";
  }

  // Pure file drops from OS Explorer
  if (hasFiles) {
    return "local-files";
  }

  const hasHtml = types.includes("text/html");
  const hasUriList = types.includes("text/uri-list");
  const hasMozUrl = types.includes("text/x-moz-url");
  const hasPlainText = types.includes("text/plain") || types.includes("text");

  // If drag contains HTML, URI-list, MozURL or browser text -> Web media from external browser tab
  if (hasHtml || hasUriList || hasMozUrl || hasPlainText) {
    return "web-media";
  }

  return "none";
}

/**
 * Check whether a drag event carries external media (files from desktop or images/links from other websites),
 * while strictly ignoring internal UI operations (organizer cards, folders, clips).
 */
export function isMediaDrag(dt: DataTransfer | null): boolean {
  if (isInternalDragActive) return false;

  const types = getNormalizedDataTransferTypes(dt);
  if (types.length === 0) return false;

  // Custom refvault internal drag types
  if (
    types.includes("application/x-refvault-item") ||
    types.includes("application/x-refvault-media") ||
    types.includes("application/x-refvault-folder") ||
    types.includes("application/x-refvault-clip") ||
    types.includes("application/vnd.refvault.item")
  ) {
    return false;
  }

  const hasFiles = types.includes("files") || types.includes("application/x-moz-file");

  // Pure JSON drag is internal application state transfer
  if (types.includes("application/json") && !hasFiles) {
    return false;
  }

  const hasUriList = types.includes("text/uri-list");
  const hasMozUrl = types.includes("text/x-moz-url");
  const hasHtml = types.includes("text/html");
  const hasPlainText = types.includes("text/plain") || types.includes("text");

  return hasFiles || hasUriList || hasMozUrl || hasHtml || hasPlainText;
}

/**
 * Extract all media items (local files, web URLs, or internal ref-vault payload)
 * from a drop event's DataTransfer object.
 */
export function extractMediaFromDataTransfer(dt: DataTransfer | null): ExtractedDragMedia {
  if (!dt) {
    return { type: "none", files: [], urls: [] };
  }

  // 1. Check for internal RefVault JSON / custom drag payloads
  const rawCustomJson =
    dt.getData("application/x-refvault-media") ||
    dt.getData("application/x-refvault-folder") ||
    dt.getData("application/x-refvault-clip") ||
    dt.getData("application/json");

  if (rawCustomJson) {
    try {
      const parsed = JSON.parse(rawCustomJson);
      if (
        parsed &&
        (parsed.relativePath ||
          parsed.mediaPaths ||
          parsed.nodeId ||
          parsed.folderPath ||
          parsed.folderName ||
          parsed.type === "folder" ||
          parsed.type === "media" ||
          parsed.type === "video" ||
          parsed.type === "image")
      ) {
        return {
          type: "internal",
          files: [],
          urls: [],
          internalPayload: parsed,
        };
      }
    } catch {
      // Not a valid JSON payload, proceed
    }
  }

  if (isInternalDragActive) {
    return { type: "internal", files: [], urls: [] };
  }

  // 2. Check for local desktop files (pure file drops from OS)
  if (dt.files && dt.files.length > 0) {
    const validFiles = Array.from(dt.files).filter((f) => f.size > 0 || f.name);
    const types = Array.from(dt.types || []);
    if (validFiles.length > 0 && !types.includes("text/uri-list") && !types.includes("text/x-moz-url")) {
      return {
        type: "files",
        files: validFiles,
        urls: [],
      };
    }
  }

  // 3. Extract web URLs and image sources (exact 1 URL per distinct image)
  const urls: string[] = [];
  let suggestedName: string | undefined;

  // A. Parse text/html for <img> tags or links
  const html = dt.getData("text/html");
  if (html) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      const imgElements = Array.from(doc.querySelectorAll("img"));
      if (imgElements.length > 0) {
        for (const img of imgElements) {
          let bestSrc: string | null = null;

          // 1. Check srcset for high-res image
          const srcset = img.getAttribute("srcset");
          if (srcset) {
            const highRes = parseBestSrcset(srcset);
            if (highRes && isValidUrlOrData(highRes)) {
              bestSrc = highRes;
            }
          }

          // 2. Check data attributes for full-res images
          if (!bestSrc) {
            const dataSrc =
              img.getAttribute("data-original") ||
              img.getAttribute("data-original-url") ||
              img.getAttribute("data-full-url") ||
              img.getAttribute("data-zoom-src") ||
              img.getAttribute("data-src") ||
              img.getAttribute("data-lazy-src");
            if (dataSrc && isValidUrlOrData(dataSrc)) {
              bestSrc = dataSrc;
            }
          }

          // 3. If parent <a> links to a direct image, use it
          if (!bestSrc) {
            const parentLink = img.closest("a");
            if (parentLink) {
              const href = parentLink.getAttribute("href");
              if (href && isLikelyDirectMediaUrl(href) && isValidUrlOrData(href)) {
                bestSrc = href;
              }
            }
          }

          // 4. Fallback to standard src
          if (!bestSrc) {
            const src = img.getAttribute("src");
            if (src && isValidUrlOrData(src)) {
              bestSrc = src;
            }
          }

          if (bestSrc && isValidUrlOrData(bestSrc)) {
            urls.push(bestSrc);
            if (!suggestedName && img.getAttribute("alt")) {
              suggestedName = img.getAttribute("alt") || undefined;
            }
          }
        }
      } else {
        // No <img> tags: check standalone <a> links
        const linkElements = Array.from(doc.querySelectorAll("a"));
        for (const a of linkElements) {
          const href = a.getAttribute("href");
          if (href && isValidUrlOrData(href)) {
            urls.push(href);
            if (!suggestedName && a.textContent?.trim()) {
              suggestedName = a.textContent.trim();
            }
            break;
          }
        }
      }
    } catch {
      // DOMParser failed, continue to other types
    }
  }

  // B. Parse text/uri-list only if text/html yielded no URLs
  if (urls.length === 0) {
    const uriList = dt.getData("text/uri-list");
    if (uriList) {
      const lines = uriList.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#") && isValidUrlOrData(trimmed)) {
          urls.push(trimmed);
          break;
        }
      }
    }
  }

  // C. Parse text/x-moz-url only if still no URLs
  if (urls.length === 0) {
    const mozUrl = dt.getData("text/x-moz-url");
    if (mozUrl) {
      const parts = mozUrl.split(/\r?\n/);
      if (parts[0] && isValidUrlOrData(parts[0].trim())) {
        urls.push(parts[0].trim());
        if (parts[1] && !suggestedName) {
          suggestedName = parts[1].trim();
        }
      }
    }
  }

  // D. Parse text/plain fallback only if still no URLs
  if (urls.length === 0) {
    const plainText = dt.getData("text/plain");
    if (plainText) {
      const trimmed = plainText.trim();
      if (isValidUrlOrData(trimmed)) {
        urls.push(trimmed);
      }
    }
  }

  // E. Fallback to dt.files if urls empty
  if (urls.length === 0 && dt.files && dt.files.length > 0) {
    const validFiles = Array.from(dt.files).filter((f) => f.size > 0 || f.name);
    if (validFiles.length > 0) {
      return {
        type: "files",
        files: validFiles,
        urls: [],
      };
    }
  }

  // Deduplicate URLs while preserving order
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const u of urls) {
    const normalized = u.trim();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      uniqueUrls.push(normalized);
    }
  }

  if (uniqueUrls.length > 0) {
    return {
      type: "web-urls",
      files: [],
      urls: uniqueUrls,
      suggestedName,
    };
  }

  return { type: "none", files: [], urls: [] };
}

function isValidUrlOrData(str: string): boolean {
  if (!str) return false;
  const s = str.trim().toLowerCase();
  return s.startsWith("http://") || s.startsWith("https://") || s.startsWith("data:image/") || s.startsWith("//");
}

function isLikelyDirectMediaUrl(urlStr: string): boolean {
  try {
    const clean = urlStr.split("?")[0]?.toLowerCase() || "";
    return (
      clean.endsWith(".png") ||
      clean.endsWith(".jpg") ||
      clean.endsWith(".jpeg") ||
      clean.endsWith(".webp") ||
      clean.endsWith(".gif") ||
      clean.endsWith(".avif") ||
      clean.endsWith(".svg") ||
      clean.endsWith(".bmp") ||
      clean.endsWith(".mp4") ||
      clean.endsWith(".webm") ||
      clean.endsWith(".mov") ||
      urlStr.startsWith("data:image/") ||
      urlStr.includes("pinimg.com") ||
      urlStr.includes("images.unsplash.com") ||
      urlStr.includes("artstation.com") ||
      urlStr.includes("i.redd.it") ||
      urlStr.includes("pbs.twimg.com") ||
      urlStr.includes("imgur.com")
    );
  } catch {
    return false;
  }
}

function parseBestSrcset(srcset: string): string | null {
  const parts = srcset.split(",");
  let bestUrl: string | null = null;
  let maxDescriptor = 0;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const candidateUrl = tokens[0];
    if (!candidateUrl) continue;

    if (tokens.length === 1) {
      if (!bestUrl) bestUrl = candidateUrl;
    } else {
      const descriptor = tokens[1] || "";
      let score = 1;
      if (descriptor.endsWith("w")) {
        score = parseInt(descriptor, 10) || 1;
      } else if (descriptor.endsWith("x")) {
        score = (parseFloat(descriptor) || 1) * 1000;
      }
      if (score > maxDescriptor) {
        maxDescriptor = score;
        bestUrl = candidateUrl;
      }
    }
  }

  return bestUrl;
}
