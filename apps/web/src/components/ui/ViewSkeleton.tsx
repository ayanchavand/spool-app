import { Skeleton } from "./Skeleton";
import type { Route } from "../../lib/router";

interface ViewSkeletonProps {
  view?: Route["view"];
}

export function ViewSkeleton({ view = "BROWSE_LIBRARY" }: ViewSkeletonProps) {
  if (view === "CLIP_FEED") {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6 animate-pulse">
        <div className="flex justify-between items-center mb-6">
          <Skeleton className="h-8 w-48 rounded-none" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24 rounded-none" />
            <Skeleton className="h-9 w-28 rounded-none" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-none border border-[var(--border-subtle)] bg-[var(--surface-2)] overflow-hidden space-y-3 p-4"
            >
              <Skeleton className="h-48 w-full rounded-none" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-3/4 rounded-none" />
                <Skeleton className="h-3 w-1/2 rounded-none" />
              </div>
              <div className="flex gap-1.5 pt-2">
                <Skeleton className="h-5 w-12 rounded-none" />
                <Skeleton className="h-5 w-16 rounded-none" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === "VIEW_VIDEO") {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="flex items-center gap-3">
          <Skeleton className="h-6 w-24 rounded-none" />
          <Skeleton className="h-6 w-48 rounded-none" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-[420px] w-full rounded-none" />
            <Skeleton className="h-6 w-64 rounded-none" />
            <Skeleton className="h-20 w-full rounded-none" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-44 w-full rounded-none" />
            <Skeleton className="h-64 w-full rounded-none" />
          </div>
        </div>
      </div>
    );
  }

  if (view === "BROWSE_TAGS") {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-40 rounded-none" />
          <Skeleton className="h-9 w-64 rounded-none" />
        </div>
        <div className="flex flex-wrap gap-2 py-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-24 rounded-none" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full rounded-none" />
          ))}
        </div>
      </div>
    );
  }

  if (view === "STATS") {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6 animate-pulse">
        <Skeleton className="h-8 w-48 rounded-none mb-4" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-none" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
          <Skeleton className="h-64 rounded-none" />
          <Skeleton className="h-64 rounded-none" />
        </div>
      </div>
    );
  }

  // Default: BROWSE_LIBRARY / VideoList grid skeleton
  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 animate-pulse">
      {/* Header controls skeleton */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-40 rounded-none" />
          <Skeleton className="h-9 w-28 rounded-none" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-32 rounded-none" />
          <Skeleton className="h-9 w-24 rounded-none" />
        </div>
      </div>

      {/* Grid items skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="rounded-none border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3 space-y-3"
          >
            <Skeleton className="h-40 w-full rounded-none" />
            <Skeleton className="h-4 w-5/6 rounded-none" />
            <div className="flex justify-between items-center pt-1">
              <Skeleton className="h-3 w-1/3 rounded-none" />
              <Skeleton className="h-3 w-1/4 rounded-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
