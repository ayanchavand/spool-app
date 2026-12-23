package models

type ValidateLibraryRootRequest struct {
	RootPath string `json:"rootPath"`
}

type ValidateLibraryRootResponse struct {
	RootPath string `json:"rootPath"`
}

type InitLibraryRequest struct {
	TargetPath string `json:"targetPath"`
}

type InitLibraryResponse struct {
	Success   bool   `json:"success"`
	VideoPath string `json:"videoPath"`
	MediaPath string `json:"mediaPath"`
}

type ScanLibraryRequest struct {
	RootPath string `json:"rootPath"`
	Page     int    `json:"page,omitempty"`
	PageSize int    `json:"pageSize,omitempty"`
	Query    string `json:"query,omitempty"`
	SortBy   string `json:"sortBy,omitempty"`
	Force    bool   `json:"force,omitempty"`
}

type ScannedClip struct {
	MediaPath    string                 `json:"mediaPath"`
	MetadataPath string                 `json:"metadataPath,omitempty"`
	Metadata     map[string]interface{} `json:"metadata,omitempty"`
}

type ScannedVideo struct {
	RelativePath      string                 `json:"relativePath"`
	MainVideoPath     string                 `json:"mainVideoPath"`
	HasMainVideo      bool                   `json:"hasMainVideo"`
	MetadataPath      string                 `json:"metadataPath,omitempty"`
	Metadata          map[string]interface{} `json:"metadata,omitempty"`
	ThumbnailPath     string                 `json:"thumbnailPath,omitempty"`
	ClipsMetadataPath string                 `json:"clipsMetadataPath,omitempty"`
	Clips             []ScannedClip          `json:"clips"`
}

type ScanLibraryResponse struct {
	RootPath   string         `json:"rootPath"`
	Videos     []ScannedVideo `json:"videos"`
	TotalCount int            `json:"totalCount,omitempty"`
	Page       int            `json:"page,omitempty"`
	PageSize   int            `json:"pageSize,omitempty"`
}

type GetVideoDetailRequest struct {
	RootPath          string `json:"rootPath"`
	VideoRelativePath string `json:"videoRelativePath"`
}

type VideoDetail struct {
	RelativePath      string                 `json:"relativePath"`
	MainVideoPath     string                 `json:"mainVideoPath"`
	HasMainVideo      bool                   `json:"hasMainVideo"`
	Metadata          map[string]interface{} `json:"metadata,omitempty"`
	ThumbnailPath     string                 `json:"thumbnailPath,omitempty"`
	ClipsMetadataPath string                 `json:"clipsMetadataPath,omitempty"`
	Clips             []ScannedClip          `json:"clips"`
	Width             *int                   `json:"width,omitempty"`
	Height            *int                   `json:"height,omitempty"`
	Framerate         *string                `json:"framerate,omitempty"`
}

type GetVideoDetailResponse struct {
	RootPath string      `json:"rootPath"`
	Video    VideoDetail `json:"video"`
}

type PutClipMetadataRequest struct {
	RootPath          string                 `json:"rootPath"`
	VideoRelativePath string                 `json:"videoRelativePath"`
	ClipMediaPath     string                 `json:"clipMediaPath"`
	Metadata          map[string]interface{} `json:"metadata"`
}

type PutClipMetadataResponse struct {
	MetadataPath string                 `json:"metadataPath"`
	Metadata     map[string]interface{} `json:"metadata"`
}

type PutVideoMetadataRequest struct {
	RootPath          string                 `json:"rootPath"`
	VideoRelativePath string                 `json:"videoRelativePath"`
	Metadata          map[string]interface{} `json:"metadata"`
}

type PutVideoMetadataResponse struct {
	MetadataPath string                 `json:"metadataPath"`
	Metadata     map[string]interface{} `json:"metadata"`
}

type SplitSegment struct {
	Start  float64  `json:"start"`
	End    float64  `json:"end"`
	Tags   []string `json:"tags"`
	Notes  *string  `json:"notes,omitempty"`
	Rating *float64 `json:"rating,omitempty"`
}

type SaveSplitPlanRequest struct {
	RootPath          string         `json:"rootPath"`
	VideoRelativePath string         `json:"videoRelativePath"`
	Segments          []SplitSegment `json:"segments"`
}

type SaveSplitPlanResponse struct {
	SplitPlanPath string `json:"splitPlanPath"`
	Success       bool   `json:"success"`
}

type ScanMediaRequest struct {
	RootPath string `json:"rootPath"`
	Force    bool   `json:"force,omitempty"`
}

