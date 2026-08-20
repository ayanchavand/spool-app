"""
Censor Engine - Comprehensive Image Processing Module
Provides 11+ Distinct, High-Quality Censoring Styles:
1.  'blur'          - Natural Gaussian blur with feathered alpha blending
2.  'pixelate'      - Classic retro mosaic pixel grid
3.  'blackout'      - Solid black / dark circle or box
4.  'frosted_glass' - Textured frosted ice / glass refraction
5.  'stamp'         - Bold '[ CENSORED ]' / '[ REDACTED ]' anime badge
6.  'vignette'      - Deep radial gradient shadow halo
7.  'heart'         - Cute pink/red emoji heart sticker
8.  'star'          - Golden sparkle / anime star badge
9.  'glitch'        - Cyberpunk RGB channel split & scanline slice
10. 'halftone'      - Comic book / manga dot matrix screen
11. 'neon'          - Futuristic cyber glow shield
"""

import math
from typing import List, Optional, Tuple
import cv2
import numpy as np

AVAILABLE_STYLES = [
    "blur",
    "pixelate",
    "blackout",
    "frosted_glass",
    "stamp",
    "vignette",
    "heart",
    "star",
    "glitch",
    "halftone",
    "neon",
]


def hex_to_bgr(hex_str: Optional[str], default: Tuple[int, int, int] = (0, 0, 0)) -> Tuple[int, int, int]:
    """Converts a hex color string (#RRGGBB or #RGB) to an OpenCV BGR tuple."""
    if not hex_str or not isinstance(hex_str, str):
        return default
    try:
        h = hex_str.lstrip("#").strip()
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        if len(h) == 6:
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            return (b, g, r)
    except Exception:
        pass
    return default



def detect_areola_boundary(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    min_scale: float = 0.35,
    max_scale: float = 0.95,
) -> Tuple[Tuple[int, int], Tuple[int, int], float]:
    """
    Finds the exact center of peak chrominance (nipple tip) and areola contour
    inside the detection box using multi-channel LAB (a* chroma) and YCrCb (Cr chroma).
    Clamps bounds preserving non-square aspect ratios for oblique/profile viewpoints.
    """
    x1, y1, x2, y2 = box
    h_img, w_img = image.shape[:2]

    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w_img, x2), min(h_img, y2)

    w = x2 - x1
    h = y2 - y1

    fallback_center = (int((x1 + x2) / 2), int((y1 + y2) / 2))
    fallback_size = (max(4, int(w * 0.75)), max(4, int(h * 0.75)))
    fallback_angle = 0.0

    if w < 6 or h < 6:
        return fallback_center, fallback_size, fallback_angle

    roi = image[y1:y2, x1:x2]

    # Convert to both LAB and YCrCb for high chrominance discrimination across diverse skin tones
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB)
    ycrcb = cv2.cvtColor(roi, cv2.COLOR_BGR2YCrCb)

    l_chan = lab[:, :, 0].astype(np.float32)
    a_chan = lab[:, :, 1].astype(np.float32)
    b_chan = lab[:, :, 2].astype(np.float32)
    cr_chan = ycrcb[:, :, 1].astype(np.float32)

    # Suppress deep shadow artifacts
    shadow_mask = l_chan < 30
    # Chroma combines redness (a* and Cr) with slight warmth (b*)
    chroma = (a_chan * 0.55) + (cr_chan * 0.35) + (b_chan * 0.10)
    chroma[shadow_mask] = chroma.min()

    k = max(3, int(min(w, h) * 0.15) | 1)
    chroma_smooth = cv2.GaussianBlur(chroma, (k, k), 0)

    # Center-weighted distance penalty to prefer detections near the box interior
    rcx, rcy = w // 2, h // 2
    yy, xx = np.ogrid[:h, :w]
    norm_dist = np.sqrt(((xx - rcx) / (w / 2.0 + 1e-5)) ** 2 + ((yy - rcy) / (h / 2.0 + 1e-5)) ** 2)

    center_score = chroma_smooth - norm_dist * (chroma_smooth.max() - chroma_smooth.min() + 1e-5) * 0.35
    peak_y, peak_x = np.unravel_index(np.argmax(center_score), center_score.shape)

    peak_color = lab[peak_y, peak_x].astype(np.float32)
    color_dist = np.sqrt(np.sum((lab.astype(np.float32) - peak_color) ** 2, axis=2))
    r_dist = np.sqrt(((xx - peak_x) / (w / 2.0 + 1e-5)) ** 2 + ((yy - peak_y) / (h / 2.0 + 1e-5)) ** 2)

    areola_mask = (color_dist < np.percentile(color_dist, 42)) & (r_dist < 0.90)

    if np.sum(areola_mask) > 8:
        mask_u8 = (areola_mask * 255).astype(np.uint8)
        cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if cnts:
            largest = max(cnts, key=cv2.contourArea)
            if len(largest) >= 5 and cv2.contourArea(largest) > 6:
                (ecx, ecy), (ew, eh), angle = cv2.fitEllipse(largest)
                ew = float(np.clip(ew * 1.05, max(4.0, w * min_scale), w * max_scale))
                eh = float(np.clip(eh * 1.05, max(4.0, h * min_scale), h * max_scale))
                abs_cx = int(np.clip(x1 + ecx, x1, x2))
                abs_cy = int(np.clip(y1 + ecy, y1, y2))
                return (abs_cx, abs_cy), (int(ew), int(eh)), float(angle)

    ew = max(4, int(w * 0.75))
    eh = max(4, int(h * 0.75))
    abs_cx = int(np.clip(x1 + peak_x, x1, x2))
    abs_cy = int(np.clip(y1 + peak_y, y1, y2))
    return (abs_cx, abs_cy), (ew, eh), 0.0


