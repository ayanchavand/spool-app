import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, HardDrive, Loader2, Usb } from "lucide-react";
import { useDriveStatus, useProjects, useSystemConfig, useUpdateSystemConfig, queryKeys } from "../../lib/queries";
import { isPathWithin, samePath } from "../../lib/paths";

interface WorkspaceOption {
  key: string;
  label: string;
  root: string;
  removable: boolean;
  projectCount: number;
}

interface WorkspaceSelectorProps {
  compact?: boolean;
}

/**
 * Picks the workspace: this computer or one connected drive. The project list
 * only ever shows the projects of the selected workspace.
 */
export function WorkspaceSelector({ compact = false }: WorkspaceSelectorProps) {
  const queryClient = useQueryClient();
  const { data: driveStatus } = useDriveStatus();
  const { data: systemConfig } = useSystemConfig();
  const { data: projectsData } = useProjects();
  const updateConfig = useUpdateSystemConfig();
  const [isOpen, setIsOpen] = useState(false);
  const [switchingKey, setSwitchingKey] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const options: WorkspaceOption[] = [];
  if (driveStatus?.localRoot) {
    options.push({
      key: "local",
      label: "This computer",
      root: driveStatus.localRoot,
      removable: false,
      projectCount: 0,
    });
  }
  for (const d of driveStatus?.connectedDrives ?? []) {
    if (!d.isRemovable || !d.workspaceRoot) continue;
    options.push({
      key: d.driveRoot,
      label: d.driveLabel || d.driveRoot,
      root: d.workspaceRoot,
      removable: true,
      projectCount: d.projects?.length ?? 0,
    });
  }

  const currentRoot = systemConfig?.projectsRoot ?? "";
  // The projects folder may be any folder on a drive, not just the suggested
  // one, so fall back to the drive that holds it. An unplugged drive matches
  // nothing, so "This computer" can still be picked for good.
  const current = currentRoot && !projectsData?.offline
    ? (options.find((o) => samePath(o.root, currentRoot)) ??
      options.find((o) => o.removable && isPathWithin(o.key, currentRoot)) ??
      options.find((o) => !o.removable && isPathWithin(o.root.split("/")[0] || "/", currentRoot)))
    : undefined;
  const hasDrives = options.some((o) => o.removable);
  // Nothing to choose between until a drive is connected.
  if (!hasDrives && (!current || current.key === "local")) return null;

  async function choose(option: WorkspaceOption) {
    if (option.key === current?.key) {
      setIsOpen(false);
      return;
    }
    setSwitchingKey(option.key);
    try {
      await updateConfig.mutateAsync({ projectsRoot: option.root });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
        queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }),
      ]);
      setIsOpen(false);
    } catch (err) {
      console.error("[WorkspaceSelector] Failed to switch workspace:", err);
    } finally {
      setSwitchingKey(null);
    }
  }

  const label = current?.label ?? "Workspace";
  const Icon = current?.removable ? Usb : HardDrive;

  return (
    <div className={`relative ${compact ? "w-auto" : "w-full text-left"}`} ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        title={`Drive: ${label}`}
        className={
          compact
            ? "flex items-center justify-center w-9 h-9 rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
            : "flex items-center justify-between w-full gap-2 rounded-none border border-[var(--border-default)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)]"
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
          {!compact && <span className="truncate font-medium text-[11px]">{label}</span>}
        </div>
        {!compact && (
          <ChevronDown
            className={`h-3 w-3 text-[var(--text-tertiary)] shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        )}
      </button>

      {isOpen && (
        <div
          className={`absolute ${compact ? "left-full top-0 ml-2" : "left-0 mt-1.5 w-full"} min-w-[240px] rounded-none border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 shadow-[var(--shadow-xl)] z-[var(--z-dropdown)]`}
          role="listbox"
        >
          <div className="px-2.5 py-1.5 border-b border-[var(--border-subtle)] mb-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-ghost)]">
            Drives
          </div>
          <div className="space-y-0.5">
            {options.map((o) => {
              const isCurrent = o.key === current?.key;
              const OptIcon = o.removable ? Usb : HardDrive;
              return (
                <button
                  key={o.key}
                  type="button"
                  role="option"
                  aria-selected={isCurrent}
                  disabled={switchingKey !== null}
                  onClick={() => choose(o)}
                  className={`flex items-center justify-between w-full rounded-none px-2.5 py-1.5 text-xs text-left transition-all ${
                    isCurrent
                      ? "bg-[var(--accent-muted)] text-[var(--text-primary)] font-semibold border border-[var(--accent-border)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <OptIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />
                    <span className="truncate">{o.label}</span>
                  </div>
                  {switchingKey === o.key ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : isCurrent ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
