import bpy
import os
from bpy.types import Operator
from bpy.props import StringProperty, EnumProperty
from ..api_client import ReferenceVaultAPIClient
from ..preferences import get_preferences
from ..utils.image_utils import import_as_plane, import_as_empty_image, open_in_image_editor
from ..utils.camera_utils import attach_as_camera_background


class REFVAULT_OT_import_media(Operator):
    """Import reference media from Reference Vault into Blender"""
    bl_idname = "refvault.import_media"
    bl_label = "Import Reference Media"
    bl_description = "Download and load reference media into Blender workspace"
    bl_options = {'REGISTER', 'UNDO'}

    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title", default="RefVault_Item") # type: ignore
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
        if not self.relative_path:
            self.report({'ERROR'}, "No media relative path specified")
            return {'CANCELLED'}

        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4310"
        raw_mode = self.import_mode
        if not raw_mode or str(raw_mode).strip().upper() == "DEFAULT":
            if context.scene and hasattr(context.scene, "refvault_active_import_mode") and context.scene.refvault_active_import_mode:
                raw_mode = context.scene.refvault_active_import_mode
            elif prefs and hasattr(prefs, "default_import_mode") and prefs.default_import_mode:
                raw_mode = prefs.default_import_mode
            else:
                raw_mode = "EMPTY"
        target_mode = str(raw_mode).strip().upper()

        self.report({'INFO'}, f"Loading '{self.title}' from Reference Vault...")
        client = ReferenceVaultAPIClient(server_url)
        success, local_path = client.download_media_file(self.relative_path, root_path=self.root_path)
        
        if not success or not local_path or not os.path.exists(local_path):
            self.report({'ERROR'}, f"Failed to resolve reference item: {self.relative_path}")
            return {'CANCELLED'}

        try:
            scale = prefs.plane_scale if prefs else 2.0
            
            if target_mode in ("EMPTY", "IMAGE", "REFERENCE", "DIRECT"):
                obj = import_as_empty_image(local_path, name=self.title, scale=scale)
                self.report({'INFO'}, f"Imported '{obj.name}' as Direct Reference Image")
            elif target_mode == "PLANE":
                obj = import_as_plane(local_path, name=self.title, scale=scale)
                self.report({'INFO'}, f"Imported '{obj.name}' as 3D Plane")
            elif target_mode == "CAMERA":
                cam = attach_as_camera_background(local_path)
                self.report({'INFO'}, f"Attached reference to camera '{cam.name}'")
            elif target_mode == "IMAGE_EDITOR":
                open_in_image_editor(local_path, name=self.title)
                self.report({'INFO'}, f"Opened reference in Image Editor section")
            else:
                import_as_empty_image(local_path, name=self.title, scale=scale)

            return {'FINISHED'}
        except Exception as e:
            self.report({'ERROR'}, f"Error importing media: {e}")
            return {'CANCELLED'}


class REFVAULT_OT_select_item(Operator):
    """Select and load high-res image preview for selected item"""
    bl_idname = "refvault.select_item"
    bl_label = "Preview Item"
    bl_description = "Download and load image preview card for selected item"
    bl_options = {'REGISTER'}

    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title", default="RefVault_Preview") # type: ignore

    def execute(self, context):
        if not self.relative_path:
            return {'CANCELLED'}

        scene = context.scene
        scene.refvault_selected_item_path = self.relative_path
        scene.refvault_selected_item_title = self.title

        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4310"

        client = ReferenceVaultAPIClient(server_url)
        ok, local_path = client.download_media_file(self.relative_path, root_path=self.root_path)

        if ok and local_path and os.path.exists(local_path):
            img_slot = bpy.data.images.get("RefVault_Preview_Slot")
            if not img_slot:
                img_slot = bpy.data.images.load(local_path, check_existing=False)
                img_slot.name = "RefVault_Preview_Slot"
            else:
                img_slot.filepath = local_path
                img_slot.reload()
            
            self.report({'INFO'}, f"Selected preview: {self.title}")
            return {'FINISHED'}
        
        self.report({'WARNING'}, "Could not load preview file")
        return {'CANCELLED'}


class REFVAULT_OT_preview_dialog(Operator):
    """Open floating high-resolution preview card window"""
    bl_idname = "refvault.preview_dialog"
    bl_label = "Reference High-Res Preview"
    bl_options = {'REGISTER'}

    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title") # type: ignore

    def invoke(self, context, event):
        # Trigger item selection first
        bpy.ops.refvault.select_item(relative_path=self.relative_path, root_path=self.root_path, title=self.title)
        return context.window_manager.invoke_props_dialog(self, width=450)

    def draw(self, context):
        layout = self.layout
        img_slot = bpy.data.images.get("RefVault_Preview_Slot")
        if img_slot:
            layout.template_preview(img_slot)
        else:
            layout.label(text="Loading preview image...", icon='INFO')
            
        layout.label(text=self.title, icon='FILE_IMAGE')
        row = layout.row(align=True)
        
        op1 = row.operator("refvault.import_media", text="3D Plane", icon='ADD')
        op1.relative_path = self.relative_path
        op1.root_path = self.root_path
        op1.title = self.title
        op1.import_mode = "PLANE"

        op2 = row.operator("refvault.import_media", text="Empty Image", icon='EMPTY_DATA')
        op2.relative_path = self.relative_path
        op2.root_path = self.root_path
        op2.title = self.title
        op2.import_mode = "EMPTY"

        op3 = row.operator("refvault.import_media", text="Camera Back", icon='CAMERA_DATA')
        op3.relative_path = self.relative_path
        op3.root_path = self.root_path
        op3.title = self.title
        op3.import_mode = "CAMERA"

        op4 = row.operator("refvault.import_media", text="Image Editor", icon='IMAGE_DATA')
        op4.relative_path = self.relative_path
        op4.root_path = self.root_path
        op4.title = self.title
        op4.import_mode = "IMAGE_EDITOR"

    def execute(self, context):
        return {'FINISHED'}
