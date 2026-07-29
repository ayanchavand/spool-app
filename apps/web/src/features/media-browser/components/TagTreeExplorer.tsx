import React from "react";
import type { TagNode } from "./types";
import { Folder, FolderOpen, ChevronRight, ChevronDown } from "lucide-react";
import { Badge } from "../../../components/ui";

interface TagTreeExplorerProps {
  nodes: TagNode[];
  selectedTag: string | null;
  onSelectTag: (tag: string | null) => void;
  expandedTags: Record<string, boolean>;
  onToggleExpand: (path: string) => void;
  onDropOnTag?: (mediaPath: string, targetTag: string) => void;
}

export function TagTreeExplorer({
  nodes,
  selectedTag,
  onSelectTag,
  expandedTags,
  onToggleExpand,
  onDropOnTag,
}: TagTreeExplorerProps) {
  function renderNode(node: TagNode, depth: number = 0) {
    const isExpanded = !!expandedTags[node.fullPath];
    const isSelected = selectedTag === node.fullPath;
    const hasChildren = node.children.length > 0;

    return (
      <div key={node.fullPath} className="flex flex-col">
        <div
          onClick={() => onSelectTag(isSelected ? null : node.fullPath)}
          onDragOver={(e) => {
            if (onDropOnTag) {
              e.preventDefault();
              e.currentTarget.classList.add("bg-amber-500/20", "border-amber-400");
            }
          }}
          onDragLeave={(e) => {
            if (onDropOnTag) {
              e.currentTarget.classList.remove("bg-amber-500/20", "border-amber-400");
            }
          }}
          onDrop={(e) => {
            if (onDropOnTag) {
              e.preventDefault();
              e.currentTarget.classList.remove("bg-amber-500/20", "border-amber-400");
              const mediaPath = e.dataTransfer.getData("text/plain");
              if (mediaPath) {
                onDropOnTag(mediaPath, node.fullPath);
              }
            }
          }}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          className={`flex items-center justify-between py-1.5 pr-2 rounded-lg cursor-pointer transition-all border my-0.5 ${
            isSelected
              ? "bg-amber-500/15 border-amber-500/30 text-amber-300 font-semibold"
              : "border-transparent text-white/70 hover:text-white hover:bg-white/5"
          }`}
        >
          <div className="flex items-center gap-1.5 overflow-hidden flex-1">
            {hasChildren ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand(node.fullPath);
                }}
                className="p-0.5 text-white/40 hover:text-white transition-colors"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4" />
            )}

            {isExpanded ? (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-white/40 shrink-0" />
            )}

            <span className="font-mono text-xs truncate">
              {node.name}
            </span>
          </div>

          <Badge variant={isSelected ? "accent" : "default"} className="text-[10px] py-0 px-1.5 font-mono">
            {node.count}
          </Badge>
        </div>

        {hasChildren && isExpanded && (
          <div className="flex flex-col">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-0.5">
      {nodes.map((node) => renderNode(node, 0))}
    </div>
  );
}
