import bpy
from bpy.types import Operator
from ..api_client import SpoolAPIClient
from ..preferences import get_preferences


class SPOOL_OT_test_connection(Operator):
    """Test connection to the Spool server"""
    bl_idname = "spool.test_connection"
    bl_label = "Test Connection"
    bl_description = "Check if Spool server is reachable at configured URL"
    bl_options = {'REGISTER'}

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        
        client = SpoolAPIClient(server_url)
        success, message = client.test_connection()
        
        if success:
            self.report({'INFO'}, f"Connected: {message}")
            if hasattr(context.scene, "spool_status"):
                context.scene.spool_status = f"Connected ({server_url})"
            if hasattr(context.scene, "refvault_status"):
                context.scene.refvault_status = f"Connected ({server_url})"
        else:
            self.report({'ERROR'}, f"Failed: {message}")
            if hasattr(context.scene, "spool_status"):
                context.scene.spool_status = "Disconnected"
            if hasattr(context.scene, "refvault_status"):
                context.scene.refvault_status = "Disconnected"
            
        return {'FINISHED'}


class REFVAULT_OT_test_connection(Operator):
    """Legacy compatibility connection test operator"""
    bl_idname = "refvault.test_connection"
    bl_label = "Test Connection"
    bl_options = {'REGISTER'}

    def execute(self, context):
        return bpy.ops.spool.test_connection()

