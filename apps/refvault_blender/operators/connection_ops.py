import bpy
from bpy.types import Operator
from ..api_client import ReferenceVaultAPIClient
from ..preferences import get_preferences


class REFVAULT_OT_test_connection(Operator):
    """Test connection to the Reference Vault server"""
    bl_idname = "refvault.test_connection"
    bl_label = "Test Connection"
    bl_description = "Check if Reference Vault server is reachable at configured URL"
    bl_options = {'REGISTER'}

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4310"
        
        client = ReferenceVaultAPIClient(server_url)
        success, message = client.test_connection()
        
        if success:
            self.report({'INFO'}, f"Connected: {message}")
            context.scene.refvault_status = f"Connected ({server_url})"
        else:
            self.report({'ERROR'}, f"Failed: {message}")
            context.scene.refvault_status = "Disconnected"
            
        return {'FINISHED'}
