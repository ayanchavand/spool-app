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
    "debug",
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
    min_scale: float = 0.20,
    max_scale: float = 0.65,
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
    fallback_size = (max(4, int(w * 0.45)), max(4, int(h * 0.45)))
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

    # Adaptive shadow suppression: use ROI luminance distribution instead of fixed threshold
    # to avoid suppressing actual anatomy on darker skin tones (fix for diverse pigmentation)
    shadow_thresh = max(25, float(np.percentile(l_chan, 8)))
    shadow_mask = l_chan < shadow_thresh

    # Adaptive chroma channel weighting based on per-channel variance within the ROI.
    # Automatically shifts weight to whichever channel provides strongest discrimination
    # instead of fixed weights that assume warm/reddish pigmentation.
    a_var = float(a_chan.var()) + 1e-5
    cr_var = float(cr_chan.var()) + 1e-5
    b_var = float(b_chan.var()) + 1e-5
    total_var = a_var + cr_var + b_var
    w_a = a_var / total_var
    w_cr = cr_var / total_var
    w_b = b_var / total_var
    chroma = (a_chan * w_a) + (cr_chan * w_cr) + (b_chan * w_b)
    chroma[shadow_mask] = chroma.min()

    k = max(3, int(min(w, h) * 0.15) | 1)
    chroma_smooth = cv2.GaussianBlur(chroma, (k, k), 0)

    # Center-weighted distance penalty to prefer detections near the box interior
    rcx, rcy = w // 2, h // 2
    yy, xx = np.ogrid[:h, :w]
    norm_dist = np.sqrt(((xx - rcx) / (w / 2.0 + 1e-5)) ** 2 + ((yy - rcy) / (h / 2.0 + 1e-5)) ** 2)

    # Stronger center bias (0.55) to trust the YOLO box center and resist edge outliers
    center_score = chroma_smooth - norm_dist * (chroma_smooth.max() - chroma_smooth.min() + 1e-5) * 0.55
    peak_y, peak_x = np.unravel_index(np.argmax(center_score), center_score.shape)

    # Refine peak with local gaussian-weighted centroid to stabilize position
    refine_r = max(3, min(w, h) // 6)
    py0 = max(0, peak_y - refine_r)
    py1 = min(h, peak_y + refine_r + 1)
    px0 = max(0, peak_x - refine_r)
    px1 = min(w, peak_x + refine_r + 1)
    local_score = center_score[py0:py1, px0:px1]
    local_score = local_score - local_score.min()
    local_sum = local_score.sum()
    if local_sum > 1e-5:
        lyy, lxx = np.mgrid[:local_score.shape[0], :local_score.shape[1]]
        peak_x = int(round(np.clip(px0 + (lxx * local_score).sum() / local_sum, 0, w - 1)))
        peak_y = int(round(np.clip(py0 + (lyy * local_score).sum() / local_sum, 0, h - 1)))

    # Neighborhood-averaged peak color for stability on JPEG-compressed images
    # instead of relying on a single pixel that may be a compression artifact
    peak_pad = max(2, min(w, h) // 20)
    npy0 = max(0, peak_y - peak_pad)
    npy1 = min(h, peak_y + peak_pad + 1)
    npx0 = max(0, peak_x - peak_pad)
    npx1 = min(w, peak_x + peak_pad + 1)
    peak_color = lab[npy0:npy1, npx0:npx1].astype(np.float32).mean(axis=(0, 1))
    color_dist = np.sqrt(np.sum((lab.astype(np.float32) - peak_color) ** 2, axis=2))
    r_dist = np.sqrt(((xx - peak_x) / (w / 2.0 + 1e-5)) ** 2 + ((yy - peak_y) / (h / 2.0 + 1e-5)) ** 2)

    # Adaptive areola mask percentile: higher chroma contrast allows tighter threshold,
    # lower contrast (e.g. large areolae blending with skin) needs wider inclusion
    chroma_range = float(chroma_smooth.max() - chroma_smooth.min())
    chroma_mean = float(chroma_smooth.mean()) + 1e-5
    contrast_ratio = chroma_range / chroma_mean
    adaptive_percentile = float(np.clip(20 + contrast_ratio * 8, 20, 45))
    areola_mask = (color_dist < np.percentile(color_dist, adaptive_percentile)) & (r_dist < 0.70)

    if np.sum(areola_mask) > 8:
        mask_u8 = (areola_mask * 255).astype(np.uint8)
        cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if cnts:
            largest = max(cnts, key=cv2.contourArea)
            if len(largest) >= 5 and cv2.contourArea(largest) > 6:
                (ecx, ecy), (ew, eh), angle = cv2.fitEllipse(largest)
                ew = float(np.clip(ew * 1.02, max(4.0, w * min_scale), w * max_scale))
                eh = float(np.clip(eh * 1.02, max(4.0, h * min_scale), h * max_scale))
                # Blend ellipse center with chroma peak (60% peak, 40% ellipse)
                # to prevent partial contours from dragging center off-nipple
                blend_x = peak_x * 0.6 + ecx * 0.4
                blend_y = peak_y * 0.6 + ecy * 0.4
                abs_cx = int(np.clip(x1 + blend_x, x1, x2))
                abs_cy = int(np.clip(y1 + blend_y, y1, y2))
                return (abs_cx, abs_cy), (int(ew), int(eh)), float(angle)

    ew = max(4, int(w * 0.45))
    eh = max(4, int(h * 0.45))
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
    ycrcb = cv2.cvtColor(roi, cv2.COLOR_BGR2YCrCb)
    l_chan = lab[:, :, 0].astype(np.float32)
    a_chan = lab[:, :, 1].astype(np.float32)
    cr_chan = ycrcb[:, :, 1].astype(np.float32)

    # Genital cleft/mucosa: combination of redness (a* + Cr) and central shadow/depth
    chroma = (a_chan * 0.50) + (cr_chan * 0.25) - (l_chan * 0.25)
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


def localize_make_love_cleft(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    min_scale: float = 0.20,
    max_scale: float = 0.60,
) -> Tuple[Tuple[int, int], Tuple[int, int], float]:
    """
    Localizes the high-contrast contact/cleft junction inside a broad 'make_love' bounding box
    using LAB chrominance and shadow valley detection, preventing full-body obscuration.
    Returns (center, (width, height), angle).
    """
    x1, y1, x2, y2 = box
    h_img, w_img = image.shape[:2]

    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w_img, x2), min(h_img, y2)
    w, h = x2 - x1, y2 - y1

    fallback_center = (int((x1 + x2) / 2), int((y1 + y2) / 2))
    fallback_size = (max(12, int(w * 0.35)), max(12, int(h * 0.35)))
    fallback_angle = 0.0

    if w < 16 or h < 16:
        return fallback_center, fallback_size, fallback_angle

    roi = image[y1:y2, x1:x2]
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB)
    l_chan = lab[:, :, 0].astype(np.float32)
    a_chan = lab[:, :, 1].astype(np.float32)
    b_chan = lab[:, :, 2].astype(np.float32)

    # In sexual contact areas, skin contact produces increased redness (a*) and depth shadow/creases (inverted L)
    saliency = (a_chan * 0.60) + (b_chan * 0.15) - (l_chan * 0.25)

    k = max(5, int(min(w, h) * 0.10) | 1)
    saliency_smooth = cv2.GaussianBlur(saliency, (k, k), 0)

    # Center bias to trust the central interaction zone of the box
    rcx, rcy = w // 2, h // 2
    yy, xx = np.ogrid[:h, :w]
    dist = np.sqrt(((xx - rcx) / (w / 2.0 + 1e-5)) ** 2 + ((yy - rcy) / (h / 2.0 + 1e-5)) ** 2)

    score = saliency_smooth - dist * (saliency_smooth.max() - saliency_smooth.min() + 1e-5) * 0.35
    peak_y, peak_x = np.unravel_index(np.argmax(score), score.shape)

    peak_color = lab[peak_y, peak_x].astype(np.float32)
    color_dist = np.sqrt(np.sum((lab.astype(np.float32) - peak_color) ** 2, axis=2))
    r_dist = np.sqrt(((xx - peak_x) / (w / 2.0 + 1e-5)) ** 2 + ((yy - peak_y) / (h / 2.0 + 1e-5)) ** 2)

    cleft_mask = (color_dist < np.percentile(color_dist, 30)) & (r_dist < 0.60)

    if np.sum(cleft_mask) > 15:
        mask_u8 = (cleft_mask * 255).astype(np.uint8)
        cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if cnts:
            largest = max(cnts, key=cv2.contourArea)
            if len(largest) >= 5 and cv2.contourArea(largest) > 15:
                (ecx, ecy), (ew, eh), angle = cv2.fitEllipse(largest)
                ew = float(np.clip(ew * 1.05, max(8.0, w * min_scale), w * max_scale))
                eh = float(np.clip(eh * 1.05, max(8.0, h * min_scale), h * max_scale))
                abs_cx = int(np.clip(x1 + ecx, x1, x2))
                abs_cy = int(np.clip(y1 + ecy, y1, y2))
                return (abs_cx, abs_cy), (int(ew), int(eh)), float(angle)

    abs_cx = int(np.clip(x1 + peak_x, x1, x2))
    abs_cy = int(np.clip(y1 + peak_y, y1, y2))
    return (abs_cx, abs_cy), (max(12, int(w * 0.35)), max(12, int(h * 0.35))), 0.0


