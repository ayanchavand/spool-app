import React from "react";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className = "" }: EmptyStateProps) {
  return (
    <div
      role="status"
      aria-label={title}
      className={`rv-empty-state ${className}`}
    >
      <div className="rv-empty-state-halo" aria-hidden="true" />
      {icon && (
        <div className="rv-empty-state-icon-container">
          <div className="rv-empty-state-icon">{icon}</div>
        </div>
      )}
      <div className="rv-empty-state-content">
        <h3 className="rv-empty-state-title">{title}</h3>
        {description && <p className="rv-empty-state-description">{description}</p>}
      </div>
      {action && <div className="rv-empty-state-action">{action}</div>}
    </div>
  );
}

