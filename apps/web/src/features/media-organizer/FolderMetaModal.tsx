import { useState, useEffect, useMemo } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import {
  Folder,
  FileText,
  Link as LinkIcon,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Sliders,
  Tag,
  Lock,
  Sparkles,
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Power,
  Package,
  FolderTree,
  ChevronDown,
} from "lucide-react";
import type { FolderMetadata, FolderSource, LibraryConfig, LibraryConfigField, AttributeGroup } from "@reference-vault/shared";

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

interface FolderMetaModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderPath: string;
  folderName: string;
  isLeaf?: boolean;
  libraryConfig?: LibraryConfig;
  initialMetadata?: FolderMetadata | null;
  onSave: (metadata: FolderMetadata) => Promise<void>;
}

export function FolderMetaModal({
  isOpen,
  onClose,
  folderPath,
  folderName,
  isLeaf = true,
  libraryConfig,
  initialMetadata,
  onSave,
}: FolderMetaModalProps) {
  const [description, setDescription] = useState("");
  const [sources, setSources] = useState<FolderSource[]>([]);
  const [attributes, setAttributes] = useState<Record<string, string | string[]>>({});
  const [enabledGroups, setEnabledGroups] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(() => libraryConfig?.groups || [], [libraryConfig?.groups]);

  const folderFields = useMemo(() => {
    return libraryConfig?.fields.filter((f) => f.type === "folder") || [];
  }, [libraryConfig]);

  useEffect(() => {
    if (isOpen) {
      setDescription(initialMetadata?.description || "");
      setSources(initialMetadata?.sources || []);
      setAttributes(initialMetadata?.attributes || {});
      setEnabledGroups(initialMetadata?.enabledGroups || []);
      setNewTitle("");
      setNewUrl("");
      setError(null);
    }
  }, [isOpen, initialMetadata]);

  // Group status helper
  const isGroupActiveOnFolder = (groupId: string): boolean => {
    if (enabledGroups.length === 0) {
      // Default: active if globally enabled
      const g = groups.find((grp) => grp.id === groupId);
      return g ? g.enabled !== false : true;
    }
    return enabledGroups.includes(groupId);
  };

  const handleToggleGroupActive = (groupId: string) => {
    const activeNow = isGroupActiveOnFolder(groupId);
    if (enabledGroups.length === 0) {
      // Initialize enabledGroups with all currently active groups minus the toggled one
      const currentlyActive = groups
        .filter((g) => g.enabled !== false)
        .map((g) => g.id);
      if (activeNow) {
        setEnabledGroups(currentlyActive.filter((id) => id !== groupId));
      } else {
        setEnabledGroups([...currentlyActive, groupId]);
      }
    } else {
      if (activeNow) {
        setEnabledGroups((prev) => prev.filter((id) => id !== groupId));
      } else {
        setEnabledGroups((prev) => [...prev, groupId]);
      }
    }
  };

  const handleToggleMultiAttribute = (fieldName: string, value: string) => {
    setAttributes((prev) => {
      const current = prev[fieldName];
      const arr = Array.isArray(current) ? [...current] : typeof current === "string" && current ? [current] : [];
      const index = arr.indexOf(value);
      if (index >= 0) {
        arr.splice(index, 1);
      } else {
        arr.push(value);
      }
      return {
        ...prev,
        [fieldName]: arr,
      };
    });
  };

  const handleSetSingleAttribute = (fieldName: string, value: string) => {
    setAttributes((prev) => {
      const next = { ...prev };
      if (!value) {
        delete next[fieldName];
      } else {
        next[fieldName] = value;
      }
      return next;
    });
  };

  const handleAddSource = () => {
    if (!newTitle.trim() && !newUrl.trim()) return;

    let title = newTitle.trim();
    const url = newUrl.trim();

    if (!title && url) {
      try {
        const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
        title = parsed.hostname.replace(/^www\./, "");
      } catch {
        title = url;
      }
    }

    const newSource: FolderSource = {
      id: `src_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: title || "Reference Link",
      url: url ? (url.startsWith("http") ? url : `https://${url}`) : undefined,
    };

    setSources((prev) => [...prev, newSource]);
    setNewTitle("");
    setNewUrl("");
  };

  const handleRemoveSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);

    try {
      // If user typed into the new source fields without clicking add, include it
      let finalSources = [...sources];
      if (newTitle.trim() || newUrl.trim()) {
        let title = newTitle.trim();
        const url = newUrl.trim();
        if (!title && url) {
          try {
            const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
            title = parsed.hostname.replace(/^www\./, "");
          } catch {
            title = url;
          }
        }
        finalSources.push({
          id: `src_${Date.now()}`,
          title: title || "Reference Link",
          url: url ? (url.startsWith("http") ? url : `https://${url}`) : undefined,
        });
      }

      // Filter attributes so empty arrays or empty strings are cleaned up
      const cleanedAttrs: Record<string, string | string[]> = {};
      Object.entries(attributes).forEach(([key, val]) => {
        if (Array.isArray(val)) {
          if (val.length > 0) cleanedAttrs[key] = val;
        } else if (typeof val === "string" && val.trim()) {
          cleanedAttrs[key] = val.trim();
        }
      });

      await onSave({
        description: description.trim(),
        sources: finalSources,
        attributes: cleanedAttrs,
        enabledGroups: enabledGroups.length > 0 ? enabledGroups : undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to save folder details");
    } finally {
      setIsSaving(false);
    }
  };

  // Group fields
  const { groupedFields, ungroupedFields } = useMemo(() => {
    const map: Record<string, LibraryConfigField[]> = {};
    const ungrouped: LibraryConfigField[] = [];

    folderFields.forEach((field) => {
      if (field.group) {
        const matchingGroup = groups.find(
          (g) => g.id === field.group || g.name.toLowerCase() === field.group?.toLowerCase()
        );
        const groupKey = matchingGroup ? matchingGroup.id : field.group;
        if (!map[groupKey]) {
          map[groupKey] = [];
        }
        map[groupKey].push(field);
      } else {
        ungrouped.push(field);
      }
    });

    return { groupedFields: map, ungroupedFields: ungrouped };
  }, [folderFields, groups]);

  const renderFieldInput = (field: LibraryConfigField) => {
    const isLeafRestricted = field.leafOnly && !isLeaf;
    const selectedVal = attributes[field.name];

    return (
      <div
        key={field.name}
        className={`space-y-2 p-3 rounded-xl transition-all ${
          isLeafRestricted
            ? "bg-white/[0.01] border border-dashed border-white/10 opacity-60"
            : "bg-[var(--surface-2)]/70 border border-[var(--border-subtle)] hover:border-[var(--border-hover)]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-white tracking-wide uppercase">
              {field.name}
            </span>
            <span className="text-[9px] font-mono text-[var(--text-ghost)] uppercase">
              • {field.isMulti ? "Multi-Select" : "Single Choice"}
            </span>
          </div>

          {field.leafOnly ? (
            <span
              className={`text-[9px] font-mono px-2 py-0.5 rounded-full flex items-center gap-1 font-medium ${
                isLeaf
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent-border)]"
              }`}
            >
              {isLeafRestricted && <Lock size={9} />}
              <span>🌿 Leaf Only</span>
            </span>
          ) : (
            <span className="text-[9px] font-mono text-[var(--text-ghost)] px-2 py-0.5 rounded-full bg-white/5 border border-white/5">
              📁 All Folders
            </span>
          )}
        </div>

        {isLeafRestricted ? (
          <p className="text-[10px] text-[var(--accent)] opacity-80 font-mono italic py-1">
            This category is configured for subfolders that directly hold images and videos.
          </p>
        ) : field.isMulti ? (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {field.values.map((val) => {
              const isSelected =
                Array.isArray(selectedVal) && selectedVal.includes(val);
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleToggleMultiAttribute(field.name, val)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                    isSelected
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400 font-bold shadow-xs scale-[1.02]"
                      : "bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                  }`}
                >
                  {val} {isSelected && "✓"}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="pt-0.5 relative flex items-center">
            <select
              value={(selectedVal as string) || ""}
              onChange={(e) => handleSetSingleAttribute(field.name, e.target.value)}
              className="rv-input w-full text-xs font-mono bg-[var(--surface-3)] py-1.5 pr-8 appearance-none cursor-pointer focus:border-[var(--accent)]"
            >
              <option value="" className="bg-[var(--surface-2)] text-[var(--text-tertiary)]">Select {field.name}…</option>
              {field.values.map((val) => (
                <option key={val} value={val} className="bg-[var(--surface-2)] text-[var(--text-primary)]">
                  {val}
                </option>
              ))}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 text-[var(--text-tertiary)] pointer-events-none" aria-hidden="true" />
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={`Folder Details: ${folderName}`}
      maxWidth="650px"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Folder Path Subtitle & Item Status */}
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-tertiary)] -mt-2 pb-2 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Folder size={13} className="text-[var(--accent)] shrink-0" />
            <span className="font-mono truncate">{folderPath}</span>
          </div>
          <Badge
            variant="default"
            className={`text-[10px] font-mono shrink-0 ${
              isLeaf
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
            }`}
          >
            {isLeaf ? "🌿 Media Folder (Direct items)" : "📁 Folder Group (Subfolders)"}
          </Badge>
        </div>

        {/* ── Custom Folder Details & Groups Section ──────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-emerald-400 font-bold">
              <Tag size={12} className="text-emerald-400" />
              Custom Folder Details & Properties {folderFields.length > 0 && `(${folderFields.length})`}
            </label>
            {folderFields.length > 0 && isLeaf && (
              <span className="text-[10px] font-mono text-[var(--text-ghost)]">
                Structured reference tags
              </span>
            )}
          </div>

          {/* Attribute Group Activation Pills */}
          {groups.length > 0 && (
            <div className="space-y-1.5 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-[var(--text-tertiary)]">
                  Active Category Groups in this Folder:
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {groups.map((grp) => {
                  const Icon = getGroupIcon(grp.icon);
                  const isActive = isGroupActiveOnFolder(grp.id);
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => handleToggleGroupActive(grp.id)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer border ${
                        isActive
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold shadow-xs"
                          : "bg-[var(--surface-3)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                      }`}
                      title={isActive ? `Disable ${grp.name} for this folder` : `Enable ${grp.name} for this folder`}
                    >
                      <Icon size={12} className={isActive ? "text-emerald-400" : "text-[var(--text-tertiary)]"} />
                      <span>{grp.name}</span>
                      <span className="text-[10px]">{isActive ? "✓" : "+"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {folderFields.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-2)] text-[11px] text-[var(--text-tertiary)] flex items-center gap-2">
              <Sparkles size={13} className="text-[var(--accent)] shrink-0" />
              <span>
                No folder-level categories configured yet. You can create attributes (e.g. <em>Body Type</em>, <em>Pose Type</em>, <em>Height</em>) in <strong>Settings → Custom Categories</strong>.
              </span>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Render grouped sections */}
              {groups.map((group) => {
                const Icon = getGroupIcon(group.icon);
                const fields = groupedFields[group.id] || [];
                const isActive = isGroupActiveOnFolder(group.id);

                if (!isActive) {
                  return (
                    <div
                      key={group.id}
                      className="p-2.5 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-2)] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
                        <Icon size={14} />
                        <span className="font-semibold">{group.name}</span>
                        <span className="text-[10px] font-mono">({fields.length} attributes deactivated)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleGroupActive(group.id)}
                        className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        + Enable for this folder
                      </button>
                    </div>
                  );
                }

                if (fields.length === 0) return null;

                return (
                  <div
                    key={group.id}
                    className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--surface-1)] border border-emerald-500/20"
                  >
                    <div className="flex items-center justify-between pb-1 border-b border-white/5">
                      <div className="flex items-center gap-2">
                        <div className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400">
                          <Icon size={14} />
                        </div>
                        <span className="font-bold text-xs text-white font-mono">{group.name}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleGroupActive(group.id)}
                        className="text-[10px] font-mono text-white/40 hover:text-red-400 transition-colors cursor-pointer"
                        title="Deactivate this group for this folder"
                      >
                        Disable for folder
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {fields.map((field) => renderFieldInput(field))}
                    </div>
                  </div>
                );
              })}

              {/* Ungrouped Fields Section */}
              {ungroupedFields.length > 0 && (
                <div className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--surface-1)] border border-[var(--border-default)]">
                  {groups.length > 0 && (
                    <div className="pb-1 border-b border-white/5 text-xs font-bold text-white/70 font-mono flex items-center gap-1.5">
                      <Tag size={12} className="text-[var(--accent)]" />
                      <span>General / Standalone Attributes</span>
                    </div>
                  )}
                  <div className="space-y-2.5">
                    {ungroupedFields.map((field) => renderFieldInput(field))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Description / Notes Field */}
        <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
          <label className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
            <FileText size={12} className="text-[var(--accent)]" />
            Folder Description & Context
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add notes, artistic guidelines, mood/style descriptions, project context, or reminders for this folder…"
            rows={4}
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all resize-y"
          />
          <p className="text-[11px] text-[var(--text-ghost)] pl-1">
            Stored in <code className="font-mono text-[10px] bg-[var(--surface-3)] px-1 py-0.5 rounded">.folder_meta.json</code> inside this directory.
          </p>
        </div>

        {/* Sources & Citations Section */}
        <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
          <label className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
            <span className="flex items-center gap-1.5">
              <LinkIcon size={12} className="text-[var(--accent)]" />
              Source Citations & Reference URLs ({sources.length})
            </span>
          </label>

          {/* Existing sources list */}
          {sources.length > 0 && (
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] hover:border-[var(--border-hover)] transition-all text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <LinkIcon size={13} className="text-[var(--accent)] shrink-0 opacity-80" />
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {src.title}
                      </span>
                      {src.url && (
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[var(--accent)] truncate hover:underline flex items-center gap-1"
                        >
                          <span className="truncate">{src.url}</span>
                          <ExternalLink size={10} className="shrink-0" />
                        </a>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSource(src.id)}
                    className="p-1 rounded-md text-[var(--text-ghost)] hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                    title="Remove source"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Add new source input group */}
          <div className="p-2.5 rounded-xl bg-[var(--surface-3)] border border-[var(--border-subtle)] space-y-2">
            <div className="text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1">
              <Plus size={12} className="text-[var(--accent)]" /> Add New Source Link / Credit
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Title (e.g. ArtStation, Pinterest)"
                className="text-xs h-8"
              />
              <Input
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="URL (https://…)"
                className="text-xs h-8"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSource();
                  }
                }}
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddSource}
                disabled={!newTitle.trim() && !newUrl.trim()}
                className="rv-btn rv-btn-secondary rv-btn-xs text-xs flex items-center gap-1"
              >
                <Plus size={12} />
                <span>Add Source</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p className="rv-error-banner text-xs">
            {error}
          </p>
        )}

        {/* Modal Action Buttons */}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isSaving}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                <span>Saving…</span>
              </>
            ) : (
              "Save Details"
            )}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
