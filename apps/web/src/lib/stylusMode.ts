import { useState, useEffect } from "react";

const STYLUS_STORAGE_KEY = "rv_stylus_mode";

export function getInitialStylusMode(): boolean {
  if (typeof window === "undefined") return false;
  const stored = localStorage.getItem(STYLUS_STORAGE_KEY);
  if (stored !== null) {
    return stored === "true";
  }
  // Auto-detect touchscreen / coarse pointer / pen
  return window.matchMedia ? window.matchMedia("(pointer: coarse)").matches : false;
}

export function applyStylusModeClass(enabled: boolean) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (enabled) {
    root.classList.add("rv-stylus-mode");
    root.setAttribute("data-stylus-mode", "true");
  } else {
    root.classList.remove("rv-stylus-mode");
    root.setAttribute("data-stylus-mode", "false");
  }
}

// Custom event for reactive cross-component synchronization
const STYLUS_CHANGE_EVENT = "rv:stylus-mode-change";

export function setStylusMode(enabled: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STYLUS_STORAGE_KEY, enabled ? "true" : "false");
  applyStylusModeClass(enabled);
  window.dispatchEvent(new CustomEvent(STYLUS_CHANGE_EVENT, { detail: enabled }));
}

export function useStylusMode() {
  const [isStylusMode, setIsStylusModeState] = useState<boolean>(() => {
    const initial = getInitialStylusMode();
    applyStylusModeClass(initial);
    return initial;
  });

  useEffect(() => {
    const handleCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setIsStylusModeState(detail);
    };

    const mediaQuery = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (localStorage.getItem(STYLUS_STORAGE_KEY) === null) {
        setIsStylusModeState(e.matches);
        applyStylusModeClass(e.matches);
      }
    };

    window.addEventListener(STYLUS_CHANGE_EVENT, handleCustomChange);
    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener("change", handleMediaChange);
    }

    return () => {
      window.removeEventListener(STYLUS_CHANGE_EVENT, handleCustomChange);
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener("change", handleMediaChange);
      }
    };
  }, []);

  const toggleStylusMode = () => {
    const next = !isStylusMode;
    setIsStylusModeState(next);
    setStylusMode(next);
  };

  return { isStylusMode, toggleStylusMode, setStylusMode };
}
