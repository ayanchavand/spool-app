import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  HardDriveIcon,
  FolderIcon,
  CheckIcon,
  XIcon,
  ChevronDownIcon,
  UsbIcon,
} from "@animateicons/react/lucide";
import { Sparkles, FolderOpen, ArrowLeft, Loader2 } from "lucide-react";
import type { ProjectInfo } from "@reference-vault/shared";
import type { DynamicIslandPayload, DynamicIslandProps, DynamicIslandMode } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";
import { pickDirectory, isTauri } from "../../../lib/desktop";
import { createProject } from "../../../lib/api";

const AUTO_DISMISS_DURATION_MS = 8000;
const DISCONNECTED_DISMISS_DURATION_MS = 4500;
const SUCCESS_DISMISS_DURATION_MS = 1400;

export function DynamicIsland({
  payload,
  onOpenProject,
  onCreateProject,
  onDismiss,
  isOpen = true,
}: DynamicIslandProps) {
  const [mode, setMode] = useState<DynamicIslandMode>("expanded");
  const [selectedProject, setSelectedProject] = useState<ProjectInfo | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [progress, setProgress] = useState(100);

  // Setup mode states (for Quick Create & Browse Location)
  const [setupLocation, setSetupLocation] = useState("");
  const [projectName, setProjectName] = useState("");
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const projectNameInputRef = useRef<HTMLInputElement | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const remainingTimeRef = useRef<number>(AUTO_DISMISS_DURATION_MS);

  // Initialize selected project and setup location when payload changes
  useEffect(() => {
    if (!payload) {
      setSelectedProject(null);
      setMode("idle");
      setSetupLocation("");
      setProjectName("");
      setSetupError(null);
      return;
    }

    setMode("expanded");
    setIsOpening(false);
    setIsCreatingProject(false);
    setSetupError(null);

    const cleanDrive = payload.drive.replace(/\/+$/, "");
    setSetupLocation(`${cleanDrive}/ReferenceVault`);
    setProjectName("");

    if (payload.projects && payload.projects.length > 0) {
      setSelectedProject(payload.projects[0]!);
    } else if (payload.vault) {
      setSelectedProject({
        name: payload.vault.relativePath || "Vault",
        path: payload.vault.vaultPath,
      });
    } else {
      setSelectedProject(null);
    }

    const duration =
      payload.type === "drive_disconnected"
        ? DISCONNECTED_DISMISS_DURATION_MS
        : AUTO_DISMISS_DURATION_MS;

    remainingTimeRef.current = duration;
    startTimeRef.current = Date.now();
    setProgress(100);
  }, [payload]);

  // Handle countdown timer with pause on hover and pause in setup mode
  useEffect(() => {
    if (!payload || mode === "idle" || mode === "success" || mode === "setup") {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
      return;
    }

    const totalDuration =
      payload.type === "drive_disconnected"
        ? DISCONNECTED_DISMISS_DURATION_MS
        : AUTO_DISMISS_DURATION_MS;

    if (isHovered) {
      // Pause timer
      if (timerRef.current) clearTimeout(timerRef.current);
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
      return;
    }

    // Start / Resume timer
    startTimeRef.current = Date.now();
    const durationToUse = remainingTimeRef.current;

    timerRef.current = setTimeout(() => {
      handleDismiss();
    }, durationToUse);

    progressIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const remaining = Math.max(0, durationToUse - elapsed);
      remainingTimeRef.current = remaining;
      setProgress((remaining / totalDuration) * 100);
    }, 50);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    };
  }, [payload, isHovered, mode]);

  const handleDismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    setMode("idle");
    setTimeout(() => {
      onDismiss();
    }, 250);
  }, [onDismiss]);

  const handleConfirmOpen = useCallback(async () => {
    const target =
      selectedProject ||
      (payload?.projects && payload.projects[0]) ||
      (payload?.vault
        ? {
            name: payload.vault.relativePath,
            path: payload.vault.vaultPath,
          }
        : null);

    if (!target) return;

    setIsOpening(true);
    setMode("success");

    try {
      await onOpenProject(target);
      setTimeout(() => {
        handleDismiss();
      }, SUCCESS_DISMISS_DURATION_MS);
    } catch (err) {
      console.error("[DynamicIsland] Failed to open project:", err);
      setIsOpening(false);
      setMode("expanded");
    }
  }, [selectedProject, payload, onOpenProject, handleDismiss]);

  // Handler: Quick Create (Creates a spool folder and transitions to project name setup)
  const handleQuickCreate = useCallback(() => {
    if (!payload) return;
    const cleanDrive = payload.drive.replace(/\/+$/, "");
    setSetupLocation(`${cleanDrive}/ReferenceVault`);
    setProjectName("Default");
    setSetupError(null);
    setMode("setup");
    setTimeout(() => {
      projectNameInputRef.current?.focus();
      projectNameInputRef.current?.select();
    }, 50);
  }, [payload]);

  // Handler: Browse Location (Lets users pick a specific folder on the drive)
  const handleBrowseLocation = useCallback(async () => {
    if (!payload) return;
    setSetupError(null);
    const selected = await pickDirectory({
      title: `Choose Vault Folder on ${payload.drive}`,
      defaultPath: payload.drive,
    });
    if (selected) {
      setSetupLocation(selected);
      setProjectName("Default");
      setMode("setup");
      setTimeout(() => {
        projectNameInputRef.current?.focus();
        projectNameInputRef.current?.select();
      }, 50);
    } else if (!isTauri()) {
      // In web browser without native dialog, open setup view so user can view/customize path
      const cleanDrive = payload.drive.replace(/\/+$/, "");
      setSetupLocation(`${cleanDrive}/ReferenceVault`);
      setProjectName("Default");
      setMode("setup");
      setTimeout(() => {
        projectNameInputRef.current?.focus();
        projectNameInputRef.current?.select();
      }, 50);
    }
  }, [payload]);

  // Handler: Change setup directory while in setup mode
  const handleChangeSetupLocation = useCallback(async () => {
    const selected = await pickDirectory({
      title: "Select Vault Directory",
      defaultPath: setupLocation || payload?.drive,
    });
    if (selected) {
      setSetupLocation(selected);
    }
  }, [setupLocation, payload]);

  // Handler: Submit Project Creation & Open
  const handleSubmitProjectSetup = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = projectName.trim();
    if (!cleanName) {
      setSetupError("Please enter a project workspace name.");
      return;
    }
    if (!setupLocation.trim()) {
      setSetupError("Please specify a target folder location.");
      return;
    }

    setIsCreatingProject(true);
    setSetupError(null);

    try {
      let created: ProjectInfo;
      if (onCreateProject) {
        created = await onCreateProject(cleanName, setupLocation.trim());
      } else {
        const res = await createProject(cleanName, setupLocation.trim());
        created = res.project;
      }

      setSelectedProject(created);
      setMode("success");
      await onOpenProject(created);
      setTimeout(() => {
        handleDismiss();
      }, SUCCESS_DISMISS_DURATION_MS);
    } catch (err: any) {
      console.error("[DynamicIsland] Failed to create project on drive:", err);
      setSetupError(err?.message || "Failed to initialize project on this drive.");
      setIsCreatingProject(false);
    }
  }, [projectName, setupLocation, onCreateProject, onOpenProject, handleDismiss]);

  // Global Keyboard Navigation (Enter to Open / Submit, Esc to Dismiss / Back)
  useEffect(() => {
    if (!payload || mode === "idle" || !isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isInputFocused =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          (activeEl as HTMLElement).isContentEditable);

      if (e.key === "Escape") {
        e.preventDefault();
        if (mode === "setup") {
          setMode("expanded");
        } else {
          handleDismiss();
        }
        return;
      }

      if (e.key === "Enter") {
        if (mode === "setup") {
          e.preventDefault();
          handleSubmitProjectSetup();
        } else if (!isInputFocused && (payload?.vault || (payload?.projects && payload.projects.length > 0))) {
          e.preventDefault();
          handleConfirmOpen();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [payload, mode, isOpen, handleDismiss, handleConfirmOpen, handleSubmitProjectSetup]);

  if (!payload || mode === "idle" || !isOpen) {
    return null;
  }

  const hasProject = Boolean(payload.vault || (payload.projects && payload.projects.length > 0));
  const isDisconnected = payload.type === "drive_disconnected";
  const driveLabelText = payload.driveLabel
    ? `${payload.driveLabel} (${payload.drive})`
    : `External Storage (${payload.drive})`;

  return (
    <div
      className="fixed top-3.5 left-1/2 -translate-x-1/2 z-[9999] pointer-events-auto"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <AnimatePresence mode="wait">
        {mode === "success" ? (
          /* Dynamic Island Success Capsule */
          <motion.div
            key="island-success"
            layout
            initial={{ scale: 0.94, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="rv-on-dark flex items-center gap-2.5 rounded-full border border-emerald-500/35 bg-black/92 px-4 py-2 text-xs font-medium text-white shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(16,185,129,0.22),inset_0_1px_1px_rgba(255,255,255,0.22)] backdrop-blur-2xl"
          >
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
              <CheckIcon size={12} />
            </div>
            <div className="font-sans">
              Opened {selectedProject?.name || "Project"}
            </div>
          </motion.div>
        ) : mode === "compact" ? (
          /* ── Dynamic Island Compact Capsule ─────────────────────────── */
          <motion.button
            key="island-compact"
            layout
            type="button"
            onClick={() => setMode("expanded")}
            initial={{ scale: 0.94, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: -8 }}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            transition={motionPhysics.snappy}
            className="rv-on-dark flex items-center gap-2.5 rounded-full border border-white/15 bg-black/92 hover:bg-black/98 hover:border-white/25 px-4 py-2 text-xs font-medium text-white shadow-[0_16px_40px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.22)] backdrop-blur-2xl transition-all cursor-pointer"
          >
            <span
              className="h-2 w-2 rounded-full shrink-0 shadow-xs"
              style={{
                backgroundColor: hasProject ? "var(--accent)" : isDisconnected ? "#f43f5e" : "#f59e0b",
              }}
            />
            <HardDriveIcon size={13} className="text-white/70" />
            <span className="font-sans text-xs">
              {hasProject
                ? selectedProject?.name || "Vault Detected"
                : isDisconnected
                ? "Drive Disconnected"
                : payload.drive}
            </span>
            <ChevronDownIcon size={11} className="text-white/40 ml-0.5" />
          </motion.button>
        ) : mode === "setup" ? (
          /* ── Dynamic Island Setup Card ───────────────────────────── */
          <motion.div
            key="island-setup"
            layout
            initial={{ scale: 0.96, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="rv-on-dark relative flex flex-col w-[min(460px,94vw)] rounded-[26px] border border-white/15 bg-black/92 shadow-[0_20px_50px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.22)] backdrop-blur-2xl overflow-hidden text-white font-sans select-none"
          >
            <form onSubmit={handleSubmitProjectSetup} className="p-4 flex flex-col gap-3">
              {/* Header row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full shrink-0 bg-[var(--accent)]" />
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--accent)]">
                    Initialize Vault Workspace
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-white/10 bg-white/5 text-white/70">
                    {payload.drive}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setMode("expanded")}
                  aria-label="Back to drive overview"
                  title="Back (Esc)"
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-all cursor-pointer"
                >
                  <XIcon size={13} />
                </button>
              </div>

              {/* Target Location Selector */}
              <div className="flex flex-col gap-1 p-2.5 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-white/50 uppercase tracking-wider">
                    Target Folder
                  </span>
                  <button
                    type="button"
                    onClick={handleChangeSetupLocation}
                    className="text-[10px] font-mono text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen size={11} />
                    <span>Change…</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <FolderIcon size={13} className="text-[var(--accent)] shrink-0" />
                  <span className="text-xs font-mono text-white truncate font-medium" title={setupLocation}>
                    {setupLocation}
                  </span>
                </div>
              </div>

              {/* Project Name Field */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="dynamic-island-project-name" className="text-[11px] font-medium text-white/70">
                  Project Workspace Name
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 focus-within:border-[var(--accent)] transition-colors">
                  <FolderIcon size={14} className="text-[var(--accent)] shrink-0" />
                  <input
                    id="dynamic-island-project-name"
                    ref={projectNameInputRef}
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="e.g. Default, Cinematic Animation, Moodboards…"
                    disabled={isCreatingProject}
                    className="w-full bg-transparent border-none outline-none text-xs text-white placeholder-white/30 font-sans"
                    spellCheck={false}
                  />
                </div>
                <p className="text-[10px] text-white/40 pl-0.5">
                  Creates media folders and writes <code className="text-[var(--accent)] font-mono">.refvault.txt</code> pointer to this drive.
                </p>
              </div>

              {setupError && (
                <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-1.5">
                  <span>{setupError}</span>
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setMode("expanded")}
                  disabled={isCreatingProject}
                  className="px-3 py-1 rounded-full text-xs font-medium bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                >
                  <ArrowLeft size={12} />
                  <span>Back</span>
                </button>

                <button
                  type="submit"
                  disabled={isCreatingProject || !projectName.trim()}
                  className="rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold cursor-pointer shadow-sm hover:brightness-110 active:scale-95 transition"
                >
                  {isCreatingProject ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Creating…</span>
                    </>
                  ) : (
                    <>
                      <span>Create &amp; Open</span>
                      <kbd className="flex items-center justify-center rounded bg-black/25 px-1 py-0.5 text-[9px] font-mono leading-none">
                        ↵
                      </kbd>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        ) : (
          /* ── Dynamic Island Expanded Card ───────────────────────────── */
          <motion.div
            key="island-expanded"
            layout
            initial={{ scale: 0.96, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="rv-on-dark relative flex flex-col w-[min(460px,94vw)] rounded-[26px] border border-white/15 bg-black/92 shadow-[0_20px_50px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.22)] backdrop-blur-2xl overflow-hidden text-white font-sans select-none"
          >
            <div className="p-3.5 flex flex-col gap-2.5">
              {/* Header row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full shrink-0 shadow-xs"
                    style={{
                      backgroundColor: hasProject ? "var(--accent)" : isDisconnected ? "#f43f5e" : "#f59e0b",
                    }}
                  />

                  <span
                    className="text-[10px] font-mono font-bold uppercase tracking-wider"
                    style={{
                      color: hasProject ? "var(--accent)" : isDisconnected ? "#f43f5e" : "#f59e0b",
                    }}
                  >
                    {hasProject
                      ? "Vault Detected"
                      : isDisconnected
                      ? "Drive Detached"
                      : "Storage Mounted"}
                  </span>

                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-white/10 bg-white/5 text-white/70">
                    {payload.drive}
                  </span>
                </div>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Dismiss"
                  title="Dismiss (Esc)"
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-all cursor-pointer"
                >
                  <XIcon size={12} />
                </button>
              </div>

              {/* Main Content Area */}
              <div className="flex items-center gap-2.5">
                {/* Visual hardware drive icon box */}
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                  {hasProject ? (
                    <HardDriveIcon size={16} className="text-[var(--accent)]" />
                  ) : isDisconnected ? (
                    <UsbIcon size={16} className="text-rose-400" />
                  ) : (
                    <HardDriveIcon size={16} className="text-amber-400" />
                  )}
                </div>

                {/* Title & Path Info */}
                <div className="flex-1 min-w-0">
                  {hasProject ? (
                    <>
                      <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                        <FolderIcon size={12} className="text-[var(--accent)] shrink-0" />
                        <span className="truncate">{selectedProject?.name || "Reference Project"}</span>
                      </div>
                      <div className="text-[10px] font-mono text-white/50 truncate mt-0.5">
                        {driveLabelText} • {selectedProject?.path || payload.vault?.vaultPath}
                      </div>
                    </>
                  ) : isDisconnected ? (
                    <>
                      <div className="text-xs font-semibold text-white">
                        Drive {payload.drive} Detached
                      </div>
                      <div className="text-[10px] text-white/50 mt-0.5">
                        Fallback to local storage active
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-white">
                        {driveLabelText}
                      </div>
                      <div className="text-[10px] text-white/50 mt-0.5">
                        No Reference Vault project discovered on this drive
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Multi-Project Selector Chips */}
              {payload.projects && payload.projects.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto py-0.5 scrollbar-none">
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-white/40 shrink-0">
                    Projects:
                  </span>
                  {payload.projects.map((proj) => {
                    const isSelected = selectedProject?.path === proj.path;
                    return (
                      <button
                        key={proj.path}
                        type="button"
                        onClick={() => setSelectedProject(proj)}
                        className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono transition-all shrink-0 cursor-pointer ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                            : "bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <FolderIcon size={10} className={isSelected ? "text-inherit" : "text-white/60"} />
                        <span>{proj.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-3 py-1 rounded-full text-xs font-medium bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  Dismiss
                </button>

                {/* Scenario A: Existing Vault Found -> Open Project */}
                {hasProject && (
                  <button
                    type="button"
                    onClick={handleConfirmOpen}
                    disabled={isOpening}
                    className="rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold cursor-pointer shadow-sm hover:brightness-110 active:scale-95 transition"
                  >
                    <span>Open Project</span>
                    <kbd className="flex items-center justify-center rounded bg-black/25 px-1 py-0.5 text-[9px] font-mono leading-none">
                      ↵
                    </kbd>
                  </button>
                )}

                {/* Scenario B: No Vault Found -> Browse Location & Quick Create */}
                {!hasProject && !isDisconnected && (
                  <>
                    <button
                      type="button"
                      onClick={handleBrowseLocation}
                      className="px-3 py-1 rounded-full text-xs font-medium bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
                      title="Choose a specific folder location on this drive"
                    >
                      <FolderOpen size={13} className="text-white/70" />
                      <span>Browse Location…</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleQuickCreate}
                      className="rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold cursor-pointer shadow-sm hover:brightness-110 active:scale-95 transition"
                      title="Create a default ReferenceVault folder and project"
                    >
                      <Sparkles size={13} className="text-inherit" />
                      <span>Quick Create</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Depleting Auto-Dismiss Progress Bar at Bottom */}
            <div className="h-[1.5px] w-full bg-white/10 overflow-hidden">
              <motion.div
                style={{
                  height: "100%",
                  width: `${progress}%`,
                  backgroundColor: hasProject ? "var(--accent)" : isDisconnected ? "#f43f5e" : "#f59e0b",
                  opacity: isHovered ? 0.35 : 0.8,
                  transition: isHovered ? "opacity 0.2s ease" : "none",
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


