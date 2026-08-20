bl_info = {
    "name": "Reference Vault Integration",
    "author": "Reference Vault Team",
    "version": (1, 3, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar (N) > RefVault Tab",
    "description": "Seamlessly search, preview, and load Reference Vault media inside Blender",
    "warning": "",
    "doc_url": "https://github.com/your-username/reference-vault",
    "category": "3D View",
}

import bpy
from bpy.types import PropertyGroup
from bpy.props import StringProperty, EnumProperty, CollectionProperty, IntProperty

from .preferences import ReferenceVaultPreferences, get_preferences
from .operators import register_operators, unregister_operators
from .ui import register_ui, unregister_ui
from .utils.preview_utils import init_preview_collection, remove_preview_collection
from .utils.viewport_preview import ViewportPreviewOverlay


class RefVaultItem(PropertyGroup):
    relative_path: StringProperty(name="Relative Path") # type: ignore
    title: StringProperty(name="Title") # type: ignore
    media_type: StringProperty(name="Media Type", default="image") # type: ignore
    tags: StringProperty(name="Tags", default="") # type: ignore
    thumbnail_path: StringProperty(name="Thumbnail Path", default="") # type: ignore
    icon_id: IntProperty(name="Icon ID", default=0) # type: ignore


addon_keymaps = []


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
            ("PLANE", "3D Plane", "Import as 3D Plane object with texture shader"),
            ("EMPTY", "Empty Image", "Import as Empty Image object"),
            ("CAMERA", "Camera Back", "Attach as active camera background image/video"),
            ("IMAGE_EDITOR", "Image Editor", "Open reference in Image Editor workspace"),
        ],
        default="PLANE",
    )
    bpy.types.Scene.refvault_items = CollectionProperty(type=RefVaultItem)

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


def unregister():
    # Remove GPU Viewport draw handler
    ViewportPreviewOverlay.unregister_draw_handler()

    # Remove Keymaps
    for km, kmi in addon_keymaps:
        km.keymap_items.remove(kmi)
    addon_keymaps.clear()

    # Delete Scene Properties
    del bpy.types.Scene.refvault_status
    del bpy.types.Scene.refvault_search_query
    del bpy.types.Scene.refvault_hovered_title
    del bpy.types.Scene.refvault_selected_item_path
    del bpy.types.Scene.refvault_selected_item_title
    del bpy.types.Scene.refvault_media_type_filter
    del bpy.types.Scene.refvault_active_import_mode
    del bpy.types.Scene.refvault_items

    # Unregister Operators & UI
    unregister_ui()
    unregister_operators()
    
    bpy.utils.unregister_class(ReferenceVaultPreferences)
    bpy.utils.unregister_class(RefVaultItem)

    # Clear Preview Collections
    remove_preview_collection()


if __name__ == "__main__":
    register()
