import type {
  ApiErrorResponse,
  GetVideoDetailRequest,
  GetVideoDetailResponse,
  ScanLibraryResponse,
  ScanMediaResponse,
  ValidateLibraryRootResponse,
  PutClipMetadataRequest,
  PutClipMetadataResponse,
  PutVideoMetadataRequest,
  PutVideoMetadataResponse,
  SaveSplitPlanRequest,
  SaveSplitPlanResponse,
  DeleteClipRequest,
  DeleteClipResponse,
  CreateVideoPlaceholderRequest,
  CreateVideoPlaceholderResponse,
  DeleteVideoRequest,
  DeleteVideoResponse,
  DeleteMediaRequest,
  DeleteMediaResponse,
  CaptureFrameRequest,
  CaptureFrameResponse,
  InitLibraryRequest,
  InitLibraryResponse,
  GetLibraryConfigRequest,
  GetLibraryConfigResponse,
  PutLibraryConfigRequest,
  PutLibraryConfigResponse,
  CategorizeMediaRequest,
  CategorizeMediaResponse,
  UpdateMediaTagsRequest,
  UpdateMediaTagsResponse,
  GetProjectsResponse,
  CreateProjectResponse,
  RenameProjectRequest,
  RenameProjectResponse,
  ProjectInfo,
  GetLibraryStatsRequest,
  GetLibraryStatsResponse,
  GetBoardsResponse,
  GetBoardResponse,
  SaveBoardRequest,
  SaveBoardResponse,
  DeleteBoardRequest,
  DeleteBoardResponse,
  CanvasBoard,
  CensorStatusResponse,
  CensorImageRequest,
  CensorImageResponse,
  GenerateShowcaseRequest,
  GenerateShowcaseResponse,
  BatchCensorRequest,
  BatchCensorResponse,
  PurgeCensoredMediaRequest,
  PurgeCensoredMediaResponse,
  CensorVideoRequest,
  CensorVideoResponse,
  CensorVideoProgress,
  SampleVideoCensorRequest,
  SampleVideoCensorResponse,
  SortMediaByAspectsRequest,
  SortMediaByAspectsResponse,
  RebuildSidecarsRequest,
  RebuildSidecarsResponse,
  MediaFolderNode,
  GetMediaFoldersResponse,
  GetFolderMetaResponse,
  UpdateFolderMetaRequest,
  UpdateFolderMetaResponse,
  FolderMetadata,
  FolderSource,
  CreateMediaFolderRequest,
  CreateMediaFolderResponse,
  RenameMediaFolderRequest,
  RenameMediaFolderResponse,
  MoveMediaFolderRequest,
  MoveMediaFolderResponse,
  DeleteMediaFolderRequest,
  DeleteMediaFolderResponse,
  BatchMoveMediaRequest,
  BatchMoveMediaResponse,
  MoveMediaToProjectRequest,
  MoveMediaToProjectResponse,
  BatchDeleteMediaRequest,
  BatchDeleteMediaResponse,
  CleanOrphansRequest,
  CleanOrphansResponse,
  PinterestPreviewRequest,
  PinterestPreviewResponse,
  PinterestImportRequest,
  PinterestImportResponse,
  PinterestImportProgress,
  CancelPinterestImportRequest,
  BlenderSendRequest,
  BlenderSendResponse,
  BlenderStatusResponse,
  ImportMediaFromUrlRequest,
  ImportMediaFromUrlResponse,
} from "@reference-vault/shared";

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function validateLibraryRoot(
  rootPath: string,
): Promise<ValidateLibraryRootResponse> {
  const response = await fetch("/api/library/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library folder could not be validated.");
  }

  return payload as ValidateLibraryRootResponse;
}

export async function scanLibrary(
  rootPath: string,
  signalOrOptions?: AbortSignal | { page?: number; pageSize?: number; query?: string; sortBy?: string; force?: boolean; signal?: AbortSignal }
): Promise<ScanLibraryResponse> {
  let signal: AbortSignal | undefined;
  let body: Record<string, any> = { rootPath };

  if (signalOrOptions instanceof AbortSignal) {
    signal = signalOrOptions;
  } else if (signalOrOptions && typeof signalOrOptions === "object") {
    signal = signalOrOptions.signal;
    if (signalOrOptions.page !== undefined) body.page = signalOrOptions.page;
    if (signalOrOptions.pageSize !== undefined) body.pageSize = signalOrOptions.pageSize;
    if (signalOrOptions.query !== undefined) body.query = signalOrOptions.query;
    if (signalOrOptions.sortBy !== undefined) body.sortBy = signalOrOptions.sortBy;
    if (signalOrOptions.force !== undefined) body.force = signalOrOptions.force;
  }

  const response = await fetch("/api/library/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library could not be scanned.");
  }

  return payload as ScanLibraryResponse;
}

