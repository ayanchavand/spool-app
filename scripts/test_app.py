#!/usr/bin/env python3
"""
scripts/test_app.py - Reference Vault / SPOOL Local Test Runner

Starts the Go backend server (port 4320) and the Vite frontend dev server (port 5173)
concurrently with live hot-reloading (HMR), and opens http://localhost:5173 in the browser.
No desktop packaging or release compilation needed.
"""

import argparse
import functools
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

# Unbuffered print
print = functools.partial(print, flush=True)

# Paths
ROOT_DIR = Path(__file__).resolve().parent.parent
SERVER_DIR = ROOT_DIR / "apps" / "server"
WEB_DIR = ROOT_DIR / "apps" / "web"
BIN_DIR = ROOT_DIR / "apps" / "desktop" / "src-tauri" / "resources" / "bin"

# Terminal Colors
CYAN = "\033[96m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
BOLD = "\033[1m"
RESET = "\033[0m"

if sys.platform == "win32":
    # Enable ANSI escape sequences and UTF-8 output on Windows consoles
    os.system("")
    try:
        if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
            sys.stdout.reconfigure(encoding="utf-8")
            sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex((host, port)) == 0


def free_port(port: int):
    """Kills any process currently listening on the given port."""
    if not is_port_in_use(port):
        return

    print(f"{YELLOW}[Cleanup] Port {port} is currently busy. Releasing it...{RESET}")
    if sys.platform == "win32":
        try:
            out = subprocess.check_output(f"netstat -ano | findstr :{port}", shell=True, text=True)
            for line in out.strip().splitlines():
                parts = line.strip().split()
                if len(parts) >= 5 and "LISTENING" in parts:
                    pid = parts[-1]
                    if pid.isdigit() and int(pid) > 0:
                        subprocess.run(["taskkill", "/F", "/PID", pid], capture_output=True)
        except Exception:
            pass
    else:
        try:
            subprocess.run(f"fuser -k {port}/tcp", shell=True, capture_output=True)
        except Exception:
            pass
    time.sleep(0.5)


def kill_proc_tree(proc: subprocess.Popen):
    """Safely terminates a process and all its children across platforms."""
    if proc is None or proc.poll() is not None:
        return
    try:
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        else:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        pass


def stream_output(pipe, prefix: str, color: str):
    """Reads lines from a subprocess pipe and outputs them with a colored tag."""
    try:
        for line in iter(pipe.readline, ""):
            if not line:
                break
            clean = line.rstrip()
            if clean:
                print(f"{color}{prefix}{RESET} {clean}")
    except Exception:
        pass
    finally:
        pipe.close()


def wait_for_http(url: str, timeout: float = 15.0) -> bool:
    """Polls a URL until it returns HTTP 200 or times out."""
    start = time.time()
    while time.time() - start < timeout:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SpoolTestRunner"})
            with urllib.request.urlopen(req, timeout=1.0) as res:
                if res.status in (200, 304):
                    return True
        except Exception:
            pass
        time.sleep(0.25)
    return False


