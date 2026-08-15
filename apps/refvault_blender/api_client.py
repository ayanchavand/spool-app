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
        Downloads a media file or video thumbnail from the Reference Vault server 
        and caches it in a local temporary directory for Blender import.
        """
        if not root_path:
            root_path = self.get_active_library_root()
            
        query_params = {"mediaPath": relative_path}
        if root_path:
            query_params["rootPath"] = root_path
        
        url = f"{self.server_url}/api/media?{urllib.parse.urlencode(query_params)}"
        
        try:
            cache_dir = os.path.join(tempfile.gettempdir(), "refvault_blender_cache")
            os.makedirs(cache_dir, exist_ok=True)
            
            filename = os.path.basename(relative_path)
            if not filename:
                filename = "media_item"
            
            # Safe unique filename key
            safe_key = relative_path.replace("/", "_").replace("\\", "_")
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

    def upload_captured_frame(self, file_path: str, title: str, tags: List[str] = None, notes: str = "") -> Tuple[bool, str]:
        """Uploads a viewport snapshot to Reference Vault server."""
        if tags is None:
            tags = ["blender-viewport"]
            
        url = f"{self.server_url}/api/media/upload"
        try:
            boundary = "----WebKitFormBoundaryRefVaultBlender"
            body = []
            
            filename = os.path.basename(file_path)
            body.append(f"--{boundary}".encode("utf-8"))
            body.append(f'Content-Disposition: form-data; name="file"; filename="{filename}"'.encode("utf-8"))
            body.append(b"Content-Type: image/png\r\n")
            with open(file_path, "rb") as f:
                body.append(f.read())
            
            body.append(f"--{boundary}".encode("utf-8"))
            body.append(b'Content-Disposition: form-data; name="title"\r\n')
            body.append(title.encode("utf-8"))
            
            if tags:
                body.append(f"--{boundary}".encode("utf-8"))
                body.append(b'Content-Disposition: form-data; name="tags"\r\n')
                body.append(",".join(tags).encode("utf-8"))

            if notes:
                body.append(f"--{boundary}".encode("utf-8"))
                body.append(b'Content-Disposition: form-data; name="notes"\r\n')
                body.append(notes.encode("utf-8"))

            body.append(f"--{boundary}--\r\n".encode("utf-8"))
            payload = b"\r\n".join(body)

            req = urllib.request.Request(
                url,
                data=payload,
                headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15.0) as response:
                if response.status in (200, 201):
                    return True, "Upload successful!"
                return False, f"Upload error HTTP {response.status}"
        except Exception as e:
            return False, f"Upload failed: {e}"
