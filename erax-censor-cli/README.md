# EraX NSFW Image Censor CLI (CUDA Accelerated)

A fast, flexible command-line application that automatically detects and censors NSFW / sensitive content in images using **EraX YOLO11** models accelerated with **NVIDIA CUDA**.

---

## 🎨 11 Available Censoring Styles

| Style | Flag (`--style`) | Visual Appearance |
|---|---|---|
| **Gaussian Blur** | `blur` | Smooth natural Gaussian blur with feathered alpha blending |
| **Pixel Mosaic** | `pixelate` | Retro digital pixel mosaic grid |
| **Blackout** | `blackout` | Clean solid black / dark circle or box |
| **Frosted Glass** | `frosted_glass` | Textured ice / glass distortion refraction |
| **Anime Stamp** | `stamp` | Bold `[ CENSORED ]` / `[ REDACTED ]` anime badge |
| **Vignette Shadow** | `vignette` | Deep radial shadow halo fading outward |
| **Heart Sticker** | `heart` | Cute pink emoji heart sticker with white border |
| **Sparkle Star** | `star` | Golden anime sparkle star badge with outer aura |
| **Cyber Glitch** | `glitch` | Cyberpunk RGB channel split & horizontal scanline slice |
| **Manga Halftone** | `halftone` | Comic book / manga dot matrix halftone screen |
| **Cyber Neon** | `neon` | Futuristic cyan/magenta glowing cyber shield |

---

## 🚀 Quick Start Examples

### 1. Generate Showcase with All 11 Styles + Comparison Grid
```bash
python censor.py --input photo.jpg --showcase
```

### 2. Cute Heart Sticker Censor
```bash
python censor.py --input photo.jpg --output censored.jpg --targets nipples --style heart
```

### 3. Frosted Glass or Cyber Glitch
```bash
python censor.py --input photo.jpg --output censored.jpg --targets all --style frosted_glass
python censor.py --input photo.jpg --output censored.jpg --targets all --style glitch
```

### 4. Anime Censored Stamp
```bash
python censor.py --input photo.jpg --output censored.jpg --targets all --style stamp
```

### 1. Automatic Dynamic Areola Censor (Fits Exact Pigmentation Boundary)
```bash
python censor.py --input photo.jpg --output censored.jpg --targets nipples --style blackout --shape circle --adaptive
```

### 2. Fine-Tuned Scale Multiplier over Dynamic Boundary
```bash
# scale 0.90 = slightly tighter, 1.10 = slightly generous
python censor.py --input photo.jpg --output censored.jpg --targets nipples --scale 0.90
```

### 3. Natural Elliptical Feathered Blur on Dynamic Areola
```bash
python censor.py --input photo.jpg --output censored.jpg --targets nipples --style blur --shape ellipse --feather 0.30
```

### 4. Process an Entire Folder of Images
```bash
python censor.py --input ./my_images/ --output ./censored_images/ --targets all --style blackout --shape circle
```

### 5. Process an Entire Folder of Images
```bash
python censor.py --input ./my_images/ --output ./censored_images/ --style blur --scale 0.60
```

### 5. High-Accuracy Inference (High Resolution + Test-Time Augmentation)
```bash
# High-res inference with TTA for maximum detection recall on small or distant objects
python censor.py --input photo.jpg --output censored.jpg --imgsz 960 --augment

# Fine-tune per-class confidence thresholds to reduce false positives
python censor.py --input photo.jpg --output censored.jpg --class-conf nipple=0.20 penis=0.15 make_love=0.30
```

---

## ⚙️ Options & Arguments

| Argument | Description | Default |
|---|---|---|
| `-i`, `--input` | Path to input image file or directory | *(Required)* |
| `-o`, `--output` | Path to output image file or directory | `[name]_censored.ext` |
| `-t`, `--targets` | Target groups: `genitals`, `nipples`, `anus`, `all` | `all` |
| `-c`, `--classes` | Explicit class names: `anus`, `make_love`, `nipple`, `penis`, `vagina` | None |
| `-s`, `--style` | Censor style: `blur`, `pixelate`, `blackout`, `frosted_glass`, `stamp`, `vignette`, `heart`, `star`, `glitch`, `halftone`, `neon` | `blur` |
| `--blur-radius` | Blur strength (Gaussian kernel size) | `35` |
| `--pixel-size` | Pixel block size for pixelate style | `18` |
| `--margin` | Box expansion fraction (e.g. 0.12 = +12% margin) | `0.12` |
| `--conf` | Global minimum detection confidence threshold | `0.15` |
| `--class-conf` | Per-class confidence overrides (e.g. `--class-conf nipple=0.20 penis=0.15`) | `None` |
| `--iou` | NMS IoU suppression threshold | `0.40` |
| `--imgsz` | Inference input resolution (e.g. `640`, `960`, `1024`, `1280`) | `640` |
| `--augment` | Enable Test-Time Augmentation (multi-scale + flip) for maximum recall | `False` |
| `--agnostic-nms` | Class-agnostic NMS to suppress overlapping boxes of different classes | `False` |
| `--max-det` | Maximum allowed detections per image | `300` |
| `-m`, `--model` | EraX model variant: `nano`, `small`, or `medium` | `medium` |
| `-d`, `--device` | Compute device: `auto`, `cuda`, `cpu` | `auto` |
| `--show-labels` | Draw debug label & confidence around censored boxes | `False` |
| `--preview` | Open GUI preview window of output | `False` |

---

## 📦 EraX NSFW Classes Reference

The underlying EraX YOLO11 model detects 5 specialized categories:
1. `penis` (mapped to `genitals`)
2. `vagina` (mapped to `genitals`)
3. `anus` (mapped to `genitals` / `anus`)
4. `nipple` (mapped to `nipples` / `breasts`)
5. `make_love` (mapped to sexual activity / `all`)
