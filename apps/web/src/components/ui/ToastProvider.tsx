import React, { createContext, useContext, useState, useCallback, ReactNode, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Info, X, AlertTriangle } from "lucide-react";
import { AnimatedCheckCircle, AnimatedAlert } from "./animated-icons";
import { dynamicIslandVariants, motionPhysics } from "../../lib/motionTokens";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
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

interface DynamicIslandToastProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

function DynamicIslandToast({ toast, onDismiss }: DynamicIslandToastProps) {
  const [isHovered, setIsHovered] = useState(false);
  const duration = toast.duration ?? 4000;
  const [progress, setProgress] = useState(100);
  const remainingRef = useRef(duration);
  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    if (duration <= 0) return;

    lastTickRef.current = Date.now();
    const interval = setInterval(() => {
      if (isHovered) {
        lastTickRef.current = Date.now();
        return;
      }
      const now = Date.now();
      const elapsed = now - lastTickRef.current;
      lastTickRef.current = now;

      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      const pct = (remainingRef.current / duration) * 100;
      setProgress(pct);

      if (remainingRef.current <= 0) {
        clearInterval(interval);
        onDismiss(toast.id);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [duration, isHovered, onDismiss, toast.id]);

  const hasExtra = Boolean(toast.message || toast.action);

  // Dynamic Island theme variants
  const colorStyles = {
    success: {
      border: "border-emerald-500/35",
      shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(16,185,129,0.22),inset_0_1px_1px_rgba(255,255,255,0.22)]",
      iconBg: "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.45)]",
      bar: "bg-emerald-400",
      dot: "bg-emerald-400",
    },
    error: {
      border: "border-rose-500/40",
      shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(244,63,94,0.25),inset_0_1px_1px_rgba(255,255,255,0.22)]",
      iconBg: "bg-rose-500/20 text-rose-400 border border-rose-500/40 shadow-[0_0_12px_rgba(244,63,94,0.45)]",
      bar: "bg-rose-400",
      dot: "bg-rose-400",
    },
    warning: {
      border: "border-amber-500/40",
      shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(245,158,11,0.22),inset_0_1px_1px_rgba(255,255,255,0.22)]",
      iconBg: "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.45)]",
      bar: "bg-amber-400",
      dot: "bg-amber-400",
    },
    info: {
      border: "border-sky-500/35",
      shadow: "shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(14,165,233,0.2),inset_0_1px_1px_rgba(255,255,255,0.22)]",
      iconBg: "bg-sky-500/20 text-sky-400 border border-sky-500/40 shadow-[0_0_12px_rgba(14,165,233,0.45)]",
      bar: "bg-sky-400",
      dot: "bg-sky-400",
    },
  }[toast.type];

  return (
    <motion.div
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
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`rv-on-dark pointer-events-auto relative select-none overflow-hidden bg-black/92 backdrop-blur-2xl text-white border transition-all ${
        colorStyles.border
      } ${colorStyles.shadow} ${
        hasExtra
          ? "rounded-[24px] sm:rounded-[28px] px-4 py-3 sm:px-5 sm:py-3.5 max-w-[min(520px,calc(100vw-32px))]"
          : "rounded-full px-4 py-2 sm:px-5 sm:py-2.5 max-w-[min(440px,calc(100vw-32px))]"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        {/* Leading Dynamic Island Status Icon Pod */}
        <div className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${colorStyles.iconBg}`}>
          {toast.type === "success" && <AnimatedCheckCircle size={14} className="text-emerald-400" />}
          {toast.type === "error" && <AnimatedAlert variant="circle" size={14} className="text-rose-400" />}
          {toast.type === "warning" && <AlertTriangle size={13} className="text-amber-300" />}
          {toast.type === "info" && <Info size={13} className="text-sky-400" />}
        </div>

        {/* Central Content */}
        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-2">
            <h4 className="text-xs sm:text-[13px] font-semibold text-white tracking-tight leading-tight truncate font-sans">
              {toast.title}
            </h4>
          </div>
          {toast.message && (
            <p className="text-[11px] text-white/70 leading-snug mt-0.5 font-sans break-words line-clamp-2">
              {toast.message}
            </p>
          )}
        </div>

        {/* Action Button (if present) */}
        {toast.action && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 hover:bg-white/25 active:scale-95 text-white transition border border-white/15 shadow-sm cursor-pointer shrink-0 font-sans"
          >
            <span>{toast.action.label}</span>
          </button>
        )}

        {/* Dismiss Button */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.15 }}
          whileTap={{ scale: 0.9 }}
          transition={motionPhysics.snappy}
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(toast.id);
          }}
          className="text-white/40 hover:text-white transition-colors p-1 rounded-full hover:bg-white/10 cursor-pointer shrink-0"
          aria-label="Dismiss notification"
        >
          <X size={13} />
        </motion.button>
      </div>

      {/* Hairline Countdown Progress Bar at Bottom of Island */}
      {duration > 0 && (
        <div className="absolute bottom-0 left-4 right-4 h-[1.5px] bg-white/10 overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full transition-[width] duration-75 ease-linear ${colorStyles.bar}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </motion.div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type, title, message, duration = 4000, action }: Omit<ToastItem, "id">) => {
      const id = Math.random().toString(36).substring(2, 9);
      const newToast: ToastItem = { id, type, title, message, duration, action };

      // Keep max 3 active notifications in the Dynamic Island stack
      setToasts((prev) => [...prev.slice(-2), newToast]);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast, removeToast }}>
      {children}

      {/* Top-Center Dynamic Island Notification Portal */}
      <aside
        aria-label="Dynamic Island Notifications"
        className="fixed top-3.5 left-1/2 -translate-x-1/2 z-[10000] flex flex-col items-center gap-2 pointer-events-none w-max max-w-[calc(100vw-24px)] select-none"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => (
            <DynamicIslandToast key={toast.id} toast={toast} onDismiss={removeToast} />
          ))}
        </AnimatePresence>
      </aside>
    </ToastContext.Provider>
  );
}
