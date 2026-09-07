import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { Film, Folder, Sparkles, Globe, ImageDown, Download, CheckCircle2 } from "lucide-react";
import { createPortal } from "react-dom";
import { Dialog, useToast } from "../../components/ui";
import { importMediaFromUrl } from "../../lib/api";
import {
  isMediaDrag,
  isInternalDrag,
  extractMediaFromDataTransfer,
  getDragSourceType,
  type DragSourceType,
} from "../../utils/webMediaDrag";
import type { LibraryConfig } from "@reference-vault/shared";

const VideoImport = lazy(() =>
  import("./VideoImport").then((m) => ({ default: m.VideoImport }))
);

interface GlobalDragOverlayProps {
  rootPath: string;
  libraryConfig?: LibraryConfig;
  onImportSuccess?: () => void;
  disabled?: boolean;
}

/**
 * Check if the drag cursor has actually left the browser viewport.
 * Standard `dragleave` fires on every internal DOM boundary cross —
 * we only want to dismiss the overlay when the cursor exits the window.
 */
function isCursorOutsideViewport(e: DragEvent): boolean {
  if (e.relatedTarget !== null) return false;
  const { clientX, clientY } = e;
  return (
    clientX <= 0 ||
    clientY <= 0 ||
    clientX >= window.innerWidth ||
    clientY >= window.innerHeight
  );
}