def fuse_insertion_detections(
    detections: List[dict],
    image_shape: Tuple[int, int],
    proximity_thresh: int = 35,
) -> List[dict]:
    """
    Detects interacting genital pairs (penis + vagina, penis + anus) that are adjacent
    or overlapping, merging them into a unified synthetic 'insertion' detection with an
    aligned contact angle and suppressing the redundant individual/scene boxes.
    """
    if len(detections) < 2:
        return detections

    h_img, w_img = image_shape[:2]
    suppressed_indices = set()
    synthetic_dets = []

    primary_pairs = [
        ("penis", "vagina"),
        ("penis", "anus"),
    ]

    for i in range(len(detections)):
        for j in range(i + 1, len(detections)):
            d1 = detections[i]
            d2 = detections[j]
            c1 = d1.get("class", "").lower()
            c2 = d2.get("class", "").lower()

            is_match = False
            for p1, p2 in primary_pairs:
                if (c1 == p1 and c2 == p2) or (c1 == p2 and c2 == p1):
                    is_match = True
                    break

            if not is_match:
                continue

            b1 = d1["box"]
            b2 = d2["box"]

            cx1 = (b1[0] + b1[2]) / 2.0
            cy1 = (b1[1] + b1[3]) / 2.0
            cx2 = (b2[0] + b2[2]) / 2.0
            cy2 = (b2[1] + b2[3]) / 2.0

            w1, h1 = b1[2] - b1[0], b1[3] - b1[1]
            w2, h2 = b2[2] - b2[0], b2[3] - b2[1]

            # Calculate box distance between edges
            dx = max(0, max(b1[0], b2[0]) - min(b1[2], b2[2]))
            dy = max(0, max(b1[1], b2[1]) - min(b1[3], b2[3]))
            dist = math.hypot(dx, dy)

            # Check if boxes intersect or are close
            if dist <= proximity_thresh:
                # Suppress the redundant individual pair boxes
                suppressed_indices.add(i)
                suppressed_indices.add(j)

                # Compute junction bridge box
                j_cx = int((cx1 + cx2) / 2.0)
                j_cy = int((cy1 + cy2) / 2.0)

                # Compute junction span covering the contact area
                j_w = max(24, int(min(w1, w2) * 0.85 + abs(cx1 - cx2) * 0.45))
                j_h = max(24, int(min(h1, h2) * 0.85 + abs(cy1 - cy2) * 0.45))

                # Compute contact angle between the two objects
                angle_rad = math.atan2(cy2 - cy1, cx2 - cx1)
                angle_deg = math.degrees(angle_rad)

                jx1 = max(0, j_cx - j_w // 2)
                jy1 = max(0, j_cy - j_h // 2)
                jx2 = min(w_img, j_cx + j_w // 2)
                jy2 = min(h_img, j_cy + j_h // 2)

                if jx2 > jx1 and jy2 > jy1:
                    synthetic_dets.append({
                        "box": (jx1, jy1, jx2, jy2),
                        "class": "insertion",
                        "conf": max(d1.get("conf", 0.0), d2.get("conf", 0.0)),
                        "angle": angle_deg,
                    })

    # Filter out suppressed individual pair detections
    retained_dets = [d for idx, d in enumerate(detections) if idx not in suppressed_indices]

    # Combine and suppress redundant macro make_love if specific genital/insertion is present
    all_combined = retained_dets + synthetic_dets
    final_dets = []

    has_specific_genitals = any(
        d.get("class", "").lower() in ("penis", "vagina", "anus", "insertion")
        for d in all_combined
    )

    for d in all_combined:
        cls = d.get("class", "").lower()
        if cls == "make_love" and has_specific_genitals:
            # Suppress broad make_love box in favor of the specific genital/insertion box
            b_ml = d["box"]
            overlaps_genital = False
            for other in all_combined:
                if other.get("class", "").lower() in ("penis", "vagina", "anus", "insertion"):
                    b_oth = other["box"]
                    ix1 = max(b_ml[0], b_oth[0])
                    iy1 = max(b_ml[1], b_oth[1])
                    ix2 = min(b_ml[2], b_oth[2])
                    iy2 = min(b_ml[3], b_oth[3])
                    if ix2 > ix1 and iy2 > iy1:
                        overlaps_genital = True
                        break
            if overlaps_genital:
                continue
        final_dets.append(d)

    return final_dets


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


def apply_debug(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    cls_name: str = "",
    conf: float = 0.0,
    raw_box: Optional[Tuple[int, int, int, int]] = None,
    adaptive_areola: bool = True,
) -> np.ndarray:
    """12. Debug Diagnostic Overlay — visualizes detection boundaries for tuning.

    Draws:
    - Raw YOLO detection box (blue dashed)
    - Active censor box (yellow)
    - Chroma peak point (red crosshair)
    - Areola/genital contour mask outline (green)
    - Fitted ellipse boundary (cyan)
    - Final blended center (magenta dot)
    - Class name, confidence, and computed angle label
    """
    h_img, w_img = image.shape[:2]
    det_box = raw_box if raw_box else box

    # --- 1. Raw YOLO box (blue dashed) ---
    bx1, by1, bx2, by2 = det_box
    # Simulate dashes by drawing short segments
    dash_len = max(4, min(bx2 - bx1, by2 - by1) // 12)
    for edge_pts in [
        ((bx1, by1), (bx2, by1)),  # top
        ((bx2, by1), (bx2, by2)),  # right
        ((bx2, by2), (bx1, by2)),  # bottom
        ((bx1, by2), (bx1, by1)),  # left
    ]:
        p0, p1 = edge_pts
        length = max(abs(p1[0] - p0[0]), abs(p1[1] - p0[1]))
        n_dashes = max(1, length // (dash_len * 2))
        for d in range(n_dashes):
            t0 = d / n_dashes
            t1 = min(1.0, (d + 0.5) / n_dashes)
            sp = (int(p0[0] + (p1[0] - p0[0]) * t0), int(p0[1] + (p1[1] - p0[1]) * t0))
            ep = (int(p0[0] + (p1[0] - p0[0]) * t1), int(p0[1] + (p1[1] - p0[1]) * t1))
            cv2.line(image, sp, ep, (255, 160, 40), 1, cv2.LINE_AA)

    # --- 2. Active censor box (yellow solid) ---
    ax1, ay1, ax2, ay2 = box
    cv2.rectangle(image, (ax1, ay1), (ax2, ay2), (0, 255, 255), 2, cv2.LINE_AA)

    # --- 3. Run boundary detection and draw diagnostics ---
    angle = 0.0
    peak_abs = ((det_box[0] + det_box[2]) // 2, (det_box[1] + det_box[3]) // 2)
    center_abs = peak_abs
    ellipse_info = None
    contour_pts = None

    if adaptive_areola and cls_name == "nipple":
        # Re-run areola boundary internals for visualization
        dx1, dy1, dx2, dy2 = det_box
        dx1, dy1 = max(0, dx1), max(0, dy1)
        dx2, dy2 = min(w_img, dx2), min(h_img, dy2)
        dw, dh = dx2 - dx1, dy2 - dy1

        if dw >= 6 and dh >= 6:
            roi = image[dy1:dy2, dx1:dx2]
            lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB)
            ycrcb = cv2.cvtColor(roi, cv2.COLOR_BGR2YCrCb)

            l_chan = lab[:, :, 0].astype(np.float32)
            a_chan = lab[:, :, 1].astype(np.float32)
            b_chan = lab[:, :, 2].astype(np.float32)
            cr_chan = ycrcb[:, :, 1].astype(np.float32)

            shadow_mask = l_chan < 45
            chroma = (a_chan * 0.55) + (cr_chan * 0.35) + (b_chan * 0.10)
            chroma[shadow_mask] = chroma.min()

            k = max(3, int(min(dw, dh) * 0.15) | 1)
            chroma_smooth = cv2.GaussianBlur(chroma, (k, k), 0)

            rcx, rcy = dw // 2, dh // 2
            yy, xx = np.ogrid[:dh, :dw]
            norm_dist = np.sqrt(((xx - rcx) / (dw / 2.0 + 1e-5)) ** 2 + ((yy - rcy) / (dh / 2.0 + 1e-5)) ** 2)
            center_score = chroma_smooth - norm_dist * (chroma_smooth.max() - chroma_smooth.min() + 1e-5) * 0.55
            raw_peak_y, raw_peak_x = np.unravel_index(np.argmax(center_score), center_score.shape)

            # Draw raw peak (small red dot)
            cv2.circle(image, (dx1 + raw_peak_x, dy1 + raw_peak_y), 3, (0, 0, 255), -1, cv2.LINE_AA)

            # Local centroid refinement
            refine_r = max(3, min(dw, dh) // 6)
            py0 = max(0, raw_peak_y - refine_r)
            py1 = min(dh, raw_peak_y + refine_r + 1)
            px0 = max(0, raw_peak_x - refine_r)
            px1 = min(dw, raw_peak_x + refine_r + 1)
            local_score = center_score[py0:py1, px0:px1]
            local_score = local_score - local_score.min()
            local_sum = local_score.sum()
            peak_x, peak_y = raw_peak_x, raw_peak_y
            if local_sum > 1e-5:
                lyy, lxx = np.mgrid[:local_score.shape[0], :local_score.shape[1]]
                peak_x = int(round(np.clip(px0 + (lxx * local_score).sum() / local_sum, 0, dw - 1)))
                peak_y = int(round(np.clip(py0 + (lyy * local_score).sum() / local_sum, 0, dh - 1)))

            # Draw refined peak (red crosshair)
            peak_abs = (dx1 + peak_x, dy1 + peak_y)
            cross_r = max(4, min(dw, dh) // 8)
            cv2.line(image, (peak_abs[0] - cross_r, peak_abs[1]), (peak_abs[0] + cross_r, peak_abs[1]), (0, 0, 255), 2, cv2.LINE_AA)
            cv2.line(image, (peak_abs[0], peak_abs[1] - cross_r), (peak_abs[0], peak_abs[1] + cross_r), (0, 0, 255), 2, cv2.LINE_AA)

            # Areola contour
            peak_color = lab[peak_y, peak_x].astype(np.float32)
            color_dist = np.sqrt(np.sum((lab.astype(np.float32) - peak_color) ** 2, axis=2))
            r_dist = np.sqrt(((xx - peak_x) / (dw / 2.0 + 1e-5)) ** 2 + ((yy - peak_y) / (dh / 2.0 + 1e-5)) ** 2)
            areola_mask = (color_dist < np.percentile(color_dist, 25)) & (r_dist < 0.70)

            if np.sum(areola_mask) > 8:
                mask_u8 = (areola_mask * 255).astype(np.uint8)
                cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                if cnts:
                    largest = max(cnts, key=cv2.contourArea)
                    # Draw areola contour (green) offset to absolute coords
                    shifted = largest.copy()
                    shifted[:, :, 0] += dx1
                    shifted[:, :, 1] += dy1
                    cv2.drawContours(image, [shifted], -1, (0, 255, 0), 1, cv2.LINE_AA)
                    contour_pts = shifted

                    if len(largest) >= 5 and cv2.contourArea(largest) > 6:
                        (ecx, ecy), (ew, eh), angle = cv2.fitEllipse(largest)

                        # Draw fitted ellipse (cyan)
                        abs_ecx = int(dx1 + ecx)
                        abs_ecy = int(dy1 + ecy)
                        cv2.ellipse(image, (abs_ecx, abs_ecy), (int(ew / 2), int(eh / 2)), angle, 0, 360, (255, 255, 0), 1, cv2.LINE_AA)
                        ellipse_info = (abs_ecx, abs_ecy, ew, eh, angle)

                        # Draw blended center (magenta)
                        blend_x = peak_x * 0.6 + ecx * 0.4
                        blend_y = peak_y * 0.6 + ecy * 0.4
                        center_abs = (int(np.clip(dx1 + blend_x, dx1, dx2)), int(np.clip(dy1 + blend_y, dy1, dy2)))
                        cv2.circle(image, center_abs, 5, (255, 0, 255), -1, cv2.LINE_AA)
                        cv2.circle(image, center_abs, 7, (255, 255, 255), 1, cv2.LINE_AA)

    elif adaptive_areola and cls_name in ("vagina", "penis", "anus"):
        (gcx, gcy), (gw, gh), angle = detect_genital_boundary(image, det_box)
        center_abs = (gcx, gcy)
        # Draw genital boundary ellipse (cyan)
        cv2.ellipse(image, (gcx, gcy), (max(2, gw // 2), max(2, gh // 2)), angle, 0, 360, (255, 255, 0), 1, cv2.LINE_AA)
        cv2.circle(image, center_abs, 5, (255, 0, 255), -1, cv2.LINE_AA)

    # --- 4. Label ---
    label_parts = [cls_name.upper()]
    if conf > 0:
        label_parts.append(f"{conf:.2f}")
    if angle != 0:
        label_parts.append(f"{angle:.0f}°")
    label = " | ".join(label_parts)

    font = cv2.FONT_HERSHEY_SIMPLEX
    font_scale = max(0.35, min(ax2 - ax1, ay2 - ay1) / 200.0)
    t_thick = max(1, int(font_scale * 1.5))
    (tw, th), _ = cv2.getTextSize(label, font, font_scale, t_thick)

    # Background bar for readability
    lx = ax1
    ly = max(0, ay1 - th - 8)
    cv2.rectangle(image, (lx, ly), (lx + tw + 6, ly + th + 6), (0, 0, 0), -1)
    cv2.putText(image, label, (lx + 3, ly + th + 3), font, font_scale, (0, 255, 255), t_thick, cv2.LINE_AA)

    # --- 5. Legend (bottom-left of active box) ---
    legend_items = [
        ((255, 160, 40), "YOLO Box"),
        ((0, 255, 255), "Active Box"),
        ((0, 0, 255), "Chroma Peak"),
        ((0, 255, 0), "Contour"),
        ((255, 255, 0), "Fit Ellipse"),
        ((255, 0, 255), "Blend Center"),
    ]
    legend_y = ay2 + 14
    for color, name in legend_items:
        if legend_y + 12 > h_img:
            break
        cv2.circle(image, (ax1 + 6, legend_y), 3, color, -1, cv2.LINE_AA)
        cv2.putText(image, name, (ax1 + 14, legend_y + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.30, color, 1, cv2.LINE_AA)
        legend_y += 14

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

    # Pre-process detections with geometric insertion & proximity fusion
    effective_detections = fuse_insertion_detections(detections, (h_img, w_img))

    for det in effective_detections:
        raw_box = det["box"]
        cls_name = det.get("class", "").lower()

        angle = float(det.get("angle", 0.0))
        if adaptive_areola and cls_name == "nipple":
            (cx, cy), (aw, ah), angle = detect_areola_boundary(image, raw_box)
            adj_w = max(4, int(aw * (1.0 + margin * 2)))
            adj_h = max(4, int(ah * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
        elif adaptive_areola and cls_name in ("vagina", "penis", "anus"):
            (cx, cy), (gw, gh), angle = detect_genital_boundary(image, raw_box)
            adj_w = max(6, int(gw * (1.0 + margin * 2)))
            adj_h = max(8, int(gh * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
        elif cls_name in ("insertion", "junction"):
            # Synthetic insertion junction detection
            (cx, cy), (iw, ih), detected_angle = detect_genital_boundary(image, raw_box)
            if "angle" not in det:
                angle = detected_angle
            adj_w = max(10, int(iw * (1.0 + margin * 2)))
            adj_h = max(10, int(ih * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
        elif cls_name == "make_love":
            (cx, cy), (mw, mh), angle = localize_make_love_cleft(image, raw_box)
            adj_w = max(12, int(mw * (1.0 + margin * 2)))
            adj_h = max(12, int(mh * (1.0 + margin * 2)))

            x1 = max(0, cx - adj_w // 2)
            y1 = max(0, cy - adj_h // 2)
            x2 = min(w_img, cx + adj_w // 2)
            y2 = min(h_img, cy + adj_h // 2)
            active_box = (x1, y1, x2, y2)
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
        elif style_clean in ("debug", "diag", "diagnostic"):
            output = apply_debug(output, active_box, cls_name=cls_name, conf=det.get("conf", 0.0), raw_box=raw_box, adaptive_areola=adaptive_areola)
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
