"""
Model Manager - EraX YOLO11 Model Downloader & Loader
Handles downloading weights from Hugging Face and loading YOLO model with CUDA/CPU support.
"""

import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Set
import urllib.request

# Available EraX models on Hugging Face
HF_REPO = "erax-ai/EraX-NSFW-V1.0"
MODEL_FILES = {
    "nano": "erax_nsfw_yolo11n.pt",
    "n": "erax_nsfw_yolo11n.pt",
    "small": "erax_nsfw_yolo11s.pt",
    "s": "erax_nsfw_yolo11s.pt",
    "medium": "erax_nsfw_yolo11m.pt",
    "m": "erax_nsfw_yolo11m.pt",
}

DEFAULT_MODELS_DIR = Path(__file__).resolve().parent / "models"

# EraX class mappings
CLASS_NAMES = ["anus", "make_love", "nipple", "penis", "vagina"]

# Default per-class confidence thresholds optimized for high precision & recall balance
DEFAULT_CLASS_CONF = {
    "anus": 0.20,
    "make_love": 0.25,
    "nipple": 0.20,
    "penis": 0.20,
    "vagina": 0.20,
}

# Semantic preset groups
TARGET_PRESETS = {
    "genitals": {"penis", "vagina", "anus", "make_love"},
    "genital": {"penis", "vagina", "anus", "make_love"},
    "insertion": {"penis", "vagina", "anus", "make_love"},
    "penetration": {"penis", "vagina", "anus", "make_love"},
    "nipples": {"nipple"},
    "nipple": {"nipple"},
    "breasts": {"nipple"},
    "breast": {"nipple"},
    "anus": {"anus"},
    "penis": {"penis"},
    "vagina": {"vagina"},
    "make_love": {"make_love"},
    "sexual_act": {"make_love"},
    "all": {"anus", "make_love", "nipple", "penis", "vagina"},
}


def parse_class_conf(class_conf_args: Optional[List[str]], global_conf: float = 0.15) -> dict:
    """
    Parses class-specific confidence overrides from CLI args.
    Accepts formats like: ['nipple=0.25', 'penis=0.20'] or ['nipple:0.25,penis:0.20'].
    Falls back to global_conf for unspecified classes.
    """
    conf_map = {cls_name: global_conf for cls_name in CLASS_NAMES}
    if not class_conf_args:
        return conf_map

    for item in class_conf_args:
        for pair in item.replace(",", " ").split():
            if "=" in pair:
                k, v = pair.split("=", 1)
            elif ":" in pair:
                k, v = pair.split(":", 1)
            else:
                continue
            k_clean = k.strip().lower()
            try:
                val = float(v.strip())
                if k_clean in CLASS_NAMES:
                    conf_map[k_clean] = val
                elif k_clean in TARGET_PRESETS:
                    for mapped_cls in TARGET_PRESETS[k_clean]:
                        conf_map[mapped_cls] = val
                else:
                    print(f"[Warning] Unknown class in --class-conf: '{k_clean}'. Valid: {CLASS_NAMES}")
            except ValueError:
                print(f"[Warning] Invalid confidence value in --class-conf: '{v}'")

    return conf_map


def resolve_target_classes(
    targets: Optional[list] = None,
    classes: Optional[list] = None,
) -> Set[str]:
    """
    Combines and resolves presets and explicit classes to a set of class names.
    If none provided, defaults to all classes.
    """
    selected: Set[str] = set()

    if not targets and not classes:
        # Default to all NSFW classes
        return set(CLASS_NAMES)

    if targets:
        for t in targets:
            key = str(t).strip().lower()
            if key in TARGET_PRESETS:
                selected.update(TARGET_PRESETS[key])
            elif key in CLASS_NAMES:
                selected.add(key)
            else:
                print(f"[Warning] Unknown target preset '{key}'. Available presets: {list(TARGET_PRESETS.keys())}")

    if classes:
        for c in classes:
            key = str(c).strip().lower()
            if key in CLASS_NAMES:
                selected.add(key)
            elif key in TARGET_PRESETS:
                selected.update(TARGET_PRESETS[key])
            else:
                print(f"[Warning] Unknown class '{key}'. Available classes: {CLASS_NAMES}")

    return selected if selected else set(CLASS_NAMES)


def download_progress_hook(count, block_size, total_size):
    if total_size > 0:
        percent = int(count * block_size * 100 / total_size)
        percent = min(100, percent)
        mb_down = (count * block_size) / (1024 * 1024)
        mb_total = total_size / (1024 * 1024)
        sys.stdout.write(f"\rDownloading EraX Model: {percent}% [{mb_down:.1f} MB / {mb_total:.1f} MB]")
        sys.stdout.flush()


def get_model_path(model_name_or_path: str, models_dir: Path = DEFAULT_MODELS_DIR) -> Path:
    """
    Resolves model path. If model is a preset name (e.g. 'nano', 'medium'),
    checks local cache or downloads from Hugging Face.
    """
    models_dir.mkdir(parents=True, exist_ok=True)

    # Check if direct file path was provided
    custom_path = Path(model_name_or_path)
    if custom_path.exists() and custom_path.is_file():
        return custom_path

    # Check preset
    key = model_name_or_path.lower()
    filename = MODEL_FILES.get(key, MODEL_FILES["nano"])
    target_path = models_dir / filename

    if target_path.exists() and target_path.stat().st_size > 1024 * 1024:
        return target_path

    print(f"\nModel '{filename}' not found locally. Downloading from Hugging Face ({HF_REPO})...")
    
    # Try huggingface_hub first
    try:
        from huggingface_hub import hf_hub_download
        downloaded = hf_hub_download(
            repo_id=HF_REPO,
            filename=filename,
            local_dir=str(models_dir),
            local_dir_use_symlinks=False,
        )
        print(f"\nDownloaded model to {downloaded}")
        return Path(downloaded)
    except Exception as e:
        print(f"huggingface_hub download attempt: {e}. Falling back to direct HTTPS download...")

    # Direct HTTPS fallback
    url = f"https://huggingface.co/{HF_REPO}/resolve/main/{filename}"
    urllib.request.urlretrieve(url, str(target_path), reporthook=download_progress_hook)
    print(f"\nModel saved to {target_path}")
    return target_path
