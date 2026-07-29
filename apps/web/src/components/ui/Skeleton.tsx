import React from 'react';

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string;
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ width = '100%', height = '1em', borderRadius, className = '' }) => {
  const classNames = ['rv-skeleton', className].filter(Boolean).join(' ');
  
  return (
    <div
      className={classNames}
      style={{
        width,
        height,
        borderRadius
      }}
    />
  );
};
