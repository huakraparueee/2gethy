// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/

mod processing;

#[cfg(windows)]
mod capture_win;

use base64::Engine;

use processing::{GeminiAnalyzer, TitleDescription, VisionFrameAnalyzer};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WgcStartResponse {
    pub capture_interval_secs: u64,
}

#[cfg(windows)]
use std::sync::{atomic::AtomicBool, Arc, Mutex};
#[cfg(windows)]
use std::time::Duration;

#[cfg(windows)]
use tauri::{AppHandle, Manager};

/// Seconds between emitted WGC frames (`WGC_CAPTURE_INTERVAL_SECS` in `.env`, default 30, clamped 1–86400).
#[cfg(windows)]
fn wgc_capture_interval_secs_from_env() -> Result<u64, String> {
    const VAR: &str = "WGC_CAPTURE_INTERVAL_SECS";
    const DEFAULT: u64 = 30;
    const MIN: u64 = 1;
    const MAX: u64 = 86400;
    let secs = match std::env::var(VAR) {
        Ok(s) => {
            let t = s.trim();
            if t.is_empty() {
                DEFAULT
            } else {
                t.parse::<u64>().map_err(|_| {
                    format!("{VAR} must be a whole number of seconds, got {s:?}")
                })?
            }
        }
        Err(_) => DEFAULT,
    };
    Ok(secs.clamp(MIN, MAX))
}


#[cfg(windows)]
struct RunningCapture {
    stop: Arc<AtomicBool>,
    thread_id: u32,
    handle: std::thread::JoinHandle<()>,
}

pub struct CaptureManager {
    #[cfg(windows)]
    running: Mutex<Option<RunningCapture>>,
}

impl Default for CaptureManager {
    fn default() -> Self {
        Self {
            #[cfg(windows)]
            running: Mutex::new(None),
        }
    }
}

#[cfg(windows)]
impl CaptureManager {
    fn start(&self, app: AppHandle) -> Result<WgcStartResponse, String> {
        let mut guard = self
            .running
            .lock()
            .map_err(|_| "failed to lock capture state".to_string())?;
        if let Some(r) = guard.as_ref() {
            if !r.handle.is_finished() {
                return Err("capture is already running".into());
            }
        }
        *guard = None;

        let hwnd = app
            .get_webview_window("main")
            .ok_or_else(|| "webview window 'main' not found".to_string())?
            .hwnd()
            .map_err(|e| e.to_string())?;
        let hwnd_bits = hwnd.0 as isize;

        let capture_interval_secs = wgc_capture_interval_secs_from_env()?;
        let interval = Duration::from_secs(capture_interval_secs);
        log::info!(
            "WGC capture starting: interval {}s (from WGC_CAPTURE_INTERVAL_SECS or default)",
            capture_interval_secs
        );

        let (tid_tx, tid_rx) = std::sync::mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let stop_thread = stop.clone();
        let app_thread = app.clone();

        let handle = std::thread::spawn(move || {
            capture_win::capture_thread_main(app_thread, hwnd_bits, stop_thread, tid_tx, interval);
        });

        let thread_id = tid_rx
            .recv()
            .map_err(|_| "failed to start capture thread".to_string())?;

        *guard = Some(RunningCapture {
            stop,
            thread_id,
            handle,
        });
        Ok(WgcStartResponse {
            capture_interval_secs,
        })
    }

    fn stop(&self) -> Result<(), String> {
        let mut guard = self
            .running
            .lock()
            .map_err(|_| "failed to lock capture state".to_string())?;
        let Some(running) = guard.take() else {
            return Ok(());
        };
        running.stop.store(true, std::sync::atomic::Ordering::SeqCst);
        capture_win::post_quit_to_thread(running.thread_id);
        let _ = running.handle.join();
        Ok(())
    }
}

#[cfg(windows)]
#[tauri::command]
fn wgc_start_capture(
    app: AppHandle,
    manager: tauri::State<'_, CaptureManager>,
) -> Result<WgcStartResponse, String> {
    manager.start(app)
}

/// Current capture interval from env (same rules as when starting WGC).
#[cfg(windows)]
#[tauri::command]
fn wgc_capture_interval_secs() -> Result<u64, String> {
    wgc_capture_interval_secs_from_env()
}

#[cfg(not(windows))]
#[tauri::command]
fn wgc_capture_interval_secs() -> Result<u64, String> {
    Ok(30)
}

#[cfg(windows)]
#[tauri::command]
fn wgc_stop_capture(manager: tauri::State<'_, CaptureManager>) -> Result<(), String> {
    manager.stop()
}

#[cfg(not(windows))]
#[tauri::command]
fn wgc_start_capture() -> Result<WgcStartResponse, String> {
    Err("WGC capture is only supported on Windows".into())
}

#[cfg(not(windows))]
#[tauri::command]
fn wgc_stop_capture() -> Result<(), String> {
    Ok(())
}

/// Separate from capture: accepts PNG as base64 (with or without `data:image/png;base64,`) and calls Gemini Vision + JSON schema.
/// JS passes `{ imageBase64: string }` — no wrapper struct to satisfy Tauri v2 parameter naming.
#[tauri::command]
fn analyze_capture_frame(image_base64: String) -> Result<TitleDescription, String> {
    log::debug!(
        "analyze_capture_frame: incoming base64/data-url length {} chars",
        image_base64.len()
    );
    let raw = decode_png_base64_payload(&image_base64)?;
    log::debug!("analyze_capture_frame: decoded PNG {} bytes", raw.len());
    let analyzer = GeminiAnalyzer::from_env()?;
    let out = analyzer.analyze_png(&raw);
    match &out {
        Ok(td) => log::info!("analyze_capture_frame: OK — {}", td.title),
        Err(e) => log::error!("analyze_capture_frame: {e}"),
    }
    out
}

fn decode_png_base64_payload(input: &str) -> Result<Vec<u8>, String> {
    let trimmed = input.trim();
    let b64_part = trimmed
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(trimmed);
    base64::engine::general_purpose::STANDARD
        .decode(b64_part.trim())
        .map_err(|e| format!("invalid base64: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Load `.env` from the working directory (usually project root for `tauri dev`) — missing file is OK.
    let _ = dotenvy::dotenv();

    // Logs to stderr (terminal running `npx tauri dev`) — set `RUST_LOG=info` or `RUST_LOG=tauri_app_lib=debug`.
    let _ = env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn,tauri_app_lib=info"))
        .format_timestamp_millis()
        .try_init();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(CaptureManager::default())
        .invoke_handler(tauri::generate_handler![
            wgc_start_capture,
            wgc_stop_capture,
            wgc_capture_interval_secs,
            analyze_capture_frame
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
