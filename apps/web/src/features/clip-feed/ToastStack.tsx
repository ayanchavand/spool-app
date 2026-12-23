import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, AlertCircle, Info, RotateCcw } from "lucide-react";
import type { Toast } from "./hooks/useToastQueue";
import { dynamicIslandVariants, motionPhysics } from "../../lib/motionTokens";

interface ToastStackProps {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}

const ICONS = {
  success: <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />,
  error: <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />,
  info: <Info className="h-3.5 w-3.5 text-sky-400 shrink-0" />,
};

const COLOR_STYLES = {
  success: {
    border: "border-emerald-500/35",
    shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(16,185,129,0.22),inset_0_1px_1px_rgba(255,255,255,0.22)]",
    iconBg: "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_10px_rgba(16,185,129,0.4)]",
  },
  error: {
    border: "border-rose-500/40",
    shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(244,63,94,0.25),inset_0_1px_1px_rgba(255,255,255,0.22)]",
    iconBg: "bg-rose-500/20 text-rose-400 border border-rose-500/40 shadow-[0_0_10px_rgba(244,63,94,0.4)]",
  },
  info: {
    border: "border-sky-500/35",
    shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(14,165,233,0.2),inset_0_1px_1px_rgba(255,255,255,0.22)]",
    iconBg: "bg-sky-500/20 text-sky-400 border border-sky-500/40 shadow-[0_0_10px_rgba(14,165,233,0.4)]",
  },
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return createPortal(
    <aside
      className="fixed top-3.5 left-1/2 -translate-x-1/2 z-[10000] flex flex-col items-center gap-2 pointer-events-none w-max max-w-[calc(100vw-24px)] select-none"
      role="status"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const type = toast.type ?? "success";
          const styles = COLOR_STYLES[type];

          return (
            <motion.div
              key={toast.id}
              layout
              variants={dynamicIslandVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              drag="y"
              dragConstraints={{ top: -80, bottom: 0 }}
              dragElastic={0.2}
              onDragEnd={(_, info) => {
                if (info.offset.y < -20 || info.velocity.y < -150) {
                  onDismiss(toast.id);
                }
              }}
              className={`rv-on-dark pointer-events-auto relative flex items-center gap-3 rounded-full border bg-black/92 backdrop-blur-2xl px-4 py-2 sm:px-5 sm:py-2.5 text-xs text-white shadow-2xl transition-all ${styles.border} ${styles.shadow}`}
            >
              {/* Dynamic Island Leading Icon Pod */}
              <div className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${styles.iconBg}`}>
                {ICONS[type]}
              </div>

              {/* Message text */}
              <span className="text-xs sm:text-[13px] font-semibold text-white tracking-tight leading-tight font-sans truncate max-w-xs sm:max-w-md">
                {toast.message}
              </span>

              {/* Action Button (e.g. Undo Delete) */}
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    onDismiss(toast.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 hover:bg-white/25 active:scale-95 text-white transition border border-white/15 shadow-sm cursor-pointer shrink-0 font-sans"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{toast.action.label}</span>
                </button>
              )}

              {/* Dismiss */}
              <motion.button
                type="button"
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.9 }}
                transition={motionPhysics.snappy}
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="text-white/40 hover:text-white transition-colors p-1 rounded-full hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </motion.button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </aside>,
    document.body
  );
}
