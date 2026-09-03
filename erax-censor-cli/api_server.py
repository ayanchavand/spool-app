#!/usr/bin/env python3
"""
EraX NSFW Censor - Fast Resident HTTP API Server (Sidecar)
Keeps the YOLO11 model resident in VRAM for instant sub-50ms inference.
Zero-dependency HTTP implementation using Python's ThreadingHTTPServer.
"""

import argparse
import base64
import json
import math
import os
import re
import sys
import threading
import time
import urllib.parse
from http.server import HTTPServer, ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple
from urllib.parse import urlparse, parse_qs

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

from censor_engine import AVAILABLE_STYLES, apply_censor
from model_manager import (
    CLASS_NAMES,
    DEFAULT_CLASS_CONF,
    DEFAULT_MODELS_DIR,
    TARGET_PRESETS,
    get_model_path,
    parse_class_conf,
    resolve_target_classes,
)
from censor import (
    detect_nsfw,
    nms_boxes,
    save_image_high_quality,
    process_image,
    run_showcase,
    process_batch,
    process_video,
    check_nvenc_available,
)

# Global model state & job progress tracking
GLOBAL_MODEL = None
GLOBAL_DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"
GLOBAL_GPU_NAME = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
GLOBAL_MODEL_NAME = "medium"
GLOBAL_MODEL_PATH = None

GLOBAL_LIBRARY_DIR: Optional[Path] = None
ACTIVE_JOBS: Dict[str, dict] = {}
JOBS_LOCK = threading.Lock()


def _resolve_path(
    p_str: str,
    rel_path: Optional[str] = None,
    host_library: Optional[str] = None,
) -> Path:
    if not p_str and not rel_path:
        return Path("")

    p_str = urllib.parse.unquote(p_str or "").strip()
    clean_rel = (rel_path or "").replace("\\", "/").lstrip("/")

    # Priority 0: Exact host_library + relativePath direct resolution
    if host_library and clean_rel:
        hl_p = Path(host_library) / clean_rel
        if hl_p.exists() and hl_p.is_file():
            return hl_p

    p = Path(p_str)
    if p.exists() and p.is_file():
        return p

    # 1. WSL /mnt/c/ -> Windows C:/ conversion
    if p_str.startswith("/mnt/"):
        parts = p_str.strip("/").split("/")
        if len(parts) >= 2:
            drive_letter = parts[1].upper()
            rest = "/".join(parts[2:])
            win_p = Path(f"{drive_letter}:/{rest}")
            if win_p.exists() and win_p.is_file():
                return win_p

    # 2. Windows C:/ -> WSL /mnt/c/ conversion
    if len(p_str) >= 2 and p_str[1] == ":":
        drive_letter = p_str[0].lower()
        rest = p_str[2:].lstrip("/\\").replace("\\", "/")
        wsl_p = Path(f"/mnt/{drive_letter}/{rest}")
        if wsl_p.exists() and wsl_p.is_file():
            return wsl_p

    # 3. Dynamic Search Roots Discovery
    clean_p = p_str.replace("\\", "/")
    stripped_p = re.sub(r"^/?library/", "", clean_p)

    search_roots: List[Path] = []

    # Priority A: Host library path passed explicitly in request
    if host_library and Path(host_library).exists():
        search_roots.append(Path(host_library))

    # Priority B: Global library directory specified via CLI flag --library-dir
    if GLOBAL_LIBRARY_DIR and GLOBAL_LIBRARY_DIR.exists():
        search_roots.append(GLOBAL_LIBRARY_DIR)

    # Priority C: Standard environment variables
    for env_var in ("REFVAULT_LIBRARY_PATH", "REFVAULT_COMPOSE_DIR", "LIBRARY_PATH"):
        val = os.environ.get(env_var)
        if val and Path(val).exists():
            search_roots.append(Path(val))

    # Priority D: Current working directory where sidecar was executed
    search_roots.append(Path.cwd())

    # Priority E: Sidecar repository workspace and sibling folders in the parent project tree
    ws_root = Path(__file__).resolve().parent.parent
    search_roots.append(ws_root)
    for ancestor in (ws_root.parent, ws_root.parent.parent if len(ws_root.parents) >= 2 else None):
        if ancestor and ancestor.exists():
            search_roots.append(ancestor)
            try:
                for child in ancestor.iterdir():
                    if child.is_dir() and child.name not in ("node_modules", ".git", ".venv", "dist", "__pycache__"):
                        search_roots.append(child)
            except OSError:
                pass

    # Priority F: System media mount locations (Linux /run/media/$USER or /media/$USER)
    try:
        user_name = os.environ.get("USER") or os.environ.get("USERNAME")
        for media_base in ("/run/media", "/media"):
            if user_name and Path(media_base).exists():
                user_media = Path(media_base) / user_name
                if user_media.exists():
                    search_roots.append(user_media)
                    for mount in user_media.iterdir():
                        if mount.is_dir():
                            search_roots.append(mount)
    except Exception:
        pass

    sub_dirs = [
        "",
        "Reference Library",
        "Reference Library/refvault",
        "Reference Library/refvault/refVault_Videos",
        "Reference Library/refvault/refVault_Media",
        "refvault",
        "refvault_videos",
        "refvault_media",
        "refVault_Videos",
        "refVault_Media",
        "library",
    ]

    targets = [target for target in [clean_rel, stripped_p, clean_p.lstrip("/")] if target]

    for s_root in search_roots:
        if not s_root.exists():
            continue
        for tgt in targets:
            cand = s_root / tgt
            if cand.exists() and cand.is_file():
                return cand
            for sub in sub_dirs:
                if not sub:
                    continue
                cand_sub = s_root / sub / tgt
                if cand_sub.exists() and cand_sub.is_file():
                    return cand_sub

    # 4. Strict sequence search across workspace and search roots
    fname = Path(clean_rel or clean_p).name
    clip_parent = Path(clean_rel or clean_p).parent.name
    clean_rel_parts = [p.lower() for p in Path(clean_rel or clean_p).parts if p]

    if fname and clean_rel_parts:
        for s_root in search_roots:
            if not s_root.exists():
                continue
            for root, dirs, files in os.walk(s_root):
                dirs[:] = [d for d in dirs if d not in ("node_modules", ".git", ".venv", "__pycache__", ".vault", "dist", "build")]
                for f in files:
                    if f.lower() == fname.lower():
                        full_p = Path(root) / f
                        full_parts_lower = [part.lower() for part in full_p.parts]
                        if len(full_parts_lower) >= len(clean_rel_parts):
                            if full_parts_lower[-len(clean_rel_parts):] == clean_rel_parts:
                                return full_p
                        if clip_parent and clip_parent != "." and clip_parent.lower() in full_parts_lower:
                            return full_p

    return p


