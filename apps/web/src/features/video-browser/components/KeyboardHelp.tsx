import React from 'react';
import { Dialog } from '../../../components/ui/Dialog';
import { Keyboard } from 'lucide-react';

interface KeyboardHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KeyboardHelp({ isOpen, onClose }: KeyboardHelpProps) {
  const shortcuts = [
    { key: 'Space', description: 'Play / Pause video' },
    { key: '← / →', description: 'Skip 10 seconds backward / forward' },
    { key: ', / .', description: 'Step 1 frame backward / forward (0.04s)' },
    { key: 'M', description: 'Add clip segment marker at current time' },
    { key: 'I', description: 'Set segment start (In) point' },
    { key: 'O', description: 'Set segment end (Out) point' },
  ];

  return (
    <Dialog open={isOpen} onClose={onClose} title="Keyboard Shortcuts" maxWidth="520px">
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-sm mb-2">
          <Keyboard className="h-4 w-4 text-[var(--color-accent)]" />
          <span>Quick controls for scrubbing and clipping video reference:</span>
        </div>

        <div className="grid gap-2">
          {shortcuts.map((sc) => (
            <div
              key={sc.key}
              className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)]"
            >
              <span className="text-sm text-[var(--color-text-primary)] font-medium">
                {sc.description}
              </span>
              <kbd className="px-2 py-1 font-mono text-xs font-semibold rounded bg-[var(--surface-4)] text-[var(--color-accent)] border border-[var(--border-default)] shadow-sm">
                {sc.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
