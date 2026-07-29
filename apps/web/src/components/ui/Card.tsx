import React, { forwardRef } from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  elevated?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ interactive, elevated, padding = 'md', className = '', style, children, ...props }, ref) => {
    const classNames = [
      'rv-card',
      interactive ? 'rv-card-interactive' : '',
      elevated ? 'rv-card-elevated' : '',
      className
    ].filter(Boolean).join(' ');

    const paddingValues = {
      none: '0',
      sm: '12px',
      md: '16px',
      lg: '24px'
    };

    return (
      <div
        ref={ref}
        className={classNames}
        style={{ ...style, padding: paddingValues[padding] }}
        {...props}
      >
        {children}
      </div>
    );
  }
);
Card.displayName = 'Card';
