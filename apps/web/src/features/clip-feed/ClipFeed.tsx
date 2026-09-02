import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { deleteMedia, deleteClip, deleteVideo, updateMediaTags, ApiError } from "../../lib/api";
import { EmptyState } from "../../components/ui/EmptyState";
import { TagInput, getTagColorClass } from "../../components/ui/TagInput";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { PaletteViewerModal } from "./PaletteViewerModal";
import { Film, Loader2, ArrowUp, Shield } from "lucide-react";
import { motionPhysics, mediaCardVariants } from "../../lib/motionTokens";

// ── Decomposed components ──────────────────────────────────────────────
import { FeedToolbar } from "./FeedToolbar";
import { FeedFilterBar } from "./FeedFilterBar";
import { FeedSearchBar } from "./FeedSearchBar";
import { FeedCard } from "./FeedCard";
import { FeedSkeleton } from "./FeedSkeleton";
import { ImmersiveFeedView } from "./ImmersiveFeedView";
import { MediaLightbox } from "./MediaLightbox";
import { ToastStack } from "./ToastStack";
import { CensorModal } from "../censor/CensorModal";

// ── Hooks ──────────────────────────────────────────────────────────────
import { useMediaFeed, INITIAL_BATCH_SIZE } from "./hooks/useMediaFeed";
import { useToastQueue } from "./hooks/useToastQueue";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { useFeature } from "../../lib/featuresContext";

// ── Types & utilities ──────────────────────────────────────────────────
import type { FeedMediaItem } from "./types";

interface ClipFeedProps {
  rootPath: string;
}

// Re-export types for backward compat (other code may import from here)
export type { FeedMediaType, GridDensity, SortOption, FeedMediaItem } from "./types";
export { getInitialAspectRatio } from "./utils";

const densityClasses = {
  compact: "columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-3 space-y-3",
  balanced: "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5 gap-4 space-y-4",
  showcase: "columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6",
};

