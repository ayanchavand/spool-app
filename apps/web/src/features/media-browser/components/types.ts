import type { ScannedMediaItem } from "@reference-vault/shared";

export interface TagNode {
  name: string;
  fullPath: string;
  count: number;
  children: TagNode[];
}

export interface MediaCardProps {
  item: ScannedMediaItem;
  rootPath: string;
  exitDirection: "up" | "down" | null;
  onAnimationEnd: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  index: number;
  onNext: () => void;
  onPrev: () => void;
  onDelete: () => void;
  onToggleFilter: () => void;
  onCategorize: () => void;
  onEditTags?: () => void;
}
