import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  capsule?: boolean;
  glow?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
}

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
