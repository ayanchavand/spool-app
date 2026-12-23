import json
import bpy

# Which timeline markers Spool added, so the next analyzed video replaces them
# and leaves the user's own markers alone.
_MARKERS_KEY = "spool_timeline_markers"


def set_scene_fps(scene, fps: float):
    """Sets the scene framerate, using Blender's fps / base pair for 23.976, 29.97, ..."""
    whole = max(1, round(fps))
    scene.render.fps = whole
    scene.render.fps_base = 1.0 if abs(whole - fps) < 0.0005 else whole / fps


def _remove_previous_markers(scene):
    try:
        previous = {(name, frame) for name, frame in json.loads(scene.get(_MARKERS_KEY, "[]"))}
    except (TypeError, ValueError):
        previous = set()
    for marker in list(scene.timeline_markers):
        # A marker the user renamed or moved is theirs now.
        if (marker.name, marker.frame) in previous:
            scene.timeline_markers.remove(marker)


def apply_analysis(scene, analysis: dict, sync_fps: bool = True, frame_start: int = 1):
    """
    Lines the scene up with a video from Spool's Video Analyzer. The video already runs at
    the analysis framerate, one picture per scene frame, so clip frame n is at frame_start + n.
    """
    if not scene or not analysis or not analysis.get("analyzed"):
        return
    fps = float(analysis.get("fps") or 0)
    if sync_fps and fps > 0:
        set_scene_fps(scene, fps)

    _remove_previous_markers(scene)
    added = []
    for mark in analysis.get("markers") or []:
        marker = scene.timeline_markers.new(mark["name"], frame=frame_start + int(mark["frame"]))
        # Read back: Blender may shorten the name.
        added.append([marker.name, marker.frame])
    scene[_MARKERS_KEY] = json.dumps(added)
    print(f"[Spool Bridge] 🎯 Analysis applied: {fps:g} fps, {len(added)} marker(s)")
