import React, { forwardRef, useState } from 'react';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  label: string; // Required for accessibility (becomes aria-label and title)
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, size = 'md', active, label, className = '', onMouseEnter, onMouseLeave, ...props }, ref) => {
    const [isHovered, setIsHovered] = useState(false);

    const classNames = [
      'rv-icon-btn',
      size !== 'md' ? `rv-icon-btn-${size}` : '',
      active ? 'rv-icon-btn-active' : '',
      className
    ].filter(Boolean).join(' ');

    const isAnimatedIcon =
      React.isValidElement(icon) &&
      ((icon.type as any)?.displayName?.startsWith?.("Animated") ||
        (icon.props as any)?.isHovered !== undefined);

    const renderedIcon = isAnimatedIcon
      ? React.cloneElement(icon as React.ReactElement<any>, {
          isHovered: (icon.props as any)?.isHovered !== undefined ? (icon.props as any).isHovered : isHovered,
          isActive: (icon.props as any)?.isActive !== undefined ? (icon.props as any).isActive : active,
        })
      : icon;

    return (
      <button
        ref={ref}
        className={classNames}
        aria-label={label}
        title={label}
        onMouseEnter={(e) => {
          setIsHovered(true);
          onMouseEnter?.(e);
        }}
        onMouseLeave={(e) => {
          setIsHovered(false);
          onMouseLeave?.(e);
        }}
        {...props}
      >
        {renderedIcon}
      </button>
    );
  }
);
IconButton.displayName = 'IconButton';

