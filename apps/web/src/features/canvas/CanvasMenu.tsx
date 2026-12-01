import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronRight } from "lucide-react";
import { useEscapeLayer } from "./useEscapeLayer";

/**
 * Shared menu primitives for the canvas chrome (header menus, selection toolbar
 * overflow, context menu). Square, token-driven styling; arrow-key navigation;
 * Escape handled through the canvas Escape stack.
 */

const ITEM_SELECTOR =
  '[role="menuitem"]:not([aria-disabled="true"]),[role="menuitemcheckbox"]:not([aria-disabled="true"]),[role="menuitemradio"]:not([aria-disabled="true"])';

/** Items of `container` that belong to it directly (not to a nested submenu). */
function ownItems(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter(
    (el) => el.closest('[role="menu"]') === container
  );
}

export function focusFirstItem(container: HTMLElement | null) {
  if (!container) return;
  ownItems(container)[0]?.focus();
}

/**
 * Arrow/Home/End roving focus for a `role="menu"` element. Returns true when the
 * key was handled. Prevents default so canvas shortcuts (e.g. arrow nudge) don't fire.
 */
export function handleMenuNavKey(e: React.KeyboardEvent, container: HTMLElement | null): boolean {
  if (!container) return false;
  const items = ownItems(container);
  if (items.length === 0) return false;
  const idx = items.indexOf(document.activeElement as HTMLElement);
  let next: HTMLElement | undefined;
  switch (e.key) {
    case "ArrowDown":
      next = items[(idx + 1 + items.length) % items.length];
      break;
    case "ArrowUp":
      next = items[(idx - 1 + items.length) % items.length];
      break;
    case "Home":
      next = items[0];
      break;
    case "End":
      next = items[items.length - 1];
      break;
    default:
      return false;
  }
  e.preventDefault();
  e.stopPropagation();
  next?.focus();
  return true;
}

// ── Items ───────────────────────────────────────────────────────────────────

export interface MenuItemProps {
  icon?: ReactNode;
  label: ReactNode;
  shortcut?: string;
  onSelect?: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Renders as a checkbox item with a check mark when true. */
  checked?: boolean;
  /** Radio-style selection (e.g. canvas surface tone). */
  radio?: boolean;
  /** Item opens a submenu (shows a chevron). */
  hasSubmenu?: boolean;
  submenuOpen?: boolean;
  title?: string;
  onMouseEnter?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}

export const MenuItem = forwardRef<HTMLButtonElement, MenuItemProps>(function MenuItem(
  {
    icon,
    label,
    shortcut,
    onSelect,
    disabled,
    danger,
    checked,
    radio,
    hasSubmenu,
    submenuOpen,
    title,
    onMouseEnter,
    onKeyDown,
  },
  ref
) {
  const role = checked !== undefined ? (radio ? "menuitemradio" : "menuitemcheckbox") : "menuitem";
  return (
    <button
      ref={ref}
      type="button"
      role={role}
      aria-checked={checked !== undefined ? checked : undefined}
      aria-disabled={disabled || undefined}
      aria-haspopup={hasSubmenu ? "menu" : undefined}
      aria-expanded={hasSubmenu ? Boolean(submenuOpen) : undefined}
      tabIndex={-1}
      title={title}
      className={`rv-cmenu-item ${danger ? "rv-cmenu-item-danger" : ""} ${
        submenuOpen ? "rv-cmenu-item-open" : ""
      }`}
      onClick={() => {
        if (disabled) return;
        onSelect?.();
      }}
      onMouseEnter={(e) => {
        if (!disabled) e.currentTarget.focus({ preventScroll: true });
        onMouseEnter?.();
      }}
      onKeyDown={onKeyDown}
    >
      <span className="rv-cmenu-item-icon" aria-hidden="true">
        {checked !== undefined ? (checked ? <Check size={13} /> : null) : icon}
      </span>
      <span className="rv-cmenu-item-label">{label}</span>
      {shortcut && <kbd className="rv-cmenu-item-shortcut">{shortcut}</kbd>}
      {hasSubmenu && <ChevronRight size={12} className="rv-cmenu-item-chevron" aria-hidden="true" />}
    </button>
  );
});

export function MenuSeparator() {
  return <div className="rv-cmenu-sep" role="separator" />;
}

export function MenuLabel({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="rv-cmenu-label" role="presentation">
      <span>{children}</span>
      {aside && <span className="rv-cmenu-label-aside">{aside}</span>}
    </div>
  );
}

// ── Dropdown (trigger + panel) ────────────────────────────────────────────

export interface CanvasDropdownProps {
  /** Renders the trigger; spread `triggerProps` onto a <button>. */
  trigger: (state: {
    open: boolean;
    triggerProps: {
      ref: React.Ref<HTMLButtonElement>;
      onClick: () => void;
      onKeyDown: (e: React.KeyboardEvent) => void;
      "aria-haspopup": "menu";
      "aria-expanded": boolean;
    };
  }) => ReactNode;
  /** Menu body; call `close()` after an action. */
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  /** Open upward instead of downward. */
  direction?: "down" | "up";
  width?: number;
  label: string;
  className?: string;
  /** Don't steal focus into the panel on open (e.g. panels with a search box). */
  manageFocus?: boolean;
}

export function CanvasDropdown({
  trigger,
  children,
  align = "start",
  direction = "down",
  width = 224,
  label,
  className = "",
  manageFocus = true,
}: CanvasDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openedByKeyboardRef = useRef(false);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEscapeLayer(open, () => close(true));

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    // Capture phase: canvas chrome stops pointerdown propagation, so a bubbling
    // listener would miss clicks on sibling controls (e.g. another header menu).
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  useLayoutEffect(() => {
    if (open && manageFocus && openedByKeyboardRef.current) {
      focusFirstItem(panelRef.current);
    }
  }, [open, manageFocus]);

  return (
    <div className={`rv-cmenu-anchor ${className}`} ref={rootRef}>
      {trigger({
        open,
        triggerProps: {
          ref: triggerRef,
          onClick: () => {
            openedByKeyboardRef.current = false;
            setOpen((p) => !p);
          },
          onKeyDown: (e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              e.stopPropagation();
              openedByKeyboardRef.current = true;
              if (open) focusFirstItem(panelRef.current);
              else setOpen(true);
            }
          },
          "aria-haspopup": "menu",
          "aria-expanded": open,
        },
      })}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            role="menu"
            aria-label={label}
            className={`rv-cmenu rv-cmenu-dropdown rv-cmenu-${direction} rv-cmenu-align-${align}`}
            style={{ width }}
            initial={{ opacity: 0, y: direction === "down" ? -4 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: direction === "down" ? -4 : 4 }}
            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
            onKeyDown={(e) => handleMenuNavKey(e, panelRef.current)}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {children(() => close(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
