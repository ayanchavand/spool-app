bl_info = {
    "name": "Reference Vault Integration",
    "author": "Reference Vault Team",
    "version": (1, 4, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar (N) > RefVault Tab",
    "description": "Receive references sent from Reference Vault Web App and import into Blender",
    "warning": "",
    "doc_url": "https://github.com/your-username/reference-vault",
    "category": "3D View",
}

import bpy
from bpy.types import PropertyGroup
from bpy.props import StringProperty, EnumProperty, CollectionProperty, IntProperty, BoolProperty

from .preferences import ReferenceVaultPreferences, get_preferences
from .operators import register_operators, unregister_operators
from .operators.bridge_ops import BridgeManager
from .ui import register_ui, unregister_ui
from .utils.preview_utils import init_preview_collection, remove_preview_collection
from .utils.viewport_preview import ViewportPreviewOverlay


class RefVaultItem(PropertyGroup):
    id: StringProperty(name="ID", default="") # type: ignore
    relative_path: StringProperty(name="Relative Path") # type: ignore
    root_path: StringProperty(name="Root Path", default="") # type: ignore
    title: StringProperty(name="Title") # type: ignore
    media_type: StringProperty(name="Media Type", default="image") # type: ignore
    tags: StringProperty(name="Tags", default="") # type: ignore
    thumbnail_path: StringProperty(name="Thumbnail Path", default="") # type: ignore
    icon_id: IntProperty(name="Icon ID", default=0) # type: ignore
    timestamp: IntProperty(name="Timestamp", default=0) # type: ignore


addon_keymaps = []


def _on_scene_import_mode_update(self, context):
    prefs = get_preferences(context)
    if prefs and hasattr(prefs, "default_import_mode"):
        try:
            if prefs.default_import_mode != self.refvault_active_import_mode:
                prefs.default_import_mode = self.refvault_active_import_mode
        except Exception:
            pass


def _auto_start_bridge():
    """Starts bridge listener on background thread once Blender is initialized"""
    try:
        prefs = get_preferences(bpy.context)
        server_url = prefs.server_url if prefs else "http://localhost:4310"
        mgr = BridgeManager.get_instance()
        mgr.start(server_url)
        if bpy.context and bpy.context.scene:
            bpy.context.scene.refvault_bridge_active = True
            if prefs and hasattr(prefs, "default_import_mode") and prefs.default_import_mode:
                bpy.context.scene.refvault_active_import_mode = prefs.default_import_mode
    except Exception as e:
        print(f"[RefVault] Auto-start bridge error: {e}")
    return None


def register():
    # Setup preview collection via preview_utils
    init_preview_collection()

    # Register GPU Viewport draw handler for live hover preview overlays
    ViewportPreviewOverlay.register_draw_handler()

    # Register PropertyGroups & Preferences
    bpy.utils.register_class(RefVaultItem)
    bpy.utils.register_class(ReferenceVaultPreferences)

    # Register Operators & UI
    register_operators()
    register_ui()

    # Register Scene Properties
    bpy.types.Scene.refvault_status = StringProperty(
        name="Server Status",
        default="Disconnected",
    )
    bpy.types.Scene.refvault_bridge_active = BoolProperty(
        name="Bridge Active",
        description="Whether the bridge is actively receiving references sent from web app",
        default=False,
    )
    bpy.types.Scene.refvault_auto_import = BoolProperty(
        name="Auto-Import References",
        description="Automatically import references into 3D view when sent from Reference Vault web app",
        default=True,
    )
    bpy.types.Scene.refvault_search_query = StringProperty(
        name="Search Query",
        default="",
    )
    bpy.types.Scene.refvault_hovered_title = StringProperty(
        name="Hovered Title",
        default="",
    )
    bpy.types.Scene.refvault_selected_item_path = StringProperty(
        name="Selected Item Path",
        default="",
    )
    bpy.types.Scene.refvault_selected_item_title = StringProperty(
        name="Selected Item Title",
        default="",
    )
    bpy.types.Scene.refvault_media_type_filter = EnumProperty(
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
    bpy.types.Scene.refvault_active_import_mode = EnumProperty(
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
    bpy.types.Scene.refvault_items = CollectionProperty(type=RefVaultItem)
    bpy.types.Scene.refvault_incoming_queue = CollectionProperty(type=RefVaultItem)

    # Register Keymap (Shift + Alt + R)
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
        kmi.properties.name = "VIEW3D_MT_refvault_pie"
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
    del bpy.types.Scene.refvault_status
    del bpy.types.Scene.refvault_bridge_active
    del bpy.types.Scene.refvault_auto_import
    del bpy.types.Scene.refvault_search_query
    del bpy.types.Scene.refvault_hovered_title
    del bpy.types.Scene.refvault_selected_item_path
    del bpy.types.Scene.refvault_selected_item_title
    del bpy.types.Scene.refvault_media_type_filter
    del bpy.types.Scene.refvault_active_import_mode
    del bpy.types.Scene.refvault_items
    del bpy.types.Scene.refvault_incoming_queue

    # Unregister Operators & UI
    unregister_ui()
    unregister_operators()
    
    bpy.utils.unregister_class(ReferenceVaultPreferences)
    bpy.utils.unregister_class(RefVaultItem)

    # Clear Preview Collections
    remove_preview_collection()


if __name__ == "__main__":
    register()
