import React, { useState, useMemo } from "react";
import { Folder, FolderPlus, FolderOpen, Copy, Check, AlertCircle, CornerDownRight } from "lucide-react";
import { Input, useToast } from "../../../components/ui";
import type { MediaFolderNode } from "@reference-vault/shared";

interface FlattenedFolder {
  path: string;
  name: string;
  depth: number;
}

function flattenFolderNodes(nodes: MediaFolderNode[], depth = 0): FlattenedFolder[] {
  const result: FlattenedFolder[] = [];
  for (const node of nodes) {
    result.push({ path: node.path, name: node.name, depth });
    if (node.subfolders && node.subfolders.length > 0) {
      result.push(...flattenFolderNodes(node.subfolders, depth + 1));
    }
  }
  return result;
}

interface FolderComboboxProps {
  folders: MediaFolderNode[];
  selectedFolder: string;
  onChangeFolder: (folder: string) => void;
  disabled?: boolean;
}

export function FolderCombobox({
  folders,
  selectedFolder,
  onChangeFolder,
  disabled = false,
}: FolderComboboxProps) {
  const { showToast } = useToast();
  const [existingFolder, setExistingFolder] = useState(selectedFolder);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [customPath, setCustomPath] = useState("");
  const [subfolderName, setSubfolderName] = useState("");
  const [pathCopied, setPathCopied] = useState(false);

  // Last value this component reported to the parent. The parent echoes it
  // back as `selectedFolder`; only a value that differs from it is a real
  // external change (e.g. Pinterest preview suggesting a board folder). Without
  // this guard the echoed "parent/sub" was copied into existingFolder and the
  // subfolder was appended again on every render ("sub/sub/sub...").
  const lastEmittedRef = React.useRef(selectedFolder);

  React.useEffect(() => {
    if (selectedFolder === lastEmittedRef.current) return;
    lastEmittedRef.current = selectedFolder;
    setExistingFolder(selectedFolder);
    setSubfolderName("");
    setCustomPath("");
    setIsCustomMode(false);
  }, [selectedFolder]);

  const flattenedFolders = useMemo(() => flattenFolderNodes(folders), [folders]);

  // Clean effective path calculation
  const effectiveTarget = useMemo(() => {
    let target = isCustomMode ? customPath.trim() : existingFolder.trim();
    if (!isCustomMode && subfolderName.trim()) {
      target = target ? `${target}/${subfolderName.trim()}` : subfolderName.trim();
    }
    return target
      .replace(/\\/g, "/")
      .replace(/^refvault_media(\/|$)/i, "")
      .split("/")
      .map((seg) => seg.trim())
      .filter((seg) => seg !== "" && seg !== "." && seg !== "..")
      .join("/");
  }, [isCustomMode, customPath, existingFolder, subfolderName]);

  const hasIllegalChars = useMemo(() => {
    const raw = isCustomMode ? customPath : subfolderName;
    return /[:*?"<>|]/.test(raw) || /(^|[\\/])\.\.([\\/]|$)/.test(raw);
  }, [isCustomMode, customPath, subfolderName]);

  // When the existing folder isn't in the list (e.g. a suggested new folder),
  // still show it in the select instead of silently displaying the root.
  const existingIsListed = existingFolder === "" || flattenedFolders.some((f) => f.path === existingFolder);

  const handleCopyPath = () => {
    const full = `refvault_media/${effectiveTarget || ""}`.replace(/\/+$/, "");
    navigator.clipboard.writeText(full);
    setPathCopied(true);
    showToast({
      type: "info",
      title: "Path Copied",
      message: `Copied: ${full}`,
    });
    setTimeout(() => setPathCopied(false), 2000);
  };

  // Sync to parent when effective target changes
  React.useEffect(() => {
    if (effectiveTarget === lastEmittedRef.current) return;
    lastEmittedRef.current = effectiveTarget;
    onChangeFolder(effectiveTarget);
  }, [effectiveTarget, onChangeFolder]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
          <Folder className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Destination Folder</span>
        </label>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            // Start the new-folder path from the current selection so toggling
            // modes doesn't silently reset the destination to the media root.
            setCustomPath(isCustomMode ? "" : existingFolder);
            setIsCustomMode((prev) => !prev);
            setSubfolderName("");
          }}
          className="text-xs font-semibold text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer select-none"
        >
          {isCustomMode ? (
            <>
              <Folder className="w-3 h-3" /> Select Existing
            </>
          ) : (
            <>
              <FolderPlus className="w-3 h-3" /> + New Folder
            </>
          )}
        </button>
      </div>

      {isCustomMode ? (
        <div className="space-y-1.5">
          <div className="relative flex items-center">
            <FolderPlus className="w-4 h-4 text-[var(--accent)] absolute left-3 pointer-events-none" />
            <Input
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              placeholder="e.g. concept_art/weapons or props/batch1"
              disabled={disabled}
              className="pl-9 text-xs font-mono"
              autoFocus
            />
          </div>
          {hasIllegalChars ? (
            <p className="text-xs text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              Folder name cannot contain : * ? " &lt; &gt; | or ..
            </p>
          ) : (
            <p className="text-[11px] text-[var(--text-tertiary)] font-mono">
              Nested folders will be created automatically in your vault.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <select
            value={existingFolder}
            onChange={(e) => setExistingFolder(e.target.value)}
            disabled={disabled}
            aria-label="Select Target Folder"
            className="rv-input w-full text-xs font-mono cursor-pointer py-2 pl-3 pr-8 appearance-none bg-[var(--surface-2)]"
          >
            <option value="">📁 / (Root Vault Media Folder)</option>
            {!existingIsListed && (
              <option value={existingFolder}>📁 {existingFolder} (new)</option>
            )}
            {flattenedFolders.map((f) => (
              <option key={f.path} value={f.path}>
                {"\u00A0\u00A0".repeat(f.depth)}📁 {f.name} ({f.path})
              </option>
            ))}
          </select>

          {/* Optional nested subfolder */}
          <div className="flex items-center gap-2 pt-0.5">
            <CornerDownRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0 ml-1" />
            <Input
              value={subfolderName}
              onChange={(e) => setSubfolderName(e.target.value)}
              placeholder="Optional subfolder name (e.g. batch_01)"
              disabled={disabled}
              className="text-xs font-mono flex-1 h-8"
            />
          </div>
          {hasIllegalChars && (
            <p className="text-xs text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              Folder name cannot contain : * ? " &lt; &gt; | or ..
            </p>
          )}
        </div>
      )}

      {/* Destination Preview Chip */}
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-mono text-[var(--text-primary)] font-semibold truncate block">
              refvault_media/{effectiveTarget || "(root)"}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyPath}
          className="p-1 rounded-md border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] transition cursor-pointer select-none shrink-0"
          title="Copy full path"
          aria-label="Copy full path"
        >
          {pathCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
