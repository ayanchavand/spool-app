#!/usr/bin/env python3
"""
EraX NSFW Censor CLI
A fast, CUDA-accelerated command-line tool to detect and censor sensitive content in images.
Supports 11+ creative censoring styles and multi-style showcase generation.
"""

import argparse
import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Callable, Dict, List, Optional, Set, Tuple
from concurrent.futures import ThreadPoolExecutor, as_completed

# Ensure Windows PyTorch CUDA DLLs can be loaded properly
if sys.platform == "win32":
    sp = Path(sys.prefix) / "Lib" / "site-packages"
    torch_lib = sp / "torch" / "lib"
    if torch_lib.exists():
        os.add_dll_directory(str(torch_lib))
    nvidia_dir = sp / "nvidia"
    if nvidia_dir.exists():
        for root, dirs, files in os.walk(nvidia_dir):
            if any(f.endswith(".dll") for f in files):
                os.add_dll_directory(root)

import cv2
import numpy as np
import torch
from ultralytics import YOLO

# Rich styling
try:
    from rich.console import Console
    from rich.panel import Panel
    from rich.table import Table
    console = Console()
    HAS_RICH = True
except ImportError:
    console = None
    HAS_RICH = False

from censor_engine import (
    AVAILABLE_STYLES,
    apply_censor,
)
from model_manager import (
    CLASS_NAMES,
    DEFAULT_MODELS_DIR,
    TARGET_PRESETS,
    get_model_path,
    parse_class_conf,
    resolve_target_classes,
)

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tiff", ".tif"}


def print_banner():
    title = "[bold magenta]EraX NSFW Image Censor CLI[/bold magenta] [cyan](CUDA Accelerated)[/cyan]"
    subtitle = "Fast, local AI-powered censoring with 11+ creative styles"
    if HAS_RICH:
        console.print(Panel.fit(f"{title}\n[dim]{subtitle}[/dim]", border_style="bright_blue"))
    else:
        print("=" * 60)
        print("EraX NSFW Image Censor CLI (CUDA Accelerated)")
        print("=" * 60)


def nms_boxes(
    detections: List[dict],
    iou_thresh: float = 0.35,
    agnostic: bool = False,
) -> List[dict]:
    """
    Applies Non-Maximum Suppression to merge/suppress overlapping detection boxes.
    Uses continuous coordinate geometry (x2 - x1, y2 - y1) matching YOLO continuous predictions.
    """
    if len(detections) <= 1:
        return detections

    boxes = np.array([d["box"] for d in detections], dtype=np.float32)
    scores = np.array([d["conf"] for d in detections], dtype=np.float32)
    classes = [d.get("class", "") for d in detections]

    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = scores.argsort()[::-1]

    keep_indices = []
    while order.size > 0:
        i = order[0]
        keep_indices.append(i)

        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        w = np.maximum(0.0, xx2 - xx1)
        h = np.maximum(0.0, yy2 - yy1)
        inter = w * h
        ovr = inter / (areas[i] + areas[order[1:]] - inter + 1e-6)

        if agnostic:
            suppress = ovr > iou_thresh
        else:
            same_cls_mask = np.array([classes[j] == classes[i] for j in order[1:]])
            suppress = np.logical_and(ovr > iou_thresh, same_cls_mask)

        inds = np.where(~suppress)[0]
        order = order[inds + 1]

    return [detections[k] for k in keep_indices]


def detect_nsfw(
    model: YOLO,
    image_bgr: np.ndarray,
    target_classes: Set[str],
    conf_threshold: float = 0.15,
    class_conf: Optional[Dict[str, float]] = None,
    iou_threshold: float = 0.40,
    imgsz: int = 960,
    augment: bool = False,
    agnostic_nms: bool = False,
    max_det: int = 300,
    device: str = "cuda",
) -> List[dict]:
    """
    Runs YOLO inference on a single image and filters detections by target classes
    with sub-pixel bounding box precision, strict image clamping, and optional per-class thresholds.
    """
    # Calculate lowest confidence threshold for model.predict to avoid premature filtering
    min_model_conf = conf_threshold
    if class_conf:
        active_confs = [class_conf[c] for c in target_classes if c in class_conf]
        if active_confs:
            min_model_conf = min(conf_threshold, min(active_confs))

    results = model.predict(
        source=image_bgr,
        conf=min_model_conf,
        iou=iou_threshold,
        imgsz=imgsz,
        augment=augment,
        agnostic_nms=agnostic_nms,
        max_det=max_det,
        device=device,
        verbose=False,
    )

    matched_detections = []
    if not results or len(results) == 0:
        return matched_detections

    result = results[0]
    boxes = result.boxes

    if boxes is None or len(boxes) == 0:
        return matched_detections

    names = result.names if hasattr(result, "names") else {}
    h_img, w_img = image_bgr.shape[:2]

    for box in boxes:
        cls_id = int(box.cls[0].item())
        cls_name = names.get(cls_id, CLASS_NAMES[cls_id] if cls_id < len(CLASS_NAMES) else str(cls_id))
        cls_name_clean = cls_name.lower().strip()
        conf = float(box.conf[0].item())

        # Check per-class confidence threshold
        required_conf = class_conf.get(cls_name_clean, conf_threshold) if class_conf else conf_threshold
        if conf < required_conf:
            continue

        if cls_name_clean in target_classes:
            coords = box.xyxy[0].cpu().numpy()
            x1 = int(round(np.clip(float(coords[0]), 0, w_img)))
            y1 = int(round(np.clip(float(coords[1]), 0, h_img)))
            x2 = int(round(np.clip(float(coords[2]), 0, w_img)))
            y2 = int(round(np.clip(float(coords[3]), 0, h_img)))

            if x2 > x1 and y2 > y1:
                matched_detections.append({
                    "box": (x1, y1, x2, y2),
                    "class": cls_name_clean,
                    "conf": conf,
                })

    return nms_boxes(matched_detections, iou_thresh=iou_threshold, agnostic=agnostic_nms)


