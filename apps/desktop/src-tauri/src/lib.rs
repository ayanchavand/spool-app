use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[allow(dead_code)]
struct AppState {
    server_process: Arc<Mutex<Option<Child>>>,
    always_on_top: AtomicBool,
}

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
        .manage(AppState {
            server_process,
            always_on_top: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            toggle_always_on_top,
            is_always_on_top,
            get_app_version,
            toggle_fullscreen,
            is_fullscreen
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
