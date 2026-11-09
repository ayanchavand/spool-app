import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export const AnimatedScissors: React.FC<AnimatedIconProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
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
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <motion.line
        x1="20"
        x2="8.12"
        y1="4"
        y2="15.88"
        animate={
          shouldAnimate && isHovered
            ? { rotate: [-4, 6, -4, 0] }
            : { rotate: 0 }
        }
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "12px 12px" }}
      />
      <motion.line
        x1="14.47"
        x2="20"
        y1="14.48"
        y2="20"
        animate={
          shouldAnimate && isHovered
            ? { rotate: [4, -6, 4, 0] }
            : { rotate: 0 }
        }
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "12px 12px" }}
      />
      <line x1="8.12" x2="12" y1="8.12" y2="12" />
    </motion.svg>
  );
};
