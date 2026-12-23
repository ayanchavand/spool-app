import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { CanvasNode } from "@reference-vault/shared";
import { useEscapeLayer } from "./useEscapeLayer";
import type { LibraryEntry } from "./useCanvasLibraryIndex";

export interface CanvasRelinkDialogProps {
  node: CanvasNode;
  entries: LibraryEntry[];
  onPick: (entry: LibraryEntry) => void;
  onClose: () => void;
}

/** Choose a library file to replace a missing (or wrong) reference. */
export function CanvasRelinkDialog({ node, entries, onPick, onClose }: CanvasRelinkDialogProps) {
  const [query, setQuery] = useState("");
  useEscapeLayer(true, onClose);
  const wantVideo = node.type === "video";
  const currentName = (node.relativePath || "").split("/").pop()?.toLowerCase() || "";

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries
      .filter((e) => (wantVideo ? e.kind === "video" || e.kind === "clip" : e.kind === "image" || e.kind === "gif"))
      .filter((e) => !q || e.relativePath.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.filename.toLowerCase() === currentName) - Number(a.filename.toLowerCase() === currentName))
      .slice(0, 150);
  }, [entries, query, wantVideo, currentName]);

  return createPortal(
    <div className="rv-relink-backdrop" onPointerDown={onClose}>
      <div
        className="rv-relink-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Relink media"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="rv-relink-title">Relink {node.relativePath ? `"${node.relativePath.split("/").pop()}"` : "media"}</div>
        <input
          autoFocus
          type="text"
          value={query}
          placeholder="Search the library by path or tag…"
          aria-label="Search library"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="rv-relink-list" role="listbox">
          {results.map((e) => (
            <button key={e.relativePath} type="button" role="option" aria-selected={false} onClick={() => onPick(e)}>
              <span className="rv-relink-name">{e.filename}</span>
              <span className="rv-relink-path font-mono">{e.relativePath}</span>
            </button>
          ))}
          {results.length === 0 && <div className="rv-relink-empty">No matching library files</div>}
        </div>
      </div>
    </div>,
    document.body
  );
}
