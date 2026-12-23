import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileText,
  RotateCcw,
  Trash2,
  Lock,
  Unlock,
  ArrowUpToLine,
  ArrowDownToLine,
  Palette,
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Eclipse,
  Crop,
  RotateCw,
  LayoutGrid,
  Pipette,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignJustify,
  Maximize2,
  Layers,
  Shapes,
  Sliders,
  Eraser,
  FolderTree,
  FolderOpen,
  Link2,
  ListChecks,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import type { AlignmentType, DistributionType, NormalizeDimensionType } from "./canvasLayout";
import { shortcutLabel, type CanvasCommandId } from "./canvasCommands";
import { useEscapeLayer } from "./useEscapeLayer";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  focusFirstItem,
  handleMenuNavKey,
} from "./CanvasMenu";

export interface ContextMenuPosition {
  x: number; // Screen X
  y: number; // Screen Y
  canvasX: number; // World Canvas X
  canvasY: number; // World Canvas Y
}

export interface CanvasContextMenuProps {
  position: ContextMenuPosition | null;
  targetNode: CanvasNode | null;
  selectedCount?: number;
  onClose: () => void;
  onAddTextNode: (canvasX: number, canvasY: number) => void;
  onAddChecklist: (canvasX: number, canvasY: number) => void;
  onResetView: () => void;
  onClearBoard: () => void;
  /** @deprecated Board deletion lives in the board menu; kept for API compatibility. */
  onDeleteBoard?: () => void;
  onDeleteNode: (nodeId: string) => void;
  onToggleLockNode: (nodeId: string) => void;
  onBringToFront: (nodeId: string) => void;
  onSendToBack: (nodeId: string) => void;
  onChangeColor: (nodeId: string, color: string) => void;
  onSendToBlender?: (node: CanvasNode) => void;
  onGroupSelection?: () => void;
  onUngroupSelection?: () => void;
  onFlipHorizontal?: (nodeId: string) => void;
  onFlipVertical?: (nodeId: string) => void;
  onToggleGrayscale?: (nodeId: string) => void;
  onToggleHighContrast?: (nodeId: string) => void;
  onToggleInvert?: (nodeId: string) => void;
  onResetAdjustments?: (nodeId: string) => void;
  onStartCrop?: (nodeId: string) => void;
  onRotateClockwise?: (nodeId: string) => void;
  onRotateCounterClockwise?: (nodeId: string) => void;
  onAutoPack?: () => void;
  onAlign?: (alignment: AlignmentType) => void;
  onDistribute?: (direction: DistributionType) => void;
  onNormalize?: (mode: NormalizeDimensionType) => void;
  onExtractPalette?: (node: CanvasNode) => void;
  onToggleEyedropper?: () => void;
  /** View-only lock: edit actions are hidden. */
  viewOnly?: boolean;
  // Library connection (media nodes)
  onOpenLightbox?: (node: CanvasNode) => void;
  onRevealInOrganizer?: (node: CanvasNode) => void;
  /** Desktop only. */
  onShowInFileManager?: (node: CanvasNode) => void;
  onRelink?: (node: CanvasNode) => void;
}

