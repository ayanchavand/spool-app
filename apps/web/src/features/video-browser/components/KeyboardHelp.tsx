import React from 'react';
import { Dialog } from '../../../components/ui/Dialog';
import { Keyboard } from 'lucide-react';

interface KeyboardHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KeyboardHelp({ isOpen, onClose }: KeyboardHelpProps) {
  const playerShortcuts = [
    { key: 'Space', description: 'Play / Pause video' },
    { key: 'J / K / L', description: 'Shuttle controls (Reverse / Pause / Forward rate)' },
    { key: '← / →', description: 'Skip 10 seconds backward / forward' },
    { key: ', / .', description: 'Step 1 frame backward / forward' },
    { key: 'Shift + , / .', description: 'Jump 5 frames backward / forward' },
    { key: 'C', description: 'Capture frame snapshot' },
    { key: 'G', description: 'Create GIF from current time' },
    { key: 'P', description: 'Toggle Picture-in-Picture mode' },
    { key: 'F', description: 'Toggle Fullscreen mode' },
    { key: 'M', description: 'Add clip segment marker at current time' },
    { key: 'I / O', description: 'Set segment In / Out points' },
  ];

  const globalShortcuts = [
    { key: '⌘K / Ctrl+K', description: 'Open Command Palette' },
    { key: '⌘F / Ctrl+F', description: 'Toggle App Fullscreen (Web & Desktop)' },
    { key: 'F11', description: 'Toggle Fullscreen mode' },
    { key: '/', description: 'Focus search input in Library' },
    { key: '← → ↑ ↓', description: 'Navigate video grid' },
    { key: 'Enter', description: 'Open focused video detail' },
    { key: 'Esc', description: 'Close modals / clear search' },
  ];

  return (
    <Dialog open={isOpen} onClose={onClose} title="Keyboard Shortcuts" maxWidth="560px">
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-sm mb-2">
          <Keyboard className="h-4 w-4 text-[var(--color-accent)]" />
          <span>Quick controls for scrubbing, navigation, and workspace search:</span>
        </div>

        <div>
          <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--color-accent)] mb-2">
            Video Player & Clipping
          </h4>
          <div className="grid gap-2">
            {playerShortcuts.map((sc) => (
              <div
                key={sc.key}
                className="flex items-center justify-between p-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)]"
              >
                <span className="text-sm text-[var(--color-text-primary)] font-medium">
                  {sc.description}
                </span>
                <kbd className="px-2 py-0.5 font-mono text-xs font-semibold rounded bg-[var(--surface-4)] text-[var(--color-accent)] border border-[var(--border-default)] shadow-sm">
                  {sc.key}
                </kbd>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--color-accent)] mb-2">
            Global & Navigation
          </h4>
          <div className="grid gap-2">
            {globalShortcuts.map((sc) => (
              <div
                key={sc.key}
                className="flex items-center justify-between p-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)]"
              >
                <span className="text-sm text-[var(--color-text-primary)] font-medium">
                  {sc.description}
                </span>
                <kbd className="px-2 py-0.5 font-mono text-xs font-semibold rounded bg-[var(--surface-4)] text-[var(--color-accent)] border border-[var(--border-default)] shadow-sm">
                  {sc.key}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