type ScannedMediaItem struct {
	RelativePath string   `json:"relativePath"`
	Type         string   `json:"type"`
	SizeBytes    int64    `json:"sizeBytes"`
	Tags         []string `json:"tags"`
	Width        int      `json:"width,omitempty"`
	Height       int      `json:"height,omitempty"`
	AspectRatio  float64  `json:"aspectRatio,omitempty"`
}

type ScanMediaResponse struct {
	RootPath string             `json:"rootPath"`
	Items    []ScannedMediaItem `json:"items"`
}

type ApiErrorResponse struct {
	Error   string `json:"error"`
	Message string `json:"message"`
	Path    string `json:"path,omitempty"`
}

type DeleteClipRequest struct {
	RootPath          string `json:"rootPath"`
	VideoRelativePath string `json:"videoRelativePath"`
	ClipMediaPath     string `json:"clipMediaPath"`
}

type DeleteClipResponse struct {
	Success bool `json:"success"`
}

type CreateVideoPlaceholderRequest struct {
	RootPath string   `json:"rootPath"`
	Title    string   `json:"title"`
	Artist   *string  `json:"artist,omitempty"`
	Tags     []string `json:"tags,omitempty"`
	Notes    *string  `json:"notes,omitempty"`
	Rating   *float64 `json:"rating,omitempty"`
}

type CreateVideoPlaceholderResponse struct {
	Success           bool   `json:"success"`
	VideoRelativePath string `json:"videoRelativePath"`
}

type DeleteVideoRequest struct {
	RootPath            string `json:"rootPath"`
	VideoRelativePath   string `json:"videoRelativePath"`
	DeleteMainVideoOnly bool   `json:"deleteMainVideoOnly,omitempty"`
}

type DeleteVideoResponse struct {
	Success              bool `json:"success"`
	DeletedMainVideoOnly bool `json:"deletedMainVideoOnly,omitempty"`
}

type DeleteMediaRequest struct {
	RootPath          string `json:"rootPath"`
	MediaRelativePath string `json:"mediaRelativePath"`
}

type DeleteMediaResponse struct {
	Success bool `json:"success"`
}

type CaptureFrameRequest struct {
	RootPath      string  `json:"rootPath"`
	MediaPath     string  `json:"mediaPath"`
	Timestamp     float64 `json:"timestamp"`
	MediaRootPath *string `json:"mediaRootPath,omitempty"`
}

type CaptureFrameResponse struct {
	Success   bool   `json:"success"`
	SavedPath string `json:"savedPath"`
}

type CreateGifRequest struct {
	RootPath      string  `json:"rootPath"`
	MediaPath     string  `json:"mediaPath"`
	Start         float64 `json:"start"`
	Duration      float64 `json:"duration"`
	Width         int     `json:"width,omitempty"`
	Fps           int     `json:"fps,omitempty"`
	MediaRootPath *string `json:"mediaRootPath,omitempty"`
}

type CreateGifResponse struct {
	Success   bool   `json:"success"`
	SavedPath string `json:"savedPath"`
}

// GifToMP4Request converts a library GIF to a constant-frame-rate MP4 that
// keeps the GIF's real timing. Fps <= 0 uses the GIF's native rate.
type GifToMP4Request struct {
	RootPath  string  `json:"rootPath"`
	MediaPath string  `json:"mediaPath"`
	Fps       float64 `json:"fps,omitempty"`
}

type GifToMP4Response struct {
	// MediaPath of the MP4, relative to the library root (under .vault/gif-mp4/).
	MediaPath  string  `json:"mediaPath"`
	Fps        float64 `json:"fps"`
	NativeFps  float64 `json:"nativeFps"`
	Uniform    bool    `json:"uniform"`
	FrameCount int     `json:"frameCount"`
	DurationS  float64 `json:"durationS"`
}

type AttributeGroup struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	TargetType  string `json:"targetType,omitempty"`
	Icon        string `json:"icon,omitempty"`
	Enabled     *bool  `json:"enabled,omitempty"`
}

type LibraryConfigField struct {
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	IsMulti  bool     `json:"isMulti"`
	Values   []string `json:"values"`
	LeafOnly *bool    `json:"leafOnly,omitempty"`
	Group    string   `json:"group,omitempty"`
	Enabled  *bool    `json:"enabled,omitempty"`
}

type LibraryConfig struct {
	Fields []LibraryConfigField `json:"fields"`
	Groups []AttributeGroup     `json:"groups,omitempty"`
}

type GetLibraryConfigRequest struct {
	RootPath string `json:"rootPath"`
}

type GetLibraryConfigResponse struct {
	Config LibraryConfig `json:"config"`
}

