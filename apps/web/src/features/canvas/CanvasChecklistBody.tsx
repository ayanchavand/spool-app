import { useEffect, useRef, useState } from "react";
import { Check, ListChecks, Plus, X } from "lucide-react";
import type { CanvasChecklistItem, CanvasNode } from "@reference-vault/shared";

export const CHECKLIST_DEFAULT_FONT = 15;

const newItemId = () => `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Height the checklist needs to show every row without scrolling (world px). */
export function checklistContentHeight(itemCount: number, fontSize = CHECKLIST_DEFAULT_FONT): number {
  const header = Math.round(fontSize * 1.3) + 30;
  const row = Math.round(fontSize * 1.45) + 10;
  const footer = 34;
  return header + Math.max(1, itemCount) * row + footer + 8;
}

/** A fresh checklist node centred on (x, y). */
export function createChecklistNode(x: number, y: number, zIndex: number): CanvasNode {
  const items: CanvasChecklistItem[] = [{ id: newItemId(), text: "", done: false }];
  const height = checklistContentHeight(items.length);
  const width = 280;
  return {
    id: `checklist-${Date.now()}`,
    type: "checklist",
    text: "Checklist",
    items,
    x: Math.round(x - width / 2),
    y: Math.round(y - height / 2),
    width,
    height,
    fontSize: CHECKLIST_DEFAULT_FONT,
    zIndex,
    color: "var(--accent)",
  };
}

type Editing = { kind: "title" } | { kind: "item"; id: string } | null;

export interface CanvasChecklistBodyProps {
  node: CanvasNode;
  /** Edits disabled (view-only lock or locked node). */
  readOnly: boolean;
  onUpdate: (next: CanvasNode) => void;
}

/**
 * Checklist node: a title, progress readout and tickable rows. Ticking is one
 * click; double-click a row (or the title) to edit it. While editing, Enter adds
 * a row below, Backspace on an empty row removes it, ↑/↓ move between rows.
 */
export function CanvasChecklistBody({ node, readOnly, onUpdate }: CanvasChecklistBodyProps) {
  const items = node.items || [];
  const fontSize = node.fontSize || CHECKLIST_DEFAULT_FONT;
  const accent = node.color || "var(--accent)";
  const doneCount = items.filter((i) => i.done).length;

  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // Set when a key handler already committed, so the following blur doesn't commit again.
  const skipBlurRef = useRef(false);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      const len = inputRef.current?.value.length ?? 0;
      inputRef.current?.setSelectionRange(len, len);
    }
  }, [editing]);

  // Leaving edit mode if the node becomes read-only mid-edit.
  useEffect(() => {
    if (readOnly) setEditing(null);
  }, [readOnly]);

  /** Push new items/title; grow the node so new rows never get clipped. */
  const commit = (nextItems: CanvasChecklistItem[], nextTitle = node.text) => {
    const needed = checklistContentHeight(nextItems.length, fontSize);
    onUpdate({
      ...node,
      text: nextTitle,
      items: nextItems,
      height: Math.max(node.height, needed),
    });
  };

  const startEdit = (target: Exclude<Editing, null>) => {
    if (readOnly) return;
    skipBlurRef.current = false;
    setDraft(target.kind === "title" ? node.text || "" : items.find((i) => i.id === target.id)?.text || "");
    setEditing(target);
  };

  /** Items with the in-progress draft applied (no-op when not editing a row). */
  const withDraft = (): CanvasChecklistItem[] =>
    editing?.kind === "item" ? items.map((i) => (i.id === editing.id ? { ...i, text: draft } : i)) : items;

  const finishEdit = () => {
    if (!editing) return;
    if (editing.kind === "title") {
      const title = draft.trim() || "Checklist";
      if (title !== node.text) commit(items, title);
    } else {
      const current = items.find((i) => i.id === editing.id);
      if (current && current.text !== draft) commit(withDraft());
    }
    setEditing(null);
  };

  const toggle = (id: string) => {
    if (readOnly) return;
    commit(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
  };

  const removeItem = (id: string) => {
    if (readOnly) return;
    commit(items.filter((i) => i.id !== id));
  };

  const addItemAfter = (afterId: string | null) => {
    if (readOnly) return;
    const base = withDraft();
    const fresh: CanvasChecklistItem = { id: newItemId(), text: "", done: false };
    const idx = afterId ? base.findIndex((i) => i.id === afterId) : -1;
    const next = idx >= 0 ? [...base.slice(0, idx + 1), fresh, ...base.slice(idx + 1)] : [...base, fresh];
    commit(next);
    skipBlurRef.current = false;
    setDraft("");
    setEditing({ kind: "item", id: fresh.id });
  };

  const moveEdit = (id: string, delta: -1 | 1, dropCurrent = false) => {
    const base = withDraft();
    const idx = base.findIndex((i) => i.id === id);
    const target = base[idx + delta];
    const next = dropCurrent ? base.filter((i) => i.id !== id) : base;
    const changed = dropCurrent || base[idx]?.text !== items[idx]?.text;
    if (changed) commit(next);
    if (!target) {
      setEditing(null);
      return;
    }
    skipBlurRef.current = false;
    setDraft(target.text);
    setEditing({ kind: "item", id: target.id });
  };

  const onItemKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurRef.current = true;
      addItemAfter(id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipBlurRef.current = true;
      finishEdit();
    } else if (e.key === "Backspace" && draft === "" && items.length > 1) {
      e.preventDefault();
      skipBlurRef.current = true;
      const idx = items.findIndex((i) => i.id === id);
      moveEdit(id, idx > 0 ? -1 : 1, true);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      skipBlurRef.current = true;
      moveEdit(id, e.key === "ArrowUp" ? -1 : 1);
    }
  };

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const textStyle: React.CSSProperties = {
    fontSize,
    fontWeight: node.bold ? 700 : undefined,
    fontStyle: node.italic ? "italic" : undefined,
  };

  return (
    <div
      className="rv-canvas-checklist"
      style={{
        border: `1px solid color-mix(in srgb, ${accent} 30%, var(--border-default))`,
        borderTop: `2px solid ${accent}`,
      }}
    >
      <div className="rv-checklist-header">
        <ListChecks size={Math.round(fontSize * 0.95)} style={{ color: accent }} className="shrink-0" />
        {editing?.kind === "title" ? (
          <input
            ref={inputRef}
            className="rv-checklist-input rv-checklist-title"
            style={{ fontSize: Math.round(fontSize * 1.05) }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPointerDown={stop}
            onDoubleClick={stop}
            onBlur={() => {
              if (skipBlurRef.current) return;
              finishEdit();
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                skipBlurRef.current = true;
                finishEdit();
              }
            }}
          />
        ) : (
          <span
            className="rv-checklist-title"
            style={{ fontSize: Math.round(fontSize * 1.05) }}
            title={readOnly ? undefined : "Double-click to rename"}
            onDoubleClick={(e) => {
              e.stopPropagation();
              startEdit({ kind: "title" });
            }}
          >
            {node.text || "Checklist"}
          </span>
        )}
        <span className="rv-checklist-progress font-mono" title={`${doneCount} of ${items.length} done`}>
          {doneCount}/{items.length}
        </span>
      </div>
      <div className="rv-checklist-bar" aria-hidden>
        <div
          className="rv-checklist-bar-fill"
          style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%`, background: accent }}
        />
      </div>

      <ul className="rv-checklist-list" role="list">
        {items.map((item) => {
          const isEditing = editing?.kind === "item" && editing.id === item.id;
          return (
            <li key={item.id} className={`rv-checklist-row ${item.done ? "rv-checklist-row-done" : ""}`}>
              <button
                type="button"
                role="checkbox"
                aria-checked={item.done}
                aria-label={item.text || "Untitled item"}
                className="rv-checklist-box"
                style={item.done ? { background: accent, borderColor: accent } : undefined}
                disabled={readOnly}
                onPointerDown={stop}
                onDoubleClick={stop}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(item.id);
                }}
              >
                {item.done && <Check size={Math.max(10, Math.round(fontSize * 0.75))} strokeWidth={3} />}
              </button>
              {isEditing ? (
                <input
                  ref={inputRef}
                  className="rv-checklist-input"
                  style={textStyle}
                  value={draft}
                  placeholder="New item"
                  onChange={(e) => setDraft(e.target.value)}
                  onPointerDown={stop}
                  onDoubleClick={stop}
                  onBlur={() => {
                    if (skipBlurRef.current) return;
                    finishEdit();
                  }}
                  onKeyDown={(e) => onItemKeyDown(e, item.id)}
                />
              ) : (
                <span
                  className="rv-checklist-text"
                  style={textStyle}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startEdit({ kind: "item", id: item.id });
                  }}
                >
                  {item.text || <span className="rv-checklist-placeholder">{readOnly ? "Empty item" : "Double-click to write…"}</span>}
                </span>
              )}
              {!readOnly && !isEditing && (
                <button
                  type="button"
                  className="rv-checklist-remove"
                  aria-label="Remove item"
                  title="Remove item"
                  onPointerDown={stop}
                  onDoubleClick={stop}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeItem(item.id);
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {!readOnly && (
        <button
          type="button"
          className="rv-checklist-add"
          onPointerDown={stop}
          onDoubleClick={stop}
          onClick={(e) => {
            e.stopPropagation();
            addItemAfter(editing?.kind === "item" ? editing.id : null);
          }}
        >
          <Plus size={12} />
          <span>Add item</span>
        </button>
      )}
    </div>
  );
}
