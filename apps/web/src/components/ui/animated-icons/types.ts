import type { SVGProps } from "react";
import type { Transition } from "framer-motion";

export type AnimationTrigger = "hover" | "click" | "parent-hover" | "state" | "always" | "none";

export interface AnimatedIconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
  className?: string;
  trigger?: AnimationTrigger;
  isHovered?: boolean;
  isActive?: boolean;
  customTransition?: Transition;
  disabled?: boolean;
}
