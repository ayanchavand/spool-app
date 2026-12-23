import { useState, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Image as ImageIcon,
  Video,
  Sparkles,
  Check,
  MoreVertical,
  FolderInput,
  Trash2,
  Maximize2,
} from "lucide-react";
import type { OrganizerMediaItem } from "./types";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { motionPhysics, menuDropdownVariants } from "../../lib/motionTokens";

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
      title={item.filename}
      draggable
      onDragStart={handleDragStart}
      className="relative aspect-square w-full"
    >
      <motion.div
        whileTap={{ scale: 0.98 }}
        transition={motionPhysics.snappy}
        onClick={(e) => {
          onToggleSelect(item, e);
        }}
        className={`group relative h-full w-full rounded-xl border bg-[var(--surface-2)] overflow-hidden select-none cursor-pointer transition-[border-color,box-shadow,transform] duration-150 ${
          isSelected
            ? "border-[var(--accent)] ring-2 ring-[var(--accent)] bg-[var(--accent)]/10 shadow-lg scale-[0.98]"
            : "border-[var(--border-subtle)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)] hover:scale-[1.02]"
        }`}
      >
        {/* Media Image or Video preview */}
        {item.type === "image" || item.type === "gif" ? (
          <img
            src={item.thumbnailUrl ? `${item.thumbnailUrl}&size=300` : item.mediaUrl}
            alt={item.title}
            loading={isPriority ? "eager" : "lazy"}
            fetchPriority={isPriority ? "high" : "auto"}
            decoding="async"
            draggable={false}
            onError={(e) => {
              const target = e.currentTarget;
              if (target.src !== item.mediaUrl) {
                target.src = item.mediaUrl;
              }
            }}
            className="w-full h-full object-cover pointer-events-none select-none transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-black/40">
            {item.thumbnailUrl ? (
              <img
                src={`${item.thumbnailUrl}&size=300`}
                alt={item.title}
                loading={isPriority ? "eager" : "lazy"}
                fetchPriority={isPriority ? "high" : "auto"}
                decoding="async"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none select-none transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <Video size={28} className="text-[var(--text-tertiary)] opacity-40" />
            )}
          </div>
        )}

        {/* Top-Left Selection Checkbox */}
        <div
          role="checkbox"
          aria-checked={isSelected}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(item, e);
          }}
          className={`absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center transition-all cursor-pointer ${
            isSelected
              ? "bg-[var(--accent)] text-[var(--accent-text)] ring-1 ring-white/30 shadow-md opacity-100"
              : "rv-on-dark border border-white/60 bg-black/50 text-transparent opacity-0 group-hover:opacity-100 hover:border-white"
          } rv-stylus-reveal`}
          data-stylus-reveal="true"
        >
          <AnimatePresence>
            {isSelected && (
              <motion.div
                initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={motionPhysics.bouncy}
              >
                <Check size={14} strokeWidth={3} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Right Quick Actions (Preview + Menu) */}
        <div
          className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity rv-stylus-reveal"
          data-stylus-reveal="true"
        >
          <button
            type="button"
            title="Preview media"
            onClick={(e) => {
              e.stopPropagation();
              onClickItem(item);
            }}
            className="rv-on-dark p-1.5 rounded-lg bg-black/60 hover:bg-black/90 text-white/80 hover:text-white backdrop-blur-md shadow-sm transition-colors cursor-pointer"
          >
            <Maximize2 size={12} />
          </button>

          {/* 3-dot dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(!showMenu);
              }}
              className="rv-on-dark p-1.5 rounded-lg bg-black/60 hover:bg-black/90 text-white/80 hover:text-white backdrop-blur-md shadow-sm transition-colors cursor-pointer"
            >
              <MoreVertical size={12} />
            </button>

            <AnimatePresence>
              {showMenu && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShowMenu(false)} />
                  <motion.div
                    variants={menuDropdownVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="absolute right-0 top-full mt-1 w-44 rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xl p-1 z-30 font-sans text-xs space-y-0.5"
                  >
                    {onSendToBlender && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowMenu(false);
                          onSendToBlender(item);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--accent)] hover:bg-[var(--accent-subtle)] cursor-pointer"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
                    >
                      <FolderInput size={12} className="text-[var(--accent)]" />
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
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Delete</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Bottom-Left Media Type Badge */}
        <div
          className="rv-on-dark absolute bottom-2 left-2 flex items-center justify-center p-1 rounded-md bg-black/60 backdrop-blur-sm text-white/90 shadow-sm"
          title={`Type: ${item.type}`}
        >
          {typeIcon}
        </div>
      </motion.div>
    </div>
  );
}, (prev, next) => {
  return (
    prev.item.id === next.item.id &&
    prev.item.thumbnailUrl === next.item.thumbnailUrl &&
    prev.item.mediaUrl === next.item.mediaUrl &&
    prev.item.filename === next.item.filename &&
    prev.item.type === next.item.type &&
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
