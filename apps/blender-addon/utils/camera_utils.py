import bpy
import os
from .image_utils import setup_video_image_user


def attach_as_camera_background(filepath: str, opacity: float = 0.6) -> bpy.types.Object:
    """Attaches image or video file as a camera background reference to active scene camera."""
    context = bpy.context
    scene = context.scene
    
    # Ensure active camera exists
    camera_obj = scene.camera if scene else None
    if not camera_obj or camera_obj.type != 'CAMERA':
        cam_data = bpy.data.cameras.new(name="Spool_Camera")
        camera_obj = bpy.data.objects.new(name="Spool_Camera", object_data=cam_data)
        
        # Safe collection linking
        collection = scene.collection if scene else (context.collection if context else None)
        if not collection and bpy.data.collections:
            collection = bpy.data.collections[0]
        if collection:
            collection.objects.link(camera_obj)
        if scene:
            scene.camera = camera_obj

    cam_data = camera_obj.data
    cam_data.show_background_images = True
    
    # Load media
    img = bpy.data.images.load(filepath, check_existing=True)
    
    # Add new background image slot
    bg = cam_data.background_images.new()
    bg.image = img
    bg.alpha = opacity
    bg.display_depth = 'BACK'
    
    # If video file, enable frame auto refresh & cyclic looping
    ext = os.path.splitext(filepath)[1].lower()
    if ext in (".mp4", ".mkv", ".mov", ".avi", ".webm"):
        if hasattr(bg, "image_user") and bg.image_user:
            setup_video_image_user(bg.image_user, img)
        
    return camera_obj

