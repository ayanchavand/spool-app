import React from "react";
import { motion } from "framer-motion";
import type { AnimatedIconProps } from "./types";

export const AnimatedLoader: React.FC<AnimatedIconProps> = ({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  className = "",
  disabled = false,
  ...props
}) => {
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
      animate={disabled ? { rotate: 0 } : { rotate: 360 }}
      transition={{
        repeat: Infinity,
        duration: 0.85,
        ease: "linear",
      }}
      style={{ transformOrigin: "12px 12px" }}
      {...(props as any)}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </motion.svg>
  );
};
