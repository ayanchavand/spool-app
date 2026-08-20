#!/usr/bin/env bash
# ==============================================================================
# EraX NSFW Censor CLI - Linux Execution Script
# Auto-detects virtualenv and runs censorship pipeline
# ==============================================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Check if virtual environment exists
if [ -f "$SCRIPT_DIR/.venv/bin/python" ]; then
    PYTHON_EXEC="$SCRIPT_DIR/.venv/bin/python"
elif [ -f "$SCRIPT_DIR/venv/bin/python" ]; then
    PYTHON_EXEC="$SCRIPT_DIR/venv/bin/python"
elif command -v python3 &> /dev/null; then
    # Fallback to system python3 if no venv
    PYTHON_EXEC="python3"
else
    echo -e "\033[0;31mError: Python 3 not found!\033[0m"
    echo "Please run './setup_arch.sh' first to set up the environment."
    exit 1
fi

# If no arguments provided, show help
if [ $# -eq 0 ]; then
    exec "$PYTHON_EXEC" "$SCRIPT_DIR/censor.py" --help
    exit 0
fi

# Execute censor.py with all passed arguments
exec "$PYTHON_EXEC" "$SCRIPT_DIR/censor.py" "$@"
