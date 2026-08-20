import React from 'react';

interface BadgeProps {
  variant?: 'default' | 'accent' | 'success' | 'danger' | 'info';
  children: React.ReactNode;
  className?: string;
}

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
