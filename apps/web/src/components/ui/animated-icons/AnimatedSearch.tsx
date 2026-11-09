import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export const AnimatedSearch: React.FC<AnimatedIconProps> = ({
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
      <motion.circle
        cx="11"
        cy="11"
        r="8"
        animate={
          shouldAnimate && isHovered
            ? { scale: 1.1, x: -0.5, y: -0.5 }
            : { scale: 1, x: 0, y: 0 }
        }
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "11px 11px" }}
      />
      <motion.path
        d="m21 21-4.3-4.3"
        animate={
          shouldAnimate && isHovered
            ? { x: 1, y: 1, rotate: 6 }
            : { x: 0, y: 0, rotate: 0 }
        }
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "16.7px 16.7px" }}
      />
    </motion.svg>
  );
};
