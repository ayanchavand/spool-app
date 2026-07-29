import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode; // e.g. a Button
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rv-empty-state">
      {icon && (
        <div className="rv-empty-state-icon">
          {icon}
        </div>
      )}
      <div className="rv-empty-state-title">
        {title}
      </div>
      {description && (
        <div className="rv-empty-state-description">
          {description}
        </div>
      )}
      {action && (
        <div className="mt-4">
          {action}
        </div>
      )}
    </div>
  );
}
