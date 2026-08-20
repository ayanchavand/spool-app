#!/usr/bin/env python3
"""
EraX NSFW Censor - Fast Resident HTTP API Server (Sidecar)
Keeps the YOLO11 model resident in VRAM for instant sub-50ms inference.
Zero-dependency HTTP implementation using Python's ThreadingHTTPServer.
"""

import argparse
import base64
import json
import os
import re
import sys
import time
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
)

# Global model state
GLOBAL_MODEL = None
GLOBAL_DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"
GLOBAL_GPU_NAME = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
GLOBAL_MODEL_NAME = "medium"
GLOBAL_MODEL_PATH = None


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
        response_bytes = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response_bytes)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(response_bytes)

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
                "model": GLOBAL_MODEL_NAME,
                "modelFile": GLOBAL_MODEL_PATH.name if GLOBAL_MODEL_PATH else "",
                "availableStyles": AVAILABLE_STYLES,
                "availableClasses": CLASS_NAMES,
            })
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
                        else:
                            censored_img = img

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


def main():
    parser = argparse.ArgumentParser(description="EraX NSFW Censor Sidecar HTTP API Server")
    parser.add_argument("--port", type=int, default=4315, help="HTTP Port (default: 4315)")
    parser.add_argument("--host", type=str, default="127.0.0.1", help="HTTP Host (default: 127.0.0.1)")
    parser.add_argument("--model", type=str, default="medium", help="Model variant (nano, small, medium)")
    parser.add_argument("--device", type=str, default="auto", help="Device (auto, cuda, cpu)")
    args = parser.parse_args()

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
