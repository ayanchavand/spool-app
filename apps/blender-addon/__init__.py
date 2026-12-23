bl_info = {
    "name": "Spool Integration",
    "author": "Spool Team",
    "version": (1, 5, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar (N) > Spool Tab",
    "description": "Receive references sent from Spool and import into Blender",
    "warning": "",
    "doc_url": "https://github.com/your-username/reference-vault",
    "category": "3D View",
}

import bpy
from bpy.types import PropertyGroup
from bpy.props import StringProperty, EnumProperty, CollectionProperty, IntProperty, BoolProperty

from .preferences import SpoolPreferences, ReferenceVaultPreferences, get_preferences
from .operators import register_operators, unregister_operators
from .operators.bridge_ops import BridgeManager
from .ui import register_ui, unregister_ui
from .utils.preview_utils import init_preview_collection, remove_preview_collection
from .utils.viewport_preview import ViewportPreviewOverlay


class SpoolItem(PropertyGroup):
    id: StringProperty(name="ID", default="") # type: ignore
    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title") # type: ignore
    media_type: StringProperty(name="Media Type", default="image") # type: ignore
    tags: StringProperty(name="Tags", default="") # type: ignore
    thumbnail_path: StringProperty(name="Thumbnail Path", default="") # type: ignore
    icon_id: IntProperty(name="Icon ID", default=0) # type: ignore
    timestamp: IntProperty(name="Timestamp", default=0) # type: ignore
    analysis: StringProperty(name="Analysis", default="") # type: ignore


# Backwards compatibility alias
RefVaultItem = SpoolItem

addon_keymaps = []


def _on_scene_import_mode_update(self, context):
    prefs = get_preferences(context)
    mode = getattr(self, "spool_active_import_mode", None) or getattr(self, "refvault_active_import_mode", None)
    if prefs and hasattr(prefs, "default_import_mode") and mode:
        try:
            if prefs.default_import_mode != mode:
                prefs.default_import_mode = mode
        except Exception:
            pass


def _auto_start_bridge():
    """Starts bridge listener on background thread once Blender is initialized"""
    try:
        prefs = get_preferences(bpy.context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        mgr = BridgeManager.get_instance()
        mgr.start(server_url)
        if bpy.context and bpy.context.scene:
            scene = bpy.context.scene
            scene.spool_bridge_active = True
            scene.refvault_bridge_active = True
            if prefs and hasattr(prefs, "default_import_mode") and prefs.default_import_mode:
                scene.spool_active_import_mode = prefs.default_import_mode
                scene.refvault_active_import_mode = prefs.default_import_mode
    except Exception as e:
        print(f"[Spool] Auto-start bridge error: {e}")
    return None


def register():
    # Setup preview collection via preview_utils
    init_preview_collection()

    # Register GPU Viewport draw handler for live hover preview overlays
    ViewportPreviewOverlay.register_draw_handler()

    # Register PropertyGroups & Preferences
    bpy.utils.register_class(SpoolItem)
    bpy.utils.register_class(SpoolPreferences)

    # Register Operators & UI
    register_operators()
    register_ui()

    # Register Scene Properties (Primary: spool_*)
    bpy.types.Scene.spool_status = StringProperty(
        name="Server Status",
        default="Disconnected",
    )
    bpy.types.Scene.spool_bridge_active = BoolProperty(
        name="Bridge Active",
        description="Whether the bridge is actively receiving references sent from Spool",
        default=False,
    )
    bpy.types.Scene.spool_auto_import = BoolProperty(
        name="Auto-Import References",
        description="Automatically import references into 3D view when sent from Spool",
        default=True,
    )
    bpy.types.Scene.spool_search_query = StringProperty(
        name="Search Query",
        default="",
    )
    bpy.types.Scene.spool_hovered_title = StringProperty(
        name="Hovered Title",
        default="",
    )
    bpy.types.Scene.spool_selected_item_path = StringProperty(
        name="Selected Item Path",
        default="",
    )
    bpy.types.Scene.spool_selected_item_title = StringProperty(
        name="Selected Item Title",
        default="",
    )
    bpy.types.Scene.spool_media_type_filter = EnumProperty(
        name="Media Type Filter",
        description="Filter media library by file type",
        items=[
            ("ALL", "All Types", "Show all media files"),
            ("IMAGE", "Images", "Show images only"),
            ("GIF", "GIFs", "Show animated GIFs only"),
            ("VIDEO", "Videos", "Show video files only"),
        ],
        default="ALL",
    )
    bpy.types.Scene.spool_active_import_mode = EnumProperty(
        name="Import Mode",
        description="Choose how reference media is imported into Blender",
        items=[
            ("EMPTY", "Direct Reference", "Import as direct 3D Reference Image (Empty object, no shader/mesh)"),
            ("PLANE", "Textured Plane", "Import as 3D Plane object with texture shader material"),
            ("IMAGE_EDITOR", "Image Editor", "Open in Image Editor section (auto-splits workspace)"),
            ("CAMERA", "Camera Back", "Attach as active camera background image/video"),
        ],
        default="EMPTY",
        update=_on_scene_import_mode_update,
    )
    bpy.types.Scene.spool_items = CollectionProperty(type=SpoolItem)
    bpy.types.Scene.spool_incoming_queue = CollectionProperty(type=SpoolItem)

    # Legacy refvault_* properties for backward compatibility
    bpy.types.Scene.refvault_status = StringProperty(name="Server Status", default="Disconnected")
    bpy.types.Scene.refvault_bridge_active = BoolProperty(name="Bridge Active", default=False)
    bpy.types.Scene.refvault_auto_import = BoolProperty(name="Auto-Import References", default=True)
    bpy.types.Scene.refvault_search_query = StringProperty(name="Search Query", default="")
    bpy.types.Scene.refvault_hovered_title = StringProperty(name="Hovered Title", default="")
    bpy.types.Scene.refvault_selected_item_path = StringProperty(name="Selected Item Path", default="")
    bpy.types.Scene.refvault_selected_item_title = StringProperty(name="Selected Item Title", default="")
    bpy.types.Scene.refvault_media_type_filter = EnumProperty(
        name="Media Type Filter",
        items=[
            ("ALL", "All Types", "Show all media files"),
            ("IMAGE", "Images", "Show images only"),
            ("GIF", "GIFs", "Show animated GIFs only"),
            ("VIDEO", "Videos", "Show video files only"),
        ],
        default="ALL",
    )
    bpy.types.Scene.refvault_active_import_mode = EnumProperty(
        name="Import Mode",
        items=[
            ("EMPTY", "Direct Reference", "Import as direct 3D Reference Image (Empty object, no shader/mesh)"),
            ("PLANE", "Textured Plane", "Import as 3D Plane object with texture shader material"),
            ("IMAGE_EDITOR", "Image Editor", "Open in Image Editor section (auto-splits workspace)"),
            ("CAMERA", "Camera Back", "Attach as active camera background image/video"),
        ],
        default="EMPTY",
        update=_on_scene_import_mode_update,
    )
    bpy.types.Scene.refvault_items = CollectionProperty(type=SpoolItem)
    bpy.types.Scene.refvault_incoming_queue = CollectionProperty(type=SpoolItem)

    # Register Keymap (Shift + Alt + R) -> Spool Quick Pie Menu
    wm = bpy.context.window_manager
    kc = wm.keyconfigs.addon
    if kc:
        km = kc.keymaps.new(name="3D View", space_type="VIEW_3D")
        kmi = km.keymap_items.new(
            "wm.call_menu",
            type="R",
            value="PRESS",
            shift=True,
            alt=True,
        )
        kmi.properties.name = "VIEW3D_MT_spool_pie"
        addon_keymaps.append((km, kmi))

    # Auto-start bridge listener
    bpy.app.timers.register(_auto_start_bridge, first_interval=0.5)


def unregister():
    # Stop Bridge Listener
    try:
        BridgeManager.get_instance().stop()
    except Exception:
        pass

    # Remove GPU Viewport draw handler
    ViewportPreviewOverlay.unregister_draw_handler()

    # Remove Keymaps
    for km, kmi in addon_keymaps:
        km.keymap_items.remove(kmi)
    addon_keymaps.clear()

    # Delete Scene Properties
    for prop in [
        "spool_status", "spool_bridge_active", "spool_auto_import",
        "spool_search_query", "spool_hovered_title", "spool_selected_item_path",
        "spool_selected_item_title", "spool_media_type_filter", "spool_active_import_mode",
        "spool_items", "spool_incoming_queue",
        "refvault_status", "refvault_bridge_active", "refvault_auto_import",
        "refvault_search_query", "refvault_hovered_title", "refvault_selected_item_path",
        "refvault_selected_item_title", "refvault_media_type_filter", "refvault_active_import_mode",
        "refvault_items", "refvault_incoming_queue"
    ]:
        if hasattr(bpy.types.Scene, prop):
            delattr(bpy.types.Scene, prop)

    # Unregister Operators & UI
    unregister_ui()
    unregister_operators()
    
    bpy.utils.unregister_class(SpoolPreferences)
    bpy.utils.unregister_class(SpoolItem)

    # Clear Preview Collections
    remove_preview_collection()


if __name__ == "__main__":
    register()
