import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedDownloadCloudProps extends AnimatedIconProps {
  mode?: "download" | "upload";
}

export const AnimatedDownloadCloud: React.FC<AnimatedDownloadCloudProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  mode = "download",
  trigger = "hover",
  isHovered: controlledHover,
  isActive,
  disabled,
  ...props
}) => {
  const { isHovered, shouldAnimate, eventHandlers } = useAnimatedIcon({
    trigger,
    isHovered: controlledHover,
    isActive,
    disabled,
  });

  return (
    <motion.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...eventHandlers}
      {...(props as any)}
    >
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <motion.g
        animate={
          shouldAnimate && isHovered
            ? mode === "download"
              ? { y: [0, 3, 0] }
              : { y: [0, -3, 0] }
            : { y: 0 }
        }
        transition={motionPhysics.bouncy}
      >
        <path d="M12 12v9" />
        {mode === "download" ? (
          <path d="m8 17 4 4 4-4" />
        ) : (
          <path d="m16 16-4-4-4 4" />
        )}
      </motion.g>
    </motion.svg>
  );
};
