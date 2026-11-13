import { useCallback, useEffect, useState, useTransition } from "react";
import { CLIP_TAGS, SORT_LABELS, VIDEO_TAGS, type Filters, type FilterState, type MatchMode, type SortOption } from "./matching";

export type TagSortMode = "frequency" | "alpha";

export interface FilterPreset {
  id: string;
  name: string;
  filters: Filters;
  matchMode: MatchMode;
}

const KEYS = {
  presets: "reference-vault:tag-browser-presets",
  matchMode: "reference-vault:tag-browser-match-mode",
  sort: "reference-vault:tag-browser-sort",
  tagSort: "reference-vault:tag-browser-tag-sort",
};

function readStorage<T>(key: string, parse: (raw: string) => T | undefined, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) return parse(raw) ?? fallback;
  } catch {}
  return fallback;
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

/** Like useState, but mirrored to localStorage. */
function usePersisted<T extends string>(key: string, isValid: (v: string) => v is T, fallback: T) {
  const [value, setValue] = useState<T>(() => readStorage(key, (raw) => (isValid(raw) ? raw : undefined), fallback));
  useEffect(() => writeStorage(key, value), [key, value]);
  return [value, setValue] as const;
}

/** Converts presets saved by the old tag browser (separate include/exclude arrays) to the Filters shape. */
function migratePreset(raw: any): FilterPreset | null {
  if (!raw || typeof raw.id !== "string" || typeof raw.name !== "string") return null;
  const matchMode: MatchMode = raw.matchMode === "any" ? "any" : "all";
  if (raw.filters && typeof raw.filters === "object") return { id: raw.id, name: raw.name, filters: raw.filters, matchMode };

  const filters: Filters = {};
  const put = (facetId: string, values: unknown, state: FilterState) => {
    if (!Array.isArray(values)) return;
    for (const v of values) if (typeof v === "string") (filters[facetId] ??= {})[v] = state;
  };
  put(VIDEO_TAGS, raw.videoTags, "in");
  put(VIDEO_TAGS, raw.excludedVideoTags, "out");
  put(CLIP_TAGS, raw.clipTags, "in");
  put(CLIP_TAGS, raw.excludedClipTags, "out");
  for (const [name, vals] of Object.entries(raw.categories ?? {})) put(`field:${name}`, vals, "in");
  for (const [name, vals] of Object.entries(raw.excludedCategories ?? {})) put(`field:${name}`, vals, "out");
  return { id: raw.id, name: raw.name, filters, matchMode };
}

export function useTagFilters() {
  const [filters, setFilters] = useState<Filters>({});
  const [isPending, startTransition] = useTransition();

  const [matchMode, setMatchModeRaw] = usePersisted(KEYS.matchMode, (v): v is MatchMode => v === "all" || v === "any", "all");
  const [sortBy, setSortBy] = usePersisted(KEYS.sort, (v): v is SortOption => v in SORT_LABELS, "name-asc");
  const [tagSort, setTagSort] = usePersisted(
    KEYS.tagSort,
    (v): v is TagSortMode => v === "frequency" || v === "alpha",
    "frequency"
  );

  const [presets, setPresets] = useState<FilterPreset[]>(() =>
    readStorage(
      KEYS.presets,
      (raw) => {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(migratePreset).filter((p): p is FilterPreset => p !== null) : undefined;
      },
      []
    )
  );

  const updatePresets = (next: FilterPreset[]) => {
    setPresets(next);
    writeStorage(KEYS.presets, JSON.stringify(next));
  };

  const setValue = useCallback((facetId: string, value: string, state: FilterState | null) => {
    startTransition(() =>
      setFilters((prev) => {
        const facet = { ...prev[facetId] };
        if (state) facet[value] = state;
        else delete facet[value];
        const next = { ...prev, [facetId]: facet };
        if (Object.keys(facet).length === 0) delete next[facetId];
        return next;
      })
    );
  }, []);

  const getState = (facetId: string, value: string): FilterState | undefined => filters[facetId]?.[value];

  /** Click: off → include → exclude → off. Alt-click: toggle exclude. */
  const cycle = (facetId: string, value: string, exclude = false) => {
    const current = getState(facetId, value);
    if (exclude) setValue(facetId, value, current === "out" ? null : "out");
    else setValue(facetId, value, current === undefined ? "in" : current === "in" ? "out" : null);
  };

  const activeCount = Object.values(filters).reduce((n, f) => n + Object.keys(f).length, 0);

  return {
    filters,
    isActive: activeCount > 0,
    activeCount,
    isPending,
    getState,
    cycle,
    remove: (facetId: string, value: string) => setValue(facetId, value, null),
    clear: () => startTransition(() => setFilters({})),
    matchMode,
    setMatchMode: (mode: MatchMode) => startTransition(() => setMatchModeRaw(mode)),
    sortBy,
    setSortBy,
    tagSort,
    setTagSort,
    presets,
    savePreset: (name: string) =>
      updatePresets([...presets, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, filters, matchMode }]),
    applyPreset: (preset: FilterPreset) =>
      startTransition(() => {
        setFilters(preset.filters);
        setMatchModeRaw(preset.matchMode);
      }),
    deletePreset: (id: string) => updatePresets(presets.filter((p) => p.id !== id)),
  };
}

export type TagFilters = ReturnType<typeof useTagFilters>;
