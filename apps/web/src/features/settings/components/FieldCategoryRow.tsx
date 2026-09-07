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
    <Card className="p-4.5 flex flex-col justify-between gap-3 group border-white/10 bg-surface-2/90 hover:border-white/20 transition-all shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold text-sm text-white truncate">{field.name}</p>
            <Badge
              variant={isVideo ? "accent" : isClip ? "info" : "default"}
              className={`text-[9px] font-mono py-0.5 ${
                isVideo
                  ? "bg-[var(--accent-subtle)] text-[var(--accent)] border-[var(--accent-border)]"
                  : isClip
                  ? "bg-purple-400/10 text-purple-300 border-purple-400/20"
                  : "bg-emerald-400/10 text-emerald-300 border-emerald-400/20"
              }`}
            >
              {isVideo ? "For Videos" : isClip ? "For Clips" : "For Folders"}
            </Badge>

            {isFolder && field.leafOnly && (
              <span title="Only applies to folders that directly contain images or videos">
                <Badge
                  variant="default"
                  className="text-[9px] font-mono py-0.5 bg-emerald-500/15 text-emerald-300 border-emerald-500/30 flex items-center gap-1 cursor-help"
                >
                  <span>🌿 Media Folders Only</span>
                </Badge>
              </span>
            )}
            {isFolder && !field.leafOnly && (
              <span title="Applies to all folders and subfolders in your library">
                <Badge
                  variant="default"
                  className="text-[9px] font-mono py-0.5 bg-cyan-500/10 text-cyan-300 border-cyan-500/20 cursor-help"
                >
                  <span>📁 All Folders</span>
                </Badge>
              </span>
            )}

            {field.group && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-md bg-white/[0.06] text-white/70 border border-white/10 flex items-center gap-1">
                <span>📦 {field.group}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="default" className="text-[10px] font-mono text-white/60">
              {field.isMulti ? "Multi-select" : "Single-select"}
            </Badge>
            <span className="text-[10px] font-mono text-white/40">
              {field.values.length} option{field.values.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
          <IconButton
            icon={<Edit size={14} />}
            label="Edit category"
            onClick={() => onEdit(field)}
          />
          <IconButton
            icon={<Trash2 size={14} />}
            label="Delete category"
            onClick={() => onDelete(field.name)}
            className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        {field.values.map((val) => (
          <Badge
            key={val}
            variant="default"
            className="text-[10px] font-mono bg-white/[0.04] text-white/80 border-white/10"
          >
            {val}
          </Badge>
        ))}
      </div>
    </Card>
  );
}
