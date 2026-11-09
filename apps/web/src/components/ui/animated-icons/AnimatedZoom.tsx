import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedZoomProps extends AnimatedIconProps {
  mode?: "in" | "out";
}

export const AnimatedZoom: React.FC<AnimatedZoomProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  mode = "in",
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
            ? { scale: 1.08 }
            : { scale: 1 }
        }
        transition={motionPhysics.snappy}
        style={{ transformOrigin: "11px 11px" }}
      />
      <line x1="21" x2="16.65" y1="21" y2="16.65" />
      <motion.line
        x1="8"
        x2="14"
        y1="11"
        y2="11"
        animate={
          shouldAnimate && isHovered
            ? { scale: 1.15 }
            : { scale: 1 }
        }
        transition={motionPhysics.bouncy}
        style={{ transformOrigin: "11px 11px" }}
      />
      {mode === "in" && (
        <motion.line
          x1="11"
          x2="11"
          y1="8"
          y2="14"
          animate={
            shouldAnimate && isHovered
              ? { scale: 1.15 }
              : { scale: 1 }
          }
          transition={motionPhysics.bouncy}
          style={{ transformOrigin: "11px 11px" }}
        />
      )}
    </motion.svg>
  );
};
