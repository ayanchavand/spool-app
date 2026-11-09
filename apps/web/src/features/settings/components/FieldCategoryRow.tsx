import React from "react";
import { Edit, Trash2 } from "lucide-react";
import { Badge, Card, IconButton } from "../../../components/ui";
import type { LibraryConfigField } from "@reference-vault/shared";

interface FieldCategoryRowProps {
  field: LibraryConfigField;
  onEdit: (field: LibraryConfigField) => void;
  onDelete: (fieldName: string) => void;
}

export function FieldCategoryRow({ field, onEdit, onDelete }: FieldCategoryRowProps) {
  const isVideo = field.type === "video";
  const isClip = field.type === "clip";
  const isFolder = field.type === "folder";

  return (
    <div className="p-3 flex flex-col justify-between gap-2.5 rounded-none border border-[var(--border-default)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold text-xs text-[var(--text-primary)] truncate">{field.name}</p>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-none border font-bold ${
                isVideo
                  ? "bg-[var(--accent-subtle)] text-[var(--accent)] border-[var(--accent-border)]"
                  : isClip
                  ? "bg-cyan-400/10 text-cyan-300 border-cyan-400/20"
                  : "bg-emerald-400/10 text-emerald-300 border-emerald-400/20"
              }`}
            >
              {isVideo ? "For Videos" : isClip ? "For Clips" : "For Folders"}
            </span>

            {isFolder && field.leafOnly && (
              <span title="Only applies to folders that directly contain images or videos">
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-none bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 cursor-help">
                  🌿 Media Folders Only
                </span>
              </span>
            )}
            {isFolder && !field.leafOnly && (
              <span title="Applies to all folders and subfolders in your library">
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-none bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 cursor-help">
                  📁 All Folders
                </span>
              </span>
            )}

            {field.group && (
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-none bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                📦 {field.group}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-[var(--text-tertiary)]">
              {field.isMulti ? "Multi-select" : "Single-select"}
            </span>
            <span className="text-[10px] font-mono text-[var(--text-ghost)]">
              • {field.values.length} option{field.values.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <IconButton
            icon={<Edit size={13} />}
            label="Edit category"
            onClick={() => onEdit(field)}
            className="rounded-none h-7 w-7 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
          />
          <IconButton
            icon={<Trash2 size={13} />}
            label="Delete category"
            onClick={() => onDelete(field.name)}
            className="rounded-none h-7 w-7 text-red-400 hover:text-red-300 hover:bg-red-500/10"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1 pt-0.5">
        {field.values.map((val) => (
          <span
            key={val}
            className="text-[10px] font-mono px-1.5 py-0.2 rounded-none bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-default)]"
          >
            {val}
          </span>
        ))}
      </div>
    </div>
  );
}
