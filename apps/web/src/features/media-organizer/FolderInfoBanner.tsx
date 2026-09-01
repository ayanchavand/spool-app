import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileText,
  Link as LinkIcon,
  ExternalLink,
  Edit3,
  Plus,
  ChevronDown,
  Tag,
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  FolderTree,
  Sliders,
  Sparkles,
  Package,
} from "lucide-react";
import type { FolderMetadata, LibraryConfig } from "@reference-vault/shared";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; size?: number }>> = {
  User: User,
  Trees: Trees,
  Sword: Sword,
  Camera: Camera,
  Box: Box,
  Shield: Shield,
  Flame: Flame,
  Tag: Tag,
  FolderTree: FolderTree,
  Sliders: Sliders,
  Sparkles: Sparkles,
};

function getGroupIcon(iconName?: string) {
  if (iconName && ICON_MAP[iconName]) {
    return ICON_MAP[iconName];
  }
  return Package;
}

interface FolderInfoBannerProps {
  folderPath: string;
  folderName: string;
  metadata?: FolderMetadata | null;
  libraryConfig?: LibraryConfig;
  onEdit: () => void;
}

export function FolderInfoBanner({
  folderPath,
  folderName,
  metadata,
  libraryConfig,
  onEdit,
}: FolderInfoBannerProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const groups = useMemo(() => libraryConfig?.groups || [], [libraryConfig?.groups]);
  const fields = useMemo(() => libraryConfig?.fields || [], [libraryConfig?.fields]);

  const hasDescription = !!metadata?.description?.trim();
  const sources = metadata?.sources || [];
  const hasSources = sources.length > 0;

  const attributes = metadata?.attributes || {};
  const attributeEntries = useMemo(() => {
    return Object.entries(attributes).filter(([_, val]) => {
      if (Array.isArray(val)) return val.length > 0;
      return typeof val === "string" && val.trim().length > 0;
    });
  }, [attributes]);
  const hasAttributes = attributeEntries.length > 0;

  const groupedShowcases = useMemo(() => {
    if (!hasAttributes) return [];

    interface GroupShowcase {
      id: string;
      title: string;
      icon?: string;
      isLeafScope?: boolean;
      entries: Array<{ key: string; label: string; values: string[] }>;
    }

    const groupMap = new Map<string, GroupShowcase>();
    const ungroupedEntries: Array<{ key: string; label: string; values: string[] }> = [];

    for (const [attrKey, attrVal] of attributeEntries) {
      const values = Array.isArray(attrVal)
        ? attrVal.filter(Boolean)
        : typeof attrVal === "string" && attrVal.trim()
        ? [attrVal.trim()]
        : [];
      if (values.length === 0) continue;

      const matchingField = fields.find((f) => f.name.toLowerCase() === attrKey.toLowerCase());
      const matchingGroup = matchingField?.group
        ? groups.find(
            (g) =>
              g.id === matchingField.group ||
              g.name.toLowerCase() === matchingField.group?.toLowerCase()
          )
        : undefined;

      if (matchingGroup) {
        let showcase = groupMap.get(matchingGroup.id);
        if (!showcase) {
          showcase = {
            id: matchingGroup.id,
            title: matchingGroup.name,
            icon: matchingGroup.icon,
            isLeafScope: matchingGroup.targetType === "folder" || matchingField?.leafOnly,
            entries: [],
          };
          groupMap.set(matchingGroup.id, showcase);
        }
        showcase.entries.push({ key: attrKey, label: matchingField?.name || attrKey, values });
      } else {
        ungroupedEntries.push({
          key: attrKey,
          label: matchingField?.name || attrKey,
          values,
        });
      }
    }

    const list: GroupShowcase[] = Array.from(groupMap.values());
    if (ungroupedEntries.length > 0) {
      list.push({
        id: "__general__",
        title: "General Details",
        icon: "Tag",
        entries: ungroupedEntries,
      });
    }
    return list;
  }, [attributeEntries, fields, groups, hasAttributes]);

  const hasContent = hasDescription || hasSources || hasAttributes;

  if (!hasContent) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="mb-3 p-2.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-2)]/50 hover:bg-[var(--surface-2)] transition-all flex items-center justify-between gap-3 group"
      >
        <div className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
          <FileText size={13} className="text-[var(--accent)] opacity-70" />
          <span>No folder details, notes, or source links added yet.</span>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="rv-btn rv-btn-secondary rv-btn-xs flex items-center gap-1.5 text-xs font-medium cursor-pointer"
        >
          <Plus size={12} className="text-emerald-400" />
          <span>Add details & notes</span>
        </button>
      </motion.div>
    );
  }

  const descText = metadata?.description || "";
  const isLongDescription = descText.length > 180 || descText.includes("\n");

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="mb-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3.5 text-xs shadow-xs transition-all space-y-3"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
          <FileText size={13} className="text-[var(--accent)] shrink-0" />
          <span>Folder Details & Properties</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onEdit}
            className="rv-btn rv-btn-ghost rv-btn-xs text-[11px] flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Edit folder attributes, description & sources"
          >
            <Edit3 size={11} className="text-[var(--accent)]" />
            <span>Edit</span>
          </button>

          {isLongDescription && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              title={isExpanded ? "Collapse notes" : "Expand full notes"}
            >
              <motion.span
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.2 }}
                className="flex items-center"
              >
                <ChevronDown size={14} />
              </motion.span>
            </button>
          )}
        </div>
      </div>

      {/* Cohesive Attribute Group Table Showcases */}
      {hasAttributes && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-0.5">
          {groupedShowcases.map((showcase) => {
            const GroupIcon = getGroupIcon(showcase.icon);
            return (
              <div
                key={showcase.id}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)]/80 backdrop-blur-sm overflow-hidden shadow-xs flex flex-col"
              >
                {/* Dossier / Spec Header */}
                <div className="flex items-center justify-between px-3 py-2 bg-[var(--surface-2)]/80 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <div className="p-1 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                      <GroupIcon size={12} />
                    </div>
                    <span className="font-semibold text-xs text-white tracking-wide">
                      {showcase.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--text-tertiary)]">
                    {showcase.isLeafScope && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 font-medium">
                        🌿 Leaf Specs
                      </span>
                    )}
                    <span className="text-[var(--text-ghost)]">
                      {showcase.entries.length} {showcase.entries.length === 1 ? "field" : "fields"}
                    </span>
                  </div>
                </div>

                {/* Spec Table Rows */}
                <div className="divide-y divide-[var(--border-subtle)] flex-1 text-xs">
                  {showcase.entries.map((entry) => (
                    <div
                      key={entry.key}
                      className="grid grid-cols-[130px_1fr] items-center hover:bg-white/[0.02] transition-colors min-h-[34px]"
                    >
                      <div className="px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] font-medium border-r border-[var(--border-subtle)] bg-[var(--surface-2)]/25 truncate">
                        {entry.label}
                      </div>
                      <div className="px-3 py-1.5 flex flex-wrap items-center gap-1.5">
                        {entry.values.map((v, vIdx) => (
                          <span
                            key={vIdx}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 text-xs font-medium"
                          >
                            {v}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Description Text */}
      {hasDescription && (
        <div className="text-[var(--text-primary)] text-xs leading-relaxed whitespace-pre-line font-sans pt-0.5">
          <AnimatePresence mode="wait" initial={false}>
            {isExpanded || !isLongDescription ? (
              <motion.div
                key="expanded"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                {descText}
              </motion.div>
            ) : (
              <motion.div
                key="collapsed"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="line-clamp-2"
              >
                {descText}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Source Links Pills */}
      {hasSources && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-ghost)] mr-1 flex items-center gap-1">
            <LinkIcon size={10} /> Sources:
          </span>
          {sources.map((src) => (
            <div
              key={src.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--surface-3)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-muted)] transition-all text-[11px]"
            >
              <span className="font-medium text-[var(--text-secondary)]">{src.title}</span>
              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--accent)] hover:underline flex items-center gap-0.5 ml-0.5"
                  title={`Open link: ${src.url}`}
                >
                  <ExternalLink size={10} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
