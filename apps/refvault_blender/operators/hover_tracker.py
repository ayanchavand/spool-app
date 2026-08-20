import bpy
import os
from bpy.types import Operator
from ..api_client import ReferenceVaultAPIClient
from ..preferences import get_preferences
from ..utils.viewport_preview import ViewportPreviewOverlay


class REFVAULT_OT_hover_tracker(Operator):
    """Tracks mouse movement over sidebar list items for zero-click hover previews"""
    bl_idname = "refvault.hover_tracker"
    bl_label = "Hover Mouse Tracker"
    bl_options = {'INTERNAL'}

    _running = False
    _last_hovered_path = ""

    @classmethod
    def is_running(cls):
        return cls._running

    @classmethod
    def stop_tracker(cls):
        cls._running = False

    def modal(self, context, event):
        if not REFVAULT_OT_hover_tracker._running:
            ViewportPreviewOverlay.clear_preview()
            return {'FINISHED'}

        # Ensure active context exists
        if not context.screen or not context.area or context.area.type != 'VIEW_3D':
            ViewportPreviewOverlay.clear_preview()
            REFVAULT_OT_hover_tracker._running = False
            return {'FINISHED'}

        # Track mouse movement in UI region (Sidebar N-Panel)
        if event.type == 'MOUSEMOVE':
            region = context.region
            if region and region.type == 'UI':
                mx = event.mouse_region_x
                my = event.mouse_region_y
                
                scene = context.scene
                items = getattr(scene, "refvault_items", None)
                
                if items and len(items) > 0 and mx > 0 and mx < region.width:
                    # Estimate item index based on region height
                    header_offset = 220
                    item_h = 34
                    
                    panel_top = region.height - header_offset
                    rel_y = panel_top - my
                    
                    if rel_y >= 0:
                        idx = int(rel_y // item_h)
                        if 0 <= idx < len(items):
                            target_item = items[idx]
                            if self._last_hovered_path != target_item.relative_path:
                                self._last_hovered_path = target_item.relative_path
                                self.load_and_preview(context, target_item)
                            return {'PASS_THROUGH'}

            # If cursor moved away from list items, clear overlay
            if self._last_hovered_path != "":
                self._last_hovered_path = ""
                ViewportPreviewOverlay.clear_preview()

        return {'PASS_THROUGH'}

    def load_and_preview(self, context, item):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4310"
        
        client = ReferenceVaultAPIClient(server_url)
        ok, local_path = client.download_media_file(item.relative_path)
        if ok and local_path and os.path.exists(local_path):
            ViewportPreviewOverlay.set_hover_preview(local_path)
            context.scene.refvault_hovered_title = item.title

    def execute(self, context):
        if REFVAULT_OT_hover_tracker._running:
            return {'CANCELLED'}
            
        REFVAULT_OT_hover_tracker._running = True
        self._last_hovered_path = ""
        context.window_manager.modal_handler_add(self)
        return {'RUNNING_MODAL'}
