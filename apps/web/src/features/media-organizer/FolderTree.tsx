import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Plus,
  Edit2,
  Trash2,
  Image as ImageIcon,
  Video,
  Sparkles,
  Inbox,
  Layers,
  FileText,
  Tag,
} from "lucide-react";
import type { MediaFolderNode } from "@reference-vault/shared";
import type { MediaTypeFilter, SmartBucketFilter } from "./types";

interface FolderTreeProps {
  folders: MediaFolderNode[];
  activePath: string | null;
  activeSmartBucket: SmartBucketFilter;
  mediaTypeFilter: MediaTypeFilter;
  uncategorizedCount: number;
  totalFileCount: number;
  onSelectFolder: (path: string) => void;
  onSelectSmartBucket: (bucket: SmartBucketFilter) => void;
  onCreateSubfolder: (parentPath: string) => void;
  onRenameFolder: (folderPath: string, currentName: string) => void;
  onDeleteFolder: (folder: MediaFolderNode) => void;
  onDropMediaToFolder: (targetFolderPath: string, mediaPaths: string[]) => void;
  onMoveFolderToFolder: (sourceFolderPath: string, targetFolderPath: string) => void;
}

export function FolderTree({
  folders,
  activePath,
  activeSmartBucket,
  mediaTypeFilter,
  uncategorizedCount,
  totalFileCount,
  onSelectFolder,
  onSelectSmartBucket,
  onCreateSubfolder,
  onRenameFolder,
  onDeleteFolder,
  onDropMediaToFolder,
  onMoveFolderToFolder,
}: FolderTreeProps) {
  const visibleFolders = folders;

  return (
    <div className="flex flex-col h-full overflow-y-auto pr-1 select-none font-sans text-xs space-y-3">
      {/* Smart Buckets */}
      <div className="space-y-1">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] px-2 py-1 font-semibold">
          Views & Triage
        </div>

        {/* All Files */}
        <button
          type="button"
          onClick={() => onSelectSmartBucket("all")}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-all cursor-pointer ${
            activeSmartBucket === "all"
              ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Layers size={14} className={activeSmartBucket === "all" ? "text-inherit" : "text-[var(--text-secondary)]"} />
            <span>All Media</span>
          </div>
          <span className={`font-mono text-[10px] ${activeSmartBucket === "all" ? "opacity-90" : "opacity-60"}`}>{totalFileCount}</span>
        </button>

        {/* Loose / Uncategorized */}
        <button
          type="button"
          onClick={() => onSelectSmartBucket("uncategorized")}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-all cursor-pointer ${
            activeSmartBucket === "uncategorized"
              ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Inbox size={14} className={activeSmartBucket === "uncategorized" ? "text-inherit" : "text-[var(--text-secondary)]"} />
            <span>Uncategorized Root</span>
          </div>
          <span
            className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full ${
              uncategorizedCount > 0
                ? activeSmartBucket === "uncategorized"
                  ? "bg-[var(--accent-text)]/20 text-inherit font-bold border border-[var(--accent-text)]/25"
                  : "bg-[var(--accent-muted)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]"
                : "opacity-60"
            }`}
          >
            {uncategorizedCount}
          </span>
        </button>
      </div>

      <div className="h-px bg-[var(--border-subtle)] my-1" />

      {/* Directory Hierarchy */}
      <div className="space-y-1">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
            Folders
          </span>
        </div>

        {visibleFolders.map((rootNode) => (
          <FolderTreeNodeItem
            key={rootNode.path}
            node={rootNode}
            depth={0}
            activePath={activeSmartBucket === null ? activePath : null}
            onSelectFolder={(p) => {
              onSelectFolder(p);
            }}
            onCreateSubfolder={onCreateSubfolder}
            onRenameFolder={onRenameFolder}
            onDeleteFolder={onDeleteFolder}
            onDropMediaToFolder={onDropMediaToFolder}
            onMoveFolderToFolder={onMoveFolderToFolder}
          />
        ))}
      </div>
    </div>
  );
}

interface FolderTreeNodeItemProps {
  node: MediaFolderNode;
  depth: number;
  activePath: string | null;
  onSelectFolder: (path: string) => void;
  onCreateSubfolder: (parentPath: string) => void;
  onRenameFolder: (folderPath: string, currentName: string) => void;
  onDeleteFolder: (folder: MediaFolderNode) => void;
  onDropMediaToFolder: (targetFolderPath: string, mediaPaths: string[]) => void;
  onMoveFolderToFolder: (sourceFolderPath: string, targetFolderPath: string) => void;
}

function FolderTreeNodeItem({
  node,
  depth,
  activePath,
  onSelectFolder,
  onCreateSubfolder,
  onRenameFolder,
  onDeleteFolder,
  onDropMediaToFolder,
  onMoveFolderToFolder,
}: FolderTreeNodeItemProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const isActive = activePath === node.path;
  const hasChildren = node.subfolders && node.subfolders.length > 0;

  const getFolderIcon = () => {
    return isExpanded ? (
      <FolderOpen size={13} className={isActive ? "text-inherit" : "text-[var(--text-secondary)] shrink-0"} />
    ) : (
      <Folder size={13} className={isActive ? "text-inherit" : "text-[var(--text-secondary)] shrink-0"} />
    );
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    const payload = JSON.stringify({ type: "folder", folderPath: node.path, folderName: node.name });
    e.dataTransfer.setData("application/json", payload);
    e.dataTransfer.setData("application/x-refvault-item", "true");
    e.dataTransfer.setData("application/x-refvault-folder", payload);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = () => {
    setIsDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    try {
      const dataJson =
        e.dataTransfer.getData("application/x-refvault-folder") ||
        e.dataTransfer.getData("application/x-refvault-media") ||
        e.dataTransfer.getData("application/json");
      if (dataJson) {
        const payload = JSON.parse(dataJson);

        if (payload.type === "folder" && payload.folderPath) {
          const sourcePath = payload.folderPath;
          const targetPath = node.path;

          // Prevent dropping into self or into its own subdirectories
          if (sourcePath === targetPath || targetPath.startsWith(sourcePath + "/")) {
            return;
          }

          // Prevent dropping if it's already directly inside this target folder
          const currentParent = sourcePath.substring(0, sourcePath.lastIndexOf("/"));
          if (currentParent === targetPath) {
            return;
          }

          onMoveFolderToFolder(sourcePath, targetPath);
          return;
        }

        if (payload.mediaPaths && Array.isArray(payload.mediaPaths) && payload.mediaPaths.length > 0) {
          onDropMediaToFolder(node.path, payload.mediaPaths);
        }
      }
    } catch {}
  };

  return (
    <div className="flex flex-col">
      <div
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`group relative flex items-center justify-between rounded-lg px-2 py-1 transition-all cursor-pointer ${
          isDragging
            ? "opacity-40 scale-[0.98] border border-dashed border-[var(--border-strong)]"
            : isDragOver
            ? "ring-2 ring-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent-text)] scale-[1.02]"
            : isActive
            ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
        }`}
        style={{
          paddingLeft: `${Math.max(6, depth * 14 + 6)}px`,
          ...(isDragOver ? { animation: 'rv-drop-glow 1s ease-in-out infinite' } : {}),
        }}
        onClick={() => onSelectFolder(node.path)}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsExpanded(!isExpanded);
              }}
              className="p-0.5 hover:bg-white/10 rounded transition-colors text-inherit opacity-70 hover:opacity-100"
            >
              <motion.span
                animate={{ rotate: isExpanded ? 90 : 0 }}
                transition={{ duration: 0.15 }}
                className="flex items-center"
              >
                <ChevronRight size={12} />
              </motion.span>
            </button>
          ) : (
            <span className="w-3" />
          )}

          {getFolderIcon()}

          <span className="truncate text-xs tracking-tight capitalize">{node.name}</span>

          {node.attributes && Object.keys(node.attributes).length > 0 ? (
            <span
              title={`Custom Attributes: ${Object.entries(node.attributes)
                .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
                .join(" | ")}`}
              className={`ml-1 flex items-center shrink-0 ${
                isActive ? "text-[var(--accent-text)] opacity-90" : "text-emerald-400"
              }`}
            >
              <Tag size={11} />
            </span>
          ) : node.hasMetadata ? (
            <span
              title={node.description ? `${node.description}` : "Has folder notes & sources"}
              className={`ml-1 flex items-center shrink-0 ${
                isActive ? "text-[var(--accent-text)] opacity-90" : "text-[var(--text-tertiary)]"
              }`}
            >
              <FileText size={11} />
            </span>
          ) : null}
        </div>

        {/* Count badge & Action Buttons */}
        <div className="flex items-center gap-1 shrink-0 ml-1">
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity">
            <button
              type="button"
              title={`Create subfolder inside "${node.name}"`}
              onClick={(e) => {
                e.stopPropagation();
                onCreateSubfolder(node.path);
              }}
              className={`p-1 rounded text-inherit transition-colors ${
                isActive ? "hover:bg-[var(--accent-text)]/20" : "hover:bg-[var(--surface-3)]"
              }`}
            >
              <Plus size={11} />
            </button>

            <button
              type="button"
              title={`Rename "${node.name}"`}
              onClick={(e) => {
                e.stopPropagation();
                onRenameFolder(node.path, node.name);
              }}
              className={`p-1 rounded text-inherit transition-colors ${
                isActive ? "hover:bg-[var(--accent-text)]/20" : "hover:bg-[var(--surface-3)]"
              }`}
            >
              <Edit2 size={11} />
            </button>

            <button
              type="button"
              title={`Delete folder "${node.name}"`}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteFolder(node);
              }}
              className="p-1 hover:bg-rose-500/30 text-rose-400 hover:text-rose-300 rounded transition-colors"
            >
              <Trash2 size={11} />
            </button>
          </div>

          <span
            className={`font-mono text-[10px] opacity-70 group-hover:opacity-40 transition-opacity ${
              node.fileCount > 0 ? "" : "text-[var(--text-ghost)]"
            }`}
          >
            {node.fileCount}
          </span>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {hasChildren && isExpanded && (
          <motion.div
            key="children"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="flex flex-col overflow-hidden"
          >
            {node.subfolders.map((child) => (
              <FolderTreeNodeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                activePath={activePath}
                onSelectFolder={onSelectFolder}
                onCreateSubfolder={onCreateSubfolder}
                onRenameFolder={onRenameFolder}
                onDeleteFolder={onDeleteFolder}
                onDropMediaToFolder={onDropMediaToFolder}
                onMoveFolderToFolder={onMoveFolderToFolder}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
