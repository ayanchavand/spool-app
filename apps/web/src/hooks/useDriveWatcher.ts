import { useEffect, useState, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getDriveEventsUrl, createProject } from "../lib/api";
import { queryKeys, useUpdateSystemConfig, useSystemConfig } from "../lib/queries";
import type { DriveEvent, ProjectInfo } from "@reference-vault/shared";
import type { DynamicIslandPayload } from "../components/ui/DynamicIsland";

interface UseDriveWatcherProps {
  activeProject: ProjectInfo | null;
  onSelectProject?: (proj: ProjectInfo) => void;
}

export function useDriveWatcher({ activeProject, onSelectProject }: UseDriveWatcherProps) {
  const queryClient = useQueryClient();
  const { data: systemConfig } = useSystemConfig();
  const updateConfigMutation = useUpdateSystemConfig();

  const [islandPayload, setIslandPayload] = useState<DynamicIslandPayload | null>(null);
  const [isIslandOpen, setIsIslandOpen] = useState(false);

  const activeProjectRef = useRef(activeProject);
  activeProjectRef.current = activeProject;

  const systemConfigRef = useRef(systemConfig);
  systemConfigRef.current = systemConfig;

  const dismissIsland = useCallback(() => {
    setIsIslandOpen(false);
    setTimeout(() => {
      setIslandPayload(null);
    }, 300);
  }, []);

  const openProjectFromIsland = useCallback(
    async (targetProj: ProjectInfo) => {
      try {
        await updateConfigMutation.mutateAsync({ lastLibraryRoot: targetProj.path });
        localStorage.setItem("reference-vault.active-project-path", targetProj.path);

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
          queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }),
          queryClient.invalidateQueries({ queryKey: queryKeys.driveStatus }),
          queryClient.invalidateQueries({ queryKey: queryKeys.library(targetProj.path) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.media(targetProj.path) }),
        ]);

        if (onSelectProject) {
          onSelectProject(targetProj);
        }
      } catch (err) {
        console.error("[DriveWatcher] Failed to switch to target project:", err);
        throw err;
      }
    },
    [onSelectProject, queryClient, updateConfigMutation]
  );

  const createProjectFromIsland = useCallback(
    async (name: string, libraryLocation: string): Promise<ProjectInfo> => {
      try {
        const res = await createProject(name, libraryLocation);
        const newProj = res.project;

        // Update active project and query caches
        await updateConfigMutation.mutateAsync({ lastLibraryRoot: newProj.path });
        localStorage.setItem("reference-vault.active-project-path", newProj.path);

        queryClient.setQueryData(queryKeys.projects, (old: any) => {
          const existing = old?.projects || [];
          const exists = existing.some((p: ProjectInfo) => p.path === newProj.path);
          const updated = exists ? existing : [...existing, newProj];
          return { ...old, projects: updated };
        });

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
          queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }),
          queryClient.invalidateQueries({ queryKey: queryKeys.driveStatus }),
          queryClient.invalidateQueries({ queryKey: queryKeys.library(newProj.path) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.media(newProj.path) }),
        ]);

        if (onSelectProject) {
          onSelectProject(newProj);
        }

        return newProj;
      } catch (err) {
        console.error("[DriveWatcher] Failed to create project on drive:", err);
        throw err;
      }
    },
    [onSelectProject, queryClient, updateConfigMutation]
  );

  const triggerDrivePayload = useCallback((payload: DynamicIslandPayload) => {
    setIslandPayload(payload);
    setIsIslandOpen(true);
  }, []);

  // Simulate Drive Detection helper (for testing & command palette)
  const simulateDriveEvent = useCallback(
    (customEvent?: Partial<DriveEvent>) => {
      const mockProjects: ProjectInfo[] = [
        {
          name: "Cinematic-Animation-Ref",
          path: "E:/Cinematic-Animation-Ref",
        },
        {
          name: "Environment-VFX-Vault",
          path: "E:/Environment-VFX-Vault",
        },
      ];

      const mockEvent: DriveEvent = {
        type: "drive_connected",
        drive: "E:/",
        driveLabel: "SanDisk Extreme SSD",
        vault: {
          driveRoot: "E:/",
          vaultPath: "E:/Cinematic-Animation-Ref",
          relativePath: "Cinematic-Animation-Ref",
          driveLabel: "SanDisk Extreme SSD",
          isRemovable: true,
          projects: mockProjects,
        },
        projects: mockProjects,
        ...customEvent,
      };

      const hasVault = Boolean(mockEvent.vault || (mockEvent.projects && mockEvent.projects.length > 0));

      triggerDrivePayload({
        type: hasVault ? "project_detected" : "drive_connected",
        drive: mockEvent.drive,
        driveLabel: mockEvent.driveLabel,
        vault: mockEvent.vault,
        projects: mockEvent.projects,
        timestamp: Date.now(),
      });
    },
    [triggerDrivePayload]
  );

  // Expose simulation helper globally and via window events
  useEffect(() => {
    function handleSimulateEvent(e: Event) {
      const customDetail = (e as CustomEvent)?.detail;
      simulateDriveEvent(customDetail);
    }

    window.addEventListener("refvault:simulate-drive", handleSimulateEvent);
    (window as any).__refvault_simulate_drive = simulateDriveEvent;

    return () => {
      window.removeEventListener("refvault:simulate-drive", handleSimulateEvent);
      delete (window as any).__refvault_simulate_drive;
    };
  }, [simulateDriveEvent]);

  // Connect to SSE stream
  useEffect(() => {
    const sseUrl = getDriveEventsUrl();
    let es: EventSource | null = null;
    let retryTimeout: NodeJS.Timeout | null = null;

    function connect() {
      try {
        es = new EventSource(sseUrl);

        es.onmessage = async (event) => {
          try {
            const data: DriveEvent = JSON.parse(event.data);

            if (data.type === "drive_connected" || data.type === "vault_detected") {
              const detectedVault = data.vault;
              const detectedProjects = data.projects || (detectedVault?.projects) || [];
              const hasVaultOrProjects = Boolean(detectedVault || detectedProjects.length > 0);

              triggerDrivePayload({
                type: hasVaultOrProjects ? "project_detected" : "drive_connected",
                drive: data.drive,
                driveLabel: data.driveLabel || detectedVault?.driveLabel,
                vault: detectedVault,
                projects: detectedProjects,
                timestamp: Date.now(),
              });
            } else if (data.type === "drive_disconnected") {
              const currentActive = activeProjectRef.current;
              const currentConfigRoot = systemConfigRef.current?.lastLibraryRoot;
              const disconnectedDrive = data.drive.toLowerCase();

              const activeWasOnDrive =
                (currentActive && currentActive.path.toLowerCase().startsWith(disconnectedDrive)) ||
                (currentConfigRoot && currentConfigRoot.toLowerCase().startsWith(disconnectedDrive));

              triggerDrivePayload({
                type: "drive_disconnected",
                drive: data.drive,
                driveLabel: data.driveLabel,
                timestamp: Date.now(),
              });

              if (activeWasOnDrive) {
                // Invalidate system config & projects to trigger fallback
                queryClient.invalidateQueries({ queryKey: queryKeys.projects });
                queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig });
                queryClient.invalidateQueries({ queryKey: queryKeys.driveStatus });
              }
            }
          } catch {
            // Ignore parse errors on heartbeat / initial connect
          }
        };

        es.onerror = () => {
          if (es) {
            es.close();
            es = null;
          }
          // Retry connection after 5 seconds
          retryTimeout = setTimeout(connect, 5000);
        };
      } catch (err) {
        console.warn("[DriveWatcher] SSE connection failed:", err);
        retryTimeout = setTimeout(connect, 5000);
      }
    }

    connect();

    return () => {
      if (es) {
        es.close();
      }
      if (retryTimeout) {
        clearTimeout(retryTimeout);
      }
    };
  }, [queryClient, triggerDrivePayload]);

  return {
    islandPayload,
    isIslandOpen,
    openProjectFromIsland,
    createProjectFromIsland,
    dismissIsland,
    simulateDriveEvent,
  };
}
