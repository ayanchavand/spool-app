import { useState, useEffect } from "react";
import {
  Film,
  Folder,
  FolderOpen,
  Scissors,
  Tag,
  Zap,
  ArrowRight,
  Loader2,
  HardDrive,
} from "lucide-react";
import { createProject, fetchSystemHealth, ApiError } from "../../lib/api";
import { isTauri, pickDirectory } from "../../lib/desktop";
import type { ProjectInfo } from "@reference-vault/shared";
import { SpoolIcon } from "../../components/ui/SpoolIcon";

interface OnboardingProps {
  onComplete(project: ProjectInfo): void;
}

export function Onboarding({ onComplete }: OnboardingProps) {
  const [libraryLocation, setLibraryLocation] = useState<string>("");
  const [projectName, setProjectName] = useState("Default");
  const [isLoadingHealth, setIsLoadingHealth] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDesktop = isTauri();

  useEffect(() => {
    fetchSystemHealth()
      .then((health) => {
        if (health.defaultLibraryRoot) {
          setLibraryLocation(health.defaultLibraryRoot);
        }
      })
      .catch((err) => {
        console.warn("Could not fetch default library root:", err);
      })
      .finally(() => {
        setIsLoadingHealth(false);
      });
  }, []);

  async function handleBrowseDirectory() {
    setError(null);
    const selected = await pickDirectory({
      title: "Choose Reference Library Storage Folder",
      defaultPath: libraryLocation || undefined,
    });
    if (selected) {
      setLibraryLocation(selected);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!projectName.trim()) {
      setError("Enter a project name to continue.");
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      const res = await createProject(
        projectName.trim(),
        libraryLocation.trim() || undefined
      );
      onComplete(res.project);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not initialize library workspace. Please check folder permissions and try again."
      );
    } finally {
      setIsCreating(false);
    }
  }

  const features = [
    {
      icon: Film,
      title: "Video reference library",
      desc: "Searchable, organized home for motion ref, gameplay, and clips.",
      accent: "var(--accent)",
    },
    {
      icon: Scissors,
      title: "Clips & frame captures",
      desc: "Trim clips and grab frames mid-scrub without extra software.",
      accent: "var(--accent-cyan)",
    },
    {
      icon: Tag,
      title: "Tags, notes & details",
      desc: "Rate clips, leave notes, and organize references with custom categories.",
      accent: "var(--accent-violet)",
    },
    {
      icon: Zap,
      title: "Images, GIFs & moodboards",
      desc: "Store concept art, screenshots, and loops in a visual media wall.",
      accent: "var(--accent-mint)",
    },
  ];

  return (
    <div
      className="rv-app-onboarding"
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-6)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Subtle ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 60% 50% at 50% 30%, rgba(245,166,35,0.06) 0%, transparent 70%)",
        }}
      />
      {/* Dot grid */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(circle, rgba(245,166,35,0.10) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          maskImage:
            "radial-gradient(ellipse 70% 70% at 50% 40%, black 10%, transparent 100%)",
          pointerEvents: "none",
        }}
      />

      <div
        className="rv-view-enter"
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          maxWidth: "580px",
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-6)",
        }}
      >
        {/* Header */}
        <div
          style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}
        >
          <SpoolIcon size={44} glow />
          <div>
            <p
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "9px",
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                color: "var(--accent)",
                fontWeight: "600",
                marginBottom: "4px",
              }}
            >
              Reference Vault
            </p>
            <h1
              style={{
                fontSize: "var(--text-display)",
                fontWeight: "var(--weight-bold)",
                color: "var(--text-primary)",
                letterSpacing: "var(--tracking-tight)",
                lineHeight: "var(--leading-tight)",
              }}
            >
              Setup your library
            </h1>
          </div>
        </div>

        {/* Main card */}
        <div
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-2xl)",
            padding: "var(--space-6)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-5)",
            boxShadow: "var(--shadow-xl)",
          }}
        >
          <p
            style={{
              fontSize: "var(--text-body)",
              color: "var(--text-secondary)",
              lineHeight: "var(--leading-relaxed)",
            }}
          >
            {isDesktop
              ? "Choose where your reference library will be stored on your computer, and name your first project workspace."
              : "Name your first project workspace to start organizing your references in the Docker vault."}
          </p>

          {/* Form */}
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}
          >
            {/* Library Storage Location Field (Desktop only) or Fixed Volume Info (Docker) */}
            {isDesktop ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="library-location"
                  className="rv-label flex items-center justify-between"
                >
                  <span>Library Storage Folder</span>
                  <span className="font-mono text-[10px] text-[var(--accent)] font-semibold">
                    Native Folder
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <div
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-2-5)",
                      background: "var(--surface-3)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "var(--radius-md)",
                      padding: "0 var(--space-3)",
                      height: "42px",
                      transition: "border-color var(--duration-fast)",
                    }}
                  >
                    <HardDrive
                      size={16}
                      style={{ color: "var(--accent)", flexShrink: 0 }}
                      aria-hidden="true"
                    />
                    <input
                      id="library-location"
                      type="text"
                      value={libraryLocation}
                      onChange={(e) => setLibraryLocation(e.target.value)}
                      placeholder={
                        isLoadingHealth
                          ? "Detecting default path…"
                          : "e.g. C:/Users/Artist/Pictures/ReferenceVault"
                      }
                      disabled={isCreating}
                      style={{
                        flex: 1,
                        background: "transparent",
                        border: "none",
                        outline: "none",
                        fontSize: "12px",
                        fontFamily: "var(--font-mono)",
                        color: "var(--text-primary)",
                      }}
                      spellCheck={false}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleBrowseDirectory}
                    disabled={isCreating}
                    className="rv-btn rv-btn-secondary shrink-0 h-[42px] px-3.5 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                    title="Browse local folders"
                  >
                    <FolderOpen size={15} className="text-[var(--accent)]" />
                    <span>Browse…</span>
                  </button>
                </div>

                <p
                  style={{
                    fontSize: "11px",
                    color: "var(--text-ghost)",
                    paddingLeft: "var(--space-1)",
                  }}
                >
                  All your project video folders, media, and metadata sidecars will live here.
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <HardDrive className="h-4 w-4 text-[var(--accent)] shrink-0" />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)] block">
                      Docker Storage Volume
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-tertiary)] block">
                      /library (Mounted from host system)
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[9px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 font-semibold border border-blue-500/20 shrink-0">
                  Docker Volume
                </span>
              </div>
            )}

            {/* Project name field */}
            <div className="space-y-1.5">
              <label
                htmlFor="project-name"
                className="rv-label"
              >
                First Project Name
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2-5)",
                  background: "var(--surface-3)",
                  border: "1px solid var(--border-default)",
                  borderRadius: "var(--radius-md)",
                  padding: "0 var(--space-3)",
                  height: "42px",
                  transition: "border-color var(--duration-fast)",
                }}
              >
                <Folder
                  size={16}
                  style={{ color: "var(--accent)", flexShrink: 0 }}
                  aria-hidden="true"
                />
                <input
                  id="project-name"
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Default, Combat Animation, Moodboards…"
                  disabled={isCreating}
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    fontSize: "var(--text-body)",
                    color: "var(--text-primary)",
                  }}
                  autoFocus
                  spellCheck={false}
                  aria-describedby={error ? "onboarding-error" : undefined}
                />
              </div>
              <p
                style={{
                  fontSize: "var(--text-caption)",
                  color: "var(--text-ghost)",
                  fontFamily: "var(--font-mono)",
                  paddingLeft: "2px",
                }}
              >
                A dedicated workspace folder inside your reference library.
              </p>
            </div>

            {error && (
              <div
                id="onboarding-error"
                className="rv-error-banner"
                role="alert"
                style={{ fontSize: "var(--text-caption)" }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isCreating || !projectName.trim()}
              className="rv-btn rv-btn-primary rv-btn-lg mt-1"
              style={{ width: "100%", justifyContent: "center" }}
            >
              {isCreating ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Initializing Library Workspace…
                </>
              ) : (
                <>
                  Create Library &amp; Start
                  <ArrowRight size={16} aria-hidden="true" style={{ marginLeft: "var(--space-1)" }} />
                </>
              )}
            </button>
          </form>

          {/* Feature highlights */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "var(--space-2-5)",
              paddingTop: "var(--space-3)",
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            {features.map((f) => (
              <div
                key={f.title}
                style={{
                  display: "flex",
                  gap: "var(--space-2-5)",
                  padding: "var(--space-2-5)",
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface-3)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <f.icon
                  size={14}
                  style={{ color: f.accent, flexShrink: 0, marginTop: "1px" }}
                  aria-hidden="true"
                />
                <div>
                  <p
                    style={{
                      fontSize: "var(--text-caption)",
                      fontWeight: "var(--weight-semibold)",
                      color: "var(--text-secondary)",
                      lineHeight: 1.3,
                    }}
                  >
                    {f.title}
                  </p>
                  <p
                    style={{
                      fontSize: "var(--text-micro)",
                      color: "var(--text-ghost)",
                      marginTop: "2px",
                      lineHeight: 1.4,
                    }}
                  >
                    {f.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "var(--space-2)",
            fontFamily: "var(--font-mono)",
            fontSize: "var(--text-caption)",
            color: "var(--text-ghost)",
          }}
        >
          <HardDrive size={11} style={{ color: "var(--accent)", opacity: 0.6 }} aria-hidden="true" />
          Local-first · Your files stay on your device · Switch projects anytime
        </div>
      </div>
    </div>
  );
}
