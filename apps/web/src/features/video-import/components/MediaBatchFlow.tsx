import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import {
  FolderOpen,
  FolderPlus,
  UploadCloud,
  Film,
  ImageIcon,
  X,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  uploadMediaFile,
  getMediaFolders,
  updateMediaTags,
  ApiError,
} from "../../../lib/api";
import { extractMediaFromDataTransfer } from "../../../utils/webMediaDrag";
import { Button, TagInput, useToast } from "../../../components/ui";
import { FolderCombobox } from "./FolderCombobox";
import { InlineImportProgress } from "./InlineImportProgress";
import type { MediaFolderNode } from "@reference-vault/shared";

interface MediaBatchFlowProps {
  rootPath: string;
  initialFiles?: File[];
  initialTargetFolder?: string;
  onSuccess: (count: number, targetFolder: string) => void;
  onCancel?: () => void;
}

export function MediaBatchFlow({
  rootPath,
  initialFiles,
  initialTargetFolder = "",
  onSuccess,
  onCancel,
}: MediaBatchFlowProps) {
  const { showToast } = useToast();

  const [mediaFiles, setMediaFiles] = useState<File[]>(initialFiles ?? []);
  const [targetFolder, setTargetFolder] = useState<string>(initialTargetFolder);
  const [mediaTags, setMediaTags] = useState<string[]>([]);
  const [availableFolders, setAvailableFolders] = useState<MediaFolderNode[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);

  // Drag & Upload state
  const [isDragOver, setIsDragOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadingFileName, setUploadingFileName] = useState("");
  const [uploadingIndex, setUploadingIndex] = useState(0);
  const [importStatus, setImportStatus] = useState<"idle" | "preparing" | "uploading" | "done" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch Media Folders
  useEffect(() => {
    if (!rootPath) return;
    setIsLoadingFolders(true);
    getMediaFolders(rootPath)
      .then((res) => {
        setAvailableFolders(res.folders || []);
      })
      .catch(() => {})
      .finally(() => {
        setIsLoadingFolders(false);
      });
  }, [rootPath]);

  // Initial files sync
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      setMediaFiles(initialFiles);
    }
  }, [initialFiles]);

  const handleFilesSelect = useCallback((newFiles: File[]) => {
    setErrorMessage(null);
    const valid: File[] = [];
    const invalid: string[] = [];

    for (const f of newFiles) {
      const ext = f.name.substring(f.name.lastIndexOf(".")).toLowerCase();
      const isSupported = [
        // Keep in sync with the server's /api/media/upload allow-list.
        ".gif", ".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v", ".flv",
        ".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".svg",
        ".tif", ".tiff", ".tga", ".exr", ".hdr"
      ].includes(ext);

      if (isSupported) {
        valid.push(f);
      } else {
        invalid.push(f.name);
      }
    }

    if (invalid.length > 0) {
      setErrorMessage(`Skipped unsupported files: ${invalid.join(", ")}`);
    }

    if (valid.length > 0) {
      setMediaFiles((prev) => {
        const existing = new Set(prev.map((x) => x.name));
        const filtered = valid.filter((x) => !existing.has(x.name));
        return [...prev, ...filtered];
      });
    }
  }, []);

  const handleRemoveFile = (idxToRemove: number) => {
    setMediaFiles((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleCancel = () => {
    if (abortController) {
      abortController.abort();
    }
    setIsImporting(false);
    setImportStatus("idle");
    setUploadPercent(0);
    showToast({
      type: "info",
      title: "Upload Cancelled",
      message: "Media files upload was cancelled.",
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (mediaFiles.length === 0) {
      setErrorMessage("Please select at least one media file to upload.");
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
    setIsImporting(true);
    setErrorMessage(null);
    setUploadPercent(0);
    setImportStatus("uploading");

    const folderParam = targetFolder || undefined;
    let tagFailures = 0;

    try {
      for (let i = 0; i < mediaFiles.length; i++) {
        const currentFile = mediaFiles[i]!;
        setUploadingFileName(currentFile.name);
        setUploadingIndex(i);

        const uploadRes = await uploadMediaFile(
          rootPath,
          currentFile.name,
          currentFile,
          folderParam,
          (percent) => {
            const overall = Math.round(((i + percent / 100) / mediaFiles.length) * 100);
            setUploadPercent(overall);
          }
        );

        if (mediaTags.length > 0) {
          // Tag the file where it actually landed: the server may rename it to
          // avoid overwriting, and the media folder may use legacy casing.
          const relPath = uploadRes.relativePath;
          try {
            if (!relPath) throw new Error("upload did not report its path");
            await updateMediaTags({
              rootPath,
              mediaRelativePath: relPath,
              tags: mediaTags,
            });
          } catch {
            tagFailures++;
          }
        }
      }

      if (tagFailures > 0) {
        showToast({
          type: "warning",
          title: "Some tags not applied",
          message: `Tags could not be applied to ${tagFailures} of ${mediaFiles.length} file(s).`,
        });
      }

      setImportStatus("done");
      setUploadPercent(100);
      onSuccess(mediaFiles.length, folderParam || "root");
    } catch (err: any) {
      if (err.name === "AbortError") return;
      setImportStatus("error");
      setIsImporting(false);
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to upload media files.");
    }
  };

  // Keyboard shortcut Ctrl/Cmd + Enter
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isImporting) {
        if (mediaFiles.length > 0) {
          e.preventDefault();
          handleSubmit();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mediaFiles, isImporting]);

  const totalMediaSize = useMemo(() => {
    const totalBytes = mediaFiles.reduce((acc, f) => acc + f.size, 0);
    if (totalBytes < 1024 * 1024) {
      return `${(totalBytes / 1024).toFixed(1)} KB`;
    }
    return `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`;
  }, [mediaFiles]);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 max-w-2xl mx-auto w-full py-2 animate-[rv-fade-up_0.2s_ease-out]">
      {errorMessage && (
        <div className="rv-error-banner text-xs font-mono flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ── Step 1: File Dropzone & Queue ── */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Media Files {mediaFiles.length > 0 && `(${mediaFiles.length})`}
          </span>
          {mediaFiles.length > 0 && !isImporting && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer select-none"
              >
                + Add More
              </button>
              <button
                type="button"
                onClick={() => setMediaFiles([])}
                className="text-xs text-rose-400 hover:text-rose-300 transition cursor-pointer select-none"
              >
                Clear All
              </button>
            </div>
          )}
        </div>

        <input
          id="media-files-input"
          type="file"
          ref={fileInputRef}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFilesSelect(Array.from(e.target.files));
            }
          }}
          accept="image/*,video/*,.gif"
          multiple
          className="hidden"
          disabled={isImporting}
        />

        {mediaFiles.length > 0 ? (
          <div className="flex flex-col gap-3 p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs font-mono text-[var(--text-secondary)]">
              <span>Queued: {mediaFiles.length} file(s) · {totalMediaSize}</span>
              <span className="text-[11px] text-[var(--text-tertiary)]">Ready to upload</span>
            </div>

            {/* Queued List */}
            <div className="overflow-y-auto max-h-[220px] space-y-1.5 pr-1">
              {mediaFiles.map((file, idx) => {
                const isVid = file.type.startsWith("video/");
                const sizeKb = (file.size / 1024).toFixed(0);

                return (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] px-3 py-2 text-xs font-mono text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="p-1 rounded bg-[var(--surface-3)] text-[var(--accent)] shrink-0">
                        {isVid ? <Film className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      </span>
                      <span className="truncate flex-1 font-sans text-xs" title={file.name}>
                        {file.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-[var(--text-tertiary)]">
                        {sizeKb} KB
                      </span>
                      {!isImporting && (
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer select-none"
                          aria-label={`Remove ${file.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="button"
            aria-label="Upload Media Files"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const extracted = extractMediaFromDataTransfer(e.dataTransfer);
              if (extracted.type === "files" && extracted.files.length > 0) {
                handleFilesSelect(extracted.files);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isDragOver
                ? "border-[var(--accent)] bg-[var(--accent-muted)] scale-[0.99]"
                : "border-[var(--border-default)] bg-[var(--surface-1)] hover:border-[var(--accent)] hover:bg-[var(--surface-2)]"
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 mb-3">
              <FolderPlus className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Drop images, GIFs, or clips here or browse
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Supports multiple files (PNG, JPG, WebP, GIF, MP4, WebM)
            </p>
          </div>
        )}
      </div>

      {/* ── Step 2: Destination Folder ── */}
      <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs space-y-4 animate-[rv-fade-in_0.2s_ease-out]">
        <FolderCombobox
          folders={availableFolders}
          selectedFolder={targetFolder}
          onChangeFolder={setTargetFolder}
          disabled={isImporting}
        />

        <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            Tags (optional)
          </label>
          <TagInput
            tags={mediaTags}
            onChange={setMediaTags}
            placeholder="concept, prop, armor, character…"
          />
        </div>
      </div>

      {/* ── Progress & Action Bar ── */}
      {isImporting ? (
        <InlineImportProgress
          status={importStatus}
          percent={uploadPercent}
          title={`Uploading File ${uploadingIndex + 1}/${mediaFiles.length}`}
          subtitle={uploadingFileName || "Uploading media files…"}
          onCancel={handleCancel}
        />
      ) : (
        <div className="flex items-center justify-between gap-3 pt-2">
          {onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel} className="text-xs">
              Cancel
            </Button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="submit"
              variant="primary"
              disabled={mediaFiles.length === 0 || isImporting}
              className="text-xs font-bold px-5 py-2.5 shadow-md flex items-center gap-2"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Upload {mediaFiles.length > 0 ? `${mediaFiles.length} ` : ""}Files</span>
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
