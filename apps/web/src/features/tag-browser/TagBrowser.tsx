import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LibraryConfig, ScannedVideo } from "@reference-vault/shared";
import { ArrowDownAZ, ArrowDownWideNarrow, ChevronsDownUp, ChevronsUpDown, Copy, Film, Flame, HelpCircle, Search, Tag, UploadCloud, X } from "lucide-react";

import { Dialog, EmptyState, useToast } from "../../components/ui";
import { useVaultNavigate } from "../../lib/router";
import { ActiveFilters } from "./ActiveFilters";
import { ClipCard } from "./ClipCard";
import { FacetPanel } from "./FacetPanel";
import { QuickLookModal } from "./QuickLookModal";
import {
  CLIP_TAGS,
  SORT_LABELS,
  VIDEO_TAGS,
  buildIndex,
  countValues,
  matchEntries,
  sortEntries,
  type SortOption,
  type TaggedClip,
} from "./matching";
import { useTagFilters } from "./useTagFilters";

export type { TaggedClip } from "./matching";

interface TagBrowserProps {
  rootPath: string;
  videos: ScannedVideo[];
  onSelectVideo(video: ScannedVideo): void;
  libraryConfig?: LibraryConfig;
}

const PAGE_SIZE = 48;

const SHORTCUTS: [string, string][] = [
  ["/", "Focus tag search"],
  ["Enter", "Include the first matching tag (in search)"],
  ["Click", "Cycle a tag: include → exclude → off"],
  ["Alt+Click / Right-click", "Exclude a tag"],
  ["?", "Show this list"],
  ["H / V", "Flip preview horizontally / vertically"],
  ["G / C / I", "Grayscale / high contrast / invert preview"],
  ["O", "Cycle grid overlay in preview"],
  ["Esc", "Close preview or clear search"],
];

const controlCls =
  "rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none";

