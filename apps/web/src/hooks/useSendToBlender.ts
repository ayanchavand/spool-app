import { useState, useCallback } from "react";
import { convertGifToMp4, sendAnalyzedToBlender, sendToBlender as apiSendToBlender } from "../lib/api";
import { describeAnalysis, savedAnalysisRequest } from "../lib/blenderAnalysis";
import { useToast } from "../components/ui/ToastProvider";
import type { BlenderImportMode, BlenderSendRequest } from "@reference-vault/shared";

/**
 * GIFs go to Blender as a constant-frame-rate MP4 at the GIF's real timing.
 * Blender would otherwise import the GIF frame by frame at the scene fps.
 */
async function blenderMedia(rootPath: string, mediaPath: string, mediaType?: string) {
  if (!/\.gif$/i.test(mediaPath)) return { mediaPath, mediaType };
  const res = await convertGifToMp4({ rootPath, mediaPath });
  return { mediaPath: res.mediaPath, mediaType: "video" };
}

/** Sends one item; a video that was analyzed goes with its framerate, markers and sketches. */
async function sendOne(params: {
  rootPath: string;
  mediaPath: string;
  title: string;
  mediaType?: string;
  importMode?: BlenderImportMode | string;
}) {
  const media = await blenderMedia(params.rootPath, params.mediaPath, params.mediaType);
  const analysis = await savedAnalysisRequest(params.rootPath, media.mediaPath);
  if (analysis) {
    return sendAnalyzedToBlender({ ...analysis, title: params.title, importMode: params.importMode });
  }
  return apiSendToBlender({
    rootPath: params.rootPath,
    mediaPath: media.mediaPath,
    title: params.title,
    mediaType: media.mediaType,
    importMode: params.importMode,
  });
}

export function useSendToBlender() {
  const { showToast } = useToast();
  const [isSending, setIsSending] = useState(false);

  const sendItem = useCallback(
    async (params: {
      rootPath: string;
      mediaPath: string;
      title?: string;
      mediaType?: string;
      importMode?: BlenderImportMode | string;
    }) => {
      setIsSending(true);
      const displayTitle = params.title || params.mediaPath.split("/").pop() || "Reference";
      try {
        const res = await sendOne({ ...params, title: displayTitle });
        const analysis = describeAnalysis(res.item);
        const details = analysis ? ` (${analysis})` : "";

        if (res.connectedClients > 0) {
          showToast({
            type: "success",
            title: "Sent to Blender",
            message: `"${displayTitle}"${details} was delivered to your Blender workspace!`,
            duration: 3500,
          });
        } else {
          showToast({
            type: "info",
            title: "Queued for Blender",
            message: `"${displayTitle}"${details} is queued. Open Blender to import it.`,
            duration: 4500,
          });
        }
        return res;
      } catch (err: any) {
        showToast({
          type: "error",
          title: "Send to Blender Failed",
          message: err?.message || "Failed to send reference to Blender.",
          duration: 5000,
        });
        throw err;
      } finally {
        setIsSending(false);
      }
    },
    [showToast]
  );

  const sendMultiple = useCallback(
    async (
      items: Array<{
        rootPath: string;
        mediaPath: string;
        title?: string;
        mediaType?: string;
      }>
    ) => {
      if (!items.length) return;
      setIsSending(true);
      let sentCount = 0;
      let connectedCount = 0;

      try {
        for (const item of items) {
          const displayTitle = item.title || item.mediaPath.split("/").pop() || "Reference";
          const res = await sendOne({ ...item, title: displayTitle });
          sentCount++;
          if (res.connectedClients > 0) {
            connectedCount = res.connectedClients;
          }
        }

        if (connectedCount > 0) {
          showToast({
            type: "success",
            title: "Sent to Blender",
            message: `Delivered ${sentCount} reference${sentCount === 1 ? "" : "s"} to Blender workspace.`,
            duration: 4000,
          });
        } else {
          showToast({
            type: "info",
            title: "Queued for Blender",
            message: `Queued ${sentCount} reference${sentCount === 1 ? "" : "s"} for Blender.`,
            duration: 4500,
          });
        }
      } catch (err: any) {
        showToast({
          type: "error",
          title: "Batch Send Failed",
          message: err?.message || "Failed to send some items to Blender.",
          duration: 5000,
        });
      } finally {
        setIsSending(false);
      }
    },
    [showToast]
  );

  return {
    sendItem,
    sendMultiple,
    isSending,
  };
}
