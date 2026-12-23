import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ImgHTMLAttributes,
  type MouseEventHandler,
} from "react";

interface PausableGifProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** Freeze on the frame showing now. Unpausing resumes the live animation. */
  paused: boolean;
  /** Class for the frozen frame; defaults to the img's className. */
  frozenClassName?: string;
  /** Style for the frozen frame; defaults to the img's style. */
  frozenStyle?: CSSProperties;
}

/**
 * An animated GIF that can be paused. Browsers can't pause an <img>, so pausing
 * draws the current frame onto a <canvas> shown in its place. The <img> stays
 * mounted (hidden) so layout and load state are kept. No overlay is drawn.
 */
export const PausableGif = forwardRef<HTMLImageElement, PausableGifProps>(function PausableGif(
  { paused, frozenClassName, frozenStyle, className, style, onLoad, onClick, ...imgProps },
  ref,
) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frozen, setFrozen] = useState(false);

  const setImgRef = useCallback(
    (el: HTMLImageElement | null) => {
      imgRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  /** Copies the frame the img is showing now; false if the img isn't decoded yet. */
  const snapshot = useCallback(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !img.complete || !img.naturalWidth) return false;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0);
    return true;
  }, []);

  useLayoutEffect(() => {
    setFrozen(paused ? snapshot() : false);
  }, [paused, snapshot]);

  return (
    <>
      <img
        ref={setImgRef}
        className={className}
        style={frozen ? { ...style, visibility: "hidden" } : style}
        onClick={onClick}
        onLoad={(e) => {
          onLoad?.(e);
          // Paused before the GIF loaded (e.g. a reloaded board): freeze its first frame.
          if (paused) setFrozen(snapshot());
        }}
        {...imgProps}
      />
      {paused && (
        <canvas
          ref={canvasRef}
          aria-hidden
          // The hidden img can't be clicked, so the frozen frame takes its clicks.
          onClick={onClick as unknown as MouseEventHandler<HTMLCanvasElement>}
          className={frozenClassName ?? className}
          style={{ ...(frozenStyle ?? style), visibility: frozen ? "visible" : "hidden" }}
        />
      )}
    </>
  );
});