type PutLibraryConfigRequest struct {
	RootPath string        `json:"rootPath"`
	Config   LibraryConfig `json:"config"`
}

type PutLibraryConfigResponse struct {
	Success bool          `json:"success"`
	Config  LibraryConfig `json:"config"`
}

type CategorizeMediaRequest struct {
	RootPath          string  `json:"rootPath"`
	MediaRelativePath string  `json:"mediaRelativePath"`
	Category          *string `json:"category"`
}

type CategorizeMediaResponse struct {
	Success         bool     `json:"success"`
	NewRelativePath string   `json:"newRelativePath"`
	Tags            []string `json:"tags"`
}

type GenerateThumbnailRequest struct {
	RootPath          string `json:"rootPath"`
	VideoRelativePath string `json:"videoRelativePath"`
}

type GenerateThumbnailResponse struct {
	Success       bool   `json:"success"`
	ThumbnailPath string `json:"thumbnailPath"`
}

type ProjectInfo struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type GetProjectsResponse struct {
	LibraryRoot string        `json:"libraryRoot"`
	Projects    []ProjectInfo `json:"projects"`
	// LastProject is the path of the listed project opened most recently.
	LastProject string `json:"lastProject,omitempty"`
	// Offline means the saved projects folder is on a disconnected drive and
	// this is the local folder standing in for it.
	Offline bool `json:"offline,omitempty"`
}

type CreateProjectRequest struct {
	Name        string `json:"name"`
	LibraryRoot string `json:"libraryRoot,omitempty"`
}

type CreateProjectResponse struct {
	Success bool        `json:"success"`
	Project ProjectInfo `json:"project"`
}

type RenameProjectRequest struct {
	ProjectPath string `json:"projectPath"`
	NewName     string `json:"newName"`
}

type RenameProjectResponse struct {
	Success bool        `json:"success"`
	Project ProjectInfo `json:"project"`
}

type UpdateMediaTagsRequest struct {
	RootPath          string   `json:"rootPath"`
	MediaRelativePath string   `json:"mediaRelativePath"`
	Tags              []string `json:"tags"`
}

type UpdateMediaTagsResponse struct {
	Success      bool     `json:"success"`
	RelativePath string   `json:"relativePath"`
	Tags         []string `json:"tags"`
}

type StorageCategoryBreakdown struct {
	Category  string `json:"category"`
	Count     int    `json:"count"`
	SizeBytes int64  `json:"sizeBytes"`
}

type ExtensionBreakdown struct {
	Extension string `json:"extension"`
	Count     int    `json:"count"`
	SizeBytes int64  `json:"sizeBytes"`
}

type VideoStorageInfo struct {
	RelativePath string `json:"relativePath"`
	Title        string `json:"title"`
	SizeBytes    int64  `json:"sizeBytes"`
	ClipCount    int    `json:"clipCount"`
}

type GetLibraryStatsRequest struct {
	RootPath string `json:"rootPath"`
}

type GetLibraryStatsResponse struct {
	RootPath        string                     `json:"rootPath"`
	TotalSizeBytes  int64                      `json:"totalSizeBytes"`
	TotalFileCount  int                        `json:"totalFileCount"`
	TotalVideoCount int                        `json:"totalVideoCount"`
	TotalClipCount  int                        `json:"totalClipCount"`
	TotalMediaCount int                        `json:"totalMediaCount"`
	TotalTagCount   int                        `json:"totalTagCount"`
	Categories      []StorageCategoryBreakdown `json:"categories"`
	Extensions      []ExtensionBreakdown       `json:"extensions"`
	LargestVideos   []VideoStorageInfo         `json:"largestVideos"`
}

// ─── PureRef Canvas / Moodboard Structs ───────────────────────────────────────

type CanvasGroup struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Color     *string `json:"color,omitempty"`
	Collapsed *bool   `json:"collapsed,omitempty"`
}

