import React from "react";

export interface HudTooltipProps {
  label: string;
  side?: "top" | "bottom";
  /** Which edge lines up with the control. Use "start" / "end" next to the window's edges. */
  align?: "center" | "start" | "end";
  children: React.ReactNode;
}

export function HudTooltip({ label, side = "top", align = "center", children }: HudTooltipProps) {
  return (
    <div className="relative group/tooltip flex items-center justify-center">
      {children}
      <div
        role="tooltip"
        className={`pointer-events-none absolute ${
          side === "top" ? "bottom-full mb-2.5" : "top-full mt-2.5"
        } ${
          align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"
        } opacity-0 translate-y-1 scale-95 group-hover/tooltip:opacity-100 group-hover/tooltip:translate-y-0 group-hover/tooltip:scale-100 transition-all duration-150 ease-out z-[9999] whitespace-nowrap rounded-lg border border-[rgba(255,255,255,0.18)] bg-[rgba(12,12,18,0.96)] px-2.5 py-1 text-[11px] font-semibold text-white shadow-[0_12px_32px_rgba(0,0,0,0.85)] backdrop-blur-2xl`}
      >
        <span>{label}</span>
        {/* Triangle arrow pointer */}
        <div
          className={`absolute ${
            side === "top"
              ? "top-full border-t-[rgba(12,12,18,0.96)] border-t-[5px]"
              : "bottom-full border-b-[rgba(12,12,18,0.96)] border-b-[5px]"
          } ${
            align === "start" ? "left-2" : align === "end" ? "right-2" : "left-1/2 -translate-x-1/2"
          } border-x-transparent border-x-[5px] w-0 h-0`}
        />
      </div>
    </div>
  );
}
