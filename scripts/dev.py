#!/usr/bin/env python3
"""
scripts/dev.py - Convenient alias for scripts/test_app.py
"""
import sys
from pathlib import Path

if __name__ == "__main__":
    test_app = Path(__file__).resolve().parent / "test_app.py"
    with open(test_app, "rb") as f:
        code = compile(f.read(), str(test_app), "exec")
        exec(code, {"__name__": "__main__", "__file__": str(test_app)})
