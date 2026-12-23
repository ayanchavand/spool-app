import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignJustify,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  Check,
  ChevronDown,
  Contrast,
  Copy,
  Crop,
  Eclipse,
  FileText,
  FlipHorizontal,
  FlipVertical,
  Italic,
  LayoutGrid,
  Layers,
  ListChecks,
  Lock,
  Maximize2,
  MoreHorizontal,
  Palette,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  SunMedium,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";
import { isGifNode } from "./canvasVideoRegistry";
import type { AlignmentType, NormalizeDimensionType } from "./canvasLayout";
import { shortcutLabel, withShortcut, type CanvasCommandId } from "./canvasCommands";
import { MenuItem, MenuSeparator, handleMenuNavKey, focusFirstItem } from "./CanvasMenu";
import { useEscapeLayer } from "./useEscapeLayer";

/** Selection bounds in viewport-container pixels. */
export interface SelectionScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CanvasSelectionToolbarProps {
  selectedNodes: CanvasNode[];
  croppingNode: CanvasNode | null;
  anchor: SelectionScreenRect;
  containerWidth: number;
  containerHeight: number;
  run: (id: CanvasCommandId) => void;
  onAlign: (alignment: AlignmentType) => void;
  onNormalize: (mode: NormalizeDimensionType) => void;
  /** Merge `patch` into every selected node as one history step. */
  onPatchSelected: (patch: Partial<CanvasNode>, label: string) => void;
  onResetAdjustments: () => void;
  onSendToBlender?: (node: CanvasNode) => void;
  onDeselect: () => void;
}

type Panel = "align" | "tone" | "more" | null;

const NOTE_COLORS = ["#fbbf24", "#38bdf8", "#34d399", "#7fb0bf", "#f43f5e", "#ffffff"];
const FONT_SIZES = [14, 16, 20, 24];

// Keep clear of the floating header, the left tool rail and the bottom dock.
const SAFE_TOP = 60;
const SAFE_LEFT = 60;
const SAFE_RIGHT = 8;
const SAFE_BOTTOM = 64;
const GAP = 12;

