import React from "react";
import { Film, FolderOpen, Sparkles, ArrowRight, UploadCloud } from "lucide-react";
import { RecentImportsList } from "./RecentImportsList";

export interface RecentImportItem {
  id: string;
  type: "video" | "media" | "pinterest";
  title: string;
  path: string;
  timestamp: number;
  count?: number;
}

interface ImportEntrySelectorProps {
  onSelectType: (type: "video" | "media" | "pinterest") => void;
  recentImports: RecentImportItem[];
  onClearRecentImports: () => void;
}

export function ImportEntrySelector({
  onSelectType,
  recentImports,
  onClearRecentImports,
}: ImportEntrySelectorProps) {
  return (
    <div className="flex flex-col gap-8 max-w-4xl mx-auto w-full py-2 animate-[rv-fade-up_0.2s_ease-out]">
      {/* Hero Welcome */}
      <div className="text-center space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Add Reference to Vault
        </h2>
        <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
          Choose an import method to bring video clips, image assets, or curated Pinterest boards into your library.
        </p>
      </div>

      {/* 3 Entry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Video Reference */}
        <button
          type="button"
          onClick={() => onSelectType("video")}
          className="group relative flex flex-col justify-between text-left p-6 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] hover:border-[var(--accent)] transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)]"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)] group-hover:scale-105 transition-transform duration-200">
                <Film className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                Single Video
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                Video Reference
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Import an animation, combat, or cinematography clip with frame breakdown, artist details, rating, and notes.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] pt-6 group-hover:translate-x-0.5 transition-transform">
            <span>Import Video</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </button>

        {/* Card 2: Media Asset Batch */}
        <button
          type="button"
          onClick={() => onSelectType("media")}
          className="group relative flex flex-col justify-between text-left p-6 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] hover:border-sky-400/80 transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-sky-400 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)]"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 group-hover:scale-105 transition-transform duration-200">
                <FolderOpen className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                Batch Files
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-sky-400 transition-colors">
                Media Assets
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Batch upload multiple images, GIFs, and reference clips directly into organized vault folders.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-400 pt-6 group-hover:translate-x-0.5 transition-transform">
            <span>Upload Files</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </button>

        {/* Card 3: Pinterest Board */}
        <button
          type="button"
          onClick={() => onSelectType("pinterest")}
          className="group relative flex flex-col justify-between text-left p-6 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] hover:border-rose-400/80 transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rose-400 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)]"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-[#E60023]/15 border border-[#E60023]/30 flex items-center justify-center text-[#E60023] group-hover:scale-105 transition-transform duration-200 font-bold text-xl">
                P
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                From URL
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-rose-400 transition-colors flex items-center gap-1.5">
                <span>Pinterest Board</span>
                <Sparkles className="w-3.5 h-3.5 text-rose-400" />
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Paste a public board or folder URL to automatically fetch and save high-resolution reference pins.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400 pt-6 group-hover:translate-x-0.5 transition-transform">
            <span>Fetch Board</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </button>
      </div>

      {/* Drag & Drop Hint */}
      <div className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-1)] text-center text-xs text-[var(--text-secondary)]">
        <UploadCloud className="w-4 h-4 text-[var(--accent)]" />
        <span>Tip: You can also drag & drop files directly onto this screen at any time.</span>
      </div>

      {/* Recent Imports Section */}
      {recentImports.length > 0 && (
        <div className="pt-2">
          <RecentImportsList
            items={recentImports}
            onClearHistory={onClearRecentImports}
          />
        </div>
      )}
    </div>
  );
}
