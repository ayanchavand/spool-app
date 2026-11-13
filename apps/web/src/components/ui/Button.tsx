import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "default"
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "destructive"
  | "link";

export type ButtonSize = "default" | "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  asChild?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  default:
    "rv-btn-shine bg-[var(--accent)] text-[var(--accent-text)] border-transparent transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[3px_3px_0px_var(--accent-shadow-flat)] active:translate-x-0 active:translate-y-0 active:shadow-none active:bg-[var(--accent-active)]",
  primary:
    "rv-btn-shine bg-[var(--accent)] text-[var(--accent-text)] border-transparent transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[3px_3px_0px_var(--accent-shadow-flat)] active:translate-x-0 active:translate-y-0 active:shadow-none active:bg-[var(--accent-active)]",
  secondary:
    "bg-[var(--surface-3)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--surface-4)] hover:border-[var(--border-hover)] active:bg-[var(--surface-5)] transition-colors",
  outline:
    "bg-transparent text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] active:bg-[var(--surface-4)] transition-colors",
  ghost:
    "bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] active:bg-[var(--surface-4)] transition-colors",
  danger:
    "bg-[var(--accent-rose-muted)] text-[var(--accent-rose)] border-[var(--accent-rose-border)] hover:bg-[var(--accent-rose)] hover:text-white active:bg-[var(--accent-rose)] transition-colors",
  destructive:
    "bg-[var(--accent-rose)] text-white border-transparent hover:opacity-90 active:opacity-100 transition-opacity",
  link:
    "bg-transparent text-[var(--accent)] border-transparent underline-offset-4 hover:underline p-0 h-auto",
};

const sizeStyles: Record<ButtonSize, string> = {
  default: "h-9 px-4 py-2 text-xs sm:text-sm rounded-none",
  sm: "h-7.5 px-3 py-1 text-xs rounded-none",
  md: "h-9 px-4 py-2 text-xs sm:text-sm rounded-none",
  lg: "h-11 px-6 py-2.5 text-sm sm:text-base rounded-none",
  icon: "h-9 w-9 p-0 rounded-none shrink-0",
};

export function buttonVariants({
  variant = "default",
  size = "default",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium select-none cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    variantStyles[variant] || variantStyles.default,
    sizeStyles[size] || sizeStyles.default,
    className
  );
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, children, onMouseEnter, onMouseLeave, ...props }, ref) => {
    const [isHovered, setIsHovered] = React.useState(false);
    const Comp = asChild ? Slot : "button";

    const enhancedChildren = React.useMemo(() => {
      if (asChild) return children;
      return React.Children.map(children, (child) => {
        const isAnimated =
          (child as any)?.type?.displayName?.startsWith?.("Animated") ||
          (child as any)?.props?.isHovered !== undefined;

        if (React.isValidElement(child) && typeof child.type !== "string" && isAnimated) {
          return React.cloneElement(child as React.ReactElement<any>, {
            isHovered: (child.props as any)?.isHovered !== undefined ? (child.props as any).isHovered : isHovered,
          });
        }
        return child;
      });
    }, [children, isHovered, asChild]);

    return (
      <Comp
        className={buttonVariants({ variant, size, className })}
        ref={ref}
        onMouseEnter={(e: any) => {
          setIsHovered(true);
          onMouseEnter?.(e);
        }}
        onMouseLeave={(e: any) => {
          setIsHovered(false);
          onMouseLeave?.(e);
        }}
        {...props}
      >
        {enhancedChildren}
      </Comp>
    );
  }
);
Button.displayName = "Button";


export { Button };
