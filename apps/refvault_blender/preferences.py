import bpy
from bpy.types import AddonPreferences
from bpy.props import StringProperty, EnumProperty, FloatProperty, BoolProperty


class ReferenceVaultPreferences(AddonPreferences):
    # Package name matching extension / addon ID
    bl_idname = __package__ if __package__ else "refvault_blender"

    server_url: StringProperty(
        name="Server URL",
        description="URL of your running Reference Vault instance (local or remote)",
        default="http://localhost:4310",
    ) # type: ignore

    default_import_mode: EnumProperty(
        name="Default Import Mode",
        description="Default method when importing reference media",
        items=[
            ("PLANE", "Textured 3D Plane", "Create a 3D plane with image/video shader material"),
            ("EMPTY", "Empty Image", "Create an Empty object with image display"),
            ("CAMERA", "Camera Background", "Attach image or video as background to active camera"),
            ("IMAGE_EDITOR", "Image Editor", "Open or switch to Image Editor with selected media"),
        ],
        default="PLANE",
    ) # type: ignore

    plane_scale: FloatProperty(
        name="Default Plane Scale",
        description="Base width scale for imported reference planes in meters",
        default=2.0,
        min=0.1,
        max=50.0,
    ) # type: ignore

    auto_sync_fps: BoolProperty(
        name="Auto-Sync Video FPS",
        description="Automatically adjust scene framerate when importing reference videos",
        default=True,
    ) # type: ignore

    def draw(self, context):
        layout = self.layout
        box = layout.box()
        box.label(text="Reference Vault Connection Settings", icon='URL')
        box.prop(self, "server_url")

        box2 = layout.box()
        box2.label(text="Import & Viewport Defaults", icon='IMPORT')
        box2.prop(self, "default_import_mode")
        box2.prop(self, "plane_scale")
        box2.prop(self, "auto_sync_fps")


def get_preferences(context=None):
    if context is None:
        context = bpy.context
    try:
        preferences = context.preferences.addons[ReferenceVaultPreferences.bl_idname].preferences
        return preferences
    except KeyError:
        return None
