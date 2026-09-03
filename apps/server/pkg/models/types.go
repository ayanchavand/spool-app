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
	RootPath             string `json:"rootPath"`
	VideoRelativePath    string `json:"videoRelativePath"`
	DeleteMainVideoOnly  bool   `json:"deleteMainVideoOnly,omitempty"`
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
}

type CreateProjectRequest struct {
	Name string `json:"name"`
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
	ID    string  `json:"id"`
	Title string  `json:"title"`
	Color *string `json:"color,omitempty"`
}

type CanvasNode struct {
	ID           string   `json:"id"`
	Type         string   `json:"type"` // "image", "video", "text", "palette"
	RelativePath *string  `json:"relativePath,omitempty"`
	Text         *string  `json:"text,omitempty"`
	Colors       []string `json:"colors,omitempty"`
	X            float64  `json:"x"`
	Y            float64  `json:"y"`
	Width        float64  `json:"width"`
	Height       float64  `json:"height"`
	Rotation     *float64 `json:"rotation,omitempty"`
	ZIndex       int      `json:"zIndex"`
	FontSize     *int     `json:"fontSize,omitempty"`
	Bold         *bool    `json:"bold,omitempty"`
	Italic       *bool    `json:"italic,omitempty"`
	Color        *string  `json:"color,omitempty"`
	Locked       *bool    `json:"locked,omitempty"`
	GroupID      *string  `json:"groupId,omitempty"`
	FlipH        *bool    `json:"flipH,omitempty"`
	FlipV        *bool    `json:"flipV,omitempty"`
	Grayscale    *bool    `json:"grayscale,omitempty"`
	Contrast     *float64 `json:"contrast,omitempty"`
	Invert       *bool    `json:"invert,omitempty"`
	Opacity      *float64 `json:"opacity,omitempty"`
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

// ─── EraX NSFW Censor Go Types ───────────────────────────────────────────────

type CensorStatusResponse struct {
	Status          string   `json:"status"`
	Device          string   `json:"device,omitempty"`
	GpuName         string   `json:"gpuName,omitempty"`
	CudaAvailable   bool     `json:"cudaAvailable"`
	NvencAvailable  bool     `json:"nvencAvailable,omitempty"`
	Model           string   `json:"model,omitempty"`
	ModelFile       string   `json:"modelFile,omitempty"`
	AvailableStyles []string `json:"availableStyles,omitempty"`
	AvailableClasses []string `json:"availableClasses,omitempty"`
	UsingDaemon     bool     `json:"usingDaemon"`
}

type CensorImageRequest struct {
	RootPath          string                 `json:"rootPath"`
	MediaRelativePath string                 `json:"mediaRelativePath"`
	Style             string                 `json:"style,omitempty"`
	Shape             string                 `json:"shape,omitempty"`
	Targets           []string               `json:"targets,omitempty"`
	Scale             float64                `json:"scale,omitempty"`
	Margin            float64                `json:"margin,omitempty"`
	Feather           float64                `json:"feather,omitempty"`
	BlurRadius        int                    `json:"blurRadius,omitempty"`
	PixelSize         int                    `json:"pixelSize,omitempty"`
	Conf              float64                `json:"conf,omitempty"`
	Adaptive          *bool                  `json:"adaptive,omitempty"`
	SaveAsNew         bool                   `json:"saveAsNew,omitempty"`
	StyleOptions      map[string]interface{} `json:"styleOptions,omitempty"`
}

type CensorImageResponse struct {
	Success              bool    `json:"success"`
	CensoredRelativePath string  `json:"censoredRelativePath"`
	DetectionsCount      int     `json:"detectionsCount"`
	ElapsedMs            float64 `json:"elapsedMs"`
	Style                string  `json:"style"`
}

type GenerateShowcaseRequest struct {
	RootPath          string                 `json:"rootPath"`
	MediaRelativePath string                 `json:"mediaRelativePath"`
	Scale             float64                `json:"scale,omitempty"`
	Margin            float64                `json:"margin,omitempty"`
	Feather           float64                `json:"feather,omitempty"`
	Targets           []string               `json:"targets,omitempty"`
	StyleOptions      map[string]interface{} `json:"styleOptions,omitempty"`
}

type GenerateShowcaseResponse struct {
	Success          bool              `json:"success"`
	GridRelativePath string            `json:"gridRelativePath"`
	StyleVariants    map[string]string `json:"styleVariants"`
	ElapsedMs        float64           `json:"elapsedMs"`
}

type BatchCensorRequest struct {
	RootPath           string                 `json:"rootPath"`
	MediaRelativePaths []string               `json:"mediaRelativePaths"`
	Style              string                 `json:"style,omitempty"`
	Shape              string                 `json:"shape,omitempty"`
	Targets            []string               `json:"targets,omitempty"`
	Scale              float64                `json:"scale,omitempty"`
	Margin             float64                `json:"margin,omitempty"`
	Feather            float64                `json:"feather,omitempty"`
	Adaptive           *bool                  `json:"adaptive,omitempty"`
	StyleOptions       map[string]interface{} `json:"styleOptions,omitempty"`
}

type BatchCensorItemResult struct {
	Filename   string  `json:"filename"`
	Success    bool    `json:"success"`
	Detections int     `json:"detections"`
	ElapsedSec float64 `json:"elapsedSec"`
}

type BatchCensorResponse struct {
	Success         bool                    `json:"success"`
	ProcessedCount  int                     `json:"processedCount"`
	CensoredCount   int                     `json:"censoredCount"`
	CleanCount      int                     `json:"cleanCount"`
	TotalDetections int                     `json:"totalDetections"`
	ElapsedMs       float64                 `json:"elapsedMs"`
	Items           []BatchCensorItemResult `json:"items,omitempty"`
}

type PurgeCensoredMediaRequest struct {
	RootPath string `json:"rootPath"`
}

type PurgeCensoredMediaResponse struct {
	Success      bool  `json:"success"`
	RemovedCount int   `json:"removedCount"`
	FreedBytes   int64 `json:"freedBytes"`
}

type CensorVideoRequest struct {
	RootPath          string                 `json:"rootPath"`
	MediaRelativePath string                 `json:"mediaRelativePath"`
	JobId             string                 `json:"jobId,omitempty"`
	Style             string                 `json:"style,omitempty"`
	Shape             string                 `json:"shape,omitempty"`
	Targets           []string               `json:"targets,omitempty"`
	Scale             float64                `json:"scale,omitempty"`
	Margin            float64                `json:"margin,omitempty"`
	Feather           float64                `json:"feather,omitempty"`
	Adaptive          bool                   `json:"adaptive,omitempty"`
	StyleOptions      map[string]interface{} `json:"styleOptions,omitempty"`
}

type CensorVideoProgress struct {
	JobId           string                 `json:"jobId"`
	Status          string                 `json:"status"`
	Phase           string                 `json:"phase,omitempty"`
	CurrentFrame    int                    `json:"currentFrame"`
	TotalFrames     int                    `json:"totalFrames"`
	Percent         float64                `json:"percent"`
	DetectionsCount int                    `json:"detectionsCount"`
	Fps             float64                `json:"fps"`
	ElapsedSec      float64                `json:"elapsedSec"`
	EtaSec          float64                `json:"etaSec"`
	Error           *string                `json:"error,omitempty"`
	Result          map[string]interface{} `json:"result,omitempty"`
}

type CensorVideoResponse struct {
	Success              bool    `json:"success"`
	CensoredRelativePath string  `json:"censoredRelativePath"`
	DetectionsCount      int     `json:"detectionsCount"`
	TotalFrames          int     `json:"totalFrames"`
	DurationSec          float64 `json:"durationSec"`
	ElapsedMs            float64 `json:"elapsedMs"`
	JobId                string  `json:"jobId,omitempty"`
}

type SampleVideoCensorRequest struct {
	RootPath          string                 `json:"rootPath"`
	MediaRelativePath string                 `json:"mediaRelativePath"`
	FrameCount        int                    `json:"frameCount,omitempty"`
	Style             string                 `json:"style,omitempty"`
	Shape             string                 `json:"shape,omitempty"`
	Targets           []string               `json:"targets,omitempty"`
	Scale             float64                `json:"scale,omitempty"`
	Margin            float64                `json:"margin,omitempty"`
	Feather           float64                `json:"feather,omitempty"`
	Adaptive          bool                   `json:"adaptive,omitempty"`
	StyleOptions      map[string]interface{} `json:"styleOptions,omitempty"`
}

type VideoSampleFrame struct {
	FrameIndex         int                      `json:"frameIndex"`
	TimestampSec       float64                  `json:"timestampSec"`
	TimestampFormatted string                   `json:"timestampFormatted"`
	OriginalUrl        string                   `json:"originalUrl"`
	CensoredUrl        string                   `json:"censoredUrl"`
	DetectionsCount    int                      `json:"detectionsCount"`
	Detections         []map[string]interface{} `json:"detections,omitempty"`
}

type SampleVideoCensorResponse struct {
	Success     bool               `json:"success"`
	TotalFrames int                `json:"totalFrames"`
	Fps         float64            `json:"fps"`
	DurationSec float64            `json:"durationSec"`
	Samples     []VideoSampleFrame `json:"samples"`
}

type SortMediaByAspectsRequest struct {
	RootPath           string   `json:"rootPath"`
	FolderName         string   `json:"folderName"`
	Preset             string   `json:"preset,omitempty"`
	RequiredClasses    []string `json:"requiredClasses,omitempty"`
	ExcludedClasses    []string `json:"excludedClasses,omitempty"`
	MatchMode          string   `json:"matchMode,omitempty"`
	MediaRelativePaths []string `json:"mediaRelativePaths,omitempty"`
	ConfThreshold      *float64 `json:"confThreshold,omitempty"`
	IncludeSubfolders  *bool    `json:"includeSubfolders,omitempty"`
	SourceSubfolder    string   `json:"sourceSubfolder,omitempty"`
}

type SortMediaByAspectsResponse struct {
	Success           bool     `json:"success"`
	TotalScanned      int      `json:"totalScanned"`
	MatchedCount      int      `json:"matchedCount"`
	MovedCount        int      `json:"movedCount"`
	TargetFolder      string   `json:"targetFolder"`
	TargetRelativeDir string   `json:"targetRelativeDir"`
	MovedFiles        []string `json:"movedFiles,omitempty"`
	ElapsedMs         float64  `json:"elapsedMs"`
}

type ClassifyImageItem struct {
	Path            string                   `json:"path"`
	Success         bool                     `json:"success"`
	Classes         []string                 `json:"classes"`
	DetectionsCount int                      `json:"detectionsCount"`
	Detections      []map[string]interface{} `json:"detections,omitempty"`
	ElapsedSec      float64                  `json:"elapsedSec,omitempty"`
	Error           string                   `json:"error,omitempty"`
}

type ClassifyResponse struct {
	Success    bool                `json:"success"`
	TotalCount int                 `json:"totalCount"`
	ElapsedMs  float64             `json:"elapsedMs"`
	Items      []ClassifyImageItem `json:"items"`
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
	MediaType  string  `json:"mediaType"` // "image", "video", "gif", "clip"
	ImportMode string  `json:"importMode,omitempty"` // "PLANE", "EMPTY", "CAMERA", "IMAGE_EDITOR", "DEFAULT"
	Scale      float64 `json:"scale,omitempty"`
	Timestamp  int64   `json:"timestamp"`
}

type BlenderSendRequest struct {
	RootPath   string  `json:"rootPath"`
	MediaPath  string  `json:"mediaPath"`
	Title      string  `json:"title,omitempty"`
	MediaType  string  `json:"mediaType,omitempty"`
	ImportMode string  `json:"importMode,omitempty"`
	Scale      float64 `json:"scale,omitempty"`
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
	ClientVersion string `json:"clientVersion,omitempty"`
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
