import React from "react";

interface BlenderIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  className?: string;
}

export function BlenderIcon({ size = 16, className = "", ...props }: BlenderIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Central stylized Blender vortex/eye */}
      <circle cx="12" cy="12" r="3.5" fill="currentColor" fillOpacity="0.3" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      {/* Radiating 3-point Blender spokes */}
      <path d="M12 8.5V3.5" />
      <path d="M8.97 13.75L4.64 16.25" />
      <path d="M15.03 13.75L19.36 16.25" />
      {/* Outer bounding planetary orbit */}
      <circle cx="12" cy="3.5" r="1.5" fill="currentColor" />
      <circle cx="4.64" cy="16.25" r="1.5" fill="currentColor" />
      <circle cx="19.36" cy="16.25" r="1.5" fill="currentColor" />
    </svg>
  );
}
