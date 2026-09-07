import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import {
  UploadCloud,
  Film,
  Folder,
  FolderPlus,
  FolderOpen,
  CheckCircle,
  AlertCircle,
  Trash2,
  X,
  Plus,
  Loader2,
  CornerDownRight,
  FolderTree,
} from "lucide-react";
import {
  createVideoPlaceholder,
  uploadVideo,
  uploadMediaFile,
  importMediaFromUrl,
  putVideoMetadata,
  getMediaFolders,
  updateMediaTags,
  ApiError,
} from "../../lib/api";
import { extractMediaFromDataTransfer } from "../../utils/webMediaDrag";
import { Button, Input, Textarea, TagInput, StarRating, Badge, Card } from "../../components/ui";
import { PinterestImportTab } from "../pinterest-import/PinterestImportTab";
import type {
  LibraryConfig,
  LibraryConfigField,
  JsonObject,
  MediaFolderNode,
} from "@reference-vault/shared";

interface VideoImportProps {
  rootPath: string;
  onImportSuccess(): void;
  onBack(): void;
  libraryConfig?: LibraryConfig;
  initialFiles?: File[];
  initialImportType?: "video" | "media" | "pinterest";
  initialTargetFolder?: string;
}

interface FlattenedFolder {
  path: string;
  name: string;
  depth: number;
}

function flattenFolderNodes(nodes: MediaFolderNode[], depth = 0): FlattenedFolder[] {
  const result: FlattenedFolder[] = [];
  for (const node of nodes) {
    result.push({ path: node.path, name: node.name, depth });
    if (node.subfolders && node.subfolders.length > 0) {
      result.push(...flattenFolderNodes(node.subfolders, depth + 1));
    }
  }
  return result;
}

