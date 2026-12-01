import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getProjects,
  createProject,
  scanLibrary,
  scanMedia,
  getMediaFolders,
  getVideoDetail,
  putVideoMetadata,
  putClipMetadata,
  deleteClip,
  deleteVideo,
  getLibraryConfig,
  putLibraryConfig,
  getLibraryStats,
  fetchSystemConfig,
  updateSystemConfig,
  fetchDriveStatus,
  scanDrives,
} from "./api";
import type {
  PutVideoMetadataRequest,
  PutClipMetadataRequest,
  DeleteClipRequest,
  DeleteVideoRequest,
  PutLibraryConfigRequest,
  AppSystemConfig,
} from "@reference-vault/shared";

// ─── Query Key Generators ───────────────────────────────────────────────────

export const queryKeys = {
  projects: ["projects"] as const,
  systemConfig: ["system-config"] as const,
  library: (rootPath: string | null) => ["library", rootPath] as const,
  media: (rootPath: string | null) => ["media", rootPath] as const,
  folders: (rootPath: string | null) => ["folders", rootPath] as const,
  videoDetail: (rootPath: string | null, videoPath: string | null) =>
    ["video", rootPath, videoPath] as const,
  config: (rootPath: string | null) => ["config", rootPath] as const,
  stats: (rootPath: string | null) => ["stats", rootPath] as const,
  driveStatus: ["drive-status"] as const,
};

// ─── Queries ────────────────────────────────────────────────────────────────

export function useProjects() {
  return useQuery({
    queryKey: queryKeys.projects,
    queryFn: getProjects,
  });
}

export function useScanLibrary(rootPath: string | null) {
  return useQuery({
    queryKey: queryKeys.library(rootPath),
    queryFn: () => scanLibrary(rootPath!),
    enabled: !!rootPath,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useScanMedia(rootPath: string | null) {
  return useQuery({
    queryKey: queryKeys.media(rootPath),
    queryFn: () => scanMedia(rootPath!),
    enabled: !!rootPath,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useMediaFolders(rootPath: string | null) {
  return useQuery({
    queryKey: queryKeys.folders(rootPath),
    queryFn: () => getMediaFolders(rootPath!),
    enabled: !!rootPath,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useVideoDetail(rootPath: string | null, videoPath: string | null) {
  return useQuery({
    queryKey: queryKeys.videoDetail(rootPath, videoPath),
    queryFn: () => getVideoDetail({ rootPath: rootPath!, videoRelativePath: videoPath! }),
    enabled: !!rootPath && !!videoPath,
  });
}

export function useLibraryConfig(rootPath: string | null) {
  return useQuery({
    queryKey: queryKeys.config(rootPath),
    // A failed load must surface as an error (not an empty config), so callers
    // can refuse to save a config built on top of a config that never loaded.
    queryFn: async () => {
      const res = await getLibraryConfig({ rootPath: rootPath! });
      return res.config;
    },
    retry: 1,
    enabled: !!rootPath,
  });
}

export function useLibraryStats(rootPath: string | null) {
  return useQuery({
    queryKey: queryKeys.stats(rootPath),
    queryFn: () => getLibraryStats(rootPath!),
    enabled: !!rootPath,
  });
}

// ─── Mutations ──────────────────────────────────────────────────────────────

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createProject(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

export function useUpdateVideoMetadata(rootPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: PutVideoMetadataRequest) => putVideoMetadata(req),
    onSuccess: (_: unknown, variables: PutVideoMetadataRequest) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.videoDetail(rootPath, variables.videoRelativePath),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.library(rootPath),
      });
    },
  });
}

export function useUpdateClipMetadata(rootPath: string | null, videoPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: PutClipMetadataRequest) => putClipMetadata(req),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.videoDetail(rootPath, videoPath),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.library(rootPath),
      });
    },
  });
}

export function useDeleteClip(rootPath: string | null, videoPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: DeleteClipRequest) => deleteClip(req),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.videoDetail(rootPath, videoPath),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.library(rootPath),
      });
    },
  });
}

export function useDeleteVideo(rootPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: DeleteVideoRequest) => deleteVideo(req),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.library(rootPath),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.media(rootPath),
      });
    },
  });
}

export function useUpdateLibraryConfig(rootPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: PutLibraryConfigRequest) => putLibraryConfig(req),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.config(rootPath),
      });
    },
  });
}

export function useSystemConfig() {
  return useQuery({
    queryKey: queryKeys.systemConfig,
    queryFn: fetchSystemConfig,
  });
}

export function useUpdateSystemConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cfg: Partial<AppSystemConfig>) => updateSystemConfig(cfg),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

export function useDriveStatus() {
  return useQuery({
    queryKey: queryKeys.driveStatus,
    queryFn: fetchDriveStatus,
    refetchInterval: 3000,
    staleTime: 1000 * 2,
  });
}

export function useScanDrivesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: scanDrives,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.driveStatus });
    },
  });
}
