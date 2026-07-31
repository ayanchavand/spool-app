import React, { forwardRef } from 'react';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  label: string; // Required for accessibility (becomes aria-label and title)
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, size = 'md', active, label, className = '', ...props }, ref) => {
    const classNames = [
      'rv-icon-btn',
      size !== 'md' ? `rv-icon-btn-${size}` : '',
      active ? 'rv-icon-btn-active' : '',
      className
    ].filter(Boolean).join(' ');

    return (
      <button
        ref={ref}
        className={classNames}
        aria-label={label}
        title={label}
        {...props}
      >
        {icon}
      </button>
    );
  }
);
IconButton.displayName = 'IconButton';
