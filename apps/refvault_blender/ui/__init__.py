from .main_panel import SPOOL_PT_sidebar_panel
from .pie_menu import VIEW3D_MT_spool_pie, VIEW3D_MT_refvault_pie

classes = (
    SPOOL_PT_sidebar_panel,
    VIEW3D_MT_spool_pie,
    VIEW3D_MT_refvault_pie,
)

def register_ui():
    import bpy
    for cls in classes:
        bpy.utils.register_class(cls)

def unregister_ui():
    import bpy
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)