export function CanvasSelectionToolbar({
  selectedNodes,
  croppingNode,
  anchor,
  containerWidth,
  containerHeight,
  run,
  onAlign,
  onNormalize,
  onPatchSelected,
  onResetAdjustments,
  onSendToBlender,
  onDeselect,
}: CanvasSelectionToolbarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 36 });
  const [panel, setPanel] = useState<Panel>(null);

  const count = selectedNodes.length;
  const single = count === 1 ? selectedNodes[0]! : null;
  const isMedia = (n: CanvasNode) => n.type === "image" || n.type === "video";
  const hasMedia = selectedNodes.some(isMedia);
  const gifNodes = selectedNodes.filter(isGifNode);
  const gifsPlaying = gifNodes.some((n) => !n.paused);
  const singleMedia = single && isMedia(single) ? single : null;
  const isTextMode = Boolean(single && (single.type === "text" || single.type === "checklist")) && !croppingNode;
  const hasGroup = selectedNodes.some((n) => Boolean(n.groupId));
  const allLocked = count > 0 && selectedNodes.every((n) => n.locked);
  const avgOpacity =
    count > 0
      ? Math.round((selectedNodes.reduce((acc, n) => acc + (n.opacity ?? 1), 0) / count) * 100)
      : 100;
  const hasToneAdjustments = selectedNodes.some(
    (n) =>
      Boolean(n.grayscale) ||
      Boolean(n.invert) ||
      Boolean(n.contrast && n.contrast !== 100) ||
      Boolean(n.opacity !== undefined && n.opacity < 1)
  );
  const hasActiveAdjustments =
    hasToneAdjustments ||
    selectedNodes.some(
      (n) => Boolean(n.flipH) || Boolean(n.flipV) || Boolean(n.crop) || Boolean(n.rotation && n.rotation % 360 !== 0)
    );

  // Close panels whenever the selection identity or mode changes.
  const selectionKey = selectedNodes.map((n) => n.id).join(",") + (croppingNode ? ":crop" : "");
  useEffect(() => setPanel(null), [selectionKey]);

  useEscapeLayer(panel !== null, () => setPanel(null));

  useEffect(() => {
    if (!panel) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setPanel(null);
    }
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [panel]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (panel === "more") focusFirstItem(moreMenuRef.current);
  }, [panel]);

  // ── Placement: above the selection, else below it, else pinned in view ──
  let top = anchor.top - size.h - GAP;
  if (top < SAFE_TOP) {
    top = anchor.bottom + GAP;
    if (top + size.h > containerHeight - SAFE_BOTTOM) {
      top = Math.max(SAFE_TOP, Math.min(anchor.top + GAP, containerHeight - SAFE_BOTTOM - size.h));
    }
  }
  const centerX = (anchor.left + anchor.right) / 2;
  const maxLeft = Math.max(SAFE_LEFT, containerWidth - size.w - SAFE_RIGHT);
  const left = Math.min(maxLeft, Math.max(SAFE_LEFT, centerX - size.w / 2));
  const panelDir = top + size.h / 2 < containerHeight / 2 ? "down" : "up";

  const togglePanel = (p: Exclude<Panel, null>) => setPanel((prev) => (prev === p ? null : p));

  return (
    <motion.div
      ref={rootRef}
      className="rv-sel-toolbar"
      role="toolbar"
      aria-label="Selection actions"
      style={{ left, top, visibility: size.w === 0 ? "hidden" : "visible" }}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      {croppingNode ? (
        <div className="rv-bar-mode-row">
          <div className="rv-bar-segment">
            <div className="rv-bar-badge-crop">
              <Crop size={13} />
              <span>Crop</span>
            </div>
            <span className="rv-bar-readout font-mono">
              {Math.round(croppingNode.width)}×{Math.round(croppingNode.height)}
            </span>
            <span className="rv-bar-hint">Drag edges to trim • drag image to pan</span>
          </div>
          <div className="rv-bar-divider" />
          <div className="rv-bar-segment">
            <button
              type="button"
              className="rv-bar-btn rv-bar-btn-primary"
              onClick={() => run("applyCrop")}
              title={withShortcut("Apply Crop", "applyCrop")}
            >
              <Check size={13} className="stroke-[2.5]" />
              <span>Done</span>
            </button>
            <button
              type="button"
              className="rv-bar-btn"
              onClick={() => run("resetCrop")}
              title={withShortcut("Reset Crop to Full Frame", "resetCrop")}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>
      ) : isTextMode && single ? (
        <div className="rv-bar-mode-row">
          <div className="rv-bar-segment">
            <div className="rv-bar-label">
              {single.type === "checklist" ? (
                <ListChecks size={13} className="text-[var(--accent)]" />
              ) : (
                <FileText size={13} className="text-[var(--accent)]" />
              )}
              <span>{single.type === "checklist" ? "Checklist" : "Note"}</span>
            </div>
          </div>
          <div className="rv-bar-divider" />
          <div className="rv-bar-segment">
            <IconBtn
              label="Bold"
              active={Boolean(single.bold)}
              onClick={() => onPatchSelected({ bold: !single.bold }, "Toggle Bold")}
            >
              <Bold size={13} />
            </IconBtn>
            <IconBtn
              label="Italic"
              active={Boolean(single.italic)}
              onClick={() => onPatchSelected({ italic: !single.italic }, "Toggle Italic")}
            >
              <Italic size={13} />
            </IconBtn>
            <div className="rv-bar-size-group" role="group" aria-label="Font size">
              {FONT_SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`rv-bar-size-btn font-mono ${
                    (single.fontSize || 16) === s ? "rv-bar-size-active" : ""
                  }`}
                  aria-pressed={(single.fontSize || 16) === s}
                  onClick={() => onPatchSelected({ fontSize: s }, "Font Size")}
                  title={`Font size ${s}px`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="rv-bar-divider" />
          <div className="rv-bar-colors" role="group" aria-label="Note color">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`rv-bar-color-dot ${single.color === c ? "rv-color-dot-active" : ""}`}
                style={{ backgroundColor: c }}
                aria-pressed={single.color === c}
                aria-label={`Note color ${c}`}
                title={`Color ${c}`}
                onClick={() => onPatchSelected({ color: c }, "Note Color")}
              />
            ))}
          </div>
          <div className="rv-bar-divider" />
          {renderLockDeleteMore()}
        </div>
      ) : (
        <div className="rv-bar-mode-row">
          {/* Readout */}
          <div className="rv-bar-segment">
            <div className="rv-bar-label">
              {single ? (
                <span>{single.type === "video" ? "Video" : single.type === "text" ? "Note" : "Image"}</span>
              ) : (
                <>
                  <span className="font-mono font-bold text-[var(--accent)]">{count}</span>
                  <span>selected</span>
                </>
              )}
            </div>
            {single && (
              <span className="rv-bar-readout font-mono" title="Size on canvas (px)">
                {Math.round(single.width)}×{Math.round(single.height)}
              </span>
            )}
            {single?.rotation !== undefined && single.rotation % 360 !== 0 && (
              <span className="rv-bar-readout rv-bar-readout-accent font-mono" title="Rotation">
                {Math.round(single.rotation)}°
              </span>
            )}
          </div>

          {/* Arrange (multi) */}
          {count >= 2 && (
            <>
              <div className="rv-bar-divider" />
              <div className="rv-bar-segment">
                <button
                  type="button"
                  className="rv-bar-btn"
                  onClick={() => run("autoPack")}
                  title={withShortcut("Auto-Pack Selection", "autoPack")}
                >
                  <LayoutGrid size={13} />
                  <span>Pack</span>
                </button>
                <PanelAnchor
                  open={panel === "align"}
                  direction={panelDir}
                  button={
                    <button
                      type="button"
                      className={`rv-bar-btn ${panel === "align" ? "rv-bar-btn-open" : ""}`}
                      onClick={() => togglePanel("align")}
                      aria-expanded={panel === "align"}
                      title="Align, distribute & match size"
                    >
                      <AlignStartVertical size={13} />
                      <span>Align</span>
                      <ChevronDown size={11} className={panel === "align" ? "rotate-180" : ""} />
                    </button>
                  }
                >
                  <div className="rv-popover-section-header">
                    <span>Align Edges</span>
                  </div>
                  <div className="rv-bar-popover-grid rv-bar-popover-grid-3">
                    <PanelBtn icon={<AlignStartVertical size={13} />} label="Left" onClick={() => onAlign("left")} />
                    <PanelBtn icon={<AlignCenterVertical size={13} />} label="Center" onClick={() => onAlign("centerX")} />
                    <PanelBtn icon={<AlignEndVertical size={13} />} label="Right" onClick={() => onAlign("right")} />
                    <PanelBtn icon={<AlignStartHorizontal size={13} />} label="Top" onClick={() => onAlign("top")} />
                    <PanelBtn icon={<AlignCenterHorizontal size={13} />} label="Middle" onClick={() => onAlign("centerY")} />
                    <PanelBtn icon={<AlignEndHorizontal size={13} />} label="Bottom" onClick={() => onAlign("bottom")} />
                  </div>
                  <div className="rv-popover-divider" />
                  <div className="rv-popover-section-header">
                    <span>Distribute & Match Size</span>
                  </div>
                  <div className="rv-bar-popover-grid rv-bar-popover-grid-2">
                    <PanelBtn
                      icon={<AlignJustify size={13} className="rotate-90" />}
                      label="Distribute H"
                      title={withShortcut("Distribute Horizontally — needs 3+ items", "distributeH")}
                      disabled={count < 3}
                      onClick={() => run("distributeH")}
                    />
                    <PanelBtn
                      icon={<AlignJustify size={13} />}
                      label="Distribute V"
                      title={withShortcut("Distribute Vertically — needs 3+ items", "distributeV")}
                      disabled={count < 3}
                      onClick={() => run("distributeV")}
                    />
                    <PanelBtn icon={<Maximize2 size={13} />} label="Match Width" onClick={() => onNormalize("matchWidth")} />
                    <PanelBtn icon={<Maximize2 size={13} />} label="Match Height" onClick={() => onNormalize("matchHeight")} />
                    <PanelBtn
                      icon={<LayoutGrid size={13} />}
                      label="Normalize Visual Scale"
                      span
                      onClick={() => onNormalize("normalizeScale")}
                    />
                  </div>
                </PanelAnchor>
              </div>
            </>
          )}

          {/* Transform */}
          <div className="rv-bar-divider" />
          <div className="rv-bar-segment">
            {singleMedia && (
              <button
                type="button"
                className={`rv-bar-btn ${singleMedia.crop ? "rv-bar-btn-active" : ""}`}
                onClick={() => run("toggleCrop")}
                title={withShortcut("Crop / Trim Media", "toggleCrop")}
              >
                <Crop size={13} />
                <span>Crop</span>
              </button>
            )}
            {gifNodes.length > 0 && (
              <IconBtn
                label={withShortcut(gifsPlaying ? "Pause GIF" : "Play GIF", "playPauseVideo")}
                active={!gifsPlaying}
                onClick={() => run("playPauseVideo")}
              >
                {gifsPlaying ? <Pause size={13} /> : <Play size={13} />}
              </IconBtn>
            )}
            <IconBtn label={withShortcut("Rotate 90° Clockwise", "rotateCW")} onClick={() => run("rotateCW")}>
              <RotateCw size={13} />
            </IconBtn>
            {hasMedia && (
              <IconBtn
                label={withShortcut("Flip Horizontal", "flipH")}
                active={selectedNodes.some((n) => n.flipH)}
                onClick={() => run("flipH")}
              >
                <FlipHorizontal size={13} />
              </IconBtn>
            )}
          </div>

          {/* Tone */}
          <div className="rv-bar-divider" />
          <div className="rv-bar-segment">
            <PanelAnchor
              open={panel === "tone"}
              direction={panelDir}
              wide
              button={
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    panel === "tone" ? "rv-bar-btn-open" : hasToneAdjustments ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => togglePanel("tone")}
                  aria-expanded={panel === "tone"}
                  title="Value checks & opacity"
                >
                  <Sliders size={13} />
                  <span>Tone</span>
                  {avgOpacity < 100 && <span className="font-mono text-[10px] font-bold">{avgOpacity}%</span>}
                  <ChevronDown size={11} className={panel === "tone" ? "rotate-180" : ""} />
                </button>
              }
            >
              {hasMedia && (
                <>
                  <div className="rv-popover-section-header">
                    <span>Value Checks</span>
                  </div>
                  <div className="rv-bar-popover-grid rv-bar-popover-grid-3">
                    <PanelBtn
                      icon={<Contrast size={13} />}
                      label="Grayscale"
                      title={withShortcut("Grayscale Value Check", "toggleGrayscale")}
                      active={selectedNodes.some((n) => n.grayscale)}
                      onClick={() => run("toggleGrayscale")}
                    />
                    <PanelBtn
                      icon={<SunMedium size={13} />}
                      label="Contrast"
                      title={withShortcut("Boost Contrast 145%", "toggleHighContrast")}
                      active={selectedNodes.some((n) => (n.contrast || 100) > 120)}
                      onClick={() => run("toggleHighContrast")}
                    />
                    <PanelBtn
                      icon={<Eclipse size={13} />}
                      label="Invert"
                      title={withShortcut("Invert Values", "toggleInvert")}
                      active={selectedNodes.some((n) => n.invert)}
                      onClick={() => run("toggleInvert")}
                    />
                  </div>
                  <div className="rv-popover-divider" />
                </>
              )}
              <div className="rv-popover-section-header">
                <span>Opacity</span>
                <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">{avgOpacity}%</span>
              </div>
              <div className="rv-bar-opacity-control">
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={avgOpacity}
                  aria-label="Opacity"
                  className="rv-bar-opacity-slider"
                  onChange={(e) => onPatchSelected({ opacity: Number(e.target.value) / 100 }, "Adjust Opacity")}
                />
                <div className="rv-bar-opacity-presets">
                  {[25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className={`rv-bar-preset-btn font-mono ${
                        Math.abs(avgOpacity - pct) <= 2 ? "rv-bar-preset-active" : ""
                      }`}
                      onClick={() => onPatchSelected({ opacity: pct / 100 }, "Adjust Opacity")}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
              {hasActiveAdjustments && (
                <>
                  <div className="rv-popover-divider" />
                  <button type="button" className="rv-bar-popover-reset-btn" onClick={onResetAdjustments}>
                    <RotateCcw size={12} />
                    <span>Reset All Filters & Transforms</span>
                  </button>
                </>
              )}
            </PanelAnchor>
          </div>

          <div className="rv-bar-divider" />
          {renderLockDeleteMore()}
        </div>
      )}
    </motion.div>
  );

  // Shared trailing segment: lock, delete, overflow menu. Called as a plain
  // function (not <Component/>) so it doesn't remount on every render.
  function renderLockDeleteMore() {
    return (
      <div className="rv-bar-segment">
        <IconBtn
          label={withShortcut(allLocked ? "Unlock" : "Lock", "toggleLock")}
          active={allLocked}
          onClick={() => run("toggleLock")}
        >
          {allLocked ? <Lock size={13} /> : <Unlock size={13} />}
        </IconBtn>
        <IconBtn label={withShortcut("Delete", "delete")} danger onClick={() => run("delete")}>
          <Trash2 size={13} />
        </IconBtn>
        <PanelAnchor
          open={panel === "more"}
          direction={panelDir}
          align="end"
          menu
          menuRef={moreMenuRef}
          button={
            <button
              type="button"
              className={`rv-bar-btn rv-bar-btn-icon ${panel === "more" ? "rv-bar-btn-open" : ""}`}
              onClick={() => togglePanel("more")}
              aria-haspopup="menu"
              aria-expanded={panel === "more"}
              aria-label="More actions"
              title="More actions"
            >
              <MoreHorizontal size={14} />
            </button>
          }
        >
          {singleMedia && (
            <MenuItem
              icon={<Palette size={13} />}
              label="Extract Palette"
              shortcut={shortcutLabel("extractPalette")}
              onSelect={() => {
                setPanel(null);
                run("extractPalette");
              }}
            />
          )}
          {singleMedia?.relativePath && onSendToBlender && (
            <MenuItem
              icon={<Sparkles size={13} />}
              label="Send to Blender"
              onSelect={() => {
                setPanel(null);
                onSendToBlender(singleMedia);
              }}
            />
          )}
          {singleMedia && <MenuSeparator />}
          {!isTextMode && (
            <MenuItem
              icon={<RotateCcw size={13} />}
              label="Rotate 90° Counter-CW"
              shortcut={shortcutLabel("rotate90CCW")}
              onSelect={() => run("rotate90CCW")}
            />
          )}
          {hasMedia && !isTextMode && (
            <MenuItem
              icon={<FlipVertical size={13} />}
              label="Flip Vertical"
              shortcut={shortcutLabel("flipV")}
              onSelect={() => run("flipV")}
            />
          )}
          <MenuItem
            icon={<ArrowUpToLine size={13} />}
            label="Bring to Front"
            shortcut={shortcutLabel("bringToFront")}
            onSelect={() => run("bringToFront")}
          />
          <MenuItem
            icon={<ArrowDownToLine size={13} />}
            label="Send to Back"
            shortcut={shortcutLabel("sendToBack")}
            onSelect={() => run("sendToBack")}
          />
          <MenuSeparator />
          {count >= 2 && (
            <MenuItem
              icon={<Layers size={13} />}
              label="Group"
              shortcut={shortcutLabel("group")}
              onSelect={() => {
                setPanel(null);
                run("group");
              }}
            />
          )}
          {hasGroup && (
            <MenuItem
              icon={<Layers size={13} />}
              label="Ungroup"
              shortcut={shortcutLabel("ungroup")}
              onSelect={() => {
                setPanel(null);
                run("ungroup");
              }}
            />
          )}
          <MenuItem
            icon={<Copy size={13} />}
            label="Duplicate"
            shortcut={shortcutLabel("duplicate")}
            onSelect={() => {
              setPanel(null);
              run("duplicate");
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={<X size={13} />}
            label="Deselect"
            shortcut="Esc"
            onSelect={() => {
              setPanel(null);
              onDeselect();
            }}
          />
        </PanelAnchor>
      </div>
    );
  }
}

// ── Small building blocks ────────────────────────────────────────────────

function IconBtn({
  label,
  active,
  danger,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`rv-bar-btn rv-bar-btn-icon ${active ? "rv-bar-btn-active" : ""} ${
        danger ? "rv-bar-btn-danger" : ""
      }`}
      aria-label={label}
      aria-pressed={active ?? undefined}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function PanelBtn({
  icon,
  label,
  title,
  active,
  disabled,
  span,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  span?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`rv-bar-popover-btn ${active ? "rv-bar-popover-btn-active" : ""} ${
        span ? "rv-bar-popover-btn-span" : ""
      }`}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      title={title ?? label}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function PanelAnchor({
  open,
  direction,
  align = "center",
  wide,
  menu,
  menuRef,
  button,
  children,
}: {
  open: boolean;
  direction: "up" | "down";
  align?: "center" | "end";
  wide?: boolean;
  menu?: boolean;
  menuRef?: React.RefObject<HTMLDivElement | null>;
  button: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rv-bar-popover-anchor">
      {button}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            role={menu ? "menu" : undefined}
            className={`${menu ? "rv-cmenu rv-sel-more-menu" : "rv-bar-upward-popover"} rv-sel-panel-${direction} rv-sel-panel-align-${align} ${
              wide ? "rv-bar-tone-popover" : ""
            }`}
            initial={{ opacity: 0, y: direction === "up" ? 6 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: direction === "up" ? 4 : -4 }}
            transition={{ duration: 0.12 }}
            onKeyDown={menu ? (e) => handleMenuNavKey(e, menuRef?.current ?? null) : undefined}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