// CanvasCrop is a non-destructive crop rectangle, normalized to 0..1 of the source media.
type CanvasCrop struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type CanvasNode struct {
	ID           string                `json:"id"`
	Type         string                `json:"type"` // "image", "video", "text", "palette", "checklist"
	RelativePath *string               `json:"relativePath,omitempty"`
	Text         *string               `json:"text,omitempty"`
	Colors       []string              `json:"colors,omitempty"`
	Items        []CanvasChecklistItem `json:"items,omitempty"`
	X            float64               `json:"x"`
	Y            float64               `json:"y"`
	Width        float64               `json:"width"`
	Height       float64               `json:"height"`
	OrigWidth    *float64              `json:"origWidth,omitempty"`
	OrigHeight   *float64              `json:"origHeight,omitempty"`
	Rotation     *float64              `json:"rotation,omitempty"`
	Crop         *CanvasCrop           `json:"crop,omitempty"`
	ZIndex       int                   `json:"zIndex"`
	FontSize     *int                  `json:"fontSize,omitempty"`
	Bold         *bool                 `json:"bold,omitempty"`
	Italic       *bool                 `json:"italic,omitempty"`
	Color        *string               `json:"color,omitempty"`
	Locked       *bool                 `json:"locked,omitempty"`
	GroupID      *string               `json:"groupId,omitempty"`
	FlipH        *bool                 `json:"flipH,omitempty"`
	FlipV        *bool                 `json:"flipV,omitempty"`
	Grayscale    *bool                 `json:"grayscale,omitempty"`
	Contrast     *float64              `json:"contrast,omitempty"`
	Invert       *bool                 `json:"invert,omitempty"`
	Opacity      *float64              `json:"opacity,omitempty"`
	PlaybackRate *float64              `json:"playbackRate,omitempty"`
	LoopStart    *float64              `json:"loopStart,omitempty"`
	LoopEnd      *float64              `json:"loopEnd,omitempty"`
	Paused       *bool                 `json:"paused,omitempty"`
	Muted        *bool                 `json:"muted,omitempty"`
}

type CanvasViewport struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Zoom float64 `json:"zoom"`
}

type CanvasBoardInfo struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
	NodeCount int    `json:"nodeCount"`
}

type CanvasBoard struct {
	ID        string         `json:"id"`
	Name      string         `json:"name"`
	CreatedAt string         `json:"createdAt"`
	UpdatedAt string         `json:"updatedAt"`
	Viewport  CanvasViewport `json:"viewport"`
	Nodes     []CanvasNode   `json:"nodes"`
	Groups    []CanvasGroup  `json:"groups,omitempty"`
	Edges     []CanvasEdge   `json:"edges,omitempty"`
}

// CanvasChecklistItem is one row of a checklist node.
type CanvasChecklistItem struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	Done bool   `json:"done"`
}

// CanvasEdge is an arrow attached to two nodes by id; it follows them as they move.
type CanvasEdge struct {
	ID    string  `json:"id"`
	From  string  `json:"from"`
	To    string  `json:"to"`
	Style *string `json:"style,omitempty"` // "straight" | "curved"
	Heads *string `json:"heads,omitempty"` // "end" | "both" | "none"
	Color *string `json:"color,omitempty"`
	Label *string `json:"label,omitempty"`
}

type GetBoardsResponse struct {
	RootPath string            `json:"rootPath"`
	Boards   []CanvasBoardInfo `json:"boards"`
}

type GetBoardResponse struct {
	Board CanvasBoard `json:"board"`
}

type SaveBoardRequest struct {
	RootPath string      `json:"rootPath"`
	Board    CanvasBoard `json:"board"`
}

type SaveBoardResponse struct {
	Success bool        `json:"success"`
	Board   CanvasBoard `json:"board"`
}

type DeleteBoardRequest struct {
	RootPath string `json:"rootPath"`
	BoardID  string `json:"boardId"`
}

type DeleteBoardResponse struct {
	Success bool `json:"success"`
}

type RebuildSidecarsRequest struct {
	RootPath string `json:"rootPath"`
}

type RebuildSidecarsResponse struct {
	Success          bool    `json:"success"`
	PurgedCount      int     `json:"purgedCount"`
	RepopulatedCount int     `json:"repopulatedCount"`
	ElapsedMs        float64 `json:"elapsedMs"`
}

// ─── Media Organization & Folder Management Structs (refvault_media) ────────

type FolderSource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	URL   string `json:"url,omitempty"`
}

type FolderMetadata struct {
	Description   string                 `json:"description"`
	Sources       []FolderSource         `json:"sources"`
	Attributes    map[string]interface{} `json:"attributes,omitempty"`
	EnabledGroups []string               `json:"enabledGroups,omitempty"`
	UpdatedAtMs   int64                  `json:"updatedAtMs,omitempty"`
}

type MediaFolderNode struct {
	Name           string                 `json:"name"`
	Path           string                 `json:"path"`
	MediaType      string                 `json:"mediaType,omitempty"`
	FileCount      int                    `json:"fileCount"`
	TotalSizeBytes int64                  `json:"totalSizeBytes"`
	Subfolders     []MediaFolderNode      `json:"subfolders"`
	HasMetadata    bool                   `json:"hasMetadata,omitempty"`
	Description    string                 `json:"description,omitempty"`
	SourcesCount   int                    `json:"sourcesCount,omitempty"`
	Attributes     map[string]interface{} `json:"attributes,omitempty"`
	EnabledGroups  []string               `json:"enabledGroups,omitempty"`
	IsLeaf         bool                   `json:"isLeaf"`
}