def detect_genital_boundary(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    min_scale_w: float = 0.25,
    max_scale_w: float = 0.65,
    min_scale_h: float = 0.35,
    max_scale_h: float = 0.85,
) -> Tuple[Tuple[int, int], Tuple[int, int], float]:
    """
    Dynamically localizes the core genital cleft/mucosa region using LAB chrominance
    and depth valley contrast, preventing over-expansion onto hips, underwear, or thighs.
    """
    x1, y1, x2, y2 = box
    h_img, w_img = image.shape[:2]

    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w_img, x2), min(h_img, y2)
    w, h = x2 - x1, y2 - y1

    fallback_center = (int((x1 + x2) / 2), int((y1 + y2) / 2))
    fallback_size = (max(6, int(w * 0.50)), max(8, int(h * 0.65)))
    fallback_angle = 0.0

    if w < 10 or h < 10:
        return fallback_center, fallback_size, fallback_angle

    roi = image[y1:y2, x1:x2]
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB)
    l_chan = lab[:, :, 0].astype(np.float32)
    a_chan = lab[:, :, 1].astype(np.float32)

    # Genital cleft/mucosa: combination of higher redness (a*) and central shadow/depth
    chroma = a_chan - (l_chan * 0.25)
    k = max(5, int(min(w, h) * 0.15) | 1)
    chroma_smooth = cv2.GaussianBlur(chroma, (k, k), 0)

    # Weight center of ROI
    rcx, rcy = w // 2, h // 2
    yy, xx = np.ogrid[:h, :w]
    dist = np.sqrt(((xx - rcx) / (w / 2.0 + 1e-5)) ** 2 + ((yy - rcy) / (h / 2.0 + 1e-5)) ** 2)

    score = chroma_smooth - dist * (chroma_smooth.max() - chroma_smooth.min() + 1e-5) * 0.40
    peak_y, peak_x = np.unravel_index(np.argmax(score), score.shape)

    peak_color = lab[peak_y, peak_x].astype(np.float32)
    color_dist = np.sqrt(np.sum((lab.astype(np.float32) - peak_color) ** 2, axis=2))

    r_dist = np.sqrt(((xx - peak_x) / (w / 2.0 + 1e-5)) ** 2 + ((yy - peak_y) / (h / 2.0 + 1e-5)) ** 2)
    core_mask = (color_dist < np.percentile(color_dist, 45)) & (r_dist < 0.85)

    if np.sum(core_mask) > 15:
        mask_u8 = (core_mask * 255).astype(np.uint8)
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        closed = cv2.morphologyEx(mask_u8, cv2.MORPH_CLOSE, kernel)
        cnts, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if cnts:
            largest = max(cnts, key=cv2.contourArea)
            if len(largest) >= 5 and cv2.contourArea(largest) > 15:
                (ecx, ecy), (ew, eh), angle = cv2.fitEllipse(largest)
                ew = float(np.clip(ew * 1.10, w * min_scale_w, w * max_scale_w))
                eh = float(np.clip(eh * 1.10, h * min_scale_h, h * max_scale_h))
                abs_cx = int(np.clip(x1 + ecx, x1, x2))
                abs_cy = int(np.clip(y1 + ecy, y1, y2))
                return (abs_cx, abs_cy), (int(ew), int(eh)), float(angle)

    abs_cx = int(np.clip(x1 + peak_x, x1, x2))
    abs_cy = int(np.clip(y1 + peak_y, y1, y2))
    return (abs_cx, abs_cy), (int(w * 0.50), int(h * 0.65)), 0.0


