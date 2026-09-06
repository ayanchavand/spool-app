/**
 * Global Window CustomEvent Bus Contracts.
 *
 * This module defines and documents the decoupled custom events dispatched on `window`
 * to synchronize cross-feature and cross-tab state without direct component coupling.
 */

import type { FeatureId } from "./featuresContext";

export interface VaultEventMap {
  /**
   * Dispatched when media files are moved, renamed, or deleted in the Media Organizer.
   * Listeners: PureRefCanvas (updates node filepaths), ClipFeed (re-scans media pool).
   */
  "rv-media-moved": CustomEvent<void>;

  /**
   * Dispatched when the AI Media Sorter completes sorting files into anatomical aspect buckets.
   * Listeners: FolderTree, MediaOrganizer (re-fetches folder counts and item listings).
   */
  "rv-media-sorted": CustomEvent<void>;

  /**
   * Dispatched when video poster thumbnails are regenerated server-side.
   * Listeners: VideoDetail, Uselazythumbnail (invalidates client-side CacheStorage entries).
   */
  "rv-thumbnails-regenerated": CustomEvent<void>;

  /**
   * Dispatched when a top-level application feature (censoring, gesture, blender, pinterest) is toggled.
   * Listeners: Sidebar, Settings, FeaturesContext subscribers.
   */
  "rv-feature-change": CustomEvent<{ id: FeatureId; enabled: boolean }>;

  /**
   * Dispatched when the global focus blur / privacy mode is toggled on or off.
   * Listeners: App root container, DisplaySettingsTab.
   */
  "focus-blur-changed": CustomEvent<boolean>;
}

/**
 * Dispatches a typed vault CustomEvent onto the global window object.
 */
export function dispatchVaultEvent<K extends keyof VaultEventMap>(
  type: K,
  ...args: VaultEventMap[K] extends CustomEvent<void> ? [] : [detail: VaultEventMap[K]["detail"]]
): void {
  const detail = args[0];
  window.dispatchEvent(new CustomEvent(type, { detail }));
}
