export type CanvasNodeType = "image" | "video" | "text" | "palette" | "checklist";

export interface CanvasChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface CanvasGroup {
  id: string;
  title: string;
  color?: string;
  /** Collapsed frames hide their members and show only the header bar. */
  collapsed?: boolean;
}

export interface CanvasCrop {
  /** Normalized X offset (0..1) */
  x: number;
  /** Normalized Y offset (0..1) */
  y: number;
  /** Normalized width (0..1) */
  width: number;
  /** Normalized height (0..1) */
  height: number;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  /** Relative path in the Reference Library (for media/video nodes) */
  relativePath?: string;
  /** Content for text note nodes or title for palette nodes */
  text?: string;
  /** Color swatches array (hex strings) for palette nodes */
  colors?: string[];
  /** Checklist nodes: the items (title lives in `text`) */
  items?: CanvasChecklistItem[];
  /** X position on infinite canvas */
  x: number;
  /** Y position on infinite canvas */
  y: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Original uncropped width in pixels */
  origWidth?: number;
  /** Original uncropped height in pixels */
  origHeight?: number;
  /** Rotation angle in degrees */
  rotation?: number;
  /** Optional non-destructive crop bounds (normalized 0..1) */
  crop?: CanvasCrop;
  /** Stacking order */
  zIndex: number;
  /** Font size for text notes (default: 14) */
  fontSize?: number;
  /** Bold font styling */
  bold?: boolean;
  /** Italic font styling */
  italic?: boolean;
  /** Background/accent color for text sticky note */
  color?: string;
  /** Lock position indicator */
  locked?: boolean;
  /** Optional group ID if node is grouped */
  groupId?: string;
  /** Horizontal mirror flip */
  flipH?: boolean;
  /** Vertical mirror flip */
  flipV?: boolean;
  /** Grayscale / desaturate toggle */
  grayscale?: boolean;
  /** Contrast boost percentage (e.g. 100 default, 160 for high contrast check) */
  contrast?: number;
  /** Color inversion toggle */
  invert?: boolean;
  /** Node opacity (0.1 to 1.0, default 1.0) */
  opacity?: number;
  /** Video nodes: playback speed (0.25, 0.5, 1). Default 1. */
  playbackRate?: number;
  /** Video nodes: loop in-point in seconds. */
  loopStart?: number;
  /** Video nodes: loop out-point in seconds. */
  loopEnd?: number;
  /** Video nodes: playback paused. */
  paused?: boolean;
  /** Video nodes: audio muted (default true). */
  muted?: boolean;
  /** Transient loading/downloading state */
  loading?: boolean;
}

export type CanvasEdgeStyle = "straight" | "curved";
export type CanvasEdgeHeads = "end" | "both" | "none";

/** Arrow attached to two nodes by id; re-routes as the nodes move. */
export interface CanvasEdge {
  id: string;
  /** Source node id */
  from: string;
  /** Target node id */
  to: string;
  /** Line shape (default: curved) */
  style?: CanvasEdgeStyle;
  /** Which ends get arrowheads (default: end) */
  heads?: CanvasEdgeHeads;
  /** Stroke color (default: accent) */
  color?: string;
  /** Optional text shown at the midpoint */
  label?: string;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasBoardInfo {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  nodeCount: number;
}

export interface CanvasBoard {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  viewport: CanvasViewport;
  nodes: CanvasNode[];
  groups?: CanvasGroup[];
  edges?: CanvasEdge[];
}

export interface GetBoardsRequest {
  rootPath: string;
}

export interface GetBoardsResponse {
  rootPath: string;
  boards: CanvasBoardInfo[];
}

export interface GetBoardResponse {
  board: CanvasBoard;
}

export interface SaveBoardRequest {
  rootPath: string;
  board: CanvasBoard;
}

export interface SaveBoardResponse {
  success: boolean;
  board: CanvasBoard;
}

export interface DeleteBoardRequest {
  rootPath: string;
  boardId: string;
}

export interface DeleteBoardResponse {
  success: boolean;
}

export interface RebuildSidecarsRequest {
  rootPath: string;
}

export interface RebuildSidecarsResponse {
  success: boolean;
  purgedCount: number;
  repopulatedCount: number;
  elapsedMs: number;
}
