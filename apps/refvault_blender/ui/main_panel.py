import bpy
from bpy.types import Panel
from ..operators.bridge_ops import BridgeManager


class SPOOL_PT_sidebar_panel(Panel):
    """Spool Bridge Receiver Panel in 3D Viewport Sidebar"""
    bl_label = "Spool"
    bl_idname = "SPOOL_PT_sidebar_panel"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "Spool"

    def draw(self, context):
        layout = self.layout
        scene = context.scene
        mgr = BridgeManager.get_instance()
        is_bridge_live = mgr.is_running()

        # ── 1. Web App Direct Launcher ─────────────────────────────────────────
        box_web = layout.box()
        col_web = box_web.column(align=True)
        col_web.scale_y = 1.4
        col_web.operator(
            "spool.open_web_library",
            text="Open Spool",
            icon='WORLD',
        )
        box_web.label(
            text="Browse & click 'Send to Blender' on any reference.",
            icon='INFO',
        )

        # ── 2. Bridge Connection Status ────────────────────────────────────────
        box_conn = layout.box()
        row_conn = box_conn.row(align=True)
        row_conn.label(text="Bridge Status:", icon='NETWORK_DRIVE')
        
        if is_bridge_live:
            row_conn.label(text="Listening", icon='CHECKMARK')
            box_conn.operator(
                "spool.stop_bridge",
                text="Pause Bridge Receiver",
                icon='PAUSE',
            )
        else:
            row_conn.label(text="Paused", icon='PAUSE')
            box_conn.operator(
                "spool.start_bridge",
                text="Start Bridge Receiver",
                icon='PLAY',
            )

        # ── 3. Auto-Import Configuration ───────────────────────────────────────
        box_settings = layout.box()
        box_settings.label(text="Import Settings", icon='IMPORT')
        
        auto_prop = "spool_auto_import" if hasattr(scene, "spool_auto_import") else "refvault_auto_import"
        box_settings.prop(scene, auto_prop, text="Auto-Import References")
        
        mode_prop = "spool_active_import_mode" if hasattr(scene, "spool_active_import_mode") else "refvault_active_import_mode"
        row_mode = box_settings.row(align=True)
        row_mode.prop(scene, mode_prop, text="Mode")

        # ── 4. Incoming References Queue ───────────────────────────────────────
        queue = getattr(scene, "spool_incoming_queue", None) or getattr(scene, "refvault_incoming_queue", [])
        if queue and len(queue) > 0:
            box_q = layout.box()
            row_qh = box_q.row(align=True)
            row_qh.label(text=f"Incoming Queue ({len(queue)})", icon='FILE_IMAGE')
            row_qh.operator("spool.clear_queue", text="Clear", icon='TRASH')

            row_q_actions = box_q.row(align=True)
            row_q_actions.operator("spool.import_all_queue", text="Import All Now", icon='ADD')

            active_mode = getattr(scene, mode_prop, "EMPTY")
            for idx, item in enumerate(queue):
                card = box_q.box()
                r = card.row(align=True)
                r.label(text=item.title, icon='IMAGE_DATA')
                
                op = r.operator("spool.import_queued_item", text="Import", icon='ADD')
                op.queue_index = idx
                op.import_mode = active_mode

        # ── 5. Viewport Capture Tool ───────────────────────────────────────────
        layout.separator()
        box_capture = layout.box()
        box_capture.label(text="Viewport Capture", icon='CAMERA_STEREO')
        box_capture.operator(
            "spool.capture_viewport",
            text="Capture Viewport to Spool",
            icon='RENDER_STILL',
        )


# Compatibility alias
REFVAULT_PT_sidebar_panel = SPOOL_PT_sidebar_panel

