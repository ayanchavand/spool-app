export interface StorageCategoryBreakdown {
  category: string;
  count: number;
  sizeBytes: number;
}

export interface ExtensionBreakdown {
  extension: string;
  count: number;
  sizeBytes: number;
}

export interface VideoStorageInfo {
  relativePath: string;
  title: string;
  sizeBytes: number;
  clipCount: number;
}

export interface GetLibraryStatsRequest {
  rootPath: string;
}

export interface GetLibraryStatsResponse {
  rootPath: string;
  totalSizeBytes: number;
  totalFileCount: number;
  totalVideoCount: number;
  totalClipCount: number;
  totalMediaCount: number;
  totalTagCount: number;
  categories: StorageCategoryBreakdown[];
  extensions: ExtensionBreakdown[];
  largestVideos: VideoStorageInfo[];
}
