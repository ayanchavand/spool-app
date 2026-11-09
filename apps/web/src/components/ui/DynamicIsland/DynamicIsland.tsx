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
          /* ── Minimal Flat Success Capsule ────────────────────────── */
          <motion.div
            key="island-success"
            layout
            initial={{ scale: 0.94, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="flex items-center gap-2 rounded-none border border-[var(--accent-border)] bg-[var(--surface-1)]/98 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xl backdrop-blur-xl"
          >
            <div className="flex h-4 w-4 items-center justify-center rounded-none bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)]">
              <CheckIcon size={11} />
            </div>
            <div className="font-sans">
              Opened {selectedProject?.name || "Project"}
            </div>
          </motion.div>
        ) : mode === "compact" ? (
          /* ── Minimal Flat Compact Capsule ─────────────────────────── */
          <motion.button
            key="island-compact"
            layout
            type="button"
            onClick={() => setMode("expanded")}
            initial={{ scale: 0.94, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: -8 }}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            transition={motionPhysics.snappy}
            className="flex items-center gap-2 rounded-none border border-[var(--border-default)] bg-[var(--surface-1)]/98 hover:bg-[var(--surface-2)] hover:border-[var(--border-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xl backdrop-blur-xl transition-colors cursor-pointer"
          >
            <span
              className="h-1.5 w-1.5 rounded-none shrink-0"
              style={{
                backgroundColor: hasProject ? "var(--accent)" : isDisconnected ? "#f43f5e" : "#f59e0b",
              }}
            />
            <HardDriveIcon size={12} className="text-[var(--text-secondary)]" />
            <span className="font-sans text-xs">
              {hasProject
                ? selectedProject?.name || "Vault Detected"
                : isDisconnected
                ? "Drive Disconnected"
                : payload.drive}
            </span>
            <ChevronDownIcon size={11} className="text-[var(--text-tertiary)] ml-0.5" />
          </motion.button>
        ) : mode === "setup" ? (
          /* ── Minimal Flat Setup Card ───────────────────────────── */
          <motion.div
            key="island-setup"
            layout
            initial={{ scale: 0.96, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="relative flex flex-col w-[min(440px,94vw)] rounded-none border border-[var(--accent-border)] bg-[var(--surface-1)]/98 shadow-2xl backdrop-blur-xl overflow-hidden text-[var(--text-primary)] font-sans select-none"
          >
            <form onSubmit={handleSubmitProjectSetup} className="p-3.5 flex flex-col gap-3">
              {/* Header row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-none shrink-0 bg-[var(--accent)]" />
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--accent)]">
                    Initialize Vault Workspace
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-none border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)]">
                    {payload.drive}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setMode("expanded")}
                  aria-label="Back to drive overview"
                  title="Back (Esc)"
                  className="flex h-5 w-5 items-center justify-center rounded-none border border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--surface-2)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
                >
                  <XIcon size={12} />
                </button>
              </div>

              {/* Target Location Selector */}
              <div className="flex flex-col gap-1 p-2 rounded-none bg-[var(--surface-2)] border border-[var(--border-default)]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[var(--text-tertiary)] uppercase tracking-wider">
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
                  <span className="text-xs font-mono text-[var(--text-primary)] truncate font-medium" title={setupLocation}>
                    {setupLocation}
                  </span>
                </div>
              </div>

              {/* Project Name Field */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="dynamic-island-project-name" className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Project Workspace Name
                </label>
                <div className="flex items-center gap-2 rounded-none border border-[var(--border-default)] bg-[var(--surface-2)] px-2.5 py-1.5 focus-within:border-[var(--accent)] transition-colors">
                  <FolderIcon size={14} className="text-[var(--accent)] shrink-0" />
                  <input
                    id="dynamic-island-project-name"
                    ref={projectNameInputRef}
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="e.g. Default, Cinematic Animation, Moodboards…"
                    disabled={isCreatingProject}
                    className="w-full bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-ghost)] font-sans"
                    spellCheck={false}
                  />
                </div>
                <p className="text-[10px] text-[var(--text-ghost)] pl-0.5">
                  Creates media folders and writes <code className="text-[var(--accent)] font-mono">.refvault.txt</code> pointer to this drive.
                </p>
              </div>

              {setupError && (
                <div className="p-2 rounded-none bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-1.5">
                  <span>{setupError}</span>
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center justify-end gap-2 pt-1 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setMode("expanded")}
                  disabled={isCreatingProject}
                  className="px-2.5 py-1 rounded-none text-xs font-medium bg-[var(--surface-2)] border border-[var(--border-default)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer flex items-center gap-1"
                >
                  <ArrowLeft size={12} />
                  <span>Back</span>
                </button>

                <button
                  type="submit"
                  disabled={isCreatingProject || !projectName.trim()}
                  className="rv-btn rv-btn-sm rv-btn-accent rounded-none flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  {isCreatingProject ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Creating…</span>
                    </>
                  ) : (
                    <>
                      <span>Create &amp; Open</span>
                      <kbd className="flex items-center justify-center rounded-none bg-black/25 border border-black/20 px-1 py-0.5 text-[9px] font-mono leading-none">
                        ↵
                      </kbd>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        ) : (
          /* ── Minimal Flat Expanded Card ───────────────────────────── */
          <motion.div
            key="island-expanded"
            layout
            initial={{ scale: 0.96, opacity: 0, y: -8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="relative flex flex-col w-[min(440px,94vw)] rounded-none border border-[var(--border-default)] bg-[var(--surface-1)]/98 shadow-xl backdrop-blur-xl overflow-hidden text-[var(--text-primary)] font-sans select-none"
          >
            <div className="p-3 flex flex-col gap-2.5">
              {/* Header row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {/* Static Minimal Indicator Pip (No blinking) */}
                  <span
                    className="h-1.5 w-1.5 rounded-none shrink-0"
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

                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-none border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)]">
                    {payload.drive}
                  </span>
                </div>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Dismiss"
                  title="Dismiss (Esc)"
                  className="flex h-5 w-5 items-center justify-center rounded-none border border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--surface-2)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
                >
                  <XIcon size={12} />
                </button>
              </div>

              {/* Main Content Area */}
              <div className="flex items-center gap-2.5">
                {/* Visual hardware drive icon box */}
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-none border border-[var(--border-default)] bg-[var(--surface-2)]">
                  {hasProject ? (
                    <HardDriveIcon size={15} className="text-[var(--accent)]" />
                  ) : isDisconnected ? (
                    <UsbIcon size={15} className="text-rose-400" />
                  ) : (
                    <HardDriveIcon size={15} className="text-amber-400" />
                  )}
                </div>

                {/* Title & Path Info */}
                <div className="flex-1 min-w-0">
                  {hasProject ? (
                    <>
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                        <FolderIcon size={12} className="text-[var(--accent)] shrink-0" />
                        <span className="truncate">{selectedProject?.name || "Reference Project"}</span>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-tertiary)] truncate mt-0.5">
                        {driveLabelText} • {selectedProject?.path || payload.vault?.vaultPath}
                      </div>
                    </>
                  ) : isDisconnected ? (
                    <>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Drive {payload.drive} Detached
                      </div>
                      <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                        Fallback to local storage active
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {driveLabelText}
                      </div>
                      <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                        No Reference Vault project discovered on this drive
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Multi-Project Selector Chips */}
              {payload.projects && payload.projects.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto py-0.5 scrollbar-none">
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--text-ghost)] shrink-0">
                    Projects:
                  </span>
                  {payload.projects.map((proj) => {
                    const isSelected = selectedProject?.path === proj.path;
                    return (
                      <button
                        key={proj.path}
                        type="button"
                        onClick={() => setSelectedProject(proj)}
                        className={`flex items-center gap-1 px-2 py-0.5 rounded-none text-[10px] font-mono transition-all shrink-0 cursor-pointer ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold"
                            : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <FolderIcon size={10} className={isSelected ? "text-inherit" : "text-[var(--text-secondary)]"} />
                        <span>{proj.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-2.5 py-1 rounded-none text-xs font-medium bg-[var(--surface-2)] border border-[var(--border-default)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                >
                  Dismiss
                </button>

                {/* Scenario A: Existing Vault Found -> Open Project */}
                {hasProject && (
                  <button
                    type="button"
                    onClick={handleConfirmOpen}
                    disabled={isOpening}
                    className="rv-btn rv-btn-sm rv-btn-accent rounded-none flex items-center gap-1.5 px-3 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <span>Open Project</span>
                    <kbd className="flex items-center justify-center rounded-none bg-black/25 border border-black/20 px-1 py-0.5 text-[9px] font-mono leading-none">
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
                      className="px-2.5 py-1 rounded-none text-xs font-medium bg-[var(--surface-2)] border border-[var(--border-default)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer flex items-center gap-1.5"
                      title="Choose a specific folder location on this drive"
                    >
                      <FolderOpen size={13} className="text-[var(--text-secondary)]" />
                      <span>Browse Location…</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleQuickCreate}
                      className="rv-btn rv-btn-sm rv-btn-accent rounded-none flex items-center gap-1.5 px-3 py-1 text-xs font-semibold cursor-pointer"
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
            <div className="h-[1.5px] w-full bg-[var(--surface-2)] overflow-hidden">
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


