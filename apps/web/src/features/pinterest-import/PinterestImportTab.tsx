import React, { useState, useEffect, useMemo } from "react";
import {
  Link,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  FolderPlus,
  LayoutGrid,
  Sparkles,
  Loader2,
  Clipboard,
  Sliders,
  Check,
  Image as ImageIcon,
  Play,
} from "lucide-react";
import { Button, Input, TagInput, Badge, Card, useToast } from "../../components/ui";
import { useVaultNavigate } from "../../lib/router";
import { usePinterestImport } from "./usePinterestImport";
import { getMediaFolders } from "../../lib/api";
import type { MediaFolderNode } from "@reference-vault/shared";

function flattenFolders(nodes: MediaFolderNode[]): string[] {
  const result: string[] = [];
  for (const node of nodes) {
    if (node.path) result.push(node.path);
    if (node.subfolders && node.subfolders.length > 0) {
      result.push(...flattenFolders(node.subfolders));
    }
  }
  return result;
}

export interface PinterestImportTabProps {
  rootPath: string;
  onImportSuccess?: () => void;
}

export function PinterestImportTab({ rootPath, onImportSuccess }: PinterestImportTabProps) {
  const navigate = useVaultNavigate();
  const { showToast } = useToast();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [existingFolders, setExistingFolders] = useState<string[]>([]);

  useEffect(() => {
    if (!rootPath) return;
    getMediaFolders(rootPath)
      .then((res) => {
        setExistingFolders(flattenFolders(res.folders || []));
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
      });
      onImportSuccess?.();
    },
  });

  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        if (text && (text.includes("pinterest.") || text.includes("pin.it"))) {
          setUrl(text.trim());
          fetchPreview(text.trim());
        }
      }
    } catch {
      // ignore
    }
  };

  const percent =
    progress && progress.totalPins > 0
      ? Math.round((progress.downloadedCount / progress.totalPins) * 100)
      : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
      {/* ── State 1: Input URL ── */}
      {!preview && !isImporting && !isCompleted && (
        <Card style={{ padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "var(--radius-md)",
                background: "rgba(230, 0, 35, 0.15)",
                color: "#E60023",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "22px",
              }}
            >
              P
            </div>
            <div>
              <h3 style={{ fontSize: "var(--text-heading)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
                Import from Pinterest Board
              </h3>
              <p style={{ fontSize: "var(--text-body-sm)", color: "var(--text-secondary)", margin: "4px 0 0" }}>
                Enter any public Pinterest board or folder URL to automatically fetch and save all high-resolution images.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
              Pinterest Board URL
            </label>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <div style={{ flex: 1 }}>
                <Input
                  type="url"
                  placeholder="https://www.pinterest.com/username/board-name/ or https://pin.it/..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      fetchPreview();
                    }
                  }}
                  autoFocus
                />
              </div>
              <Button type="button" variant="secondary" onClick={handlePasteClipboard}>
                <Clipboard size={16} />
                Paste
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => fetchPreview()}
                disabled={isLoadingPreview || !url.trim()}
              >
                {isLoadingPreview ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Fetching...
                  </>
                ) : (
                  <>
                    <Link size={16} />
                    Preview Board
                  </>
                )}
              </Button>
            </div>
          </div>

          {previewError && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "var(--space-2)",
                padding: "var(--space-3) var(--space-4)",
                borderRadius: "var(--radius-md)",
                background: "var(--danger-subtle, rgba(239, 68, 68, 0.1))",
                border: "1px solid var(--danger-border, rgba(239, 68, 68, 0.2))",
                color: "var(--danger, #ef4444)",
                fontSize: "var(--text-body-sm)",
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{previewError}</span>
            </div>
          )}
        </Card>
      )}

      {/* ── State 2: Preview & Configuration ── */}
      {preview && !isImporting && !isCompleted && (
        <Card style={{ padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
          {/* Header Card */}
          <div
            style={{
              background: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
              padding: "var(--space-4)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--space-3)" }}>
              <div style={{ display: "flex", gap: "var(--space-3)", minWidth: 0 }}>
                {preview.coverImageUrl ? (
                  <img
                    src={preview.coverImageUrl}
                    alt={preview.boardName}
                    style={{
                      width: "60px",
                      height: "60px",
                      borderRadius: "var(--radius-md)",
                      objectFit: "cover",
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: "60px",
                      height: "60px",
                      borderRadius: "var(--radius-md)",
                      background: "var(--surface-2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--text-muted)",
                      flexShrink: 0,
                    }}
                  >
                    <ImageIcon size={28} />
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                    <h3 style={{ fontSize: "var(--text-title)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
                      {preview.boardName}
                    </h3>
                    <Badge variant="accent">
                      {preview.pinCount} pins
                    </Badge>
                  </div>
                  <div style={{ fontSize: "var(--text-label)", color: "var(--text-secondary)", marginTop: "2px" }}>
                    by {preview.authorName || preview.username || "Pinterest User"} • @{preview.username}
                  </div>
                  {preview.description && (
                    <p style={{ fontSize: "var(--text-label)", color: "var(--text-muted)", margin: "4px 0 0" }}>
                      {preview.description}
                    </p>
                  )}
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setUrl("");
                  fetchPreview("");
                }}
              >
                Change URL
              </Button>
            </div>

            {/* Pin Thumbnails Grid */}
            {preview.previewPins && preview.previewPins.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                  <span style={{ fontWeight: 600 }}>Pins Ready to Import ({preview.previewPins.length}{preview.pinCount > preview.previewPins.length ? ` of ${preview.pinCount}` : ""}):</span>
                  <span>Scroll to view all</span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))",
                    gap: "var(--space-2)",
                    maxHeight: "220px",
                    overflowY: "auto",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-0)",
                    padding: "var(--space-2)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  {preview.previewPins.map((pin, i) => (
                    <div
                      key={pin.id || i}
                      title={pin.title || `Pin #${i + 1}`}
                      style={{
                        aspectRatio: "1/1",
                        borderRadius: "var(--radius-sm)",
                        overflow: "hidden",
                        background: "var(--surface-2)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <img
                        src={pin.thumbnailUrl || pin.imageUrl}
                        alt={pin.title || "Pin preview"}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        loading="lazy"
                      />
                      {(pin.imageUrl.includes(".mp4") || pin.imageUrl.includes("/videos/")) && (
                        <div
                          style={{
                            position: "absolute",
                            bottom: "3px",
                            right: "3px",
                            background: "rgba(0, 0, 0, 0.75)",
                            borderRadius: "var(--radius-xs)",
                            padding: "2px 4px",
                            display: "flex",
                            alignItems: "center",
                            color: "#fff",
                          }}
                        >
                          <Play size={9} fill="#fff" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Form Options */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                Destination Folder Name
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <FolderPlus size={18} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                <Input
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                  placeholder="e.g. cyberpunk-armor (or choose existing folder)"
                  list="pinterest-tab-folder-list"
                />
                <datalist id="pinterest-tab-folder-list">
                  {existingFolders.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "var(--space-3) var(--space-4)",
                borderRadius: "var(--radius-md)",
                background: "var(--surface-1)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                <LayoutGrid size={20} style={{ color: "var(--accent)" }} />
                <div>
                  <div style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                    Auto-generate Canvas Moodboard
                  </div>
                  <div style={{ fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                    Creates a new moodboard board with all pins laid out in an infinite masonry grid
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={createCanvasBoard}
                onChange={(e) => setCreateCanvasBoard(e.target.checked)}
                style={{ width: "18px", height: "18px", accentColor: "var(--accent)", cursor: "pointer" }}
              />
            </div>

            {createCanvasBoard && (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)", paddingLeft: "var(--space-6)" }}>
                <label style={{ fontSize: "var(--text-label)", color: "var(--text-secondary)" }}>
                  Canvas Board Title
                </label>
                <Input
                  value={canvasBoardName}
                  onChange={(e) => setCanvasBoardName(e.target.value)}
                  placeholder="e.g. Character Concepts"
                />
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                Additional Tags
              </label>
              <TagInput
                tags={tags}
                onChange={setTags}
                placeholder="Add tags..."
              />
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((prev) => !prev)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-secondary)",
                  fontSize: "var(--text-label)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-1)",
                  padding: "var(--space-1) 0",
                }}
              >
                <Sliders size={14} />
                {showAdvanced ? "Hide Advanced Options" : "Show Advanced Options"}
              </button>

              {showAdvanced && (
                <div
                  style={{
                    marginTop: "var(--space-2)",
                    padding: "var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-1)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-3)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ fontSize: "var(--text-label)", fontWeight: 600, color: "var(--text-primary)" }}>
                        Download Highest Quality (/originals/)
                      </div>
                      <div style={{ fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                        Fetches maximum fidelity images from CDN
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferOriginalQuality}
                      onChange={(e) => setPreferOriginalQuality(e.target.checked)}
                      style={{ width: "16px", height: "16px", accentColor: "var(--accent)", cursor: "pointer" }}
                    />
                  </div>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ fontSize: "var(--text-label)", fontWeight: 600, color: "var(--text-primary)" }}>
                        Pin Download Limit
                      </div>
                      <div style={{ fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                        Limit number of pins to download
                      </div>
                    </div>
                    <select
                      value={maxPins}
                      onChange={(e) => setMaxPins(Number(e.target.value))}
                      style={{
                        background: "var(--surface-2)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                        padding: "var(--space-1) var(--space-2)",
                        fontSize: "var(--text-label)",
                      }}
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

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button variant="secondary" onClick={reset}>
              Cancel
            </Button>
            <Button variant="primary" onClick={startImport}>
              <DownloadCloud size={16} />
              Start Import ({maxPins > 0 && maxPins < preview.pinCount ? maxPins : preview.pinCount} Pins)
            </Button>
          </div>
        </Card>
      )}

      {/* ── State 3: Live Progress ── */}
      {isImporting && (
        <Card style={{ padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "var(--text-heading)", fontWeight: 700, color: "var(--text-primary)" }}>
              {progress?.status === "fetching_pins"
                ? "Connecting & Fetching Pins..."
                : progress?.status === "creating_board"
                ? "Generating Canvas Moodboard..."
                : `Downloading Pins (${progress?.downloadedCount || 0} / ${progress?.totalPins || 0})`}
            </span>
            <span style={{ fontSize: "var(--text-title)", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
              {percent}%
            </span>
          </div>

          <div
            style={{
              width: "100%",
              height: "10px",
              borderRadius: "var(--radius-full)",
              background: "var(--surface-2)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${percent}%`,
                height: "100%",
                background: "var(--accent)",
                transition: "width 200ms ease-out",
                borderRadius: "var(--radius-full)",
              }}
            />
          </div>

          {progress?.currentPinTitle && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "var(--space-3)",
                background: "var(--surface-1)",
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
              }}
            >
              {progress.currentPinThumb ? (
                <img
                  src={progress.currentPinThumb}
                  alt="Current pin"
                  style={{ width: "44px", height: "44px", borderRadius: "var(--radius-sm)", objectFit: "cover" }}
                />
              ) : (
                <Loader2 size={24} className="animate-spin" style={{ color: "var(--accent)" }} />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: "var(--text-micro)", color: "var(--text-muted)", textTransform: "uppercase" }}>
                  Downloading item
                </div>
                <div style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                  {progress.currentPinTitle}
                </div>
              </div>
            </div>
          )}

          {progress?.downloadedItems && progress.downloadedItems.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))",
                gap: "var(--space-2)",
                maxHeight: "180px",
                overflowY: "auto",
                padding: "var(--space-2)",
                background: "var(--surface-1)",
                borderRadius: "var(--radius-md)",
              }}
            >
              {progress.downloadedItems.map((item, idx) => (
                <div
                  key={item.relativePath || idx}
                  style={{
                    aspectRatio: "1/1",
                    borderRadius: "var(--radius-sm)",
                    overflow: "hidden",
                    position: "relative",
                    background: "var(--surface-2)",
                  }}
                >
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  )}
                  <div
                    style={{
                      position: "absolute",
                      bottom: "2px",
                      right: "2px",
                      background: "var(--accent)",
                      color: "var(--accent-text)",
                      borderRadius: "50%",
                      width: "16px",
                      height: "16px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Check size={10} />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button variant="danger" size="sm" onClick={cancelImport}>
              Cancel Import
            </Button>
          </div>
        </Card>
      )}

      {/* ── State 4: Complete Summary ── */}
      {isCompleted && (
        <Card
          style={{
            padding: "var(--space-8)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: "var(--space-5)",
          }}
        >
          <div
            style={{
              width: "72px",
              height: "72px",
              borderRadius: "50%",
              background: "rgba(34, 197, 94, 0.15)",
              color: "#22c55e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CheckCircle2 size={42} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <h2 style={{ fontSize: "var(--text-hero)", fontWeight: 800, color: "var(--text-primary)", margin: 0 }}>
              Board Successfully Imported!
            </h2>
            <p style={{ fontSize: "var(--text-body)", color: "var(--text-secondary)", margin: 0 }}>
              Downloaded <strong>{progress?.downloadedCount}</strong> images with reference details into{" "}
              <strong>{progress?.targetFolder}</strong>
            </p>
          </div>

          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", justifyContent: "center" }}>
            {progress?.createdCanvasBoardId && (
              <Button
                variant="primary"
                onClick={() => navigate({ view: "CANVAS", boardId: progress.createdCanvasBoardId })}
              >
                <LayoutGrid size={16} />
                Open Canvas Moodboard
              </Button>
            )}

            <Button variant="secondary" onClick={() => navigate({ view: "ORGANIZE_MEDIA" })}>
              <FolderPlus size={16} />
              Open in Media Organizer
            </Button>

            <Button variant="ghost" onClick={() => navigate({ view: "CLIP_FEED" })}>
              <Sparkles size={16} />
              Browse Media Wall
            </Button>

            <Button variant="secondary" onClick={reset}>
              Import Another Board
            </Button>
          </div>
        </Card>
      )}

      {/* Error / Cancelled Banner */}
      {(isFailed || isCancelled || importError) && !isImporting && !isCompleted && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-3)",
            padding: "var(--space-4)",
            background: "var(--danger-subtle, rgba(239, 68, 68, 0.1))",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--danger-border, rgba(239, 68, 68, 0.2))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", color: "var(--danger, #ef4444)" }}>
            <AlertCircle size={20} />
            <span style={{ fontWeight: 600 }}>
              {isCancelled ? "Import cancelled." : "Import encountered an error."}
            </span>
          </div>
          {importError && (
            <p style={{ margin: 0, fontSize: "var(--text-body-sm)", color: "var(--text-primary)" }}>
              {importError}
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button variant="secondary" size="sm" onClick={reset}>
              Try Again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
