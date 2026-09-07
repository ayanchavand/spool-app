export interface PinterestPinItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl?: string;
  link?: string;
  pinner?: string;
  width?: number;
  height?: number;
}

export interface PinterestPreviewRequest {
  url: string;
}

export interface PinterestPreviewResponse {
  url: string;
  boardName: string;
  boardSlug: string;
  username: string;
  authorName?: string;
  description?: string;
  coverImageUrl?: string;
  pinCount: number;
  previewPins: PinterestPinItem[];
}

export interface PinterestImportRequest {
  rootPath: string;
  url: string;
  targetFolder?: string;
  createCanvasBoard?: boolean;
  canvasBoardName?: string;
  tags?: string[];
  maxPins?: number;
  preferOriginalQuality?: boolean;
}

export interface PinterestImportResponse {
  jobId: string;
  success: boolean;
  message: string;
}

export interface PinterestImportProgress {
  jobId: string;
  status: "pending" | "fetching_pins" | "downloading" | "creating_board" | "completed" | "failed" | "cancelled";
  boardName: string;
  targetFolder: string;
  totalPins: number;
  downloadedCount: number;
  failedCount: number;
  currentPinTitle?: string;
  currentPinThumb?: string;
  createdCanvasBoardId?: string;
  error?: string;
  downloadedItems: {
    relativePath: string;
    title: string;
    thumbnailUrl?: string;
  }[];
}

export interface CancelPinterestImportRequest {
  jobId: string;
}
