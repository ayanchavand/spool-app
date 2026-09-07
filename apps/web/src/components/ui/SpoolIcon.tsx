import type { SVGProps } from "react";

export interface SpoolIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  glow?: boolean;
}

export function SpoolIcon({
  size = 24,
  glow = false,
  className = "",
  style,
  ...props
}: SpoolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        flexShrink: 0,
        filter: glow ? "drop-shadow(0 0 8px var(--accent-glow, rgba(168, 85, 247, 0.4)))" : undefined,
        ...style,
      }}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id="spoolIconGradient" x1="5%" y1="20%" x2="95%" y2="85%">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="35%" stopColor="#F97316" />
          <stop offset="70%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>

      <g transform="translate(10, 10)">
        {/* Left Reel & Infinity Ribbon Loop */}
        <path
          d="M 60 10 
             A 50 50 0 0 0 35 103.3
             C 43 107.5 52 110 60 110
             C 75 110 90 98 108 80
             C 126 62 144 38 170 38
             C 197.6 38 220 60.4 220 88
             C 220 102 209 112 195 112
             C 181 112 170 101 170 88
             C 170 70 184 56 198 56
             C 205 56 210 60 210 66
             C 210 66 211 48 185 48
             C 155 48 135 78 115 98
             C 98 115 80 120 60 120
             C 26.8 120 0 93.2 0 60
             C 0 26.8 26.8 0 60 0
             C 78 0 94 8 104 21
             C 95 24 85 28 78 35
             C 72 23 66 10 60 10 Z"
          fill="url(#spoolIconGradient)"
        />

        {/* Center Axle Hole */}
        <circle cx="60" cy="60" r="11" fill="currentColor" fillOpacity="0.9" />

        {/* 3 Spoke Cutouts */}
        {/* Top spoke */}
        <path
          d="M 52 42
             A 24 24 0 0 1 68 42
             L 76 22
             A 42 42 0 0 0 44 22
             Z"
          fill="currentColor"
          fillOpacity="0.9"
        />

        {/* Bottom-left spoke */}
        <path
          d="M 43 66
             A 24 24 0 0 1 51 80
             L 36 94
             A 42 42 0 0 1 20 73
             Z"
          fill="currentColor"
          fillOpacity="0.9"
        />

        {/* Bottom-right spoke */}
        <path
          d="M 69 80
             A 24 24 0 0 1 77 66
             L 99 72
             A 42 42 0 0 1 84 94
             Z"
          fill="currentColor"
          fillOpacity="0.9"
        />
      </g>
    </svg>
  );
}
