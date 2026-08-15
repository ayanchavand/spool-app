import bpy
from bpy.types import Panel
from ..operators.hover_tracker import REFVAULT_OT_hover_tracker


class REFVAULT_PT_sidebar_panel(Panel):
    """Reference Vault Sidebar Panel in 3D Viewport"""
    bl_label = "Reference Vault"
    bl_idname = "REFVAULT_PT_sidebar_panel"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "RefVault"

    def draw(self, context):
        layout = self.layout
        scene = context.scene

        # Ensure live mouse hover tracker is running
        if not REFVAULT_OT_hover_tracker.is_running():
            try:
                bpy.ops.refvault.hover_tracker()
            except Exception:
                pass

        # --- Server & Connection Header ---
        box_conn = layout.box()
        row_conn = box_conn.row(align=True)
        row_conn.label(text="Server Status:", icon='NETWORK_DRIVE')
        status_text = getattr(scene, "refvault_status", "Not Checked")
        
        if "Connected" in status_text:
            row_conn.label(text="Connected", icon='CHECKMARK')
        else:
            row_conn.label(text="Disconnected", icon='ERROR')
            
        box_conn.operator("refvault.test_connection", text="Test Connection", icon='FILE_REFRESH')

        # --- Search & Media Type Filters ---
        box_filter = layout.box()
        box_filter.label(text="Media Library Filter", icon='FILTER')

        # Filter Pills: All, Images, GIFs, Videos
        row_type = box_filter.row(align=True)
        row_type.prop(scene, "refvault_media_type_filter", expand=True)

        # Search Query Bar + Refresh Button
        row_search = box_filter.row(align=True)
        row_search.prop(scene, "refvault_search_query", text="", icon='VIEWZOOM')
        row_search.operator("refvault.refresh_library", text="Search", icon='FILE_REFRESH')

        # --- Active Live Hover Overlay Bar ---
        hovered_title = getattr(scene, "refvault_hovered_title", "")
        if hovered_title:
            box_ov = layout.box()
            row_ov = box_ov.row(align=True)
            row_ov.label(text=f"Hover Preview: {hovered_title}", icon='IMAGE_DATA')
            row_ov.operator("refvault.clear_hover_preview", text="Clear Preview", icon='CANCEL')

        # --- Import Target Preference ---
        box_mode = layout.box()
        box_mode.label(text="Import Target Mode", icon='IMPORT')
        box_mode.prop(scene, "refvault_active_import_mode", expand=True)

        # --- Media Library Grid Cards ---
        box_items = layout.box()
        box_items.label(text="Media Library Items (Hover for Live Viewport Preview)", icon='FILE_IMAGE')

        items = scene.refvault_items
        if not items:
            box_items.label(text="No items match filter. Click Search.", icon='INFO')
        else:
            for item in items:
                box_card = box_items.box()
                row_card = box_card.row(align=True)
                row_card.scale_y = 1.4

                icon_val = item.icon_id if item.icon_id > 0 else 0
                fallback_icon = 'FILE_IMAGE'
                if item.media_type == 'video':
                    fallback_icon = 'FILE_MOVIE'
                elif item.media_type == 'gif':
                    fallback_icon = 'FILE_ANIM'

                # Item title with thumbnail icon (Hovering mouse over it automatically triggers live Viewport Preview!)
                if icon_val > 0:
                    op_prev = row_card.operator(
                        "refvault.hover_preview",
                        text=item.title,
                        icon_value=icon_val
                    )
                else:
                    op_prev = row_card.operator(
                        "refvault.hover_preview",
                        text=item.title,
                        icon=fallback_icon
                    )
                op_prev.relative_path = item.relative_path
                op_prev.title = item.title

                # High-Res Popover Dialog Button
                op_pop = row_card.operator(
                    "refvault.preview_dialog",
                    text="",
                    icon='HIDE_OFF'
                )
                op_pop.relative_path = item.relative_path
                op_pop.title = item.title

                # Quick Import Button
                op_imp = row_card.operator(
                    "refvault.import_media",
                    text="Import",
                    icon='ADD'
                )
                op_imp.relative_path = item.relative_path
                op_imp.title = item.title
                op_imp.import_mode = scene.refvault_active_import_mode

        layout.separator()

        # --- Viewport Capture ---
        box_capture = layout.box()
        box_capture.label(text="Viewport Capture", icon='CAMERA_STEREO')
        box_capture.operator("refvault.capture_viewport", text="Capture Viewport to Vault", icon='RENDER_STILL')
