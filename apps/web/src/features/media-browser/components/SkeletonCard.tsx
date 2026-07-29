import React from "react";
import { Skeleton } from "../../../components/ui";

export function SkeletonCard() {
  return (
    <div className="tiktok-card-container bg-surface-2 border border-white/5 rounded-2xl overflow-hidden relative shadow-md">
      <Skeleton className="w-full h-full min-h-[300px]" />
      
      {/* Corner badge placeholder */}
      <div className="absolute top-4 right-4 z-10">
        <Skeleton className="w-10 h-5 rounded-md" />
      </div>

      {/* Label under card */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-10">
        <div className="w-5 h-5 rounded-full border-2 border-amber-500/20 border-t-amber-500 animate-spin" />
        <span className="font-mono text-[10px] tracking-widest uppercase text-white/30">
          Scanning…
        </span>
      </div>
    </div>
  );
}
