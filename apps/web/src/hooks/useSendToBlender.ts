import { useState, useCallback } from "react";
import { sendToBlender as apiSendToBlender } from "../lib/api";
import { useToast } from "../components/ui/ToastProvider";
import type { BlenderImportMode, BlenderSendRequest } from "@reference-vault/shared";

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
        const res = await apiSendToBlender({
          rootPath: params.rootPath,
          mediaPath: params.mediaPath,
          title: displayTitle,
          mediaType: params.mediaType,
          importMode: params.importMode,
        });

        if (res.connectedClients > 0) {
          showToast({
            type: "success",
            title: "Sent to Blender",
            message: `"${displayTitle}" was delivered to your Blender workspace!`,
            duration: 3500,
          });
        } else {
          showToast({
            type: "info",
            title: "Queued for Blender",
            message: `"${displayTitle}" is queued. Open Blender to import it.`,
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
          const res = await apiSendToBlender({
            rootPath: item.rootPath,
            mediaPath: item.mediaPath,
            title: displayTitle,
            mediaType: item.mediaType,
          });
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
