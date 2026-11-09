import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedCopyCheckProps extends AnimatedIconProps {
  isCopied?: boolean;
}

export const AnimatedCopyCheck: React.FC<AnimatedCopyCheckProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isCopied = false,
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
        scale: shouldAnimate && isHovered ? 1.1 : 1,
      }}
      transition={motionPhysics.snappy}
      {...eventHandlers}
      {...(props as any)}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isCopied ? (
          <motion.g
            key="check"
            initial={shouldAnimate ? { scale: 0.5, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            exit={shouldAnimate ? { scale: 0.5, opacity: 0 } : undefined}
            transition={motionPhysics.bouncy}
            style={{ transformOrigin: "12px 12px" }}
          >
            <motion.polyline
              points="20 6 9 17 4 12"
              initial={shouldAnimate ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
            />
          </motion.g>
        ) : (
          <motion.g
            key="copy"
            initial={shouldAnimate ? { scale: 0.8, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            exit={shouldAnimate ? { scale: 0.8, opacity: 0 } : undefined}
            transition={motionPhysics.snappy}
            style={{ transformOrigin: "12px 12px" }}
          >
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </motion.g>
        )}
      </AnimatePresence>
    </motion.svg>
  );
};
