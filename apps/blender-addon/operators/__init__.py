from .connection_ops import SPOOL_OT_test_connection, REFVAULT_OT_test_connection
from .import_ops import (
    SPOOL_OT_import_media,
    SPOOL_OT_select_item,
    SPOOL_OT_preview_dialog,
    REFVAULT_OT_import_media,
    REFVAULT_OT_select_item,
    REFVAULT_OT_preview_dialog,
)
from .capture_ops import SPOOL_OT_capture_viewport, REFVAULT_OT_capture_viewport
from .search_ops import SPOOL_OT_refresh_library, REFVAULT_OT_refresh_library
from .preview_ops import (
    SPOOL_OT_hover_preview,
    SPOOL_OT_clear_hover_preview,
    REFVAULT_OT_hover_preview,
    REFVAULT_OT_clear_hover_preview,
)
from .hover_tracker import SPOOL_OT_hover_tracker, REFVAULT_OT_hover_tracker
from .bridge_ops import (
    SPOOL_OT_start_bridge,
    SPOOL_OT_stop_bridge,
    SPOOL_OT_toggle_bridge,
    SPOOL_OT_import_queued_item,
    SPOOL_OT_import_all_queue,
    SPOOL_OT_clear_queue,
    SPOOL_OT_open_web_library,
    REFVAULT_OT_start_bridge,
    REFVAULT_OT_stop_bridge,
    REFVAULT_OT_toggle_bridge,
    REFVAULT_OT_import_queued_item,
    REFVAULT_OT_import_all_queue,
    REFVAULT_OT_clear_queue,
    REFVAULT_OT_open_web_library,
)

classes = (
    # Spool Operators (Primary)
    SPOOL_OT_test_connection,
    SPOOL_OT_import_media,
    SPOOL_OT_select_item,
    SPOOL_OT_preview_dialog,
    SPOOL_OT_capture_viewport,
    SPOOL_OT_refresh_library,
    SPOOL_OT_hover_preview,
    SPOOL_OT_clear_hover_preview,
    SPOOL_OT_hover_tracker,
    SPOOL_OT_start_bridge,
    SPOOL_OT_stop_bridge,
    SPOOL_OT_toggle_bridge,
    SPOOL_OT_import_queued_item,
    SPOOL_OT_import_all_queue,
    SPOOL_OT_clear_queue,
    SPOOL_OT_open_web_library,
    # Legacy Compatibility
    REFVAULT_OT_test_connection,
    REFVAULT_OT_import_media,
    REFVAULT_OT_select_item,
    REFVAULT_OT_preview_dialog,
    REFVAULT_OT_capture_viewport,
    REFVAULT_OT_refresh_library,
    REFVAULT_OT_hover_preview,
    REFVAULT_OT_clear_hover_preview,
    REFVAULT_OT_hover_tracker,
    REFVAULT_OT_start_bridge,
    REFVAULT_OT_stop_bridge,
    REFVAULT_OT_toggle_bridge,
    REFVAULT_OT_import_queued_item,
    REFVAULT_OT_import_all_queue,
    REFVAULT_OT_clear_queue,
    REFVAULT_OT_open_web_library,
)

def register_operators():
    import bpy
    for cls in classes:
        bpy.utils.register_class(cls)

def unregister_operators():
    import bpy
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)