export function ClipFeed({ rootPath }: ClipFeedProps) {
  // ── Data & filter state (extracted into hook) ──
  const feed = useMediaFeed({ rootPath });
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
  const censoringEnabled = useFeature("censoring");

  // ── Toast system ──
  const { toasts, addToast, dismissToast } = useToastQueue();

  // ── Modal / UI state ──
  const [activeModalItem, setActiveModalItem] = useState<FeedMediaItem | null>(null);
  const [paletteModalItem, setPaletteModalItem] = useState<FeedMediaItem | null>(null);
  const [censorModalItem, setCensorModalItem] = useState<FeedMediaItem | null>(null);
  const [globalMuted, setGlobalMuted] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // ── Tag editor state ──
  const [showTagModal, setShowTagModal] = useState(false);
  const [activeTagItem, setActiveTagItem] = useState<FeedMediaItem | null>(null);
  const [editingTags, setEditingTags] = useState<string[]>([]);
  const [isSavingTags, setIsSavingTags] = useState(false);

  // ── Refs ──
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);

  // ── Lightbox navigation ──
  const activeModalIndex = useMemo(() => {
    if (!activeModalItem) return -1;
    return feed.filteredItems.findIndex((item) => item.id === activeModalItem.id);
  }, [activeModalItem, feed.filteredItems]);

  const handlePrevItem = useCallback(() => {
    const fi = feed.filteredItems;
    if (activeModalIndex > 0) setActiveModalItem(fi[activeModalIndex - 1]!);
    else if (fi.length > 0) setActiveModalItem(fi[fi.length - 1]!);
  }, [activeModalIndex, feed.filteredItems]);

  const handleNextItem = useCallback(() => {
    const fi = feed.filteredItems;
    if (activeModalIndex >= 0 && activeModalIndex < fi.length - 1) setActiveModalItem(fi[activeModalIndex + 1]!);
    else if (fi.length > 0) setActiveModalItem(fi[0]!);
  }, [activeModalIndex, feed.filteredItems]);

  // ── Scroll top listener ──
  useEffect(() => {
    const handler = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener("scroll", handler, { passive: true });
    return () => window.removeEventListener("scroll", handler);
  }, []);

  // ── Global '/' to focus search ──
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // ── Sync video playback rate ──
  useEffect(() => {
    if (modalVideoRef.current) modalVideoRef.current.playbackRate = playbackRate;
  }, [playbackRate, activeModalItem]);

  // ── Infinite scroll trigger ──
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || feed.visibleLimit >= feed.filteredItems.length) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) feed.loadMore(); },
      { rootMargin: "600px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [feed.visibleLimit, feed.filteredItems.length, feed.loadMore]);

  // ── Handlers ──
  const handleCopyPath = useCallback((path: string) => {
    navigator.clipboard.writeText(path);
    addToast(`Copied path: ${path.split("/").pop() || path}`, "success");
  }, [addToast]);

  const handleOpenTagEditor = useCallback((item: FeedMediaItem) => {
    setActiveTagItem(item);
    setEditingTags(item.tags || []);
    setShowTagModal(true);
  }, []);

  const handleClickCard = useCallback((item: FeedMediaItem) => {
    setActiveModalItem(item);
  }, []);

  const handleClickPalette = useCallback((item: FeedMediaItem) => {
    setPaletteModalItem(item);
  }, []);

  const handleClickCensor = useCallback((item: FeedMediaItem) => {
    setCensorModalItem(item);
  }, []);

  const handleCardSelectTag = useCallback((tag: string) => {
    feed.setSelectedTag(tag);
    feed.setVisibleLimit(INITIAL_BATCH_SIZE);
  }, [feed]);

  const handleSendCardToBlender = useCallback((item: FeedMediaItem) => {
    sendToBlenderWorkspace({
      rootPath,
      mediaPath: item.mediaPath,
      title: item.title,
      mediaType: item.mediaType,
    });
  }, [sendToBlenderWorkspace, rootPath]);

  const handleToggleGlobalMute = useCallback(() => {
    setGlobalMuted((m) => !m);
  }, []);

  const handleSaveTags = async () => {
    if (!activeTagItem) return;
    setIsSavingTags(true);
    try {
      const res = await updateMediaTags({
        rootPath,
        mediaRelativePath: activeTagItem.mediaPath,
        tags: editingTags,
      });
      feed.setItems((prev) =>
        prev.map((i) => (i.id === activeTagItem.id ? { ...i, tags: res.tags } : i))
      );
      addToast(`Tags updated for "${activeTagItem.title}"`, "success");
      setShowTagModal(false);
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : "Failed to update tags.", "error");
    } finally {
      setIsSavingTags(false);
    }
  };

  // ── Pending deletions queue for instant delete & undo ──
  interface PendingDeletion {
    item: FeedMediaItem;
    companionItems: FeedMediaItem[];
    index: number;
    timer: ReturnType<typeof setTimeout>;
    toastId: number;
  }
  const pendingDeletionsRef = useRef<Map<string, PendingDeletion>>(new Map());

  // Function to commit backend delete
  const commitBackendDelete = useCallback(
    async (item: FeedMediaItem) => {
      try {
        if (item.mediaType === "clip") {
          if (item.videoRelPath) {
            await deleteClip({
              rootPath,
              videoRelativePath: item.videoRelPath,
              clipMediaPath: item.mediaPath,
            });
          }
        } else if (item.mediaType === "video") {
          await deleteVideo({ rootPath, videoRelativePath: item.mediaPath });
        } else {
          await deleteMedia({ rootPath, mediaRelativePath: item.mediaPath });
        }
      } catch (err) {
        addToast(
          err instanceof ApiError ? err.message : "Failed to delete file from disk.",
          "error"
        );
      }
    },
    [rootPath, addToast]
  );

  // Undo delete handler
  const handleUndoDelete = useCallback(
    (itemId: string) => {
      const pending = pendingDeletionsRef.current.get(itemId);
      if (!pending) return;

      clearTimeout(pending.timer);
      dismissToast(pending.toastId);
      pendingDeletionsRef.current.delete(itemId);

      // Restore items back to feed
      feed.setItems((prev) => {
        const newItems = [...prev];
        const toRestore = [pending.item, ...pending.companionItems];
        const insertIdx = Math.min(pending.index, newItems.length);
        newItems.splice(insertIdx, 0, ...toRestore);
        return newItems;
      });

      addToast(`Restored "${pending.item.title}"`, "success", 2500);
    },
    [dismissToast, addToast, feed]
  );

  // Instant delete handler
  const handleInstantDelete = useCallback(
    (item: FeedMediaItem) => {
      if (pendingDeletionsRef.current.has(item.id)) return;

      const targetBase = item.mediaPath.replace(/_censored(?=\.[^.]+$)/i, "");
      let companionItems: FeedMediaItem[] = [];
      let itemIndex = 0;

      feed.setItems((prev) => {
        itemIndex = prev.findIndex((i) => i.id === item.id);
        companionItems = prev.filter(
          (i) => i.id !== item.id && i.mediaPath.replace(/_censored(?=\.[^.]+$)/i, "") === targetBase
        );
        return prev.filter((i) => {
          if (i.id === item.id) return false;
          return i.mediaPath.replace(/_censored(?=\.[^.]+$)/i, "") !== targetBase;
        });
      });

      if (activeModalItem?.id === item.id) {
        const fi = feed.filteredItems.filter((i) => i.id !== item.id);
        if (fi.length > 0) {
          const nextIdx = Math.min(activeModalIndex, fi.length - 1);
          setActiveModalItem(fi[nextIdx] || null);
        } else {
          setActiveModalItem(null);
        }
      }
      if (paletteModalItem?.id === item.id) setPaletteModalItem(null);
      if (censorModalItem?.id === item.id) setCensorModalItem(null);

      const timer = setTimeout(() => {
        commitBackendDelete(item);
        pendingDeletionsRef.current.delete(item.id);
      }, 6000);

      const toastId = addToast(`Deleted "${item.title}"`, "info", 6000, {
        label: "Undo",
        onClick: () => handleUndoDelete(item.id),
      });

      pendingDeletionsRef.current.set(item.id, {
        item,
        companionItems,
        index: itemIndex >= 0 ? itemIndex : 0,
        timer,
        toastId,
      });
    },
    [
      feed,
      activeModalItem,
      paletteModalItem,
      censorModalItem,
      activeModalIndex,
      addToast,
      handleUndoDelete,
      commitBackendDelete,
    ]
  );

  // Global Ctrl+Z / Cmd+Z shortcut to undo last deletion
  useEffect(() => {
    function handleGlobalUndoKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;

        const pendingList = Array.from(pendingDeletionsRef.current.values());
        if (pendingList.length > 0) {
          e.preventDefault();
          const lastPending = pendingList[pendingList.length - 1];
          if (lastPending) {
            handleUndoDelete(lastPending.item.id);
          }
        }
      }
    }
    window.addEventListener("keydown", handleGlobalUndoKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalUndoKeyDown);
  }, [handleUndoDelete]);

  // Flush pending deletions on unmount or before page unload
  useEffect(() => {
    const flushPending = () => {
      pendingDeletionsRef.current.forEach((pending) => {
        clearTimeout(pending.timer);
        commitBackendDelete(pending.item);
      });
      pendingDeletionsRef.current.clear();
    };
    window.addEventListener("beforeunload", flushPending);
    return () => {
      window.removeEventListener("beforeunload", flushPending);
      flushPending();
    };
  }, [commitBackendDelete]);

  // ── Render ──
  return (
    <div className="flex flex-col flex-1 min-h-0 w-full space-y-6 animate-[rv-fade-up_0.35s_ease-out_both]">

      {/* Toolbar */}
      <FeedToolbar
        totalVisible={feed.visibleItems.length}
        totalFiltered={feed.filteredItems.length}
        gridDensity={feed.gridDensity}
        setGridDensity={feed.setGridDensity}
        sortOption={feed.sortOption}
        setSortOption={feed.setSortOption}
        feedViewMode={feed.feedViewMode}
        onChangeFeedViewMode={feed.handleFeedViewModeChange}
        onShuffle={feed.handleShuffle}
        onRefresh={feed.handleRefresh}
        isLoading={feed.isLoading}
        libraryConfig={feed.libraryConfig}
      />

      {/* Active Privacy Shield Banner (Configured in Settings) */}
      {censoringEnabled && feed.onlyCensored && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-cyan-300 text-xs font-mono shadow-[0_0_15px_rgba(6,182,212,0.15)] animate-[rv-fade-in_0.2s_ease-out]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              <strong>Strict Privacy Mode Active:</strong> Displaying only AI-censored protected images ({feed.censoredCount} total). Uncensored originals are hidden (configured in Settings).
            </span>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <FeedFilterBar
        filterType={feed.filterType}
        setFilterType={feed.setFilterType}
        onlyFavorites={feed.onlyFavorites}
        setOnlyFavorites={feed.setOnlyFavorites}
        selectedTag={feed.selectedTag}
        setSelectedTag={feed.setSelectedTag}
        selectedAttributes={feed.selectedAttributes}
        onToggleAttributeFilter={feed.handleToggleAttributeFilter}
        onClearAttributeFilter={feed.handleClearAttributeFilter}
        libraryConfig={feed.libraryConfig}
        searchQuery={feed.searchQuery}
        counts={feed.counts}
        allTags={feed.allTags}
        hasActiveFilters={feed.hasActiveFilters}
        onClearAll={feed.handleClearAllFilters}
        onResetVisibleLimit={() => feed.setVisibleLimit(INITIAL_BATCH_SIZE)}
      />

      {/* Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <FeedSearchBar
          searchQuery={feed.searchQuery}
          setSearchQuery={feed.setSearchQuery}
        />
      </div>

      {/* Loading state — skeleton instead of bare spinner */}
      {feed.isLoading && <FeedSkeleton density={feed.gridDensity} />}

      {/* Error state */}
      {!feed.isLoading && feed.error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-rose-300" role="alert">
          <p className="font-mono text-xs uppercase tracking-wider font-semibold">Error Loading Feed</p>
          <p className="mt-2 text-sm text-white/70">{feed.error}</p>
          <button
            onClick={() => feed.loadFeedData()}
            className="mt-4 rounded-lg bg-rose-500/20 border border-rose-500/40 px-4 py-2 font-mono text-xs text-white hover:bg-rose-500/30 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!feed.isLoading && !feed.error && feed.filteredItems.length === 0 && (
        <EmptyState
          icon={censoringEnabled && feed.onlyCensored ? <Shield className="text-cyan-400" /> : <Film />}
          title={censoringEnabled && feed.onlyCensored ? "No censored images found" : "No media items found"}
          description={
            censoringEnabled && feed.onlyCensored
              ? "No protected image copies were found in this library. Open any image in Lightbox to apply Censor Studio protection, or configure automatic filters in Settings."
              : feed.hasActiveFilters
              ? "No items match your current filter or search criteria."
              : "No media items or clips were found in this library."
          }
        />
      )}

      {/* Main content */}
      {!feed.isLoading && !feed.error && feed.visibleItems.length > 0 && (
        <>
          {feed.feedViewMode === "feed" ? (
            <ImmersiveFeedView
              items={feed.visibleItems}
              favorites={feed.favorites}
              globalMuted={globalMuted}
              onToggleFavorite={feed.handleToggleFavorite}
              onToggleGlobalMute={handleToggleGlobalMute}
              onOpenTagEditor={handleOpenTagEditor}
              onOpenPalette={handleClickPalette}
              onOpenLightbox={handleClickCard}
              onCopyPath={handleCopyPath}
              onSelectTag={handleCardSelectTag}
              onDeleteRequest={handleInstantDelete}
            />
          ) : (
            <div className={densityClasses[feed.gridDensity]}>
              <AnimatePresence>
                {feed.visibleItems.map((item, index) => (
                  <motion.div
                    key={item.id}
                    variants={mediaCardVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    transition={{
                      ...motionPhysics.fluid,
                      delay: Math.min(index * 0.015, 0.25),
                    }}
                    className="break-inside-avoid"
                  >
                    <FeedCard
                      item={item}
                      globalMuted={globalMuted}
                      isFavorite={feed.favorites.has(item.id)}
                      onToggleFavorite={feed.handleToggleFavorite}
                      onToggleGlobalMute={handleToggleGlobalMute}
                      onClickCard={handleClickCard}
                      onClickPalette={handleClickPalette}
                      onClickCensor={censoringEnabled ? handleClickCensor : undefined}
                      onSelectTag={handleCardSelectTag}
                      onCopyPath={handleCopyPath}
                      onOpenTagEditor={handleOpenTagEditor}
                      onSendToBlender={handleSendCardToBlender}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}

          {/* Infinite scroll trigger */}
          {feed.visibleLimit < feed.filteredItems.length && (
            <div ref={loadMoreRef} className="flex flex-col items-center justify-center py-10">
              <button
                onClick={feed.loadMore}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] px-6 py-2.5 font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition shadow-[var(--shadow-md)] cursor-pointer"
              >
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
                Load More ({feed.filteredItems.length - feed.visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Back to top */}
      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          title="Back to Top"
          aria-label="Scroll back to top"
          className="fixed bottom-6 right-6 z-50 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-[var(--shadow-glow-md)] transition-all hover:scale-110 active:scale-95 cursor-pointer"
        >
          <ArrowUp className="h-5 w-5 stroke-[2.5]" aria-hidden="true" />
        </button>
      )}

      {/* Lightbox */}
      {activeModalItem && (
        <MediaLightbox
          item={activeModalItem}
          itemIndex={activeModalIndex}
          totalItems={feed.filteredItems.length}
          isFavorite={feed.favorites.has(activeModalItem.id)}
          playbackRate={playbackRate}
          rootPath={rootPath}
          onClose={() => setActiveModalItem(null)}
          onPrev={handlePrevItem}
          onNext={handleNextItem}
          onToggleFavorite={feed.handleToggleFavorite}
          onCopyPath={handleCopyPath}
          onOpenPalette={(item) => setPaletteModalItem(item)}
          onDeleteRequest={handleInstantDelete}
          onSelectTag={(tag) => feed.setSelectedTag(tag)}
          onSetPlaybackRate={setPlaybackRate}
          onOpenTagEditor={handleOpenTagEditor}
        />
      )}

      {/* Censor Studio Modal */}
      {censoringEnabled && censorModalItem && (
        <CensorModal
          isOpen={!!censorModalItem}
          onClose={() => setCensorModalItem(null)}
          rootPath={rootPath}
          mediaRelativePath={censorModalItem.mediaPath}
          mediaUrl={censorModalItem.mediaUrl}
        />
      )}

      {/* Palette viewer */}
      {paletteModalItem && (
        <PaletteViewerModal
          imageSrc={
            paletteModalItem.mediaType === "image" || paletteModalItem.mediaType === "gif"
              ? paletteModalItem.mediaUrl
              : paletteModalItem.thumbnailUrl
          }
          imageTitle={paletteModalItem.title}
          onClose={() => setPaletteModalItem(null)}
          onDeleteMedia={() => handleInstantDelete(paletteModalItem)}
        />
      )}

      {/* Tag editor dialog */}
      <Dialog
        open={showTagModal}
        onClose={() => setShowTagModal(false)}
        title="Edit Tags"
      >
        <div className="space-y-4">
          <p className="text-xs font-mono text-[var(--text-secondary)] truncate">
            Media: <span className="text-[var(--accent)] font-semibold">{activeTagItem?.title || activeTagItem?.mediaPath.split("/").pop()}</span>
          </p>
          <TagInput
            tags={editingTags}
            onChange={setEditingTags}
            suggestions={feed.allTags}
            placeholder="Type tag name and press Enter..."
            label="Tags"
          />
          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border-subtle)]">
            <Button variant="ghost" onClick={() => setShowTagModal(false)}>Cancel</Button>
            <Button variant="primary" disabled={isSavingTags} onClick={handleSaveTags}>
              {isSavingTags ? "Saving…" : "Save Tags"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Toast notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