type GetMediaFoldersRequest struct {
	RootPath string `json:"rootPath"`
}

type GetMediaFoldersResponse struct {
	RootPath       string            `json:"rootPath"`
	Folders        []MediaFolderNode `json:"folders"`
	TotalFileCount int               `json:"totalFileCount"`
	TotalSizeBytes int64             `json:"totalSizeBytes"`
}

type GetFolderMetaRequest struct {
	RootPath   string `json:"rootPath"`
	FolderPath string `json:"folderPath"`
}

type GetFolderMetaResponse struct {
	RootPath   string         `json:"rootPath"`
	FolderPath string         `json:"folderPath"`
	Metadata   FolderMetadata `json:"metadata"`
}

type UpdateFolderMetaRequest struct {
	RootPath      string                 `json:"rootPath"`
	FolderPath    string                 `json:"folderPath"`
	Description   string                 `json:"description"`
	Sources       []FolderSource         `json:"sources"`
	Attributes    map[string]interface{} `json:"attributes,omitempty"`
	EnabledGroups []string               `json:"enabledGroups,omitempty"`
}

type UpdateFolderMetaResponse struct {
	Success    bool           `json:"success"`
	FolderPath string         `json:"folderPath"`
	Metadata   FolderMetadata `json:"metadata"`
}

type CreateMediaFolderRequest struct {
	RootPath     string `json:"rootPath"`
	MediaType    string `json:"mediaType,omitempty"`
	ParentFolder string `json:"parentFolder,omitempty"`
	FolderName   string `json:"folderName"`
}

type CreateMediaFolderResponse struct {
	Success    bool   `json:"success"`
	FolderPath string `json:"folderPath"`
}

type RenameMediaFolderRequest struct {
	RootPath      string `json:"rootPath"`
	FolderPath    string `json:"folderPath"`
	NewFolderName string `json:"newFolderName"`
}

type RenameMediaFolderResponse struct {
	Success         bool   `json:"success"`
	OldFolderPath   string `json:"oldFolderPath"`
	NewFolderPath   string `json:"newFolderPath"`
	MovedFilesCount int    `json:"movedFilesCount"`
}

type MoveMediaFolderRequest struct {
	RootPath         string `json:"rootPath"`
	SourceFolderPath string `json:"sourceFolderPath"`
	TargetFolderPath string `json:"targetFolderPath"`
}

type MoveMediaFolderResponse struct {
	Success         bool   `json:"success"`
	OldFolderPath   string `json:"oldFolderPath"`
	NewFolderPath   string `json:"newFolderPath"`
	MovedFilesCount int    `json:"movedFilesCount"`
}

type DeleteMediaFolderRequest struct {
	RootPath   string `json:"rootPath"`
	FolderPath string `json:"folderPath"`
	Mode       string `json:"mode"` // "delete_all" or "move_to_parent"
}

type DeleteMediaFolderResponse struct {
	Success           bool `json:"success"`
	DeletedFilesCount int  `json:"deletedFilesCount"`
	MovedFilesCount   int  `json:"movedFilesCount"`
}

type BatchMoveMediaRequest struct {
	RootPath           string   `json:"rootPath"`
	MediaRelativePaths []string `json:"mediaRelativePaths"`
	TargetCategory     string   `json:"targetCategory"`
}

type BatchMoveMediaItemResult struct {
	OldPath string   `json:"oldPath"`
	NewPath string   `json:"newPath"`
	Tags    []string `json:"tags"`
}

type BatchMoveMediaResponse struct {
	Success    bool                       `json:"success"`
	MovedCount int                        `json:"movedCount"`
	MovedItems []BatchMoveMediaItemResult `json:"movedItems"`
}

type MoveMediaToProjectRequest struct {
	SourceRootPath     string   `json:"sourceRootPath"`
	TargetProjectPath  string   `json:"targetProjectPath"`
	MediaRelativePaths []string `json:"mediaRelativePaths"`
	TargetFolder       string   `json:"targetFolder,omitempty"`
}

type MoveMediaToProjectResponse struct {
	Success    bool     `json:"success"`
	MovedCount int      `json:"movedCount"`
	MovedItems []string `json:"movedItems"`
}

