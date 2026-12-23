import { Star } from "lucide-react";
import type { LibraryEntry } from "./useCanvasLibraryIndex";

export interface CanvasHoverInfoProps {
  x: number;
  y: number;
  path: string;
  entry?: LibraryEntry;
}

/** Small tooltip with filename, tags and rating (from the library scan). */
export function CanvasHoverInfo({ x, y, path, entry }: CanvasHoverInfoProps) {
  const left = Math.min(x + 14, window.innerWidth - 270);
  const top = Math.min(y + 18, window.innerHeight - 110);
  return (
    <div className="rv-hover-info" style={{ left, top }} role="tooltip">
      <div className="rv-hover-info-name">{entry?.filename || path.split("/").pop() || path}</div>
      {entry?.rating ? (
        <div className="rv-hover-info-rating" aria-label={`Rating ${entry.rating}`}>
          {Array.from({ length: Math.min(5, Math.round(entry.rating)) }, (_, i) => (
            <Star key={i} size={10} fill="currentColor" />
          ))}
        </div>
      ) : null}
      {entry?.tags.length ? (
        <div className="rv-hover-info-tags">
          {entry.tags.slice(0, 8).map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      ) : (
        <div className="rv-hover-info-empty">{entry ? "No tags" : "Not in the scanned library"}</div>
      )}
    </div>
  );
}