export function TagBrowser({ rootPath, videos, onSelectVideo, libraryConfig }: TagBrowserProps) {
  const { showToast } = useToast();
  const navigate = useVaultNavigate();
  const f = useTagFilters();

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const searchRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [quickLook, setQuickLook] = useState<TaggedClip | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // ── Data ────────────────────────────────────────────────────────────────────
  const videoMap = useMemo(() => new Map(videos.map((v) => [v.relativePath, v])), [videos]);
  const { facets, entries } = useMemo(() => buildIndex(videos, libraryConfig), [videos, libraryConfig]);
  const matched = useMemo(
    () => matchEntries(entries, facets, f.filters, f.matchMode),
    [entries, facets, f.filters, f.matchMode]
  );
  const counts = useMemo(() => countValues(matched), [matched]);
  // Order chips by whole-library counts so they don't jump around as filters change.
  const baseCounts = useMemo(() => countValues(entries), [entries]);
  const sorted = useMemo(() => sortEntries(matched, f.sortBy), [matched, f.sortBy]);
  const videoCount = useMemo(() => new Set(matched.map((e) => e.entry.video.relativePath)).size, [matched]);

  /** Each facet's values after applying the search query and the chosen tag order. */
  const visibleFacets = useMemo(() => {
    return facets
      .map((facet) => {
        const order = baseCounts[facet.id] ?? {};
        const labelMatches = deferredQuery !== "" && facet.label.toLowerCase().includes(deferredQuery);
        const values = facet.values
          .filter((v) => !deferredQuery || labelMatches || v.toLowerCase().includes(deferredQuery))
          .sort((a, b) =>
            f.tagSort === "frequency" ? (order[b] ?? 0) - (order[a] ?? 0) || a.localeCompare(b) : a.localeCompare(b)
          );
        return { facet, values, counts: counts[facet.id] ?? {} };
      })
      .filter(({ values }) => values.length > 0);
  }, [facets, counts, baseCounts, deferredQuery, f.tagSort]);

  const hasAnyTags = facets.some((facet) => facet.values.length > 0);
  const allCollapsed = visibleFacets.length > 0 && visibleFacets.every(({ facet }) => collapsed[facet.id]);

  // ── Effects ─────────────────────────────────────────────────────────────────
  useEffect(() => setVisibleCount(PAGE_SIZE), [sorted]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || visibleCount >= sorted.length) return;
    const observer = new IntersectionObserver(
      ([e]) => e?.isIntersecting && setVisibleCount((n) => Math.min(n + PAGE_SIZE, sorted.length)),
      { rootMargin: "600px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [sorted.length, visibleCount]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || quickLook) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShowHelp((s) => !s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quickLook]);

  // ── Actions ─────────────────────────────────────────────────────────────────
  function onSearchKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setQuery("");
      e.currentTarget.blur();
    } else if (e.key === "Enter") {
      const first = visibleFacets[0];
      const value = first?.values[0];
      if (first && value) {
        f.cycle(first.facet.id, value, e.altKey);
        setQuery("");
      }
    }
  }

  function copyPaths() {
    navigator.clipboard.writeText(sorted.map((e) => e.clip.mediaPath).join("\n"));
    showToast({ type: "success", title: "Paths copied", message: `Copied ${sorted.length} media paths.` });
  }

  function startPractice() {
    const firstTag = [VIDEO_TAGS, CLIP_TAGS]
      .flatMap((id) => Object.entries(f.filters[id] ?? {}))
      .find(([, state]) => state === "in")?.[0];
    navigate({ view: "GESTURE_DRAWING", tag: firstTag });
  }

  function toggleAll() {
    setCollapsed(Object.fromEntries(visibleFacets.map(({ facet }) => [facet.id, !allCollapsed])));
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-[calc(100vh-7rem)] flex-col gap-3 text-[var(--text-primary)] animate-[rv-fade-up_0.25s_ease-out]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="Search tags and fields…"
            aria-label="Search tags and fields"
            autoComplete="off"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] py-1.5! pl-9! pr-9! text-sm! text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-border)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border-default)] bg-[var(--surface-3)] px-1.5 font-mono text-[10px] text-[var(--text-tertiary)] sm:block">
              /
            </kbd>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5 text-xs" role="group" aria-label="Tag matching">
          {(["all", "any"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => f.setMatchMode(mode)}
              aria-pressed={f.matchMode === mode}
              title={mode === "all" ? "Clips must have every included tag" : "Clips need at least one included tag"}
              className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer select-none ${
                f.matchMode === mode ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Match {mode}
            </button>
          ))}
        </div>

        <select
          value={f.sortBy}
          onChange={(e) => f.setSortBy(e.target.value as SortOption)}
          aria-label="Sort results"
          className={`${controlCls} py-1.5! pl-2.5! pr-2! text-xs! focus:outline-none`}
        >
          {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
            <option key={key} value={key}>
              {SORT_LABELS[key]}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={startPractice}
          disabled={sorted.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer select-none"
          title="Start a timed gesture drawing session with these results"
        >
          <Flame className="h-3.5 w-3.5" /> Practice
        </button>

        <button type="button" onClick={() => setShowHelp(true)} className={`${controlCls} p-1.5`} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>

      <ActiveFilters facets={facets} f={f} />

      <div className="grid flex-1 items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
        {/* Facet sidebar */}
        <aside className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] lg:sticky lg:top-4 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto">
          <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] px-3 py-2">
            <span className="flex-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">Filters</span>
            <button
              type="button"
              onClick={() => f.setTagSort(f.tagSort === "frequency" ? "alpha" : "frequency")}
              title={f.tagSort === "frequency" ? "Sorted by count — switch to A–Z" : "Sorted A–Z — switch to count"}
              aria-label="Toggle tag order"
              className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {f.tagSort === "frequency" ? <ArrowDownWideNarrow className="h-3.5 w-3.5" /> : <ArrowDownAZ className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={toggleAll}
              title={allCollapsed ? "Expand all" : "Collapse all"}
              aria-label={allCollapsed ? "Expand all" : "Collapse all"}
              className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {allCollapsed ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
            </button>
          </div>

          {visibleFacets.length === 0 ? (
            <p className="px-3 py-4 text-xs text-[var(--text-tertiary)]">
              {hasAnyTags ? `Nothing matches “${query}”.` : "No tags yet. Add tags to clips in the Media Organizer or while clipping in the Studio."}
            </p>
          ) : (
            visibleFacets.map(({ facet, values, counts: facetCounts }) => (
              <FacetPanel
                key={facet.id}
                label={facet.label}
                values={values}
                counts={facetCounts}
                selection={f.filters[facet.id]}
                collapsed={!!collapsed[facet.id] && !deferredQuery}
                filterActive={f.isActive}
                onToggleCollapsed={() => setCollapsed((c) => ({ ...c, [facet.id]: !c[facet.id] }))}
                onChipClick={(value, exclude) => f.cycle(facet.id, value, exclude)}
              />
            ))
          )}
        </aside>

        {/* Results */}
        <section className="min-w-0 space-y-3" aria-label="Results">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[var(--text-secondary)]">
              <span className="font-bold text-[var(--text-primary)]">{sorted.length}</span> clips ·{" "}
              <span className="font-bold text-[var(--text-primary)]">{videoCount}</span> videos
              {f.isPending && <span className="ml-1 animate-pulse text-[var(--accent)]">…</span>}
            </span>
            {sorted.length > 0 && (
              <button type="button" onClick={copyPaths} className={`${controlCls} ml-auto inline-flex items-center gap-1.5 px-2.5 py-1`}>
                <Copy className="h-3.5 w-3.5" /> Copy paths
              </button>
            )}
          </div>

          {entries.length === 0 ? (
            <EmptyState
              icon={<Tag className="h-8 w-8" />}
              title="Your library is empty"
              description="Import videos to start tagging and filtering clips."
              action={
                <button
                  type="button"
                  onClick={() => navigate({ view: "IMPORT_VIDEO" })}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 cursor-pointer"
                >
                  <UploadCloud className="h-4 w-4" /> Import videos
                </button>
              }
            />
          ) : sorted.length === 0 ? (
            <EmptyState
              icon={<Film className="h-8 w-8" />}
              title="No clips match these filters"
              description={f.matchMode === "all" ? "Nothing has every included tag. Try matching any tag instead." : "Try removing a filter."}
              action={
                <div className="flex gap-2">
                  {f.matchMode === "all" && (
                    <button
                      type="button"
                      onClick={() => f.setMatchMode("any")}
                      className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 cursor-pointer"
                    >
                      Match any tag
                    </button>
                  )}
                  <button type="button" onClick={f.clear} className={`${controlCls} px-3 py-1.5`}>
                    Clear filters
                  </button>
                </div>
              }
            />
          ) : (
            <>
              <div
                className="grid grid-cols-1 gap-3 transition-opacity min-[450px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4"
                style={f.isPending ? { opacity: 0.6 } : undefined}
              >
                {sorted.slice(0, visibleCount).map((entry) => (
                  <ClipCard
                    key={`${entry.video.relativePath}:${entry.clip.mediaPath}`}
                    rootPath={rootPath}
                    entry={entry}
                    video={videoMap.get(entry.video.relativePath)}
                    onOpenVideo={onSelectVideo}
                    onQuickLook={setQuickLook}
                  />
                ))}
              </div>
              {visibleCount < sorted.length && (
                <div ref={sentinelRef} className="py-6 text-center font-mono text-xs text-[var(--text-tertiary)]">
                  Loading more…
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {quickLook && (
        <QuickLookModal
          entry={quickLook}
          rootPath={rootPath}
          video={videoMap.get(quickLook.video.relativePath)}
          onClose={() => setQuickLook(null)}
          onOpenVideo={onSelectVideo}
          onSelectTag={(facetId, tag) => f.getState(facetId, tag) !== "in" && f.cycle(facetId, tag)}
        />
      )}

      <Dialog open={showHelp} onClose={() => setShowHelp(false)} title="Keyboard shortcuts" maxWidth="440px">
        <dl className="space-y-1.5 text-xs">
          {SHORTCUTS.map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <dt className="text-[var(--text-secondary)]">{desc}</dt>
              <dd>
                <kbd className="rounded border border-[var(--border-strong)] bg-[var(--surface-1)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--accent)]">
                  {key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </div>
  );
}
