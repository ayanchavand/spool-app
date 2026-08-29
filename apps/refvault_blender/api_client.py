import urllib.request
import urllib.parse
import urllib.error
import json
import os
import tempfile
from typing import Dict, Any, Optional, List, Tuple


class ReferenceVaultAPIClient:
    """API Client for interacting with the Reference Vault backend server."""

    def __init__(self, server_url: str = "http://localhost:4310"):
        self.server_url = server_url.rstrip("/")
        self.active_library_root = ""

    def set_server_url(self, server_url: str):
        self.server_url = server_url.rstrip("/")

    def _post(self, endpoint: str, payload: Dict[str, Any], timeout: float = 10.0) -> Tuple[bool, Any]:
        url = f"{self.server_url}{endpoint}"
        try:
            data = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=data,
                headers={"Content-Type": "application/json", "User-Agent": "RefVault-Blender-Addon/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout) as response:
                if response.status in (200, 201):
                    res_body = response.read().decode("utf-8")
                    return True, json.loads(res_body) if res_body else {}
                return False, f"HTTP Error {response.status}"
        except urllib.error.HTTPError as e:
            return False, f"Server Error ({e.code}): {e.reason}"
        except urllib.error.URLError as e:
            return False, f"Connection Failed: {e.reason}"
        except Exception as e:
            return False, str(e)

    def _get(self, endpoint: str, params: Optional[Dict[str, str]] = None, timeout: float = 10.0) -> Tuple[bool, Any]:
        url = f"{self.server_url}{endpoint}"
        if params:
            query = urllib.parse.urlencode(params)
            url = f"{url}?{query}"
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "RefVault-Blender-Addon/1.0"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=timeout) as response:
                if response.status == 200:
                    res_body = response.read().decode("utf-8")
                    return True, json.loads(res_body) if res_body else {}
                return False, f"HTTP Error {response.status}"
        except Exception as e:
            return False, str(e)

    def test_connection(self) -> Tuple[bool, str]:
        ok, res = self._get("/api/projects")
        if ok and isinstance(res, dict):
            self.active_library_root = res.get("libraryRoot", "")
            return True, "Successfully connected to Reference Vault!"
        return False, f"Connection failed: {res}"

    def get_active_library_root(self) -> str:
        if self.active_library_root:
            return self.active_library_root
        ok, res = self._get("/api/projects")
        if ok and isinstance(res, dict):
            self.active_library_root = res.get("libraryRoot", "")
            return self.active_library_root
        return ""

    def scan_videos(self, root_path: str = "", query: str = "", page: int = 1, page_size: int = 50) -> Tuple[bool, List[Dict[str, Any]]]:
        if not root_path:
            root_path = self.get_active_library_root()
        payload = {
            "rootPath": root_path,
            "query": query,
            "page": page,
            "pageSize": page_size,
        }
        ok, res = self._post("/api/library/scan", payload)
        if ok and isinstance(res, dict):
            if res.get("rootPath"):
                self.active_library_root = res.get("rootPath")
            return True, res.get("videos", [])
        return False, []

    def scan_media(self, root_path: str = "") -> Tuple[bool, List[Dict[str, Any]]]:
        if not root_path:
            root_path = self.get_active_library_root()
        payload = {"rootPath": root_path}
        ok, res = self._post("/api/media/scan", payload)
        if ok and isinstance(res, dict):
            if res.get("rootPath"):
                self.active_library_root = res.get("rootPath")
            return True, res.get("items", [])
        return False, []

    def get_projects(self) -> Tuple[bool, List[Dict[str, Any]]]:
        ok, res = self._get("/api/projects")
        if ok and isinstance(res, dict):
            if res.get("libraryRoot"):
                self.active_library_root = res.get("libraryRoot")
            return True, res.get("projects", [])
        return False, []

    def download_media_file(self, relative_path: str, root_path: str = "") -> Tuple[bool, Optional[str]]:
        """
        Downloads or resolves a media file from Reference Vault for Blender import.
        If the file is accessible on the local filesystem, returns local path directly.
        Otherwise downloads and caches it in a temporary folder.
        """
        # Normalize relative path forward slashes
        clean_rel_path = relative_path.replace("\\", "/").lstrip("/")
        if not root_path:
            root_path = self.get_active_library_root()

        # 1. Fast path: Direct local filesystem check (0 network latency)
        if root_path:
            direct_local = os.path.normpath(os.path.join(root_path, clean_rel_path))
            if os.path.exists(direct_local) and os.path.isfile(direct_local):
                return True, direct_local

        if os.path.isabs(relative_path) and os.path.exists(relative_path):
            return True, os.path.normpath(relative_path)

        # 2. HTTP download fallback
        query_params = {"mediaPath": clean_rel_path}
        if root_path:
            query_params["rootPath"] = root_path

        url = f"{self.server_url}/api/media?{urllib.parse.urlencode(query_params)}"

        try:
            cache_dir = os.path.join(tempfile.gettempdir(), "refvault_blender_cache")
            os.makedirs(cache_dir, exist_ok=True)

            filename = os.path.basename(clean_rel_path)
            if not filename:
                filename = "media_item"

            # Safe unique filename key
            safe_key = clean_rel_path.replace("/", "_")
            local_file_path = os.path.join(cache_dir, f"{safe_key}_{filename}")

            if os.path.exists(local_file_path) and os.path.getsize(local_file_path) > 0:
                return True, local_file_path

            req = urllib.request.Request(url, headers={"User-Agent": "RefVault-Blender-Addon/1.0"})
            with urllib.request.urlopen(req, timeout=30.0) as response:
                if response.status == 200:
                    with open(local_file_path, "wb") as out_file:
                        out_file.write(response.read())
                    return True, local_file_path
                else:
                    print(f"[RefVault API] HTTP {response.status} when downloading '{relative_path}'")
                    return False, None
        except Exception as e:
            print(f"[RefVault API] Download error for '{relative_path}' (url={url}): {e}")
            return False, None

    def upload_captured_frame(self, file_path: str, title: str = "", tags: List[str] = None, notes: str = "") -> Tuple[bool, str]:
        """Uploads a viewport snapshot to Reference Vault server."""
        if tags is None:
            tags = ["blender-viewport"]
            
        root_path = self.get_active_library_root()
        filename = os.path.basename(file_path)
        if not filename:
            filename = f"{title}.png" if title else "viewport_capture.png"

        query_params = {"fileName": filename}
        if root_path:
            query_params["rootPath"] = root_path

        url = f"{self.server_url}/api/media/upload?{urllib.parse.urlencode(query_params)}"
        try:
            with open(file_path, "rb") as f:
                payload = f.read()

            req = urllib.request.Request(
                url,
                data=payload,
                headers={"Content-Type": "application/octet-stream", "User-Agent": "RefVault-Blender-Addon/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15.0) as response:
                if response.status in (200, 201):
                    return True, "Upload successful!"
                return False, f"Upload error HTTP {response.status}"
        except Exception as e:
            return False, f"Upload failed: {e}"

    def poll_blender_bridge(self, since: int = 0, timeout: int = 8) -> Tuple[bool, List[Dict[str, Any]], int]:
        """Polls server bridge for newly sent reference items since timestamp."""
        params = {"since": str(since), "timeout": str(timeout)}
        ok, res = self._get("/api/blender/poll", params=params, timeout=float(timeout + 5))
        if ok and isinstance(res, dict):
            items = res.get("items", [])
            ts = res.get("timestamp", since)
            return True, items, ts
        return False, [], since

    def send_heartbeat(self) -> bool:
        """Sends a heartbeat to server indicating Blender addon is active."""
        ok, _ = self._post("/api/blender/heartbeat", {"clientVersion": "1.3.0", "blenderVersion": "4.2+"}, timeout=5.0)
        return ok

    def get_bridge_status(self) -> Tuple[bool, Dict[str, Any]]:
        """Queries server bridge status."""
        ok, res = self._get("/api/blender/status", timeout=5.0)
        if ok and isinstance(res, dict):
            return True, res
        return False, {}

    def clear_bridge_queue(self) -> bool:
        """Clears server bridge queue."""
        ok, _ = self._post("/api/blender/clear", {}, timeout=5.0)
        return ok

