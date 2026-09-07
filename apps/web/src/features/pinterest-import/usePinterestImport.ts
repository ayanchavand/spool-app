import { useState, useCallback, useEffect, useRef } from "react";
import type {
  PinterestPreviewResponse,
  PinterestImportProgress,
  PinterestImportRequest,
} from "@reference-vault/shared";
import {
  previewPinterestBoard,
  startPinterestImport,
  getPinterestImportProgress,
  cancelPinterestImport,
  ApiError,
  apiUrl,
} from "../../lib/api";

export interface UsePinterestImportOptions {
  rootPath: string;
  onImportComplete?: (progress: PinterestImportProgress) => void;
}

export function usePinterestImport({ rootPath, onImportComplete }: UsePinterestImportOptions) {
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState<PinterestPreviewResponse | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Form options
  const [targetFolder, setTargetFolder] = useState("");
  const [createCanvasBoard, setCreateCanvasBoard] = useState(true);
  const [canvasBoardName, setCanvasBoardName] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [maxPins, setMaxPins] = useState<number>(0);
  const [preferOriginalQuality, setPreferOriginalQuality] = useState(true);

  // Import execution
  const [jobId, setJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<PinterestImportProgress | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const pollingTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onImportComplete);
  onCompleteRef.current = onImportComplete;

  const handleFetchPreview = useCallback(
    async (inputUrl?: string) => {
      const urlToFetch = (inputUrl !== undefined ? inputUrl : url).trim();
      if (!urlToFetch) {
        setPreviewError("Please enter a Pinterest URL.");
        return null;
      }

      setIsLoadingPreview(true);
      setPreviewError(null);
      try {
        const res = await previewPinterestBoard(urlToFetch);
        setPreview(res);
        if (!targetFolder) {
          setTargetFolder(res.boardSlug || res.boardName.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
        }
        if (!canvasBoardName) {
          setCanvasBoardName(res.boardName);
        }
        return res;
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : "Failed to load Pinterest board preview.";
        setPreviewError(msg);
        setPreview(null);
        return null;
      } finally {
        setIsLoadingPreview(false);
      }
    },
    [url, targetFolder, canvasBoardName]
  );

  const cleanUpListeners = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (pollingTimerRef.current) {
      window.clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanUpListeners();
    };
  }, [cleanUpListeners]);

  const handleStartImport = useCallback(async () => {
    if (!rootPath) {
      setImportError("No active project or library selected.");
      return;
    }
    if (!url.trim()) {
      setImportError("Pinterest URL is required.");
      return;
    }

    setIsImporting(true);
    setImportError(null);
    setProgress(null);
    cleanUpListeners();

    try {
      const req: PinterestImportRequest = {
        rootPath,
        url: url.trim(),
        targetFolder: targetFolder.trim() || undefined,
        createCanvasBoard,
        canvasBoardName: canvasBoardName.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
        maxPins: maxPins > 0 ? maxPins : undefined,
        preferOriginalQuality,
      };

      const res = await startPinterestImport(req);
      setJobId(res.jobId);

      // Start SSE listening
      if (typeof window !== "undefined" && window.EventSource) {
        const sseUrl = apiUrl(`/api/import/pinterest/progress?jobId=${encodeURIComponent(res.jobId)}`);
        const es = new EventSource(sseUrl);
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          try {
            const data: PinterestImportProgress = JSON.parse(event.data);
            setProgress(data);

            if (data.status === "completed" || data.status === "failed" || data.status === "cancelled") {
              setIsImporting(false);
              cleanUpListeners();
              if (data.status === "completed") {
                onCompleteRef.current?.(data);
              }
              if (data.status === "failed" && data.error) {
                setImportError(data.error);
              }
            }
          } catch {
            // ignore parse error
          }
        };

        es.onerror = () => {
          // Fallback to polling if SSE fails
          cleanUpListeners();
          pollingTimerRef.current = window.setInterval(async () => {
            try {
              const pollRes = await getPinterestImportProgress(res.jobId);
              setProgress(pollRes);
              if (
                pollRes.status === "completed" ||
                pollRes.status === "failed" ||
                pollRes.status === "cancelled"
              ) {
                setIsImporting(false);
                cleanUpListeners();
                if (pollRes.status === "completed") {
                  onCompleteRef.current?.(pollRes);
                }
                if (pollRes.status === "failed" && pollRes.error) {
                  setImportError(pollRes.error);
                }
              }
            } catch {
              // ignore poll errors
            }
          }, 1000);
        };
      }
    } catch (err) {
      setIsImporting(false);
      const msg = err instanceof ApiError ? err.message : "Failed to initiate Pinterest import.";
      setImportError(msg);
    }
  }, [
    rootPath,
    url,
    targetFolder,
    createCanvasBoard,
    canvasBoardName,
    tags,
    maxPins,
    preferOriginalQuality,
    cleanUpListeners,
  ]);

  const handleCancelImport = useCallback(async () => {
    if (!jobId) return;
    try {
      await cancelPinterestImport(jobId);
      cleanUpListeners();
      setIsImporting(false);
      setProgress((prev) => (prev ? { ...prev, status: "cancelled" } : null));
    } catch {
      // ignore
    }
  }, [jobId, cleanUpListeners]);

  const handleReset = useCallback(() => {
    cleanUpListeners();
    setUrl("");
    setPreview(null);
    setPreviewError(null);
    setTargetFolder("");
    setCanvasBoardName("");
    setTags([]);
    setMaxPins(0);
    setJobId(null);
    setProgress(null);
    setIsImporting(false);
    setImportError(null);
  }, [cleanUpListeners]);

  const isCompleted = progress?.status === "completed";
  const isFailed = progress?.status === "failed";
  const isCancelled = progress?.status === "cancelled";

  return {
    url,
    setUrl,
    preview,
    isLoadingPreview,
    previewError,
    fetchPreview: handleFetchPreview,

    // Form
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

    // Job
    jobId,
    progress,
    isImporting,
    isCompleted,
    isFailed,
    isCancelled,
    importError,

    // Actions
    startImport: handleStartImport,
    cancelImport: handleCancelImport,
    reset: handleReset,
  };
}