def save_image_high_quality(path: Path, image: np.ndarray) -> bool:
    """Saves image to disk ensuring maximum 100% output quality for webp, jpg, and png."""
    path.parent.mkdir(parents=True, exist_ok=True)
    suffix = path.suffix.lower()
    params = []
    if suffix in (".jpg", ".jpeg"):
        params = [cv2.IMWRITE_JPEG_QUALITY, 100]
    elif suffix == ".webp":
        params = [cv2.IMWRITE_WEBP_QUALITY, 100]
    elif suffix == ".png":
        params = [cv2.IMWRITE_PNG_COMPRESSION, 1]
    return cv2.imwrite(str(path), image, params)


def process_image(
    image_path: Path,
    output_path: Path,
    model: YOLO,
    target_classes: Set[str],
    style: str = "blur",
    scale: float = 1.0,
    margin: float = 0.12,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 18,
    conf_threshold: float = 0.15,
    class_conf: Optional[Dict[str, float]] = None,
    iou_threshold: float = 0.40,
    imgsz: int = 960,
    augment: bool = False,
    agnostic_nms: bool = False,
    max_det: int = 300,
    device: str = "cuda",
    adaptive_areola: bool = True,
    draw_labels: bool = False,
    style_options: Optional[dict] = None,
) -> Tuple[bool, int, float]:
    """
    Processes a single image file: loads, infers, censors, and saves with 100% quality.
    """
    t0 = time.perf_counter()
    image = cv2.imread(str(image_path))
    if image is None:
        if HAS_RICH:
            console.print(f"[bold red]Error:[/bold red] Could not read image: {image_path}")
        else:
            print(f"Error: Could not read image: {image_path}")
        return False, 0, 0.0

    detections = detect_nsfw(
        model=model,
        image_bgr=image,
        target_classes=target_classes,
        conf_threshold=conf_threshold,
        class_conf=class_conf,
        iou_threshold=iou_threshold,
        imgsz=imgsz,
        augment=augment,
        agnostic_nms=agnostic_nms,
        max_det=max_det,
        device=device,
    )

    censored = apply_censor(
        image=image,
        detections=detections,
        style=style,
        scale=scale,
        margin=margin,
        shape=shape,
        feather=feather,
        blur_radius=blur_radius,
        pixel_size=pixel_size,
        adaptive_areola=adaptive_areola,
        draw_labels=draw_labels,
        style_options=style_options,
    )

    save_image_high_quality(output_path, censored)
    elapsed = time.perf_counter() - t0

    return True, len(detections), elapsed


def build_showcase_grid(
    images_dict: Dict[str, np.ndarray],
    output_path: Path,
    target_cell_size: Tuple[int, int] = (300, 420),
) -> Path:
    """
    Builds a structured 3x4 comparison collage containing all 11 styles + Original.
    """
    cell_w, cell_h = target_cell_size
    cols = 4
    items = list(images_dict.items())
    num_items = len(items)
    rows = int(math.ceil(num_items / float(cols)))

    pad = 12
    banner_h = 32
    grid_w = cols * cell_w + (cols + 1) * pad
    grid_h = rows * (cell_h + banner_h) + (rows + 1) * pad

    canvas = np.full((grid_h, grid_w, 3), 24, dtype=np.uint8)

    for idx, (name, img) in enumerate(items):
        r = idx // cols
        c = idx % cols

        x = pad + c * (cell_w + pad)
        y = pad + r * (cell_h + banner_h + pad)

        resized = cv2.resize(img, (cell_w, cell_h), interpolation=cv2.INTER_AREA)

        # Place image
        canvas[y + banner_h : y + banner_h + cell_h, x : x + cell_w] = resized

        # Draw banner background
        cv2.rectangle(canvas, (x, y), (x + cell_w, y + banner_h), (40, 40, 40), -1)
        cv2.rectangle(canvas, (x, y), (x + cell_w, y + banner_h + cell_h), (80, 80, 80), 1)

        # Style name label
        label = name.replace("_", " ").upper()
        font = cv2.FONT_HERSHEY_DUPLEX
        font_scale = 0.45
        (tw, th), _ = cv2.getTextSize(label, font, font_scale, 1)
        tx = x + (cell_w - tw) // 2
        ty = y + (banner_h + th) // 2
        color = (0, 220, 255) if name == "ORIGINAL" else (240, 240, 240)
        cv2.putText(canvas, label, (tx, ty), font, font_scale, color, 1, cv2.LINE_AA)

    save_image_high_quality(output_path, canvas)
    return output_path


