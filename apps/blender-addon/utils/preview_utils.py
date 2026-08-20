import bpy.utils.previews

preview_collections = {}


def init_preview_collection():
    """Initializes the preview collection for thumbnail images."""
    if "main" not in preview_collections:
        pcoll = bpy.utils.previews.new()
        preview_collections["main"] = pcoll
        return pcoll
    return preview_collections["main"]


def remove_preview_collection():
    """Removes all loaded preview collections."""
    for pcoll in preview_collections.values():
        bpy.utils.previews.remove(pcoll)
    preview_collections.clear()


def get_preview_collection():
    """Returns the main preview collection instance."""
    return preview_collections.get("main")
