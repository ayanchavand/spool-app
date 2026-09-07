import { AlertTriangle, Trash2, X } from "lucide-react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import type { FeedMediaItem } from "./types";

interface DeleteConfirmDialogProps {
  item: FeedMediaItem | null;
  isDeleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TYPE_WARNINGS: Record<string, string> = {
  clip: "This will permanently delete the clip file from disk. The parent video will remain intact.",
  video: "This will permanently delete the video file and all its associated clips from disk.",
  image: "This will permanently delete the image file from disk.",
  gif: "This will permanently delete the GIF file from disk.",
};

export function DeleteConfirmDialog({ item, isDeleting, onConfirm, onCancel }: DeleteConfirmDialogProps) {
  if (!item) return null;

  const warning = TYPE_WARNINGS[item.mediaType] ?? "This will permanently delete the file from disk.";

  return (
    <Dialog
      open={!!item}
      onClose={onCancel}
      title="Delete Media Asset"
      maxWidth="480px"
    >
      <div className="space-y-4">
        {/* Warning icon + message */}
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.08] p-4">
          <div className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-rose-500/20 border border-rose-500/30">
            <AlertTriangle className="h-4.5 w-4.5 text-rose-400" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-rose-300">This action cannot be undone</p>
            <p className="text-xs text-white/60 font-mono leading-relaxed">{warning}</p>
          </div>
        </div>

        {/* Asset info */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3.5 space-y-1">
          <p className="text-[0.7rem] font-mono text-[var(--text-tertiary)] uppercase tracking-wider">Asset to delete</p>
          <p className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{item.title}</p>
          <p className="text-[0.7rem] font-mono text-[var(--text-tertiary)] truncate">{item.mediaPath}</p>
          <span className="inline-flex mt-1 items-center gap-1 rounded-full bg-[var(--accent-muted)] border border-[var(--accent-border)] px-2 py-0.5 font-mono text-[0.62rem] text-[var(--accent)] uppercase">
            {item.mediaType}
          </span>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onCancel} disabled={isDeleting}>
            <X className="h-4 w-4 mr-1.5" />
            Cancel
          </Button>
          <button
            onClick={onConfirm}
            disabled={isDeleting}
            className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2 font-mono text-xs font-semibold text-rose-300 hover:bg-rose-500/25 hover:border-rose-500/70 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isDeleting ? "Deleting…" : "Delete Permanently"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
