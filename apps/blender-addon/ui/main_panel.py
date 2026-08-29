import bpy
from bpy.types import Panel
from ..operators.bridge_ops import BridgeManager


class REFVAULT_PT_sidebar_panel(Panel):
    """Reference Vault Bridge Receiver Panel in 3D Viewport Sidebar"""
    bl_label = "Reference Vault"
    bl_idname = "REFVAULT_PT_sidebar_panel"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "RefVault"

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
            "refvault.open_web_library",
            text="Open Reference Vault",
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
                "refvault.stop_bridge",
                text="Pause Bridge Receiver",
                icon='PAUSE',
            )
        else:
            row_conn.label(text="Paused", icon='PAUSE')
            box_conn.operator(
                "refvault.start_bridge",
                text="Start Bridge Receiver",
                icon='PLAY',
            )

        # ── 3. Auto-Import Configuration ───────────────────────────────────────
        box_settings = layout.box()
        box_settings.label(text="Import Settings", icon='IMPORT')
        box_settings.prop(scene, "refvault_auto_import", text="Auto-Import References")
        
        row_mode = box_settings.row(align=True)
        row_mode.prop(scene, "refvault_active_import_mode", text="Mode")

        # ── 4. Incoming References Queue ───────────────────────────────────────
        queue = getattr(scene, "refvault_incoming_queue", [])
        if queue and len(queue) > 0:
            box_q = layout.box()
            row_qh = box_q.row(align=True)
            row_qh.label(text=f"Incoming Queue ({len(queue)})", icon='FILE_IMAGE')
            row_qh.operator("refvault.clear_queue", text="Clear", icon='TRASH')

            row_q_actions = box_q.row(align=True)
            row_q_actions.operator("refvault.import_all_queue", text="Import All Now", icon='ADD')

            for idx, item in enumerate(queue):
                card = box_q.box()
                r = card.row(align=True)
                r.label(text=item.title, icon='IMAGE_DATA')
                
                op = r.operator("refvault.import_queued_item", text="Import", icon='ADD')
                op.queue_index = idx
                op.import_mode = scene.refvault_active_import_mode

        # ── 5. Viewport Capture Tool ───────────────────────────────────────────
        layout.separator()
        box_capture = layout.box()
        box_capture.label(text="Viewport Capture", icon='CAMERA_STEREO')
        box_capture.operator(
            "refvault.capture_viewport",
            text="Capture Viewport to Vault",
            icon='RENDER_STILL',
        )
