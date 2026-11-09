import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedEyeProps extends AnimatedIconProps {
  isHidden?: boolean;
}

export const AnimatedEye: React.FC<AnimatedEyeProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isHidden = false,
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
        scale: shouldAnimate && isHovered ? 1.08 : 1,
      }}
      transition={motionPhysics.snappy}
      {...eventHandlers}
      {...(props as any)}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isHidden ? (
          <motion.g
            key="eye-off"
            initial={shouldAnimate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={shouldAnimate ? { opacity: 0 } : undefined}
            transition={motionPhysics.snappy}
          >
            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
            <motion.line
              x1="2"
              x2="22"
              y1="2"
              y2="22"
              initial={shouldAnimate ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.2 }}
            />
          </motion.g>
        ) : (
          <motion.g
            key="eye-open"
            initial={shouldAnimate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={shouldAnimate ? { opacity: 0 } : undefined}
            transition={motionPhysics.snappy}
          >
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <motion.circle
              cx="12"
              cy="12"
              r="3"
              animate={
                shouldAnimate && isHovered
                  ? { scale: [1, 1.2, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.3 }}
              style={{ transformOrigin: "12px 12px" }}
            />
          </motion.g>
        )}
      </AnimatePresence>
    </motion.svg>
  );
};
