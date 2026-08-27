import { useState } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { AlertTriangle, CornerDownRight, Trash2 } from "lucide-react";
import type { MediaFolderNode } from "@reference-vault/shared";

interface DeleteFolderDialogProps {
  isOpen: boolean;
  onClose: () => void;
  folder: MediaFolderNode | null;
  onConfirmDelete: (folderPath: string, mode: "delete_all" | "move_to_parent") => Promise<void>;
}

export function DeleteFolderDialog({
  isOpen,
  onClose,
  folder,
  onConfirmDelete,
}: DeleteFolderDialogProps) {
  const [deleteMode, setDeleteMode] = useState<"move_to_parent" | "delete_all">("move_to_parent");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!folder) return null;

  const isEmpty = folder.fileCount === 0;

  const handleDelete = async () => {
    setIsSubmitting(true);
    try {
      await onConfirmDelete(folder.path, isEmpty ? "delete_all" : deleteMode);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={isEmpty ? `Delete Empty Folder "${folder.name}"?` : `Delete Folder "${folder.name}"`}
      maxWidth="540px"
    >
      <div className="flex flex-col space-y-4 py-2 text-xs">
        <p className="text-[var(--text-secondary)]">
          {isEmpty
            ? "This folder is currently empty and will be permanently removed from disk."
            : `This folder contains ${folder.fileCount} media item${folder.fileCount === 1 ? "" : "s"}. Choose how to handle its contents:`}
        </p>

        {!isEmpty && (
          <div className="space-y-2">
            {/* Option 1: Move to Parent (Safe) */}
            <label
              className={`flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                deleteMode === "move_to_parent"
                  ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] ring-1 ring-[var(--accent)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <input
                type="radio"
                name="deleteFolderMode"
                value="move_to_parent"
                checked={deleteMode === "move_to_parent"}
                onChange={() => setDeleteMode("move_to_parent")}
                className="mt-0.5"
              />
              <div className="flex flex-col space-y-0.5">
                <div className="font-semibold flex items-center gap-1.5 text-[var(--text-primary)]">
                  <CornerDownRight size={14} className="text-emerald-400" />
                  Move {folder.fileCount} files to Parent folder (Recommended)
                </div>
                <div className="text-[11px] text-[var(--text-tertiary)]">
                  Preserves all media files and tags by moving them to the parent folder before removing this folder.
                </div>
              </div>
            </label>

            {/* Option 2: Delete All (Destructive) */}
            <label
              className={`flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                deleteMode === "delete_all"
                  ? "border-red-500/60 bg-red-500/10 text-[var(--text-primary)] ring-1 ring-red-500"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <input
                type="radio"
                name="deleteFolderMode"
                value="delete_all"
                checked={deleteMode === "delete_all"}
                onChange={() => setDeleteMode("delete_all")}
                className="mt-0.5 text-red-500"
              />
              <div className="flex flex-col space-y-0.5">
                <div className="font-semibold flex items-center gap-1.5 text-red-400">
                  <Trash2 size={14} />
                  Permanently delete folder and all {folder.fileCount} enclosed files
                </div>
                <div className="text-[11px] text-[var(--text-tertiary)]">
                  Permanently deletes this folder and all enclosed media files and tags.
                </div>
              </div>
            </label>
          </div>
        )}

        {/* Modal Buttons */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant={isEmpty || deleteMode === "move_to_parent" ? "primary" : "danger"}
            onClick={handleDelete}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "Deleting…"
              : isEmpty
              ? "Delete Folder"
              : deleteMode === "move_to_parent"
              ? "Move Files & Delete Folder"
              : "Delete Folder & Files"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
