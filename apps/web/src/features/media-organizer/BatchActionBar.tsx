import { FolderInput, Trash2, CheckSquare, Square, X, ArrowRightLeft } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { motion, AnimatePresence } from "framer-motion";

interface BatchActionBarProps {
  selectedCount: number;
  totalCount: number;
  onMoveClick: () => void;
  onMoveToProjectClick?: () => void;
  onDeleteClick: () => void;
  onSendToBlenderClick?: () => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  isAllSelected: boolean;
}

export function BatchActionBar({
  selectedCount,
  totalCount,
  onMoveClick,
  onMoveToProjectClick,
  onDeleteClick,
  onSendToBlenderClick,
  onSelectAll,
  onDeselectAll,
  isAllSelected,
}: BatchActionBarProps) {
  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          key="batch-action-bar"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50"
        >
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface-1)]/90 backdrop-blur-xl shadow-2xl ring-1 ring-white/10">
        {/* Count pill */}
        <div className="flex items-center gap-2 pr-3 border-r border-[var(--border-subtle)]">
          <span className="flex h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
            {selectedCount} of {totalCount} selected
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          {onSendToBlenderClick && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onSendToBlenderClick}
              className="flex items-center gap-1.5 text-xs bg-amber-500/15 hover:bg-amber-500 hover:text-black border border-amber-500/30 text-amber-300"
            >
              <BlenderIcon size={13} />
              <span>Send to Blender</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="secondary"
            onClick={onMoveClick}
            className="flex items-center gap-1.5 text-xs bg-[var(--surface-3)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] border border-[var(--border-default)]"
          >
            <FolderInput size={13} />
            <span>Move to Folder…</span>
          </Button>

          {onMoveToProjectClick && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onMoveToProjectClick}
              className="flex items-center gap-1.5 text-xs bg-[var(--surface-3)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] border border-[var(--border-default)]"
            >
              <ArrowRightLeft size={13} />
              <span>Move to Project…</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="danger"
            onClick={onDeleteClick}
            className="flex items-center gap-1.5 text-xs"
          >
            <Trash2 size={13} />
            <span>Delete Selected</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={isAllSelected ? onDeselectAll : onSelectAll}
            className="flex items-center gap-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          >
            {isAllSelected ? <CheckSquare size={13} /> : <Square size={13} />}
            <span>{isAllSelected ? "Deselect All" : "Select All"}</span>
          </Button>
        </div>

        {/* Clear selection */}
        <button
          type="button"
          onClick={onDeselectAll}
          title="Clear selection"
          className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-white/10 rounded-lg transition-colors ml-1"
        >
          <X size={14} />
        </button>
      </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
