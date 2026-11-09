import bpy
from bpy.types import AddonPreferences
from bpy.props import StringProperty, EnumProperty, FloatProperty, BoolProperty


class SpoolPreferences(AddonPreferences):
    # Package name matching extension / addon ID
    bl_idname = __package__ if __package__ else "spool"

    server_url: StringProperty(
        name="Server URL",
        description="URL of your running Spool instance (local or remote)",
        default="http://localhost:4320",
    ) # type: ignore

    def _on_mode_update(self, context):
        if context and hasattr(context, "scene") and context.scene:
            if hasattr(context.scene, "spool_active_import_mode"):
                context.scene.spool_active_import_mode = self.default_import_mode
            if hasattr(context.scene, "refvault_active_import_mode"):
                context.scene.refvault_active_import_mode = self.default_import_mode

    default_import_mode: EnumProperty(
        name="Default Import Mode",
        description="Default method when importing reference media",
        items=[
            ("EMPTY", "Direct Reference Image", "Import as direct 3D Reference Image (Empty object, no shader/mesh)"),
            ("PLANE", "Textured 3D Plane", "Create a 3D plane mesh with texture shader material"),
            ("IMAGE_EDITOR", "Image Editor (Split View)", "Open in Image Editor section (auto-splits workspace)"),
            ("CAMERA", "Camera Background", "Attach image or video as background to active camera"),
        ],
        default="EMPTY",
        update=_on_mode_update,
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
        box.label(text="Spool Connection Settings", icon='URL')
        box.prop(self, "server_url")

        box2 = layout.box()
        box2.label(text="Import & Viewport Defaults", icon='IMPORT')
        box2.prop(self, "default_import_mode")
        box2.prop(self, "plane_scale")
        box2.prop(self, "auto_sync_fps")


# Compatibility alias
ReferenceVaultPreferences = SpoolPreferences


def get_preferences(context=None):
    if context is None:
        context = bpy.context
    prefs_container = None
    if hasattr(context, "preferences") and context.preferences:
        prefs_container = context.preferences
    elif hasattr(bpy, "context") and hasattr(bpy.context, "preferences") and bpy.context.preferences:
        prefs_container = bpy.context.preferences

    if not prefs_container:
        return None
    addons = prefs_container.addons

    pref = None
    # 1. Try registered bl_idname
    if SpoolPreferences.bl_idname in addons and hasattr(addons[SpoolPreferences.bl_idname], "preferences"):
        pref = addons[SpoolPreferences.bl_idname].preferences

    # 2. Try __package__
    elif __package__ and __package__ in addons and hasattr(addons[__package__], "preferences"):
        pref = addons[__package__].preferences

    # 3. Try common names & extension patterns
    if not pref:
        for name in ("spool", "spool_blender", "refvault_blender", "reference_vault", "blender-addon", "blender_addon"):
            if name in addons and hasattr(addons[name], "preferences"):
                pref = addons[name].preferences
                break

    # 4. Search matching extension keys (e.g. bl_ext.user_default.spool)
    if not pref:
        for name, addon in addons.items():
            if ("spool" in name or "reference_vault" in name or "refvault" in name) and hasattr(addon, "preferences") and addon.preferences:
                pref = addon.preferences
                break

    # 5. Search active addon instances
    if not pref:
        for addon in addons.values():
            if isinstance(getattr(addon, "preferences", None), (SpoolPreferences, ReferenceVaultPreferences)):
                pref = addon.preferences
                break

    # Migrate legacy default port 4310 to current port 4320
    if pref and getattr(pref, "server_url", None) in ("http://localhost:4310", "http://127.0.0.1:4310"):
        try:
            pref.server_url = "http://localhost:4320"
        except Exception:
            pass

    return pref

