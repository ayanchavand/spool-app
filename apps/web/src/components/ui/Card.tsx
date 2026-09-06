import React, { forwardRef } from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Enables hover elevation, cursor pointer, and keyboard activation */
  interactive?: boolean;
  /** Applies depth shadow styling */
  elevated?: boolean;
  /** Translucent frosted glass backdrop-filter styling */
  glass?: boolean;
  /** Accents card with a prominent decorative top/side border strip */
  featured?: boolean;
  /** Internal padding presets */
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

/**
 * Surface container card supporting hover dynamics, frosted glass, and keyboard focusability.
 */

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ interactive, elevated, glass, featured, padding = 'md', className = '', style, onClick, onKeyDown, children, ...props }, ref) => {
    const classNames = [
      'rv-card',
      interactive ? 'rv-card-interactive' : '',
      elevated ? 'rv-card-elevated' : '',
      glass ? 'backdrop-blur-xl bg-[var(--surface-2)]' : '',
      featured ? 'rv-card-featured' : '',
      className
    ].filter(Boolean).join(' ');

    const paddingValues = {
      none: '0',
      sm: '12px',
      md: '16px',
      lg: '24px'
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (interactive && onClick && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        (onClick as unknown as React.MouseEventHandler<HTMLDivElement>)(e as unknown as React.MouseEvent<HTMLDivElement>);
      }
      onKeyDown?.(e);
    };

    return (
      <div
        ref={ref}
        className={classNames}
        style={{ ...style, padding: paddingValues[padding] }}
        role={interactive && onClick ? 'button' : undefined}
        tabIndex={interactive && onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={handleKeyDown}
        {...props}
      >
        {featured && <div className="rv-card-featured-strip" aria-hidden="true" />}
        {children}
      </div>
    );
  }
);
Card.displayName = 'Card';