export function GlobalDragOverlay({ rootPath, libraryConfig, onImportSuccess, disabled = false }: GlobalDragOverlayProps) {
  const { showToast } = useToast();

  // Overlay visibility — controls CSS classes, NOT conditional rendering
  const [isVisible, setIsVisible] = useState(false);
  const isVisibleRef = useRef(false);

  // Distinguish between local desktop files vs web images from browser tabs
  const [dragSourceType, setDragSourceType] = useState<DragSourceType>("local-files");
  const dragSourceTypeRef = useRef<DragSourceType>("local-files");

  // Which zone the cursor is hovering over (for visual highlight only)
  const [hoveredZone, setHoveredZone] = useState<"video" | "media" | null>(null);

  // Import modal state
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    files: File[];
    importType: "video" | "media";
  }>({
    open: false,
    files: [],
    importType: "video",
  });

  const importModalOpenRef = useRef(false);
  useEffect(() => {
    importModalOpenRef.current = importModalState.open;
  }, [importModalState.open]);

  // Track enter/leave depth to handle nested DOM elements
  const dragDepth = useRef(0);

  // Throttle zone highlight updates during dragover (fires 60+ fps)
  const lastZoneUpdate = useRef(0);

  const show = useCallback((sourceType: DragSourceType) => {
    if (sourceType !== "web-media" && sourceType !== "local-files") return;
    const activeType = sourceType;
    dragSourceTypeRef.current = activeType;
    setDragSourceType(activeType);

    if (!isVisibleRef.current) {
      isVisibleRef.current = true;
      setIsVisible(true);
      setHoveredZone(null);
    }
  }, []);

  const hide = useCallback(() => {
    dragDepth.current = 0;
    if (isVisibleRef.current) {
      isVisibleRef.current = false;
      setIsVisible(false);
      setHoveredZone(null);
    }
  }, []);

  useEffect(() => {
    if (disabled) {
      hide();
      return;
    }

    function onDragEnter(e: DragEvent) {
      if (isInternalDrag() || !isMediaDrag(e.dataTransfer)) return;
      e.preventDefault();

      const detectedSource = getDragSourceType(e.dataTransfer);
      if (detectedSource !== "web-media" && detectedSource !== "local-files") return;

      dragDepth.current += 1;

      // Don't show overlay if import dialog is already open
      if (importModalOpenRef.current) return;

      dragSourceTypeRef.current = detectedSource;
      setDragSourceType(detectedSource);

      if (dragDepth.current === 1) {
        show(detectedSource);
      }
    }

    function onDragLeave(e: DragEvent) {
      if (isInternalDrag()) {
        hide();
        return;
      }
      if (!isMediaDrag(e.dataTransfer)) return;
      e.preventDefault();

      dragDepth.current = Math.max(0, dragDepth.current - 1);

      // Only hide when cursor truly left the viewport or depth hit 0
      if (dragDepth.current === 0 || isCursorOutsideViewport(e)) {
        hide();
      }
    }

    function onDragOver(e: DragEvent) {
      if (isInternalDrag() || !isMediaDrag(e.dataTransfer)) return;
      e.preventDefault();

      const detectedSource = getDragSourceType(e.dataTransfer);
      if (detectedSource !== "web-media" && detectedSource !== "local-files") return;

      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "copy";
      }

      if (dragSourceTypeRef.current !== detectedSource) {
        dragSourceTypeRef.current = detectedSource;
        setDragSourceType(detectedSource);
      }

      // If dragenter was missed or throttled when cursor crossed into window, ensure overlay is shown
      if (!isVisibleRef.current && !importModalOpenRef.current) {
        dragDepth.current = Math.max(1, dragDepth.current);
        show(detectedSource);
      }

      // Don't update zone state if overlay isn't visible
      if (!isVisibleRef.current) return;

      // Throttle zone detection to ~30fps to avoid React re-render storms
      const now = Date.now();
      if (now - lastZoneUpdate.current < 33) return;
      lastZoneUpdate.current = now;

      // Use elementFromPoint to detect which zone the cursor is over
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el) return;

      const zoneEl = (el as HTMLElement).closest?.("[data-drop-zone]");
      const zone = zoneEl?.getAttribute("data-drop-zone") as "video" | "media" | null;
      setHoveredZone((prev) => (prev !== zone ? zone : prev));
    }

    async function onDrop(e: DragEvent) {
      if (isInternalDrag()) {
        hide();
        return;
      }

      const extracted = extractMediaFromDataTransfer(e.dataTransfer);
      if (extracted.type === "none" || extracted.type === "internal") {
        hide();
        return;
      }

      // Always prevent default to stop browser from navigating to the file
      e.preventDefault();
      e.stopPropagation();

      // Reset overlay state regardless
      hide();

      if (importModalOpenRef.current) return;

      // Detect drop zone using elementFromPoint (reliable, no state dependency)
      let targetType: "video" | "media" = "video";
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const zoneEl = el ? (el as HTMLElement).closest?.("[data-drop-zone]") : null;
      const detectedZone = zoneEl?.getAttribute("data-drop-zone");

      if (detectedZone === "media") {
        targetType = "media";
      } else if (detectedZone === "video") {
        targetType = "video";
      }

      // Case 1: Local desktop files (Show choice modal or targeted import)
      if (extracted.type === "files" && extracted.files.length > 0) {
        if (!detectedZone) {
          const first = extracted.files[0];
          targetType = first?.type?.startsWith("video/") ? "video" : "media";
        }

        setImportModalState({
          open: true,
          files: extracted.files,
          importType: targetType,
        });

        showToast({
          type: "info",
          title: `📥 File Received: ${extracted.files[0]?.name || "Media"}`,
          message: `Opening Quick Import as ${targetType === "video" ? "Video Reference" : "Media Asset"}.`,
          duration: 4000,
        });
        return;
      }

      // Case 2: Web URLs / Images from external websites
      if (extracted.type === "web-urls" && extracted.urls.length > 0) {
        showToast({
          type: "info",
          title: "📥 Downloading Web Media",
          message: `Saving ${extracted.urls.length} item${extracted.urls.length > 1 ? "s" : ""} to library...`,
          duration: 3500,
        });

        try {
          let lastImported = "";
          for (let i = 0; i < extracted.urls.length; i++) {
            const u = extracted.urls[i]!;
            const res = await importMediaFromUrl({
              rootPath,
              url: u,
              fileName: extracted.suggestedName,
              tags: ["web-import"],
            });
            lastImported = res.fileName;
          }

          showToast({
            type: "success",
            title: "✨ Import Complete",
            message: `Successfully saved "${lastImported}" to library!`,
            duration: 4000,
          });

          if (onImportSuccess) {
            onImportSuccess();
          }
        } catch (err: any) {
          showToast({
            type: "error",
            title: "Import Failed",
            message: err instanceof Error ? err.message : String(err),
            duration: 5000,
          });
        }
        return;
      }
    }

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);

    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [show, hide, showToast, rootPath, onImportSuccess, disabled]);

  // ESC key to dismiss overlay
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isVisibleRef.current) {
        hide();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hide]);

  return (
    <>
      {/*
        ALWAYS MOUNTED overlay — visibility controlled via CSS classes.
        This prevents the DOM insertion/removal that causes spurious dragleave events.
      */}
      <div
        className={`fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 text-white select-none transition-all duration-200 ${
          isVisible
            ? "opacity-100 visible pointer-events-auto bg-[#0a0b0f]/95 backdrop-blur-md"
            : "opacity-0 invisible pointer-events-none bg-transparent"
        }`}
        aria-hidden={!isVisible}
      >
        <div className="max-w-4xl w-full flex flex-col items-center gap-8">
          {/* Header (Dynamic for Local Files vs Web Media) */}
          {dragSourceType === "web-media" ? (
            <div className="text-center space-y-2 animate-in fade-in zoom-in-95 duration-200">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-mono font-bold tracking-wider uppercase shadow-[0_0_20px_rgba(6,182,212,0.2)]">
                <Globe className="w-4 h-4 text-cyan-400" /> Web Media Import
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                Drop Web Image to Vault
              </h2>
              <p className="text-sm font-mono text-white/70 max-w-lg">
                Release anywhere or choose a destination below to download directly to your vault
              </p>
            </div>
          ) : (
            <div className="text-center space-y-2 animate-in fade-in zoom-in-95 duration-200">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] text-xs font-mono font-bold tracking-wider uppercase shadow-[var(--shadow-glow-md)]">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" /> Quick Import Choice
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                Drop Local File to Import
              </h2>
              <p className="text-sm font-mono text-white/70 max-w-lg">
                Choose how you want to import your local desktop file below
              </p>
            </div>
          )}

          {/* Dynamic Drop Area */}
          {dragSourceType === "web-media" ? (
            <div className="w-full max-w-2xl flex flex-col items-center">
              {/* Unified Web Image Drop Card */}
              <div
                data-drop-zone="media"
                className="relative flex flex-col items-center text-center p-10 sm:p-12 w-full rounded-3xl border-2 border-cyan-400 bg-cyan-500/20 shadow-[0_0_80px_rgba(6,182,212,0.4)] scale-[1.02] transition-all duration-200"
              >
                <div
                  data-drop-zone="media"
                  className="w-20 h-20 rounded-2xl flex items-center justify-center mb-5 bg-cyan-400 text-black shadow-[0_0_40px_rgba(6,182,212,0.6)] scale-110"
                >
                  <ImageDown data-drop-zone="media" className="w-10 h-10" />
                </div>
                <div data-drop-zone="media" className="space-y-2 max-w-md">
                  <span data-drop-zone="media" className="inline-block px-3 py-1 rounded-md bg-cyan-400/15 text-cyan-300 font-mono text-xs uppercase font-bold tracking-wider">
                    Direct Download
                  </span>
                  <h3 data-drop-zone="media" className="text-2xl font-bold text-white">Save to Media Library</h3>
                  <p data-drop-zone="media" className="text-xs sm:text-sm text-white/70 font-mono leading-relaxed">
                    Downloads high-res image locally into your vault, organizes details and tags, and syncs your library.
                  </p>
                </div>
                <div
                  data-drop-zone="media"
                  className="mt-8 px-6 py-2.5 rounded-xl font-mono text-xs sm:text-sm font-bold bg-cyan-400 text-black shadow-lg animate-pulse"
                >
                  ✨ Release anywhere to Save Web Image!
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 w-full max-w-3xl">
              {/* Option 1: Video Reference */}
              <div
                data-drop-zone="video"
                className={`relative flex flex-col items-center text-center p-8 rounded-3xl border-2 transition-all duration-200 cursor-pointer ${
                  hoveredZone === "video"
                    ? "border-[var(--accent)] bg-[var(--accent-muted)] shadow-[var(--shadow-glow-md)] scale-[1.03]"
                    : "border-[var(--accent-border)] bg-[#12141a]/80"
                }`}
              >
                <div
                  data-drop-zone="video"
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-all duration-200 ${
                    hoveredZone === "video"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-[var(--shadow-glow-md)] scale-110"
                      : "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)]"
                  }`}
                >
                  <Film data-drop-zone="video" className="w-8 h-8" />
                </div>
                <div data-drop-zone="video" className="space-y-2">
                  <span data-drop-zone="video" className="inline-block px-2.5 py-0.5 rounded-md bg-[var(--accent-subtle)] text-[var(--accent)] font-mono text-[10px] uppercase font-bold tracking-wider">
                    Option 01
                  </span>
                  <h3 data-drop-zone="video" className="text-xl font-bold text-white">Video Reference</h3>
                  <p data-drop-zone="video" className="text-xs text-white/60 font-mono leading-relaxed">
                    Import video with title, tags, creator info, notes, and star ratings into your project.
                  </p>
                </div>
                <div
                  data-drop-zone="video"
                  className={`mt-6 px-4 py-2 rounded-xl font-mono text-xs font-semibold transition-all duration-200 ${
                    hoveredZone === "video"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-lg"
                      : "bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)]"
                  }`}
                >
                  {hoveredZone === "video" ? "✨ Release to Import Video Reference!" : "Drop here for Video Reference"}
                </div>
              </div>

              {/* Option 2: Media Asset */}
              <div
                data-drop-zone="media"
                className={`relative flex flex-col items-center text-center p-8 rounded-3xl border-2 transition-all duration-200 cursor-pointer ${
                  hoveredZone === "media"
                    ? "border-sky-400 bg-sky-500/20 shadow-[0_0_60px_rgba(56,189,248,0.4)] scale-[1.03]"
                    : "border-sky-500/30 bg-[#12141a]/80"
                }`}
              >
                <div
                  data-drop-zone="media"
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-all duration-200 ${
                    hoveredZone === "media"
                      ? "bg-sky-400 text-black shadow-[0_0_30px_rgba(56,189,248,0.6)] scale-110"
                      : "bg-sky-500/15 border border-sky-500/40 text-sky-400"
                  }`}
                >
                  <Folder data-drop-zone="media" className="w-8 h-8" />
                </div>
                <div data-drop-zone="media" className="space-y-2">
                  <span data-drop-zone="media" className="inline-block px-2.5 py-0.5 rounded-md bg-sky-400/10 text-sky-300 font-mono text-[10px] uppercase font-bold tracking-wider">
                    Option 02
                  </span>
                  <h3 data-drop-zone="media" className="text-xl font-bold text-white">Media Asset</h3>
                  <p data-drop-zone="media" className="text-xs text-white/60 font-mono leading-relaxed">
                    Upload images, GIFs, or clips directly to your project media library.
                  </p>
                </div>
                <div
                  data-drop-zone="media"
                  className={`mt-6 px-4 py-2 rounded-xl font-mono text-xs font-semibold transition-all duration-200 ${
                    hoveredZone === "media"
                      ? "bg-sky-400 text-black shadow-lg"
                      : "bg-sky-400/10 border border-sky-400/20 text-sky-300"
                  }`}
                >
                  {hoveredZone === "media" ? "✨ Release to Import Media Asset!" : "Drop here for Media Asset"}
                </div>
              </div>
            </div>
          )}

          <p className="text-xs font-mono text-white/40">
            Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white/70">ESC</kbd> or drag outside window to cancel
          </p>
        </div>
      </div>

      {/* Global Quick Import Dialog */}
      {importModalState.open && (
        <Dialog
          open={importModalState.open}
          onClose={() => setImportModalState((prev) => ({ ...prev, open: false }))}
          title="Quick Media Import"
          maxWidth="950px"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 p-3 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] text-xs font-mono">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>
                File <strong>"{importModalState.files[0]?.name}"</strong> loaded. Review details below and click import!
              </span>
            </div>

            <Suspense fallback={<div className="p-8 text-center text-xs font-mono text-[var(--text-tertiary)]">Loading import modal...</div>}>
              <VideoImport
                rootPath={rootPath}
                libraryConfig={libraryConfig}
                initialFiles={importModalState.files}
                initialImportType={importModalState.importType}
                onImportSuccess={() => {
                  setImportModalState((prev) => ({ ...prev, open: false }));
                  if (onImportSuccess) {
                    onImportSuccess();
                  }
                }}
                onBack={() => {
                  setImportModalState((prev) => ({ ...prev, open: false }));
                }}
              />
            </Suspense>
          </div>
        </Dialog>
      )}
    </>
  );
}
