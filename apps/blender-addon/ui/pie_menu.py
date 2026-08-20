import bpy
from bpy.types import Menu


class VIEW3D_MT_refvault_pie(Menu):
    """Reference Vault Quick Action Pie Menu"""
    bl_label = "Reference Vault Quick Menu"
    bl_idname = "VIEW3D_MT_refvault_pie"

    def draw(self, context):
        layout = self.layout
        pie = layout.menu_pie()

        # WEST (Left)
        pie.operator("refvault.capture_viewport", text="Capture Viewport to Vault", icon='RENDER_STILL')

        # EAST (Right)
        pie.operator("refvault.test_connection", text="Test Server Connection", icon='URL')

        # SOUTH (Bottom)
        pie.operator("refvault.refresh_library", text="Refresh Reference Library", icon='FILE_REFRESH')

        # NORTH (Top)
        pie.operator("wm.call_panel", text="Open RefVault Sidebar", icon='NDOF_DOM').name = "REFVAULT_PT_sidebar_panel"
