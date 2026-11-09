import React from "react";
import { motion } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export const AnimatedSparkles: React.FC<AnimatedIconProps> = ({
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
      {/* Main Sparkle */}
      <motion.path
        d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"
        animate={
          shouldAnimate && isHovered
            ? { scale: 1.12, rotate: 12 }
            : { scale: 1, rotate: 0 }
        }
        transition={motionPhysics.bouncy}
        style={{ transformOrigin: "12px 12px" }}
      />
      {/* Top Left Mini Star */}
      <motion.path
        d="M5 3v4M3 5h4"
        animate={
          shouldAnimate && isHovered
            ? { scale: [1, 1.35, 0.9, 1.2], opacity: [0.7, 1, 0.6, 1] }
            : { scale: 1, opacity: 0.8 }
        }
        transition={{ duration: 0.6, repeat: isHovered ? Infinity : 0 }}
        style={{ transformOrigin: "5px 5px" }}
      />
      {/* Bottom Right Mini Star */}
      <motion.path
        d="M19 17v4M17 19h4"
        animate={
          shouldAnimate && isHovered
            ? { scale: [1.2, 0.8, 1.35, 1], opacity: [1, 0.6, 1, 0.8] }
            : { scale: 1, opacity: 0.8 }
        }
        transition={{ duration: 0.6, repeat: isHovered ? Infinity : 0 }}
        style={{ transformOrigin: "19px 19px" }}
      />
    </motion.svg>
  );
};
