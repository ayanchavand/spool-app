import os
import bpy
from bpy.types import Operator
from bpy.props import StringProperty
from ..api_client import SpoolAPIClient
from ..preferences import get_preferences
from ..utils.viewport_preview import ViewportPreviewOverlay


class SPOOL_OT_hover_preview(Operator):
    """Show live GPU viewport image overlay without creating any scene objects"""
    bl_idname = "spool.hover_preview"
    bl_label = "Live Viewport Hover Preview"
    bl_description = "Overlay preview image directly in 3D Viewport without adding any objects to the scene"
    bl_options = {'REGISTER'}

    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title", default="") # type: ignore

    def execute(self, context):
        if not self.relative_path:
            ViewportPreviewOverlay.clear_preview()
            return {'FINISHED'}

        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        
        client = SpoolAPIClient(server_url)
        ok, local_path = client.download_media_file(self.relative_path, root_path=self.root_path)

        if ok and local_path and os.path.exists(local_path):
            ViewportPreviewOverlay.set_hover_preview(local_path)
            if hasattr(context.scene, "spool_hovered_title"):
                context.scene.spool_hovered_title = self.title
            if hasattr(context.scene, "refvault_hovered_title"):
                context.scene.refvault_hovered_title = self.title
            return {'FINISHED'}
        
        ViewportPreviewOverlay.clear_preview()
        return {'CANCELLED'}


class SPOOL_OT_clear_hover_preview(Operator):
    """Clear live GPU viewport image preview overlay"""
    bl_idname = "spool.clear_hover_preview"
    bl_label = "Clear Viewport Overlay"
    bl_description = "Remove the floating viewport preview overlay"
    bl_options = {'REGISTER'}

    def execute(self, context):
        ViewportPreviewOverlay.clear_preview()
        if hasattr(context.scene, "spool_hovered_title"):
            context.scene.spool_hovered_title = ""
        if hasattr(context.scene, "refvault_hovered_title"):
            context.scene.refvault_hovered_title = ""
        return {'FINISHED'}


# ── Backward compatibility aliases ──
class REFVAULT_OT_hover_preview(Operator):
    bl_idname = "refvault.hover_preview"
    bl_label = "Live Viewport Hover Preview"
    bl_options = {'REGISTER'}
    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title", default="") # type: ignore
    def execute(self, context):
        return bpy.ops.spool.hover_preview(relative_path=self.relative_path, root_path=self.root_path, title=self.title)

class REFVAULT_OT_clear_hover_preview(Operator):
    bl_idname = "refvault.clear_hover_preview"
    bl_label = "Clear Viewport Overlay"
    bl_options = {'REGISTER'}
    def execute(self, context):
        return bpy.ops.spool.clear_hover_preview()

