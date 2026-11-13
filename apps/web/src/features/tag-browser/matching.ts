import type { JsonObject, LibraryConfig, ScannedVideo, VideoDetail } from "@reference-vault/shared";

export interface TaggedClip {
  clip: VideoDetail["clips"][number];
  video: VideoDetail;
  /** "video" = a whole video with no clips; "clip" = a cut clip. */
  source: "clip" | "video";
}

/** A filterable dimension: flat tags or a configured library field, at video or clip level. */
export interface Facet {
  id: string;
  label: string;
  level: "video" | "clip";
  /** Metadata key the values are read from. */
  key: string;
  /** Multi-value facets honour the global All/Any mode; single-value ones always match "any". */
  multi: boolean;
  /** Fixed value list (configured fields); tag facets derive theirs from the library. */
  values: string[];
}

export type FilterState = "in" | "out";
/** facetId → value → include/exclude */
export type Filters = Record<string, Record<string, FilterState>>;
export type MatchMode = "all" | "any";

export type SortOption = "name-asc" | "name-desc" | "fields-desc" | "fields-asc" | "videos-first" | "clips-first";

export const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name (A–Z)",
  "name-desc": "Name (Z–A)",
  "fields-desc": "Most details",
  "fields-asc": "Fewest details",
  "videos-first": "Whole videos first",
  "clips-first": "Clips first",
};

export const VIDEO_TAGS = "video-tags";
export const CLIP_TAGS = "clip-tags";

export interface IndexedEntry {
  entry: TaggedClip;
  values: Record<string, string[]>;
}

function readValues(metadata: JsonObject | undefined, key: string): string[] {
  const raw = metadata?.[key];
  if (raw === undefined || raw === null || raw === "") return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter((v) => v !== null && v !== undefined && v !== "").map(String);
}

export function fileName(path: string): string {
  return path.split("/").pop() || path;
}

export function videoTitle(video: VideoDetail): string {
  const title = video.metadata?.title;
  return typeof title === "string" && title.trim() ? title.trim() : fileName(video.relativePath);
}

/** Flattens the library into one entry per clip (or per clip-less video) with every facet's values pre-extracted. */
export function buildIndex(videos: ScannedVideo[], config?: LibraryConfig) {
  const fields = (config?.fields ?? []).filter((f) => f.enabled !== false && f.type !== "folder");
  const baseFacets: Facet[] = [
    { id: VIDEO_TAGS, label: "Video tags", level: "video", key: "tags", multi: true, values: [] },
    { id: CLIP_TAGS, label: "Clip tags", level: "clip", key: "tags", multi: true, values: [] },
    ...fields.map<Facet>((f) => ({
      id: `field:${f.name}`,
      label: f.name,
      level: f.type === "video" ? "video" : "clip",
      key: f.name,
      multi: f.isMulti,
      values: f.values,
    })),
  ];

  const seenVideos = new Set<string>();
  const seenMedia = new Set<string>();
  const entries: IndexedEntry[] = [];
  const tagSets: Record<string, Set<string>> = { [VIDEO_TAGS]: new Set(), [CLIP_TAGS]: new Set() };

  const extract = (entry: TaggedClip) => {
    const values: Record<string, string[]> = {};
    for (const facet of baseFacets) {
      const meta = facet.level === "video" ? entry.video.metadata : entry.source === "clip" ? entry.clip.metadata : undefined;
      const vals = readValues(meta, facet.key);
      values[facet.id] = vals;
      const tagSet = tagSets[facet.id];
      if (tagSet) for (const v of vals) tagSet.add(v);
    }
    return values;
  };

  for (const video of videos as unknown as VideoDetail[]) {
    if (!video?.relativePath) continue;
    const videoKey = video.relativePath.toLowerCase();
    if (seenVideos.has(videoKey)) continue;
    seenVideos.add(videoKey);

    const clips: TaggedClip[] =
      (video.clips ?? []).length === 0
        ? [{ clip: { mediaPath: video.mainVideoPath, metadata: video.metadata }, video, source: "video" }]
        : video.clips.map((clip) => ({ clip, video, source: "clip" as const }));

    for (const entry of clips) {
      const mediaKey = entry.clip.mediaPath.toLowerCase();
      if (seenMedia.has(mediaKey)) continue;
      seenMedia.add(mediaKey);
      entries.push({ entry, values: extract(entry) });
    }
  }

  const byAlpha = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
  const facets = baseFacets.map((f) => (tagSets[f.id] ? { ...f, values: [...tagSets[f.id]!].sort(byAlpha) } : f));
  return { facets, entries };
}

function passes(values: string[], selection: Record<string, FilterState> | undefined, mode: MatchMode): boolean {
  if (!selection) return true;
  const included: string[] = [];
  for (const [value, state] of Object.entries(selection)) {
    if (state === "out" && values.includes(value)) return false;
    if (state === "in") included.push(value);
  }
  if (included.length === 0) return true;
  return mode === "all" ? included.every((v) => values.includes(v)) : included.some((v) => values.includes(v));
}

export function matchEntries(entries: IndexedEntry[], facets: Facet[], filters: Filters, mode: MatchMode) {
  const active = facets.filter((f) => filters[f.id] && Object.keys(filters[f.id]!).length > 0);
  if (active.length === 0) return entries;
  return entries.filter((e) =>
    active.every((f) => passes(e.values[f.id] ?? [], filters[f.id], f.multi ? mode : "any"))
  );
}

/** facetId → value → number of matched entries carrying it. */
export function countValues(entries: IndexedEntry[]) {
  const counts: Record<string, Record<string, number>> = {};
  for (const e of entries) {
    for (const [facetId, vals] of Object.entries(e.values)) {
      const bucket = (counts[facetId] ??= {});
      for (const v of vals) bucket[v] = (bucket[v] ?? 0) + 1;
    }
  }
  return counts;
}

export function sortEntries(entries: IndexedEntry[], sortBy: SortOption): TaggedClip[] {
  const list = entries.map((e) => e.entry);
  const name = (e: TaggedClip) => fileName(e.clip.mediaPath).toLowerCase();
  const details = (e: TaggedClip) => (e.clip.metadata ? Object.keys(e.clip.metadata).length : 0);
  const sourceRank = (e: TaggedClip, first: TaggedClip["source"]) => (e.source === first ? 0 : 1);
  const comparators: Record<SortOption, (a: TaggedClip, b: TaggedClip) => number> = {
    "name-asc": (a, b) => name(a).localeCompare(name(b)),
    "name-desc": (a, b) => name(b).localeCompare(name(a)),
    "fields-desc": (a, b) => details(b) - details(a),
    "fields-asc": (a, b) => details(a) - details(b),
    "videos-first": (a, b) => sourceRank(a, "video") - sourceRank(b, "video"),
    "clips-first": (a, b) => sourceRank(a, "clip") - sourceRank(b, "clip"),
  };
  return list.sort(comparators[sortBy]);
}

export function mediaUrlParams(rootPath: string, mediaPath: string) {
  return `rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(mediaPath)}`;
}
