import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { Film, Folder, Sparkles, CheckCircle2 } from "lucide-react";
import { createPortal } from "react-dom";
import { Dialog, useToast } from "../../components/ui";
import type { LibraryConfig } from "@reference-vault/shared";

const VideoImport = lazy(() =>
  import("./VideoImport").then((m) => ({ default: m.VideoImport }))
);

interface GlobalDragOverlayProps {
  rootPath: string;
  libraryConfig?: LibraryConfig;
  onImportSuccess?: () => void;
}

/**
 * Safely check if a DragEvent carries file data.
 * Must handle DOMStringList (Firefox) vs string[] (Chrome/Safari).
 */
function hasFiles(dt: DataTransfer | null): boolean {
  if (!dt || !dt.types) return false;
  try {
    const types = dt.types;
    // DOMStringList (Firefox) has .contains(), Array has .includes()
    if (typeof (types as any).contains === "function") {
      return (types as any).contains("Files");
    }
    if (typeof (types as any).includes === "function") {
      return (types as any).includes("Files");
    }
    // Fallback: iterate
    for (let i = 0; i < types.length; i++) {
      if (types[i] === "Files") return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Check if the drag cursor has actually left the browser viewport.
 * Standard `dragleave` fires on every internal DOM boundary cross —
 * we only want to dismiss the overlay when the cursor exits the window.
 */
function isCursorOutsideViewport(e: DragEvent): boolean {
  // When cursor leaves the browser window, relatedTarget is null
  // and coordinates are at viewport edges or (0,0)
  if (e.relatedTarget !== null) return false;
  const { clientX, clientY } = e;
  return (
    clientX <= 0 ||
    clientY <= 0 ||
    clientX >= window.innerWidth ||
    clientY >= window.innerHeight
  );
}

export function GlobalDragOverlay({ rootPath, libraryConfig, onImportSuccess }: GlobalDragOverlayProps) {
  const { showToast } = useToast();

  // Overlay visibility — controls CSS classes, NOT conditional rendering
  const [isVisible, setIsVisible] = useState(false);
  const isVisibleRef = useRef(false);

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

  const show = useCallback(() => {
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
    function onDragEnter(e: DragEvent) {
      // Check for files BEFORE calling preventDefault
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();

      dragDepth.current += 1;

      // Don't show overlay if import dialog is already open
      if (importModalOpenRef.current) return;

      if (dragDepth.current === 1) {
        show();
      }
    }

    function onDragLeave(e: DragEvent) {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();

      dragDepth.current -= 1;

      // Only hide when cursor truly left the viewport or depth hit 0
      if (dragDepth.current <= 0 || isCursorOutsideViewport(e)) {
        hide();
      }
    }

    function onDragOver(e: DragEvent) {
      // ALWAYS preventDefault on dragover — if we skip it even once,
      // Firefox considers the page a non-drop-zone and navigates to
      // the file URL on drop, loading a binary into the tab → crash.
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = hasFiles(e.dataTransfer) ? "copy" : "none";
      }
      if (!hasFiles(e.dataTransfer)) return;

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

    function onDrop(e: DragEvent) {
      // Always prevent default to stop browser from navigating to the file
      e.preventDefault();
      e.stopPropagation();

      const hadFiles = hasFiles(e.dataTransfer);

      // Reset overlay state regardless
      hide();

      if (!hadFiles) return;
      if (importModalOpenRef.current) return;

      const rawFiles = e.dataTransfer?.files;
      const droppedFiles = rawFiles ? Array.from(rawFiles) : [];
      if (droppedFiles.length === 0) return;

      // Detect drop zone using elementFromPoint (reliable, no state dependency)
      let targetType: "video" | "media" = "video";
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const zoneEl = el ? (el as HTMLElement).closest?.("[data-drop-zone]") : null;
      const detectedZone = zoneEl?.getAttribute("data-drop-zone");

      if (detectedZone === "media") {
        targetType = "media";
      } else if (detectedZone === "video") {
        targetType = "video";
      } else {
        // Fallback: auto-detect from file type
        const first = droppedFiles[0];
        targetType = first?.type?.startsWith("video/") ? "video" : "media";
      }

      // Open the import modal
      setImportModalState({
        open: true,
        files: droppedFiles,
        importType: targetType,
      });

      showToast({
        type: "info",
        title: `📥 File Received: ${droppedFiles[0]?.name || "Media"}`,
        message: `Opening Quick Import as ${targetType === "video" ? "Video Reference" : "Media Asset"}.`,
        duration: 4000,
      });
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
  }, [show, hide, showToast]);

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
            ? "opacity-100 visible pointer-events-auto bg-[#0a0b0f]/95"
            : "opacity-0 invisible pointer-events-none bg-transparent"
        }`}
        aria-hidden={!isVisible}
      >
        <div className="max-w-4xl w-full flex flex-col items-center gap-8">
          {/* Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-mono font-bold tracking-wider uppercase shadow-[0_0_20px_rgba(245,158,11,0.2)]">
              <Sparkles className="w-4 h-4 text-amber-400" /> Quick Import
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Drop File to Import
            </h2>
            <p className="text-sm font-mono text-white/70 max-w-lg">
              Release your file over your chosen option below
            </p>
          </div>

          {/* Drop Option Cards — with data-drop-zone attributes for elementFromPoint detection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 w-full max-w-3xl">

            {/* Option 1: Video Reference */}
            <div
              data-drop-zone="video"
              className={`relative flex flex-col items-center text-center p-8 rounded-3xl border-2 transition-all duration-200 ${
                hoveredZone === "video"
                  ? "border-amber-400 bg-amber-500/20 shadow-[0_0_60px_rgba(245,158,11,0.4)] scale-[1.03]"
                  : "border-amber-500/30 bg-[#12141a]/80"
              }`}
            >
              <div
                data-drop-zone="video"
                className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-all duration-200 ${
                  hoveredZone === "video"
                    ? "bg-amber-400 text-black shadow-[0_0_30px_rgba(245,158,11,0.6)] scale-110"
                    : "bg-amber-500/15 border border-amber-500/40 text-amber-400"
                }`}
              >
                <Film data-drop-zone="video" className="w-8 h-8" />
              </div>
              <div data-drop-zone="video" className="space-y-2">
                <span data-drop-zone="video" className="inline-block px-2.5 py-0.5 rounded-md bg-amber-400/10 text-amber-300 font-mono text-[10px] uppercase font-bold tracking-wider">
                  Option 01
                </span>
                <h3 data-drop-zone="video" className="text-xl font-bold text-white">Video Reference</h3>
                <p data-drop-zone="video" className="text-xs text-white/60 font-mono leading-relaxed">
                  Import video with title, tags, creator info, notes & star ratings into reference vault.
                </p>
              </div>
              <div
                data-drop-zone="video"
                className={`mt-6 px-4 py-2 rounded-xl font-mono text-xs font-semibold transition-all duration-200 ${
                  hoveredZone === "video"
                    ? "bg-amber-400 text-black shadow-lg"
                    : "bg-amber-400/10 border border-amber-400/20 text-amber-300"
                }`}
              >
                {hoveredZone === "video" ? "✨ Release to Import Video Reference!" : "Drop here for Video Reference"}
              </div>
            </div>

            {/* Option 2: Media Asset */}
            <div
              data-drop-zone="media"
              className={`relative flex flex-col items-center text-center p-8 rounded-3xl border-2 transition-all duration-200 ${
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
                  Upload images, gifs, or clips directly to the project media root folder.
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
            <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-mono">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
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