export async function getVideoDetail(
  request: GetVideoDetailRequest,
): Promise<GetVideoDetailResponse> {
  const response = await fetch("/api/videos/detail", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video details could not be loaded.");
  }

  return payload as GetVideoDetailResponse;
}

export async function putClipMetadata(
  request: PutClipMetadataRequest,
): Promise<PutClipMetadataResponse> {
  const response = await fetch("/api/clips/metadata", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The clip metadata could not be saved.");
  }

  return payload as PutClipMetadataResponse;
}

export async function putVideoMetadata(
  request: PutVideoMetadataRequest,
): Promise<PutVideoMetadataResponse> {
  const response = await fetch("/api/videos/metadata", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video metadata could not be saved.");
  }

  return payload as PutVideoMetadataResponse;
}

export async function saveSplitPlan(
  request: SaveSplitPlanRequest,
): Promise<SaveSplitPlanResponse> {
  const response = await fetch("/api/videos/split-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The split plan could not be saved.");
  }

  return payload as SaveSplitPlanResponse;
}

export async function scanMedia(
  rootPath: string,
  signalOrOptions?: AbortSignal | { force?: boolean; signal?: AbortSignal }
): Promise<ScanMediaResponse> {
  let signal: AbortSignal | undefined;
  let body: Record<string, any> = { rootPath };

  if (signalOrOptions instanceof AbortSignal) {
    signal = signalOrOptions;
  } else if (signalOrOptions && typeof signalOrOptions === "object") {
    signal = signalOrOptions.signal;
    if (signalOrOptions.force !== undefined) body.force = signalOrOptions.force;
  }

  const response = await fetch("/api/media/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media folder could not be scanned.");
  }

  return payload as ScanMediaResponse;
}

export async function deleteClip(
  request: DeleteClipRequest,
): Promise<DeleteClipResponse> {
  const response = await fetch("/api/clips/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The clip could not be deleted.");
  }

  return payload as DeleteClipResponse;
}

export async function createVideoPlaceholder(
  request: CreateVideoPlaceholderRequest,
): Promise<CreateVideoPlaceholderResponse> {
  const response = await fetch("/api/videos/create-placeholder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video folder could not be created.");
  }

  return payload as CreateVideoPlaceholderResponse;
}

