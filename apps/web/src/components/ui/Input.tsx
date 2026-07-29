import React, { forwardRef } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  inputSize?: 'sm' | 'md';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, inputSize = 'md', className = '', style, ...props }, ref) => {
    const inputClasses = [
      'rv-input',
      inputSize === 'sm' ? 'rv-input-sm' : '',
      error ? 'rv-input-error' : '',
      className
    ].filter(Boolean).join(' ');

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && <label className="rv-label">{label}</label>}
        <div className="relative flex items-center w-full">
          {icon && (
            <div className="absolute left-3 flex items-center justify-center text-[var(--text-tertiary)]">
              {icon}
            </div>
          )}
          <input 
            ref={ref} 
            className={inputClasses} 
            style={{ ...style, paddingLeft: icon ? '2.5rem' : undefined }}
            {...props} 
          />
        </div>
        {error && <span style={{ color: 'var(--color-danger)', fontSize: 'var(--text-caption)' }}>{error}</span>}
      </div>
    );
  }
);
Input.displayName = 'Input';
