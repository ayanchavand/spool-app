import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedChevronProps extends AnimatedIconProps {
  direction?: "down" | "up" | "left" | "right";
  isExpanded?: boolean;
}

export const AnimatedChevron: React.FC<AnimatedChevronProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  direction = "down",
  isExpanded,
  trigger = "hover",
  isHovered: controlledHover,
  disabled,
  ...props
}) => {
  const { isHovered, shouldAnimate, eventHandlers } = useAnimatedIcon({
    trigger,
    isHovered: controlledHover,
    disabled,
  });

  const getRotation = () => {
    if (isExpanded !== undefined) {
      return isExpanded ? 180 : 0;
    }
    switch (direction) {
      case "up":
        return 180;
      case "left":
        return 90;
      case "right":
        return -90;
      case "down":
      default:
        return 0;
    }
  };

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
      <motion.path
        d="m6 9 6 6 6-6"
        animate={{
          rotate: getRotation(),
          y: shouldAnimate && isHovered && isExpanded === undefined ? (direction === "down" ? 1.5 : direction === "up" ? -1.5 : 0) : 0,
          x: shouldAnimate && isHovered && isExpanded === undefined ? (direction === "right" ? 1.5 : direction === "left" ? -1.5 : 0) : 0,
        }}
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "12px 12px" }}
      />
    </motion.svg>
  );
};
