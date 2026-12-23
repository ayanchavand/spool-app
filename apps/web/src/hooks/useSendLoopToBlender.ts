import { useState, useCallback } from "react";
import { useToast } from "../components/ui/ToastProvider";
import type { TrimLoopSendRequest } from "@reference-vault/shared";
import { sendAnalyzedToBlender } from "../lib/api";
import { describeAnalysis } from "../lib/blenderAnalysis";

export type { TrimLoopSendRequest };

export function useSendLoopToBlender() {
  const { showToast } = useToast();
  const [isSendingLoop, setIsSendingLoop] = useState(false);

  const sendLoopClip = useCallback(
    async (params: TrimLoopSendRequest) => {
      setIsSendingLoop(true);
      const isLoop = params.endTime !== undefined;
      const what = isLoop ? "Loop" : "Video";
      try {
        const res = await sendAnalyzedToBlender(params);
        const details = describeAnalysis(res.item);
        if (res.connectedClients > 0) {
          showToast({
            type: "success",
            title: `${what} Sent to Blender`,
            message: `Delivered to your Blender workspace: ${details}.`,
            duration: 3500,
          });
        } else {
          showToast({
            type: "info",
            title: `${what} Queued for Blender`,
            message: `Open Blender with the add-on to import it: ${details}.`,
            duration: 4500,
          });
        }
        return res;
      } catch (err: any) {
        showToast({
          type: "error",
          title: `Send ${what} Failed`,
          message: err?.message || "Failed to send the video to Blender.",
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
