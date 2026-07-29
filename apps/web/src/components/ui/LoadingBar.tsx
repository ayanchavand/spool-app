import React from 'react';

export interface LoadingBarProps {
  visible: boolean;
}

export function LoadingBar({ visible }: LoadingBarProps) {
  if (!visible) return null;

  return (
    <div className="rv-loading-bar">
      <div className="rv-loading-bar-fill"></div>
    </div>
  );
}