type BatchDeleteMediaRequest struct {
	RootPath           string   `json:"rootPath"`
	MediaRelativePaths []string `json:"mediaRelativePaths"`
}

type BatchDeleteMediaResponse struct {
	Success      bool `json:"success"`
	DeletedCount int  `json:"deletedCount"`
}

type CleanOrphansRequest struct {
	RootPath string `json:"rootPath"`
}

type CleanOrphansResponse struct {
	Success              bool `json:"success"`
	PrunedFoldersCount   int  `json:"prunedFoldersCount"`
	RemovedSidecarsCount int  `json:"removedSidecarsCount"`
}

// ─── Pinterest Import Types ──────────────────────────────────────────────────

type PinterestPinItem struct {
	ID           string  `json:"id"`
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	ImageURL     string  `json:"imageUrl"`
	ThumbnailURL string  `json:"thumbnailUrl"`
	SourceURL    *string `json:"sourceUrl,omitempty"`
	Link         *string `json:"link,omitempty"`
	Pinner       *string `json:"pinner,omitempty"`
	Width        *int    `json:"width,omitempty"`
	Height       *int    `json:"height,omitempty"`
}

type PinterestPreviewRequest struct {
	URL string `json:"url"`
}

type PinterestPreviewResponse struct {
	URL           string             `json:"url"`
	BoardName     string             `json:"boardName"`
	BoardSlug     string             `json:"boardSlug"`
	Username      string             `json:"username"`
	AuthorName    *string            `json:"authorName,omitempty"`
	Description   *string            `json:"description,omitempty"`
	CoverImageURL *string            `json:"coverImageUrl,omitempty"`
	PinCount      int                `json:"pinCount"`
	PreviewPins   []PinterestPinItem `json:"previewPins"`
}

type PinterestImportRequest struct {
	RootPath              string   `json:"rootPath"`
	URL                   string   `json:"url"`
	TargetFolder          *string  `json:"targetFolder,omitempty"`
	CreateCanvasBoard     *bool    `json:"createCanvasBoard,omitempty"`
	CanvasBoardName       *string  `json:"canvasBoardName,omitempty"`
	Tags                  []string `json:"tags,omitempty"`
	MaxPins               *int     `json:"maxPins,omitempty"`
	PreferOriginalQuality *bool    `json:"preferOriginalQuality,omitempty"`
}

type PinterestImportResponse struct {
	JobID   string `json:"jobId"`
	Success bool   `json:"success"`
	Message string `json:"message"`
}

type PinterestDownloadedItem struct {
	RelativePath string  `json:"relativePath"`
	Title        string  `json:"title"`
	ThumbnailURL *string `json:"thumbnailUrl,omitempty"`
}

type PinterestImportProgress struct {
	JobID                string                    `json:"jobId"`
	Status               string                    `json:"status"` // "pending", "fetching_pins", "downloading", "creating_board", "completed", "failed", "cancelled"
	BoardName            string                    `json:"boardName"`
	TargetFolder         string                    `json:"targetFolder"`
	TotalPins            int                       `json:"totalPins"`
	DownloadedCount      int                       `json:"downloadedCount"`
	FailedCount          int                       `json:"failedCount"`
	CurrentPinTitle      *string                   `json:"currentPinTitle,omitempty"`
	CurrentPinThumb      *string                   `json:"currentPinThumb,omitempty"`
	CreatedCanvasBoardID *string                   `json:"createdCanvasBoardId,omitempty"`
	Error                *string                   `json:"error,omitempty"`
	DownloadedItems      []PinterestDownloadedItem `json:"downloadedItems"`
}

type CancelPinterestImportRequest struct {
	JobID string `json:"jobId"`
}

// ─── Blender Bridge Integration Types ────────────────────────────────────────

type BlenderItem struct {
	ID         string  `json:"id"`
	RootPath   string  `json:"rootPath"`
	MediaPath  string  `json:"mediaPath"`
	Title      string  `json:"title"`
	MediaType  string  `json:"mediaType"`            // "image", "video", "gif", "clip"
	ImportMode string  `json:"importMode,omitempty"` // "PLANE", "EMPTY", "CAMERA", "IMAGE_EDITOR", "DEFAULT"
	Scale      float64 `json:"scale,omitempty"`
	Timestamp  int64   `json:"timestamp"`

	BlenderAnalysis
}

// BlenderAnalysis is what the Video Analyzer adds to a video sent to Blender. The video
// runs at Fps, so its frame n and marker frame n are the same picture.
type BlenderAnalysis struct {
	Fps        float64         `json:"fps,omitempty"`
	FrameCount int             `json:"frameCount,omitempty"`
	Markers    []BlenderMarker `json:"markers,omitempty"`
	// Analyzed is set even when there are no markers, so Blender clears the old ones.
	Analyzed bool `json:"analyzed,omitempty"`
}

