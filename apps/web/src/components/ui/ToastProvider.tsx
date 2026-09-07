import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";
import { toastVariants, motionPhysics } from "../../lib/motionTokens";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, "id">) => void;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type, title, message, duration = 4000 }: Omit<ToastItem, "id">) => {
      const id = Math.random().toString(36).substring(2, 9);
      const newToast: ToastItem = { id, type, title, message, duration };

      setToasts((prev) => [...prev.slice(-4), newToast]); // Keep max 5 toasts

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ showToast, removeToast }}>
      {children}

      {/* Floating Toast Container */}
      <aside
        aria-label="Notifications"
        className="fixed bottom-10 right-6 z-[var(--z-toast)] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout
              variants={toastVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              transition={motionPhysics.layout}
              className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border backdrop-blur-xl shadow-xl ${
                toast.type === "success"
                  ? "bg-[var(--surface-2)] border-[var(--accent-mint-border)] text-[var(--text-primary)]"
                  : toast.type === "error"
                  ? "bg-[var(--surface-2)] border-[var(--accent-rose-border)] text-[var(--text-primary)]"
                  : toast.type === "warning"
                  ? "bg-[var(--surface-2)] border-[var(--color-warning-border)] text-[var(--text-primary)]"
                  : "bg-[var(--surface-2)] border-[var(--accent-blue-border)] text-[var(--text-primary)]"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {toast.type === "success" && <CheckCircle2 size={18} className="text-[var(--accent-mint)]" />}
                {toast.type === "error" && <AlertCircle size={18} className="text-[var(--accent-rose)]" />}
                {toast.type === "warning" && <AlertTriangle size={18} className="text-[var(--color-warning)]" />}
                {toast.type === "info" && <Info size={18} className="text-[var(--accent-blue)]" />}
              </div>

              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
                  {toast.title}
                </h4>
                {toast.message && (
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {toast.message}
                  </p>
                )}
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.9 }}
                transition={motionPhysics.snappy}
                onClick={() => removeToast(toast.id)}
                className="text-[var(--text-ghost)] hover:text-[var(--text-primary)] transition-colors p-0.5 rounded cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
      </aside>
    </ToastContext.Provider>
  );
}
