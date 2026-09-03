import { useState, useRef, useCallback } from "react";
import type { CanvasNode, CanvasGroup } from "@reference-vault/shared";

export interface CanvasHistorySnapshot {
  nodes: CanvasNode[];
  groups?: CanvasGroup[];
  label?: string;
  timestamp: number;
}

const MAX_HISTORY_STEPS = 50;

export function useCanvasHistory(initialNodes: CanvasNode[] = [], initialGroups: CanvasGroup[] = []) {
  const [history, setHistory] = useState<CanvasHistorySnapshot[]>([
    {
      nodes: initialNodes,
      groups: initialGroups,
      timestamp: Date.now(),
    },
  ]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Ref to track latest stack synchronously
  const historyRef = useRef(history);
  historyRef.current = history;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;

  const pushSnapshot = useCallback(
    (nodes: CanvasNode[], groups: CanvasGroup[] = [], label?: string) => {
      const currentSnap = historyRef.current[currentIndexRef.current];
      // Avoid pushing duplicate identical states
      if (
        currentSnap &&
        JSON.stringify(currentSnap.nodes) === JSON.stringify(nodes) &&
        JSON.stringify(currentSnap.groups || []) === JSON.stringify(groups || [])
      ) {
        return;
      }

      const newHistory = historyRef.current.slice(0, currentIndexRef.current + 1);
      const newSnapshot: CanvasHistorySnapshot = {
        nodes,
        groups,
        label,
        timestamp: Date.now(),
      };

      if (newHistory.length >= MAX_HISTORY_STEPS) {
        newHistory.shift();
      }
      newHistory.push(newSnapshot);

      const nextIdx = newHistory.length - 1;
      setHistory(newHistory);
      setCurrentIndex(nextIdx);
      historyRef.current = newHistory;
      currentIndexRef.current = nextIdx;
    },
    []
  );

  const undo = useCallback((): CanvasHistorySnapshot | null => {
    if (currentIndexRef.current > 0) {
      const targetIdx = currentIndexRef.current - 1;
      setCurrentIndex(targetIdx);
      currentIndexRef.current = targetIdx;
      return historyRef.current[targetIdx] || null;
    }
    return null;
  }, []);

  const redo = useCallback((): CanvasHistorySnapshot | null => {
    if (currentIndexRef.current < historyRef.current.length - 1) {
      const targetIdx = currentIndexRef.current + 1;
      setCurrentIndex(targetIdx);
      currentIndexRef.current = targetIdx;
      return historyRef.current[targetIdx] || null;
    }
    return null;
  }, []);

  const resetHistory = useCallback((nodes: CanvasNode[], groups: CanvasGroup[] = []) => {
    const initial: CanvasHistorySnapshot = {
      nodes,
      groups,
      timestamp: Date.now(),
    };
    setHistory([initial]);
    setCurrentIndex(0);
    historyRef.current = [initial];
    currentIndexRef.current = 0;
  }, []);

  return {
    canUndo: currentIndex > 0,
    canRedo: currentIndex < history.length - 1,
    undo,
    redo,
    pushSnapshot,
    resetHistory,
    currentSnapshot: history[currentIndex],
  };
}
