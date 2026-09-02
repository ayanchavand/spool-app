import { useState, memo, useEffect, useRef } from "react";
import {
  Image as ImageIcon,
  Video,
  Sparkles,
  Check,
  Folder,
  MoreVertical,
  FolderInput,
  Trash2,
  Maximize2,
} from "lucide-react";
import type { OrganizerMediaItem } from "./types";
import { BlenderIcon } from "../../components/ui/BlenderIcon";

interface MediaCardProps {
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

export const MediaCard = memo(function MediaCard({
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
}: MediaCardProps) {
  const [showMenu, setShowMenu] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const prevSelected = useRef(isSelected);
  
  useEffect(() => {
    if (isSelected && !prevSelected.current && cardRef.current) {
      cardRef.current.classList.add('rv-select-ping');
      const timer = setTimeout(() => {
        cardRef.current?.classList.remove('rv-select-ping');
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
    <Video size={10} className="text-cyan-400" />
  ) : isGif ? (
    <Sparkles size={10} className="text-purple-400" />
  ) : (
    <ImageIcon size={10} className="text-emerald-400" />
  );

  return (
    <div
      ref={cardRef}
      style={{ '--stagger-index': Math.min(staggerIndex ?? 0, 15) } as React.CSSProperties}
      draggable
      onDragStart={handleDragStart}
      onClick={(e) => {
        // If clicking on checkbox or menu, don't trigger select
        onToggleSelect(item, e);
      }}
      className={`group relative flex flex-col rounded-xl border bg-[var(--surface-2)] overflow-hidden transition-all duration-150 select-none cursor-pointer rv-card-stagger ${
        isSelected
          ? "border-[var(--accent)] ring-2 ring-[var(--accent)] bg-[var(--accent)]/5 shadow-md -translate-y-0.5"
          : "border-[var(--border-subtle)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)] hover:-translate-y-0.5"
      }`}
    >
      {/* Thumbnail area */}
      <div className="relative aspect-square w-full bg-[var(--surface-4)] overflow-hidden flex items-center justify-center">
        {item.type === "image" || item.type === "gif" ? (
          <img
            src={item.thumbnailUrl ? `${item.thumbnailUrl}&size=300` : item.mediaUrl}
            alt={item.title}
            loading={isPriority ? "eager" : "lazy"}
            fetchPriority={isPriority ? "high" : "auto"}
            decoding="async"
            draggable={false}
            onError={(e) => {
              // If thumbnailUrl fails (e.g. unsupported format served as original), fall back to mediaUrl
              const target = e.currentTarget;
              if (target.src !== item.mediaUrl) {
                target.src = item.mediaUrl;
              }
            }}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none select-none"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center">
            {item.thumbnailUrl ? (
              <img
                src={`${item.thumbnailUrl}&size=300`}
                alt={item.title}
                loading={isPriority ? "eager" : "lazy"}
                fetchPriority={isPriority ? "high" : "auto"}
                decoding="async"
                draggable={false}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none select-none"
              />
            ) : (
              <Video size={28} className="text-[var(--text-tertiary)] opacity-40" />
            )}
            <span className="absolute bottom-2 right-2 p-1 rounded-md bg-black/60 backdrop-blur-sm text-white pointer-events-none">
              <Video size={12} />
            </span>
          </div>
        )}

        {/* Selection Checkbox */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(item, e);
          }}
          className={`absolute top-2 left-2 w-5 h-5 rounded-md flex items-center justify-center transition-all ${
            isSelected
              ? "bg-[var(--accent)] text-[var(--accent-text)] ring-1 ring-white/30"
              : "border border-white/60 bg-black/40 text-transparent opacity-0 group-hover:opacity-100 hover:border-white"
          }`}
        >
          <Check size={12} strokeWidth={3} className={isSelected ? "block" : "hidden"} />
        </div>

        {/* Quick Preview trigger */}
        <button
          type="button"
          title="Preview media"
          onClick={(e) => {
            e.stopPropagation();
            onClickItem(item);
          }}
          className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/50 hover:bg-black/80 text-white/80 hover:text-white backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <Maximize2 size={12} />
        </button>

        {/* Media type tag pill (icon-only) */}
        <div
          className="absolute bottom-2 left-2 flex items-center justify-center p-1 rounded-md bg-black/60 backdrop-blur-sm text-white/90"
          title={`Type: ${item.type}`}
        >
          {typeIcon}
        </div>
      </div>

      {/* Info footer */}
      <div className="p-2.5 flex flex-col justify-between flex-1 gap-1">
        <div className="flex items-start justify-between gap-1">
          <span className="font-medium text-xs text-[var(--text-primary)] truncate" title={item.filename}>
            {item.filename}
          </span>

          {/* 3-dot dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(!showMenu);
              }}
              className="p-1 hover:bg-white/10 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors opacity-0 group-hover:opacity-100"
            >
              <MoreVertical size={12} />
            </button>

            {showMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 bottom-full mb-1 w-44 rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xl p-1 z-30 font-sans text-xs space-y-0.5 rv-menu-enter">
                  {onSendToBlender && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowMenu(false);
                        onSendToBlender(item);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-amber-400 hover:bg-amber-500/10"
                    >
                      <BlenderIcon size={12} />
                      <span>Send to Blender</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowMenu(false);
                      onMoveSingle(item);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                  >
                    <FolderInput size={12} className="text-amber-400" />
                    <span>Move to Folder…</span>
                  </button>
                  {onMoveToProjectSingle && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowMenu(false);
                        onMoveToProjectSingle(item);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                    >
                      <FolderInput size={12} className="text-sky-400" />
                      <span>Move to Project…</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowMenu(false);
                      onDeleteSingle(item);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 size={12} />
                    <span>Delete</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Folder tag + File size */}
        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1 truncate max-w-[70%]" title={item.folderCategory}>
            <Folder size={10} className="text-amber-400 shrink-0" />
            <span className="truncate">{item.folderCategory || "Root"}</span>
          </span>
          <span>{formatBytes(item.sizeBytes)}</span>
        </div>
      </div>
    </div>
  );
}, (prev, next) => {
  // Custom comparator — only re-render when these change
  return (
    prev.item.id === next.item.id &&
    prev.item.thumbnailUrl === next.item.thumbnailUrl &&
    prev.item.mediaUrl === next.item.mediaUrl &&
    prev.item.filename === next.item.filename &&
    prev.item.folderCategory === next.item.folderCategory &&
    prev.item.sizeBytes === next.item.sizeBytes &&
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
