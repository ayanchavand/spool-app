use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

#[allow(dead_code)]
struct AppState {
    server_process: Arc<Mutex<Option<Child>>>,
    always_on_top: AtomicBool,
    click_through: AtomicBool,
}

/// Global shortcut that leaves click-through mode. It must be global because a
/// click-through window ignores the mouse, so the UI can no longer be clicked.
const CLICK_THROUGH_SHORTCUT: &str = "CommandOrControl+Alt+Shift+C";
const CLICK_THROUGH_SHORTCUT_LABEL: &str = "Ctrl+Alt+Shift+C";

/// Checks if port 4320 is currently listening on localhost.
fn is_server_listening() -> bool {
    TcpStream::connect("127.0.0.1:4320").is_ok()
}

fn find_server_executable() -> Option<PathBuf> {
    let binary_name = if cfg!(windows) { "server.exe" } else { "server" };

    // 1. Current executable directory (production bundle & installers)
    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(exe_dir) = current_exe.parent() {
            let candidates = [
                exe_dir.join(binary_name),
                exe_dir.join("bin").join(binary_name),
                exe_dir.join("resources").join("bin").join(binary_name),
                exe_dir.join("resources").join(binary_name),
                exe_dir.join("_up_").join("resources").join("bin").join(binary_name),
                exe_dir.join("_up_").join("resources").join(binary_name),
                exe_dir.join("..").join("resources").join("bin").join(binary_name),
                exe_dir.join("..").join("resources").join(binary_name),
                // macOS bundle
                exe_dir.join("..").join("Resources").join("bin").join(binary_name),
                exe_dir.join("..").join("Resources").join(binary_name),
            ];

            for candidate in candidates {
                if candidate.exists() && candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    // 2. Relative to working directory / dev tree
    let dev_candidates = [
        PathBuf::from(format!("./apps/desktop/src-tauri/resources/bin/{}", binary_name)),
        PathBuf::from(format!("./src-tauri/resources/bin/{}", binary_name)),
        PathBuf::from(format!("./resources/bin/{}", binary_name)),
        PathBuf::from(format!("../resources/bin/{}", binary_name)),
        PathBuf::from(format!("./bin/{}", binary_name)),
        PathBuf::from(format!("./{}", binary_name)),
        PathBuf::from(format!("../server/bin/{}", binary_name)),
        PathBuf::from(format!("../../apps/server/bin/{}", binary_name)),
        PathBuf::from(format!("./apps/server/bin/{}", binary_name)),
    ];

    for candidate in dev_candidates {
        if candidate.exists() && candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

/// Spawns the backend Go server process if not already running.
fn start_backend_server() -> Option<Child> {
    if is_server_listening() {
        println!("[Desktop] Go server already responding on port 4320.");
        return None;
    }

    let server_bin = match find_server_executable() {
        Some(path) => path,
        None => {
            println!("[Desktop] Warning: Server binary not found on disk. Assuming external server or dev mode.");
            return None;
        }
    };

    println!("[Desktop] Spawning Go server from: {:?}", server_bin);

    let mut cmd = Command::new(&server_bin);
    cmd.env("PORT", "4320")
        .env("HOST", "127.0.0.1");

    // On Windows, suppress the console window popup for child processes
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    match cmd.spawn() {
        Ok(child) => {
            println!("[Desktop] Go server process spawned successfully.");

            // Wait for server to become responsive (up to 10 seconds)
            for _ in 0..50 {
                if is_server_listening() {
                    println!("[Desktop] Go server is ready and listening on port 4320.");
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
            }

            Some(child)
        }
        Err(err) => {
            eprintln!("[Desktop] Failed to spawn Go server: {}", err);
            None
        }
    }
}

#[tauri::command]
fn toggle_always_on_top(
    window: tauri::Window,
    state: tauri::State<'_, AppState>,
) -> Result<bool, String> {
    let current = state.always_on_top.load(Ordering::Relaxed);
    let new_val = !current;
    window
        .set_always_on_top(new_val)
        .map_err(|e| e.to_string())?;
    state.always_on_top.store(new_val, Ordering::Relaxed);
    Ok(new_val)
}

#[tauri::command]
fn is_always_on_top(state: tauri::State<'_, AppState>) -> bool {
    state.always_on_top.load(Ordering::Relaxed)
}

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    let current = window.is_fullscreen().map_err(|e| e.to_string())?;
    let new_val = !current;
    window.set_fullscreen(new_val).map_err(|e| e.to_string())?;
    Ok(new_val)
}


/// Sets the whole window's opacity (0.3 - 1.0). Windows only for now.
#[tauri::command]
fn set_window_opacity(window: tauri::Window, opacity: f64) -> Result<(), String> {
    let value = opacity.clamp(0.3, 1.0);
    #[cfg(all(windows, target_pointer_width = "64"))]
    {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        win_opacity::apply(hwnd.0 as *mut std::ffi::c_void, value)
    }
    #[cfg(not(all(windows, target_pointer_width = "64")))]
    {
        let _ = (&window, value);
        Err("Window opacity is only supported on 64-bit Windows.".to_string())
    }
}

#[cfg(all(windows, target_pointer_width = "64"))]
mod win_opacity {
    use std::ffi::c_void;

    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_LAYERED: isize = 0x0008_0000;
    const LWA_ALPHA: u32 = 0x2;

    #[link(name = "user32")]
    extern "system" {
        fn GetWindowLongPtrW(hwnd: *mut c_void, index: i32) -> isize;
        fn SetWindowLongPtrW(hwnd: *mut c_void, index: i32, value: isize) -> isize;
        fn SetLayeredWindowAttributes(hwnd: *mut c_void, key: u32, alpha: u8, flags: u32) -> i32;
    }

    pub fn apply(hwnd: *mut c_void, opacity: f64) -> Result<(), String> {
        let alpha = (opacity * 255.0).round().clamp(0.0, 255.0) as u8;
        // SAFETY: `hwnd` is the live top-level handle of this app's own window.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            if style & WS_EX_LAYERED == 0 {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | WS_EX_LAYERED);
            }
            if SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA) == 0 {
                return Err("SetLayeredWindowAttributes failed".to_string());
            }
        }
        Ok(())
    }
}

/// Turns click-through on/off. While on, the window ignores the mouse and a global
/// shortcut is registered that turns it back off (emits `click-through-changed`).
/// Returns the shortcut label so the UI can show it.
#[tauri::command]
fn set_click_through(
    app: tauri::AppHandle,
    window: tauri::Window,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<String, String> {
    let shortcut: Shortcut = CLICK_THROUGH_SHORTCUT
        .parse()
        .map_err(|e| format!("Invalid shortcut: {e}"))?;
    if enabled {
        // Register first: if the shortcut is unavailable the window must stay interactive.
        if !app.global_shortcut().is_registered(shortcut) {
            app.global_shortcut()
                .register(shortcut)
                .map_err(|e| format!("Could not register {CLICK_THROUGH_SHORTCUT_LABEL}: {e}"))?;
        }
        if let Err(e) = window.set_ignore_cursor_events(true) {
            let _ = app.global_shortcut().unregister(shortcut);
            return Err(e.to_string());
        }
    } else {
        window
            .set_ignore_cursor_events(false)
            .map_err(|e| e.to_string())?;
        let _ = app.global_shortcut().unregister(shortcut);
    }
    state.click_through.store(enabled, Ordering::Relaxed);
    Ok(CLICK_THROUGH_SHORTCUT_LABEL.to_string())
}

#[tauri::command]
fn is_click_through(state: tauri::State<'_, AppState>) -> bool {
    state.click_through.load(Ordering::Relaxed)
}

/// Opens the native save dialog (in Rust, so the webview never chooses the path) and
/// writes the PNG bytes in the request body to the file the user picked.
/// Header `name`: suggested file name only. Resolves the saved path, or null if cancelled.
#[tauri::command]
async fn export_png(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        _ => return Err("Expected a raw byte body".to_string()),
    };
    let suggested: String = request
        .headers()
        .get("name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("board.png")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .collect();
    let suggested = if suggested.is_empty() { "board.png".to_string() } else { suggested };

    let picked = app
        .dialog()
        .file()
        .set_title("Export board image")
        .set_file_name(suggested)
        .add_filter("PNG image", &["png"])
        .blocking_save_file();
    let Some(file) = picked else { return Ok(None) };
    let mut path = file.into_path().map_err(|e| e.to_string())?;
    if path.extension().is_none() {
        path.set_extension("png");
    }
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn is_fullscreen(window: tauri::Window) -> Result<bool, String> {
    window.is_fullscreen().map_err(|e| e.to_string())
}

pub fn run() {
    let server_child = start_backend_server();
    let server_process = Arc::new(Mutex::new(server_child));
    let server_process_clone = Arc::clone(&server_process);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    // The only shortcut registered is the click-through escape hatch.
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.set_ignore_cursor_events(false);
                    }
                    if let Ok(shortcut) = CLICK_THROUGH_SHORTCUT.parse::<Shortcut>() {
                        let _ = app.global_shortcut().unregister(shortcut);
                    }
                    app.state::<AppState>().click_through.store(false, Ordering::Relaxed);
                    let _ = app.emit("click-through-changed", false);
                })
                .build(),
        )
        .setup(|app| {
            // Hyprland draws no server-side decorations, so GTK would fall back to its own
            // Adwaita header bar. Drop it there; other desktops keep their native title bar.
            #[cfg(target_os = "linux")]
            if std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some() {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_decorations(false);
                }
            }
            #[cfg(not(target_os = "linux"))]
            let _ = app;
            Ok(())
        })
        .manage(AppState {
            server_process,
            always_on_top: AtomicBool::new(false),
            click_through: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            toggle_always_on_top,
            is_always_on_top,
            get_app_version,
            toggle_fullscreen,
            is_fullscreen,
            set_window_opacity,
            set_click_through,
            is_click_through,
            export_png
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(move |_app_handle, event| match event {
        tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit => {
            println!("[Desktop] Application exiting. Cleaning up Go server process...");
            if let Ok(mut lock) = server_process_clone.lock() {
                if let Some(mut child) = lock.take() {
                    let _ = child.kill();
                    println!("[Desktop] Go server process stopped.");
                }
            }
        }
        _ => {}
    });
}
