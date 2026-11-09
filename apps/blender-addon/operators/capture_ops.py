import bpy
import os
import tempfile
from bpy.types import Operator
from bpy.props import StringProperty
from ..api_client import SpoolAPIClient
from ..preferences import get_preferences


class SPOOL_OT_capture_viewport(Operator):
    """Capture current 3D Viewport frame and send to Spool"""
    bl_idname = "spool.capture_viewport"
    bl_label = "Capture Viewport to Spool"
    bl_description = "Take a snapshot of current 3D Viewport and upload to Spool"
    bl_options = {'REGISTER', 'UNDO'}

    title: StringProperty(name="Title", default="Blender Viewport Capture") # type: ignore
    tags: StringProperty(name="Tags", default="spool,blender,wip,viewport") # type: ignore
    notes: StringProperty(name="Notes", default="") # type: ignore

    def invoke(self, context, event):
        return context.window_manager.invoke_props_dialog(self, width=350)

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        
        # Save temporary render of active 3D Viewport
        temp_dir = tempfile.gettempdir()
        temp_img_path = os.path.join(temp_dir, "spool_viewport_capture.png")
        
        # Render OpenGL viewport preview
        scene = context.scene
        orig_filepath = scene.render.filepath
        orig_format = scene.render.image_settings.file_format
        scene.render.filepath = temp_img_path
        scene.render.image_settings.file_format = 'PNG'
        
        try:
            bpy.ops.render.opengl(write_still=True)
            
            if not os.path.exists(temp_img_path):
                self.report({'ERROR'}, "Viewport capture failed: render file not created")
                return {'CANCELLED'}

            tag_list = [t.strip() for t in self.tags.split(",") if t.strip()]
            
            client = SpoolAPIClient(server_url)
            success, msg = client.upload_captured_frame(
                temp_img_path,
                title=self.title,
                tags=tag_list,
                notes=self.notes
            )
            
            if success:
                self.report({'INFO'}, "Uploaded capture to Spool!")
                return {'FINISHED'}
            else:
                self.report({'ERROR'}, f"Capture upload error: {msg}")
                return {'CANCELLED'}
        except Exception as e:
            self.report({'ERROR'}, f"Error capturing viewport: {e}")
            return {'CANCELLED'}
        finally:
            scene.render.filepath = orig_filepath
            scene.render.image_settings.file_format = orig_format
            if os.path.exists(temp_img_path):
                try:
                    os.remove(temp_img_path)
                except Exception:
                    pass


class REFVAULT_OT_capture_viewport(Operator):
    """Legacy compatibility capture operator"""
    bl_idname = "refvault.capture_viewport"
    bl_label = "Capture Viewport to Spool"
    bl_options = {'REGISTER', 'UNDO'}

    title: StringProperty(name="Title", default="Blender Viewport Capture") # type: ignore
    tags: StringProperty(name="Tags", default="spool,blender,wip,viewport") # type: ignore
    notes: StringProperty(name="Notes", default="") # type: ignore

    def invoke(self, context, event):
        return context.window_manager.invoke_props_dialog(self, width=350)

    def execute(self, context):
        return bpy.ops.spool.capture_viewport(title=self.title, tags=self.tags, notes=self.notes)

