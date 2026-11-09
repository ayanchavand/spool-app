import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedHeartProps extends AnimatedIconProps {
  isFilled?: boolean;
}

export const AnimatedHeart: React.FC<AnimatedHeartProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isActive: controlledActive,
  isFilled = false,
  disabled,
  ...props
}) => {
  const { isHovered, isActive, shouldAnimate, eventHandlers } = useAnimatedIcon({
    trigger,
    isHovered: controlledHover,
    isActive: controlledActive,
    disabled,
  });

  return (
    <motion.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={isFilled ? color : "none"}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...eventHandlers}
      {...(props as any)}
    >
      <motion.path
        d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
        animate={
          shouldAnimate
            ? isActive
              ? { scale: [1, 1.25, 0.95, 1.15, 1] }
              : isHovered
              ? { scale: 1.15 }
              : { scale: 1 }
            : { scale: 1 }
        }
        transition={motionPhysics.bouncy}
        style={{ transformOrigin: "12px 12px" }}
      />
    </motion.svg>
  );
};
