import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedPlayPauseProps extends AnimatedIconProps {
  isPlaying?: boolean;
}

export const AnimatedPlayPause: React.FC<AnimatedPlayPauseProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isPlaying = false,
  disabled,
  ...props
}) => {
  const { isHovered, shouldAnimate, eventHandlers } = useAnimatedIcon({
    trigger,
    isHovered: controlledHover,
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
      animate={{
        scale: shouldAnimate && isHovered ? 1.12 : 1,
      }}
      transition={motionPhysics.bouncy}
      {...eventHandlers}
      {...(props as any)}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isPlaying ? (
          <motion.g
            key="pause"
            initial={shouldAnimate ? { opacity: 0, scale: 0.7, rotate: -20 } : false}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={shouldAnimate ? { opacity: 0, scale: 0.7, rotate: 20 } : undefined}
            transition={motionPhysics.snappy}
            style={{ transformOrigin: "12px 12px" }}
          >
            <rect x="14" y="4" width="4" height="16" rx="1" />
            <rect x="6" y="4" width="4" height="16" rx="1" />
          </motion.g>
        ) : (
          <motion.g
            key="play"
            initial={shouldAnimate ? { opacity: 0, scale: 0.7, rotate: 20 } : false}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={shouldAnimate ? { opacity: 0, scale: 0.7, rotate: -20 } : undefined}
            transition={motionPhysics.snappy}
            style={{ transformOrigin: "12px 12px" }}
          >
            <polygon points="6 3 20 12 6 21 6 3" />
          </motion.g>
        )}
      </AnimatePresence>
    </motion.svg>
  );
};
