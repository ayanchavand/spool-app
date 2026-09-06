import React from 'react';

export interface BadgeProps {
  /** Visual badge style tint */
  variant?: 'default' | 'accent' | 'success' | 'danger' | 'info';
  children: React.ReactNode;
  className?: string;
}

/**
 * Compact status, count, or category label pill.
 */
export const Badge: React.FC<BadgeProps> = ({ variant = 'default', children, className = '' }) => {
  const classNames = [
    'rv-badge',
    variant !== 'default' ? `rv-badge-${variant}` : 'rv-badge-default',
    className
  ].filter(Boolean).join(' ');

  return (
    <span className={classNames}>
      {children}
    </span>
  );
};
