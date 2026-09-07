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

def ensure_env():
    # Make sure Go, Cargo, and Node are in PATH if installed in standard paths
    paths_to_check = [
        r"C:\Program Files\Go\bin",
        r"C:\Go\bin",
        os.path.expanduser("~/.cargo/bin"),
        os.path.expanduser("~/go/bin"),
        "/usr/local/go/bin",
        r"C:\Program Files\nodejs",
    ]
    current_path = os.environ.get("PATH", "")
    for p in paths_to_check:
        if os.path.exists(p) and p.lower() not in current_path.lower():
            current_path = p + os.pathsep + current_path
    os.environ["PATH"] = current_path

def run_cmd(cmd, cwd=ROOT_DIR, env=None):
    print(f"\n[EXEC] {' '.join(cmd)} (in {cwd})")
    run_env = os.environ.copy()
    if env:
        run_env.update(env)
    is_windows = platform.system().lower() == "windows"
    res = subprocess.run(cmd, cwd=cwd, env=run_env, shell=is_windows)
    if res.returncode != 0:
        print(f"[ERROR] Command failed with exit code {res.returncode}: {' '.join(cmd)}", file=sys.stderr)
        sys.exit(res.returncode)

def stage_binaries(target_os=None):
    os.makedirs(RESOURCES_BIN_DIR, exist_ok=True)
    is_windows = (target_os == "windows") or (target_os is None and platform.system().lower() == "windows")
    exe_ext = ".exe" if is_windows else ""

    for f in os.listdir(RESOURCES_BIN_DIR):
        if is_windows and not f.endswith(".exe"):
            try:
                os.remove(os.path.join(RESOURCES_BIN_DIR, f))
            except Exception:
                pass
        elif not is_windows and f.endswith(".exe"):
            try:
                os.remove(os.path.join(RESOURCES_BIN_DIR, f))
            except Exception:
                pass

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
            which_bin = shutil.which(bin_name if is_windows else bin_name.replace(".exe", ""))
            if which_bin:
                try:
                    shutil.copy2(which_bin, target_path)
                    print(f"[STAGE] Copied system {bin_name} from {which_bin} to {target_path}")
                except Exception as e:
                    print(f"[WARN] Could not copy system {bin_name}: {e}")

def build_web():
    print("\n[BUILD] Building web distribution...")
    run_cmd(["npm", "run", "build", "--workspace=@reference-vault/web"], cwd=ROOT_DIR)

def main():
    ensure_env()
    parser = argparse.ArgumentParser(description="Reference Vault Desktop App Builder")
    parser.add_argument("--skip-web", action="store_true", help="Skip web frontend build")
    parser.add_argument("--skip-tauri", action="store_true", help="Only build binaries and web assets without running cargo tauri")
    parser.add_argument("--no-package", "--no-installer", "--skip-installer", "--no-bundle", "--no-pkg", dest="no_installer", action="store_true", help="Skip installer creation (MSI/NSIS/bundles) and build standalone executable only")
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
        tauri_cmd = None
        if shutil.which("cargo"):
            try:
                chk = subprocess.run(["cargo", "tauri", "--version"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, shell=platform.system().lower() == "windows")
                if chk.returncode == 0:
                    tauri_cmd = ["cargo", "tauri", "build"]
                    if args.no_installer:
                        tauri_cmd.append("--no-bundle")
            except Exception:
                pass
        if not tauri_cmd:
            tauri_cmd = ["npm", "run", "build", "--workspace=@reference-vault/desktop"]
            if args.no_installer:
                tauri_cmd += ["--", "--no-bundle"]
        
        run_cmd(tauri_cmd, cwd=ROOT_DIR)

        # Stage resources next to the standalone executable as well
        release_bin_dir = os.path.join(DESKTOP_DIR, "src-tauri", "target", "release", "resources", "bin")
        if os.path.exists(RESOURCES_BIN_DIR):
            os.makedirs(release_bin_dir, exist_ok=True)
            for item in os.listdir(RESOURCES_BIN_DIR):
                s = os.path.join(RESOURCES_BIN_DIR, item)
                d = os.path.join(release_bin_dir, item)
                if os.path.isfile(s):
                    shutil.copy2(s, d)
            print(f"[STAGE] Synchronized sidecar binaries to release directory: {release_bin_dir}")

    print("\n==================================================")
    print("[SUCCESS] Reference Vault Desktop Build Pipeline Complete!")
    print("==================================================")

if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
