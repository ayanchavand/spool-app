import { POSE_ARCHETYPES, type PoseArchetype } from "../types";

/** One shape per pose type, so marks can be told apart without relying on colour. No type: a plain dot. */
export function PoseGlyph({ type, current = false }: { type?: PoseArchetype; current?: boolean }) {
  const shape =
    type === "key"
      ? "h-2.5 w-2.5 rotate-45"
      : type === "breakdown"
        ? "h-[7px] w-[7px] rotate-45"
        : type === "contact"
          ? "h-2 w-2"
          : type === "anticipation"
            ? "h-2 w-2 !rounded-[50%]"
            : "h-1.5 w-1.5 !rounded-[50%]";
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 ${shape}`}
      style={{
        backgroundColor: type ? POSE_ARCHETYPES[type].color : "var(--text-tertiary)",
        boxShadow: current ? "0 0 0 2px var(--surface-0), 0 0 0 3.5px var(--text-primary)" : undefined,
      }}
    />
  );
}
