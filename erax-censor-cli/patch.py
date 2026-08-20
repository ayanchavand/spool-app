import sys

with open(r'c:\Users\Ayan\Desktop\projects\erax-censor-cli\censor.py', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Change 1
content = content.replace(
    "return nms_boxes(matched_detections, iou_thresh=0.30)",
    "return nms_boxes(matched_detections, iou_thresh=iou_threshold)"
)

# 2. Change 2
content = content.replace(
"""    results = model.predict(
        source=image_bgr,
        conf=conf_threshold,
        iou=iou_threshold,
        device=device,
        verbose=False,
    )""",
"""    results = model.predict(
        source=image_bgr,
        conf=conf_threshold,
        iou=max(iou_threshold, 0.50),  # Permissive: let per-class NMS handle fine suppression
        device=device,
        verbose=False,
    )"""
)

# 3. Change 3
content = content.replace(
"""def detect_nsfw(
    model: YOLO,
    image_bgr: np.ndarray,
    target_classes: Set[str],
    conf_threshold: float = 0.20,
    iou_threshold: float = 0.40,
    device: str = "cuda",
) -> List[dict]:""",
"""def detect_nsfw(
    model: YOLO,
    image_bgr: np.ndarray,
    target_classes: Set[str],
    conf_threshold: float = 0.15,
    iou_threshold: float = 0.40,
    device: str = "cuda",
) -> List[dict]:"""
)

content = content.replace(
"""def process_image(
    image_path: Path,
    output_path: Path,
    model: YOLO,
    target_classes: Set[str],
    style: str = "blur",
    scale: float = 1.0,
    margin: float = 0.0,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 16,
    conf_threshold: float = 0.20,""",
"""def process_image(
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
    conf_threshold: float = 0.15,"""
)

content = content.replace(
"""def run_showcase(
    image_path: Path,
    output_dir: Path,
    model: YOLO,
    target_classes: Set[str],
    scale: float = 1.0,
    margin: float = 0.0,
    shape: str = "ellipse",
    feather: float = 0.25,
    blur_radius: int = 35,
    pixel_size: int = 16,
    conf_threshold: float = 0.20,""",
"""def run_showcase(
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
    conf_threshold: float = 0.15,"""
)

# 4. Change 4
content = content.replace(
"""    print("\\nLoading EraX YOLO model...")
    t_load_start = time.perf_counter()
    model = YOLO(str(model_path))
    t_load = time.perf_counter() - t_load_start
    print(f"Model loaded in {t_load:.2f}s.\\n")""",
"""    print("\\nLoading EraX YOLO model...")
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
        dummy = np.zeros((640, 640, 3), dtype=np.uint8)
        model.predict(source=dummy, device=device, verbose=False)
        if HAS_RICH:
            console.print(f"  [dim]CUDA warmup: {(time.perf_counter() - _warmup_t)*1000:.0f}ms[/dim]")
    print()"""
)

# 5. Change 5 - Imports
content = content.replace(
"""from typing import Dict, List, Optional, Set, Tuple

# Ensure Windows PyTorch CUDA DLLs can be loaded properly""",
"""from typing import Dict, List, Optional, Set, Tuple
from concurrent.futures import ThreadPoolExecutor, as_completed

# Ensure Windows PyTorch CUDA DLLs can be loaded properly"""
)

# 5. Change 5 - function
process_batch_str = """
def _load_image(path: Path) -> Tuple[Path, Optional[np.ndarray]]:
    \"\"\"Load an image from disk (designed for threadpool execution).\"\"\"
    img = cv2.imread(str(path))
    return path, img


def _save_image(path: Path, image: np.ndarray) -> Path:
    \"\"\"Save an image to disk (designed for threadpool execution).\"\"\"
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), image)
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
    iou_threshold: float = 0.40,
    device: str = "cuda",
    adaptive_areola: bool = True,
    draw_labels: bool = False,
    batch_size: int = 8,
) -> List[Tuple[str, bool, int, float]]:
    \"\"\"
    Process images in GPU-efficient batches with async I/O.
    Returns list of (filename, success, n_detections, elapsed_sec).
    \"\"\"
    results = []
    io_pool = ThreadPoolExecutor(max_workers=4)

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
            conf=conf_threshold,
            iou=max(iou_threshold, 0.50),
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
                for box_obj in result.boxes:
                    cls_id = int(box_obj.cls[0].item())
                    cls_name = names.get(cls_id, CLASS_NAMES[cls_id] if cls_id < len(CLASS_NAMES) else str(cls_id))
                    cls_name_clean = cls_name.lower().strip()
                    conf = float(box_obj.conf[0].item())
                    if cls_name_clean in target_classes:
                        coords = box_obj.xyxy[0].cpu().numpy().astype(int)
                        x1, y1, x2, y2 = coords
                        matched_detections.append({
                            "box": (int(x1), int(y1), int(x2), int(y2)),
                            "class": cls_name_clean,
                            "conf": conf,
                        })
                matched_detections = nms_boxes(matched_detections, iou_thresh=iou_threshold)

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
            )

            # Async save
            save_futures.append(io_pool.submit(_save_image, out_p, censored))
            elapsed = time.perf_counter() - t_img
            results.append((file_p.name, True, len(matched_detections), elapsed))

        # Wait for saves to complete
        for f in save_futures:
            f.result()

    io_pool.shutdown(wait=True)
    return results


def parse_args():"""

content = content.replace("def parse_args():", process_batch_str)

# 6. Change 6
old_loop = """    total_detections = 0
    total_time = 0.0
    processed_count = 0
    results_table = []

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
            iou_threshold=args.iou,
            device=device,
            adaptive_areola=args.adaptive,
            draw_labels=args.show_labels,
        )

        if success:
            processed_count += 1
            total_detections += n_dets
            total_time += elapsed
            results_table.append((file_p.name, str(n_dets), f"{elapsed*1000:.1f} ms", str(out_p)))"""

new_loop = """    total_detections = 0
    total_time = 0.0
    processed_count = 0
    results_table = []

    if is_batch and len(files) > 1:
        # Batch processing: GPU-efficient batched inference with async I/O
        output_paths = [output_dir / f"{fp.stem}_censored{fp.suffix}" for fp in files]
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
            iou_threshold=args.iou,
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
                iou_threshold=args.iou,
                device=device,
                adaptive_areola=args.adaptive,
                draw_labels=args.show_labels,
            )

            if success:
                processed_count += 1
                total_detections += n_dets
                total_time += elapsed
                results_table.append((file_p.name, str(n_dets), f"{elapsed*1000:.1f} ms", str(out_p)))"""

content = content.replace(old_loop, new_loop)

# 7. Change 7
content = content.replace(
"""    parser.add_argument(
        "--margin",
        type=float,
        default=0.0,
        help="Relative expansion margin (default: 0.0).",
    )""",
"""    parser.add_argument(
        "--margin",
        type=float,
        default=0.12,
        help="Relative expansion margin (default: 0.12).",
    )"""
)

with open(r'c:\Users\Ayan\Desktop\projects\erax-censor-cli\censor.py', 'w', encoding='utf-8') as f:
    f.write(content)
print("Done patches.")
