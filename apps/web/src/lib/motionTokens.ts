import type { Transition, Variants } from "framer-motion";

/**
 * Standardized spring physics configurations for Reference Vault.
 * Tuned for a precise, premium creative workstation feel.
 */
export const motionPhysics = {
  // Snappy: Buttons, micro-toggles, tooltips, tags, quick hover states
  snappy: {
    type: "spring",
    stiffness: 460,
    damping: 32,
    mass: 0.8,
  } as Transition,

  // Fluid: Card hover lifts, panel slides, modal entrances
  fluid: {
    type: "spring",
    stiffness: 280,
    damping: 28,
    mass: 1,
  } as Transition,

  // Layout / FLIP: Masonry density changes, filter reflows, reordering
  layout: {
    type: "spring",
    stiffness: 320,
    damping: 30,
    mass: 1,
  } as Transition,

  // Bouncy / Tactile: Favorite star pop, checkmarks, badge notifications
  bouncy: {
    type: "spring",
    stiffness: 500,
    damping: 20,
    mass: 0.9,
  } as Transition,

  // Gentle / Ambient: Background glows, imagery crossfades
  gentle: {
    duration: 0.35,
    ease: [0.16, 1, 0.3, 1] as const,
  } as Transition,
};

/**
 * Standard container variants for staggered lists and action clusters.
 */
export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
      delayChildren: 0.04,
    },
  },
  exit: {
    opacity: 0,
    transition: {
      staggerChildren: 0.02,
      staggerDirection: -1,
    },
  },
};

/**
 * Action button variants for card quick actions and toolbar items.
 */
export const actionButtonVariants: Variants = {
  hidden: {
    opacity: 0,
    y: -8,
    scale: 0.75,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: motionPhysics.bouncy,
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.8,
    transition: { duration: 0.12 },
  },
};

/**
 * Media card entrance and exit variants.
 */
export const mediaCardVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 18,
    scale: 0.96,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: motionPhysics.fluid,
  },
  exit: {
    opacity: 0,
    scale: 0.88,
    filter: "blur(6px)",
    transition: { duration: 0.22, ease: [0.32, 0, 0.67, 0] as const },
  },
};

/**
 * Standard modal backdrop variants.
 */
export const modalOverlayVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.18, ease: "easeOut" },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.15, ease: "easeIn" },
  },
};

/**
 * Standard modal panel entrance and exit variants using fluid physics.
 */
export const modalContentVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.94,
    y: 12,
  },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: motionPhysics.fluid,
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: 8,
    transition: { duration: 0.15, ease: [0.32, 0, 0.67, 0] as const },
  },
};

/**
 * Standard toast notification variants with spring entrance and smooth slide exit.
 */
export const toastVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 20,
    scale: 0.9,
    filter: "blur(4px)",
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: "blur(0px)",
    transition: motionPhysics.snappy,
  },
  exit: {
    opacity: 0,
    x: 40,
    scale: 0.9,
    filter: "blur(4px)",
    transition: { duration: 0.18, ease: "easeIn" },
  },
};

/**
 * Standard empty state container variants with gentle staggered children.
 */
export const emptyStateVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 14,
    scale: 0.97,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      ...motionPhysics.fluid,
      staggerChildren: 0.07,
      delayChildren: 0.04,
    },
  },
};

/**
 * Individual empty state child element entrance variants.
 */
export const emptyStateItemVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 10,
    scale: 0.95,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: motionPhysics.snappy,
  },
};

/**
 * Context menu / dropdown floating panel variants.
 */
export const menuDropdownVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.92,
    y: -4,
  },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: motionPhysics.snappy,
  },
  exit: {
    opacity: 0,
    scale: 0.94,
    y: -2,
    transition: { duration: 0.12 },
  },
};

