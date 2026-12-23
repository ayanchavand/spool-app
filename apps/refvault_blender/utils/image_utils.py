import bpy
import os
import math
from mathutils import Vector, Euler


def get_image_aspect_ratio(image: bpy.types.Image) -> float:
    if image and image.size[1] > 0:
        return image.size[0] / float(image.size[1])
    return 1.0


def setup_video_image_user(image_user, img):
    """Configures ImageUser for video/loop playback with auto-refresh and cyclic looping."""
    if not image_user:
        return
    try:
        image_user.use_auto_refresh = True
        if hasattr(image_user, "use_cyclic"):
            image_user.use_cyclic = True
        frame_dur = getattr(img, "frame_duration", 0)
        if frame_dur and frame_dur > 0:
            image_user.frame_duration = frame_dur
        else:
            image_user.frame_duration = 100000
        image_user.frame_start = 1
    except Exception:
        pass


def import_as_empty_image(filepath: str, name: str = "Spool_RefImage", scale: float = 2.0) -> bpy.types.Object:
    """
    Imports image as a direct Blender Reference Image (Empty Image object).
    This is a direct, unshaded reference overlay in 3D Viewport without geometry/material shader nodes.
    """
    img = bpy.data.images.load(filepath, check_existing=True)
    
    empty_obj = bpy.data.objects.new(name=name, object_data=None)
    empty_obj.empty_display_type = 'IMAGE'
    empty_obj.data = img
    empty_obj.use_empty_image_alpha = True
    empty_obj.empty_image_side = 'DOUBLE_SIDED'
    empty_obj.empty_image_offset = (-0.5, -0.5)  # Center pivot
    empty_obj.empty_display_size = scale

    ext = os.path.splitext(filepath)[1].lower()
    is_video = ext in (".mp4", ".mkv", ".mov", ".avi", ".webm")
    if is_video and hasattr(empty_obj, "image_user") and empty_obj.image_user:
        setup_video_image_user(empty_obj.image_user, img)

    empty_obj.scale = (1.0, 1.0, 1.0)
    
    # Safe collection linking
    scene = bpy.context.scene if (bpy.context and bpy.context.scene) else (bpy.data.scenes[0] if bpy.data.scenes else None)
    collection = scene.collection if scene else (bpy.context.collection if bpy.context else None)
    if not collection and bpy.data.collections:
        collection = bpy.data.collections[0]

    if collection:
        collection.objects.link(empty_obj)
    
    if bpy.context and bpy.context.view_layer:
        try:
            bpy.ops.object.select_all(action='DESELECT')
            empty_obj.select_set(True)
            bpy.context.view_layer.objects.active = empty_obj
        except Exception:
            pass
    
    # Align rotation to active 3D Viewport view if available
    aligned_view = False
    if bpy.context and bpy.context.screen:
        for area in bpy.context.screen.areas:
            if area.type == 'VIEW_3D':
                rv3d = getattr(area.spaces.active, "region_3d", None)
                if rv3d:
                    empty_obj.rotation_euler = rv3d.view_rotation.to_euler()
                    aligned_view = True
                area.tag_redraw()
                break
    if not aligned_view:
        empty_obj.rotation_euler = (math.radians(90.0), 0.0, 0.0)
            
    return empty_obj


