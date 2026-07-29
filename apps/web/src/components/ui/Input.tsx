import React, { forwardRef, useId } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  inputSize?: 'sm' | 'md';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, inputSize = 'md', className = '', style, id: customId, ...props }, ref) => {
    const defaultId = useId();
    const inputId = customId || defaultId;
    const errorId = error ? `${inputId}-error` : undefined;

    const inputClasses = [
      'rv-input',
      inputSize === 'sm' ? 'rv-input-sm' : '',
      error ? 'rv-input-error' : '',
      className
    ].filter(Boolean).join(' ');

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && <label htmlFor={inputId} className="rv-label">{label}</label>}
        <div className="relative flex items-center w-full">
          {icon && (
            <div className="absolute left-3 flex items-center justify-center text-[var(--text-tertiary)] pointer-events-none">
              {icon}
            </div>
          )}
          <input 
            ref={ref} 
            id={inputId}
            className={inputClasses} 
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            style={{ ...style, paddingLeft: icon ? '2.5rem' : undefined }}
            {...props} 
          />
        </div>
        {error && <span id={errorId} className="text-[var(--accent-rose)] text-[var(--text-caption)] font-medium">{error}</span>}
      </div>
    );
  }
);
Input.displayName = 'Input';