export function uploadVideo(
  rootPath: string,
  videoRelativePath: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ success: boolean }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/api/videos/upload?rootPath=${encodeURIComponent(
      rootPath,
    )}&videoRelativePath=${encodeURIComponent(videoRelativePath)}`;

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          resolve(response);
        } catch {
          resolve({ success: true });
        }
      } else {
        let errorMessage = "The video file could not be uploaded.";
        try {
          const error = JSON.parse(xhr.responseText) as ApiErrorResponse;
          errorMessage = error.message || errorMessage;
        } catch {
          // Keep default
        }
        reject(new ApiError(errorMessage));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("A network error occurred during the upload."));
    };

    xhr.send(file);
  });
}

export async function deleteVideo(
  request: DeleteVideoRequest,
): Promise<DeleteVideoResponse> {
  const response = await fetch("/api/videos/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video folder could not be deleted.");
  }

  return payload as DeleteVideoResponse;
}

export async function deleteMedia(
  request: DeleteMediaRequest,
): Promise<DeleteMediaResponse> {
  const response = await fetch("/api/media/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media asset could not be deleted.");
  }

  return payload as DeleteMediaResponse;
}

export async function categorizeMedia(
  request: CategorizeMediaRequest,
): Promise<CategorizeMediaResponse> {
  const response = await fetch("/api/media/categorize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media asset could not be categorized.");
  }

  return payload as CategorizeMediaResponse;
}

export async function updateMediaTags(
  request: UpdateMediaTagsRequest,
): Promise<UpdateMediaTagsResponse> {
  const response = await fetch("/api/media/tags", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to update media tags.");
  }

  return payload as UpdateMediaTagsResponse;
}

export function uploadMediaFile(
  rootPath: string,
  fileName: string,
  file: File,
  folderOrProgress?: string | ((percent: number) => void),
  maybeProgress?: (percent: number) => void,
): Promise<{ success: boolean }> {
  let folder: string | undefined;
  let onProgress: ((percent: number) => void) | undefined;

  if (typeof folderOrProgress === "function") {
    onProgress = folderOrProgress;
  } else if (typeof folderOrProgress === "string") {
    folder = folderOrProgress;
    onProgress = maybeProgress;
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let url = `/api/media/upload?rootPath=${encodeURIComponent(
      rootPath,
    )}&fileName=${encodeURIComponent(fileName)}`;
    if (folder && folder.trim()) {
      url += `&folder=${encodeURIComponent(folder.trim())}`;
    }

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          resolve(response);
        } catch {
          resolve({ success: true });
        }
      } else {
        let errorMessage = "The media file could not be uploaded.";
        try {
          const error = JSON.parse(xhr.responseText) as ApiErrorResponse;
          errorMessage = error.message || errorMessage;
        } catch {
          // Keep default
        }
        reject(new ApiError(errorMessage));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("A network error occurred during the upload."));
    };

    xhr.send(file);
  });
}

export async function importMediaFromUrl(
  request: ImportMediaFromUrlRequest,
): Promise<ImportMediaFromUrlResponse> {
  const response = await fetch("/api/media/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to import media from URL.");
  }

  return payload as ImportMediaFromUrlResponse;
}

export async function captureFrame(
  request: CaptureFrameRequest,
): Promise<CaptureFrameResponse> {
  const response = await fetch("/api/videos/capture-frame", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The frame could not be captured.");
  }

  return payload as CaptureFrameResponse;
}

export async function initLibrary(
  request: InitLibraryRequest,
): Promise<InitLibraryResponse> {
  const response = await fetch("/api/library/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library workspace could not be created.");
  }

  return payload as InitLibraryResponse;
}

export async function getLibraryConfig(
  request: GetLibraryConfigRequest,
): Promise<GetLibraryConfigResponse> {
  const response = await fetch("/api/library/config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library configuration could not be loaded.");
  }

  return payload as GetLibraryConfigResponse;
}

export async function putLibraryConfig(
  request: PutLibraryConfigRequest,
): Promise<PutLibraryConfigResponse> {
  const response = await fetch("/api/library/config", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library configuration could not be saved.");
  }

  return payload as PutLibraryConfigResponse;
}

export async function getProjects(): Promise<GetProjectsResponse> {
  const response = await fetch("/api/projects");
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load project folders.");
  }

  return payload as GetProjectsResponse;
}

export async function createProject(name: string): Promise<CreateProjectResponse> {
  const response = await fetch("/api/projects/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to create new project.");
  }

  return payload as CreateProjectResponse;
}

export async function renameProject(
  request: RenameProjectRequest
): Promise<RenameProjectResponse> {
  const response = await fetch("/api/projects/rename", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to rename project.");
  }

  return payload as RenameProjectResponse;
}

export async function getLibraryStats(
  rootPath: string,
): Promise<GetLibraryStatsResponse> {
  const response = await fetch("/api/library/stats", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath } as GetLibraryStatsRequest),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library statistics could not be loaded.");
  }

  return payload as GetLibraryStatsResponse;
}

export async function regenerateThumbnails(
  rootPath: string,
  videoRelativePath?: string
): Promise<{ success: boolean; count: number }> {
  const response = await fetch("/api/videos/regenerate-thumbnails", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, videoRelativePath }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to regenerate thumbnails.");
  }

  return payload as { success: boolean; count: number };
}

// ─── Canvas / Board API Methods ───────────────────────────────────────────────

export async function fetchBoards(rootPath: string): Promise<GetBoardsResponse> {
  const response = await fetch(`/api/boards?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas boards.");
  }
  return payload as GetBoardsResponse;
}

