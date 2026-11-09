import { useState, useCallback } from "react";
import { useToast } from "../components/ui/ToastProvider";
import { ApiError } from "../lib/api/client";

export interface TrimLoopSendRequest {
  rootPath: string;
  mediaPath: string;
  startTime: number;
  endTime: number;
  fps?: number;
  includeAnnotations?: boolean;
  holdKeyframes?: boolean;
  overlays?: Record<number, string>;
}

async function trimLoopAndSendToBlenderApi(req: TrimLoopSendRequest): Promise<{ success: boolean; connectedClients: number; message?: string }> {
  const response = await fetch("/api/blender/trim-loop-send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as { message?: string };
    throw new ApiError(error.message || "Failed to trim and send loop clip to Blender.");
  }
  return payload as { success: boolean; connectedClients: number; message?: string };
}

export function useSendLoopToBlender() {
  const { showToast } = useToast();
  const [isSendingLoop, setIsSendingLoop] = useState(false);

  const sendLoopClip = useCallback(
    async (params: TrimLoopSendRequest) => {
      setIsSendingLoop(true);
      const loopDuration = (params.endTime - params.startTime).toFixed(2);
      try {
        const res = await trimLoopAndSendToBlenderApi(params);
        if (res.connectedClients > 0) {
          showToast({
            type: "success",
            title: "Loop Sent to Blender",
            message: `Loop clip (${loopDuration}s) delivered to your Blender workspace!`,
            duration: 3500,
          });
        } else {
          showToast({
            type: "info",
            title: "Loop Queued for Blender",
            message: `Loop clip (${loopDuration}s) queued. Open Blender with the addon to import.`,
            duration: 4500,
          });
        }
        return res;
      } catch (err: any) {
        showToast({
          type: "error",
          title: "Send Loop Failed",
          message: err?.message || "Failed to trim and send loop clip to Blender.",
          duration: 5000,
        });
        throw err;
      } finally {
        setIsSendingLoop(false);
      }
    },
    [showToast]
  );

  return { sendLoopClip, isSendingLoop };
}
