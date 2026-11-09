import React from "react";
import { Dialog } from "../../components/ui";
import { PinterestImportTab } from "./PinterestImportTab";

export interface PinterestImportModalProps {
  open: boolean;
  onClose: () => void;
  rootPath: string;
  initialUrl?: string;
  onSuccess?: () => void;
}

export function PinterestImportModal({
  open,
  onClose,
  rootPath,
  onSuccess,
}: PinterestImportModalProps) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="680px">
      <div className="p-4">
        <PinterestImportTab
          rootPath={rootPath}
          onImportSuccess={() => {
            onSuccess?.();
            onClose();
          }}
          onCancel={onClose}
        />
      </div>
    </Dialog>
  );
}
