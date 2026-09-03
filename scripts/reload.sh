#!/usr/bin/env bash
# ==============================================================================
# refvault-reload: Build reference-vault image & reload container in ref_main
# ==============================================================================

set -euo pipefail

# Configuration paths (can be overridden via environment variables)
SOURCE_DIR="${REFVAULT_SOURCE_DIR:-/run/media/ayan/Windows/Users/Ayan/Desktop/projects/ref/ref-vault}"
COMPOSE_DIR="${REFVAULT_COMPOSE_DIR:-/run/media/ayan/Windows/Users/Ayan/Desktop/projects/ref_main}"
IMAGE_TAG="${REFVAULT_IMAGE_TAG:-reference-vault:latest}"

# Color output helpers
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# Print header
echo -e "${BLUE}${BOLD}======================================================${NC}"
echo -e "${BLUE}${BOLD}        Reference Vault - Build & Reload              ${NC}"
echo -e "${BLUE}${BOLD}======================================================${NC}"

# Parse optional arguments
EXTRA_BUILD_ARGS=()
FOLLOW_LOGS=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-cache)
      EXTRA_BUILD_ARGS+=("--no-cache")
      shift
      ;;
    -f|--logs|--follow)
      FOLLOW_LOGS=true
      shift
      ;;
    -h|--help)
      echo "Usage: $(basename "$0") [options]"
      echo ""
      echo "Options:"
      echo "  --no-cache      Pass --no-cache to docker buildx build"
      echo "  -f, --logs      Follow container logs after reloading"
      echo "  -h, --help      Show this help message"
      exit 0
      ;;
    *)
      EXTRA_BUILD_ARGS+=("$1")
      shift
      ;;
  esac
done

# Step 1: Validate directories
if [[ ! -d "$SOURCE_DIR" ]]; then
  echo -e "${RED}[ERROR] Source directory not found: ${SOURCE_DIR}${NC}" >&2
  exit 1
fi

if [[ ! -d "$COMPOSE_DIR" ]]; then
  echo -e "${RED}[ERROR] Compose directory not found: ${COMPOSE_DIR}${NC}" >&2
  exit 1
fi

# Step 2: Build Docker Image
echo -e "\n${YELLOW}[1/3] Navigating to source directory...${NC}"
echo -e "      ${SOURCE_DIR}"
cd "$SOURCE_DIR"

echo -e "\n${YELLOW}[2/3] Building image: ${BOLD}${IMAGE_TAG}${NC}..."
docker buildx build -t "${IMAGE_TAG}" --load ${EXTRA_BUILD_ARGS[@]+"${EXTRA_BUILD_ARGS[@]}"} .

# Step 3: Reload Container in ref_main
echo -e "\n${YELLOW}[3/3] Navigating to compose directory...${NC}"
echo -e "      ${COMPOSE_DIR}"
cd "$COMPOSE_DIR"

echo -e "\n${YELLOW}      Cleaning up existing reference-vault container (if any)...${NC}"
if docker ps -a --format '{{.Names}}' | grep -q '^reference-vault$'; then
  docker rm -f reference-vault >/dev/null 2>&1 || true
fi

echo -e "${YELLOW}      Starting reference-vault container with updated image...${NC}"
docker compose up -d

# Status & Output
echo -e "\n${GREEN}${BOLD}✓ Reference Vault successfully built and reloaded!${NC}"
echo -e "  Container status:"
docker compose ps

if [[ "$FOLLOW_LOGS" == true ]]; then
  echo -e "\n${BLUE}Following logs (Ctrl+C to stop)...${NC}"
  docker compose logs -f reference-vault
fi