export async function fetchBoard(rootPath: string, boardId: string): Promise<GetBoardResponse> {
  const response = await fetch(`/api/boards/${encodeURIComponent(boardId)}?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas board.");
  }
  return payload as GetBoardResponse;
}

export async function saveBoard(rootPath: string, board: CanvasBoard): Promise<SaveBoardResponse> {
  const response = await fetch("/api/boards/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, board } as SaveBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to save canvas board.");
  }
  return payload as SaveBoardResponse;
}

export async function deleteBoard(rootPath: string, boardId: string): Promise<DeleteBoardResponse> {
  const response = await fetch("/api/boards/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, boardId } as DeleteBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete canvas board.");
  }
  return payload as DeleteBoardResponse;
}

// ─── EraX NSFW Censor API Functions ──────────────────────────────────────────

export async function fetchCensorStatus(): Promise<CensorStatusResponse> {
  const response = await fetch("/api/censor/status");
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to query censor status.");
  }
  return payload as CensorStatusResponse;
}

export async function applyCensor(request: CensorImageRequest): Promise<CensorImageResponse> {
  const response = await fetch("/api/censor/apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Censoring operation failed.");
  }
  return payload as CensorImageResponse;
}

export async function generateCensorShowcase(
  request: GenerateShowcaseRequest
): Promise<GenerateShowcaseResponse> {
  const response = await fetch("/api/censor/showcase", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Showcase generation failed.");
  }
  return payload as GenerateShowcaseResponse;
}

export async function batchCensorMedia(
  request: BatchCensorRequest
): Promise<BatchCensorResponse> {
  const response = await fetch("/api/censor/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Batch censoring failed.");
  }
  return payload as BatchCensorResponse;
}

export async function purgeCensoredMedia(
  request: PurgeCensoredMediaRequest
): Promise<PurgeCensoredMediaResponse> {
  const response = await fetch("/api/censor/purge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Purge censored copies failed.");
  }
  return payload as PurgeCensoredMediaResponse;
}

export async function fetchCensorVideoProgress(
  jobId: string
): Promise<CensorVideoProgress> {
  const response = await fetch(`/api/censor/video/progress?jobId=${encodeURIComponent(jobId)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to query video censor progress.");
  }
  return payload as CensorVideoProgress;
}

export async function censorVideo(
  request: CensorVideoRequest,
  onProgress?: (progress: CensorVideoProgress) => void
): Promise<CensorVideoResponse> {
  const jobId = request.jobId || `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const reqWithJob: CensorVideoRequest = {
    ...request,
    jobId,
  };

  let pollInterval: any = null;
  if (onProgress) {
    pollInterval = setInterval(async () => {
      try {
        const prog = await fetchCensorVideoProgress(jobId);
        if (prog && onProgress) {
          onProgress(prog);
        }
      } catch {
        // Ignore background polling errors
      }
    }, 250);
  }

  try {
    const response = await fetch("/api/censor/video", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(reqWithJob),
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const error = payload as ApiErrorResponse;
      throw new ApiError(error.message || "Video censoring failed.");
    }

    const res = payload as CensorVideoResponse;
    if (onProgress) {
      onProgress({
        jobId,
        status: "completed",
        phase: "done",
        currentFrame: res.totalFrames || 0,
        totalFrames: res.totalFrames || 0,
        percent: 100,
        detectionsCount: res.detectionsCount || 0,
        fps: 0,
        elapsedSec: (res.elapsedMs || 0) / 1000,
        etaSec: 0,
      });
    }

    return res;
  } finally {
    if (pollInterval) {
      clearInterval(pollInterval);
    }
  }
}

export async function sampleVideoCensor(
  request: SampleVideoCensorRequest
): Promise<SampleVideoCensorResponse> {
  const response = await fetch("/api/censor/video/sample", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to sample video censor frames.");
  }
  return payload as SampleVideoCensorResponse;
}

export async function sortMediaByAspects(
  request: SortMediaByAspectsRequest
): Promise<SortMediaByAspectsResponse> {
  const response = await fetch("/api/censor/sort", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to sort media by aspects.");
  }
  return payload as SortMediaByAspectsResponse;
}

export async function rebuildSidecars(
  request: RebuildSidecarsRequest
): Promise<RebuildSidecarsResponse> {
  const response = await fetch("/api/media/rebuild-sidecars", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to refresh tags and categories.");
  }
  return payload as RebuildSidecarsResponse;
}

// ─── Media Organizer & Folder Management API Methods ─────────────────────────

export async function getMediaFolders(rootPath: string): Promise<GetMediaFoldersResponse> {
  const response = await fetch(`/api/media/folders?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch media folders.");
  }
  return payload as GetMediaFoldersResponse;
}

