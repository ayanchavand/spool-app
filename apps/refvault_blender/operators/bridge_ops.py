import bpy
import json
import threading
import time
import os
import webbrowser
from bpy.types import Operator
from bpy.props import StringProperty, EnumProperty, IntProperty
from ..api_client import SpoolAPIClient
from ..preferences import get_preferences
from ..utils.image_utils import import_as_plane, import_as_empty_image, open_in_image_editor
from ..utils.camera_utils import attach_as_camera_background
from ..utils.timeline_utils import apply_analysis

ANALYSIS_FIELDS = ("analyzed", "fps", "frameCount", "markers")


def queued_analysis(item) -> dict:
    """Reads the analysis stored on a queued item."""
    try:
        return json.loads(getattr(item, "analysis", "") or "{}")
    except ValueError:
        return {}


class BridgeManager:
    """Manages background polling for live 'Send to Blender' requests from Spool."""
    _instance = None

    def __init__(self):
        self.thread: threading.Thread = None
        self.running = False
        self.last_timestamp = 0
        self.pending_items = []
        self.lock = threading.Lock()

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = BridgeManager()
        return cls._instance

    def is_running(self) -> bool:
        return self.running and self.thread is not None and self.thread.is_alive()

    def start(self, server_url: str):
        if self.is_running():
            return
        self.running = True
        self.thread = threading.Thread(target=self._poll_worker, args=(server_url,), daemon=True)
        self.thread.start()
        print("[Spool Bridge] 🟢 Live bridge receiver daemon started.")

    def stop(self):
        self.running = False
        print("[Spool Bridge] 🔴 Live bridge receiver stopping...")

    def _poll_worker(self, server_url: str):
        client = SpoolAPIClient(server_url)
        # Check initial bridge status to synchronize timestamp
        ok, status = client.get_bridge_status()
        if ok and isinstance(status, dict) and "serverTime" in status:
            self.last_timestamp = status.get("serverTime", 0) - 10000
        else:
            self.last_timestamp = 0

        connected_once = False
        consecutive_errors = 0

        while self.running:
            try:
                # 1. Send periodic heartbeat so Web UI knows Blender is connected
                hb_ok = client.send_heartbeat()
                if hb_ok and not connected_once:
                    connected_once = True
                    consecutive_errors = 0
                    print(f"[Spool Bridge] 🟢 Connected to Spool server at {client.server_url}")

                # 2. Long-poll for incoming items
                ok, items, new_ts = client.poll_blender_bridge(since=self.last_timestamp, timeout=4)
                if ok:
                    consecutive_errors = 0
                    self.last_timestamp = new_ts
                    if items:
                        print(f"[Spool Bridge] 📥 Received {len(items)} reference(s) from Spool!")
                        with self.lock:
                            self.pending_items.extend(items)
                        
                        # Schedule main-thread execution safely in Blender
                        bpy.app.timers.register(self._dispatch_main_thread_items, first_interval=0.01)
                else:
                    consecutive_errors += 1

            except Exception as e:
                consecutive_errors += 1
                if consecutive_errors == 1 or consecutive_errors % 15 == 0:
                    print(f"[Spool Bridge] Reconnecting to Spool ({client.server_url}): {e}")
                time.sleep(2.0)

            time.sleep(0.3)

    def _dispatch_main_thread_items(self):
        """Runs safely on Blender's main thread via bpy.app.timers"""
        with self.lock:
            items_to_process = list(self.pending_items)
            self.pending_items.clear()

        if not items_to_process:
            return None

        context = bpy.context
        scene = context.scene if (context and hasattr(context, "scene") and context.scene) else (bpy.data.scenes[0] if bpy.data.scenes else None)
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        auto_import = getattr(scene, "spool_auto_import", getattr(scene, "refvault_auto_import", True)) if scene else True
        client = SpoolAPIClient(server_url)

        imported_count = 0
        for item in items_to_process:
            rel_path = item.get("mediaPath", "")
            root_path = item.get("rootPath", "")
            title = item.get("title", os.path.basename(rel_path) if rel_path else "Reference")
            m_type = item.get("mediaType", "image")
            req_mode = item.get("importMode")
            analysis = {k: item[k] for k in ANALYSIS_FIELDS if k in item}

            if not rel_path:
                continue

            if auto_import:
                self._import_item_now(context, client, rel_path, title, req_mode, prefs, root_path=root_path, analysis=analysis)
                imported_count += 1
            else:
                queue = getattr(scene, "spool_incoming_queue", None) or getattr(scene, "refvault_incoming_queue", None)
                if queue is not None:
                    q_item = queue.add()
                    q_item.id = item.get("id", str(time.time()))
                    q_item.relative_path = rel_path
                    q_item.root_path = root_path
                    q_item.title = title
                    q_item.media_type = m_type
                    # Seconds: milliseconds don't fit Blender's 32-bit integers
                    q_item.timestamp = int(item.get("timestamp", time.time() * 1000) // 1000)
                    q_item.analysis = json.dumps(analysis)
                    print(f"[Spool Bridge] 📋 Queued incoming reference: '{title}' (root='{root_path}')")

        # Refresh viewport areas to show new items immediately
        if context and hasattr(context, "screen") and context.screen:
            for area in context.screen.areas:
                if area.type in ('VIEW_3D', 'IMAGE_EDITOR'):
                    area.tag_redraw()

        return None

    def _import_item_now(self, context, client, relative_path: str, title: str, import_mode: str = None, prefs = None, root_path: str = "", analysis: dict = None):
        if not prefs:
            prefs = get_preferences(context)
        scene = context.scene if (context and hasattr(context, "scene") and context.scene) else (bpy.data.scenes[0] if bpy.data.scenes else None)

        # Mode resolution precedence:
        # 1. Explicit mode from sender payload (if specified)
        # 2. Scene sidebar N-Panel active import mode setting
        # 3. Add-on Preferences default import mode
        # 4. Fallback default ("EMPTY")
        raw_mode = None
        if import_mode and str(import_mode).strip().upper() not in ("", "DEFAULT", "NONE"):
            raw_mode = import_mode
        elif scene and hasattr(scene, "spool_active_import_mode") and scene.spool_active_import_mode:
            raw_mode = scene.spool_active_import_mode
        elif scene and hasattr(scene, "refvault_active_import_mode") and scene.refvault_active_import_mode:
            raw_mode = scene.refvault_active_import_mode
        elif prefs and hasattr(prefs, "default_import_mode") and prefs.default_import_mode:
            raw_mode = prefs.default_import_mode
        else:
            raw_mode = "EMPTY"

        target_mode = str(raw_mode).strip().upper()
        scale = prefs.plane_scale if prefs else 2.0

        ok, local_path = client.download_media_file(relative_path, root_path=root_path)
        if not ok or not local_path or not os.path.exists(local_path):
            print(f"[Spool Bridge] ❌ Failed resolving media file '{relative_path}' (root='{root_path}')")
            return

        try:
            if target_mode in ("EMPTY", "IMAGE", "REFERENCE", "DIRECT"):
                obj = import_as_empty_image(local_path, name=title, scale=scale)
                print(f"[Spool Bridge] ✨ Successfully auto-imported '{obj.name}' as Direct Reference Image!")
            elif target_mode == "PLANE":
                obj = import_as_plane(local_path, name=title, scale=scale)
                print(f"[Spool Bridge] ✨ Successfully auto-imported '{obj.name}' as 3D Textured Plane!")
            elif target_mode == "CAMERA":
                cam = attach_as_camera_background(local_path)
                print(f"[Spool Bridge] ✨ Attached reference to Camera '{cam.name}'!")
            elif target_mode == "IMAGE_EDITOR":
                open_in_image_editor(local_path, name=title)
                print(f"[Spool Bridge] ✨ Opened reference in Image Editor section!")
            else:
                import_as_empty_image(local_path, name=title, scale=scale)
            apply_analysis(scene, analysis, sync_fps=getattr(prefs, "auto_sync_fps", True))
        except Exception as e:
            print(f"[Spool Bridge] ❌ Error importing '{title}': {e}")


class SPOOL_OT_start_bridge(Operator):
    """Start listening for references sent from Spool"""
    bl_idname = "spool.start_bridge"
    bl_label = "Start Bridge Receiver"
    bl_options = {'REGISTER'}

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        mgr = BridgeManager.get_instance()
        mgr.start(server_url)
        if context.scene:
            if hasattr(context.scene, "spool_bridge_active"):
                context.scene.spool_bridge_active = True
            if hasattr(context.scene, "refvault_bridge_active"):
                context.scene.refvault_bridge_active = True
        self.report({'INFO'}, "Spool Bridge Receiver started!")
        return {'FINISHED'}


class SPOOL_OT_stop_bridge(Operator):
    """Stop listening for references from Spool"""
    bl_idname = "spool.stop_bridge"
    bl_label = "Stop Bridge Receiver"
    bl_options = {'REGISTER'}

    def execute(self, context):
        mgr = BridgeManager.get_instance()
        mgr.stop()
        if context.scene:
            if hasattr(context.scene, "spool_bridge_active"):
                context.scene.spool_bridge_active = False
            if hasattr(context.scene, "refvault_bridge_active"):
                context.scene.refvault_bridge_active = False
        self.report({'INFO'}, "Spool Bridge Receiver stopped.")
        return {'FINISHED'}


class SPOOL_OT_toggle_bridge(Operator):
    """Toggle the live reference bridge receiver on or off"""
    bl_idname = "spool.toggle_bridge"
    bl_label = "Toggle Bridge"
    bl_options = {'REGISTER'}

    def execute(self, context):
        mgr = BridgeManager.get_instance()
        if mgr.is_running():
            mgr.stop()
            if context.scene:
                if hasattr(context.scene, "spool_bridge_active"):
                    context.scene.spool_bridge_active = False
                if hasattr(context.scene, "refvault_bridge_active"):
                    context.scene.refvault_bridge_active = False
            self.report({'INFO'}, "Bridge Receiver paused.")
        else:
            prefs = get_preferences(context)
            server_url = prefs.server_url if prefs else "http://localhost:4320"
            mgr.start(server_url)
            if context.scene:
                if hasattr(context.scene, "spool_bridge_active"):
                    context.scene.spool_bridge_active = True
                if hasattr(context.scene, "refvault_bridge_active"):
                    context.scene.refvault_bridge_active = True
            self.report({'INFO'}, "Bridge Receiver listening...")
        return {'FINISHED'}


class SPOOL_OT_import_queued_item(Operator):
    """Import a specific item from the incoming queue"""
    bl_idname = "spool.import_queued_item"
    bl_label = "Import Item"
    bl_options = {'REGISTER', 'UNDO'}

    queue_index: IntProperty(name="Queue Index", default=-1) # type: ignore
    import_mode: EnumProperty(
        name="Import Mode",
        items=[
            ("DEFAULT", "Default Preference", "Use addon preference default"),
            ("EMPTY", "Direct Reference Image", "Import as direct 3D Reference Image (Empty object, no shader/mesh)"),
            ("PLANE", "Textured 3D Plane", "Import as 3D Plane object with texture shader"),
            ("IMAGE_EDITOR", "Image Editor", "Open in Image Editor section (auto-splits workspace)"),
            ("CAMERA", "Camera Background", "Attach as Camera background"),
        ],
        default="DEFAULT",
    ) # type: ignore

    def execute(self, context):
        scene = context.scene
        queue = getattr(scene, "spool_incoming_queue", None) or getattr(scene, "refvault_incoming_queue", [])
        if self.queue_index < 0 or self.queue_index >= len(queue):
            self.report({'ERROR'}, "Invalid queue index")
            return {'CANCELLED'}

        item = queue[self.queue_index]
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        client = SpoolAPIClient(server_url)

        target_mode = self.import_mode
        if target_mode == "DEFAULT":
            target_mode = getattr(scene, "spool_active_import_mode", getattr(scene, "refvault_active_import_mode", "PLANE"))

        mgr = BridgeManager.get_instance()
        root_path = getattr(item, "root_path", "")
        mgr._import_item_now(context, client, item.relative_path, item.title, target_mode, prefs, root_path=root_path, analysis=queued_analysis(item))

        # Remove from queue
        queue.remove(self.queue_index)
        self.report({'INFO'}, f"Imported '{item.title}'")
        return {'FINISHED'}


class SPOOL_OT_import_all_queue(Operator):
    """Import all pending items in the incoming queue"""
    bl_idname = "spool.import_all_queue"
    bl_label = "Import All Queued Items"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        scene = context.scene
        queue = getattr(scene, "spool_incoming_queue", None) or getattr(scene, "refvault_incoming_queue", [])
        if not queue:
            self.report({'INFO'}, "Queue is empty")
            return {'CANCELLED'}

        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        client = SpoolAPIClient(server_url)
        mgr = BridgeManager.get_instance()

        count = len(queue)
        target_mode = getattr(scene, "spool_active_import_mode", getattr(scene, "refvault_active_import_mode", "EMPTY"))
        for item in list(queue):
            root_path = getattr(item, "root_path", "")
            mgr._import_item_now(context, client, item.relative_path, item.title, target_mode, prefs, root_path=root_path, analysis=queued_analysis(item))

        queue.clear()
        self.report({'INFO'}, f"Imported {count} items from queue!")
        return {'FINISHED'}


class SPOOL_OT_clear_queue(Operator):
    """Clear all items from the incoming queue"""
    bl_idname = "spool.clear_queue"
    bl_label = "Clear Queue"
    bl_options = {'REGISTER'}

    def execute(self, context):
        for q_name in ("spool_incoming_queue", "refvault_incoming_queue"):
            queue = getattr(context.scene, q_name, None)
            if queue:
                queue.clear()
        self.report({'INFO'}, "Cleared incoming references queue")
        return {'FINISHED'}


class SPOOL_OT_open_web_library(Operator):
    """Open Spool in default web browser"""
    bl_idname = "spool.open_web_library"
    bl_label = "Open Spool"
    bl_description = "Browse, organize, and send references directly from your browser"
    bl_options = {'REGISTER'}

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        webbrowser.open(server_url)
        self.report({'INFO'}, f"Opening Spool at {server_url}")
        return {'FINISHED'}


# ── Backward compatibility aliases ──
class REFVAULT_OT_start_bridge(Operator):
    bl_idname = "refvault.start_bridge"
    bl_label = "Start Bridge Receiver"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.start_bridge()

class REFVAULT_OT_stop_bridge(Operator):
    bl_idname = "refvault.stop_bridge"
    bl_label = "Stop Bridge Receiver"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.stop_bridge()

class REFVAULT_OT_toggle_bridge(Operator):
    bl_idname = "refvault.toggle_bridge"
    bl_label = "Toggle Bridge"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.toggle_bridge()

class REFVAULT_OT_import_queued_item(Operator):
    bl_idname = "refvault.import_queued_item"
    bl_label = "Import Item"
    bl_options = {'REGISTER', 'UNDO'}
    queue_index: IntProperty(name="Queue Index", default=-1) # type: ignore
    import_mode: EnumProperty(
        name="Import Mode",
        items=[
            ("DEFAULT", "Default Preference", "Use addon preference default"),
            ("EMPTY", "Direct Reference Image", "Import as direct 3D Reference Image (Empty object, no shader/mesh)"),
            ("PLANE", "Textured 3D Plane", "Import as 3D Plane object with texture shader"),
            ("IMAGE_EDITOR", "Image Editor", "Open in Image Editor section (auto-splits workspace)"),
            ("CAMERA", "Camera Background", "Attach as Camera background"),
        ],
        default="DEFAULT",
    ) # type: ignore
    def execute(self, context):
        return bpy.ops.spool.import_queued_item(queue_index=self.queue_index, import_mode=self.import_mode)

class REFVAULT_OT_import_all_queue(Operator):
    bl_idname = "refvault.import_all_queue"
    bl_label = "Import All Queued Items"
    bl_options = {'REGISTER', 'UNDO'}
    def execute(self, context):
        return bpy.ops.spool.import_all_queue()

class REFVAULT_OT_clear_queue(Operator):
    bl_idname = "refvault.clear_queue"
    bl_label = "Clear Queue"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.clear_queue()

class REFVAULT_OT_open_web_library(Operator):
    bl_idname = "refvault.open_web_library"
    bl_label = "Open Spool"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.open_web_library()

