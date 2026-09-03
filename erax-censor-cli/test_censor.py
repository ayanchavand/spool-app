import os
import sys
from pathlib import Path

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

from censor_engine import (
    apply_censor,
    expand_box,
    AVAILABLE_STYLES,
    fuse_insertion_detections,
    localize_make_love_cleft,
)
from model_manager import get_model_path, resolve_target_classes, parse_class_conf, MODEL_FILES
from censor import detect_nsfw, nms_boxes, process_image, process_batch, TemporalBoxTracker


def test_cuda_and_model():
    print("=" * 60)
    print("1. Testing CUDA & PyTorch Environment...")
    print(f"PyTorch Version: {torch.__version__}")
    print(f"CUDA Available: {torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(f"Device Name: {torch.cuda.get_device_name(0)}")
        print(f"Device Count: {torch.cuda.device_count()}")
    else:
        print("[WARNING] CUDA not available, using CPU.")

    print("\n2. Testing EraX Model Resolution & Loading...")
    # Test nano, small, and medium model path resolution
    for variant in ["nano", "n", "small", "s", "medium", "m"]:
        p = get_model_path(variant)
        print(f"Model variant '{variant}' -> {p.name}")
        assert p.exists(), f"Model file does not exist: {p}"

    model_path = get_model_path("nano")
    model = YOLO(str(model_path))
    print(f"Model Classes: {model.names}")
    assert len(model.names) == 5, f"Expected 5 classes, got {len(model.names)}"
    return model


def test_target_and_conf_resolution():
    print("\n3. Testing Target and Class Confidence Resolutions...")
    
    t1 = resolve_target_classes(targets=["genitals", "nipples"])
    print(f"Target 'genitals nipples' -> {t1}")
    assert "penis" in t1 and "vagina" in t1 and "nipple" in t1

    t2 = resolve_target_classes(targets=["all"])
    print(f"Target 'all' -> {t2}")
    assert len(t2) == 5

    t3 = resolve_target_classes(classes=["nipple"])
    print(f"Classes ['nipple'] -> {t3}")
    assert t3 == {"nipple"}

    # Test class-specific confidence parsing
    cc1 = parse_class_conf(["nipple=0.25", "penis=0.30"], global_conf=0.15)
    assert cc1["nipple"] == 0.25
    assert cc1["penis"] == 0.30
    assert cc1["vagina"] == 0.15
    print(f"Class conf parsing (nipple=0.25 penis=0.30) -> {cc1}")

    cc2 = parse_class_conf(["genitals:0.22"], global_conf=0.10)
    assert cc2["penis"] == 0.22 and cc2["vagina"] == 0.22 and cc2["anus"] == 0.22
    assert cc2["nipple"] == 0.10
    print(f"Preset conf parsing (genitals:0.22) -> {cc2}")
    print("✓ Target and confidence resolution tests PASSED!")


def test_continuous_nms():
    print("\n4a. Testing Continuous Coordinate NMS...")
    # Two overlapping boxes of same class with IoU > 0.5
    dets = [
        {"box": (100, 100, 200, 200), "class": "nipple", "conf": 0.90},
        {"box": (105, 105, 205, 205), "class": "nipple", "conf": 0.70},  # should be suppressed
        {"box": (300, 300, 400, 400), "class": "nipple", "conf": 0.85},  # distinct, keep
    ]
    res = nms_boxes(dets, iou_thresh=0.35)
    assert len(res) == 2, f"Expected 2 detections after NMS, got {len(res)}"
    assert res[0]["conf"] == 0.90
    assert res[1]["conf"] == 0.85

    # Agnostic NMS: overlapping boxes of different classes
    cross_dets = [
        {"box": (100, 100, 200, 200), "class": "penis", "conf": 0.95},
        {"box": (102, 102, 198, 198), "class": "vagina", "conf": 0.80},
    ]
    # Class-aware NMS preserves both
    res_aware = nms_boxes(cross_dets, iou_thresh=0.35, agnostic=False)
    assert len(res_aware) == 2
    # Agnostic NMS suppresses the lower-score overlapping box
    res_agnostic = nms_boxes(cross_dets, iou_thresh=0.35, agnostic=True)
    assert len(res_agnostic) == 1
    assert res_agnostic[0]["class"] == "penis"
    print("✓ Continuous coordinate and agnostic NMS tests PASSED!")


def test_censor_styles():
    print("\n4b. Testing ALL 11 Censor Filter Engines...")
    # Create test image: 400x400 with colored patterns
    img = np.zeros((400, 400, 3), dtype=np.uint8)
    img[:] = (200, 200, 200)
    # Draw sample target with multiple colors/gradient
    for i in range(100, 250):
        for j in range(100, 250):
            img[i, j] = ((i * 3) % 255, (j * 5) % 255, ((i + j) * 7) % 255)

    dets = [{"box": (100, 100, 250, 250), "class": "nipple", "conf": 0.95}]

    # Test ALL 11 styles produce visible changes
    for style_name in AVAILABLE_STYLES:
        original = img.copy()
        result = apply_censor(original, dets, style=style_name)
        assert not np.array_equal(img[110:240, 110:240], result[110:240, 110:240]), \
            f"Style '{style_name}' produced no visible change in the censored region"
        print(f"✓ {style_name} style applied successfully.")

    # Extra regression: blackout center pixel should be black
    blackout = apply_censor(img.copy(), dets, style="blackout")
    assert np.all(blackout[175, 175] == [0, 0, 0]), "Blackout center pixel is not black"
    print("✓ Blackout center-pixel regression check passed.")
    print(f"All {len(AVAILABLE_STYLES)} styles verified!")


def test_insertion_fusion_and_cleft():
    print("\n4c. Testing Genital Insertion Fusion & make_love Cleft Localization...")
    img_shape = (500, 500)

    # 1. Test adjacent/overlapping penis + vagina creates a synthetic insertion detection
    dets = [
        {"box": (150, 200, 250, 300), "class": "penis", "conf": 0.85},
        {"box": (230, 200, 330, 300), "class": "vagina", "conf": 0.80},
    ]
    fused = fuse_insertion_detections(dets, img_shape, proximity_thresh=35)
    assert len(fused) == 1, f"Expected 1 merged insertion detection, got {len(fused)}"
    assert fused[0]["class"] == "insertion"
    assert fused[0]["conf"] == 0.85
    assert "angle" in fused[0]
    print("✓ Adjacent penis + vagina cleanly subsumed into 1 synthetic insertion.")

    # 2. Test distant detections do NOT fuse
    distant_dets = [
        {"box": (50, 50, 100, 100), "class": "penis", "conf": 0.85},
        {"box": (350, 350, 450, 450), "class": "vagina", "conf": 0.80},
    ]
    distant_fused = fuse_insertion_detections(distant_dets, img_shape, proximity_thresh=35)
    assert len(distant_fused) == 2, "Distant detections should not fuse"
    print("✓ Distant detections correctly kept separate.")

    # 3. Test make_love cleft localization returns localized sub-box
    test_img = np.zeros((400, 400, 3), dtype=np.uint8)
    test_img[:] = (180, 190, 220)  # skin tone
    # Draw central darker/redder cleft in center
    cv2.circle(test_img, (200, 200), 25, (80, 80, 180), -1)
    (cx, cy), (cw, ch), angle = localize_make_love_cleft(test_img, (100, 100, 300, 300))
    assert 170 <= cx <= 230 and 170 <= cy <= 230, f"Cleft center ({cx}, {cy}) not centered near (200, 200)"
    assert cw < 150 and ch < 150, f"Cleft size ({cw}, {ch}) should be localized, not whole box"
    print(f"✓ make_love cleft localized at ({cx}, {cy}) size=({cw}, {ch}) angle={angle:.1f}°")


def test_temporal_tracker():
    print("\n4d. Testing Temporal Box Tracking & Persistence Buffer...")
    tracker = TemporalBoxTracker(max_persistence=3, iou_thresh=0.20, max_dist=60.0)

    # Frame 1: Detection appears
    f1_dets = [{"box": (100, 100, 200, 200), "class": "penis", "conf": 0.85}]
    t1 = tracker.update(f1_dets)
    assert len(t1) == 1
    assert t1[0]["class"] == "penis"
    print("✓ Frame 1: Track initialized.")

    # Frame 2: Slight movement
    f2_dets = [{"box": (105, 105, 205, 205), "class": "penis", "conf": 0.88}]
    t2 = tracker.update(f2_dets)
    assert len(t2) == 1
    print("✓ Frame 2: Track updated smoothly.")

    # Frame 3: Detection drops (penis occluded during thrusting) -> Persistence holds track!
    f3_dets = []
    t3 = tracker.update(f3_dets)
    assert len(t3) == 1, "Track should persist during temporary drop"
    print("✓ Frame 3: Track persisted across missing frame.")

    # Frames 4 & 5: Still missing -> persists up to max_persistence (3)
    tracker.update([])
    t5 = tracker.update([])
    assert len(t5) == 1, "Track should persist for 3 dropped frames"

    # Frame 6: Exceeds max_persistence -> track retired
    t6 = tracker.update([])
    assert len(t6) == 0, "Track should retire after max_persistence exceeded"
    print("✓ Frame 6: Track retired cleanly after timeout.")


def test_batch_processing(model):
    print("\n5b. Testing Batch Processing Pipeline with imgsz & augment...")
    device = "cuda:0" if torch.cuda.is_available() else "cpu"

    test_dir = Path(__file__).resolve().parent / "test_output"
    batch_out_dir = test_dir / "batch_test"
    batch_out_dir.mkdir(parents=True, exist_ok=True)

    # Create multiple dummy images
    input_files = []
    output_files = []
    for idx in range(3):
        inp = test_dir / f"batch_input_{idx}.jpg"
        out = batch_out_dir / f"batch_output_{idx}.jpg"
        dummy = np.random.randint(0, 255, (256, 256, 3), dtype=np.uint8)
        cv2.imwrite(str(inp), dummy)
        input_files.append(inp)
        output_files.append(out)

    targets = resolve_target_classes(["all"])
    results = process_batch(
        files=input_files,
        output_paths=output_files,
        model=model,
        target_classes=targets,
        style="blur",
        imgsz=640,
        augment=False,
        agnostic_nms=False,
        device=device,
        batch_size=4,
    )

    assert len(results) == 3, f"Expected 3 results, got {len(results)}"
    for fname, success, n_dets, elapsed in results:
        assert success, f"Batch processing failed for {fname}"
    for out_p in output_files:
        assert out_p.exists(), f"Batch output not created: {out_p}"
    print(f"✓ Batch processing: {len(results)} images processed successfully.")

    # Cleanup
    for f in input_files:
        f.unlink(missing_ok=True)


def test_full_inference_pipeline(model):
    print("\n6. Testing CUDA End-to-End Inference with imgsz=960 and TTA...")
    device = "cuda:0" if torch.cuda.is_available() else "cpu"

    # Create dummy image file
    test_dir = Path(__file__).resolve().parent / "test_output"
    test_dir.mkdir(exist_ok=True)
    input_file = test_dir / "sample_input.jpg"
    output_file = test_dir / "sample_output_blurred.jpg"

    dummy_img = np.random.randint(0, 255, (512, 512, 3), dtype=np.uint8)
    cv2.imwrite(str(input_file), dummy_img)

    targets = resolve_target_classes(["all"])
    class_conf = parse_class_conf(["nipple=0.20", "penis=0.15"], global_conf=0.15)
    success, n_dets, elapsed = process_image(
        image_path=input_file,
        output_path=output_file,
        model=model,
        target_classes=targets,
        style="blur",
        class_conf=class_conf,
        imgsz=960,
        augment=True,
        agnostic_nms=True,
        device=device,
    )

    print(f"Inference result: success={success}, detections={n_dets}, time={elapsed*1000:.1f}ms")
    assert success, "process_image failed"
    assert output_file.exists(), f"Output file was not created: {output_file}"
    print(f"✓ Saved output verified: {output_file}")


def main():
    model = test_cuda_and_model()
    test_target_and_conf_resolution()
    test_continuous_nms()
    test_censor_styles()
    test_insertion_fusion_and_cleft()
    test_temporal_tracker()
    test_batch_processing(model)
    test_full_inference_pipeline(model)
    print("\n" + "=" * 60)
    print("🎉 ALL ENHANCED ACCURACY TESTS PASSED SUCCESSFULLY!")
    print("=" * 60)


if __name__ == "__main__":
    main()
