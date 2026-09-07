import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Link,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  FolderPlus,
  LayoutGrid,
  Tag as TagIcon,
  Sparkles,
  Loader2,
  ExternalLink,
  Clipboard,
  Sliders,
  Check,
  Image as ImageIcon,
  Play,
} from "lucide-react";
import { Dialog, Button, Input, TagInput, Badge, Card, useToast } from "../../components/ui";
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

export interface PinterestImportModalProps {
  open: boolean;
  onClose: () => void;
  rootPath: string;
  initialUrl?: string;
  onSuccess?: () => void;
}

export function PinterestImportModal({
  open,
  onClose,
  rootPath,
  initialUrl = "",
  onSuccess,
}: PinterestImportModalProps) {
  const navigate = useVaultNavigate();
  const { showToast } = useToast();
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
        title: "Pinterest Import Completed",
        message: `Successfully imported ${finalProgress.downloadedCount} pins to your vault.`,
        duration: 5000,
      });
      onSuccess?.();
    },
  });

  const [showAdvanced, setShowAdvanced] = useState(false);

  // Initialize or fetch preview if initialUrl passed
  useEffect(() => {
    if (open && initialUrl && !preview && !isLoadingPreview) {
      setUrl(initialUrl);
      fetchPreview(initialUrl);
    }
  }, [open, initialUrl, preview, isLoadingPreview, setUrl, fetchPreview]);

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
      // ignore clipboard permission errors
    }
  };

  const handleClose = () => {
    if (isImporting) {
      if (window.confirm("Import is currently in progress. Do you want to cancel and close?")) {
        cancelImport();
        reset();
        onClose();
      }
    } else {
      reset();
      onClose();
    }
  };

  const percent =
    progress && progress.totalPins > 0
      ? Math.round((progress.downloadedCount / progress.totalPins) * 100)
      : 0;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="680px">
      <div style={{ padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "var(--radius-md)",
                background: "rgba(230, 0, 35, 0.15)",
                color: "#E60023",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "18px",
                fontFamily: "var(--font-sans)",
              }}
            >
              P
            </div>
            <div>
              <h2
                style={{
                  fontSize: "var(--text-heading)",
                  fontWeight: "var(--weight-bold)",
                  color: "var(--text-primary)",
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                }}
              >
                Import Pinterest Board
              </h2>
              <p style={{ fontSize: "var(--text-label)", color: "var(--text-secondary)", margin: "2px 0 0" }}>
                Paste a public board or folder link to save all high-res pins to your vault
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-muted)",
              cursor: "pointer",
              padding: "var(--space-1)",
              borderRadius: "var(--radius-sm)",
            }}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── State 1: Input URL & Fetch Preview ── */}
        {!preview && !isImporting && !isCompleted && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                Pinterest Board or Section URL
              </label>
              <div style={{ display: "flex", gap: "var(--space-2)" }}>
                <div style={{ position: "relative", flex: 1 }}>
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
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handlePasteClipboard}
                  title="Paste from clipboard"
                >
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
                      Loading...
                    </>
                  ) : (
                    <>
                      <Link size={16} />
                      Preview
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

            <div
              style={{
                background: "var(--surface-1)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                padding: "var(--space-3) var(--space-4)",
                fontSize: "var(--text-label)",
                color: "var(--text-secondary)",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>Supported link formats:</div>
              <div>• Full Board: <code>https://www.pinterest.com/username/board-name/</code></div>
              <div>• Board Section: <code>https://www.pinterest.com/username/board-name/section/</code></div>
              <div>• Share Shortlink: <code>https://pin.it/abc1234</code></div>
            </div>
          </div>
        )}

        {/* ── State 2: Preview & Configuration ── */}
        {preview && !isImporting && !isCompleted && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            {/* Board Preview Header Card */}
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
                        width: "56px",
                        height: "56px",
                        borderRadius: "var(--radius-md)",
                        objectFit: "cover",
                        border: "1px solid var(--border-subtle)",
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "56px",
                        height: "56px",
                        borderRadius: "var(--radius-md)",
                        background: "var(--surface-2)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--text-muted)",
                        flexShrink: 0,
                      }}
                    >
                      <ImageIcon size={24} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <h3
                        style={{
                          fontSize: "var(--text-title)",
                          fontWeight: 700,
                          color: "var(--text-primary)",
                          margin: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {preview.boardName}
                      </h3>
                      <Badge variant="accent">
                        {preview.pinCount} pins
                      </Badge>
                    </div>
                    <div
                      style={{
                        fontSize: "var(--text-label)",
                        color: "var(--text-secondary)",
                        marginTop: "2px",
                      }}
                    >
                      by {preview.authorName || preview.username || "Pinterest User"} • @{preview.username}
                    </div>
                    {preview.description && (
                      <p
                        style={{
                          fontSize: "var(--text-label)",
                          color: "var(--text-muted)",
                          margin: "4px 0 0",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                        }}
                      >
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
                  title="Change URL"
                >
                  Change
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
                      gridTemplateColumns: "repeat(auto-fill, minmax(68px, 1fr))",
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
                          position: "relative",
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

            {/* Import Options Form */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {/* Destination Folder */}
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
                <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                  Destination Folder Name
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <FolderPlus size={18} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                  <Input
                    value={targetFolder}
                    onChange={(e) => setTargetFolder(e.target.value)}
                    placeholder="e.g. concept-art-props (or select existing folder)"
                    list="pinterest-modal-folder-list"
                  />
                  <datalist id="pinterest-modal-folder-list">
                    {existingFolders.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Canvas Moodboard Toggle */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface-1)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <LayoutGrid size={18} style={{ color: "var(--accent)" }} />
                  <div>
                    <div style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                      Create Canvas Moodboard
                    </div>
                    <div style={{ fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                      Auto-arrange all imported pins onto an infinite moodboard canvas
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

              {/* Canvas Board Name (if enabled) */}
              {createCanvasBoard && (
                <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)", paddingLeft: "var(--space-6)" }}>
                  <label style={{ fontSize: "var(--text-label)", color: "var(--text-secondary)" }}>
                    Canvas Board Title
                  </label>
                  <Input
                    value={canvasBoardName}
                    onChange={(e) => setCanvasBoardName(e.target.value)}
                    placeholder="e.g. Mecha Vehicles Board"
                  />
                </div>
              )}

              {/* Tags Input */}
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
                <label style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                  Additional Tags
                </label>
                <TagInput
                  tags={tags}
                  onChange={setTags}
                  placeholder="Add tags (e.g. props, inspiration)..."
                />
              </div>

              {/* Advanced Settings Expander */}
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
                  {showAdvanced ? "Hide Advanced Options" : "Show Advanced Options (Resolution & Pin Limit)"}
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
                          Download Highest Available Quality (/originals/)
                        </div>
                        <div style={{ fontSize: "var(--text-micro)", color: "var(--text-secondary)" }}>
                          Fetches uncompressed full-res image files from Pinterest CDN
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
                          Capping count is useful for very large boards (1000+ pins)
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
                        <option value={0}>All Available Pins</option>
                        <option value={25}>First 25 Pins</option>
                        <option value={50}>First 50 Pins</option>
                        <option value={100}>First 100 Pins</option>
                        <option value={200}>First 200 Pins</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
              <Button variant="secondary" onClick={handleClose}>
                Cancel
              </Button>
              <Button variant="primary" onClick={startImport}>
                <DownloadCloud size={16} />
                Import {preview.pinCount} Pins
              </Button>
            </div>
          </div>
        )}

        {/* ── State 3: Live Progress ── */}
        {isImporting && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", padding: "var(--space-2) 0" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--text-primary)" }}>
                  {progress?.status === "fetching_pins"
                    ? "Fetching board pins from Pinterest..."
                    : progress?.status === "creating_board"
                    ? "Creating Canvas Moodboard..."
                    : `Downloading pins (${progress?.downloadedCount || 0} of ${progress?.totalPins || preview?.pinCount || 0})`}
                </span>
                <span style={{ fontSize: "var(--text-label)", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                  {percent}%
                </span>
              </div>

              {/* Progress Track */}
              <div
                style={{
                  width: "100%",
                  height: "8px",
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
            </div>

            {/* Current Item Status */}
            {progress?.currentPinTitle && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-3)",
                  background: "var(--surface-1)",
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {progress.currentPinThumb ? (
                  <img
                    src={progress.currentPinThumb}
                    alt="Current pin"
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "var(--radius-sm)",
                      objectFit: "cover",
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <Loader2 size={24} className="animate-spin" style={{ color: "var(--accent)" }} />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: "var(--text-micro)", color: "var(--text-muted)", textTransform: "uppercase" }}>
                    Currently saving
                  </div>
                  <div
                    style={{
                      fontSize: "var(--text-body-sm)",
                      fontWeight: 600,
                      color: "var(--text-primary)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {progress.currentPinTitle}
                  </div>
                </div>
              </div>
            )}

            {/* Live Download Grid */}
            {progress?.downloadedItems && progress.downloadedItems.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
                <div style={{ fontSize: "var(--text-label)", color: "var(--text-secondary)" }}>
                  Downloaded Items ({progress.downloadedItems.length}):
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(56px, 1fr))",
                    gap: "var(--space-2)",
                    maxHeight: "160px",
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
                          width: "14px",
                          height: "14px",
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
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button variant="danger" size="sm" onClick={cancelImport}>
                Cancel Import
              </Button>
            </div>
          </div>
        )}

        {/* ── State 4: Complete Summary ── */}
        {isCompleted && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)", alignItems: "center", textAlign: "center", padding: "var(--space-4) 0" }}>
            <div
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "50%",
                background: "rgba(34, 197, 94, 0.15)",
                color: "#22c55e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CheckCircle2 size={36} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              <h3 style={{ fontSize: "var(--text-heading)", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Import Completed!
              </h3>
              <p style={{ fontSize: "var(--text-body-sm)", color: "var(--text-secondary)", margin: 0 }}>
                Saved <strong>{progress?.downloadedCount}</strong> images and reference tags into <strong>{progress?.targetFolder}</strong>
              </p>
            </div>

            {/* Quick Navigation Actions */}
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", justifyContent: "center", width: "100%" }}>
              {progress?.createdCanvasBoardId && (
                <Button
                  variant="primary"
                  onClick={() => {
                    handleClose();
                    navigate({ view: "CANVAS", boardId: progress.createdCanvasBoardId });
                  }}
                >
                  <LayoutGrid size={16} />
                  Open Canvas Moodboard
                </Button>
              )}

              <Button
                variant="secondary"
                onClick={() => {
                  handleClose();
                  navigate({ view: "ORGANIZE_MEDIA" });
                }}
              >
                <FolderPlus size={16} />
                View in Media Organizer
              </Button>

              <Button
                variant="ghost"
                onClick={() => {
                  handleClose();
                  navigate({ view: "CLIP_FEED" });
                }}
              >
                <Sparkles size={16} />
                Open Media Wall
              </Button>
            </div>
          </div>
        )}

        {/* ── Error / Cancelled Banner ── */}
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
                {isCancelled ? "Import was cancelled." : "Import encountered an error."}
              </span>
            </div>
            {importError && (
              <p style={{ margin: 0, fontSize: "var(--text-body-sm)", color: "var(--text-primary)" }}>
                {importError}
              </p>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
              <Button variant="secondary" size="sm" onClick={reset}>
                Try Again
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
