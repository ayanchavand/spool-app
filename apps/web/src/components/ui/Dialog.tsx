import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { modalOverlayVariants, modalContentVariants, motionPhysics } from '../../lib/motionTokens';

export interface DialogProps {
  /** Controls modal visibility */
  open: boolean;
  /** Callback fired on backdrop click, close button, or Escape key */
  onClose: () => void;
  /** Header title text */
  title?: string;
  children: React.ReactNode;
  /** Optional bottom action buttons */
  footer?: React.ReactNode;
  /** Max modal container width CSS value (default: '540px') */
  maxWidth?: string;
}

/**
 * Accessible animated modal dialog with backdrop blur, focus trapping, and Escape key dismissal.
 */
export function Dialog({ open, onClose, title, children, footer, maxWidth = '540px' }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getFocusableElements = () => {
      if (!dialogRef.current) return [];
      return Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(el => el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0);
    };

    // Auto-focus initial focusable target if child did not specify autoFocus
    const timer = setTimeout(() => {
      if (!dialogRef.current?.contains(document.activeElement)) {
        const focusables = getFocusableElements();
        if (focusables.length > 0) {
          focusables[0]?.focus();
        }
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }

      // Accessibility focus trap: wrap focus between first and last focusable elements
      if (e.key === 'Tab') {
        const currentFocusables = getFocusableElements();
        if (currentFocusables.length === 0) return;

        const first = currentFocusables[0];
        const last = currentFocusables[currentFocusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current?.contains(document.activeElement)) {
            e.preventDefault();
            last?.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current?.contains(document.activeElement)) {
            e.preventDefault();
            first?.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
        previousActiveElement.focus();
      }
    };
  }, [open]);

  const titleId = title ? `dialog-title-${title.toLowerCase().replace(/\s+/g, '-')}` : undefined;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="dialog-backdrop"
          className="rv-dialog-backdrop"
          variants={modalOverlayVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={() => onCloseRef.current()}
        >
          <motion.div 
            ref={dialogRef}
            className="rv-dialog-content" 
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={e => e.stopPropagation()} 
            style={{ maxWidth }}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <div className="rv-dialog-header">
              {title && <h2 id={titleId} className="rv-section-title">{title}</h2>}
              <motion.button
                type="button"
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                transition={motionPhysics.snappy}
                className="rv-icon-btn ml-auto"
                onClick={() => onCloseRef.current()}
                aria-label="Close dialog"
              >
                <X size={18} />
              </motion.button>
            </div>
            <div className="rv-dialog-body">
              {children}
            </div>
            {footer && (
              <div className="rv-dialog-footer">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
