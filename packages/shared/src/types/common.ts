export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export type LibraryRootValidationErrorCode =
  | "INVALID_LIBRARY_ROOT"
  | "LIBRARY_ROOT_NOT_FOUND"
  | "LIBRARY_ROOT_NOT_ACCESSIBLE"
  | "LIBRARY_SCAN_FAILED"
  | "INVALID_VIDEO_PATH"
  | "VIDEO_NOT_FOUND"
  | "INVALID_METADATA_JSON"
  | "METADATA_READ_FAILED"
  | "INVALID_CLIP_PATH"
  | "CLIP_NOT_FOUND"
  | "MEDIA_NOT_FOUND"
  | "METADATA_WRITE_FAILED"
  | "INVALID_MEDIA_TYPE"
  | "THUMBNAIL_GENERATION_FAILED"
  | "MEDIA_SCAN_FAILED"
  | "FRAME_CAPTURE_FAILED"
  | "CONFIG_READ_FAILED"
  | "CONFIG_WRITE_FAILED"
  | "FILE_ALREADY_EXISTS";

export interface ApiErrorResponse {
  error: LibraryRootValidationErrorCode;
  message: string;
  path?: string;
}