def init_engine(model_variant: str = "medium", device: str = "auto"):
    global GLOBAL_MODEL, GLOBAL_DEVICE, GLOBAL_GPU_NAME, GLOBAL_MODEL_NAME, GLOBAL_MODEL_PATH

    if device == "auto":
        GLOBAL_DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"
    else:
        GLOBAL_DEVICE = device

    GLOBAL_MODEL_NAME = model_variant
    GLOBAL_MODEL_PATH = get_model_path(model_variant)

    print(f"Loading EraX Model [{GLOBAL_MODEL_PATH.name}] on {GLOBAL_DEVICE} ({GLOBAL_GPU_NAME})...")
    t0 = time.perf_counter()
    GLOBAL_MODEL = YOLO(str(GLOBAL_MODEL_PATH))

    # Enable FP16 half precision on CUDA
    if GLOBAL_DEVICE.startswith("cuda") and torch.cuda.is_available():
        if torch.cuda.get_device_capability()[0] >= 7:
            GLOBAL_MODEL.half()
            print("  FP16 half-precision active.")

        # Warmup GPU
        dummy = np.zeros((640, 640, 3), dtype=np.uint8)
        GLOBAL_MODEL.predict(source=dummy, imgsz=640, device=GLOBAL_DEVICE, verbose=False)

    print(f"EraX Censor Engine ready in {time.perf_counter() - t0:.2f}s.")


class CensorApiHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, data: dict):
        try:
            response_bytes = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(response_bytes)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()
            self.wfile.write(response_bytes)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Client disconnected early (e.g. timeout or cancelled)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path in ("/health", "/api/censor/health", "/status", "/api/censor/status"):
            self._send_json(200, {
                "status": "online",
                "device": GLOBAL_DEVICE,
                "gpuName": GLOBAL_GPU_NAME,
                "cudaAvailable": torch.cuda.is_available(),
                "nvencAvailable": check_nvenc_available(),
                "model": GLOBAL_MODEL_NAME,
                "modelFile": GLOBAL_MODEL_PATH.name if GLOBAL_MODEL_PATH else "",
                "availableStyles": AVAILABLE_STYLES,
                "availableClasses": CLASS_NAMES,
            })
            return
        elif parsed.path in ("/api/censor/video/progress", "/censor/video/progress"):
            qs = parse_qs(parsed.query)
            job_id = qs.get("jobId", [""])[0] or qs.get("job_id", [""])[0]
            if not job_id:
                self._send_json(400, {"error": "Missing jobId parameter"})
                return
            with JOBS_LOCK:
                job_data = ACTIVE_JOBS.get(job_id)
            if not job_data:
                self._send_json(200, {
                    "jobId": job_id,
                    "status": "pending",
                    "phase": "waiting",
                    "currentFrame": 0,
                    "totalFrames": 0,
                    "percent": 0.0,
                    "detectionsCount": 0,
                    "fps": 0.0,
                    "elapsedSec": 0.0,
                    "etaSec": 0.0,
                })
                return
            self._send_json(200, job_data)
            return

        self._send_json(404, {"error": "Endpoint not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        content_length = int(self.headers.get("Content-Length", 0))
        body_bytes = self.rfile.read(content_length) if content_length > 0 else b"{}"

        try:
            req_data = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
        except Exception as e:
            self._send_json(400, {"error": f"Invalid JSON payload: {str(e)}"})
            return

        if parsed.path in ("/api/censor/apply", "/censor/apply", "/apply"):
            self._handle_apply(req_data)
        elif parsed.path in ("/api/censor/showcase", "/censor/showcase", "/showcase"):
            self._handle_showcase(req_data)
        elif parsed.path in ("/api/censor/batch", "/censor/batch", "/batch"):
            self._handle_batch(req_data)
        elif parsed.path in ("/api/censor/classify", "/censor/classify", "/classify"):
            self._handle_classify(req_data)
        elif parsed.path in ("/api/censor/video/sample", "/censor/video/sample", "/video/sample"):
            self._handle_video_sample(req_data)
        elif parsed.path in ("/api/censor/video", "/censor/video", "/video"):
            self._handle_video(req_data)
        else:
            self._send_json(404, {"error": f"Unknown endpoint: {parsed.path}"})

    def _handle_apply(self, req: dict):
        image_path = req.get("imagePath") or req.get("image_path")
        output_path = req.get("outputPath") or req.get("output_path")
        image_base64 = req.get("imageBase64") or req.get("image_base64")
        image_format = req.get("format", "jpg").lower().replace(".", "")
        style = req.get("style", "blur")
        scale = float(req.get("scale", 1.0))
        margin = float(req.get("margin", 0.12))
        shape = req.get("shape", "ellipse")
        feather = float(req.get("feather", 0.25))
        blur_radius = int(req.get("blurRadius") or req.get("blur_radius", 35))
        pixel_size = int(req.get("pixelSize") or req.get("pixel_size", 18))
        conf_thresh = float(req.get("conf", 0.15))
        adaptive = req.get("adaptive", True)
        targets = req.get("targets", ["all"])
        classes = req.get("classes", None)
        style_options = req.get("styleOptions") or req.get("style_options") or {}
        imgsz = int(req.get("imgsz") or req.get("img_sz", 960))
        augment = bool(req.get("augment", False))

        target_classes = resolve_target_classes(targets=targets, classes=classes)

        # In-memory base64 path (works across Docker containers and network)
        if image_base64:
            try:
                t0 = time.perf_counter()
                img_data = base64.b64decode(image_base64)
                nparr = np.frombuffer(img_data, np.uint8)
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if img is None:
                    self._send_json(400, {"error": "Failed to decode base64 image data"})
                    return

                detections = detect_nsfw(
                    model=GLOBAL_MODEL,
                    image_bgr=img,
                    target_classes=target_classes,
                    conf_threshold=conf_thresh,
                    class_conf=DEFAULT_CLASS_CONF,
                    imgsz=imgsz,
                    augment=augment,
                    device=GLOBAL_DEVICE,
                )

                if detections:
                    censored_img = apply_censor(
                        image=img,
                        detections=detections,
                        style=style,
                        scale=scale,
                        margin=margin,
                        shape=shape,
                        feather=feather,
                        blur_radius=blur_radius,
                        pixel_size=pixel_size,
                        adaptive_areola=adaptive,
                        style_options=style_options,
                    )
                else:
                    censored_img = img

                ext_dot = f".{image_format}" if image_format in ("jpg", "jpeg", "png", "webp") else ".jpg"
                if ext_dot in (".jpg", ".jpeg"):
                    encode_params = [cv2.IMWRITE_JPEG_QUALITY, 100]
                elif ext_dot == ".webp":
                    encode_params = [cv2.IMWRITE_WEBP_QUALITY, 100]
                elif ext_dot == ".png":
                    encode_params = [cv2.IMWRITE_PNG_COMPRESSION, 1]
                else:
                    encode_params = [cv2.IMWRITE_JPEG_QUALITY, 100]

                ok, buf = cv2.imencode(ext_dot, censored_img, encode_params)
                if not ok:
                    self._send_json(500, {"error": "Failed to encode censored image"})
                    return

                censored_b64 = base64.b64encode(buf).decode("utf-8")
                elapsed = time.perf_counter() - t0

                if output_path:
                    try:
                        save_image_high_quality(Path(output_path), censored_img)
                    except Exception:
                        pass

                self._send_json(200, {
                    "success": True,
                    "outputPath": output_path or "",
                    "censoredBase64": censored_b64,
                    "detectionsCount": len(detections),
                    "elapsedMs": round(elapsed * 1000, 2),
                    "style": style,
                })
                return
            except Exception as e:
                self._send_json(500, {"error": f"In-memory censoring failed: {str(e)}"})
                return

        # Direct file path mode
        if not image_path:
            self._send_json(400, {"error": "Missing imagePath or imageBase64"})
            return

        img_p = Path(image_path)
        if not img_p.exists():
            self._send_json(404, {"error": f"Input image does not exist: {image_path}"})
            return

        if not output_path:
            clean_stem = re.sub(r'(_censored)+$', '', img_p.stem)
            output_path = str(img_p.parent / f"{clean_stem}_censored{img_p.suffix}")
        out_p = Path(output_path)

        try:
            success, n_dets, elapsed = process_image(
                image_path=img_p,
                output_path=out_p,
                model=GLOBAL_MODEL,
                target_classes=target_classes,
                style=style,
                scale=scale,
                margin=margin,
                shape=shape,
                feather=feather,
                blur_radius=blur_radius,
                pixel_size=pixel_size,
                conf_threshold=conf_thresh,
                imgsz=imgsz,
                augment=augment,
                device=GLOBAL_DEVICE,
                adaptive_areola=adaptive,
                style_options=style_options,
            )

            self._send_json(200, {
                "success": success,
                "outputPath": str(out_p),
                "detectionsCount": n_dets,
                "elapsedMs": round(elapsed * 1000, 2),
                "style": style,
            })
        except Exception as e:
            self._send_json(500, {"error": f"Censoring failed: {str(e)}"})

    def _handle_showcase(self, req: dict):
        image_path = req.get("imagePath") or req.get("image_path")
        output_dir = req.get("outputDir") or req.get("output_dir")
        scale = float(req.get("scale", 1.0))
        margin = float(req.get("margin", 0.12))
        feather = float(req.get("feather", 0.25))
        targets = req.get("targets", ["all"])

        if not image_path:
            self._send_json(400, {"error": "Missing imagePath"})
            return

        img_p = Path(image_path)
        if not img_p.exists():
            self._send_json(404, {"error": f"Input image does not exist: {image_path}"})
            return

        if not output_dir:
            out_dir = img_p.parent / f"{img_p.stem}_showcase"
        else:
            out_dir = Path(output_dir)

        target_classes = resolve_target_classes(targets=targets)

        try:
            t0 = time.perf_counter()
            grid_file, all_files = run_showcase(
                image_path=img_p,
                output_dir=out_dir,
                model=GLOBAL_MODEL,
                target_classes=target_classes,
                scale=scale,
                margin=margin,
                feather=feather,
                device=GLOBAL_DEVICE,
            )
            elapsed = time.perf_counter() - t0

            self._send_json(200, {
                "success": True,
                "gridPath": str(grid_file),
                "styleVariants": {k: str(v) for k, v in all_files.items()},
                "elapsedMs": round(elapsed * 1000, 2),
            })
        except Exception as e:
            self._send_json(500, {"error": f"Showcase generation failed: {str(e)}"})

    def _handle_batch(self, req: dict):
        files_raw = req.get("files", [])
        output_paths_raw = req.get("outputPaths", [])
        images_payload = req.get("images", [])
        style = req.get("style", "blur")
        scale = float(req.get("scale", 1.0))
        margin = float(req.get("margin", 0.12))
        shape = req.get("shape", "ellipse")
        feather = float(req.get("feather", 0.25))
        blur_radius = int(req.get("blurRadius") or req.get("blur_radius", 35))
        pixel_size = int(req.get("pixelSize") or req.get("pixel_size", 18))
        conf_thresh = float(req.get("conf", 0.15))
        adaptive = req.get("adaptive", True)
        targets = req.get("targets", ["all"])
        style_options = req.get("styleOptions") or req.get("style_options") or {}
        imgsz = int(req.get("imgsz") or req.get("img_sz", 960))
        augment = bool(req.get("augment", False))

        target_classes = resolve_target_classes(targets=targets)

        # In-memory batch mode (base64 image payload)
        if images_payload:
            try:
                t0 = time.perf_counter()
                items_out = []
                processed_count = 0
                total_dets = 0

                for itm in images_payload:
                    itm_b64 = itm.get("imageBase64") or itm.get("image_base64")
                    itm_path = itm.get("path", "")
                    itm_format = itm.get("format", "jpg").lower().replace(".", "")
                    itm_opts = itm.get("styleOptions") or style_options
                    if not itm_b64:
                        continue

                    try:
                        t_item0 = time.perf_counter()
                        img_data = base64.b64decode(itm_b64)
                        nparr = np.frombuffer(img_data, np.uint8)
                        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                        if img is None:
                            items_out.append({"path": itm_path, "success": False, "error": "decode error"})
                            continue

                        detections = detect_nsfw(
                            model=GLOBAL_MODEL,
                            image_bgr=img,
                            target_classes=target_classes,
                            conf_threshold=conf_thresh,
                            class_conf=DEFAULT_CLASS_CONF,
                            imgsz=imgsz,
                            augment=augment,
                            device=GLOBAL_DEVICE,
                        )

                        if detections:
                            censored_img = apply_censor(
                                image=img,
                                detections=detections,
                                style=style,
                                scale=scale,
                                margin=margin,
                                shape=shape,
                                feather=feather,
                                blur_radius=blur_radius,
                                pixel_size=pixel_size,
                                adaptive_areola=adaptive,
                                style_options=itm_opts,
                            )

                            ext_dot = f".{itm_format}" if itm_format in ("jpg", "jpeg", "png", "webp") else ".jpg"
                            if ext_dot in (".jpg", ".jpeg"):
                                encode_params = [cv2.IMWRITE_JPEG_QUALITY, 100]
                            elif ext_dot == ".webp":
                                encode_params = [cv2.IMWRITE_WEBP_QUALITY, 100]
                            elif ext_dot == ".png":
                                encode_params = [cv2.IMWRITE_PNG_COMPRESSION, 1]
                            else:
                                encode_params = [cv2.IMWRITE_JPEG_QUALITY, 100]

                            ok, buf = cv2.imencode(ext_dot, censored_img, encode_params)
                            if not ok:
                                items_out.append({"path": itm_path, "success": False, "error": "encode error"})
                                continue

                            censored_b64 = base64.b64encode(buf).decode("utf-8")
                        else:
                            censored_b64 = ""

                        item_el = time.perf_counter() - t_item0

                        processed_count += 1
                        total_dets += len(detections)
                        items_out.append({
                            "path": itm_path,
                            "success": True,
                            "censoredBase64": censored_b64,
                            "detections": len(detections),
                            "elapsedSec": round(item_el, 3),
                        })
                    except Exception as ex:
                        items_out.append({"path": itm_path, "success": False, "error": str(ex)})

                elapsed = time.perf_counter() - t0
                self._send_json(200, {
                    "success": True,
                    "processedCount": processed_count,
                    "totalDetections": total_dets,
                    "elapsedMs": round(elapsed * 1000, 2),
                    "items": items_out,
                })
                return
            except Exception as e:
                self._send_json(500, {"error": f"In-memory batch censoring failed: {str(e)}"})
                return

        # Direct disk files mode
        files = [Path(f) for f in files_raw if Path(f).exists()]
        if not files:
            self._send_json(400, {"error": "No valid image files provided"})
            return

        if len(output_paths_raw) == len(files):
            output_paths = [Path(o) for o in output_paths_raw]
        else:
            output_paths = [f.parent / f"{f.stem}_censored{f.suffix}" for f in files]

        try:
            t0 = time.perf_counter()
            results = process_batch(
                files=files,
                output_paths=output_paths,
                model=GLOBAL_MODEL,
                target_classes=target_classes,
                style=style,
                scale=scale,
                margin=margin,
                shape=shape,
                feather=feather,
                blur_radius=blur_radius,
                pixel_size=pixel_size,
                conf_threshold=conf_thresh,
                imgsz=imgsz,
                augment=augment,
                device=GLOBAL_DEVICE,
                adaptive_areola=adaptive,
                style_options=style_options,
            )
            elapsed = time.perf_counter() - t0

            processed_count = sum(1 for _, ok, _, _ in results if ok)
            total_dets = sum(n for _, ok, n, _ in results if ok)

            self._send_json(200, {
                "success": True,
                "processedCount": processed_count,
                "totalDetections": total_dets,
                "elapsedMs": round(elapsed * 1000, 2),
                "items": [
                    {"filename": fname, "success": ok, "detections": n, "elapsedSec": el}
                    for fname, ok, n, el in results
                ],
            })
        except Exception as e:
            self._send_json(500, {"error": f"Batch censoring failed: {str(e)}"})

    def _handle_classify(self, req: dict):
        """
        Classifies images by detecting all NSFW / anatomical objects and returns detected classes and metadata.
        Does not modify or write censored images to disk.
        """
        files_raw = req.get("files", [])
        images_payload = req.get("images", [])
        conf_thresh = float(req.get("conf", 0.15))
        class_conf_overrides = req.get("classConf") or req.get("class_conf") or {}
        host_lib = req.get("hostLibraryPath") or req.get("host_library_path")
        imgsz = int(req.get("imgsz") or req.get("img_sz", 960))
        augment = bool(req.get("augment", False))

        active_class_conf = dict(DEFAULT_CLASS_CONF)
        if isinstance(class_conf_overrides, dict):
            for k, v in class_conf_overrides.items():
                if k in active_class_conf:
                    try:
                        active_class_conf[k] = float(v)
                    except Exception:
                        pass

        target_classes = set(CLASS_NAMES)
        items_out = []
        t0 = time.perf_counter()

        # 1. In-memory batch mode (base64 image payload)
        if images_payload:
            for itm in images_payload:
                itm_b64 = itm.get("imageBase64") or itm.get("image_base64")
                itm_path = itm.get("path", "")
                if not itm_b64:
                    continue

                try:
                    t_item0 = time.perf_counter()
                    img_data = base64.b64decode(itm_b64)
                    nparr = np.frombuffer(img_data, np.uint8)
                    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                    if img is None:
                        items_out.append({"path": itm_path, "success": False, "error": "decode error", "classes": []})
                        continue

                    detections = detect_nsfw(
                        model=GLOBAL_MODEL,
                        image_bgr=img,
                        target_classes=target_classes,
                        conf_threshold=conf_thresh,
                        class_conf=active_class_conf,
                        imgsz=imgsz,
                        augment=augment,
                        device=GLOBAL_DEVICE,
                    )

                    detected_classes = sorted(list({d.get("class", "").lower() for d in detections if d.get("class")}))
                    item_el = time.perf_counter() - t_item0

                    items_out.append({
                        "path": itm_path,
                        "success": True,
                        "classes": detected_classes,
                        "detectionsCount": len(detections),
                        "detections": [
                            {
                                "class": d.get("class"),
                                "conf": round(float(d.get("conf", 0.0)), 3),
                                "box": [int(b) for b in d.get("box", (0, 0, 0, 0))],
                            }
                            for d in detections
                        ],
                        "elapsedSec": round(item_el, 3),
                    })
                except Exception as ex:
                    items_out.append({"path": itm_path, "success": False, "error": str(ex), "classes": []})

            elapsed = time.perf_counter() - t0
            self._send_json(200, {
                "success": True,
                "totalCount": len(items_out),
                "elapsedMs": round(elapsed * 1000, 2),
                "items": items_out,
            })
            return

        # 2. Direct disk files mode
        for f_raw in files_raw:
            f_path_str = str(f_raw)
            resolved_p = _resolve_path(f_path_str, host_library=host_lib)
            if not resolved_p.exists() or not resolved_p.is_file():
                items_out.append({"path": f_path_str, "success": False, "error": "File not found", "classes": []})
                continue

            try:
                t_item0 = time.perf_counter()
                img = cv2.imread(str(resolved_p))
                if img is None:
                    items_out.append({"path": f_path_str, "success": False, "error": "Image read error", "classes": []})
                    continue

                detections = detect_nsfw(
                    model=GLOBAL_MODEL,
                    image_bgr=img,
                    target_classes=target_classes,
                    conf_threshold=conf_thresh,
                    class_conf=active_class_conf,
                    imgsz=imgsz,
                    augment=augment,
                    device=GLOBAL_DEVICE,
                )

                detected_classes = sorted(list({d.get("class", "").lower() for d in detections if d.get("class")}))
                item_el = time.perf_counter() - t_item0

                items_out.append({
                    "path": f_path_str,
                    "success": True,
                    "classes": detected_classes,
                    "detectionsCount": len(detections),
                    "detections": [
                        {
                            "class": d.get("class"),
                            "conf": round(float(d.get("conf", 0.0)), 3),
                            "box": [int(b) for b in d.get("box", (0, 0, 0, 0))],
                        }
                        for d in detections
                    ],
                    "elapsedSec": round(item_el, 3),
                })
            except Exception as ex:
                items_out.append({"path": f_path_str, "success": False, "error": str(ex), "classes": []})

        elapsed = time.perf_counter() - t0
        self._send_json(200, {
            "success": True,
            "totalCount": len(items_out),
            "elapsedMs": round(elapsed * 1000, 2),
            "items": items_out,
        })

    def _handle_video(self, req: dict):
        video_path = req.get("videoPath") or req.get("video_path")
        output_path = req.get("outputPath") or req.get("output_path")
        rel_path = req.get("relativePath") or req.get("relative_path")
        host_lib = req.get("hostLibraryPath") or req.get("host_library_path")
        job_id = req.get("jobId") or req.get("job_id") or f"job_{int(time.time()*1000)}"
        style = req.get("style", "blur")
        scale = float(req.get("scale", 1.0))
        margin = float(req.get("margin", 0.12))
        shape = req.get("shape", "ellipse")
        feather = float(req.get("feather", 0.25))
        blur_radius = int(req.get("blurRadius") or req.get("blur_radius", 35))
        pixel_size = int(req.get("pixelSize") or req.get("pixel_size", 18))
        conf_thresh = float(req.get("conf", 0.15))
        targets = req.get("targets", ["all"])
        classes = req.get("classes", None)
        adaptive = bool(req.get("adaptive", False))
        style_options = req.get("styleOptions") or req.get("style_options") or {}

        if not video_path and not rel_path:
            self._send_json(400, {"error": "Missing videoPath or relativePath parameter"})
            return

        in_p = _resolve_path(video_path, rel_path=rel_path, host_library=host_lib)
        if not in_p.exists():
            with JOBS_LOCK:
                ACTIVE_JOBS[job_id] = {
                    "jobId": job_id,
                    "status": "failed",
                    "phase": "error",
                    "error": f"Video file not found: {video_path or rel_path}",
                }
            self._send_json(404, {"error": f"Video file not found: {video_path or rel_path}"})
            return

        if not output_path:
            clean_stem = re.sub(r'(_censored)+$', '', in_p.stem, flags=re.IGNORECASE)
            out_p = in_p.parent / f"{clean_stem}_censored{in_p.suffix}"
        else:
            clean_out = urllib.parse.unquote(output_path).strip()
            out_p = Path(clean_out)
            if not out_p.parent.exists():
                clean_stem = re.sub(r'(_censored)+$', '', in_p.stem, flags=re.IGNORECASE)
                out_p = in_p.parent / f"{clean_stem}_censored{in_p.suffix}"

        out_p.parent.mkdir(parents=True, exist_ok=True)

        def _on_progress(prog_dict: dict):
            with JOBS_LOCK:
                ACTIVE_JOBS[job_id] = {
                    "jobId": job_id,
                    **prog_dict,
                }

        try:
            res = process_video(
                input_path=in_p,
                output_path=out_p,
                model=GLOBAL_MODEL,
                targets=targets,
                classes=classes,
                style=style,
                shape=shape,
                scale=scale,
                margin=margin,
                feather=feather,
                blur_radius=blur_radius,
                pixel_size=pixel_size,
                conf_threshold=conf_thresh,
                class_conf=DEFAULT_CLASS_CONF,
                device=GLOBAL_DEVICE,
                adaptive_areola=adaptive,
                style_options=style_options,
                progress_cb=_on_progress,
            )
            res["outputPath"] = str(out_p)
            res["jobId"] = job_id
            with JOBS_LOCK:
                ACTIVE_JOBS[job_id] = {
                    "jobId": job_id,
                    "status": "completed",
                    "phase": "done",
                    "currentFrame": res.get("totalFrames", 0),
                    "totalFrames": res.get("totalFrames", 0),
                    "percent": 100.0,
                    "detectionsCount": res.get("detectionsCount", 0),
                    "elapsedSec": round(res.get("elapsedMs", 0) / 1000.0, 2),
                    "etaSec": 0.0,
                    "result": res,
                }
            self._send_json(200, res)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Client disconnected early (e.g. timeout or closed tab)
        except Exception as e:
            with JOBS_LOCK:
                ACTIVE_JOBS[job_id] = {
                    "jobId": job_id,
                    "status": "failed",
                    "phase": "error",
                    "error": str(e),
                }
            self._send_json(500, {"error": f"Video censoring failed: {str(e)}"})

    def _handle_video_sample(self, req: dict):
        video_path = req.get("videoPath") or req.get("video_path")
        rel_path = req.get("relativePath") or req.get("relative_path")
        host_lib = req.get("hostLibraryPath") or req.get("host_library_path")
        frame_count = int(req.get("frameCount") or req.get("frame_count", 6))
        frame_count = max(1, min(18, frame_count))

        style = req.get("style", "blur")
        scale = float(req.get("scale", 1.0))
        margin = float(req.get("margin", 0.12))
        shape = req.get("shape", "ellipse")
        feather = float(req.get("feather", 0.25))
        blur_radius = int(req.get("blurRadius") or req.get("blur_radius", 35))
        pixel_size = int(req.get("pixelSize") or req.get("pixel_size", 18))
        conf_thresh = float(req.get("conf", 0.15))
        targets = req.get("targets", ["all"])
        classes = req.get("classes", None)
        adaptive = bool(req.get("adaptive", True))
        style_options = req.get("styleOptions") or req.get("style_options") or {}

        if not video_path and not rel_path:
            self._send_json(400, {"error": "Missing videoPath or relativePath parameter"})
            return

        in_p = _resolve_path(video_path, rel_path=rel_path, host_library=host_lib)
        if not in_p.exists():
            self._send_json(404, {"error": f"Video file not found: {video_path or rel_path}"})
            return

        cap = cv2.VideoCapture(str(in_p))
        if not cap.isOpened():
            self._send_json(500, {"error": f"Failed to open video file: {in_p}"})
            return

        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        if fps <= 0 or math.isnan(fps):
            fps = 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

        if total_frames <= 0:
            cap.release()
            self._send_json(500, {"error": "Could not determine frame count of video"})
            return

        target_classes = resolve_target_classes(targets=targets, classes=classes)
        sample_indices = []
        if frame_count == 1:
            sample_indices = [int(total_frames * 0.3)]
        else:
            for k in range(frame_count):
                pct = 0.08 + (0.84 / max(1, frame_count - 1)) * k
                f_idx = int(total_frames * pct)
                f_idx = max(0, min(total_frames - 1, f_idx))
                sample_indices.append(f_idx)

        results = []
        for f_idx in sample_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
            ret, frame = cap.read()
            if not ret or frame is None:
                continue

            sec = round(f_idx / fps, 1)
            mins = int(sec // 60)
            rem_sec = int(sec % 60)
            time_formatted = f"{mins:02d}:{rem_sec:02d}"

            detections = detect_nsfw(
                model=GLOBAL_MODEL,
                image_bgr=frame,
                target_classes=target_classes,
                conf_threshold=conf_thresh,
                class_conf=DEFAULT_CLASS_CONF,
                device=GLOBAL_DEVICE,
            )

            if detections:
                censored = apply_censor(
                    image=frame,
                    detections=detections,
                    style=style,
                    scale=scale,
                    margin=margin,
                    shape=shape,
                    feather=feather,
                    blur_radius=blur_radius,
                    pixel_size=pixel_size,
                    adaptive_areola=adaptive,
                    style_options=style_options,
                )
            else:
                censored = frame

            h, w = frame.shape[:2]
            max_dim = 960
            if max(h, w) > max_dim:
                scale_factor = max_dim / float(max(h, w))
                new_w, new_h = int(w * scale_factor), int(h * scale_factor)
                frame_thumb = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)
                censored_thumb = cv2.resize(censored, (new_w, new_h), interpolation=cv2.INTER_AREA)
            else:
                frame_thumb = frame
                censored_thumb = censored

            _, orig_buf = cv2.imencode(".jpg", frame_thumb, [cv2.IMWRITE_JPEG_QUALITY, 85])
            _, cens_buf = cv2.imencode(".jpg", censored_thumb, [cv2.IMWRITE_JPEG_QUALITY, 85])

            orig_b64 = "data:image/jpeg;base64," + base64.b64encode(orig_buf).decode("utf-8")
            cens_b64 = "data:image/jpeg;base64," + base64.b64encode(cens_buf).decode("utf-8")

            det_summary = [
                {
                    "class": d.get("class", ""),
                    "conf": round(float(d.get("conf", 0.0)), 2),
                    "box": d.get("box", [0, 0, 0, 0]),
                }
                for d in detections
            ]

            results.append({
                "frameIndex": f_idx,
                "timestampSec": sec,
                "timestampFormatted": time_formatted,
                "originalUrl": orig_b64,
                "censoredUrl": cens_b64,
                "detections": det_summary,
                "detectionsCount": len(detections),
            })

        cap.release()
        self._send_json(200, {
            "success": True,
            "totalFrames": total_frames,
            "fps": fps,
            "durationSec": round(total_frames / fps, 1),
            "samples": results,
        })



def main():
    global GLOBAL_LIBRARY_DIR

    parser = argparse.ArgumentParser(description="EraX NSFW Censor Sidecar HTTP API Server")
    parser.add_argument("--port", type=int, default=4315, help="HTTP Port (default: 4315)")
    parser.add_argument("--host", type=str, default="127.0.0.1", help="HTTP Host (default: 127.0.0.1)")
    parser.add_argument("--model", type=str, default="medium", help="Model variant (nano, small, medium)")
    parser.add_argument("--device", type=str, default="auto", help="Device (auto, cuda, cpu)")
    parser.add_argument("--library-dir", "--library", type=str, default=None, help="Host path to reference library")
    args = parser.parse_args()

    if args.library_dir:
        GLOBAL_LIBRARY_DIR = Path(args.library_dir).resolve()
        print(f"Library directory set to: {GLOBAL_LIBRARY_DIR}")

    init_engine(model_variant=args.model, device=args.device)

    server = ThreadingHTTPServer((args.host, args.port), CensorApiHandler)
    print(f"\n🚀 EraX Censor Sidecar API running on http://{args.host}:{args.port}")
    print("Press Ctrl+C to stop.\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down EraX Censor API server...")
        server.server_close()


if __name__ == "__main__":
    main()
