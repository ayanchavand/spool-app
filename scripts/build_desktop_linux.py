#!/usr/bin/env python3
"""
Linux Desktop Distribution Builder for Reference Vault
Builds Go server binary, Vite web distribution, stages sidecars, and triggers Tauri desktop packaging for Linux.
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
    # Make sure Go, Cargo, Node, and local user bins are in PATH
    paths_to_check = [
        os.path.expanduser("~/.local/go/bin"),
        os.path.expanduser("~/go/bin"),
        "/usr/local/go/bin",
        os.path.expanduser("~/.cargo/bin"),
        os.path.expanduser("~/.local/bin"),
        "/usr/local/bin",
        "/usr/bin",
        "/bin",
    ]
    current_path = os.environ.get("PATH", "")
    for p in paths_to_check:
        if os.path.exists(p) and p not in current_path.split(os.pathsep):
            current_path = p + os.pathsep + current_path
    os.environ["PATH"] = current_path

def run_cmd(cmd, cwd=ROOT_DIR, env=None):
    print(f"\n[EXEC] {' '.join(cmd)} (in {cwd})")
    run_env = os.environ.copy()
    if env:
        run_env.update(env)
    res = subprocess.run(cmd, cwd=cwd, env=run_env)
    if res.returncode != 0:
        print(f"\n[ERROR] Command failed with exit code {res.returncode}: {' '.join(cmd)}", file=sys.stderr)
        sys.exit(res.returncode)

def safe_copy(src, dst):
    if os.path.exists(dst):
        try:
            os.unlink(dst)
        except Exception:
            pass
    shutil.copy2(src, dst)
    try:
        os.chmod(dst, 0o755)
    except Exception:
        pass

def stage_binaries():
    os.makedirs(RESOURCES_BIN_DIR, exist_ok=True)
    # Clean any Windows binaries left over from Windows builds
    for f in os.listdir(RESOURCES_BIN_DIR):
        if f.endswith(".exe"):
            try:
                os.remove(os.path.join(RESOURCES_BIN_DIR, f))
            except Exception:
                pass

    out_server_path = os.path.join(RESOURCES_BIN_DIR, "server")
    if os.path.exists(out_server_path):
        try:
            os.unlink(out_server_path)
        except Exception:
            pass

    # 1. Build Go server binary (Linux ELF)
    print(f"\n[BUILD] Compiling Linux Go server binary -> {out_server_path}...")
    go_bin = shutil.which("go")
    if not go_bin:
        print("[ERROR] Go compiler not found in PATH! Please ensure Go is installed.", file=sys.stderr)
        sys.exit(1)

    go_env = {
        "GOOS": "linux",
        "GOARCH": "amd64",
        "CGO_ENABLED": "0",
    }
    go_cmd = [go_bin, "build", "-trimpath", "-ldflags=-s -w", "-o", out_server_path, "./cmd/server"]
    run_cmd(go_cmd, cwd=SERVER_DIR, env=go_env)
    os.chmod(out_server_path, 0o755)
    print(f"[SUCCESS] Server binary compiled: {os.path.getsize(out_server_path) / (1024*1024):.2f} MB")

    # 2. Stage ffmpeg and ffprobe
    for bin_name in ["ffmpeg", "ffprobe"]:
        target_path = os.path.join(RESOURCES_BIN_DIR, bin_name)
        # Check repo bin/ candidate first
        src_candidate = os.path.join(ROOT_DIR, "bin", bin_name)
        if os.path.exists(src_candidate):
            safe_copy(src_candidate, target_path)
            print(f"[STAGE] Copied bundled {bin_name} from {src_candidate} to {target_path}")
        else:
            # Check system PATH
            which_bin = shutil.which(bin_name)
            if which_bin:
                try:
                    safe_copy(which_bin, target_path)
                    print(f"[STAGE] Copied system {bin_name} from {which_bin} to {target_path}")
                except Exception as e:
                    print(f"[WARN] Could not copy system {bin_name}: {e}")
            else:
                print(f"[WARN] {bin_name} not found on system PATH or in ./bin. Desktop app may rely on host PATH at runtime.")

def build_web():
    print("\n[BUILD] Building web distribution (Vite)...")
    run_cmd(["npm", "run", "build", "--workspace=@reference-vault/web"], cwd=ROOT_DIR)

def main():
    ensure_env()
    parser = argparse.ArgumentParser(description="Reference Vault Linux Desktop App Builder")
    parser.add_argument("--skip-web", action="store_true", help="Skip web frontend build")
    parser.add_argument("--skip-tauri", action="store_true", help="Only build binaries and web assets without running tauri build")
    parser.add_argument("--no-package", "--no-bundle", "--no-pkg", "--no-installer", dest="no_package", action="store_true", help="Skip packaging/AppImage/deb bundling and build standalone binary only")
    parser.add_argument("--bundles", type=str, default=None, help="Specific bundle targets (e.g. 'appimage', 'deb', 'appimage,deb')")
    parser.add_argument("--debug", action="store_true", help="Build debug target instead of release")
    args = parser.parse_args()

    print("==================================================")
    print("   Reference Vault Linux Desktop Build Pipeline   ")
    print("==================================================")

    # 1. Build Go server & stage sidecars
    stage_binaries()

    # 2. Build Web assets
    if not args.skip_web:
        build_web()

    # 3. Build Tauri bundle
    if not args.skip_tauri:
        target_profile = "debug" if args.debug else "release"
        # Unlink existing target binaries so Tauri build never hits ETXTBSY if an instance is running
        for t_prof in ["release", "debug"]:
            target_res_dir = os.path.join(DESKTOP_DIR, "src-tauri", "target", t_prof, "resources", "bin")
            if os.path.exists(target_res_dir):
                for item in os.listdir(target_res_dir):
                    fp = os.path.join(target_res_dir, item)
                    try:
                        os.unlink(fp)
                    except Exception:
                        pass
            for bin_name in ["SPOOL", "reference-vault-desktop"]:
                exe_target = os.path.join(DESKTOP_DIR, "src-tauri", "target", t_prof, bin_name)
                if os.path.exists(exe_target):
                    try:
                        os.unlink(exe_target)
                    except Exception:
                        pass

        print("\n[BUILD] Running Tauri packaging build on Linux...")
        tauri_cmd = ["npx", "tauri", "build"]
        
        if args.debug:
            tauri_cmd.append("--debug")
        if args.no_package:
            tauri_cmd.append("--no-bundle")
        elif args.bundles:
            tauri_cmd.extend(["--bundles", args.bundles])

        run_cmd(tauri_cmd, cwd=DESKTOP_DIR)

        # Stage resources next to standalone executable as well
        target_profile = "debug" if args.debug else "release"
        release_bin_dir = os.path.join(DESKTOP_DIR, "src-tauri", "target", target_profile, "resources", "bin")
        if os.path.exists(RESOURCES_BIN_DIR):
            os.makedirs(release_bin_dir, exist_ok=True)
            # Remove any stale Windows binaries from target
            for item in os.listdir(release_bin_dir):
                if item.endswith(".exe"):
                    try:
                        os.unlink(os.path.join(release_bin_dir, item))
                    except Exception:
                        pass
            for item in os.listdir(RESOURCES_BIN_DIR):
                s = os.path.join(RESOURCES_BIN_DIR, item)
                d = os.path.join(release_bin_dir, item)
                if os.path.isfile(s):
                    safe_copy(s, d)
            print(f"[STAGE] Synchronized sidecar binaries to {target_profile} directory: {release_bin_dir}")

        # Summary of output artifacts
        standalone_bin = os.path.join(DESKTOP_DIR, "src-tauri", "target", target_profile, "SPOOL")
        if not os.path.exists(standalone_bin):
            standalone_bin = os.path.join(DESKTOP_DIR, "src-tauri", "target", target_profile, "reference-vault-desktop")

        bundle_dir = os.path.join(DESKTOP_DIR, "src-tauri", "target", target_profile, "bundle")
        print("\n==================================================")
        print("[SUCCESS] Linux Desktop Build Complete!")
        print("==================================================")
        if os.path.exists(standalone_bin):
            sz_mb = os.path.getsize(standalone_bin) / (1024 * 1024)
            print(f"Standalone Executable: {standalone_bin} ({sz_mb:.2f} MB)")

        if not args.no_package and os.path.exists(bundle_dir):
            print(f"\nBundled packages ({bundle_dir}):")
            for root, _, files in os.walk(bundle_dir):
                for f in files:
                    if f.endswith((".deb", ".rpm", ".AppImage", ".tar.gz")):
                        full_p = os.path.join(root, f)
                        rel_p = os.path.relpath(full_p, bundle_dir)
                        sz_mb = os.path.getsize(full_p) / (1024 * 1024)
                        print(f"  - {rel_p} ({sz_mb:.2f} MB)")

if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
