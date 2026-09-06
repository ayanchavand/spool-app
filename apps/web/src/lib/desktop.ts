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