export async function createMediaFolder(
  request: CreateMediaFolderRequest
): Promise<CreateMediaFolderResponse> {
  const response = await fetch("/api/media/folder/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to create folder.");
  }
  return payload as CreateMediaFolderResponse;
}

export async function renameMediaFolder(
  request: RenameMediaFolderRequest
): Promise<RenameMediaFolderResponse> {
  const response = await fetch("/api/media/folder/rename", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to rename folder.");
  }
  return payload as RenameMediaFolderResponse;
}

export async function moveMediaFolder(
  request: MoveMediaFolderRequest
): Promise<MoveMediaFolderResponse> {
  const response = await fetch("/api/media/folder/move", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move folder.");
  }
  return payload as MoveMediaFolderResponse;
}

export async function deleteMediaFolder(
  request: DeleteMediaFolderRequest
): Promise<DeleteMediaFolderResponse> {
  const response = await fetch("/api/media/folder/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete folder.");
  }
  return payload as DeleteMediaFolderResponse;
}

export async function getFolderMeta(
  rootPath: string,
  folderPath: string
): Promise<GetFolderMetaResponse> {
  const response = await fetch(
    `/api/media/folder/meta?rootPath=${encodeURIComponent(rootPath)}&folderPath=${encodeURIComponent(folderPath)}`
  );
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch folder metadata.");
  }
  return payload as GetFolderMetaResponse;
}

export async function updateFolderMeta(
  request: UpdateFolderMetaRequest
): Promise<UpdateFolderMetaResponse> {
  const response = await fetch("/api/media/folder/meta", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to update folder metadata.");
  }
  return payload as UpdateFolderMetaResponse;
}

export async function batchMoveMedia(
  request: BatchMoveMediaRequest
): Promise<BatchMoveMediaResponse> {
  const response = await fetch("/api/media/batch-move", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move selected media files.");
  }
  return payload as BatchMoveMediaResponse;
}

export async function moveMediaToProject(
  request: MoveMediaToProjectRequest
): Promise<MoveMediaToProjectResponse> {
  const response = await fetch("/api/media/move-to-project", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move media to project.");
  }
  return payload as MoveMediaToProjectResponse;
}

export async function batchDeleteMedia(
  request: BatchDeleteMediaRequest
): Promise<BatchDeleteMediaResponse> {
  const response = await fetch("/api/media/batch-delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete selected media files.");
  }
  return payload as BatchDeleteMediaResponse;
}

export async function cleanOrphanMedia(
  request: CleanOrphansRequest
): Promise<CleanOrphansResponse> {
  const response = await fetch("/api/media/clean-orphans", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to clean up empty folders and tags.");
  }
  return payload as CleanOrphansResponse;
}

// ─── Pinterest Import API ────────────────────────────────────────────────────

export async function previewPinterestBoard(
  url: string
): Promise<PinterestPreviewResponse> {
  const response = await fetch("/api/import/pinterest/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to preview Pinterest board.");
  }
  return payload as PinterestPreviewResponse;
}

export async function startPinterestImport(
  request: PinterestImportRequest
): Promise<PinterestImportResponse> {
  const response = await fetch("/api/import/pinterest/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to start Pinterest import.");
  }
  return payload as PinterestImportResponse;
}

export async function getPinterestImportProgress(
  jobId: string
): Promise<PinterestImportProgress> {
  const response = await fetch(`/api/import/pinterest/progress?jobId=${encodeURIComponent(jobId)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch import progress.");
  }
  return payload as PinterestImportProgress;
}

export async function cancelPinterestImport(
  jobId: string
): Promise<{ success: boolean }> {
  const response = await fetch("/api/import/pinterest/cancel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to cancel Pinterest import.");
  }
  return payload as { success: boolean };
}

// ─── Blender Bridge API Functions ───────────────────────────────────────────

export async function sendToBlender(
  request: BlenderSendRequest
): Promise<BlenderSendResponse> {
  const response = await fetch("/api/blender/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to send reference to Blender.");
  }
  return payload as BlenderSendResponse;
}

export async function fetchBlenderStatus(): Promise<BlenderStatusResponse> {
  const response = await fetch("/api/blender/status");
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to query Blender connection status.");
  }
  return payload as BlenderStatusResponse;
}

export async function clearBlenderQueue(): Promise<{ success: boolean }> {
  const response = await fetch("/api/blender/clear", {
    method: "POST",
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to clear Blender queue.");
  }
  return payload as { success: boolean };
}

export type { ProjectInfo };