// BlenderMarker becomes a timeline marker. Frame counts from 0 at the start of the clip.
type BlenderMarker struct {
	Frame int    `json:"frame"`
	Name  string `json:"name"`
}

// BlenderFrameMark is one marked frame as the analyzer knows it.
type BlenderFrameMark struct {
	Archetype string `json:"archetype,omitempty"`
	Note      string `json:"note,omitempty"`
	Sketch    bool   `json:"sketch,omitempty"`
}

type BlenderSendRequest struct {
	RootPath   string  `json:"rootPath"`
	MediaPath  string  `json:"mediaPath"`
	Title      string  `json:"title,omitempty"`
	MediaType  string  `json:"mediaType,omitempty"`
	ImportMode string  `json:"importMode,omitempty"`
	Scale      float64 `json:"scale,omitempty"`

	// Server-side only: clients go through /blender/trim-loop-send.
	Analysis BlenderAnalysis `json:"-"`
}

type BlenderSendResponse struct {
	Success          bool        `json:"success"`
	Item             BlenderItem `json:"item"`
	ConnectedClients int         `json:"connectedClients"`
	Message          string      `json:"message,omitempty"`
}

type BlenderPollResponse struct {
	Items     []BlenderItem `json:"items"`
	Timestamp int64         `json:"timestamp"`
}

type BlenderStatusResponse struct {
	Connected      bool  `json:"connected"`
	ClientCount    int   `json:"clientCount"`
	LastSeenAgoSec int64 `json:"lastSeenAgoSec"`
	QueueLength    int   `json:"queueLength"`
	ServerTime     int64 `json:"serverTime"`
}

type BlenderHeartbeatRequest struct {
	ClientVersion  string `json:"clientVersion,omitempty"`
	BlenderVersion string `json:"blenderVersion,omitempty"`
}

type BlenderHeartbeatResponse struct {
	Success   bool  `json:"success"`
	Timestamp int64 `json:"timestamp"`
}

// ─── Web Media Import Types ──────────────────────────────────────────────────

type ImportMediaFromUrlRequest struct {
	RootPath     string   `json:"rootPath"`
	URL          string   `json:"url"`
	TargetFolder *string  `json:"targetFolder,omitempty"`
	FileName     *string  `json:"fileName,omitempty"`
	Tags         []string `json:"tags,omitempty"`
}

type ImportMediaFromUrlResponse struct {
	Success      bool    `json:"success"`
	RelativePath string  `json:"relativePath"`
	FileName     string  `json:"fileName"`
	MediaType    string  `json:"mediaType"`
	Width        int     `json:"width,omitempty"`
	Height       int     `json:"height,omitempty"`
	AspectRatio  float64 `json:"aspectRatio,omitempty"`
	SourceURL    string  `json:"sourceUrl"`
}

// ─── Project Favorites Types ──────────────────────────────────────────────────

type ProjectFavoritesData struct {
	Favorites []string `json:"favorites"`
	UpdatedAt string   `json:"updatedAt"`
}

type GetFavoritesRequest struct {
	RootPath string `json:"rootPath"`
}

type GetFavoritesResponse struct {
	RootPath  string   `json:"rootPath"`
	Favorites []string `json:"favorites"`
	UpdatedAt string   `json:"updatedAt"`
}

type ToggleFavoriteRequest struct {
	RootPath  string `json:"rootPath"`
	MediaPath string `json:"mediaPath"`
	Favorite  *bool  `json:"favorite,omitempty"`
}

type ToggleFavoriteResponse struct {
	Success    bool     `json:"success"`
	RootPath   string   `json:"rootPath"`
	Favorites  []string `json:"favorites"`
	IsFavorite bool     `json:"isFavorite"`
}

type SetFavoritesRequest struct {
	RootPath  string   `json:"rootPath"`
	Favorites []string `json:"favorites"`
}

type SetFavoritesResponse struct {
	Success   bool     `json:"success"`
	RootPath  string   `json:"rootPath"`
	Favorites []string `json:"favorites"`
}

// ─── Video Drawing & Frame Annotations Types ─────────────────────────────────

type VideoDrawingPoint struct {
	NX       float64 `json:"nx"`
	NY       float64 `json:"ny"`
	Pressure float64 `json:"pressure"`
}

