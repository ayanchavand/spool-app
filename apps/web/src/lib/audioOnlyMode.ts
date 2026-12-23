import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "rv_audio_only_mode";
const CHANGE_EVENT = "rv:audio-only-mode-change";

function read(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(STORAGE_KEY) === "true";
}

export function applyAudioOnlyClass(enabled: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("rv-audio-only", enabled);
}

export function setAudioOnlyMode(enabled: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, enabled ? "true" : "false");
  applyAudioOnlyClass(enabled);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: enabled }));
}

export function useAudioOnlyMode() {
  const [isAudioOnly, setState] = useState<boolean>(() => {
    const initial = read();
    applyAudioOnlyClass(initial);
    return initial;
  });

  useEffect(() => {
    const onChange = (e: Event) => setState((e as CustomEvent<boolean>).detail);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  const toggleAudioOnly = useCallback(() => setAudioOnlyMode(!read()), []);
  return { isAudioOnly, toggleAudioOnly };
}
