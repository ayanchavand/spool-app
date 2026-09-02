import { FolderInput, Trash2, CheckSquare, Square, X, ArrowRightLeft } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { motion, AnimatePresence, type Transition } from "framer-motion";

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

const appleSpring: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 24,
  mass: 0.85,
};

const appleExitSpring: Transition = {
  type: "spring",
  stiffness: 440,
  damping: 26,
  mass: 0.8,
};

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
          layout
          initial={{ opacity: 0, scale: 0.82, y: 35, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
          exit={{
            opacity: 0,
            scale: 0.75,
            y: 32,
            filter: "blur(8px)",
            transition: appleExitSpring,
          }}
          transition={appleSpring}
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 origin-bottom pointer-events-auto"
        >
          <motion.div
            layout
            transition={appleSpring}
            className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface-1)]/95 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] ring-1 ring-white/10"
          >
            {/* Count pill with dynamic spring number pop */}
            <motion.div layout className="flex items-center gap-2 pr-3 border-r border-[var(--border-subtle)]">
              <span className="flex h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={selectedCount}
                    initial={{ opacity: 0, y: -8, scale: 1.3 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.8 }}
                    transition={{ type: "spring", stiffness: 500, damping: 22 }}
                    className="text-[var(--accent)] font-bold inline-block"
                  >
                    {selectedCount}
                  </motion.span>
                </AnimatePresence>
                <span>of {totalCount} selected</span>
              </div>
            </motion.div>

            {/* Action buttons with spring micro-interactions */}
            <motion.div layout className="flex items-center gap-2">
              {onSendToBlenderClick && (
                <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={appleSpring}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onSendToBlenderClick}
                    className="flex items-center gap-1.5 text-xs bg-amber-500/15 hover:bg-amber-500 hover:text-black border border-amber-500/30 text-amber-300 shadow-sm"
                  >
                    <BlenderIcon size={13} />
                    <span>Send to Blender</span>
                  </Button>
                </motion.div>
              )}

              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={appleSpring}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onMoveClick}
                  className="flex items-center gap-1.5 text-xs bg-[var(--surface-3)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] border border-[var(--border-default)] shadow-sm"
                >
                  <FolderInput size={13} />
                  <span>Move to Folder…</span>
                </Button>
              </motion.div>

              {onMoveToProjectClick && (
                <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={appleSpring}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onMoveToProjectClick}
                    className="flex items-center gap-1.5 text-xs bg-[var(--surface-3)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] border border-[var(--border-default)] shadow-sm"
                  >
                    <ArrowRightLeft size={13} />
                    <span>Move to Project…</span>
                  </Button>
                </motion.div>
              )}

              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={appleSpring}>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={onDeleteClick}
                  className="flex items-center gap-1.5 text-xs shadow-sm"
                >
                  <Trash2 size={13} />
                  <span>Delete Selected</span>
                </Button>
              </motion.div>

              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={appleSpring}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={isAllSelected ? onDeselectAll : onSelectAll}
                  className="flex items-center gap-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                >
                  {isAllSelected ? <CheckSquare size={13} /> : <Square size={13} />}
                  <span>{isAllSelected ? "Deselect All" : "Select All"}</span>
                </Button>
              </motion.div>
            </motion.div>

            {/* Clear selection */}
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              transition={appleSpring}
              type="button"
              onClick={onDeselectAll}
              title="Clear selection (Esc)"
              className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-white/10 rounded-lg transition-colors ml-1 cursor-pointer"
            >
              <X size={14} />
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