const COLOR_OPTIONS = [
  { name: "Amber", hex: "#fbbf24" },
  { name: "Emerald", hex: "#34d399" },
  { name: "Cyan", hex: "#38bdf8" },
  { name: "Slate Teal", hex: "#7fb0bf" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Slate Dark", hex: "#334155" },
];

const VIEWPORT_MARGIN = 8;

type SubmenuId = "arrange" | "transform" | "checks";

export function CanvasContextMenu(props: CanvasContextMenuProps) {
  const { position, targetNode, selectedCount = 0, onClose } = props;
  const menuRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<{ left: number; top: number } | null>(null);
  const [openSub, setOpenSub] = useState<SubmenuId | null>(null);

  // Close on outside pointer-down.
  useEffect(() => {
    if (!position) return;
    function handlePointerDownOutside(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    }
    window.addEventListener("pointerdown", handlePointerDownOutside, true);
    return () => window.removeEventListener("pointerdown", handlePointerDownOutside, true);
  }, [position, onClose]);

  // Escape: open submenu first, then the menu.
  useEscapeLayer(Boolean(position), onClose);
  useEscapeLayer(Boolean(position) && openSub !== null, () => setOpenSub(null));

  // Measure and clamp into the window; reset on every reopen.
  useLayoutEffect(() => {
    setOpenSub(null);
    if (!position) {
      setPlaced(null);
      return;
    }
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 240;
    const h = el?.offsetHeight ?? 320;
    setPlaced({
      left: Math.max(VIEWPORT_MARGIN, Math.min(position.x, window.innerWidth - w - VIEWPORT_MARGIN)),
      top: Math.max(VIEWPORT_MARGIN, Math.min(position.y, window.innerHeight - h - VIEWPORT_MARGIN)),
    });
    el?.focus({ preventScroll: true });
  }, [position]);

  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return createPortal(
    <AnimatePresence>
      {position && (
        <motion.div
          ref={menuRef}
          role="menu"
          aria-label={targetNode ? "Item actions" : "Canvas actions"}
          tabIndex={-1}
          className="rv-cmenu rv-cmenu-context"
          style={{
            position: "fixed",
            left: placed?.left ?? position.x,
            top: placed?.top ?? position.y,
            visibility: placed ? "visible" : "hidden",
            zIndex: 99999,
          }}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => handleMenuNavKey(e, menuRef.current)}
        >
          {targetNode ? (
            <NodeMenu
              {...props}
              targetNode={targetNode}
              selectedCount={selectedCount}
              openSub={openSub}
              setOpenSub={setOpenSub}
              act={act}
            />
          ) : (
            <CanvasMenuItems {...props} position={position} act={act} closeSub={() => setOpenSub(null)} />
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ── Node menu ──────────────────────────────────────────────────────────────

function NodeMenu({
  targetNode,
  selectedCount,
  openSub,
  setOpenSub,
  act,
  onDeleteNode,
  onToggleLockNode,
  onBringToFront,
  onSendToBack,
  onChangeColor,
  onSendToBlender,
  onGroupSelection,
  onUngroupSelection,
  onFlipHorizontal,
  onFlipVertical,
  onToggleGrayscale,
  onToggleHighContrast,
  onToggleInvert,
  onResetAdjustments,
  onStartCrop,
  onRotateClockwise,
  onRotateCounterClockwise,
  onAutoPack,
  onAlign,
  onDistribute,
  onNormalize,
  onExtractPalette,
  onOpenLightbox,
  onRevealInOrganizer,
  onShowInFileManager,
  onRelink,
  ...props
}: CanvasContextMenuProps & {
  targetNode: CanvasNode;
  selectedCount: number;
  openSub: SubmenuId | null;
  setOpenSub: (id: SubmenuId | null) => void;
  act: (fn: () => void) => () => void;
}) {
  const isMedia = targetNode.type === "image" || targetNode.type === "video";
  const multi = selectedCount > 1;
  const hasAdjustments = Boolean(
    targetNode.flipH ||
      targetNode.flipV ||
      targetNode.grayscale ||
      targetNode.invert ||
      (targetNode.rotation && targetNode.rotation !== 0) ||
      targetNode.crop ||
      (targetNode.contrast && targetNode.contrast !== 100)
  );
  const sc = (id: CanvasCommandId) => shortcutLabel(id) || undefined;
  const closeSub = () => setOpenSub(null);
  const id = targetNode.id;

  const viewOnly = Boolean(props.viewOnly);
  const title = multi
    ? `${selectedCount} items selected`
    : targetNode.type === "text"
      ? "Note"
      : targetNode.type === "checklist"
        ? "Checklist"
      : targetNode.type === "video"
        ? "Video"
        : "Image";

  const hasFile = isMedia && !multi && Boolean(targetNode.relativePath) && !targetNode.loading;
  const libraryItems = hasFile ? (
    <>
      {onOpenLightbox && (
        <MenuItem
          icon={<Maximize2 size={13} />}
          label="Open in Lightbox"
          onMouseEnter={closeSub}
          onSelect={act(() => onOpenLightbox(targetNode))}
        />
      )}
      {onRevealInOrganizer && (
        <MenuItem
          icon={<FolderTree size={13} />}
          label="Reveal in Media Organizer"
          onMouseEnter={closeSub}
          onSelect={act(() => onRevealInOrganizer(targetNode))}
        />
      )}
      {onShowInFileManager && (
        <MenuItem
          icon={<FolderOpen size={13} />}
          label="Show in File Manager"
          onMouseEnter={closeSub}
          onSelect={act(() => onShowInFileManager(targetNode))}
        />
      )}
    </>
  ) : null;

  if (viewOnly) {
    return (
      <>
        <MenuLabel>{title}</MenuLabel>
        {libraryItems}
        <div className="rv-cmenu-hint" role="presentation">
          <span>View-only lock is on. Press {shortcutLabel("toggleViewOnly") || "the lock button"} to edit.</span>
        </div>
      </>
    );
  }

  return (
    <>
      <MenuLabel>{title}</MenuLabel>

      {isMedia && onStartCrop && !multi && (
        <MenuItem
          icon={<Crop size={13} />}
          label="Crop"
          shortcut={sc("toggleCrop")}
          onMouseEnter={closeSub}
          onSelect={act(() => onStartCrop(id))}
        />
      )}
      {libraryItems}
      {hasFile && onRelink && (
        <MenuItem
          icon={<Link2 size={13} />}
          label="Relink…"
          onMouseEnter={closeSub}
          onSelect={act(() => onRelink(targetNode))}
        />
      )}
      {isMedia && !multi && onExtractPalette && (
        <MenuItem
          icon={<Palette size={13} />}
          label="Extract Palette"
          shortcut={sc("extractPalette")}
          onMouseEnter={closeSub}
          onSelect={act(() => onExtractPalette(targetNode))}
        />
      )}
      {isMedia && !multi && onSendToBlender && targetNode.relativePath && (
        <MenuItem
          icon={<BlenderIcon size={13} />}
          label="Send to Blender"
          onMouseEnter={closeSub}
          onSelect={act(() => onSendToBlender(targetNode))}
        />
      )}

      <Submenu
        id="arrange"
        icon={<Layers size={13} />}
        label="Arrange"
        openSub={openSub}
        setOpenSub={setOpenSub}
      >
        <MenuItem
          icon={<ArrowUpToLine size={13} />}
          label="Bring to Front"
          shortcut={sc("bringToFront")}
          onSelect={act(() => onBringToFront(id))}
        />
        <MenuItem
          icon={<ArrowDownToLine size={13} />}
          label="Send to Back"
          shortcut={sc("sendToBack")}
          onSelect={act(() => onSendToBack(id))}
        />
        {multi && onAlign && (
          <>
            <MenuSeparator />
            <MenuLabel>Align</MenuLabel>
            <MenuItem icon={<AlignStartVertical size={13} />} label="Left Edges" onSelect={act(() => onAlign("left"))} />
            <MenuItem icon={<AlignCenterVertical size={13} />} label="Horizontal Centers" onSelect={act(() => onAlign("centerX"))} />
            <MenuItem icon={<AlignEndVertical size={13} />} label="Right Edges" onSelect={act(() => onAlign("right"))} />
            <MenuItem icon={<AlignStartHorizontal size={13} />} label="Top Edges" onSelect={act(() => onAlign("top"))} />
            <MenuItem icon={<AlignCenterHorizontal size={13} />} label="Vertical Centers" onSelect={act(() => onAlign("centerY"))} />
            <MenuItem icon={<AlignEndHorizontal size={13} />} label="Bottom Edges" onSelect={act(() => onAlign("bottom"))} />
          </>
        )}
        {multi && (onDistribute || onNormalize || onAutoPack) && (
          <>
            <MenuSeparator />
            <MenuLabel>Layout</MenuLabel>
            {onDistribute && (
              <>
                <MenuItem
                  icon={<AlignJustify size={13} className="rotate-90" />}
                  label="Distribute Horizontally"
                  shortcut={sc("distributeH")}
                  disabled={selectedCount < 3}
                  title={selectedCount < 3 ? "Needs 3 or more items" : undefined}
                  onSelect={act(() => onDistribute("horizontal"))}
                />
                <MenuItem
                  icon={<AlignJustify size={13} />}
                  label="Distribute Vertically"
                  shortcut={sc("distributeV")}
                  disabled={selectedCount < 3}
                  title={selectedCount < 3 ? "Needs 3 or more items" : undefined}
                  onSelect={act(() => onDistribute("vertical"))}
                />
              </>
            )}
            {onNormalize && (
              <>
                <MenuItem icon={<Maximize2 size={13} />} label="Match Width" onSelect={act(() => onNormalize("matchWidth"))} />
                <MenuItem icon={<Maximize2 size={13} />} label="Match Height" onSelect={act(() => onNormalize("matchHeight"))} />
              </>
            )}
            {onAutoPack && (
              <MenuItem
                icon={<LayoutGrid size={13} />}
                label="Auto-Pack Selection"
                shortcut={sc("autoPack")}
                onSelect={act(onAutoPack)}
              />
            )}
          </>
        )}
      </Submenu>

      {isMedia && (
        <Submenu
          id="transform"
          icon={<RotateCw size={13} />}
          label="Transform"
          openSub={openSub}
          setOpenSub={setOpenSub}
        >
          <MenuItem
            icon={<RotateCw size={13} />}
            label="Rotate 90° Clockwise"
            shortcut={sc("rotateCW")}
            onSelect={act(() => onRotateClockwise?.(id))}
          />
          <MenuItem
            icon={<RotateCcw size={13} />}
            label="Rotate 90° Counter-CW"
            shortcut={sc("rotate90CCW")}
            onSelect={act(() => onRotateCounterClockwise?.(id))}
          />
          <MenuSeparator />
          <MenuItem
            icon={<FlipHorizontal size={13} />}
            label="Flip Horizontal"
            shortcut={sc("flipH")}
            onSelect={act(() => onFlipHorizontal?.(id))}
          />
          <MenuItem
            icon={<FlipVertical size={13} />}
            label="Flip Vertical"
            shortcut={sc("flipV")}
            onSelect={act(() => onFlipVertical?.(id))}
          />
        </Submenu>
      )}

      {isMedia && (
        <Submenu
          id="checks"
          icon={<Sliders size={13} />}
          label="Artist Checks"
          openSub={openSub}
          setOpenSub={setOpenSub}
        >
          <MenuItem
            label="Mirror (Flip Horizontal)"
            shortcut={sc("flipH")}
            checked={Boolean(targetNode.flipH)}
            onSelect={act(() => onFlipHorizontal?.(id))}
          />
          <MenuItem
            label="Grayscale"
            shortcut={sc("toggleGrayscale")}
            checked={Boolean(targetNode.grayscale)}
            onSelect={act(() => onToggleGrayscale?.(id))}
          />
          <MenuItem
            label="High Contrast"
            shortcut={sc("toggleHighContrast")}
            checked={(targetNode.contrast || 100) > 120}
            onSelect={act(() => onToggleHighContrast?.(id))}
          />
          <MenuItem
            label="Invert Colors"
            shortcut={sc("toggleInvert")}
            checked={Boolean(targetNode.invert)}
            onSelect={act(() => onToggleInvert?.(id))}
          />
          {hasAdjustments && onResetAdjustments && (
            <>
              <MenuSeparator />
              <MenuItem
                icon={<RotateCcw size={13} />}
                label="Reset All Adjustments"
                onSelect={act(() => onResetAdjustments(id))}
              />
            </>
          )}
        </Submenu>
      )}

      {(targetNode.type === "text" || targetNode.type === "checklist") && (
        <>
          <MenuSeparator />
          <MenuLabel>{targetNode.type === "checklist" ? "Checklist Color" : "Note Color"}</MenuLabel>
          <div className="rv-cmenu-swatches" role="group" aria-label="Note color">
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c.hex}
                type="button"
                role="menuitemradio"
                aria-checked={targetNode.color === c.hex}
                tabIndex={-1}
                className={`rv-cmenu-swatch ${targetNode.color === c.hex ? "rv-cmenu-swatch-active" : ""}`}
                title={c.name}
                aria-label={c.name}
                onMouseEnter={closeSub}
                onClick={act(() => onChangeColor(id, c.hex))}
              >
                <span style={{ backgroundColor: c.hex }} />
              </button>
            ))}
          </div>
        </>
      )}

      <MenuSeparator />
      <MenuItem
        icon={targetNode.locked ? <Unlock size={13} /> : <Lock size={13} />}
        label={targetNode.locked ? "Unlock Position" : "Lock Position"}
        shortcut={sc("toggleLock")}
        onMouseEnter={closeSub}
        onSelect={act(() => onToggleLockNode(id))}
      />
      {onGroupSelection && multi && (
        <MenuItem
          icon={<Shapes size={13} />}
          label="Group"
          shortcut={sc("group")}
          onMouseEnter={closeSub}
          onSelect={act(onGroupSelection)}
        />
      )}
      {onUngroupSelection && targetNode.groupId && (
        <MenuItem
          icon={<Shapes size={13} />}
          label="Ungroup"
          shortcut={sc("ungroup")}
          onMouseEnter={closeSub}
          onSelect={act(onUngroupSelection)}
        />
      )}
      <MenuSeparator />
      <MenuItem
        icon={<Trash2 size={13} />}
        label={multi ? `Delete ${selectedCount} Items` : "Delete"}
        shortcut={sc("delete")}
        danger
        onMouseEnter={closeSub}
        onSelect={act(() => onDeleteNode(id))}
      />
    </>
  );
}

// ── Empty-canvas menu ──────────────────────────────────────────────────────

function CanvasMenuItems({
  position,
  act,
  closeSub,
  onAddTextNode,
  onAddChecklist,
  onAutoPack,
  onToggleEyedropper,
  onResetView,
  onClearBoard,
  viewOnly,
}: CanvasContextMenuProps & {
  position: ContextMenuPosition;
  act: (fn: () => void) => () => void;
  closeSub: () => void;
}) {
  return (
    <>
      <MenuLabel>Canvas</MenuLabel>
      {!viewOnly && (
        <MenuItem
          icon={<FileText size={13} />}
          label="Add Text Note Here"
          shortcut={shortcutLabel("addNote") || undefined}
          onMouseEnter={closeSub}
          onSelect={act(() => onAddTextNode(position.canvasX, position.canvasY))}
        />
      )}
      {!viewOnly && (
        <MenuItem
          icon={<ListChecks size={13} />}
          label="Add Checklist Here"
          shortcut={shortcutLabel("addChecklist") || undefined}
          onMouseEnter={closeSub}
          onSelect={act(() => onAddChecklist(position.canvasX, position.canvasY))}
        />
      )}
      {onAutoPack && !viewOnly && (
        <MenuItem
          icon={<LayoutGrid size={13} />}
          label="Auto-Pack All Items"
          shortcut={shortcutLabel("autoPack") || undefined}
          onSelect={act(onAutoPack)}
        />
      )}
      {onToggleEyedropper && !viewOnly && (
        <MenuItem
          icon={<Pipette size={13} />}
          label="Color Eyedropper"
          shortcut={shortcutLabel("toggleEyedropper") || undefined}
          onSelect={act(onToggleEyedropper)}
        />
      )}
      <MenuItem
        icon={<span className="rv-cmenu-glyph font-mono">1:1</span>}
        label="Zoom to 100%"
        shortcut={shortcutLabel("zoomReset") || undefined}
        onSelect={act(onResetView)}
      />
      {!viewOnly && (
        <>
          <MenuSeparator />
          <MenuItem icon={<Eraser size={13} />} label="Clear Canvas…" danger onSelect={act(onClearBoard)} />
        </>
      )}
    </>
  );
}

// ── Submenu ────────────────────────────────────────────────────────────────

function Submenu({
  id,
  icon,
  label,
  openSub,
  setOpenSub,
  children,
}: {
  id: SubmenuId;
  icon: ReactNode;
  label: string;
  openSub: SubmenuId | null;
  setOpenSub: (id: SubmenuId | null) => void;
  children: ReactNode;
}) {
  const open = openSub === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusOnOpenRef = useRef(false);
  const [flip, setFlip] = useState<{ x: boolean; dy: number }>({ x: false, dy: 0 });

  useLayoutEffect(() => {
    if (!open) {
      setFlip({ x: false, dy: 0 });
      return;
    }
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panel || !trigger) return;
    const t = trigger.getBoundingClientRect();
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const flipX = t.right + w + VIEWPORT_MARGIN > window.innerWidth;
    const overflowY = t.top + h + VIEWPORT_MARGIN - window.innerHeight;
    setFlip({ x: flipX, dy: overflowY > 0 ? -overflowY : 0 });
    if (focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      focusFirstItem(panel);
    }
  }, [open]);

  const openWithFocus = () => {
    focusOnOpenRef.current = true;
    if (open) focusFirstItem(panelRef.current);
    else setOpenSub(id);
  };

  return (
    <div className="rv-cmenu-sub-anchor">
      <MenuItem
        ref={triggerRef}
        icon={icon}
        label={label}
        hasSubmenu
        submenuOpen={open}
        onMouseEnter={() => setOpenSub(id)}
        onSelect={openWithFocus}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            openWithFocus();
          }
        }}
      />
      {open && (
        <div
          ref={panelRef}
          role="menu"
          aria-label={label}
          className={`rv-cmenu rv-cmenu-submenu ${flip.x ? "rv-cmenu-submenu-flip" : ""}`}
          style={{ transform: flip.dy ? `translateY(${flip.dy}px)` : undefined }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              e.stopPropagation();
              setOpenSub(null);
              triggerRef.current?.focus();
              return;
            }
            handleMenuNavKey(e, panelRef.current);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
