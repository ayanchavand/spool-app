#!/usr/bin/env python3
"""
Desktop Distribution Builder for Reference Vault
Builds Go server binary, Vite web distribution, stages sidecars, and triggers Tauri desktop packaging.
Optimized for fast parallel execution, incremental sidecar staging, and eliminated duplicate web builds.
"""

import os
import sys
import time
import json
import shutil
import subprocess
import platform
import argparse
from concurrent.futures import ThreadPoolExecutor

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

    # Terminate running app/server processes in one shot to prevent file lock errors on Windows
    if platform.system().lower() == "windows":
        try:
            subprocess.run(
                ["taskkill", "/F", "/IM", "SPOOL.exe", "/IM", "reference-vault-desktop.exe", "/IM", "server.exe"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )
        except Exception:
            pass


def smart_copy(src, dst):
    """Copies src to dst only if dst is missing or differs in size/timestamp."""
    if os.path.exists(dst):
        try:
            src_stat = os.stat(src)
            dst_stat = os.stat(dst)
            if src_stat.st_size == dst_stat.st_size and src_stat.st_mtime <= dst_stat.st_mtime:
                return False  # Up to date
        except OSError:
            pass
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(src, dst)
    return True


def run_cmd(cmd, cwd=ROOT_DIR, env=None):
    is_windows = platform.system().lower() == "windows"
    cmd_to_run = list(cmd)
    if is_windows and len(cmd_to_run) > 0:
        if cmd_to_run[0] == "npm":
            cmd_to_run[0] = "npm.cmd"
        elif cmd_to_run[0] == "npx":
            cmd_to_run[0] = "npx.cmd"
    print(f"\n[EXEC] {' '.join(cmd_to_run)} (in {cwd})")
    run_env = os.environ.copy()
    if env:
        run_env.update(env)
    res = subprocess.run(cmd_to_run, cwd=cwd, env=run_env, shell=is_windows)
    if res.returncode != 0:
        print(f"[ERROR] Command failed with exit code {res.returncode}: {' '.join(cmd_to_run)}", file=sys.stderr)
        sys.exit(res.returncode)


def stage_binaries(target_os=None):
    t0 = time.perf_counter()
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
    print(f"[BUILD] Compiling Go server binary -> {out_server_path}...")
    
    go_env = {}
    if target_os:
        go_env["GOOS"] = target_os
    # Ensure pure Go SQLite (modernc.org/sqlite) builds without CGO requirement
    go_env["CGO_ENABLED"] = "0"

    go_cmd = ["go", "build", "-trimpath", "-ldflags=-s -w", "-o", out_server_path, "./cmd/server"]
    run_cmd(go_cmd, cwd=SERVER_DIR, env=go_env)
    sz_mb = os.path.getsize(out_server_path) / (1024 * 1024)
    print(f"[SUCCESS] Server binary compiled: {sz_mb:.2f} MB")

    # 2. Stage ffmpeg and ffprobe if available
    ffmpeg_bin_name = f"ffmpeg{exe_ext}"
    ffprobe_bin_name = f"ffprobe{exe_ext}"

    for bin_name in [ffmpeg_bin_name, ffprobe_bin_name]:
        target_path = os.path.join(RESOURCES_BIN_DIR, bin_name)
        # Check root bin/ directory
        src_candidate = os.path.join(ROOT_DIR, "bin", bin_name)
        if os.path.exists(src_candidate):
            if smart_copy(src_candidate, target_path):
                print(f"[STAGE] Copied bundled {bin_name} to {target_path}")
            else:
                print(f"[STAGE] Bundled {bin_name} is already up to date.")
        else:
            # Check system PATH
            which_bin = shutil.which(bin_name if is_windows else bin_name.replace(".exe", ""))
            if which_bin:
                try:
                    if smart_copy(which_bin, target_path):
                        print(f"[STAGE] Copied system {bin_name} from {which_bin} to {target_path}")
                    else:
                        print(f"[STAGE] System {bin_name} is already up to date.")
                except Exception as e:
                    print(f"[WARN] Could not copy system {bin_name}: {e}")

    dt = time.perf_counter() - t0
    print(f"[PERF] Go server & sidecars staged in {dt:.2f}s")


def build_web(skip_typecheck=False):
    t0 = time.perf_counter()
    if skip_typecheck:
        print("[BUILD] Building web distribution (Vite fast mode, skipping tsc)...")
        run_cmd(["npx", "vite", "build"], cwd=WEB_DIR)
    else:
        print("[BUILD] Building web distribution (TypeScript typecheck + Vite build)...")
        run_cmd(["npm", "run", "build", "--workspace=@reference-vault/web"], cwd=ROOT_DIR)
    dt = time.perf_counter() - t0
    print(f"[PERF] Web distribution built in {dt:.2f}s")


def main():
    start_total = time.perf_counter()
    ensure_env()
    parser = argparse.ArgumentParser(description="Reference Vault Desktop App Builder")
    parser.add_argument("--skip-web", action="store_true", help="Skip web frontend build")
    parser.add_argument("--skip-typecheck", action="store_true", help="Skip tsc typechecking during web build for faster compilation")
    parser.add_argument("--skip-tauri", action="store_true", help="Only build binaries and web assets without running tauri")
    parser.add_argument("--debug", action="store_true", help="Build in debug mode for rapid iteration (faster Rust compile)")
    parser.add_argument("--bundles", type=str, default="nsis", help="Installer bundles to create (e.g., 'nsis', 'msi', 'all'). Default: 'nsis'")
    parser.add_argument("--no-package", "--no-installer", "--skip-installer", "--no-bundle", "--no-pkg", dest="no_installer", action="store_true", help="Skip installer creation (MSI/NSIS/bundles) and build standalone executable only")
    parser.add_argument("--target", type=str, default=None, help="Target OS (windows, darwin, linux)")
    parser.add_argument("--serial", action="store_true", help="Run Go and Web builds serially instead of in parallel")
    parser.add_argument("--fast-compress", action="store_true", help="Use zlib instead of LZMA for the NSIS installer (much faster build, larger installer; for local testing)")
    args = parser.parse_args()

    print("==================================================")
    print("      Reference Vault Desktop Build Pipeline      ")
    print("==================================================")

    # 1. Parallel Execution of Go server compilation & Web frontend build
    parallel_start = time.perf_counter()
    if args.serial:
        stage_binaries(target_os=args.target)
        if not args.skip_web:
            build_web(skip_typecheck=args.skip_typecheck)
    else:
        print("\n[PARALLEL] Running Go server compilation and Web frontend build concurrently...")
        with ThreadPoolExecutor(max_workers=2) as executor:
            fut_bin = executor.submit(stage_binaries, args.target)
            fut_web = None
            if not args.skip_web:
                fut_web = executor.submit(build_web, args.skip_typecheck)

            # Wait and propagate any exceptions
            fut_bin.result()
            if fut_web:
                fut_web.result()

    parallel_dt = time.perf_counter() - parallel_start
    print(f"\n[PERF] Concurrent preparation stage finished in {parallel_dt:.2f}s")

    # 2. Build Tauri bundle
    if not args.skip_tauri:
        target_profile = "debug" if args.debug else "release"
        print(f"\n[BUILD] Running Tauri packaging build ({target_profile} mode)...")
        tauri_cmd = ["npx", "tauri", "build"]

        # Override beforeBuildCommand to empty so Tauri does not repeat the web build
        config_override = {"build": {"beforeBuildCommand": ""}}
        if args.fast_compress:
            config_override["bundle"] = {"windows": {"nsis": {"compression": "zlib"}}}
        tauri_cmd.extend(["-c", json.dumps(config_override)])

        if args.debug:
            tauri_cmd.append("--debug")

        if args.no_installer:
            tauri_cmd.append("--no-bundle")
        elif args.bundles and args.bundles != "all":
            tauri_cmd.extend(["--bundles", args.bundles])

        tauri_start = time.perf_counter()
        run_cmd(tauri_cmd, cwd=DESKTOP_DIR)
        tauri_dt = time.perf_counter() - tauri_start
        print(f"[PERF] Tauri packaging completed in {tauri_dt:.2f}s")

        # Stage resources next to the standalone executable as well
        target_bin_dir = os.path.join(DESKTOP_DIR, "src-tauri", "target", target_profile, "resources", "bin")
        if os.path.exists(RESOURCES_BIN_DIR):
            os.makedirs(target_bin_dir, exist_ok=True)
            for item in os.listdir(RESOURCES_BIN_DIR):
                s = os.path.join(RESOURCES_BIN_DIR, item)
                d = os.path.join(target_bin_dir, item)
                if os.path.isfile(s):
                    smart_copy(s, d)
            print(f"[STAGE] Synchronized sidecar binaries to target directory: {target_bin_dir}")

    total_dt = time.perf_counter() - start_total
    print("\n==================================================")
    print(f"[SUCCESS] Desktop Build Pipeline Complete in {total_dt:.2f}s!")
    print("==================================================")

if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
