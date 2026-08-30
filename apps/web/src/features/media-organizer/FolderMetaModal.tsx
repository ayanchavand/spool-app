import { useState, useEffect } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import {
  Folder,
  FileText,
  Link as LinkIcon,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Info,
} from "lucide-react";
import type { FolderMetadata, FolderSource } from "@reference-vault/shared";

interface FolderMetaModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderPath: string;
  folderName: string;
  initialMetadata?: FolderMetadata | null;
  onSave: (metadata: FolderMetadata) => Promise<void>;
}

export function FolderMetaModal({
  isOpen,
  onClose,
  folderPath,
  folderName,
  initialMetadata,
  onSave,
}: FolderMetaModalProps) {
  const [description, setDescription] = useState("");
  const [sources, setSources] = useState<FolderSource[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDescription(initialMetadata?.description || "");
      setSources(initialMetadata?.sources || []);
      setNewTitle("");
      setNewUrl("");
      setError(null);
    }
  }, [isOpen, initialMetadata]);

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

      await onSave({
        description: description.trim(),
        sources: finalSources,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to save folder details");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={`Folder Notes & Sources: ${folderName}`}
      maxWidth="580px"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Folder Path Subtitle */}
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] -mt-2">
          <Folder size={13} className="text-amber-400 shrink-0" />
          <span className="font-mono">{folderPath}</span>
        </div>

        {/* Description / Notes Field */}
        <div className="space-y-1.5">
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
