#!/usr/bin/env bash
# ==============================================================================
# erax-censor-server: Start EraX NSFW Censor Resident API Server
# ==============================================================================

set -euo pipefail

CLI_DIR="${ERAX_CLI_DIR:-/run/media/ayan/Windows/Users/Ayan/Desktop/projects/ref/ref-vault/erax-censor-cli}"

# Color formatting
CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m' # No Color

echo -e "${CYAN}${BOLD}======================================================${NC}"
echo -e "${CYAN}${BOLD}     EraX YOLO11 Censor API Server (Sidecar)          ${NC}"
echo -e "${CYAN}${BOLD}======================================================${NC}"

if [[ ! -d "$CLI_DIR" ]]; then
  echo -e "${RED}[ERROR] EraX CLI directory not found: ${CLI_DIR}${NC}" >&2
  exit 1
fi

cd "$CLI_DIR"

# Locate Python environment
if [[ -f "$CLI_DIR/.venv/bin/python" ]]; then
    PYTHON_EXEC="$CLI_DIR/.venv/bin/python"
elif [[ -f "$CLI_DIR/venv/bin/python" ]]; then
    PYTHON_EXEC="$CLI_DIR/venv/bin/python"
elif command -v python3 &> /dev/null; then
    PYTHON_EXEC="$(command -v python3)"
else
    echo -e "${RED}[ERROR] Python executable not found! Please run setup first.${NC}" >&2
    exit 1
fi

echo -e "${GREEN}✓ Using Python:${NC} ${PYTHON_EXEC}"
echo -e "${GREEN}✓ Working Dir:${NC}  ${CLI_DIR}"

# Default parameters if not provided in arguments
DEFAULT_ARGS=("--port" "4315" "--host" "127.0.0.1" "--model" "medium" "--device" "auto")

if [[ $# -eq 0 ]]; then
    echo -e "${YELLOW}Starting server on http://127.0.0.1:4315 (model: medium, device: auto)...${NC}\n"
    exec "$PYTHON_EXEC" "$CLI_DIR/api_server.py" "${DEFAULT_ARGS[@]}"
else
    echo -e "${YELLOW}Starting server with custom arguments: $@...${NC}\n"
    exec "$PYTHON_EXEC" "$CLI_DIR/api_server.py" "$@"
fi