def main():
    parser = argparse.ArgumentParser(description="Reference Vault / SPOOL Local Live Test Runner")
    parser.add_argument("--no-open", action="store_true", help="Do not open browser automatically")
    parser.add_argument("--backend-only", action="store_true", help="Start only the Go server")
    parser.add_argument("--port", type=int, default=5173, help="Frontend port (default: 5173)")
    parser.add_argument("--server-port", type=int, default=4320, help="Go backend port (default: 4320)")
    args = parser.parse_args()

    print(f"\n{BOLD}{CYAN}============================================================{RESET}")
    print(f"{BOLD}{CYAN}        Reference Vault / SPOOL Local Test Runner           {RESET}")
    print(f"{BOLD}{CYAN}============================================================{RESET}")

    # Step 1: Clean ports if occupied
    free_port(args.server_port)
    if not args.backend_only:
        free_port(args.port)

    # Step 2: Configure Environment
    env = os.environ.copy()
    env["PORT"] = str(args.server_port)
    env["HOST"] = "127.0.0.1"

    # Set binary paths for ffmpeg / ffprobe if present in resources
    ffmpeg_exe = BIN_DIR / ("ffmpeg.exe" if sys.platform == "win32" else "ffmpeg")
    ffprobe_exe = BIN_DIR / ("ffprobe.exe" if sys.platform == "win32" else "ffprobe")
    if ffmpeg_exe.exists():
        env["FFMPEG_PATH"] = str(ffmpeg_exe)
    if ffprobe_exe.exists():
        env["FFPROBE_PATH"] = str(ffprobe_exe)

    procs = []

    def cleanup():
        print(f"\n{YELLOW}[Shutdown] Stopping servers...{RESET}")
        for p in procs:
            kill_proc_tree(p)
        print(f"{GREEN}[Shutdown] Done. Ports freed.{RESET}")

    # Register signal handlers
    def signal_handler(sig, frame):
        cleanup()
        sys.exit(0)

    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

    try:
        # Step 3: Start Go backend server
        print(f"\n{CYAN}[1/2] Starting Go backend on http://127.0.0.1:{args.server_port}...{RESET}")
        go_cmd = ["go", "run", "./cmd/server"]
        go_proc = subprocess.Popen(
            go_cmd,
            cwd=str(SERVER_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        procs.append(go_proc)

        # Thread to stream Go output
        go_thread = threading.Thread(
            target=stream_output,
            args=(go_proc.stdout, "[Go Server]", CYAN),
            daemon=True,
        )
        go_thread.start()

        # Wait for Go server to become healthy
        health_url = f"http://127.0.0.1:{args.server_port}/api/system/health"
        if wait_for_http(health_url, timeout=12.0):
            print(f"{GREEN}[OK] Go backend is live and healthy.{RESET}")
        else:
            print(f"{YELLOW}Warning: Go backend health check timed out, continuing...{RESET}")

        if args.backend_only:
            print(f"\n{BOLD}{GREEN}Backend running at http://127.0.0.1:{args.server_port}{RESET}")
            print(f"{YELLOW}Press Ctrl+C to stop.{RESET}")
            go_proc.wait()
            return

        # Step 4: Start Vite Frontend dev server
        print(f"\n{GREEN}[2/2] Starting Vite frontend dev server on http://localhost:{args.port}...{RESET}")
        npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"
        vite_cmd = [npm_cmd, "run", "dev", "--workspace=@reference-vault/web", "--", "--port", str(args.port), "--host", "127.0.0.1"]

        vite_proc = subprocess.Popen(
            vite_cmd,
            cwd=str(ROOT_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        procs.append(vite_proc)

        # Thread to stream Vite output
        vite_thread = threading.Thread(
            target=stream_output,
            args=(vite_proc.stdout, "[Vite]", GREEN),
            daemon=True,
        )
        vite_thread.start()

        frontend_url = f"http://localhost:{args.port}"
        if wait_for_http(frontend_url, timeout=15.0):
            print(f"\n{BOLD}{GREEN}[READY] Live Test Environment Ready!{RESET}")
            print(f"  {BOLD}Local App URL:{RESET}   {GREEN}{frontend_url}{RESET}")
            print(f"  {BOLD}Go Backend API:{RESET}  {CYAN}http://127.0.0.1:{args.server_port}{RESET}")
            print(f"  {BOLD}Hot Reloading:{RESET}   {YELLOW}Active (edit code and see changes instantly){RESET}")
            print(f"{CYAN}============================================================{RESET}")
            print(f"  Press {BOLD}Ctrl+C{RESET} in this terminal anytime to stop both servers.\n")

            if not args.no_open:
                time.sleep(0.5)
                webbrowser.open(frontend_url)
        else:
            print(f"{YELLOW}Vite server started. Try opening {frontend_url} in your browser.{RESET}")

        # Keep running until Ctrl+C
        while True:
            if go_proc.poll() is not None:
                print(f"{RED}[Error] Go server exited unexpectedly (code {go_proc.returncode}).{RESET}")
                break
            if vite_proc.poll() is not None:
                print(f"{RED}[Error] Vite dev server exited unexpectedly (code {vite_proc.returncode}).{RESET}")
                break
            time.sleep(0.5)

    except KeyboardInterrupt:
        pass
    finally:
        cleanup()


if __name__ == "__main__":
    main()
