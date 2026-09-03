import { useState, useEffect, useMemo, useCallback } from "react";
import { motion } from "framer-motion";
import {
  HardDrive,
  Film,
  Sparkles,
  Image,
  Tag,
  FileText,
  RotateCw,
  PieChart as PieChartIcon,
  BarChart3,
  Layers,
  ArrowUpRight,
  Database,
  Info,
  FolderOpen,
} from "lucide-react";
import { useLibraryStats } from "../../lib/queries";
import { useVaultNavigate } from "../../lib/router";
import { motionPhysics, staggerContainerVariants, mediaCardVariants } from "../../lib/motionTokens";

export interface StatsProps {
  rootPath: string;
}

function formatBytes(bytes: number, decimals = 1): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function formatNumber(num: number): string {
  return num.toLocaleString();
}

// Category color mappings using Luminary CSS Variables
const categoryColors: Record<string, { var: string; bg: string }> = {
  Videos: { var: "var(--accent-amber)", bg: "var(--accent-amber-muted)" },
  Images: { var: "var(--accent-cyan)", bg: "var(--accent-cyan-muted)" },
  GIFs: { var: "var(--accent-mint)", bg: "var(--accent-mint-muted)" },
  Thumbnails: { var: "var(--accent-pink)", bg: "var(--accent-pink-muted)" },
  "Metadata & Database": { var: "var(--accent-blue)", bg: "var(--accent-blue-muted)" },
  Other: { var: "var(--text-tertiary)", bg: "rgba(255, 255, 255, 0.06)" },
};

