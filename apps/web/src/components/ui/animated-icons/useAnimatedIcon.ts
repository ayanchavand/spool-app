import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import type { AnimationTrigger } from "./types";

interface UseAnimatedIconOptions {
  trigger?: AnimationTrigger;
  isHovered?: boolean;
  isActive?: boolean;
  disabled?: boolean;
}

export function useAnimatedIcon({
  trigger = "hover",
  isHovered: controlledHover,
  isActive: controlledActive,
  disabled = false,
}: UseAnimatedIconOptions = {}) {
  const [internalHover, setInternalHover] = useState(false);
  const [internalActive, setInternalActive] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const isHovered = !disabled && (controlledHover !== undefined ? controlledHover : internalHover);
  const isActive = !disabled && (controlledActive !== undefined ? controlledActive : internalActive);

  const eventHandlers = {
    onMouseEnter: () => {
      if (!disabled && (trigger === "hover" || trigger === "parent-hover")) {
        setInternalHover(true);
      }
    },
    onMouseLeave: () => {
      if (!disabled && (trigger === "hover" || trigger === "parent-hover")) {
        setInternalHover(false);
      }
    },
    onMouseDown: () => {
      if (!disabled && trigger === "click") {
        setInternalActive(true);
      }
    },
    onMouseUp: () => {
      if (!disabled && trigger === "click") {
        setInternalActive(false);
      }
    },
  };

  const shouldAnimate = !disabled && !prefersReducedMotion;

  return {
    isHovered,
    isActive,
    shouldAnimate,
    prefersReducedMotion: !!prefersReducedMotion,
    eventHandlers,
  };
}
