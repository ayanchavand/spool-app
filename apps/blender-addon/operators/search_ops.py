import os
import bpy
from bpy.types import Operator
from ..api_client import SpoolAPIClient
from ..preferences import get_preferences
from ..utils.preview_utils import get_preview_collection


class SPOOL_OT_refresh_library(Operator):
    """Fetch/refresh items from Spool server"""
    bl_idname = "spool.refresh_library"
    bl_label = "Refresh Library"
    bl_description = "Fetch latest media files and previews from Spool"
    bl_options = {'REGISTER'}

    def execute(self, context):
        prefs = get_preferences(context)
        server_url = prefs.server_url if prefs else "http://localhost:4320"
        
        client = SpoolAPIClient(server_url)
        scene = context.scene
        
        # Clear existing PropertyCollections
        if hasattr(scene, "spool_items"):
            scene.spool_items.clear()
        if hasattr(scene, "refvault_items"):
            scene.refvault_items.clear()
        
        pcoll = get_preview_collection()

        # Query media items from server
        ok_media, media_list = client.scan_media()
        count = 0
        
        filter_type = getattr(scene, "spool_media_type_filter", getattr(scene, "refvault_media_type_filter", "ALL"))
        search_query = getattr(scene, "spool_search_query", getattr(scene, "refvault_search_query", "")).lower()
        
        if ok_media and media_list:
            for item in media_list:
                rel_path = item.get("relativePath", "")
                mtype = item.get("type", "image")  # image, gif, video
                tags = item.get("tags", [])
                
                # 1. Apply Media Type Filter
                if filter_type == "IMAGE" and mtype != "image":
                    continue
                elif filter_type == "GIF" and mtype != "gif":
                    continue
                elif filter_type == "VIDEO" and mtype != "video":
                    continue

                # 2. Apply Search Query Filter
                if search_query:
                    matches_title = search_query in rel_path.lower()
                    matches_tags = any(search_query in t.lower() for t in tags)
                    if not matches_title and not matches_tags:
                        continue

                root_p = item.get("rootPath", "") or client.get_active_library_root()
                
                # Add to spool_items collection
                new_item = scene.spool_items.add() if hasattr(scene, "spool_items") else scene.refvault_items.add()
                new_item.relative_path = rel_path
                new_item.root_path = root_p
                new_item.title = os.path.basename(rel_path) or rel_path
                new_item.media_type = mtype
                new_item.tags = ", ".join(tags)

                # 3. Load / Cache Thumbnail Preview for Images & GIFs
                if pcoll and mtype in ("image", "gif"):
                    icon_key = f"thumb_{abs(hash(rel_path))}"
                    if icon_key in pcoll:
                        new_item.icon_id = pcoll[icon_key].icon_id
                    else:
                        ok_dl, local_path = client.download_media_file(rel_path, root_path=root_p)
                        if ok_dl and local_path and os.path.exists(local_path):
                            try:
                                thumb_icon = pcoll.load(icon_key, local_path, 'IMAGE')
                                new_item.icon_id = thumb_icon.icon_id
                                new_item.thumbnail_path = local_path
                            except Exception as err:
                                print(f"[Spool] Thumbnail load warning: {err}")

                count += 1

        self.report({'INFO'}, f"Loaded {count} media item(s) from Spool")
        return {'FINISHED'}


class REFVAULT_OT_refresh_library(Operator):
    """Legacy compatibility library refresh operator"""
    bl_idname = "refvault.refresh_library"
    bl_label = "Refresh Library"
    bl_options = {'REGISTER'}

    def execute(self, context):
        return bpy.ops.spool.refresh_library()