export function Stats({ rootPath }: StatsProps) {
  const navigate = useVaultNavigate();
  const statsQuery = useLibraryStats(rootPath);
  const stats = statsQuery.data ?? null;
  const isLoading = statsQuery.isLoading;
  const isRefreshing = statsQuery.isFetching && !statsQuery.isLoading;
  const error = statsQuery.error ? (statsQuery.error as Error).message : null;

  const fetchStats = useCallback(
    async (isManualRefresh = false) => {
      statsQuery.refetch();
    },
    [statsQuery]
  );

  // Calculate totals and percentages
  const categorySegmentData = useMemo(() => {
    if (!stats || !stats.categories || stats.totalSizeBytes === 0) return [];
    const fallbackColor = categoryColors["Other"]!;
    return stats.categories.map((cat: { category: string; count: number; sizeBytes: number }) => {
      const percentage = (cat.sizeBytes / stats.totalSizeBytes) * 100;
      const color = categoryColors[cat.category] ?? fallbackColor;
      return {
        ...cat,
        percentage,
        color,
      };
    });
  }, [stats]);

  if (isLoading) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto animate-pulse">
        <div className="flex justify-between items-center">
          <div className="h-8 bg-[var(--surface-3)] rounded-lg w-64" />
          <div className="h-10 bg-[var(--surface-3)] rounded-xl w-32" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-28 bg-[var(--surface-2)] rounded-2xl border border-[var(--border-subtle)]" />
          ))}
        </div>
        <div className="h-14 bg-[var(--surface-2)] rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-96 bg-[var(--surface-2)] rounded-2xl" />
          <div className="h-96 bg-[var(--surface-2)] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-4 my-12">
        <div className="w-14 h-14 rounded-2xl bg-[var(--accent-coral-muted)] text-[var(--accent-coral)] flex items-center justify-center mx-auto">
          <Info size={28} />
        </div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">Unable to compute statistics</h2>
        <p className="text-[var(--text-secondary)] text-sm">{error || "No data received from backend."}</p>
        <button
          type="button"
          onClick={() => fetchStats(true)}
          className="rv-btn rv-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium"
        >
          <RotateCw size={16} /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-8 max-w-7xl mx-auto pb-24">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[var(--accent-mint-muted)] text-[var(--accent-mint)]">
              <BarChart3 size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                Library Statistics
              </h1>
              <p className="text-xs font-mono text-[var(--text-ghost)] truncate max-w-lg mt-0.5">
                {rootPath}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fetchStats(true)}
            disabled={isRefreshing}
            className="rv-btn-secondary px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border border-[var(--border-default)] hover:bg-[var(--surface-3)] transition-all"
          >
            <RotateCw size={14} className={isRefreshing ? "animate-spin text-[var(--accent-mint)]" : ""} />
            <span>{isRefreshing ? "Refreshing…" : "Refresh Stats"}</span>
          </button>
        </div>
      </div>

      {/* ── KPI Summary Cards Grid ───────────────────────────────────────── */}
      <motion.div
        variants={staggerContainerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
      >
        {/* Total Storage Card */}
        <motion.div
          variants={mediaCardVariants}
          whileHover={{ y: -2 }}
          transition={motionPhysics.snappy}
          className="rv-card p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] flex flex-col justify-between hover:border-[var(--accent-amber)] transition-colors group cursor-default"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">Total Storage</span>
            <div className="p-2 rounded-lg bg-[var(--accent-amber-muted)] text-[var(--accent-amber)] group-hover:scale-110 transition-transform">
              <HardDrive size={18} />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
              {formatBytes(stats.totalSizeBytes)}
            </div>
            <div className="text-xs text-[var(--text-ghost)] mt-1">
              Across {formatNumber(stats.totalFileCount)} total files
            </div>
          </div>
        </motion.div>

        {/* Video Projects Card */}
        <motion.div
          variants={mediaCardVariants}
          whileHover={{ y: -2 }}
          transition={motionPhysics.snappy}
          className="rv-card p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] flex flex-col justify-between hover:border-[var(--accent-violet)] transition-colors group cursor-default"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">Video Items</span>
            <div className="p-2 rounded-lg bg-[var(--accent-violet-muted)] text-[var(--accent-violet)] group-hover:scale-110 transition-transform">
              <Film size={18} />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
              {formatNumber(stats.totalVideoCount)}
            </div>
            <div className="text-xs text-[var(--text-ghost)] mt-1">
              {formatNumber(stats.totalClipCount)} extracted clips
            </div>
          </div>
        </motion.div>

        {/* Standalone Media Card */}
        <motion.div
          variants={mediaCardVariants}
          whileHover={{ y: -2 }}
          transition={motionPhysics.snappy}
          className="rv-card p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] flex flex-col justify-between hover:border-[var(--accent-coral)] transition-colors group cursor-default"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">Media Assets</span>
            <div className="p-2 rounded-lg bg-[var(--accent-coral-muted)] text-[var(--accent-coral)] group-hover:scale-110 transition-transform">
              <Image size={18} />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
              {formatNumber(stats.totalMediaCount)}
            </div>
            <div className="text-xs text-[var(--text-ghost)] mt-1">
              Images, GIFs & standalone clips
            </div>
          </div>
        </motion.div>

        {/* Unique Tags Card */}
        <motion.div
          variants={mediaCardVariants}
          whileHover={{ y: -2 }}
          transition={motionPhysics.snappy}
          className="rv-card p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] flex flex-col justify-between hover:border-[var(--accent-cyan)] transition-colors group cursor-default"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">Unique Tags</span>
            <div className="p-2 rounded-lg bg-[var(--accent-cyan-muted)] text-[var(--accent-cyan)] group-hover:scale-110 transition-transform">
              <Tag size={18} />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
              {formatNumber(stats.totalTagCount)}
            </div>
            <div className="text-xs text-[var(--text-ghost)] mt-1">
              Across folder tags and item tags
            </div>
          </div>
        </motion.div>

        {/* Total File Count Card */}
        <motion.div
          variants={mediaCardVariants}
          whileHover={{ y: -2 }}
          transition={motionPhysics.snappy}
          className="rv-card p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] flex flex-col justify-between hover:border-[var(--accent-mint)] transition-colors group cursor-default"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-tertiary)] uppercase tracking-wider">File Count</span>
            <div className="p-2 rounded-lg bg-[var(--accent-mint-muted)] text-[var(--accent-mint)] group-hover:scale-110 transition-transform">
              <FileText size={18} />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
              {formatNumber(stats.totalFileCount)}
            </div>
            <div className="text-xs text-[var(--text-ghost)] mt-1">
              All files in your project library
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* ── Storage Visual Gauge Bar ────────────────────────────────────── */}
      <div className="rv-card p-6 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PieChartIcon size={18} className="text-[var(--accent-amber)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Storage Distribution Breakdown
            </h3>
          </div>
          <span className="text-xs font-mono text-[var(--text-tertiary)]">
            Total {formatBytes(stats.totalSizeBytes)}
          </span>
        </div>

        {/* Segmented Stacked Bar with Spring Animation */}
        <div className="h-4 w-full bg-[var(--surface-0)] rounded-full overflow-hidden flex p-0.5 border border-[var(--border-subtle)]">
          {categorySegmentData.map((cat: any, idx: number) => (
            <motion.div
              key={idx}
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(cat.percentage, 0.5)}%` }}
              transition={{
                ...motionPhysics.fluid,
                delay: idx * 0.06,
              }}
              className="h-full transition-[filter] hover:brightness-125 relative group"
              style={{
                backgroundColor: cat.color.var,
              }}
              title={`${cat.category}: ${formatBytes(cat.sizeBytes)} (${cat.percentage.toFixed(1)}%)`}
            />
          ))}
        </div>

        {/* Legend pills */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2">
          {categorySegmentData.map((cat: any, idx: number) => (
            <div key={idx} className="flex items-center gap-2 text-xs">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: cat.color.var }}
              />
              <span className="text-[var(--text-secondary)] font-medium">{cat.category}</span>
              <span className="font-mono text-[var(--text-ghost)] text-[11px]">
                {formatBytes(cat.sizeBytes)} ({cat.percentage.toFixed(1)}%)
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Two Column Analytics Grid ────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Breakdown Table */}
        <div className="rv-card p-6 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-[var(--accent-violet)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Storage by Category
              </h3>
            </div>
            <span className="text-xs text-[var(--text-ghost)]">
              {stats.categories.length} categories
            </span>
          </div>

          <div className="space-y-3">
            {categorySegmentData.map((cat: any, idx: number) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)] hover:border-[var(--border-hover)] transition-all space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-md flex-shrink-0"
                      style={{ backgroundColor: cat.color.var }}
                    />
                    <span className="font-semibold text-[var(--text-primary)]">{cat.category}</span>
                    <span className="text-[11px] font-mono text-[var(--text-ghost)]">
                      ({formatNumber(cat.count)} files)
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-[var(--text-primary)] font-medium">{formatBytes(cat.sizeBytes)}</span>
                    <span className="text-xs text-[var(--text-tertiary)] w-12 text-right">
                      {cat.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Progress bar line */}
                <div className="h-1.5 w-full bg-[var(--surface-0)] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${cat.percentage}%`,
                      backgroundColor: cat.color.var,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Extension Distribution Table */}
        <div className="rv-card p-6 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <Database size={18} className="text-[var(--accent-cyan)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                File Formats & Extensions
              </h3>
            </div>
            <span className="text-xs text-[var(--text-ghost)]">
              {stats.extensions.length} extensions
            </span>
          </div>

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1 no-scrollbar">
            {stats.extensions.map((ext: { extension: string; count: number; sizeBytes: number }, idx: number) => {
              const extPercentage = stats.totalSizeBytes > 0 ? (ext.sizeBytes / stats.totalSizeBytes) * 100 : 0;
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)] hover:bg-[var(--surface-3)] transition-colors text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="px-2 py-1 rounded-lg bg-[var(--surface-4)] text-[var(--accent-cyan)] font-mono font-bold text-[11px]">
                      {ext.extension.toUpperCase()}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {formatNumber(ext.count)} {ext.count === 1 ? "file" : "files"}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono">
                    <span className="text-[var(--text-primary)] font-semibold">{formatBytes(ext.sizeBytes)}</span>
                    <span className="text-xs text-[var(--text-ghost)] w-12 text-right">
                      {extPercentage.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Top Largest Videos / Folders Section ────────────────────────── */}
      {stats.largestVideos && stats.largestVideos.length > 0 && (
        <div className="rv-card p-6 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <Film size={18} className="text-[var(--accent-amber)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Largest Video Folders by File Size
              </h3>
            </div>
            <span className="text-xs text-[var(--text-ghost)]">Top {stats.largestVideos.length}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.largestVideos.map((video: { relativePath: string; title: string; sizeBytes: number; clipCount: number }, idx: number) => (
              <div
                key={idx}
                onClick={() => navigate({ view: "VIEW_VIDEO", path: video.relativePath })}
                className="group p-4 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)] hover:border-[var(--accent-amber)] hover:bg-[var(--surface-3)] transition-all cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[var(--surface-4)] text-[var(--accent-amber)] font-mono font-bold text-xs flex items-center justify-center flex-shrink-0">
                    #{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-amber)] transition-colors">
                      {video.title}
                    </h4>
                    <p className="text-[11px] font-mono text-[var(--text-ghost)] truncate mt-0.5">
                      {video.relativePath}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0 ml-3 font-mono">
                  <div className="text-right">
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      {formatBytes(video.sizeBytes)}
                    </div>
                    <div className="text-[10px] text-[var(--text-ghost)]">
                      {video.clipCount} clips
                    </div>
                  </div>
                  <ArrowUpRight size={16} className="text-[var(--text-ghost)] group-hover:text-[var(--accent-amber)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
