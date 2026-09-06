import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual button style variant */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** Button sizing tier */
  size?: 'sm' | 'md' | 'lg';
  /** Renders an animated loading spinner and disables user interaction */
  loading?: boolean;
  /** Pill/capsule border radius styling */
  capsule?: boolean;
  /** Subtle neon accent glow box-shadow */
  glow?: boolean;
  /** Left-aligned adornment icon */
  icon?: React.ReactNode;
  /** Right-aligned adornment icon */
  iconRight?: React.ReactNode;
}

/**
 * Standard interactive button component styled with Luminary design tokens.
 */

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, capsule, glow, icon, iconRight, children, className = '', disabled, ...props }, ref) => {
    const classNames = [
      'rv-btn',
      variant !== 'primary' ? `rv-btn-${variant}` : 'rv-btn-primary',
      size !== 'md' ? `rv-btn-${size}` : '',
      capsule ? 'rv-btn-capsule' : '',
      glow ? 'shadow-[var(--shadow-glow-md)]' : '',
      className
    ].filter(Boolean).join(' ');

    return (
      <button
        ref={ref}
        className={classNames}
        disabled={loading || disabled}
        aria-busy={loading ? true : undefined}
        {...props}
      >
        {loading && <Loader2 className="animate-spin" size={size === 'sm' ? 14 : size === 'lg' ? 20 : 16} />}
        {!loading && icon}
        {children}
        {!loading && iconRight}
      </button>
    );
  }
);
Button.displayName = 'Button';
