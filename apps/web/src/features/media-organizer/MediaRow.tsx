import { memo, useEffect, useRef } from "react";
import {
  Image as ImageIcon,
  Video,
  Sparkles,
  Check,
  Folder,
  FolderInput,
  Trash2,
  Maximize2,
} from "lucide-react";
import type { OrganizerMediaItem } from "./types";
import { BlenderIcon } from "../../components/ui/BlenderIcon";

interface MediaRowProps {
  staggerIndex?: number;
  isPriority?: boolean;
  item: OrganizerMediaItem;
  isSelected: boolean;
  onToggleSelect: (item: OrganizerMediaItem, e: React.MouseEvent) => void;
  onClickItem: (item: OrganizerMediaItem) => void;
  onMoveSingle: (item: OrganizerMediaItem) => void;
  onMoveToProjectSingle?: (item: OrganizerMediaItem) => void;
  onDeleteSingle: (item: OrganizerMediaItem) => void;
  onSendToBlender?: (item: OrganizerMediaItem) => void;
  onDragStart?: (item: OrganizerMediaItem, e: React.DragEvent) => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export const MediaRow = memo(function MediaRow({
  staggerIndex,
  isPriority = false,
  item,
  isSelected,
  onToggleSelect,
  onClickItem,
  onMoveSingle,
  onMoveToProjectSingle,
  onDeleteSingle,
  onSendToBlender,
  onDragStart,
}: MediaRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const prevSelected = useRef(isSelected);

  useEffect(() => {
    if (isSelected && !prevSelected.current && rowRef.current) {
      rowRef.current.classList.add('rv-select-ping');
      const timer = setTimeout(() => {
        rowRef.current?.classList.remove('rv-select-ping');
      }, 400);
      prevSelected.current = isSelected;
      return () => clearTimeout(timer);
    }
    prevSelected.current = isSelected;
  }, [isSelected]);

  const isVideo = item.type === "video";
  const isGif = item.type === "gif";

  const handleDragStart = (e: React.DragEvent) => {
    onDragStart?.(item, e);
  };

  const typeIcon = isVideo ? (
    <Video size={11} className="text-cyan-400" />
  ) : isGif ? (
    <Sparkles size={11} className="text-purple-400" />
  ) : (
    <ImageIcon size={11} className="text-emerald-400" />
  );

  return (
    <div
      ref={rowRef}
      style={{ '--stagger-index': Math.min(staggerIndex ?? 0, 20) } as React.CSSProperties}
      draggable
      onDragStart={handleDragStart}
      onClick={(e) => onToggleSelect(item, e)}
      className={`group flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-xs select-none cursor-pointer rv-card-stagger ${
        isSelected
          ? "border-[var(--accent)] bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)]"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Checkbox */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(item, e);
          }}
          className={`w-4 h-4 rounded-md flex items-center justify-center transition-all shrink-0 ${
            isSelected
              ? "bg-[var(--accent)] text-[var(--accent-text)]"
              : "border border-[var(--border-default)] bg-[var(--surface-4)] text-transparent group-hover:border-[var(--border-hover)]"
          }`}
        >
          <Check size={11} strokeWidth={3} className={isSelected ? "block" : "hidden"} />
        </div>

        {/* Thumbnail Preview */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            onClickItem(item);
          }}
          className="w-9 h-9 rounded-lg bg-[var(--surface-4)] overflow-hidden shrink-0 flex items-center justify-center relative cursor-pointer group-hover:ring-1 group-hover:ring-white/20"
        >
          {item.type === "image" || item.type === "gif" ? (
            <img
              src={item.thumbnailUrl ? `${item.thumbnailUrl}&size=80` : item.mediaUrl}
              alt={item.title}
              width={36}
              height={36}
              loading={isPriority ? "eager" : "lazy"}
              fetchPriority={isPriority ? "high" : "auto"}
              decoding="async"
              draggable={false}
              onError={(e) => {
                const target = e.currentTarget;
                if (target.src !== item.mediaUrl) target.src = item.mediaUrl;
              }}
              className="w-full h-full object-cover pointer-events-none select-none"
            />
          ) : item.thumbnailUrl ? (
            <img
              src={`${item.thumbnailUrl}&size=80`}
              alt={item.title}
              width={36}
              height={36}
              loading={isPriority ? "eager" : "lazy"}
              fetchPriority={isPriority ? "high" : "auto"}
              decoding="async"
              draggable={false}
              className="w-full h-full object-cover pointer-events-none select-none"
            />
          ) : (
            <Video size={14} className="text-[var(--text-tertiary)]" />
          )}
        </div>

        {/* Filename & Type */}
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-[var(--text-primary)] truncate" title={item.filename}>
              {item.filename}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--text-tertiary)]">
            <span className="flex items-center gap-1">
              {typeIcon}
              <span className="uppercase">{item.type}</span>
            </span>
            {item.width && item.height && (
              <span>
                {item.width}×{item.height}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Folder location & Size */}
      <div className="flex items-center gap-6 shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">
        <div className="hidden sm:flex items-center gap-1.5 max-w-[200px] truncate" title={item.folderCategory}>
          <Folder size={12} className="text-amber-400 shrink-0" />
          <span className="truncate">{item.folderCategory || "Root"}</span>
        </div>

        <span className="w-16 text-right text-[var(--text-tertiary)]">{formatBytes(item.sizeBytes)}</span>

        {/* Hover Quick Actions */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {onSendToBlender && (
            <button
              type="button"
              title="Send to Blender"
              onClick={(e) => {
                e.stopPropagation();
                onSendToBlender(item);
              }}
              className="p-1 hover:bg-amber-500/20 rounded text-amber-400 hover:text-amber-300 transition-colors"
            >
              <BlenderIcon size={13} />
            </button>
          )}
          <button
            type="button"
            title="Preview media"
            onClick={(e) => {
              e.stopPropagation();
              onClickItem(item);
            }}
            className="p-1 hover:bg-white/10 rounded text-[var(--text-secondary)] hover:text-white transition-colors"
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            title="Move to Folder"
            onClick={(e) => {
              e.stopPropagation();
              onMoveSingle(item);
            }}
            className="p-1 hover:bg-white/10 rounded text-amber-400 hover:text-amber-300 transition-colors"
          >
            <FolderInput size={13} />
          </button>
          {onMoveToProjectSingle && (
            <button
              type="button"
              title="Move to Project"
              onClick={(e) => {
                e.stopPropagation();
                onMoveToProjectSingle(item);
              }}
              className="p-1 hover:bg-white/10 rounded text-sky-400 hover:text-sky-300 transition-colors"
            >
              <FolderInput size={13} className="rotate-90" />
            </button>
          )}
          <button
            type="button"
            title="Delete file"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteSingle(item);
            }}
            className="p-1 hover:bg-red-500/20 rounded text-red-400 hover:text-red-300 transition-colors"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}, (prev, next) => {
  return (
    prev.item.id === next.item.id &&
    prev.item.thumbnailUrl === next.item.thumbnailUrl &&
    prev.item.mediaUrl === next.item.mediaUrl &&
    prev.item.filename === next.item.filename &&
    prev.item.folderCategory === next.item.folderCategory &&
    prev.item.sizeBytes === next.item.sizeBytes &&
    prev.item.width === next.item.width &&
    prev.item.height === next.item.height &&
    prev.isSelected === next.isSelected &&
    prev.onToggleSelect === next.onToggleSelect &&
    prev.onClickItem === next.onClickItem &&
    prev.onMoveSingle === next.onMoveSingle &&
    prev.onMoveToProjectSingle === next.onMoveToProjectSingle &&
    prev.onDeleteSingle === next.onDeleteSingle &&
    prev.onSendToBlender === next.onSendToBlender &&
    prev.onDragStart === next.onDragStart &&
    prev.staggerIndex === next.staggerIndex
  );
});
