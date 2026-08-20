import React, { forwardRef } from 'react';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, className = '', ...props }, ref) => {
    const classNames = [
      'rv-textarea',
      error ? 'rv-input-error' : '',
      className
    ].filter(Boolean).join(' ');

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && <label className="rv-label">{label}</label>}
        <textarea ref={ref} className={classNames} {...props} />
        {error && <span style={{ color: 'var(--color-danger)', fontSize: 'var(--text-caption)' }}>{error}</span>}
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';
