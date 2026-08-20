import bpy
import gpu
from gpu_extras.batch import batch_for_shader
import os


class ViewportPreviewOverlay:
    _handler = None
    _image_gpu_texture = None
    _current_filepath = None
    _is_active = False
    _preview_size = 300  # Size in pixels in the viewport

    @classmethod
    def get_shader(cls):
        try:
            return gpu.shader.from_builtin('IMAGE')
        except Exception:
            try:
                return gpu.shader.from_builtin('2D_IMAGE')
            except Exception:
                return None

    @classmethod
    def get_flat_shader(cls):
        try:
            return gpu.shader.from_builtin('UNIFORM_COLOR')
        except Exception:
            try:
                return gpu.shader.from_builtin('2D_UNIFORM_COLOR')
            except Exception:
                return None

    @classmethod
    def set_hover_preview(cls, filepath: str):
        if not filepath or not os.path.exists(filepath):
            cls.clear_preview()
            return

        if cls._current_filepath == filepath and cls._image_gpu_texture is not None:
            cls._is_active = True
            return

        try:
            img = bpy.data.images.load(filepath, check_existing=True)
            if img:
                cls._image_gpu_texture = gpu.texture.from_image(img)
                cls._current_filepath = filepath
                cls._is_active = True
                # Redraw view3d
                for window in bpy.context.window_manager.windows:
                    for area in window.screen.areas:
                        if area.type == 'VIEW_3D':
                            area.tag_redraw()
        except Exception as e:
            print(f"[RefVault] Viewport GPU texture load error: {e}")
            cls.clear_preview()

    @classmethod
    def clear_preview(cls):
        cls._is_active = False
        cls._image_gpu_texture = None
        cls._current_filepath = None
        for window in bpy.context.window_manager.windows:
            for area in window.screen.areas:
                if area.type == 'VIEW_3D':
                    area.tag_redraw()

    @classmethod
    def draw_callback(cls):
        if not cls._is_active or cls._image_gpu_texture is None:
            return

        context = bpy.context
        region = context.region
        if not region:
            return

        # Calculate position in top-right corner of 3D Viewport
        margin = 20
        width = cls._preview_size
        height = cls._preview_size

        # Fit aspect ratio if texture info exists
        tex_w = cls._image_gpu_texture.width
        tex_h = cls._image_gpu_texture.height
        if tex_w > 0 and tex_h > 0:
            aspect = tex_w / float(tex_h)
            if aspect >= 1.0:
                width = cls._preview_size
                height = int(cls._preview_size / aspect)
            else:
                height = cls._preview_size
                width = int(cls._preview_size * aspect)

        x2 = region.width - margin
        x1 = x2 - width
        y2 = region.height - margin
        y1 = y2 - height

        # 1. Draw Background Box / Border
        flat_shader = cls.get_flat_shader()
        if flat_shader:
            bg_margin = 6
            bg_x1 = x1 - bg_margin
            bg_y1 = y1 - bg_margin
            bg_x2 = x2 + bg_margin
            bg_y2 = y2 + bg_margin

            vertices_bg = [
                (bg_x1, bg_y1), (bg_x2, bg_y1),
                (bg_x2, bg_y2), (bg_x1, bg_y2)
            ]
            batch_bg = batch_for_shader(flat_shader, 'TRI_FAN', {"pos": vertices_bg})
            flat_shader.bind()
            flat_shader.uniform_float("color", (0.1, 0.1, 0.12, 0.85))
            gpu.state.blend_set('ALPHA')
            batch_bg.draw(flat_shader)

        # 2. Draw Image Texture Quad
        img_shader = cls.get_shader()
        if img_shader:
            vertices_img = [(x1, y1), (x2, y1), (x2, y2), (x1, y2)]
            tex_coords = [(0, 0), (1, 0), (1, 1), (0, 1)]
            
            batch_img = batch_for_shader(
                img_shader,
                'TRI_FAN',
                {"pos": vertices_img, "texCoord": tex_coords}
            )
            img_shader.bind()
            img_shader.uniform_sampler("image", cls._image_gpu_texture)
            gpu.state.blend_set('ALPHA')
            batch_img.draw(img_shader)

    @classmethod
    def register_draw_handler(cls):
        if cls._handler is None:
            cls._handler = bpy.types.SpaceView3D.draw_handler_add(
                cls.draw_callback, (), 'WINDOW', 'POST_PIXEL'
            )

    @classmethod
    def unregister_draw_handler(cls):
        if cls._handler is not None:
            bpy.types.SpaceView3D.draw_handler_remove(cls._handler, 'WINDOW')
            cls._handler = None
        cls.clear_preview()
