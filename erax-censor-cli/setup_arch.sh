#!/usr/bin/env bash
# ==============================================================================
# EraX NSFW Censor CLI - Automated Arch Linux Setup Script
# Installs system dependencies, configures Python venv, and installs PyTorch (CUDA/CPU)
# ==============================================================================

set -e

# Styling & Colors
BOLD='\033[1m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${BOLD}${CYAN}============================================================${NC}"
echo -e "${BOLD}${CYAN}   EraX NSFW Censor CLI - Arch Linux Automated Installer   ${NC}"
echo -e "${BOLD}${CYAN}============================================================${NC}\n"

# 1. Check if running on Arch Linux
if [ -f /etc/arch-release ] || [ -f /etc/artix-release ] || [ -f /etc/manjaro-release ] || [ -f /etc/endeavouros-release ]; then
    echo -e "${GREEN}✓ Arch Linux distribution detected.${NC}"
else
    echo -e "${YELLOW}! Non-Arch distribution detected, continuing installation...${NC}"
fi

# 2. Install System Dependencies via Pacman
echo -e "\n${BOLD}${YELLOW}[1/4] Checking and installing Arch system dependencies...${NC}"
SYSTEM_PKGS=(
    python
    python-pip
    python-virtualenv
    base-devel
    git
    mesa
    glib2
)

# Ask for sudo once to install dependencies
if command -v pacman &> /dev/null; then
    echo -e "${CYAN}Running: sudo pacman -S --needed --noconfirm ${SYSTEM_PKGS[*]}${NC}"
    sudo pacman -S --needed --noconfirm "${SYSTEM_PKGS[@]}"
else
    echo -e "${YELLOW}Warning: pacman not found. Please ensure Python 3, pip, and OpenGL libraries are installed.${NC}"
fi

# 3. Create Python Virtual Environment
echo -e "\n${BOLD}${YELLOW}[2/4] Setting up Python virtual environment (.venv)...${NC}"
if [ -d ".venv" ]; then
    echo -e "${CYAN}Existing .venv found. Refreshing environment...${NC}"
else
    python3 -m venv .venv
    echo -e "${GREEN}✓ Created new virtual environment in .venv/${NC}"
fi

# Activate virtual environment
source .venv/bin/activate
pip install --upgrade pip setuptools wheel

# 4. GPU / CUDA Detection and PyTorch Installation
echo -e "\n${BOLD}${YELLOW}[3/4] Detecting GPU and installing PyTorch + dependencies...${NC}"

HAS_NVIDIA=false
if command -v nvidia-smi &> /dev/null; then
    if nvidia-smi &> /dev/null; then
        HAS_NVIDIA=true
        GPU_NAME=$(nvidia-smi --query-gpu=name --format=csv,noheader | head -n 1)
        echo -e "${GREEN}✓ NVIDIA GPU Detected: ${BOLD}${GPU_NAME}${NC}"
    fi
fi

if [ "$HAS_NVIDIA" = true ]; then
    echo -e "${CYAN}Installing PyTorch with CUDA 12.4 acceleration...${NC}"
    pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124
else
    echo -e "${YELLOW}No active NVIDIA GPU detected. Installing CPU-optimized PyTorch...${NC}"
    pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
fi

echo -e "${CYAN}Installing remaining Python packages (Ultralytics, OpenCV, Rich, HuggingFace)...${NC}"
pip install ultralytics opencv-python pillow rich huggingface_hub

# 5. Make Scripts Executable
echo -e "\n${BOLD}${YELLOW}[4/4] Setting execution permissions...${NC}"
chmod +x run.sh setup_arch.sh

# 6. Verify Installation
echo -e "\n${BOLD}${CYAN}============================================================${NC}"
echo -e "${BOLD}${GREEN}✓ Installation Completed Successfully!${NC}"
echo -e "${BOLD}${CYAN}============================================================${NC}"

python -c "
import torch
cuda_avail = torch.cuda.is_available()
dev_name = torch.cuda.get_device_name(0) if cuda_avail else 'CPU'
print(f'• PyTorch Version : {torch.__version__}')
print(f'• CUDA Accelerated: {cuda_avail} ({dev_name})')
"

echo -e "\n${BOLD}Quick Usage Examples:${NC}"
echo -e "  ${CYAN}./run.sh --input /path/to/image.jpg --style blur --imgsz 960${NC}"
echo -e "  ${CYAN}./run.sh --input /path/to/image.jpg --style blackout --shape rect${NC}"
echo -e "  ${CYAN}./run.sh --input /path/to/image.jpg --showcase${NC}"
echo -e "  ${CYAN}./run.sh --input /path/to/folder/ --output /path/to/output/${NC}\n"
