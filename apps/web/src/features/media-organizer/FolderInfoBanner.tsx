import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileText,
  Link as LinkIcon,
  ExternalLink,
  Edit3,
  Plus,
  ChevronDown,
} from "lucide-react";
import type { FolderMetadata } from "@reference-vault/shared";

interface FolderInfoBannerProps {
  folderPath: string;
  folderName: string;
  metadata?: FolderMetadata | null;
  onEdit: () => void;
}

export function FolderInfoBanner({
  folderPath,
  folderName,
  metadata,
  onEdit,
}: FolderInfoBannerProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const hasDescription = !!metadata?.description?.trim();
  const sources = metadata?.sources || [];
  const hasSources = sources.length > 0;
  const hasContent = hasDescription || hasSources;

  if (!hasContent) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="mb-3 p-2.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-2)]/50 hover:bg-[var(--surface-2)] transition-all flex items-center justify-between gap-3 group"
      >
        <div className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
          <FileText size={13} className="text-[var(--accent)] opacity-70" />
          <span>No folder description or source links added yet.</span>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="rv-btn rv-btn-secondary rv-btn-xs flex items-center gap-1.5 text-xs font-medium"
        >
          <Plus size={12} className="text-[var(--accent)]" />
          <span>Add notes & sources</span>
        </button>
      </motion.div>
    );
  }

  const descText = metadata?.description || "";
  const isLongDescription = descText.length > 180 || descText.includes("\n");

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="mb-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3 text-xs shadow-xs transition-all space-y-2.5"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
          <FileText size={13} className="text-[var(--accent)] shrink-0" />
          <span>Folder Notes & Sources</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onEdit}
            className="rv-btn rv-btn-ghost rv-btn-xs text-[11px] flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            title="Edit folder description & sources"
          >
            <Edit3 size={11} className="text-[var(--accent)]" />
            <span>Edit</span>
          </button>

          {isLongDescription && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              title={isExpanded ? "Collapse notes" : "Expand full notes"}
            >
              <motion.span
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.2 }}
                className="flex items-center"
              >
                <ChevronDown size={14} />
              </motion.span>
            </button>
          )}
        </div>
      </div>

      {/* Description Text */}
      {hasDescription && (
        <div className="text-[var(--text-primary)] text-xs leading-relaxed whitespace-pre-line font-sans">
          <AnimatePresence mode="wait" initial={false}>
            {isExpanded || !isLongDescription ? (
              <motion.div
                key="expanded"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                {descText}
              </motion.div>
            ) : (
              <motion.div
                key="collapsed"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="line-clamp-2"
              >
                {descText}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Source Links Pills */}
      {hasSources && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-ghost)] mr-1 flex items-center gap-1">
            <LinkIcon size={10} /> Sources:
          </span>
          {sources.map((src) => (
            <div
              key={src.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--surface-3)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-muted)] transition-all text-[11px]"
            >
              <span className="font-medium text-[var(--text-secondary)]">{src.title}</span>
              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--accent)] hover:underline flex items-center gap-0.5 ml-0.5"
                  title={`Open link: ${src.url}`}
                >
                  <ExternalLink size={10} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
