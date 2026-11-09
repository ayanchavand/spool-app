import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedStarProps extends AnimatedIconProps {
  isFilled?: boolean;
}

export const AnimatedStar: React.FC<AnimatedStarProps> = ({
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

  const scale = shouldAnimate
    ? isActive
      ? 1.25
      : isHovered
      ? 1.15
      : 1
    : 1;

  const rotate = shouldAnimate && isHovered ? [0, -8, 8, 0] : 0;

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
      <motion.polygon
        points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
        animate={{
          scale,
          rotate,
        }}
        transition={motionPhysics.bouncy}
        style={{ transformOrigin: "12px 12px" }}
      />
    </motion.svg>
  );
};
