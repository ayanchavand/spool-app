import bpy
import os
import math
from mathutils import Vector, Euler


def get_image_aspect_ratio(image: bpy.types.Image) -> float:
    if image and image.size[1] > 0:
        return image.size[0] / float(image.size[1])
    return 1.0


def import_as_plane(filepath: str, name: str = "RefVault_Plane", scale: float = 2.0) -> bpy.types.Object:
    """Imports image or video file as a textured 3D Plane object matching aspect ratio."""
    context = bpy.context
    
    # Load image/movie into Blender data
    img = bpy.data.images.load(filepath, check_existing=True)
    
    # Determine video vs static image
    ext = os.path.splitext(filepath)[1].lower()
    is_video = ext in (".mp4", ".mkv", ".mov", ".avi", ".webm")
    
    aspect = get_image_aspect_ratio(img)
    width = scale * aspect
    height = scale
    
    # Create Mesh and Object
    mesh = bpy.data.meshes.new(name=f"{name}_Mesh")
    
    # Vertices for plane centered at origin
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
    
    # Setup UV map
    if not mesh.uv_layers:
        uv_layer = mesh.uv_layers.new(name="UVMap")
    else:
        uv_layer = mesh.uv_layers.active
        
    uv_data = [Vector((0, 0)), Vector((1, 0)), Vector((1, 1)), Vector((0, 1))]
    for i, loop in enumerate(mesh.loops):
        uv_layer.data[loop.index].uv = uv_data[i % 4]
        
    obj = bpy.data.objects.new(name=name, object_data=mesh)
    context.collection.objects.link(obj)
    
    # Select and make active
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    context.view_layer.objects.active = obj
    
    # Create Material
    mat = bpy.data.materials.new(name=f"{name}_Mat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    
    # Clear default nodes
    nodes.clear()
    
    # Create nodes: ShaderNodeTexImage -> ShaderNodeBsdfPrincipled -> ShaderNodeOutputMaterial
    output_node = nodes.new(type="ShaderNodeOutputMaterial")
    output_node.location = (400, 0)
    
    bsdf_node = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf_node.location = (100, 0)
    
    tex_node = nodes.new(type="ShaderNodeTexImage")
    tex_node.location = (-200, 0)
    tex_node.image = img
    
    if is_video:
        tex_node.image_user.use_auto_refresh = True
        tex_node.image_user.frame_duration = 100000  # Default long duration
        tex_node.image_user.frame_start = 1
        
    links.new(tex_node.outputs["Color"], bsdf_node.inputs["Base Color"])
    links.new(bsdf_node.outputs["BSDF"], output_node.inputs["Surface"])
    
    # Assign material to object
    obj.data.materials.append(mat)
    
    return obj


def import_as_empty_image(filepath: str, name: str = "RefVault_EmptyImage") -> bpy.types.Object:
    """Imports image as an Empty object with image display type."""
    context = bpy.context
    img = bpy.data.images.load(filepath, check_existing=True)
    
    empty_obj = bpy.data.objects.new(name=name, object_data=None)
    empty_obj.empty_display_type = 'IMAGE'
    empty_obj.data = img
    empty_obj.use_empty_image_alpha = True
    
    context.collection.objects.link(empty_obj)
    
    bpy.ops.object.select_all(action='DESELECT')
    empty_obj.select_set(True)
    context.view_layer.objects.active = empty_obj
    
    # Align to active 3D Viewport camera view if in 3D View
    for area in context.screen.areas:
        if area.type == 'VIEW_3D':
            rv3d = area.spaces.active.region_3d
            if rv3d:
                empty_obj.rotation_euler = rv3d.view_rotation.to_euler()
            break
            
    return empty_obj


def open_in_image_editor(filepath: str, name: str = "RefVault_Image") -> bool:
    """Loads image into Blender and switches or assigns to an Image Editor area."""
    context = bpy.context
    img = bpy.data.images.load(filepath, check_existing=True)
    img.name = name
    
    # Look for existing IMAGE_EDITOR area
    image_editor_space = None
    for area in context.screen.areas:
        if area.type == 'IMAGE_EDITOR':
            image_editor_space = area.spaces.active
            break
            
    if image_editor_space:
        image_editor_space.image = img
        return True
        
    # If no Image Editor found, switch the active area under cursor or current area to IMAGE_EDITOR
    if context.area:
        context.area.type = 'IMAGE_EDITOR'
        if context.area.spaces.active:
            context.area.spaces.active.image = img
        return True
        
    return False