type VideoDrawingStroke struct {
	ID     string              `json:"id"`
	Tool   string              `json:"tool"`
	Color  string              `json:"color"`
	Size   float64             `json:"size"`
	Points []VideoDrawingPoint `json:"points"`
}

type VideoFrameAnnotation struct {
	FrameIndex int                  `json:"frameIndex"`
	Time       float64              `json:"time"`
	Note       string               `json:"note,omitempty"`
	Archetype  string               `json:"archetype,omitempty"`
	Unmarked   bool                 `json:"unmarked,omitempty"` // the user cleared the implied "key"
	Strokes    []VideoDrawingStroke `json:"strokes"`
	UpdatedAt  string               `json:"updatedAt,omitempty"`
}

type SavedLoopRegion struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	StartTime float64 `json:"startTime"`
	EndTime   float64 `json:"endTime"`
	Color     string  `json:"color,omitempty"`
	CreatedAt string  `json:"createdAt,omitempty"`
}

type MotionTrackPoint struct {
	FrameIndex int     `json:"frameIndex"`
	NX         float64 `json:"nx"`
	NY         float64 `json:"ny"`
}

type MotionTrack struct {
	ID        string             `json:"id"`
	Name      string             `json:"name"`
	Color     string             `json:"color"`
	Points    []MotionTrackPoint `json:"points"`
	CreatedAt string             `json:"createdAt,omitempty"`
}

type VideoAnnotationsData struct {
	MediaPath    string                          `json:"mediaPath"`
	Framerate    *float64                        `json:"framerate,omitempty"`
	Duration     *float64                        `json:"duration,omitempty"`
	UpdatedAt    string                          `json:"updatedAt"`
	Frames       map[string]VideoFrameAnnotation `json:"frames"`
	Loops        []SavedLoopRegion               `json:"loops,omitempty"`
	ActiveLoopID string                          `json:"activeLoopId,omitempty"`
	Tracks       []MotionTrack                   `json:"tracks,omitempty"`
}

type GetVideoAnnotationsRequest struct {
	RootPath  string `json:"rootPath"`
	MediaPath string `json:"mediaPath"`
}

type GetVideoAnnotationsResponse struct {
	RootPath    string                `json:"rootPath"`
	MediaPath   string                `json:"mediaPath"`
	Annotations *VideoAnnotationsData `json:"annotations"`
}

type SaveVideoAnnotationsRequest struct {
	RootPath    string                `json:"rootPath"`
	MediaPath   string                `json:"mediaPath"`
	Annotations *VideoAnnotationsData `json:"annotations"`
}

type SaveVideoAnnotationsResponse struct {
	Success   bool   `json:"success"`
	MediaPath string `json:"mediaPath"`
	UpdatedAt string `json:"updatedAt"`
}

// ─── External Drive Detection Types ─────────────────────────────────────────

type DetectedVault struct {
	DriveRoot    string        `json:"driveRoot"`
	VaultPath    string        `json:"vaultPath"`
	RelativePath string        `json:"relativePath"`
	DriveLabel   string        `json:"driveLabel,omitempty"`
	IsRemovable  bool          `json:"isRemovable"`
	Projects     []ProjectInfo `json:"projects,omitempty"`
}

type ConnectedDriveInfo struct {
	DriveRoot   string `json:"driveRoot"`
	DriveLabel  string `json:"driveLabel,omitempty"`
	IsRemovable bool   `json:"isRemovable"`
	HasVault    bool   `json:"hasVault"`
	VaultPath   string `json:"vaultPath,omitempty"`
	// WorkspaceRoot is the folder on this drive that holds its projects.
	WorkspaceRoot string        `json:"workspaceRoot"`
	Projects      []ProjectInfo `json:"projects,omitempty"`
}

type DriveStatusResponse struct {
	IsListening     bool                 `json:"isListening"`
	Drives          []string             `json:"drives"`
	ConnectedDrives []ConnectedDriveInfo `json:"connectedDrives"`
	DetectedVaults  []DetectedVault      `json:"detectedVaults"`
	// LocalRoot is the workspace on this computer (not an external drive).
	LocalRoot string `json:"localRoot"`
}

type DriveScanResponse struct {
	Success        bool            `json:"success"`
	DetectedVaults []DetectedVault `json:"detectedVaults"`
}

type DriveEvent struct {
	Type       string         `json:"type"` // "drive_connected", "drive_disconnected", "vault_detected"
	Drive      string         `json:"drive"`
	DriveLabel string         `json:"driveLabel,omitempty"`
	Vault      *DetectedVault `json:"vault,omitempty"`
	Projects   []ProjectInfo  `json:"projects,omitempty"`
}
