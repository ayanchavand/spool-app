import React from "react";
import type { TagNode } from "./types";
import { Folder, FolderOpen, ChevronRight, ChevronDown } from "lucide-react";

interface CatTreeExplorerProps {
  nodes: TagNode[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
  expandedNodes: Record<string, boolean>;
  onToggleExpand: (path: string) => void;
}

export function CatTreeExplorer({
  nodes,
  selectedPath,
  onSelect,
  expandedNodes,
  onToggleExpand,
}: CatTreeExplorerProps) {
  function renderNode(node: TagNode, depth: number = 0) {
    const isExpanded = !!expandedNodes[node.fullPath];
    const isSelected = selectedPath === node.fullPath;
    const hasChildren = node.children.length > 0;

    return (
      <div key={node.fullPath} className="flex flex-col">
        <div
          onClick={() => onSelect(node.fullPath)}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          className={`flex items-center gap-2 py-2 pr-3 rounded-lg cursor-pointer transition-all border my-0.5 ${
            isSelected
              ? "bg-amber-500/20 border-amber-400 text-amber-300 font-semibold"
              : "border-transparent text-white/80 hover:text-white hover:bg-white/5"
          }`}
        >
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
            <span className="w-4 shrink-0" />
          )}

          {isSelected ? (
            <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-white/50 shrink-0" />
          )}

          <span className="font-mono text-xs truncate flex-1">
            {node.name}
          </span>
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
    <div className="flex flex-col space-y-0.5 max-h-72 overflow-y-auto pr-1">
      {nodes.map((node) => renderNode(node, 0))}
    </div>
  );
}
