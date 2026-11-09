import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedVolumeProps extends AnimatedIconProps {
  isMuted?: boolean;
}

export const AnimatedVolume: React.FC<AnimatedVolumeProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isMuted = false,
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
      {...eventHandlers}
      {...(props as any)}
    >
      {/* Speaker Horn */}
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />

      <AnimatePresence mode="wait" initial={false}>
        {isMuted ? (
          <motion.g
            key="muted"
            initial={shouldAnimate ? { opacity: 0, scale: 0.8 } : false}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldAnimate ? { opacity: 0, scale: 0.8 } : undefined}
            transition={motionPhysics.snappy}
          >
            <line x1="22" x2="16" y1="9" y2="15" />
            <line x1="16" x2="22" y1="9" y2="15" />
          </motion.g>
        ) : (
          <motion.g
            key="waves"
            initial={shouldAnimate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={shouldAnimate ? { opacity: 0 } : undefined}
            transition={motionPhysics.snappy}
          >
            <motion.path
              d="M15.54 8.46a5 5 0 0 1 0 7.07"
              animate={
                shouldAnimate && isHovered
                  ? { scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }
                  : { scale: 1, opacity: 1 }
              }
              transition={{ duration: 0.5, repeat: isHovered ? Infinity : 0 }}
              style={{ transformOrigin: "11px 12px" }}
            />
            <motion.path
              d="M19.07 4.93a10 10 0 0 1 0 14.14"
              animate={
                shouldAnimate && isHovered
                  ? { scale: [1, 1.2, 1], opacity: [0.6, 1, 0.6] }
                  : { scale: 1, opacity: 1 }
              }
              transition={{ duration: 0.5, delay: 0.1, repeat: isHovered ? Infinity : 0 }}
              style={{ transformOrigin: "11px 12px" }}
            />
          </motion.g>
        )}
      </AnimatePresence>
    </motion.svg>
  );
};