def scale_box(
    box: Tuple[int, int, int, int],
    image_shape: Tuple[int, int],
    scale: float = 1.0,
    margin: float = 0.0,
) -> Tuple[int, int, int, int]:
    x1, y1, x2, y2 = box
    h_img, w_img = image_shape[:2]

    cx = (x1 + x2) / 2.0
    cy = (y1 + y2) / 2.0

    raw_w = max(1.0, float(x2 - x1))
    raw_h = max(1.0, float(y2 - y1))

    total_scale = scale * (1.0 + 2.0 * margin)
    new_w = max(4.0, raw_w * total_scale)
    new_h = max(4.0, raw_h * total_scale)

    x1_new = int(round(max(0.0, cx - new_w / 2.0)))
    y1_new = int(round(max(0.0, cy - new_h / 2.0)))
    x2_new = int(round(min(float(w_img), cx + new_w / 2.0)))
    y2_new = int(round(min(float(h_img), cy + new_h / 2.0)))

    return (x1_new, y1_new, x2_new, y2_new)


expand_box = scale_box


def create_mask(
    shape_type: str,
    roi_h: int,
    roi_w: int,
    angle: float = 0.0,
    feather: float = 0.25,
) -> np.ndarray:
    if shape_type in ("rect", "rectangle", "square"):
        mask = np.ones((roi_h, roi_w), dtype=np.float32)
        if feather > 0.0:
            ksize = max(3, int(min(roi_w, roi_h) * feather * 2) | 1)
            mask = cv2.GaussianBlur(mask, (ksize, ksize), 0)
        return mask

    mask = np.zeros((roi_h, roi_w), dtype=np.uint8)
    center = (roi_w // 2, roi_h // 2)

    if shape_type in ("circle", "round"):
        radius = max(1, min(roi_w, roi_h) // 2)
        cv2.circle(mask, center, radius, 255, -1)
    else:  # 'ellipse'
        axes = (max(1, roi_w // 2), max(1, roi_h // 2))
        cv2.ellipse(mask, center, axes, angle, 0, 360, 255, -1)

    mask_f = mask.astype(np.float32) / 255.0

    if feather > 0.0:
        ksize = max(3, int(min(roi_w, roi_h) * feather * 2) | 1)
        mask_f = cv2.GaussianBlur(mask_f, (ksize, ksize), 0)

    return mask_f


def _blend_with_mask(
    original: np.ndarray,
    effect: np.ndarray,
    mask: np.ndarray,
) -> np.ndarray:
    """Alpha-blend effect onto original using a [0,1] float32 mask via broadcasting."""
    mask_exp = mask[:, :, np.newaxis]  # (H, W, 1) broadcasts to (H, W, 3)
    return (original.astype(np.float32) * (1.0 - mask_exp) +
            effect.astype(np.float32) * mask_exp).astype(np.uint8)


# ==============================================================================
# 11+ CENSORED STYLES IMPLEMENTATIONS
# ==============================================================================

def apply_blur(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    radius: int = 35,
    shape_type: str = "ellipse",
    angle: float = 0.0,
    feather: float = 0.25,
) -> np.ndarray:
    """1. Gaussian Blur with feathered blending."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    ksize = max(3, radius if radius % 2 == 1 else radius + 1)
    blurred_roi = cv2.GaussianBlur(roi, (ksize, ksize), sigmaX=ksize / 2)

    mask = create_mask(shape_type, h, w, angle=angle, feather=feather)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, blurred_roi, mask)
    return image


def apply_pixelate(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    pixel_size: int = 16,
    shape_type: str = "ellipse",
    angle: float = 0.0,
    feather: float = 0.15,
) -> np.ndarray:
    """2. Retro Pixel Mosaic Grid."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    grid_w = max(1, w // pixel_size)
    grid_h = max(1, h // pixel_size)

    small = cv2.resize(roi, (grid_w, grid_h), interpolation=cv2.INTER_LINEAR)
    pixelated_roi = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)

    mask = create_mask(shape_type, h, w, angle=angle, feather=feather)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, pixelated_roi, mask)
    return image


def apply_blackout(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    shape_type: str = "ellipse",
    angle: float = 0.0,
    color: Tuple[int, int, int] = (0, 0, 0),
    opacity: float = 1.0,
) -> np.ndarray:
    """3. Solid Clean Blackout with color & opacity support."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    solid = np.full_like(roi, color, dtype=np.uint8)
    mask = create_mask(shape_type, h, w, angle=angle, feather=0.05)
    if opacity < 1.0:
        mask = mask * np.clip(opacity, 0.1, 1.0)

    image[y1:y2, x1:x2] = _blend_with_mask(roi, solid, mask)
    return image


def apply_frosted_glass(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    shape_type: str = "ellipse",
    angle: float = 0.0,
    feather: float = 0.20,
    blur_radius: int = 21,
    noise_intensity: int = 12,
) -> np.ndarray:
    """4. Textured Frosted Glass with displacement refraction."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    # Create frost displacement map
    rng = np.random.default_rng(42)
    noise_scale = max(2, noise_intensity)
    noise_x = (rng.random((h, w)) * (noise_scale * 2) - noise_scale).astype(np.float32)
    noise_y = (rng.random((h, w)) * (noise_scale * 2) - noise_scale).astype(np.float32)

    # Smooth noise
    noise_x = cv2.GaussianBlur(noise_x, (9, 9), 0)
    noise_y = cv2.GaussianBlur(noise_y, (9, 9), 0)

    grid_y, grid_x = np.mgrid[0:h, 0:w].astype(np.float32)
    map_x = np.clip(grid_x + noise_x, 0, w - 1)
    map_y = np.clip(grid_y + noise_y, 0, h - 1)

    refracted = cv2.remap(roi, map_x, map_y, interpolation=cv2.INTER_LINEAR)
    frosted = cv2.bilateralFilter(refracted, 9, 75, 75)
    k_blur = max(3, blur_radius if blur_radius % 2 == 1 else blur_radius + 1)
    frosted = cv2.GaussianBlur(frosted, (k_blur, k_blur), 0)

    # Add subtle icy shimmer tint
    ice_tint = np.full_like(frosted, (240, 230, 220), dtype=np.uint8)
    frosted = cv2.addWeighted(frosted, 0.85, ice_tint, 0.15, 0)

    mask = create_mask(shape_type, h, w, angle=angle, feather=feather)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, frosted, mask)
    return image


def apply_stamp(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    text: str = "CENSORED",
    border_color: Tuple[int, int, int] = (0, 0, 220),
    bg_color: Tuple[int, int, int] = (20, 20, 20),
    text_color: Tuple[int, int, int] = (255, 255, 255),
    angle: float = 0.0,
) -> np.ndarray:
    """5. Anime / Redacted Stamp Banner."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    bw = max(28, int((x2 - x1) * 1.05))
    bh = max(18, int(bw * 0.42))

    stamp_layer = np.zeros((bh, bw, 4), dtype=np.uint8)
    # Background
    cv2.rectangle(stamp_layer, (0, 0), (bw, bh), (*bg_color, 245), -1)
    # Border
    b_thickness = max(1, min(bw, bh) // 12)
    cv2.rectangle(stamp_layer, (0, 0), (bw, bh), (*border_color, 255), b_thickness)

    # Clean centered text
    clean_text = (text or "CENSORED").strip().upper()
    font = cv2.FONT_HERSHEY_DUPLEX
    font_scale = max(0.24, bw / (len(clean_text) * 15.0 + 8.0))
    t_thickness = max(1, int(font_scale * 1.8))
    (tw, th), _ = cv2.getTextSize(clean_text, font, font_scale, t_thickness)
    tx = max(2, (bw - tw) // 2)
    ty = min(bh - 2, (bh + th) // 2)
    cv2.putText(stamp_layer, clean_text, (tx, ty), font, font_scale, (*text_color, 255), t_thickness, cv2.LINE_AA)

    # Overlay stamp layer onto image at (cx, cy)
    bx1 = max(0, cx - bw // 2)
    by1 = max(0, cy - bh // 2)
    bx2 = min(image.shape[1], bx1 + bw)
    by2 = min(image.shape[0], by1 + bh)

    sw = bx2 - bx1
    sh = by2 - by1
    if sw > 0 and sh > 0:
        crop_stamp = stamp_layer[:sh, :sw]
        alpha = (crop_stamp[:, :, 3:4] / 255.0).astype(np.float32)
        rgb = crop_stamp[:, :, :3]
        target_roi = image[by1:by2, bx1:bx2]
        image[by1:by2, bx1:bx2] = (target_roi * (1.0 - alpha) + rgb * alpha).astype(np.uint8)

    return image


def apply_vignette(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    shape_type: str = "ellipse",
    angle: float = 0.0,
    strength: float = 0.95,
    feather: float = 0.35,
) -> np.ndarray:
    """6. Deep Radial Shadow Vignette."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    rcx, rcy = w / 2.0, h / 2.0
    yy, xx = np.ogrid[:h, :w]
    nx = (xx - rcx) / (w / 2.0 + 1e-5)
    ny = (yy - rcy) / (h / 2.0 + 1e-5)
    dist = np.sqrt(nx**2 + ny**2)

    # Vignette shadow factor
    shadow = np.clip(1.0 - dist, 0.0, 1.0) ** 1.5
    shadow_3c = np.repeat(shadow[:, :, np.newaxis], 3, axis=2)

    # Also apply heavy blur under the shadow
    ksize = max(3, int(min(w, h) * 0.5) | 1)
    blurred = cv2.GaussianBlur(roi, (ksize, ksize), 0)

    s_factor = np.clip(strength, 0.2, 1.0)
    darkened = (blurred.astype(np.float32) * (1.0 - shadow_3c * s_factor)).astype(np.uint8)

    mask = create_mask(shape_type, h, w, angle=angle, feather=feather)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, darkened, mask)
    return image


def apply_heart(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    color: Tuple[int, int, int] = (180, 105, 255),  # Hot Pink (BGR)
    outline: bool = True,
    outline_color: Tuple[int, int, int] = (255, 255, 255),
) -> np.ndarray:
    """7. Cute Glowing Heart Sticker."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    size = max(8, min(x2 - x1, y2 - y1) // 2)

    # Create heart polygon points using parametric formula
    t = np.linspace(0, 2 * np.pi, 60)
    hx = 16 * (np.sin(t) ** 3)
    hy = -(13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t))

    # Scale to bounding box
    scale_val = size / 16.0
    pts = np.column_stack((cx + hx * scale_val, cy + hy * scale_val)).astype(np.int32)

    # Draw filled heart with smooth antialiasing + white border
    cv2.fillPoly(image, [pts], color, cv2.LINE_AA)
    if outline:
        cv2.polylines(image, [pts], isClosed=True, color=outline_color, thickness=max(1, size // 10), lineType=cv2.LINE_AA)

    # Cute highlight dot
    cv2.circle(image, (int(cx - size * 0.35), int(cy - size * 0.3)), max(1, size // 6), (255, 255, 255), -1, cv2.LINE_AA)
    return image


def apply_star(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    color: Tuple[int, int, int] = (0, 215, 255),  # Gold (BGR)
    num_points: int = 8,
    aura_glow: bool = True,
) -> np.ndarray:
    """8. Anime Sparkle / Star Badge."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    r_outer = max(8, min(x2 - x1, y2 - y1) // 2)
    r_inner = r_outer * (0.35 if num_points == 4 else 0.45)

    n_pts = max(4, num_points)
    angles = np.linspace(0, 2 * np.pi, n_pts * 2, endpoint=False) - (np.pi / 2)
    pts = []
    for i, a in enumerate(angles):
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((int(cx + r * np.cos(a)), int(cy + r * np.sin(a))))

    pts_arr = np.array(pts, dtype=np.int32)
    # Draw glowing outer aura
    if aura_glow:
        cv2.circle(image, (cx, cy), int(r_outer * 1.15), (0, 160, 255), -1, cv2.LINE_AA)
    # Draw star
    cv2.fillPoly(image, [pts_arr], color, cv2.LINE_AA)
    cv2.polylines(image, [pts_arr], isClosed=True, color=(255, 255, 255), thickness=max(1, r_outer // 10), lineType=cv2.LINE_AA)
    return image


def apply_glitch(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    shape_type: str = "ellipse",
    angle: float = 0.0,
    shift_amount: int = 10,
    num_slices: int = 8,
    feather: float = 0.15,
) -> np.ndarray:
    """9. Cyberpunk RGB Channel Split & Scanline Slicing."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    shift = max(2, min(w // 3, shift_amount))
    b, g, r = cv2.split(roi)

    # Shift Blue channel left, Red channel right
    b_shift = np.roll(b, -shift, axis=1)
    r_shift = np.roll(r, shift, axis=1)
    glitched = cv2.merge([b_shift, g, r_shift])

    # Horizontal scanline glitch slices
    slices = max(2, num_slices)
    for i in range(slices):
        sy = int(i * (h / slices))
        sh = max(1, h // (slices * 2))
        rand_shift = int((np.sin(i * 3.5) * shift * 2))
        glitched[sy : sy + sh, :] = np.roll(glitched[sy : sy + sh, :], rand_shift, axis=1)

    mask = create_mask(shape_type, h, w, angle=angle, feather=feather)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, glitched, mask)
    return image


def apply_halftone(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    dot_spacing: int = 6,
    shape_type: str = "ellipse",
    angle: float = 0.0,
    dot_color: Tuple[int, int, int] = (20, 20, 20),
    bg_color: Tuple[int, int, int] = (255, 255, 255),
) -> np.ndarray:
    """10. Comic Book / Manga Dot Matrix Halftone."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    halftone = np.full((h, w, 3), bg_color, dtype=np.uint8)

    pitch = max(3, dot_spacing)
    grid_h = h // pitch
    grid_w = w // pitch
    trimmed_h = grid_h * pitch
    trimmed_w = grid_w * pitch

    if grid_h > 0 and grid_w > 0:
        trimmed = gray[:trimmed_h, :trimmed_w]
        blocks = trimmed.reshape(grid_h, pitch, grid_w, pitch)
        block_means = blocks.mean(axis=(1, 3))

        radii = ((1.0 - block_means / 255.0) * (pitch / 2.0) * 1.3).astype(np.int32)
        gy, gx = np.where(radii > 0)
        centers_x = gx * pitch + pitch // 2
        centers_y = gy * pitch + pitch // 2
        valid_radii = radii[radii > 0]

        for cx, cy, r in zip(centers_x, centers_y, valid_radii):
            cv2.circle(halftone, (int(cx), int(cy)), int(r), dot_color, -1, cv2.LINE_AA)

    mask = create_mask(shape_type, h, w, angle=angle, feather=0.15)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, halftone, mask)
    return image


def apply_neon(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    shape_type: str = "ellipse",
    angle: float = 0.0,
    primary_color: Tuple[int, int, int] = (255, 255, 0),    # Cyan in BGR
    secondary_color: Tuple[int, int, int] = (255, 0, 255),  # Magenta in BGR
    glow_radius: int = 25,
) -> np.ndarray:
    """11. Futuristic Cyber Neon Shield."""
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        return image

    roi = image[y1:y2, x1:x2]
    h, w = roi.shape[:2]
    if w == 0 or h == 0:
        return image

    k_blur = max(3, glow_radius if glow_radius % 2 == 1 else glow_radius + 1)
    blurred = cv2.GaussianBlur(roi, (k_blur, k_blur), 0)

    neon_layer = blurred.copy()
    cx, cy = w // 2, h // 2
    rx, ry = max(4, w // 2 - 2), max(4, h // 2 - 2)

    cv2.ellipse(neon_layer, (cx, cy), (rx, ry), angle, 0, 360, primary_color, max(1, min(w, h) // 10), cv2.LINE_AA)
    cv2.ellipse(neon_layer, (cx, cy), (max(2, rx // 2), max(2, ry // 2)), angle, 0, 360, secondary_color, -1, cv2.LINE_AA)
    neon_layer = cv2.GaussianBlur(neon_layer, (11, 11), 0)

    mask = create_mask(shape_type, h, w, angle=angle, feather=0.20)
    image[y1:y2, x1:x2] = _blend_with_mask(roi, neon_layer, mask)
    return image


# ==============================================================================
# MAIN APPLY CENSOR ROUTER
# ==============================================================================

def apply_censor(
    image: np.ndarray,
    detections: List[dict],
    style: str = "blur",
    scale: float = 1.0,
    margin: float = 0.0,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 16,
    adaptive_areola: bool = True,
    draw_labels: bool = False,
    style_options: Optional[dict] = None,
) -> np.ndarray:
    """
    Applies any of the 11+ censoring styles to the detected regions with rich per-style parameters.
    """
    output = image.copy()
    h_img, w_img = output.shape[:2]

    style_clean = style.lower().strip().replace("-", "_")
    opts = style_options or {}

    # Read overridden values from style_options if present
    eff_blur_radius = int(opts.get("blurRadius", blur_radius))
    eff_pixel_size = int(opts.get("pixelSize", pixel_size))
    eff_feather = float(opts.get("feather", feather))

    for det in detections:
        raw_box = det["box"]
        cls_name = det.get("class", "").lower()

        angle = 0.0
        if adaptive_areola and cls_name == "nipple":
            (cx, cy), (aw, ah), angle = detect_areola_boundary(image, raw_box)
            adj_w = max(4, int(aw * scale * (1.0 + margin * 2)))
            adj_h = max(4, int(ah * scale * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
        elif adaptive_areola and cls_name in ("vagina", "penis", "anus"):
            (cx, cy), (gw, gh), angle = detect_genital_boundary(image, raw_box)
            adj_w = max(6, int(gw * scale * (1.0 + margin * 2)))
            adj_h = max(8, int(gh * scale * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
        elif cls_name in ("vagina", "penis", "anus"):
            genital_scale = scale * 0.70 if scale == 1.0 else scale
            active_box = scale_box(raw_box, (h_img, w_img), scale=genital_scale, margin=margin)
        else:
            active_box = scale_box(raw_box, (h_img, w_img), scale=scale, margin=margin)

        # Route to chosen style with granular settings
        if style_clean in ("blur", "gaussian_blur"):
            output = apply_blur(output, active_box, radius=eff_blur_radius, shape_type=shape, angle=angle, feather=eff_feather)
        elif style_clean in ("pixelate", "mosaic", "pixel"):
            output = apply_pixelate(output, active_box, pixel_size=eff_pixel_size, shape_type=shape, angle=angle, feather=eff_feather)
        elif style_clean in ("blackout", "solid", "black", "circle_black"):
            bo_color = hex_to_bgr(opts.get("blackoutColor"), (0, 0, 0))
            bo_opacity = float(opts.get("blackoutOpacity", 1.0))
            output = apply_blackout(output, active_box, shape_type=shape, angle=angle, color=bo_color, opacity=bo_opacity)
        elif style_clean in ("frosted_glass", "glass", "frost"):
            frost_noise = int(opts.get("frostNoise", 12))
            output = apply_frosted_glass(output, active_box, shape_type=shape, angle=angle, feather=eff_feather, blur_radius=eff_blur_radius, noise_intensity=frost_noise)
        elif style_clean in ("stamp", "censored", "redacted", "badge"):
            st_text = str(opts.get("stampText", "CENSORED"))
            st_border = hex_to_bgr(opts.get("stampColor"), (0, 0, 220))
            st_bg = hex_to_bgr(opts.get("stampBgColor"), (20, 20, 20))
            st_text_c = hex_to_bgr(opts.get("stampTextColor"), (255, 255, 255))
            st_angle = float(opts.get("stampAngle", angle))
            output = apply_stamp(output, active_box, text=st_text, border_color=st_border, bg_color=st_bg, text_color=st_text_c, angle=st_angle)
        elif style_clean in ("vignette", "shadow", "halo"):
            vig_strength = float(opts.get("vignetteStrength", 0.95))
            output = apply_vignette(output, active_box, shape_type=shape, angle=angle, strength=vig_strength, feather=eff_feather)
        elif style_clean in ("heart", "pink_heart"):
            ht_color = hex_to_bgr(opts.get("heartColor"), (180, 105, 255))
            ht_outline = bool(opts.get("heartOutline", True))
            output = apply_heart(output, active_box, color=ht_color, outline=ht_outline)
        elif style_clean in ("star", "sparkle", "gold_star"):
            st_color = hex_to_bgr(opts.get("starColor"), (0, 215, 255))
            st_pts = int(opts.get("starPoints", 8))
            st_aura = bool(opts.get("starAura", True))
            output = apply_star(output, active_box, color=st_color, num_points=st_pts, aura_glow=st_aura)
        elif style_clean in ("glitch", "cyber_glitch", "rgb_shift"):
            g_shift = int(opts.get("glitchShift", 10))
            g_slices = int(opts.get("glitchSlices", 8))
            output = apply_glitch(output, active_box, shape_type=shape, angle=angle, shift_amount=g_shift, num_slices=g_slices, feather=eff_feather)
        elif style_clean in ("halftone", "manga", "dot_matrix", "comic"):
            ht_pitch = int(opts.get("dotSpacing", 6))
            ht_dot_c = hex_to_bgr(opts.get("dotColor"), (20, 20, 20))
            output = apply_halftone(output, active_box, dot_spacing=ht_pitch, shape_type=shape, angle=angle, dot_color=ht_dot_c)
        elif style_clean in ("neon", "cyber", "hologram", "shield"):
            ne_prim = hex_to_bgr(opts.get("neonColor"), (255, 255, 0))
            ne_sec = hex_to_bgr(opts.get("neonSecondaryColor"), (255, 0, 255))
            ne_glow = int(opts.get("glowIntensity", 25))
            output = apply_neon(output, active_box, shape_type=shape, angle=angle, primary_color=ne_prim, secondary_color=ne_sec, glow_radius=ne_glow)
        else:
            output = apply_blur(output, active_box, radius=eff_blur_radius, shape_type=shape, angle=angle, feather=eff_feather)

        if draw_labels:
            x1, y1, x2, y2 = active_box
            conf = det.get("conf", 0.0)
            text = f"{cls_name} ({conf:.2f})"
            cv2.rectangle(output, (x1, y1), (x2, y2), (0, 140, 255), 1)
            cv2.putText(
                output,
                text,
                (x1 + 2, max(12, y1 - 2)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.35,
                (0, 140, 255),
                1,
                cv2.LINE_AA,
            )

    return output
