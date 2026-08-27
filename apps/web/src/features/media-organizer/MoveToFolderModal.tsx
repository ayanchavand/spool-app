import { useState, useMemo } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Folder, FolderPlus, Search, Check, FolderOpen } from "lucide-react";
import type { MediaFolderNode } from "@reference-vault/shared";

interface MoveToFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  folders: MediaFolderNode[];
  selectedCount: number;
  onConfirmMove: (targetCategory: string) => Promise<void>;
}

interface FlattenedFolderOption {
  path: string;
  name: string;
  mediaType: string;
  depth: number;
}

function flattenFolders(nodes: MediaFolderNode[], depth = 0): FlattenedFolderOption[] {
  const list: FlattenedFolderOption[] = [];
  for (const node of nodes) {
    list.push({
      path: node.path,
      name: node.name,
      mediaType: node.mediaType,
      depth,
    });
    if (node.subfolders && node.subfolders.length > 0) {
      list.push(...flattenFolders(node.subfolders, depth + 1));
    }
  }
  return list;
}

export function MoveToFolderModal({
  isOpen,
  onClose,
  folders,
  selectedCount,
  onConfirmMove,
}: MoveToFolderModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [newFolderName, setNewFolderName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const flatOptions = useMemo(() => flattenFolders(folders), [folders]);

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return flatOptions;
    const q = searchQuery.toLowerCase();
    return flatOptions.filter(
      (opt) => opt.path.toLowerCase().includes(q) || opt.name.toLowerCase().includes(q)
    );
  }, [flatOptions, searchQuery]);

  const handleMove = async () => {
    let target = selectedFolder;
    if (newFolderName.trim()) {
      // If user typed a new subfolder name, append it to the selected folder or use it directly
      if (selectedFolder) {
        target = `${selectedFolder}/${newFolderName.trim()}`;
      } else {
        target = `images/${newFolderName.trim()}`;
      }
    }

    if (!target) return;

    setIsSubmitting(true);
    try {
      await onConfirmMove(target);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={`Move ${selectedCount} Item${selectedCount === 1 ? "" : "s"} to Folder`}
      maxWidth="540px"
    >
      <div className="flex flex-col space-y-4 py-2">
        <p className="text-xs text-[var(--text-secondary)]">
          Choose an existing folder or create a new one to organize selected media.
        </p>
        {/* Search filter */}
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search folders…"
            className="pl-9 text-xs"
          />
        </div>

        {/* Folder List */}
        <div className="border border-[var(--border-subtle)] bg-[var(--surface-2)] rounded-xl max-h-60 overflow-y-auto p-1.5 space-y-1">
          {filteredOptions.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-tertiary)] font-mono">
              No matching folders found.
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = selectedFolder === opt.path;
              return (
                <button
                  key={opt.path}
                  type="button"
                  onClick={() => setSelectedFolder(opt.path)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-all ${
                    isSelected
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                  }`}
                  style={{ paddingLeft: `${Math.max(12, opt.depth * 16 + 12)}px` }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isSelected ? (
                      <FolderOpen size={14} className="text-inherit shrink-0" />
                    ) : (
                      <Folder size={14} className="text-amber-400 shrink-0" />
                    )}
                    <span className="truncate">{opt.path}</span>
                  </div>
                  {isSelected && <Check size={14} className="shrink-0" />}
                </button>
              );
            })
          )}
        </div>

        {/* Create new subfolder on the fly */}
        <div className="border-t border-[var(--border-subtle)] pt-3">
          <label className="text-[11px] font-mono text-[var(--text-tertiary)] uppercase tracking-wider block mb-1.5">
            Or create new subfolder inside selected folder:
          </label>
          <div className="flex items-center gap-2">
            <FolderPlus size={16} className="text-amber-400 shrink-0" />
            <Input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. concept_sketches"
              className="text-xs flex-1"
            />
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleMove}
            disabled={(!selectedFolder && !newFolderName.trim()) || isSubmitting}
          >
            {isSubmitting ? "Moving…" : `Move ${selectedCount} Item${selectedCount === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
