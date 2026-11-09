import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export const AnimatedSliders: React.FC<AnimatedIconProps> = ({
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
      {/* Track 1 */}
      <line x1="4" x2="4" y1="21" y2="3" />
      <motion.line
        x1="2"
        x2="6"
        y1="14"
        y2="14"
        animate={
          shouldAnimate && isHovered
            ? { y: -3 }
            : { y: 0 }
        }
        transition={motionPhysics.snappy}
      />

      {/* Track 2 */}
      <line x1="12" x2="12" y1="21" y2="3" />
      <motion.line
        x1="10"
        x2="14"
        y1="8"
        y2="8"
        animate={
          shouldAnimate && isHovered
            ? { y: 4 }
            : { y: 0 }
        }
        transition={motionPhysics.snappy}
      />

      {/* Track 3 */}
      <line x1="20" x2="20" y1="21" y2="3" />
      <motion.line
        x1="18"
        x2="22"
        y1="16"
        y2="16"
        animate={
          shouldAnimate && isHovered
            ? { y: -5 }
            : { y: 0 }
        }
        transition={motionPhysics.snappy}
      />
    </motion.svg>
  );
};
