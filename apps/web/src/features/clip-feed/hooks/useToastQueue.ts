import { useState, useCallback, useRef } from "react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: number;
  message: string;
  type?: "success" | "error" | "info";
  action?: ToastAction;
}

let nextId = 0;

export function useToastQueue() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const addToast = useCallback(
    (
      message: string,
      type: Toast["type"] = "success",
      duration = 2800,
      action?: ToastAction
    ) => {
      const id = ++nextId;
      setToasts((prev) => [...prev.slice(-3), { id, message, type, action }]); // cap at 4 toasts

      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        timersRef.current.delete(id);
      }, duration);
      timersRef.current.set(id, timer);

      return id;
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, addToast, dismissToast };
}
