import bpy
from bpy.types import Menu


class VIEW3D_MT_spool_pie(Menu):
    """Spool Quick Action Pie Menu"""
    bl_label = "Spool Quick Menu"
    bl_idname = "VIEW3D_MT_spool_pie"

    def draw(self, context):
        layout = self.layout
        pie = layout.menu_pie()

        # WEST (Left)
        pie.operator("spool.capture_viewport", text="Capture Viewport to Spool", icon='RENDER_STILL')

        # EAST (Right)
        pie.operator("spool.test_connection", text="Test Spool Connection", icon='URL')

        # SOUTH (Bottom)
        pie.operator("spool.refresh_library", text="Refresh Spool Library", icon='FILE_REFRESH')

        # NORTH (Top)
        pie.operator("wm.call_panel", text="Open Spool Sidebar", icon='NDOF_DOM').name = "SPOOL_PT_sidebar_panel"


class VIEW3D_MT_refvault_pie(Menu):
    """Legacy Reference Vault Quick Action Pie Menu (Compatibility)"""
    bl_label = "Spool Quick Menu"
    bl_idname = "VIEW3D_MT_refvault_pie"

    def draw(self, context):
        VIEW3D_MT_spool_pie.draw(self, context)

