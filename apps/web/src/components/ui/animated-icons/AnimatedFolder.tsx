import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedIcon } from "./useAnimatedIcon";
import type { AnimatedIconProps } from "./types";
import { motionPhysics } from "../../../lib/motionTokens";

export interface AnimatedFolderProps extends AnimatedIconProps {
  isOpen?: boolean;
}

export const AnimatedFolder: React.FC<AnimatedFolderProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  trigger = "hover",
  isHovered: controlledHover,
  isOpen: controlledOpen,
  disabled,
  ...props
}) => {
  const { isHovered, shouldAnimate, eventHandlers } = useAnimatedIcon({
    trigger,
    isHovered: controlledHover,
    disabled,
  });

  const openState = controlledOpen !== undefined ? controlledOpen : isHovered;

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
      <AnimatePresence mode="wait" initial={false}>
        {openState ? (
          <motion.g
            key="folder-open"
            initial={shouldAnimate ? { opacity: 0, y: 1 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldAnimate ? { opacity: 0, y: 1 } : undefined}
            transition={motionPhysics.snappy}
          >
            {/* Back folder wall */}
            <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
            {/* Front open flap */}
            <motion.path
              d="M2 10h20l-2 10H4L2 10z"
              initial={shouldAnimate ? { scaleY: 0.6 } : false}
              animate={{ scaleY: 1 }}
              transition={motionPhysics.bouncy}
              style={{ transformOrigin: "12px 20px" }}
            />
          </motion.g>
        ) : (
          <motion.g
            key="folder-closed"
            initial={shouldAnimate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={shouldAnimate ? { opacity: 0 } : undefined}
            transition={motionPhysics.snappy}
          >
            <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
          </motion.g>
        )}
      </AnimatePresence>
    </motion.svg>
  );
};
