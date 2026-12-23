/**
 * Desktop utilities for Tauri runtime integration.
 * Gracefully degrades when running in web browser or Docker mode.
 */

export const isTauri = (): boolean => {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
};

export interface PickDirectoryOptions {
  title?: string;
  defaultPath?: string;
}

/**
 * Opens the native OS directory selection dialog when running in Tauri.
 * Returns the selected directory path, or null if cancelled or in browser mode.
 */
export async function pickDirectory(options?: PickDirectoryOptions): Promise<string | null> {
  if (!isTauri()) {
    return null;
  }

  try {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const selected = await open({
      directory: true,
      multiple: false,
      title: options?.title || 'Select Library Folder',
      defaultPath: options?.defaultPath,
    });

    if (typeof selected === 'string') {
      return selected;
    }
    return null;
  } catch (err) {
    console.error('[Desktop] Failed to open directory dialog:', err);
    return null;
  }
}

/**
 * Toggles the Always on Top window state in Tauri.
 */
export async function toggleAlwaysOnTop(): Promise<boolean> {
  if (!isTauri()) {
    return false;
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const newState = await invoke<boolean>('toggle_always_on_top');
    return newState;
  } catch (err) {
    console.error('[Desktop] Failed to toggle always on top:', err);
    return false;
  }
}

/**
 * Checks if window is currently always on top.
 */
export async function getIsAlwaysOnTop(): Promise<boolean> {
  if (!isTauri()) {
    return false;
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('is_always_on_top');
  } catch (err) {
    return false;
  }
}

/**
 * Opens a local folder or file in the OS native file manager (Explorer/Finder/Nautilus).
 */
export async function revealInFileManager(path: string): Promise<void> {
  if (!isTauri()) {
    return;
  }

  try {
    const { revealItemInDir, openPath } = await import('@tauri-apps/plugin-opener');
    if (revealItemInDir) {
      await revealItemInDir(path);
    } else {
      await openPath(path);
    }
  } catch (err) {
    console.error('[Desktop] Failed to reveal path:', err);
  }
}

/**
 * Runs `handler` when the user closes the desktop window, then lets the window close.
 * The handler is awaited first, so it can flush unsaved work. Returns an unsubscribe
 * function; in browser/Docker mode it does nothing.
 * Requires the `core:window:allow-destroy` capability (the window is destroyed after
 * the handler resolves).
 */
export async function onDesktopCloseRequested(handler: () => Promise<void>): Promise<() => void> {
  if (!isTauri()) {
    return () => {};
  }

  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return await getCurrentWindow().onCloseRequested(async () => {
      try {
        await handler();
      } catch (err) {
        console.error('[Desktop] Close handler failed:', err);
      }
    });
  } catch (err) {
    console.error('[Desktop] Failed to register close handler:', err);
    return () => {};
  }
}

/**
 * Retrieves the desktop host version.
 */
export async function getDesktopVersion(): Promise<string | null> {
  if (!isTauri()) {
    return null;
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('get_app_version');
  } catch (err) {
    return null;
  }
}

/**
 * Toggles fullscreen mode across Web and Desktop (Tauri).
 * In Tauri desktop, it seamlessly toggles native window fullscreen.
 * In Web browser mode, it uses the standard HTML5 Fullscreen API on the document.
 */
export async function toggleFullscreen(): Promise<boolean> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const newState = await invoke<boolean>('toggle_fullscreen');
      return newState;
    } catch (err) {
      console.warn('[Desktop] Native toggle_fullscreen failed, attempting browser fallback:', err);
    }
  }

  // HTML5 Fullscreen fallback (Web browser)
  try {
    if (typeof document === 'undefined') return false;

    const doc = document as any;
    const docEl = document.documentElement as any;
    const fullscreenEl =
      document.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement;

    if (fullscreenEl) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      } else if (doc.mozCancelFullScreen) {
        await doc.mozCancelFullScreen();
      } else if (doc.msExitFullscreen) {
        await doc.msExitFullscreen();
      }
      return false;
    } else {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      } else if (docEl.mozRequestFullScreen) {
        await docEl.mozRequestFullScreen();
      } else if (docEl.msRequestFullscreen) {
        await docEl.msRequestFullscreen();
      }
      return true;
    }
  } catch (err) {
    console.error('[Fullscreen] Failed to toggle fullscreen:', err);
    return false;
  }
}

/**
 * Checks whether the app is currently in fullscreen mode.
 */
export async function getIsFullscreen(): Promise<boolean> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<boolean>('is_fullscreen');
    } catch {
      // fallback to DOM check
    }
  }

  if (typeof document === 'undefined') return false;
  const doc = document as any;
  return !!(
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
}


// ── Working-alongside window controls (canvas) ───────────────────────────────

/**
 * Sets the whole window's opacity (0.3 – 1). Resolves false when unsupported
 * (browser/Docker, or a platform where the host can't do it yet).
 */
export async function setWindowOpacity(opacity: number): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_window_opacity', { opacity });
    return true;
  } catch (err) {
    console.warn('[Desktop] Window opacity unavailable:', err);
    return false;
  }
}

/**
 * Turns click-through on/off. While on, the window ignores the mouse and a global
 * shortcut (returned label) turns it off again. Resolves the shortcut label on
 * success, or null on failure / outside the desktop shell.
 */
export async function setClickThrough(enabled: boolean): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('set_click_through', { enabled });
  } catch (err) {
    console.warn('[Desktop] Click-through unavailable:', err);
    return null;
  }
}

/** Fires when the global shortcut turns click-through off. Returns an unsubscribe. */
export async function onClickThroughChanged(handler: (enabled: boolean) => void): Promise<() => void> {
  if (!isTauri()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen<boolean>('click-through-changed', (event) => handler(Boolean(event.payload)));
  } catch {
    return () => {};
  }
}

/**
 * Exports `blob` through a save dialog opened by the desktop host (Rust), which
 * writes only to the path the user picks. Resolves the saved path, or null when
 * cancelled / unavailable.
 */
export async function saveBlobWithDialog(blob: Blob, defaultName: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return await invoke<string | null>('export_png', bytes, { headers: { name: defaultName } });
}
