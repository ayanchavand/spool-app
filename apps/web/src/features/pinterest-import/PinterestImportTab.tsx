import React, { useState, useEffect, useMemo } from "react";
import {
  Link as LinkIcon,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  LayoutGrid,
  Sparkles,
  Loader2,
  Clipboard,
  Sliders,
  Check,
  Image as ImageIcon,
  Play,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button, Input, TagInput, Badge, useToast } from "../../components/ui";
import { useVaultNavigate } from "../../lib/router";
import { usePinterestImport } from "./usePinterestImport";
import { getMediaFolders } from "../../lib/api";
import { FolderCombobox } from "../video-import/components/FolderCombobox";
import type { MediaFolderNode } from "@reference-vault/shared";

export interface PinterestImportTabProps {
  rootPath: string;
  onImportSuccess?: () => void;
  onCancel?: () => void;
}

function isValidPinterestUrl(testUrl: string): boolean {
  const trimmed = testUrl.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    trimmed.includes("pinterest.com") ||
    trimmed.includes("pinterest.co") ||
    trimmed.includes("pin.it")
  );
}

export function PinterestImportTab({ rootPath, onImportSuccess, onCancel }: PinterestImportTabProps) {
  const navigate = useVaultNavigate();
  const { showToast } = useToast();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [availableFolders, setAvailableFolders] = useState<MediaFolderNode[]>([]);
  const [pastedFeedback, setPastedFeedback] = useState(false);

  // Pin selection in preview mode
  const [selectedPinIds, setSelectedPinIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!rootPath) return;
    getMediaFolders(rootPath)
      .then((res) => {
        setAvailableFolders(res.folders || []);
      })
      .catch(() => {});
  }, [rootPath]);

  const {
    url,
    setUrl,
    preview,
    isLoadingPreview,
    previewError,
    fetchPreview,

    targetFolder,
    setTargetFolder,
    createCanvasBoard,
    setCreateCanvasBoard,
    canvasBoardName,
    setCanvasBoardName,
    tags,
    setTags,
    maxPins,
    setMaxPins,
    preferOriginalQuality,
    setPreferOriginalQuality,

    progress,
    isImporting,
    isCompleted,
    isFailed,
    isCancelled,
    importError,

    startImport,
    cancelImport,
    reset,
  } = usePinterestImport({
    rootPath,
    onImportComplete: (finalProgress) => {
      showToast({
        type: "success",
        title: "🎉 Pinterest Import Completed!",
        message: `Successfully imported ${finalProgress.downloadedCount} pins to your vault.`,
        duration: 5000,
        action: {
          label: "View Organizer →",
          onClick: () => navigate({ view: "ORGANIZE_MEDIA" }),
        },
      });
      onImportSuccess?.();
    },
  });

  // When preview loads, select all pins by default
  useEffect(() => {
    if (preview?.previewPins) {
      setSelectedPinIds(new Set(preview.previewPins.map((p) => p.id)));
    }
  }, [preview]);

  const isUrlValid = useMemo(() => isValidPinterestUrl(url), [url]);

  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        const trimmed = text.trim();
        if (trimmed) {
          setUrl(trimmed);
          setPastedFeedback(true);
          setTimeout(() => setPastedFeedback(false), 2000);
          if (isValidPinterestUrl(trimmed)) {
            fetchPreview(trimmed);
          }
        }
      }
    } catch {
      // ignore
    }
  };

  const togglePinSelection = (pinId: string) => {
    setSelectedPinIds((prev) => {
      const next = new Set(prev);
      if (next.has(pinId)) next.delete(pinId);
      else next.add(pinId);
      return next;
    });
  };

  const toggleSelectAllPins = () => {
    if (!preview?.previewPins) return;
    if (selectedPinIds.size === preview.previewPins.length) {
      setSelectedPinIds(new Set());
    } else {
      setSelectedPinIds(new Set(preview.previewPins.map((p) => p.id)));
    }
  };

  const percent =
    progress && progress.totalPins > 0
      ? Math.round((progress.downloadedCount / progress.totalPins) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-5 max-w-2xl mx-auto w-full py-2 animate-[rv-fade-up_0.2s_ease-out] text-[var(--text-primary)]">
      {/* ── State 1: Input URL ── */}
      {!preview && !isImporting && !isCompleted && (
        <div className="flex flex-col gap-5 p-6 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs">
          <div className="flex items-center gap-3.5 border-b border-[var(--border-subtle)] pb-4">
            <div className="w-10 h-10 rounded-xl bg-[#E60023] flex items-center justify-center text-white font-black text-xl shrink-0 shadow-sm">
              P
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Import Pinterest Board
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Paste any public Pinterest board or pin.it link to download high-resolution references.
              </p>
            </div>
          </div>

          {/* URL Input Form */}
          <div className="space-y-2">
            <label htmlFor="pinterest-url" className="text-xs font-semibold text-[var(--text-secondary)]">
              Board or Section URL
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="pinterest-url"
                  type="url"
                  placeholder="https://www.pinterest.com/username/board-name/ or https://pin.it/..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && isUrlValid && !isLoadingPreview) {
                      e.preventDefault();
                      fetchPreview();
                    }
                  }}
                  autoFocus
                  className="text-xs font-mono pr-8"
                />
                {url && (
                  <button
                    type="button"
                    onClick={() => setUrl("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                    aria-label="Clear URL"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                variant="secondary"
                onClick={handlePasteClipboard}
                className="px-3 text-xs font-semibold shrink-0"
              >
                {pastedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Pasted!</span>
                  </>
                ) : (
                  <>
                    <Clipboard className="w-3.5 h-3.5" />
                    <span>Paste</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="primary"
                onClick={() => fetchPreview()}
                disabled={isLoadingPreview || !isUrlValid}
                className="px-4 text-xs font-bold shrink-0 shadow-sm"
              >
                {isLoadingPreview ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Fetching…</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </>
                )}
              </Button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)] pt-1">
              <span>Supports public boards, sections, and pin.it short links.</span>
            </div>
          </div>

          {/* Skeleton Loader while preview is fetching */}
          {isLoadingPreview && (
            <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] animate-pulse space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-[var(--surface-3)]" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-1/3 bg-[var(--surface-3)] rounded" />
                  <div className="h-3 w-1/4 bg-[var(--surface-3)] rounded" />
                </div>
              </div>
              <div className="grid grid-cols-6 gap-2 pt-1">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="aspect-square rounded bg-[var(--surface-3)]" />
                ))}
              </div>
            </div>
          )}

          {previewError && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs font-mono">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{previewError}</span>
            </div>
          )}

          {onCancel && (
            <div className="flex justify-start pt-2 border-t border-[var(--border-subtle)]">
              <Button type="button" variant="secondary" onClick={onCancel} className="text-xs">
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ── State 2: Preview & Configuration ── */}
      {preview && !isImporting && !isCompleted && (
        <div className="flex flex-col gap-4 p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs animate-[rv-fade-in_0.2s_ease-out]">
          {/* Header Card */}
          <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]">
            <div className="flex items-center gap-3 min-w-0">
              {preview.coverImageUrl ? (
                <img
                  src={preview.coverImageUrl}
                  alt={preview.boardName}
                  className="w-12 h-12 rounded-lg object-cover shrink-0 border border-[var(--border-default)]"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-[var(--surface-3)] flex items-center justify-center text-[var(--text-tertiary)] shrink-0 border border-[var(--border-default)]">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {preview.boardName}
                  </h3>
                  <Badge variant="accent">
                    {preview.pinCount} pins
                  </Badge>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  by {preview.authorName || preview.username || "Pinterest Creator"} • @{preview.username}
                </p>
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setUrl("");
                fetchPreview("");
              }}
              className="text-xs shrink-0 select-none"
            >
              Change URL
            </Button>
          </div>

          {/* Pin Gallery with Selection */}
          {preview.previewPins && preview.previewPins.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span className="font-semibold">
                  Pins Ready ({preview.previewPins.length}{preview.pinCount > preview.previewPins.length ? ` of ${preview.pinCount}` : ""}):
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAllPins}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer select-none"
                >
                  {selectedPinIds.size === preview.previewPins.length ? "Deselect All" : "Select All"}
                </button>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-[200px] overflow-y-auto p-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)]">
                {preview.previewPins.map((pin, i) => {
                  const isSelected = selectedPinIds.has(pin.id);
                  return (
                    <div
                      key={pin.id || i}
                      title={pin.title || `Pin #${i + 1}`}
                      onClick={() => togglePinSelection(pin.id)}
                      className={`group relative aspect-square rounded-lg overflow-hidden border cursor-pointer transition select-none ${
                        isSelected
                          ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/50"
                          : "border-[var(--border-default)] opacity-60 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={pin.thumbnailUrl || pin.imageUrl}
                        alt={pin.title || "Pin preview"}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        loading="lazy"
                      />
                      {isSelected && (
                        <div className="absolute top-1 left-1 w-3.5 h-3.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center text-[9px] font-bold shadow-xs">
                          ✓
                        </div>
                      )}
                      {(pin.imageUrl.includes(".mp4") || pin.imageUrl.includes("/videos/")) && (
                        <div className="rv-on-dark absolute bottom-1 right-1 bg-black/75 rounded p-0.5 text-white">
                          <Play className="w-2.5 h-2.5 fill-current" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Form Options */}
          <div className="space-y-3.5 pt-1">
            <FolderCombobox
              folders={availableFolders}
              selectedFolder={targetFolder}
              onChangeFolder={setTargetFolder}
              disabled={isImporting}
            />

            {/* Canvas Moodboard Toggle */}
            <div className="flex items-center justify-between p-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] select-none">
              <div className="flex items-center gap-2.5">
                <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Auto-create Canvas Moodboard
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Arranges all imported pins onto an infinite masonry canvas board
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={createCanvasBoard}
                onChange={(e) => setCreateCanvasBoard(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
              />
            </div>

            {createCanvasBoard && (
              <div className="space-y-1 pl-6">
                <label htmlFor="canvas-board-name" className="text-xs text-[var(--text-secondary)]">
                  Canvas Board Title
                </label>
                <Input
                  id="canvas-board-name"
                  value={canvasBoardName}
                  onChange={(e) => setCanvasBoardName(e.target.value)}
                  placeholder="e.g. Character Concepts"
                  className="text-xs"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                Tags (optional)
              </label>
              <TagInput
                tags={tags}
                onChange={setTags}
                placeholder="Add tags and press Enter…"
              />
            </div>

            {/* Advanced Options */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((prev) => !prev)}
                className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer select-none py-1"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{showAdvanced ? "Hide Advanced Options" : "Show Advanced Options (Quality & Pin Limit)"}</span>
                {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showAdvanced && (
                <div className="mt-2 p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] space-y-3 animate-[rv-fade-in_0.15s_ease-out]">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Download Highest Quality (/originals/)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Fetches original uncompressed images from CDN
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferOriginalQuality}
                      onChange={(e) => setPreferOriginalQuality(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Pin Download Limit
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Limit download count for very large boards
                      </div>
                    </div>
                    <select
                      value={maxPins}
                      onChange={(e) => setMaxPins(Number(e.target.value))}
                      aria-label="Pin Download Limit"
                      className="rv-input py-1 px-2 text-xs font-mono"
                    >
                      <option value={0}>All Pins ({preview.pinCount})</option>
                      <option value={25}>First 25 Pins</option>
                      <option value={50}>First 50 Pins</option>
                      <option value={100}>First 100 Pins</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" onClick={reset} className="text-xs select-none">
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={startImport}
              className="text-xs font-bold flex items-center gap-2 select-none shadow-md"
            >
              <DownloadCloud className="w-4 h-4" />
              <span>
                Start Import ({maxPins > 0 && maxPins < preview.pinCount ? maxPins : preview.pinCount} Pins)
              </span>
            </Button>
          </div>
        </div>
      )}

      {/* ── State 3: Live Progress ── */}
      {isImporting && (
        <div className="flex flex-col gap-4 p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs animate-[rv-fade-in_0.2s_ease-out]">
          <div className="flex justify-between items-center">
            <span className="text-sm font-bold text-[var(--text-primary)]">
              {progress?.status === "fetching_pins"
                ? "Connecting & Fetching Pins…"
                : progress?.status === "creating_board"
                ? "Generating Canvas Moodboard…"
                : `Downloading Pins (${progress?.downloadedCount || 0} / ${progress?.totalPins || preview?.pinCount || 0})`}
            </span>
            <span className="font-mono text-sm font-bold text-[var(--accent)]">
              {percent}%
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-[var(--surface-3)] overflow-hidden border border-[var(--border-default)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${Math.max(5, percent)}%` }}
            />
          </div>

          {progress?.currentPinTitle && (
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)]">
              {progress.currentPinThumb ? (
                <img
                  src={progress.currentPinThumb}
                  alt="Current pin"
                  className="w-9 h-9 rounded-lg object-cover border border-[var(--border-default)]"
                />
              ) : (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[10px] uppercase font-mono tracking-wider text-[var(--text-tertiary)]">
                  Downloading item
                </div>
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {progress.currentPinTitle}
                </div>
              </div>
            </div>
          )}

          <div className="pt-1 text-right">
            <button
              type="button"
              onClick={cancelImport}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs text-rose-400 transition cursor-pointer select-none"
            >
              Cancel Import
            </button>
          </div>
        </div>
      )}

      {/* ── State 4: Import Complete Success Screen ── */}
      {isCompleted && (
        <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] text-center space-y-4 animate-[rv-fade-in_0.2s_ease-out]">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Pinterest Import Completed!
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Saved {progress?.downloadedCount} pins to your vault.
            </p>
          </div>

          <div className="flex items-center gap-3 pt-2 select-none flex-wrap justify-center">
            {progress?.createdCanvasBoardId && (
              <Button
                variant="primary"
                onClick={() => navigate({ view: "CANVAS", boardId: progress.createdCanvasBoardId })}
                className="text-xs font-bold"
              >
                Open Canvas Moodboard
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => navigate({ view: "ORGANIZE_MEDIA" })}
              className="text-xs"
            >
              Browse in Media Organizer
            </Button>
            <Button variant="ghost" onClick={reset} className="text-xs">
              Import Another
            </Button>
          </div>
        </div>
      )}

      {/* Error or Cancelled Banner */}
      {(isFailed || isCancelled || importError) && !isImporting && !isCompleted && (
        <div className="flex flex-col gap-3 p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs">
          <div className="flex items-center gap-2 text-rose-400 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{isCancelled ? "Import was cancelled." : "Import encountered an error."}</span>
          </div>
          {importError && <p className="font-mono">{importError}</p>}
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={reset} className="text-xs">
              Try Again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
