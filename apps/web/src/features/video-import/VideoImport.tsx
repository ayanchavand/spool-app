import React, { useState, useEffect, useCallback } from "react";
import { ArrowLeft, Film, FolderOpen, Sparkles } from "lucide-react";
import { useToast, Button } from "../../components/ui";
import { useVaultNavigate } from "../../lib/router";
import { ImportEntrySelector, type RecentImportItem } from "./components/ImportEntrySelector";
import { VideoReferenceFlow } from "./components/VideoReferenceFlow";
import { MediaBatchFlow } from "./components/MediaBatchFlow";
import { PinterestImportTab } from "../pinterest-import/PinterestImportTab";
import { extractMediaFromDataTransfer } from "../../utils/webMediaDrag";
import type { LibraryConfig } from "@reference-vault/shared";

interface VideoImportProps {
  rootPath: string;
  onImportSuccess(): void;
  onBack(): void;
  libraryConfig?: LibraryConfig;
  initialFiles?: File[];
  initialImportType?: "video" | "media" | "pinterest";
  initialTargetFolder?: string;
}

const RECENT_IMPORTS_KEY = "reference-vault:recent-imports";

export function VideoImport({
  rootPath,
  onImportSuccess,
  onBack,
  libraryConfig,
  initialFiles,
  initialImportType,
  initialTargetFolder = "",
}: VideoImportProps) {
  const { showToast } = useToast();
  const navigate = useVaultNavigate();

  // If initial files or type provided, start in that mode; otherwise start at entry selection
  const [mode, setMode] = useState<"entry" | "video" | "media" | "pinterest">(() => {
    if (initialImportType) return initialImportType;
    if (initialFiles && initialFiles.length > 0) {
      const isVid = initialFiles[0]?.type.startsWith("video/");
      return isVid ? "video" : "media";
    }
    return "entry";
  });

  // Queued files from drag & drop
  const [queuedFiles, setQueuedFiles] = useState<File[]>(initialFiles ?? []);

  // Recent imports stored in localStorage
  const [recentImports, setRecentImports] = useState<RecentImportItem[]>([]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(RECENT_IMPORTS_KEY);
      if (stored) {
        setRecentImports(JSON.parse(stored));
      }
    } catch {}
  }, []);

  const addRecentImport = useCallback((item: Omit<RecentImportItem, "id" | "timestamp">) => {
    const newItem: RecentImportItem = {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
    };
    setRecentImports((prev) => {
      const next = [newItem, ...prev.filter((p) => p.path !== item.path)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_IMPORTS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleClearRecentImports = useCallback(() => {
    setRecentImports([]);
    try {
      window.localStorage.removeItem(RECENT_IMPORTS_KEY);
    } catch {}
  }, []);

  // Global page drag-and-drop handler to switch modes seamlessly
  const handlePageDrop = useCallback((e: React.DragEvent) => {
    if (mode !== "entry") return;
    const extracted = extractMediaFromDataTransfer(e.dataTransfer);
    if (extracted.type === "files" && extracted.files.length > 0) {
      e.preventDefault();
      const first = extracted.files[0]!;
      const isVid = first.type.startsWith("video/");
      setQueuedFiles(extracted.files);
      setMode(isVid ? "video" : "media");
    }
  }, [mode]);

  return (
    <div
      onDragOver={(e) => {
        if (mode === "entry") e.preventDefault();
      }}
      onDrop={handlePageDrop}
      className="flex flex-col gap-6 max-w-5xl mx-auto w-full p-4 text-[var(--text-primary)] animate-[rv-fade-up_0.2s_ease-out]"
    >
      {/* ── Page Header with Back Breadcrumb ── */}
      <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs">
        <div className="flex items-center gap-3">
          {mode !== "entry" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setQueuedFiles([]);
                setMode("entry");
              }}
              className="flex items-center gap-1.5 text-xs font-semibold -ml-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </Button>
          ) : (
            <div className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] animate-pulse ml-1" />
          )}

          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2">
              {mode === "entry" && "Add Reference"}
              {mode === "video" && (
                <>
                  <Film className="w-5 h-5 text-[var(--accent)]" />
                  <span>Import Video Reference</span>
                </>
              )}
              {mode === "media" && (
                <>
                  <FolderOpen className="w-5 h-5 text-sky-400" />
                  <span>Upload Media Assets</span>
                </>
              )}
              {mode === "pinterest" && (
                <>
                  <Sparkles className="w-5 h-5 text-rose-400" />
                  <span>Import Pinterest Board</span>
                </>
              )}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {mode === "entry" && "Select an import flow to add reference media to your vault."}
              {mode === "video" && "Import a video reference with breakdown metadata, tags, and rating."}
              {mode === "media" && "Batch upload images, GIFs, and media files directly to folders."}
              {mode === "pinterest" && "Fetch high-resolution pins from public Pinterest boards via URL."}
            </p>
          </div>
        </div>

        {mode !== "entry" && (
          <div className="flex items-center gap-1 bg-[var(--surface-2)] p-1 rounded-xl border border-[var(--border-default)] text-xs">
            <button
              type="button"
              onClick={() => setMode("video")}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                mode === "video"
                  ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
              title="Video Reference"
              aria-label="Video Reference"
            >
              <Film className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode("media")}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                mode === "media"
                  ? "bg-sky-400 text-black shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
              title="Media Assets"
              aria-label="Media Assets"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode("pinterest")}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                mode === "pinterest"
                  ? "bg-[#E60023] text-white shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
              title="Pinterest Board"
              aria-label="Pinterest Board"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* ── Main Flow Body ── */}
      {mode === "entry" && (
        <ImportEntrySelector
          onSelectType={(selected) => setMode(selected)}
          recentImports={recentImports}
          onClearRecentImports={handleClearRecentImports}
        />
      )}

      {mode === "video" && (
        <VideoReferenceFlow
          rootPath={rootPath}
          libraryConfig={libraryConfig}
          initialFile={queuedFiles[0]}
          onCancel={() => setMode("entry")}
          onSuccess={(relPath, title) => {
            addRecentImport({
              type: "video",
              title,
              path: relPath,
            });
            showToast({
              type: "success",
              title: "🎉 Video Reference Added!",
              message: `Successfully imported "${title}".`,
              action: {
                label: "View in Library →",
                onClick: () => navigate({ view: "BROWSE_LIBRARY" }),
              },
            });
            setTimeout(() => {
              onImportSuccess();
            }, 1000);
          }}
        />
      )}

      {mode === "media" && (
        <MediaBatchFlow
          rootPath={rootPath}
          initialFiles={queuedFiles}
          initialTargetFolder={initialTargetFolder}
          onCancel={() => setMode("entry")}
          onSuccess={(count, targetFolder) => {
            addRecentImport({
              type: "media",
              title: `${count} Media Files`,
              path: targetFolder ? `refvault_media/${targetFolder}` : "refvault_media",
              count,
            });
            showToast({
              type: "success",
              title: "🎉 Media Uploaded!",
              message: `Successfully uploaded ${count} file(s) to ${targetFolder}.`,
              action: {
                label: "View Organizer →",
                onClick: () => navigate({ view: "ORGANIZE_MEDIA" }),
              },
            });
            setTimeout(() => {
              onImportSuccess();
            }, 1000);
          }}
        />
      )}

      {mode === "pinterest" && (
        <PinterestImportTab
          rootPath={rootPath}
          onCancel={() => setMode("entry")}
          onImportSuccess={() => {
            addRecentImport({
              type: "pinterest",
              title: "Pinterest Board",
              path: "refvault_media/pinterest",
            });
            onImportSuccess();
          }}
        />
      )}
    </div>
  );
}
