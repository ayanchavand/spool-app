import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string; // defaults to '520px'
}

export function Dialog({ open, onClose, title, children, footer, maxWidth = '520px' }: DialogProps) {
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (open) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="rv-dialog-backdrop" onClick={onClose}>
      <div 
        className="rv-dialog-content" 
        onClick={e => e.stopPropagation()} 
        style={{ maxWidth }}
      >
        <div className="rv-dialog-header">
          {title && <div className="rv-section-title">{title}</div>}
          <button className="rv-icon-btn ml-auto" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </div>
        <div className="rv-dialog-body">
          {children}
        </div>
        {footer && (
          <div className="rv-dialog-footer">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
