import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useCallback, useMemo } from "react";

/**
 * Unified application route descriptors across desktop hash mode and browser history mode.
 */
export type Route =
  | { view: "SELECT_LIBRARY" }
  | { view: "BROWSE_LIBRARY" }
  | { view: "ORGANIZE_MEDIA"; /** Library-relative media path to reveal (select + filter to its folder). */ reveal?: string }
  | { view: "BROWSE_TAGS" }
  | { view: "CLIP_FEED" }
  | { view: "CANVAS"; boardId?: string }
  | { view: "GESTURE_DRAWING"; tag?: string; boardId?: string; mode?: string }
  | { view: "VIEW_VIDEO"; path: string }
  | { view: "ANALYZE_VIDEO"; mediaPath: string; initialTime?: number; backView?: string; framerate?: number }
  | { view: "IMPORT_VIDEO" }
  | { view: "STATS" }
  | { view: "SETTINGS" };

/**
 * Serializes a Route object into its corresponding URL pathname and query string.
 */
export function routeToPath(route: Route): string {
  switch (route.view) {
    case "ORGANIZE_MEDIA":
      return route.reveal ? `/organize?reveal=${encodeURIComponent(route.reveal)}` : "/organize";
    case "BROWSE_TAGS":
      return "/tags";
    case "CLIP_FEED":
      return "/feed";
    case "CANVAS":
      return route.boardId ? `/canvas?board=${encodeURIComponent(route.boardId)}` : "/canvas";
    case "GESTURE_DRAWING": {
      const params = new URLSearchParams();
      if (route.tag) params.set("tag", route.tag);
      if (route.boardId) params.set("board", route.boardId);
      if (route.mode) params.set("mode", route.mode);
      const q = params.toString();
      return q ? `/practice?${q}` : "/practice";
    }
    case "IMPORT_VIDEO":
      return "/import";
    case "STATS":
      return "/stats";
    case "SETTINGS":
      return "/settings";
    case "SELECT_LIBRARY":
      return "/select-library";
    case "VIEW_VIDEO":
      return `/video?path=${encodeURIComponent(route.path)}`;
    case "ANALYZE_VIDEO": {
      const p = new URLSearchParams();
      p.set("media", route.mediaPath);
      if (typeof route.initialTime === "number" && !isNaN(route.initialTime)) {
        p.set("time", route.initialTime.toString());
      }
      if (route.backView) {
        p.set("back", route.backView);
      }
      if (typeof route.framerate === "number" && !isNaN(route.framerate) && route.framerate > 0) {
        p.set("fps", route.framerate.toString());
      }
      return `/analyze?${p.toString()}`;
    }
    case "BROWSE_LIBRARY":
    default:
      return "/";
  }
}

/**
 * Imperative navigation helper supporting both hash router and HTML5 pushState.
 * Dispatches popstate event to ensure non-React listeners synchronize immediately.
 */
export function navigate(route: Route) {
  const path = routeToPath(route);
  if (window.location.hash.startsWith("#")) {
    window.location.hash = `#${path}`;
  } else {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new Event("popstate"));
  }
}

/**
 * React hook returning a typed navigation function for routing within the vault.
 */
export function useVaultNavigate() {
  const navigateFn = useNavigate();
  return useCallback(
    (route: Route) => {
      navigateFn(routeToPath(route));
    },
    [navigateFn]
  );
}

/**
 * React hook resolving current URL path and query parameters into a typed Route object.
 * Automatically gates access to SELECT_LIBRARY when no root folder is selected (unless on SETTINGS).
 */
export function useVaultRoute(hasActiveLibrary: boolean): Route {
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const route = useMemo<Route>(() => {
    const path = location.pathname;
    if (path === "/organize") return { view: "ORGANIZE_MEDIA" };
    if (path === "/tags") return { view: "BROWSE_TAGS" };
    if (path === "/media" || path === "/feed") return { view: "CLIP_FEED" };
    if (path === "/canvas") {
      const boardId = searchParams.get("board") || undefined;
      return { view: "CANVAS", boardId };
    }
    if (path === "/practice" || path === "/gesture") {
      const tag = searchParams.get("tag") || undefined;
      const boardId = searchParams.get("board") || undefined;
      const mode = searchParams.get("mode") || undefined;
      return { view: "GESTURE_DRAWING", tag, boardId, mode };
    }
    if (path === "/analyze") {
      const media = searchParams.get("media");
      const timeStr = searchParams.get("time");
      const backView = searchParams.get("back") || undefined;
      const fpsStr = searchParams.get("fps");
      if (media) {
        const initialTime = timeStr ? parseFloat(timeStr) : 0;
        const parsedFps = fpsStr ? parseFloat(fpsStr) : undefined;
        return {
          view: "ANALYZE_VIDEO",
          mediaPath: media,
          initialTime: isNaN(initialTime) ? 0 : initialTime,
          backView,
          framerate: parsedFps && !isNaN(parsedFps) && parsedFps > 0 ? parsedFps : undefined,
        };
      }
    }
    if (path === "/import") return { view: "IMPORT_VIDEO" };
    if (path === "/stats") return { view: "STATS" };
    if (path === "/settings") return { view: "SETTINGS" };
    if (path === "/select-library") return { view: "SELECT_LIBRARY" };
    if (path === "/video") {
      const videoPath = searchParams.get("path");
      if (videoPath) {
        return { view: "VIEW_VIDEO", path: videoPath };
      }
    }
    return { view: "BROWSE_LIBRARY" };
  }, [location.pathname, searchParams]);

  if (!hasActiveLibrary && route.view !== "SETTINGS") {
    return { view: "SELECT_LIBRARY" };
  }

  return route;
}

export function useHashRouter(hasActiveLibrary: boolean): Route {
  return useVaultRoute(hasActiveLibrary);
}

