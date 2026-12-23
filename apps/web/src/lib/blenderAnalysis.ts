import type {
  BlenderFrameMark,
  BlenderItem,
  TrimLoopSendRequest,
  VideoFrameAnnotation,
} from "@reference-vault/shared";
import { generateLoopAnnotationOverlays } from "../features/video-analyzer/renderAnnotatedOverlays";
import { poseOf } from "../features/video-analyzer/types";
import { apiUrl, fetchVideoAnnotations } from "./api";

const VIDEO_FILE = /\.(mp4|webm|mov|mkv|avi|m4v)$/i;

/** The analyzer's marked frames in the form the server turns into Blender markers. */
export function blenderMarks(
  frames: Record<number, VideoFrameAnnotation>
): Record<number, BlenderFrameMark> {
  const marks: Record<number, BlenderFrameMark> = {};
  for (const [frame, a] of Object.entries(frames)) {
    marks[Number(frame)] = {
      archetype: poseOf(a),
      note: a.note?.trim() || undefined,
      sketch: (a.strokes?.length ?? 0) > 0,
    };
  }
  return marks;
}

/** Sketches are drawn at the video's own resolution, so its size has to be known. */
function videoSize(rootPath: string, mediaPath: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const finish = (done: () => void) => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      done();
      video.removeAttribute("src");
      video.load();
    };
    const fail = () => finish(() => reject(new Error("Could not read the video to add its sketches.")));
    const timer = setTimeout(fail, 15000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () =>
      finish(() => resolve({ width: video.videoWidth, height: video.videoHeight }));
    video.onerror = fail;
    video.src = apiUrl(
      `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(mediaPath)}`
    );
  });
}

/**
 * The request that sends a video with its saved analysis (framerate, pose markers and
 * sketches), or null when it was never analyzed.
 */
export async function savedAnalysisRequest(
  rootPath: string,
  mediaPath: string
): Promise<TrimLoopSendRequest | null> {
  if (!rootPath || !VIDEO_FILE.test(mediaPath)) return null;
  const saved = await fetchVideoAnnotations(rootPath, mediaPath);
  if (!saved.updatedAt) return null;

  const frames = saved.frames ?? {};
  const request: TrimLoopSendRequest = {
    rootPath,
    mediaPath,
    fps: saved.framerate,
    marks: blenderMarks(frames),
  };
  const sketched = Object.keys(frames)
    .map(Number)
    .filter((f) => (frames[f]?.strokes?.length ?? 0) > 0);
  if (sketched.length > 0) {
    const { width, height } = await videoSize(rootPath, mediaPath);
    request.overlays = generateLoopAnnotationOverlays(frames, 0, Math.max(...sketched), width, height).overlays;
    request.includeAnnotations = true;
    request.holdKeyframes = true;
  }
  return request;
}

/** "24 fps, 5 markers" for the confirmation message. */
export function describeAnalysis(item: BlenderItem): string {
  if (!item.fps) return "";
  const count = item.markers?.length ?? 0;
  const fps = `${Number(item.fps.toFixed(3))} fps`;
  return count > 0 ? `${fps}, ${count} marker${count === 1 ? "" : "s"}` : fps;
}
