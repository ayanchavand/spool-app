import React, { useState } from "react";
import { Dialog, Button, Input, Badge } from "../../../components/ui";
import { Folder, FolderPlus, Trash2 } from "lucide-react";

interface LocationManagerProps {
  isOpen: boolean;
  savedLocations: string[];
  activeRoot: string;
  isLoading: boolean;
  onSelect: (path: string) => void;
  onAdd: (path: string) => void;
  onRemove: (path: string) => void;
  onClose: () => void;
}

export function LocationManager({
  isOpen,
  savedLocations,
  activeRoot,
  isLoading,
  onSelect,
  onAdd,
  onRemove,
  onClose,
}: LocationManagerProps) {
  const [newPath, setNewPath] = useState("");

  function handleAdd() {
    const trimmed = newPath.trim();
    if (!trimmed || isLoading) return;
    onAdd(trimmed);
    setNewPath("");
  }

  return (
    <Dialog open={isOpen} onClose={onClose} title="Media Locations">
      <div className="space-y-6">
        <p className="text-xs font-mono text-white/50">
          Manage local folder locations containing images, GIFs, and reference loops.
        </p>

        {/* Locations List */}
        {savedLocations.length > 0 && (
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
              Saved Folder Roots
            </span>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {savedLocations.map((loc) => {
                const isActive = loc === activeRoot;
                return (
                  <div
                    key={loc}
                    onClick={() => {
                      if (!isActive && !isLoading) onSelect(loc);
                    }}
                    className={`flex items-center justify-between p-3 rounded-lg border transition-all cursor-pointer ${
                      isActive
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                        : "bg-surface-2 border-white/10 hover:border-white/20 text-white/70 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Folder className={`w-4 h-4 shrink-0 ${isActive ? "text-amber-400" : "text-white/40"}`} />
                      <span className="font-mono text-xs truncate" title={loc}>
                        {loc}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isActive && (
                        <Badge variant="accent" className="text-[10px]">
                          Active
                        </Badge>
                      )}
                      {!isActive && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemove(loc);
                          }}
                          className="p-1 text-white/30 hover:text-red-400 transition-colors"
                          title="Remove location"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Add Folder Section */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <span className="text-[10px] font-mono uppercase tracking-wider text-white/40">
            Add New Folder Path
          </span>
          <div className="flex items-center gap-2">
            <Input
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="/absolute/path/to/media"
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              disabled={isLoading}
              className="flex-1 font-mono text-xs"
            />
            <Button
              variant="primary"
              onClick={handleAdd}
              disabled={!newPath.trim() || isLoading}
            >
              <FolderPlus className="w-4 h-4 mr-1.5 inline-block" />
              {isLoading ? "Scanning..." : "Add"}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
