import { createPortal } from "react-dom";
import { Check, X, AlertCircle, Info, RotateCcw } from "lucide-react";
import type { Toast } from "./hooks/useToastQueue";

interface ToastStackProps {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}

const ICONS = {
  success: <Check className="h-4 w-4 text-emerald-400 shrink-0" />,
  error: <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />,
  info: <Info className="h-4 w-4 text-sky-400 shrink-0" />,
};

const BORDER_COLORS = {
  success: "border-emerald-500/30",
  error: "border-rose-500/30",
  info: "border-sky-500/30",
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return createPortal(
    <div
      className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[10000] flex flex-col items-center gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-center gap-2.5 rounded-full border bg-[var(--surface-2)]/95 px-5 py-2.5 font-mono text-xs text-white shadow-2xl backdrop-blur-xl animate-[rv-fade-up_0.2s_ease-out] ${
            BORDER_COLORS[toast.type ?? "success"]
          }`}
        >
          {ICONS[toast.type ?? "success"]}
          <span className="text-white/90">{toast.message}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action?.onClick();
                onDismiss(toast.id);
              }}
              className="ml-2 flex items-center gap-1.5 rounded-full bg-[var(--accent-muted)] px-3 py-1 text-[11px] font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition border border-[var(--accent-border)] shadow-md cursor-pointer active:scale-95"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{toast.action.label}</span>
            </button>
          )}
          <button
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="ml-1 text-white/40 hover:text-white transition"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}