def run_showcase(
    image_path: Path,
    output_dir: Path,
    model: YOLO,
    target_classes: Set[str],
    scale: float = 1.0,
    margin: float = 0.12,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 18,
    conf_threshold: float = 0.15,
    class_conf: Optional[Dict[str, float]] = None,
    iou_threshold: float = 0.40,
    imgsz: int = 640,
    augment: bool = False,
    agnostic_nms: bool = False,
    max_det: int = 300,
    device: str = "cuda",
    adaptive_areola: bool = True,
) -> Tuple[Path, Dict[str, Path]]:
    """
    Runs all 11 censoring styles on a single image and generates individual outputs + composite grid.
    """
    image = cv2.imread(str(image_path))
    if image is None:
        raise ValueError(f"Could not read image: {image_path}")

    detections = detect_nsfw(
        model=model,
        image_bgr=image,
        target_classes=target_classes,
        conf_threshold=conf_threshold,
        class_conf=class_conf,
        iou_threshold=iou_threshold,
        imgsz=imgsz,
        augment=augment,
        agnostic_nms=agnostic_nms,
        max_det=max_det,
        device=device,
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    style_images = {"ORIGINAL": image}
    style_files = {}

    for style_name in AVAILABLE_STYLES:
        censored = apply_censor(
            image=image,
            detections=detections,
            style=style_name,
            scale=scale,
            margin=margin,
            shape=shape,
            feather=feather,
            blur_radius=blur_radius,
            pixel_size=pixel_size,
            adaptive_areola=adaptive_areola,
            draw_labels=False,
        )
        style_images[style_name] = censored

        out_file = output_dir / f"{image_path.stem}_{style_name}{image_path.suffix}"
        save_image_high_quality(out_file, censored)
        style_files[style_name] = out_file

    # Build composite grid
    grid_path = output_dir / f"{image_path.stem}_showcase_grid.jpg"
    build_showcase_grid(style_images, grid_path)

    return grid_path, style_files



def _load_image(path: Path) -> Tuple[Path, Optional[np.ndarray]]:
    """Load an image from disk (designed for threadpool execution)."""
    img = cv2.imread(str(path))
    return path, img


def _save_image(path: Path, image: np.ndarray) -> Path:
    """Save an image to disk ensuring maximum quality."""
    save_image_high_quality(path, image)
    return path


def process_batch(
    files: List[Path],
    output_paths: List[Path],
    model: YOLO,
    target_classes: Set[str],
    style: str = "blur",
    scale: float = 1.0,
    margin: float = 0.12,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 18,
    conf_threshold: float = 0.15,
    class_conf: Optional[Dict[str, float]] = None,
    iou_threshold: float = 0.40,
    imgsz: int = 960,
    augment: bool = False,
    agnostic_nms: bool = False,
    max_det: int = 300,
    device: str = "cuda",
    adaptive_areola: bool = True,
    draw_labels: bool = False,
    batch_size: int = 8,
    style_options: Optional[dict] = None,
) -> List[Tuple[str, bool, int, float]]:
    """
    Process images in GPU-efficient batches with async I/O.
    Returns list of (filename, success, n_detections, elapsed_sec).
    """
    results = []
    io_pool = ThreadPoolExecutor(max_workers=4)

    min_model_conf = conf_threshold
    if class_conf:
        active_confs = [class_conf[c] for c in target_classes if c in class_conf]
        if active_confs:
            min_model_conf = min(conf_threshold, min(active_confs))

    for batch_start in range(0, len(files), batch_size):
        batch_files = files[batch_start:batch_start + batch_size]
        batch_outputs = output_paths[batch_start:batch_start + batch_size]

        # Async load all images in this batch
        load_futures = {io_pool.submit(_load_image, f): (f, o) for f, o in zip(batch_files, batch_outputs)}
        loaded = []
        for future in as_completed(load_futures):
            file_p, out_p = load_futures[future]
            path, img = future.result()
            if img is not None:
                loaded.append((file_p, out_p, img))
            else:
                results.append((file_p.name, False, 0, 0.0))
                if HAS_RICH:
                    console.print(f"[bold red]Error:[/bold red] Could not read image: {file_p}")

        if not loaded:
            continue

        # Batch inference: feed all images at once
        t0 = time.perf_counter()
        images_bgr = [item[2] for item in loaded]
        batch_results = model.predict(
            source=images_bgr,
            conf=min_model_conf,
            iou=iou_threshold,
            imgsz=imgsz,
            augment=augment,
            agnostic_nms=agnostic_nms,
            max_det=max_det,
            device=device,
            verbose=False,
        )
        t_infer = time.perf_counter() - t0

        # Process detections and apply censoring per image
        save_futures = []
        for idx, (file_p, out_p, img) in enumerate(loaded):
            t_img = time.perf_counter()
            result = batch_results[idx] if idx < len(batch_results) else None

            matched_detections = []
            if result is not None and result.boxes is not None and len(result.boxes) > 0:
                names = result.names if hasattr(result, "names") else {}
                h_img, w_img = img.shape[:2]
                for box_obj in result.boxes:
                    cls_id = int(box_obj.cls[0].item())
                    cls_name = names.get(cls_id, CLASS_NAMES[cls_id] if cls_id < len(CLASS_NAMES) else str(cls_id))
                    cls_name_clean = cls_name.lower().strip()
                    conf = float(box_obj.conf[0].item())

                    required_conf = class_conf.get(cls_name_clean, conf_threshold) if class_conf else conf_threshold
                    if conf < required_conf:
                        continue

                    if cls_name_clean in target_classes:
                        coords = box_obj.xyxy[0].cpu().numpy()
                        x1 = int(round(np.clip(float(coords[0]), 0, w_img)))
                        y1 = int(round(np.clip(float(coords[1]), 0, h_img)))
                        x2 = int(round(np.clip(float(coords[2]), 0, w_img)))
                        y2 = int(round(np.clip(float(coords[3]), 0, h_img)))
                        if x2 > x1 and y2 > y1:
                            matched_detections.append({
                                "box": (x1, y1, x2, y2),
                                "class": cls_name_clean,
                                "conf": conf,
                            })
                matched_detections = nms_boxes(matched_detections, iou_thresh=iou_threshold, agnostic=agnostic_nms)

            if matched_detections:
                censored = apply_censor(
                    image=img,
                    detections=matched_detections,
                    style=style,
                    scale=scale,
                    margin=margin,
                    shape=shape,
                    feather=feather,
                    blur_radius=blur_radius,
                    pixel_size=pixel_size,
                    adaptive_areola=adaptive_areola,
                    draw_labels=draw_labels,
                    style_options=style_options,
                )
                # Async save censored output
                save_futures.append(io_pool.submit(_save_image, out_p, censored))

            elapsed = time.perf_counter() - t_img
            results.append((file_p.name, True, len(matched_detections), elapsed))

        # Wait for saves to complete
        for f in save_futures:
            f.result()

    io_pool.shutdown(wait=True)
_NVENC_AVAILABLE: Optional[bool] = None


def check_nvenc_available() -> bool:
    """Checks if NVIDIA NVENC hardware H.264 video encoder is supported by ffmpeg and GPU driver."""
    global _NVENC_AVAILABLE
    if _NVENC_AVAILABLE is not None:
        return _NVENC_AVAILABLE
    try:
        res = subprocess.run(
            [
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", "nullsrc=s=64x64:d=0.1",
                "-c:v", "h264_nvenc",
                "-f", "null", "-",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=3,
        )
        _NVENC_AVAILABLE = (res.returncode == 0)
    except Exception:
        _NVENC_AVAILABLE = False
    return _NVENC_AVAILABLE


class TemporalTrack:
    """Represents a tracked detection across consecutive video frames."""
    def __init__(self, track_id: int, box: Tuple[int, int, int, int], cls_name: str, conf: float):
        self.track_id = track_id
        self.box = [float(x) for x in box]  # [x1, y1, x2, y2]
        self.cls_name = cls_name
        self.conf = conf
        self.frames_since_seen = 0
        self.total_seen = 1

    def update(self, box: Tuple[int, int, int, int], conf: float, alpha: float = 0.65):
        # Exponential moving average for smooth box transitions
        for k in range(4):
            self.box[k] = self.box[k] * (1.0 - alpha) + float(box[k]) * alpha
        self.conf = max(self.conf * 0.9, conf)
        self.frames_since_seen = 0
        self.total_seen += 1

    def age(self):
        self.frames_since_seen += 1
        self.conf *= 0.95

    def get_detection(self) -> dict:
        return {
            "box": (int(round(self.box[0])), int(round(self.box[1])), int(round(self.box[2])), int(round(self.box[3]))),
            "class": self.cls_name,
            "conf": self.conf,
        }


class TemporalBoxTracker:
    """
    Maintains detection tracks across video frames using IoU & centroid proximity.
    Provides persistence buffer to eliminate flickering during rapid motion / thrusting.
    """
    def __init__(self, max_persistence: int = 8, iou_thresh: float = 0.15, max_dist: float = 85.0):
        self.tracks: List[TemporalTrack] = []
        self.next_id = 1
        self.max_persistence = max_persistence
        self.iou_thresh = iou_thresh
        self.max_dist = max_dist

    def update(self, detections: List[dict]) -> List[dict]:
        matched_track_indices = set()
        matched_det_indices = set()

        # Match detections to existing tracks by class + IoU / Distance
        for d_idx, det in enumerate(detections):
            b_det = det["box"]
            cls_det = det.get("class", "").lower()
            cx_det = (b_det[0] + b_det[2]) / 2.0
            cy_det = (b_det[1] + b_det[3]) / 2.0

            best_t_idx = -1
            best_score = -1.0

            for t_idx, track in enumerate(self.tracks):
                if t_idx in matched_track_indices:
                    continue
                if track.cls_name != cls_det:
                    continue

                b_trk = track.box
                cx_trk = (b_trk[0] + b_trk[2]) / 2.0
                cy_trk = (b_trk[1] + b_trk[3]) / 2.0

                # Compute IoU
                ix1 = max(b_det[0], b_trk[0])
                iy1 = max(b_det[1], b_trk[1])
                ix2 = min(b_det[2], b_trk[2])
                iy2 = min(b_det[3], b_trk[3])
                inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
                area_det = (b_det[2] - b_det[0]) * (b_det[3] - b_det[1])
                area_trk = (b_trk[2] - b_trk[0]) * (b_trk[3] - b_trk[1])
                union = area_det + area_trk - inter
                iou = inter / max(1.0, union)

                dist = math.hypot(cx_det - cx_trk, cy_det - cy_trk)

                if iou >= self.iou_thresh or dist <= self.max_dist:
                    score = iou + max(0.0, 1.0 - dist / self.max_dist)
                    if score > best_score:
                        best_score = score
                        best_t_idx = t_idx

            if best_t_idx >= 0:
                self.tracks[best_t_idx].update(b_det, det.get("conf", 0.0))
                matched_track_indices.add(best_t_idx)
                matched_det_indices.add(d_idx)

        # Unmatched detections become new tracks
        for d_idx, det in enumerate(detections):
            if d_idx not in matched_det_indices:
                new_track = TemporalTrack(
                    track_id=self.next_id,
                    box=det["box"],
                    cls_name=det.get("class", "").lower(),
                    conf=det.get("conf", 0.0),
                )
                self.next_id += 1
                self.tracks.append(new_track)

        # Age unmatched tracks
        surviving_tracks = []
        for t_idx, track in enumerate(self.tracks):
            if t_idx not in matched_track_indices:
                track.age()

            # Retain if within persistence limit
            if track.frames_since_seen <= self.max_persistence:
                surviving_tracks.append(track)

        self.tracks = surviving_tracks

        # Output current active frame detections from all surviving tracks
        return [t.get_detection() for t in self.tracks]


def process_video(
    input_path: Path,
    output_path: Path,
    model: YOLO,
    targets: str = "all",
    classes: Optional[Set[str]] = None,
    style: str = "blur",
    shape: str = "auto",
    scale: float = 1.0,
    margin: float = 0.12,
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 18,
    conf_threshold: float = 0.15,
    class_conf: Optional[Dict[str, float]] = None,
    iou_threshold: float = 0.40,
    imgsz: int = 640,
    device: str = "cuda:0",
    batch_size: int = 16,
    adaptive_areola: bool = False,
    draw_labels: bool = False,
    style_options: Optional[dict] = None,
    progress_cb: Optional[Callable[[dict], None]] = None,
) -> dict:
    """
    Process an entire video file by running YOLO11 batch inference on GPU,
    applying the selected censor filter on detected bounding boxes,
    and remuxing the original audio cleanly via FFmpeg (NVENC hardware accelerated with CPU fallback).
    Supports real-time progress callbacks with frame numbers, percentage, FPS, and ETA.
    """
    import subprocess
    t0 = time.perf_counter()
    target_classes = resolve_target_classes(targets, classes)

    input_path = Path(input_path)
    output_path = Path(output_path)

    if not input_path.exists():
        raise FileNotFoundError(f"Video input file not found: {input_path}")

    cap = cv2.VideoCapture(str(input_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video file: {input_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if fps <= 0 or math.isnan(fps):
        fps = 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    if width <= 0 or height <= 0:
        cap.release()
        raise RuntimeError(f"Invalid video dimensions: {width}x{height} for {input_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    temp_output = output_path.with_name(f"temp_{int(time.time()*1000)}_{output_path.name}")

    # Ensure width and height are even numbers for H.264 / yuv420p
    pad_filter = "pad=ceil(iw/2)*2:ceil(ih/2)*2"

    # Select encoder: NVIDIA NVENC hardware acceleration if available & on CUDA, else libx264 CPU fallback
    use_nvenc = check_nvenc_available() and device.startswith("cuda")
    if use_nvenc:
        codec_opts = [
            "-c:v", "h264_nvenc",
            "-preset", "p4",
            "-cq", "20",
        ]
    else:
        codec_opts = [
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "20",
        ]

    def _build_ffmpeg_cmd(opts: list) -> list:
        return [
            "ffmpeg", "-y",
            "-f", "rawvideo",
            "-vcodec", "rawvideo",
            "-s", f"{width}x{height}",
            "-pix_fmt", "bgr24",
            "-r", str(fps),
            "-i", "-",
            "-i", str(input_path),
            "-map", "0:v:0",
            "-map", "1:a?",
            "-vf", pad_filter,
            *opts,
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "192k",
            "-movflags", "+faststart",
            str(temp_output),
        ]

    ffmpeg_cmd = _build_ffmpeg_cmd(codec_opts)

    try:
        proc = subprocess.Popen(
            ffmpeg_cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
    except Exception as e:
        if use_nvenc:
            # Automatic fallback to CPU libx264 if NVENC launch fails
            codec_opts = ["-c:v", "libx264", "-preset", "fast", "-crf", "20"]
            try:
                proc = subprocess.Popen(
                    _build_ffmpeg_cmd(codec_opts),
                    stdin=subprocess.PIPE,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.PIPE,
                )
            except Exception as cpu_err:
                cap.release()
                raise RuntimeError(f"Failed to start FFmpeg process (NVENC + CPU fallback failed): {cpu_err}")
        else:
            cap.release()
            raise RuntimeError(f"Failed to start FFmpeg process: {e}")

    total_detections = 0
    frame_idx = 0
    ffmpeg_err = ""

    if progress_cb:
        progress_cb({
            "status": "processing",
            "phase": "inferencing",
            "currentFrame": 0,
            "totalFrames": total_frames,
            "percent": 0.0,
            "detectionsCount": 0,
            "fps": 0.0,
            "elapsedSec": 0.0,
            "etaSec": round(total_frames / max(1.0, fps), 1),
        })

    tracker = TemporalBoxTracker(max_persistence=8, iou_thresh=0.15, max_dist=85.0)

    try:
        while True:
            batch_frames = []
            for _ in range(batch_size):
                ret, frame = cap.read()
                if not ret or frame is None:
                    break
                batch_frames.append(frame)

            if not batch_frames:
                break

            yolo_results = model.predict(
                source=batch_frames,
                conf=conf_threshold,
                iou=iou_threshold,
                imgsz=imgsz,
                device=device,
                verbose=False,
            )

            for i, (frame, res) in enumerate(zip(batch_frames, yolo_results)):
                frame_idx += 1
                matched = []
                if res is not None and res.boxes is not None and len(res.boxes) > 0:
                    names = res.names if hasattr(res, "names") else {}
                    h_img, w_img = frame.shape[:2]
                    for box_obj in res.boxes:
                        cls_id = int(box_obj.cls[0].item())
                        cls_name = names.get(cls_id, CLASS_NAMES[cls_id] if cls_id < len(CLASS_NAMES) else str(cls_id))
                        cls_name_clean = cls_name.lower().strip()
                        c_val = float(box_obj.conf[0].item())

                        req_conf = class_conf.get(cls_name_clean, conf_threshold) if class_conf else conf_threshold
                        if c_val < req_conf:
                            continue

                        if cls_name_clean in target_classes:
                            coords = box_obj.xyxy[0].cpu().numpy()
                            x1 = int(round(np.clip(float(coords[0]), 0, w_img)))
                            y1 = int(round(np.clip(float(coords[1]), 0, h_img)))
                            x2 = int(round(np.clip(float(coords[2]), 0, w_img)))
                            y2 = int(round(np.clip(float(coords[3]), 0, h_img)))
                            if x2 > x1 and y2 > y1:
                                matched.append({
                                    "box": (x1, y1, x2, y2),
                                    "class": cls_name_clean,
                                    "conf": c_val,
                                })
                    matched = nms_boxes(matched, iou_thresh=iou_threshold)

                tracked_detections = tracker.update(matched)

                if tracked_detections:
                    total_detections += len(tracked_detections)
                    out_frame = apply_censor(
                        image=frame,
                        detections=tracked_detections,
                        style=style,
                        scale=scale,
                        margin=margin,
                        shape=shape,
                        feather=feather,
                        blur_radius=blur_radius,
                        pixel_size=pixel_size,
                        adaptive_areola=adaptive_areola,
                        draw_labels=draw_labels,
                        style_options=style_options,
                    )
                else:
                    out_frame = frame

                try:
                    proc.stdin.write(out_frame.tobytes())
                except (BrokenPipeError, OSError) as write_err:
                    _, err_bytes = proc.communicate()
                    ffmpeg_err = err_bytes.decode('utf-8', errors='replace') if err_bytes else str(write_err)
                    raise RuntimeError(f"FFmpeg pipeline broke: {ffmpeg_err}")

            # Emit progress update after each batch
            if progress_cb:
                elapsed_now = time.perf_counter() - t0
                cur_fps = round(frame_idx / max(0.001, elapsed_now), 1)
                rem_frames = max(0, total_frames - frame_idx)
                eta = round(rem_frames / max(0.1, cur_fps), 1)
                pct = round((frame_idx / max(1, total_frames)) * 100, 1)
                progress_cb({
                    "status": "processing",
                    "phase": "inferencing",
                    "currentFrame": frame_idx,
                    "totalFrames": total_frames,
                    "percent": min(95.0, pct),
                    "detectionsCount": total_detections,
                    "fps": cur_fps,
                    "elapsedSec": round(elapsed_now, 2),
                    "etaSec": eta,
                })

        if progress_cb:
            elapsed_now = time.perf_counter() - t0
            progress_cb({
                "status": "processing",
                "phase": "remuxing",
                "currentFrame": frame_idx,
                "totalFrames": total_frames,
                "percent": 96.0,
                "detectionsCount": total_detections,
                "fps": round(frame_idx / max(0.001, elapsed_now), 1),
                "elapsedSec": round(elapsed_now, 2),
                "etaSec": 0.5,
            })

        if proc.stdin:
            proc.stdin.close()
        _, err_bytes = proc.communicate()
        if err_bytes:
            ffmpeg_err = err_bytes.decode('utf-8', errors='replace')
    finally:
        cap.release()
        if proc.poll() is None:
            proc.kill()

    if proc.returncode != 0 and not temp_output.exists():
        raise RuntimeError(f"FFmpeg failed with exit code {proc.returncode}: {ffmpeg_err}")

    if progress_cb:
        elapsed_now = time.perf_counter() - t0
        progress_cb({
            "status": "processing",
            "phase": "finalizing",
            "currentFrame": frame_idx,
            "totalFrames": total_frames,
            "percent": 99.0,
            "detectionsCount": total_detections,
            "fps": round(frame_idx / max(0.001, elapsed_now), 1),
            "elapsedSec": round(elapsed_now, 2),
            "etaSec": 0.1,
        })

    if temp_output.exists():
        if output_path.exists():
            output_path.unlink()
        temp_output.rename(output_path)

    if not output_path.exists():
        raise FileNotFoundError(f"Censored output video was not created at: {output_path}. {ffmpeg_err}")

    elapsed = time.perf_counter() - t0
    final_result = {
        "success": True,
        "detectionsCount": total_detections,
        "totalFrames": frame_idx,
        "durationSec": round(frame_idx / fps, 2) if fps else 0,
        "elapsedMs": round(elapsed * 1000, 2),
    }

    if progress_cb:
        progress_cb({
            "status": "completed",
            "phase": "done",
            "currentFrame": frame_idx,
            "totalFrames": total_frames,
            "percent": 100.0,
            "detectionsCount": total_detections,
            "fps": round(frame_idx / max(0.001, elapsed), 1),
            "elapsedSec": round(elapsed, 2),
            "etaSec": 0.0,
            "result": final_result,
        })

    return final_result



def parse_args():
    parser = argparse.ArgumentParser(
        description="EraX NSFW Image Censor CLI - AI-Powered Censor Tool",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Available Styles:
  blur           - Natural Gaussian blur with feathered blending
  pixelate       - Retro pixel mosaic grid
  blackout       - Clean solid black circle / box
  frosted_glass  - Textured frosted glass with refraction
  stamp          - Bold [ CENSORED ] anime badge
  vignette       - Deep radial shadow halo
  heart          - Cute pink/red emoji heart sticker
  star           - Golden anime sparkle / star badge
  glitch         - Cyberpunk RGB split & horizontal slice
  halftone       - Manga / comic book dot matrix screen
  neon           - Futuristic cyan/magenta cyber glow shield
  debug          - Diagnostic overlay showing detection boundaries & chroma peaks

Examples:
  # Generate showcase comparison grid with all 11 styles on a single image:
  python censor.py --input photo.jpg --showcase

  # Censor genitals and nipples with frosted glass:
  python censor.py --input photo.jpg --output censored.jpg --targets genitals nipples --style frosted_glass

  # Cute heart sticker censoring on nipples:
  python censor.py --input photo.jpg --output censored.jpg --targets nipples --style heart
        """,
    )

    parser.add_argument(
        "-i", "--input",
        required=True,
        type=str,
        help="Path to input image file or directory of images",
    )
    parser.add_argument(
        "-o", "--output",
        default=None,
        type=str,
        help="Path to output image file or output directory. (Default: [name]_censored.ext)",
    )
    parser.add_argument(
        "-t", "--targets",
        nargs="+",
        default=["all"],
        help="Target categories to censor. Presets: 'genitals', 'nipples', 'anus', 'all'.",
    )
    parser.add_argument(
        "-c", "--classes",
        nargs="+",
        default=None,
        help="Explicit class names to censor: 'anus', 'make_love', 'nipple', 'penis', 'vagina'.",
    )
    parser.add_argument(
        "-s", "--style",
        choices=AVAILABLE_STYLES,
        default="blur",
        help="Censorship style choice (default: blur).",
    )
    parser.add_argument(
        "--showcase",
        action="store_true",
        help="Generate a showcase with all 11 censoring styles and a composite comparison grid.",
    )
    parser.add_argument(
        "--shape",
        choices=["ellipse", "circle", "rect"],
        default="ellipse",
        help="Censor shape: 'ellipse' (default, natural contours), 'circle', or 'rect' (box).",
    )
    parser.add_argument(
        "--adaptive",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Dynamically detect and fit exact areola pigmentation boundary (default: True).",
    )
    parser.add_argument(
        "--scale",
        type=float,
        default=1.0,
        help="Scale multiplier over detected boundary (default: 1.0 = exact areola size).",
    )
    parser.add_argument(
        "--feather",
        type=float,
        default=0.25,
        help="Soft edge feathering gradient (0.0 to 0.5, default: 0.25).",
    )
    parser.add_argument(
        "--blur-radius",
        type=int,
        default=35,
        help="Gaussian blur radius / kernel size (default: 35).",
    )
    parser.add_argument(
        "--pixel-size",
        type=int,
        default=18,
        help="Pixel block size for pixelate/mosaic style (default: 18).",
    )
    parser.add_argument(
        "--margin",
        type=float,
        default=0.12,
        help="Relative expansion margin (default: 0.12).",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.15,
        help="Confidence detection threshold (0.05 to 0.95, default: 0.15).",
    )
    parser.add_argument(
        "--class-conf",
        nargs="+",
        default=None,
        help="Per-class confidence overrides (e.g. --class-conf nipple=0.20 penis=0.15 make_love=0.25).",
    )
    parser.add_argument(
        "--iou",
        type=float,
        default=0.40,
        help="NMS IOU threshold (default: 0.40).",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=960,
        help="Inference image resolution (default: 960). Higher values (960, 1024, 1280) improve small-object detection.",
    )
    parser.add_argument(
        "--augment",
        action="store_true",
        help="Enable Test-Time Augmentation (TTA) with multi-scale & flip for maximum detection recall.",
    )
    parser.add_argument(
        "--agnostic-nms",
        action="store_true",
        help="Enable class-agnostic NMS to suppress overlapping detections across differing classes.",
    )
    parser.add_argument(
        "--max-det",
        type=int,
        default=300,
        help="Maximum number of detections allowed per image (default: 300).",
    )
    parser.add_argument(
        "-m", "--model",
        default="medium",
        help="EraX model variant ('nano', 'small', 'medium') or path to custom .pt file (default: 'medium').",
    )
    parser.add_argument(
        "-d", "--device",
        default="auto",
        help="Compute device: 'auto', 'cuda', 'cuda:0', or 'cpu' (default: 'auto').",
    )
    parser.add_argument(
        "--show-labels",
        action="store_true",
        help="Draw labeled border around censored boxes for debugging.",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Open an interactive GUI preview window when processing completes.",
    )

    return parser.parse_args()


def main():
    args = parse_args()
    print_banner()

    # Device resolution
    if args.device == "auto":
        if torch.cuda.is_available():
            device = "cuda:0"
            gpu_name = torch.cuda.get_device_name(0)
            device_str = f"[green]CUDA ({gpu_name})[/green]"
        else:
            device = "cpu"
            device_str = "[yellow]CPU[/yellow]"
    else:
        device = args.device
        device_str = f"[cyan]{device}[/cyan]"

    target_classes = resolve_target_classes(args.targets, args.classes)
    class_conf = parse_class_conf(args.class_conf, global_conf=args.conf)
    model_path = get_model_path(args.model)

    if HAS_RICH:
        console.print(f"• [bold]Model:[/bold] [cyan]{model_path.name}[/cyan] ({model_path})")
        console.print(f"• [bold]Device:[/bold] {device_str}")
        console.print(f"• [bold]Target Classes:[/bold] [yellow]{', '.join(sorted(target_classes))}[/yellow]")
        if args.showcase:
            console.print(f"• [bold]Mode:[/bold] [bold magenta]SHOWCASE (ALL 11 STYLES + COMPARISON GRID)[/bold magenta]")
        else:
            console.print(f"• [bold]Censor Style:[/bold] [magenta]{args.style}[/magenta]")
        console.print(f"• [bold]Base Confidence:[/bold] {args.conf:.2f} | [bold]IoU Threshold:[/bold] {args.iou:.2f}")
        console.print(f"• [bold]Inference Resolution (`imgsz`):[/bold] {args.imgsz}px | [bold]TTA Augment:[/bold] {args.augment}")
        if args.class_conf:
            conf_strs = [f"{k}={v:.2f}" for k, v in sorted(class_conf.items()) if k in target_classes]
            console.print(f"• [bold]Class-Specific Confidences:[/bold] [cyan]{', '.join(conf_strs)}[/cyan]")
    else:
        print(f"• Model: {model_path.name}")
        print(f"• Device: {device}")
        print(f"• Target Classes: {', '.join(sorted(target_classes))}")
        print(f"• Base Confidence: {args.conf} | IoU: {args.iou} | imgsz: {args.imgsz} | TTA: {args.augment}")

    print("\nLoading EraX YOLO model...")
    t_load_start = time.perf_counter()
    model = YOLO(str(model_path))

    # FP16 half-precision on Volta+ GPUs (RTX 20xx/30xx/40xx) for ~1.5-2x speedup
    if device.startswith("cuda") and torch.cuda.is_available():
        if torch.cuda.get_device_capability()[0] >= 7:
            model.half()
            if HAS_RICH:
                console.print("  [dim]FP16 half-precision enabled[/dim]")

    t_load = time.perf_counter() - t_load_start
    print(f"Model loaded in {t_load:.2f}s.")

    # Warmup: pre-allocate CUDA buffers (first inference is always slow)
    if device.startswith("cuda"):
        _warmup_t = time.perf_counter()
        dummy = np.zeros((args.imgsz, args.imgsz, 3), dtype=np.uint8)
        model.predict(source=dummy, imgsz=args.imgsz, device=device, verbose=False)
        if HAS_RICH:
            console.print(f"  [dim]CUDA warmup: {(time.perf_counter() - _warmup_t)*1000:.0f}ms[/dim]")
    print()

    input_path = Path(args.input)
    if not input_path.exists():
        if HAS_RICH:
            console.print(f"[bold red]Error:[/bold red] Input path '{input_path}' does not exist!")
        else:
            print(f"Error: Input path '{input_path}' does not exist!")
        sys.exit(1)

    # Showcase Mode
    if args.showcase:
        output_dir = Path(args.output) if args.output else input_path.parent / f"{input_path.stem}_showcase"
        print(f"Generating showcase for: {input_path.name}...")
        grid_file, all_files = run_showcase(
            image_path=input_path,
            output_dir=output_dir,
            model=model,
            target_classes=target_classes,
            scale=args.scale,
            margin=args.margin,
            shape=args.shape,
            feather=args.feather,
            blur_radius=args.blur_radius,
            pixel_size=args.pixel_size,
            conf_threshold=args.conf,
            class_conf=class_conf,
            iou_threshold=args.iou,
            imgsz=args.imgsz,
            augment=args.augment,
            agnostic_nms=args.agnostic_nms,
            max_det=args.max_det,
            device=device,
            adaptive_areola=args.adaptive,
        )

        if HAS_RICH:
            table = Table(title="Generated Showcase Styles", border_style="magenta")
            table.add_column("Style Name", style="cyan")
            table.add_column("Output File", style="green")
            for sname, sfile in all_files.items():
                table.add_row(sname.upper(), str(sfile))
            table.add_row("[bold yellow]COMPOSITE GRID[/bold yellow]", f"[bold yellow]{grid_file}[/bold yellow]")
            console.print(table)
            console.print(f"\n[bold green]✓ Showcase Complete![/bold green] Composite comparison grid saved at:")
            console.print(f"  [cyan]{grid_file}[/cyan]\n")
        else:
            print(f"Showcase Complete! Composite grid: {grid_file}")

        if args.preview:
            grid_img = cv2.imread(str(grid_file))
            if grid_img is not None:
                cv2.imshow("EraX Censoring Styles Showcase Grid", grid_img)
                cv2.waitKey(0)
                cv2.destroyAllWindows()
        return

    # Regular Processing Mode
    if input_path.is_dir():
        files = [p for p in input_path.iterdir() if p.suffix.lower() in IMAGE_EXTENSIONS]
        if not files:
            print(f"No supported image files found in directory: {input_path}")
            sys.exit(0)
        is_batch = True
        output_dir = Path(args.output) if args.output else input_path / "censored"
    else:
        files = [input_path]
        is_batch = False
        if args.output:
            output_file = Path(args.output)
        else:
            clean_stem = re.sub(r'(_censored)+$', '', input_path.stem)
            output_file = input_path.parent / f"{clean_stem}_censored{input_path.suffix}"

    total_detections = 0
    total_time = 0.0
    processed_count = 0
    results_table = []

    if is_batch and len(files) > 1:
        # Batch processing: GPU-efficient batched inference with async I/O
        output_paths = [output_dir / f"{re.sub(r'(_censored)+$', '', fp.stem)}_censored{fp.suffix}" for fp in files]
        batch_results = process_batch(
            files=files,
            output_paths=output_paths,
            model=model,
            target_classes=target_classes,
            style=args.style,
            scale=args.scale,
            margin=args.margin,
            shape=args.shape,
            feather=args.feather,
            blur_radius=args.blur_radius,
            pixel_size=args.pixel_size,
            conf_threshold=args.conf,
            class_conf=class_conf,
            iou_threshold=args.iou,
            imgsz=args.imgsz,
            augment=args.augment,
            agnostic_nms=args.agnostic_nms,
            max_det=args.max_det,
            device=device,
            adaptive_areola=args.adaptive,
            draw_labels=args.show_labels,
        )
        for fname, success, n_dets, elapsed in batch_results:
            if success:
                processed_count += 1
                total_detections += n_dets
                total_time += elapsed
                out_p = output_dir / f"{Path(fname).stem}_censored{Path(fname).suffix}"
                results_table.append((fname, str(n_dets), f"{elapsed*1000:.1f} ms", str(out_p)))
    else:
        # Single image processing
        for file_p in files:
            if is_batch:
                out_p = output_dir / f"{file_p.stem}_censored{file_p.suffix}"
            else:
                out_p = output_file

            success, n_dets, elapsed = process_image(
                image_path=file_p,
                output_path=out_p,
                model=model,
                target_classes=target_classes,
                style=args.style,
                scale=args.scale,
                margin=args.margin,
                shape=args.shape,
                feather=args.feather,
                blur_radius=args.blur_radius,
                pixel_size=args.pixel_size,
                conf_threshold=args.conf,
                class_conf=class_conf,
                iou_threshold=args.iou,
                imgsz=args.imgsz,
                augment=args.augment,
                agnostic_nms=args.agnostic_nms,
                max_det=args.max_det,
                device=device,
                adaptive_areola=args.adaptive,
                draw_labels=args.show_labels,
            )

            if success:
                processed_count += 1
                total_detections += n_dets
                total_time += elapsed
                results_table.append((file_p.name, str(n_dets), f"{elapsed*1000:.1f} ms", str(out_p)))

    # Summary
    if HAS_RICH:
        table = Table(title="Censorship Results Summary", border_style="blue")
        table.add_column("Image File", style="cyan")
        table.add_column("Regions Censored", justify="right", style="green")
        table.add_column("Inference Time", justify="right", style="yellow")
        table.add_column("Saved Output", style="magenta")

        for row in results_table:
            table.add_row(*row)

        console.print(table)
        console.print(
            f"\n[bold green]✓ Done![/bold green] Processed {processed_count} image(s). "
            f"Total censored regions: [bold yellow]{total_detections}[/bold yellow] "
            f"(Avg: {total_time/max(1, processed_count)*1000:.1f} ms/img)\n"
        )
    else:
        print("-" * 60)
        for name, n_dets, timing, out_p in results_table:
            print(f"{name}: {n_dets} regions censored ({timing}) -> {out_p}")
        print("-" * 60)
        print(f"Done! Processed {processed_count} image(s). Total censored: {total_detections}")

    if args.preview and processed_count > 0:
        preview_path = results_table[0][3]
        img_prev = cv2.imread(preview_path)
        if img_prev is not None:
            cv2.imshow("EraX Censored Image Preview", img_prev)
            cv2.waitKey(0)
            cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
