import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import {
  Film,
  UploadCloud,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Sliders,
  Check,
} from "lucide-react";
import {
  createVideoPlaceholder,
  uploadVideo,
  putVideoMetadata,
  ApiError,
} from "../../../lib/api";
import { extractMediaFromDataTransfer } from "../../../utils/webMediaDrag";
import { Button, Input, Textarea, TagInput, StarRating, useToast } from "../../../components/ui";
import { InlineImportProgress } from "./InlineImportProgress";
import type { LibraryConfig, LibraryConfigField, JsonObject } from "@reference-vault/shared";

interface VideoReferenceFlowProps {
  rootPath: string;
  libraryConfig?: LibraryConfig;
  initialFile?: File;
  onSuccess: (videoRelativePath: string, title: string) => void;
  onCancel?: () => void;
}

export function VideoReferenceFlow({
  rootPath,
  libraryConfig,
  initialFile,
  onSuccess,
  onCancel,
}: VideoReferenceFlowProps) {
  const { showToast } = useToast();

  const [videoFile, setVideoFile] = useState<File | null>(initialFile ?? null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [artist, setArtist] = useState("");
  const [videoTags, setVideoTags] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [rating, setRating] = useState(0);
  const [structuredFields, setStructuredFields] = useState<Record<string, string | string[]>>({});
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Drag & Upload state
  const [isDragOver, setIsDragOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [importStatus, setImportStatus] = useState<"idle" | "preparing" | "uploading" | "done" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const configuredVideoFields = useMemo(() => {
    return libraryConfig?.fields.filter((f: LibraryConfigField) => f.type === "video") ?? [];
  }, [libraryConfig]);

  useEffect(() => {
    const initial: Record<string, string | string[]> = {};
    configuredVideoFields.forEach((field) => {
      initial[field.name] = field.isMulti ? [] : "";
    });
    setStructuredFields(initial);
  }, [configuredVideoFields]);

  // If initial file passed, set preview and title
  useEffect(() => {
    if (initialFile && initialFile.type.startsWith("video/")) {
      setVideoFile(initialFile);
      const baseName = initialFile.name.substring(0, initialFile.name.lastIndexOf(".")) || initialFile.name;
      setTitle(baseName);
      setVideoPreviewUrl(URL.createObjectURL(initialFile));
    }
  }, [initialFile]);

  // Clean preview URL on unmount
  useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
    };
  }, [videoPreviewUrl]);

  const handleFileSelect = useCallback((file: File) => {
    if (!file.type.startsWith("video/")) {
      setErrorMessage("Please select a valid video file (MP4, WebM, MOV, MKV).");
      return;
    }
    setErrorMessage(null);
    setVideoFile(file);

    const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || file.name;
    if (!title || !titleTouched) {
      setTitle(baseName);
    }

    setVideoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  }, [title, titleTouched]);

  const handleClearVideo = (e: React.MouseEvent) => {
    e.stopPropagation();
    setVideoFile(null);
    setTitle("");
    setTitleTouched(false);
    setVideoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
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
      message: "Video reference import was cancelled.",
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!videoFile) {
      setErrorMessage("Please select a video file first.");
      return;
    }
    if (!title.trim()) {
      setErrorMessage("Please provide a title for your reference video.");
      setTitleTouched(true);
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
    setIsImporting(true);
    setErrorMessage(null);
    setUploadPercent(0);
    setImportStatus("preparing");

    try {
      const placeholder = await createVideoPlaceholder({
        rootPath,
        title: title.trim(),
        artist: artist.trim(),
        tags: videoTags,
        notes: notes.trim(),
        rating,
      });

      const hasCustomFields = Object.keys(structuredFields).some((k) => {
        const val = structuredFields[k];
        return Array.isArray(val) ? val.length > 0 : !!val;
      });

      if (hasCustomFields) {
        const fullMetadata: JsonObject = { tags: videoTags };
        if (notes.trim()) fullMetadata.notes = notes.trim();
        if (artist.trim()) fullMetadata.artist = artist.trim();
        if (rating > 0) fullMetadata.rating = rating;

        configuredVideoFields.forEach((field) => {
          const val = structuredFields[field.name];
          if (field.isMulti) {
            const arr = Array.isArray(val) ? val : [];
            if (arr.length > 0) fullMetadata[field.name] = arr;
          } else {
            const str = typeof val === "string" ? val : "";
            if (str) fullMetadata[field.name] = str;
          }
        });

        await putVideoMetadata({
          rootPath,
          videoRelativePath: placeholder.videoRelativePath,
          metadata: fullMetadata,
        });
      }

      setImportStatus("uploading");
      await uploadVideo(
        rootPath,
        placeholder.videoRelativePath,
        videoFile,
        (percent) => {
          setUploadPercent(percent);
        }
      );

      setImportStatus("done");
      setUploadPercent(100);
      onSuccess(placeholder.videoRelativePath, title.trim());
    } catch (err: any) {
      if (err.name === "AbortError") return;
      setImportStatus("error");
      setIsImporting(false);
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to import video reference.");
    }
  };

  // Keyboard shortcut Ctrl/Cmd + Enter
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isImporting) {
        if (videoFile && title.trim()) {
          e.preventDefault();
          handleSubmit();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [videoFile, title, isImporting]);

  const formattedVideoSize = useMemo(() => {
    if (!videoFile) return "";
    const size = videoFile.size;
    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }, [videoFile]);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 max-w-2xl mx-auto w-full py-2 animate-[rv-fade-up_0.2s_ease-out]">
      {errorMessage && (
        <div className="rv-error-banner text-xs font-mono flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ── Step 1: Video Dropzone / Preview ── */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Reference Video File
          </span>
          {videoFile && !isImporting && (
            <button
              type="button"
              onClick={handleClearVideo}
              className="text-xs text-rose-400 hover:text-rose-300 transition cursor-pointer select-none"
            >
              Remove Video
            </button>
          )}
        </div>

        <input
          id="video-file-input"
          type="file"
          ref={fileInputRef}
          onChange={(e) => {
            if (e.target.files && e.target.files[0]) {
              handleFileSelect(e.target.files[0]);
            }
          }}
          accept="video/*"
          className="hidden"
          disabled={isImporting}
        />

        {videoFile ? (
          <div className="flex flex-col gap-3 p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs">
            <div className="rv-on-dark relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-[var(--border-subtle)] flex items-center justify-center">
              {videoPreviewUrl ? (
                <video
                  src={videoPreviewUrl}
                  controls
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="font-mono text-xs text-[var(--text-tertiary)]">Loading video preview…</span>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[var(--border-subtle)]">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--text-primary)] truncate" title={videoFile.name}>
                  {videoFile.name}
                </p>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-tertiary)] mt-0.5">
                  <span>{formattedVideoSize}</span>
                  <span>•</span>
                  <span>{videoFile.type || "video/mp4"}</span>
                </div>
              </div>

              {!isImporting && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs shrink-0"
                >
                  Replace Video
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="button"
            aria-label="Upload Video File"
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
                handleFileSelect(extracted.files[0]!);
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
            <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)] mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Drop reference video here or browse
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Supports MP4, WebM, MOV, MKV
            </p>
          </div>
        )}
      </div>

      {/* ── Step 2: Core Details (Shown when file is selected or active) ── */}
      {videoFile && (
        <div className="flex flex-col gap-4 p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs animate-[rv-fade-in_0.2s_ease-out]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="ref-title" className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1">
                Title <span className="text-rose-400 font-bold">*</span>
              </label>
              <Input
                id="ref-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleTouched(true);
                }}
                placeholder="e.g. Neo Tokyo Sword Duel Scene"
                disabled={isImporting}
                className={`text-sm ${!title.trim() && titleTouched ? "border-rose-400 focus:border-rose-400" : ""}`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ref-artist" className="text-xs font-semibold text-[var(--text-secondary)]">
                Artist / Studio <span className="text-[var(--text-tertiary)] font-normal text-[11px]">(optional)</span>
              </label>
              <Input
                id="ref-artist"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="e.g. Studio Ghibli, Key Animator"
                disabled={isImporting}
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Rating <span className="text-[var(--text-tertiary)] font-normal text-[11px]">(optional)</span>
                </label>
                {rating > 0 && (
                  <button
                    type="button"
                    onClick={() => setRating(0)}
                    className="text-[11px] text-[var(--text-tertiary)] hover:text-rose-400 transition cursor-pointer select-none"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="pt-0.5">
                <StarRating value={rating} onChange={(r) => setRating(r)} readOnly={isImporting} size="md" />
              </div>
            </div>
          </div>

          <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Tags <span className="text-[var(--text-tertiary)] font-normal text-[11px]">(press Enter or comma)</span>
            </label>
            <TagInput
              tags={videoTags}
              onChange={setVideoTags}
              placeholder="combat, camera angle, lighting, 2d animation…"
            />
          </div>

          {/* Collapsible More Details */}
          <div>
            <button
              type="button"
              onClick={() => setShowMoreDetails((prev) => !prev)}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer select-none py-1"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{showMoreDetails ? "Hide Additional Notes & Custom Fields" : "Add Notes & Custom Breakdown Fields"}</span>
              {showMoreDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showMoreDetails && (
              <div className="mt-3 p-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] space-y-3 animate-[rv-fade-in_0.15s_ease-out]">
                {/* Structured Custom Fields if configured */}
                {configuredVideoFields.map((field) => (
                  <div key={field.name} className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      {field.name}
                    </label>
                    {field.isMulti ? (
                      <div className="flex flex-wrap gap-1.5">
                        {field.values.map((val) => {
                          const isSelected = (structuredFields[field.name] as string[] ?? []).includes(val);
                          return (
                            <button
                              key={val}
                              type="button"
                              disabled={isImporting}
                              onClick={() => {
                                const current = (structuredFields[field.name] as string[] ?? []);
                                const next = isSelected ? current.filter((c) => c !== val) : [...current, val];
                                setStructuredFields({ ...structuredFields, [field.name]: next });
                              }}
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-mono transition cursor-pointer select-none ${
                                isSelected
                                  ? "border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-xs"
                                  : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select
                        value={structuredFields[field.name] as string ?? ""}
                        disabled={isImporting}
                        onChange={(e) => setStructuredFields({ ...structuredFields, [field.name]: e.target.value })}
                        className="rv-input cursor-pointer text-xs"
                      >
                        <option value="">Select {field.name}…</option>
                        {field.values.map((val) => (
                          <option key={val} value={val}>{val}</option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}

                <div className="space-y-1">
                  <label htmlFor="ref-notes" className="text-xs font-semibold text-[var(--text-secondary)]">
                    Notes & Breakdown Observations
                  </label>
                  <Textarea
                    id="ref-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Keyframe timing, camera rotation notes, reference context…"
                    disabled={isImporting}
                    className="text-xs resize-y"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Progress & Action Bar ── */}
      {isImporting ? (
        <InlineImportProgress
          status={importStatus}
          percent={uploadPercent}
          title={importStatus === "preparing" ? "Preparing reference record…" : `Uploading "${title}"`}
          subtitle={`Saving to refvault_media/videos/ (${uploadPercent}%)`}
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
              disabled={!videoFile || !title.trim() || isImporting}
              className="text-xs font-bold px-5 py-2.5 shadow-md flex items-center gap-2"
            >
              <Film className="w-4 h-4" />
              <span>Import Reference</span>
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
