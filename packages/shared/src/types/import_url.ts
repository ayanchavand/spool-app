export interface ImportMediaFromUrlRequest {
  rootPath: string;
  url: string;
  targetFolder?: string;
  fileName?: string;
  tags?: string[];
}

export interface ImportMediaFromUrlResponse {
  success: boolean;
  relativePath: string;
  fileName: string;
  mediaType: "image" | "gif" | "video" | string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  sourceUrl: string;
}