export function VideoImport({
  rootPath,
  onImportSuccess,
  onBack,
  libraryConfig,
  initialFiles,
  initialImportType = "video",
  initialTargetFolder = "",
}: VideoImportProps) {
  const [importType, setImportType] = useState<"video" | "media" | "pinterest">(initialImportType);

  const [files, setFiles] = useState<File[]>([]);
  const [uploadingFileName, setUploadingFileName] = useState("");
  const [uploadingFileIndex, setUploadingFileIndex] = useState(0);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [notes, setNotes] = useState("");
  const [rating, setRating] = useState(0);
  const [structuredFields, setStructuredFields] = useState<Record<string, string | string[]>>({});

  // ─── Media Folder Selection State ──────────────────────────────────────────
  const [availableFolders, setAvailableFolders] = useState<MediaFolderNode[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>(initialTargetFolder);
  const [isCustomFolder, setIsCustomFolder] = useState<boolean>(false);
  const [customFolderName, setCustomFolderName] = useState<string>("");
  const [newSubfolderName, setNewSubfolderName] = useState<string>("");
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);

  useEffect(() => {
    if (!rootPath) return;
    setIsLoadingFolders(true);
    getMediaFolders(rootPath)
      .then((res) => {
        setAvailableFolders(res.folders || []);
      })
      .catch((err) => {
        console.error("Failed to load media folders", err);
      })
      .finally(() => {
        setIsLoadingFolders(false);
      });
  }, [rootPath]);

  const flattenedFolders = useMemo(() => {
    return flattenFolderNodes(availableFolders);
  }, [availableFolders]);

  const effectiveTargetFolder = useMemo(() => {
    let target = selectedFolder.trim();
    if (isCustomFolder) {
      target = customFolderName.trim();
    } else if (newSubfolderName.trim()) {
      target = selectedFolder ? `${selectedFolder}/${newSubfolderName.trim()}` : newSubfolderName.trim();
    }

    return target
      .replace(/\\/g, "/")
      .replace(/^refvault_media\/?/i, "")
      .replace(/^refVault_Media\/?/i, "")
      .replace(/^\/+|\/+$/g, "");
  }, [selectedFolder, isCustomFolder, customFolderName, newSubfolderName]);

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

  const [isDragOver, setIsDragOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [importStep, setImportStep] = useState<"idle" | "creating_folders" | "uploading_video" | "done">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
    };
  }, [videoPreviewUrl]);

  const processFilesForType = useCallback((selectedFiles: File[], type: "video" | "media") => {
    setErrorMessage(null);

    if (type === "video") {
      const selectedFile = selectedFiles[0];
      if (!selectedFile) return;

      if (!selectedFile.type.startsWith("video/")) {
        setErrorMessage("Only video files (mp4, webm, etc.) are supported.");
        return;
      }

      setFiles([selectedFile]);

      const lastDotIndex = selectedFile.name.lastIndexOf(".");
      const suggestedTitle =
        lastDotIndex !== -1
          ? selectedFile.name.substring(0, lastDotIndex)
          : selectedFile.name;
      setTitle(suggestedTitle);

      setVideoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(selectedFile);
      });
    } else {
      const validFiles: File[] = [];
      const invalidNames: string[] = [];

      for (const f of selectedFiles) {
        const ext = f.name.substring(f.name.lastIndexOf(".")).toLowerCase();
        const isSupported = [
          ".gif",
          ".mp4", ".webm", ".mov", ".mkv", ".avi",
          ".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".svg"
        ].includes(ext);

        if (isSupported) {
          validFiles.push(f);
        } else {
          invalidNames.push(f.name);
        }
      }

      if (invalidNames.length > 0) {
        setErrorMessage(`Skipped unsupported files: ${invalidNames.join(", ")}`);
      }

      if (validFiles.length > 0) {
        setFiles((prev) => {
          const existingNames = new Set(prev.map((x) => x.name));
          const newFiles = validFiles.filter((x) => !existingNames.has(x.name));
          const updated = [...prev, ...newFiles];

          if (updated.length === 1 && validFiles[0]) {
            setVideoPreviewUrl((prevUrl) => {
              if (prevUrl) URL.revokeObjectURL(prevUrl);
              return URL.createObjectURL(validFiles[0]!);
            });
          }
          return updated;
        });
      }
    }
  }, []);

  const handleFilesChange = useCallback((selectedFiles: File[]) => {
    if (importType !== "pinterest") {
      processFilesForType(selectedFiles, importType);
    }
  }, [importType, processFilesForType]);

  const hasInitializedFiles = useRef(false);
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && !hasInitializedFiles.current) {
      hasInitializedFiles.current = true;
      if (initialImportType !== "pinterest") {
        processFilesForType(initialFiles, initialImportType);
      }
    }
  }, [initialFiles, initialImportType, processFilesForType]);

  const handleRemoveFileAtIndex = (indexToRemove: number) => {
    setFiles((prev) => {
      const updated = prev.filter((_, idx) => idx !== indexToRemove);
      if (updated.length === 1) {
        if (videoPreviewUrl) {
          URL.revokeObjectURL(videoPreviewUrl);
        }
        setVideoPreviewUrl(URL.createObjectURL(updated[0]!));
      } else if (updated.length === 0) {
        if (videoPreviewUrl) {
          URL.revokeObjectURL(videoPreviewUrl);
          setVideoPreviewUrl(null);
        }
      }
      return updated;
    });
  };

  const onDragOverHandler = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const onDragLeaveHandler = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const onDropHandler = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const extracted = extractMediaFromDataTransfer(e.dataTransfer);

    if (extracted.type === "files" && extracted.files.length > 0) {
      handleFilesChange(extracted.files);
      return;
    }

    if (extracted.type === "web-urls" && extracted.urls.length > 0) {
      setIsImporting(true);
      setImportStep("uploading_video");
      setErrorMessage(null);
      setUploadPercent(30);

      const targetFolderParam = effectiveTargetFolder || undefined;

      try {
        for (let i = 0; i < extracted.urls.length; i++) {
          const u = extracted.urls[i]!;
          setUploadingFileName(extracted.suggestedName || u);
          setUploadingFileIndex(i);

          await importMediaFromUrl({
            rootPath,
            url: u,
            targetFolder: targetFolderParam,
            fileName: extracted.suggestedName,
            tags: tagsInput ? tagsInput.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
          });

          const pct = Math.round(((i + 1) / extracted.urls.length) * 100);
          setUploadPercent(pct);
        }

        setImportStep("done");
        setUploadPercent(100);
        setTimeout(() => {
          onImportSuccess();
        }, 1000);
      } catch (err: any) {
        setIsImporting(false);
        setImportStep("idle");
        setErrorMessage(err instanceof Error ? err.message : "Failed to import web media.");
      }
    }
  }, [rootPath, tagsInput, effectiveTargetFolder, onImportSuccess, handleFilesChange]);

  const handleAreaClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesChange(Array.from(e.target.files));
    }
  };

  const handleClearVideo = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFiles([]);
    setTitle("");
    setVideoPreviewUrl(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      setErrorMessage("Please drop or select a file first.");
      return;
    }

    if (importType === "media") {
      setIsImporting(true);
      setErrorMessage(null);
      setUploadPercent(0);
      setImportStep("uploading_video");

      const folderParam = effectiveTargetFolder || undefined;
      const parsedTags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      try {
        for (let i = 0; i < files.length; i++) {
          const currentFile = files[i]!;
          setUploadingFileName(currentFile.name);
          setUploadingFileIndex(i);

          await uploadMediaFile(
            rootPath,
            currentFile.name,
            currentFile,
            folderParam,
            (percent) => {
              const overallPercent = Math.round(((i + percent / 100) / files.length) * 100);
              setUploadPercent(overallPercent);
            }
          );

          if (parsedTags.length > 0) {
            const relPath = folderParam
              ? `refvault_media/${folderParam}/${currentFile.name}`
              : `refvault_media/${currentFile.name}`;
            try {
              await updateMediaTags({
                rootPath,
                mediaRelativePath: relPath,
                tags: parsedTags,
              });
            } catch {
              // Ignore tag update errors if indexing was in progress
            }
          }
        }

        setImportStep("done");
        setUploadPercent(100);
        setTimeout(() => {
          onImportSuccess();
        }, 1200);
      } catch (err) {
        setImportStep("idle");
        setIsImporting(false);
        setErrorMessage(err instanceof ApiError ? err.message : "Failed to upload media asset.");
      }
      return;
    }

    if (!title.trim()) {
      setErrorMessage("Title is required.");
      return;
    }

    setIsImporting(true);
    setErrorMessage(null);
    setUploadPercent(0);

    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    try {
      setImportStep("creating_folders");
      const placeholder = await createVideoPlaceholder({
        rootPath,
        title,
        artist,
        tags,
        notes,
        rating,
      });

      const hasCustomFields = Object.keys(structuredFields).some((k) => {
        const val = structuredFields[k];
        return Array.isArray(val) ? val.length > 0 : !!val;
      });

      if (hasCustomFields) {
        const fullMetadata: JsonObject = {
          tags,
        };
        if (notes) fullMetadata.notes = notes;
        if (artist) fullMetadata.artist = artist;
        if (rating) fullMetadata.rating = rating;

        configuredVideoFields.forEach((field) => {
          const val = structuredFields[field.name];
          if (field.isMulti) {
            const arr = Array.isArray(val) ? val : [];
            if (arr.length > 0) {
              fullMetadata[field.name] = arr;
            }
          } else {
            const str = typeof val === "string" ? val : "";
            if (str) {
              fullMetadata[field.name] = str;
            }
          }
        });

        await putVideoMetadata({
          rootPath,
          videoRelativePath: placeholder.videoRelativePath,
          metadata: fullMetadata,
        });
      }

      setImportStep("uploading_video");
      await uploadVideo(
        rootPath,
        placeholder.videoRelativePath,
        files[0]!,
        (percent) => {
          setUploadPercent(percent);
        }
      );

      setImportStep("done");
      setUploadPercent(100);
      setTimeout(() => {
        onImportSuccess();
      }, 1200);
    } catch (err) {
      setImportStep("idle");
      setIsImporting(false);
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to import video.");
    }
  };

  const formattedFileSize = useMemo(() => {
    if (files.length === 0) return "";
    const size = files[0]!.size;
    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }, [files]);

  const isImageOrGif = useMemo(() => {
    if (files.length === 0) return false;
    const ext = files[0]!.name.substring(files[0]!.name.lastIndexOf(".")).toLowerCase();
    return [".gif", ".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".svg"].includes(ext);
  }, [files]);

  return (
    <div className="flex flex-col gap-5 max-w-5xl mx-auto w-full relative p-4">
      {/* Header bar */}
      <div className="flex flex-col gap-4 p-4 sm:p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-[var(--shadow-md)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] animate-pulse shrink-0 shadow-[var(--shadow-glow-sm)]" />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[var(--accent)] font-bold">
              Add Reference
            </p>
            <p className="font-mono text-xs text-[var(--text-secondary)] mt-0.5">
              {importType === "video"
                ? "Import video reference into library"
                : importType === "media"
                ? "Import media asset directly into folders"
                : "Import public Pinterest image boards by URL"}
            </p>
          </div>
        </div>

        {/* Type Toggle */}
        <div className="flex bg-[var(--surface-2)] p-1 rounded-xl border border-[var(--border-default)]">
          <Button
            type="button"
            variant={importType === "video" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setImportType("video");
              setErrorMessage(null);
            }}
            className="font-mono text-xs"
          >
            Video Reference
          </Button>
          <Button
            type="button"
            variant={importType === "media" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setImportType("media");
              setErrorMessage(null);
            }}
            className="font-mono text-xs"
          >
            Media Asset
          </Button>
          <Button
            type="button"
            variant={importType === "pinterest" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setImportType("pinterest");
              setErrorMessage(null);
            }}
            className="font-mono text-xs"
          >
            Pinterest Board
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div className="rv-error-banner text-xs font-mono">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {importType === "pinterest" ? (
        <PinterestImportTab rootPath={rootPath} onImportSuccess={onImportSuccess} />
      ) : (
      /* Main Form */
      <form onSubmit={handleSubmit} className="grid gap-5 md:grid-cols-[1fr_0.9fr]">
        {/* Left Side: Drag & Drop Zone */}
        <div className="flex flex-col gap-2.5">
          <label className="font-mono text-xs uppercase tracking-wider text-[var(--text-tertiary)]">
            {importType === "video" ? "Reference Video File" : "Media Asset Files"}
          </label>
          <input
            id="video-file-picker"
            type="file"
            ref={fileInputRef}
            onChange={handleFileInputChange}
            accept={importType === "video" ? "video/*" : "image/*,video/*,.gif"}
            className="hidden"
            multiple={importType === "media"}
            disabled={isImporting}
          />
          <div
            onDragOver={onDragOverHandler}
            onDragLeave={onDragLeaveHandler}
            onDrop={onDropHandler}
            onClick={files.length === 0 && !isImporting ? handleAreaClick : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[360px] rounded-2xl border-2 transition-all duration-200 backdrop-blur-xl ${
              files.length > 0 
                ? "border-[var(--border-default)] bg-[var(--surface-1)]" 
                : "border-dashed border-[var(--border-default)] bg-[var(--surface-1)] hover:border-[var(--accent)] hover:bg-[var(--accent-muted)] hover:shadow-[var(--shadow-glow-sm)] cursor-pointer"
            } ${isDragOver ? "border-[var(--accent)] bg-[var(--accent-muted)] scale-[0.99] shadow-[var(--shadow-glow-md)]" : ""}`}
          >
            {files.length > 0 ? (
              <div className="w-full h-full flex flex-col p-4 gap-3">
                {files.length === 1 ? (
                  <>
                    {videoPreviewUrl ? (
                      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-[var(--border-default)] flex items-center justify-center">
                        {isImageOrGif ? (
                          <img
                            src={videoPreviewUrl}
                            alt="Preview"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <video
                            src={videoPreviewUrl}
                            controls
                            className="w-full h-full object-contain"
                          />
                        )}
                        <button
                          type="button"
                          onClick={handleClearVideo}
                          disabled={isImporting}
                          className="absolute top-2.5 right-2.5 rounded-full bg-black/75 hover:bg-black p-1.5 text-white/70 hover:text-white transition cursor-pointer"
                          title="Remove preview"
                          aria-label="Remove preview"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="aspect-video w-full flex items-center justify-center bg-black/40 rounded-xl">
                        <span className="font-mono text-xs text-[var(--text-ghost)]">Loading preview…</span>
                      </div>
                    )}
                    <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-2.5">
                      <p className="truncate font-semibold text-[var(--text-primary)] text-sm">{files[0]!.name}</p>
                      <div className="flex justify-between font-mono text-xs text-[var(--text-tertiary)]">
                        <span>{formattedFileSize}</span>
                        <span>{files[0]!.type || "file"}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col flex-1 w-full min-h-[250px] max-h-[400px]">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 mb-3">
                      <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">
                        Selected Files ({files.length})
                      </span>
                      <div className="flex items-center gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={handleAreaClick} disabled={isImporting}>
                          <Plus className="w-3.5 h-3.5 mr-1" /> Add
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={handleClearVideo} disabled={isImporting} className="text-rose-400">
                          Clear
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 overflow-y-auto pr-1 flex-1">
                      {files.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] px-3 py-2 text-xs font-mono text-[var(--text-primary)]"
                        >
                          <span className="truncate flex-1 mr-2">{f.name}</span>
                          <button
                            type="button"
                            disabled={isImporting}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveFileAtIndex(idx);
                            }}
                            className="text-[var(--text-tertiary)] hover:text-rose-400 p-1 cursor-pointer"
                            aria-label={`Remove ${f.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 p-8 text-center pointer-events-none">
                <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Drag and drop reference files here
                  </p>
                  <p className="text-xs text-[var(--text-tertiary)] font-mono">
                    or click to browse local files
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Metadata Form for Video References OR Destination & Details for Media Assets */}
        {importType === "video" ? (
          <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-[var(--shadow-md)] flex flex-col gap-4">
            <div className="space-y-0.5">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-bold">
                Metadata Details
              </h3>
              <p className="text-xs text-[var(--text-tertiary)]">
                Workspace folders and details are organized automatically.
              </p>
            </div>

            <div className="space-y-3.5 flex-1">
              <div className="space-y-1">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Title <span className="text-[var(--accent)]">*</span>
                </label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Reference title…"
                  disabled={isImporting}
                />
              </div>

              <div className="space-y-1">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Artist / Studio
                </label>
                <Input
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Creator / Studio…"
                  disabled={isImporting}
                />
              </div>

              <div className="space-y-1">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Rating
                </label>
                <StarRating
                  value={rating}
                  onChange={(r) => setRating(r)}
                  readOnly={isImporting}
                />
              </div>

              {/* Custom Structured Fields */}
              {configuredVideoFields.map((field) => (
                <div key={field.name} className="space-y-1">
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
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
                              const next = isSelected
                                ? current.filter((c) => c !== val)
                                : [...current, val];
                              setStructuredFields({ ...structuredFields, [field.name]: next });
                            }}
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-mono transition cursor-pointer ${
                              isSelected
                                ? "border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)] font-bold"
                                : "border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                      className="rv-input cursor-pointer"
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
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Tags (comma separated)
                </label>
                <Input
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="cinematic, lighting, animation…"
                  disabled={isImporting}
                />
              </div>

              <div className="space-y-1">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Notes
                </label>
                <Textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observations and details…"
                  disabled={isImporting}
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={files.length === 0 || !title.trim() || isImporting}
              className="w-full justify-center py-2.5 text-sm font-bold flex items-center gap-2"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading ({uploadPercent}%)…</span>
                </>
              ) : (
                "Import Reference"
              )}
            </Button>
          </div>
        ) : (
          /* Media Asset Destination & Options Panel */
          <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-[var(--shadow-md)] flex flex-col gap-4">
            <div className="space-y-0.5">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-bold flex items-center gap-1.5">
                <Folder className="w-3.5 h-3.5" /> Destination & Details
              </h3>
              <p className="text-xs text-[var(--text-tertiary)]">
                Select or create the folder where media assets will be organized.
              </p>
            </div>

            <div className="space-y-4 flex-1">
              {/* Folder Selector Mode Switcher */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] flex items-center gap-1">
                    Target Media Folder
                  </label>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => setIsCustomFolder((prev) => !prev)}
                    className="font-mono text-[11px] text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {isCustomFolder ? (
                      <>
                        <Folder className="w-3 h-3" /> Select Existing Folder
                      </>
                    ) : (
                      <>
                        <FolderPlus className="w-3 h-3" /> + New / Custom Folder
                      </>
                    )}
                  </button>
                </div>

                {isCustomFolder ? (
                  <div className="space-y-1.5">
                    <div className="relative flex items-center">
                      <FolderPlus className="w-4 h-4 text-[var(--accent)] absolute left-3 pointer-events-none" />
                      <Input
                        value={customFolderName}
                        onChange={(e) => setCustomFolderName(e.target.value)}
                        placeholder="e.g. concept_art/weapons or characters"
                        disabled={isImporting}
                        className="pl-9 text-xs font-mono"
                      />
                    </div>
                    <p className="text-[10px] text-[var(--text-tertiary)] font-mono">
                      Enter a folder name or nested path. New folders will be created automatically.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <select
                        value={selectedFolder}
                        onChange={(e) => setSelectedFolder(e.target.value)}
                        disabled={isImporting || isLoadingFolders}
                        className="rv-input w-full text-xs font-mono cursor-pointer py-2 pl-3 pr-8 appearance-none bg-[var(--surface-2)]"
                      >
                        <option value="">📁 / (Root Media Folder - refvault_media)</option>
                        {flattenedFolders.map((f) => (
                          <option key={f.path} value={f.path}>
                            {"\u00A0\u00A0".repeat(f.depth)}📁 {f.name} ({f.path})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Optional Subfolder under selected folder */}
                    <div className="flex items-center gap-2 pt-1">
                      <CornerDownRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0 ml-1" />
                      <Input
                        value={newSubfolderName}
                        onChange={(e) => setNewSubfolderName(e.target.value)}
                        placeholder="Optional new subfolder (e.g. batch_01)"
                        disabled={isImporting}
                        className="text-xs font-mono flex-1 h-8"
                      />
                    </div>
                  </div>
                )}

                {/* Target Destination Preview Pill */}
                <div className="mt-2 flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs font-mono">
                  <FolderOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <div className="min-w-0 flex-1 truncate">
                    <span className="text-[var(--text-tertiary)] text-[10px] uppercase tracking-wider block">DESTINATION PATH:</span>
                    <span className="text-[var(--text-primary)] font-semibold truncate block">
                      refvault_media/{effectiveTargetFolder ? effectiveTargetFolder : "(root)"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Optional Tags for Media Files */}
              <div className="space-y-1 pt-1">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Tags (comma separated, optional)
                </label>
                <Input
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="concept, environment, moodboard…"
                  disabled={isImporting}
                  className="text-xs"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={files.length === 0 || isImporting}
              className="w-full justify-center py-2.5 text-sm font-bold flex items-center gap-2"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading Media ({uploadPercent}%)…</span>
                </>
              ) : (
                `Upload Media Files (${files.length})`
              )}
            </Button>
          </div>
        )}
      </form>
      )}

      {/* ── Import Progress Modal Overlay ────────────────────────────────── */}
      {isImporting && (
        <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 bg-black/80 backdrop-blur-[var(--glass-blur-md)] animate-[rv-fade-in_0.2s_ease-out_both]">
          <div className="w-full max-w-md p-6 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-4)] shadow-[var(--shadow-2xl)] flex flex-col gap-5 animate-[rv-scale-in_0.2s_var(--ease-spring)]">
            <div className="flex items-center gap-3.5">
              <div className={`p-3 rounded-xl border transition-all ${
                importStep === "done"
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                  : "bg-[var(--accent-muted)] border-[var(--accent-border)] text-[var(--accent)]"
              }`}>
                {importStep === "done" ? (
                  <CheckCircle className="w-6 h-6 text-emerald-400 animate-in zoom-in-75" />
                ) : (
                  <Loader2 className="w-6 h-6 animate-spin" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {importStep === "done"
                    ? "🎉 Successfully Added!"
                    : importType === "video"
                    ? `Importing "${title}"`
                    : `Uploading ${files.length > 1 ? `File ${uploadingFileIndex + 1}/${files.length}` : files[0]?.name}`}
                </h3>
                <p className="text-xs font-mono text-[var(--text-secondary)] truncate mt-0.5">
                  {importStep === "creating_folders" && "Setting up folders…"}
                  {importStep === "uploading_video" && (uploadingFileName ? `Uploading ${uploadingFileName}` : `Uploading video (${uploadPercent}%)…`)}
                  {importStep === "done" && (
                    importType === "video"
                      ? `Video "${title}" added to your library!`
                      : effectiveTargetFolder
                      ? `Media files added to refvault_media/${effectiveTargetFolder}!`
                      : "Media files added to your media library!"
                  )}
                </p>
              </div>
            </div>

            {/* Progress Track */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--text-secondary)]">
                  {importStep === "creating_folders" ? "Preparing…" : importStep === "done" ? "Added to Library ✓" : "Uploading"}
                </span>
                <span className={`font-bold text-sm ${importStep === "done" ? "text-emerald-400" : "text-[var(--accent)]"}`}>
                  {uploadPercent}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[var(--surface-2)] overflow-hidden p-0.5 border border-[var(--border-default)]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    importStep === "done"
                      ? "bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.8)]"
                      : "bg-[var(--accent)] shadow-[var(--shadow-glow-sm)]"
                  }`}
                  style={{ width: `${Math.max(uploadPercent, importStep === "creating_folders" ? 12 : 5)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
