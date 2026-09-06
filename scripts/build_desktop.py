#!/usr/bin/env python3
"""
Desktop Distribution Builder for Reference Vault
Builds Go server binary, Vite web distribution, stages sidecars, and triggers Tauri desktop packaging.
"""

import os
import sys
import shutil
import subprocess
import platform
import argparse

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SERVER_DIR = os.path.join(ROOT_DIR, "apps", "server")
WEB_DIR = os.path.join(ROOT_DIR, "apps", "web")
DESKTOP_DIR = os.path.join(ROOT_DIR, "apps", "desktop")
RESOURCES_BIN_DIR = os.path.join(DESKTOP_DIR, "src-tauri", "resources", "bin")

def run_cmd(cmd, cwd=ROOT_DIR, env=None):
    print(f"\n[EXEC] {' '.join(cmd)} (in {cwd})")
    run_env = os.environ.copy()
    if env:
        run_env.update(env)
    res = subprocess.run(cmd, cwd=cwd, env=run_env)
    if res.returncode != 0:
        print(f"[ERROR] Command failed with exit code {res.returncode}: {' '.join(cmd)}", file=sys.stderr)
        sys.exit(res.returncode)

def stage_binaries(target_os=None):
    os.makedirs(RESOURCES_BIN_DIR, exist_ok=True)
    is_windows = (target_os == "windows") or (target_os is None and platform.system().lower() == "windows")
    exe_ext = ".exe" if is_windows else ""

    # 1. Build Go server binary
    server_bin_name = f"server{exe_ext}"
    out_server_path = os.path.join(RESOURCES_BIN_DIR, server_bin_name)
    print(f"\n[BUILD] Compiling Go server binary -> {out_server_path}...")
    
    go_env = {}
    if target_os:
        go_env["GOOS"] = target_os
    # Ensure pure Go SQLite (modernc.org/sqlite) builds without CGO requirement
    go_env["CGO_ENABLED"] = "0"

    go_cmd = ["go", "build", "-trimpath", "-ldflags=-s -w", "-o", out_server_path, "./cmd/server"]
    run_cmd(go_cmd, cwd=SERVER_DIR, env=go_env)
    print(f"[SUCCESS] Server binary compiled: {os.path.getsize(out_server_path) / (1024*1024):.2f} MB")

    # 2. Stage ffmpeg and ffprobe if available
    ffmpeg_bin_name = f"ffmpeg{exe_ext}"
    ffprobe_bin_name = f"ffprobe{exe_ext}"

    for bin_name in [ffmpeg_bin_name, ffprobe_bin_name]:
        target_path = os.path.join(RESOURCES_BIN_DIR, bin_name)
        # Check root bin/ directory
        src_candidate = os.path.join(ROOT_DIR, "bin", bin_name)
        if os.path.exists(src_candidate):
            shutil.copy2(src_candidate, target_path)
            print(f"[STAGE] Copied bundled {bin_name} to {target_path}")
        else:
            # Check system PATH
            which_bin = shutil.which(bin_name.replace(".exe", ""))
            if which_bin and not is_windows:
                try:
                    shutil.copy2(which_bin, target_path)
                    print(f"[STAGE] Copied system {bin_name} from {which_bin} to {target_path}")
                except Exception as e:
                    print(f"[WARN] Could not copy system {bin_name}: {e}")

def build_web():
    print("\n[BUILD] Building web distribution...")
    run_cmd(["npm", "run", "build", "--workspace=@reference-vault/web"], cwd=ROOT_DIR)

def main():
    parser = argparse.ArgumentParser(description="Reference Vault Desktop App Builder")
    parser.add_argument("--skip-web", action="store_true", help="Skip web frontend build")
    parser.add_argument("--skip-tauri", action="store_true", help="Only build binaries and web assets without running cargo tauri")
    parser.add_argument("--target", type=str, default=None, help="Target OS (windows, darwin, linux)")
    args = parser.parse_args()

    print("==================================================")
    print("      Reference Vault Desktop Build Pipeline      ")
    print("==================================================")

    # 1. Build Go server & stage sidecars
    stage_binaries(target_os=args.target)

    # 2. Build Web assets
    if not args.skip_web:
        build_web()

    # 3. Build Tauri bundle
    if not args.skip_tauri:
        print("\n[BUILD] Running Tauri packaging build...")
        run_cmd(["cargo", "tauri", "build"], cwd=os.path.join(DESKTOP_DIR, "src-tauri"))

    print("\n==================================================")
    print("🎉 Reference Vault Desktop Build Pipeline Complete!")
    print("==================================================")

if __name__ == "__main__":
    main()