def import_as_plane(filepath: str, name: str = "Spool_Plane", scale: float = 2.0) -> bpy.types.Object:
    """Imports image or video file as a textured 3D Plane object matching aspect ratio."""
    img = bpy.data.images.load(filepath, check_existing=True)
    
    ext = os.path.splitext(filepath)[1].lower()
    is_video = ext in (".mp4", ".mkv", ".mov", ".avi", ".webm")
    
    aspect = get_image_aspect_ratio(img)
    if aspect >= 1.0:
        width = scale
        height = scale / aspect
    else:
        height = scale
        width = scale * aspect
    
    mesh = bpy.data.meshes.new(name=f"{name}_Mesh")
    
    half_w = width / 2.0
    half_h = height / 2.0
    verts = [
        Vector((-half_w, -half_h, 0.0)),
        Vector((half_w, -half_h, 0.0)),
        Vector((half_w, half_h, 0.0)),
        Vector((-half_w, half_h, 0.0)),
    ]
    faces = [(0, 1, 2, 3)]
    
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    
    if not mesh.uv_layers:
        uv_layer = mesh.uv_layers.new(name="UVMap")
    else:
        uv_layer = mesh.uv_layers.active
        
    uv_data = [Vector((0, 0)), Vector((1, 0)), Vector((1, 1)), Vector((0, 1))]
    for i, loop in enumerate(mesh.loops):
        uv_layer.data[loop.index].uv = uv_data[i % 4]
        
    obj = bpy.data.objects.new(name=name, object_data=mesh)
    
    scene = bpy.context.scene if (bpy.context and bpy.context.scene) else (bpy.data.scenes[0] if bpy.data.scenes else None)
    collection = scene.collection if scene else (bpy.context.collection if bpy.context else None)
    if not collection and bpy.data.collections:
        collection = bpy.data.collections[0]
        
    if collection:
        collection.objects.link(obj)
    
    if bpy.context and bpy.context.view_layer:
        try:
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
        except Exception:
            pass

    # Align rotation to active 3D Viewport view if available
    aligned_view = False
    if bpy.context and bpy.context.screen:
        for area in bpy.context.screen.areas:
            if area.type == 'VIEW_3D':
                rv3d = getattr(area.spaces.active, "region_3d", None)
                if rv3d:
                    obj.rotation_euler = rv3d.view_rotation.to_euler()
                    aligned_view = True
                area.tag_redraw()
                break
    if not aligned_view:
        obj.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    
    mat = bpy.data.materials.new(name=f"{name}_Mat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    
    output_node = nodes.new(type="ShaderNodeOutputMaterial")
    output_node.location = (400, 0)
    
    bsdf_node = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf_node.location = (100, 0)
    
    tex_node = nodes.new(type="ShaderNodeTexImage")
    tex_node.location = (-200, 0)
    tex_node.image = img
    
    if is_video and hasattr(tex_node, "image_user") and tex_node.image_user:
        setup_video_image_user(tex_node.image_user, img)
        
    links.new(tex_node.outputs["Color"], bsdf_node.inputs["Base Color"])
    links.new(bsdf_node.outputs["BSDF"], output_node.inputs["Surface"])
    
    obj.data.materials.append(mat)
    return obj


def open_in_image_editor(filepath: str, name: str = "Spool_Image") -> bool:
    """
    Loads image into Blender and displays it in an Image Editor section.
    If an Image Editor area already exists in the current workspace, updates it.
    If none exists, automatically splits the 3D Viewport vertically to create a new
    dedicated Image Editor panel section in the current workspace and displays the image.
    """
    context = bpy.context
    img = bpy.data.images.load(filepath, check_existing=True)
    img.name = name
    
    if not context or not hasattr(context, "screen") or not context.screen:
        return True

    ext = os.path.splitext(filepath)[1].lower()
    is_video = ext in (".mp4", ".mkv", ".mov", ".avi", ".webm")

    # 1. Look for existing IMAGE_EDITOR area in current screen/workspace
    for area in context.screen.areas:
        if area.type == 'IMAGE_EDITOR':
            if area.spaces.active:
                area.spaces.active.image = img
                if is_video and hasattr(area.spaces.active, "image_user") and area.spaces.active.image_user:
                    setup_video_image_user(area.spaces.active.image_user, img)
                area.tag_redraw()
                return True

    # 2. No Image Editor found: automatically split the largest VIEW_3D area
    target_area = None
    max_area_size = 0
    for area in context.screen.areas:
        if area.type == 'VIEW_3D':
            size = area.width * area.height
            if size > max_area_size:
                max_area_size = size
                target_area = area

    if not target_area and context.screen.areas:
        target_area = context.screen.areas[0]

    if target_area:
        existing_areas = set(context.screen.areas)
        try:
            # Use context.temp_override (Blender 3.2+ / 4.x / 5.x)
            if hasattr(context, "temp_override"):
                with context.temp_override(area=target_area):
                    bpy.ops.screen.area_split(direction='VERTICAL', factor=0.35)
            else:
                override = context.copy()
                override['area'] = target_area
                bpy.ops.screen.area_split(override, direction='VERTICAL', factor=0.35)

            # Find the newly created area from the split
            for area in context.screen.areas:
                if area not in existing_areas:
                    area.type = 'IMAGE_EDITOR'
                    if area.spaces.active:
                        area.spaces.active.image = img
                        if is_video and hasattr(area.spaces.active, "image_user") and area.spaces.active.image_user:
                            setup_video_image_user(area.spaces.active.image_user, img)
                    area.tag_redraw()
                    return True
        except Exception as e:
            print(f"[Spool] Workspace area split error: {e}")

    return True

