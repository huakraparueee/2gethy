// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/

#[cfg(windows)]
mod capture_win;

#[cfg(windows)]
use std::sync::{atomic::AtomicBool, Arc, Mutex};

#[cfg(windows)]
use tauri::{AppHandle, Manager};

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
    fn start(&self, app: AppHandle) -> Result<(), String> {
        let mut guard = self.running.lock().map_err(|_| "ล็อกสถานะล้มเหลว".to_string())?;
        if let Some(r) = guard.as_ref() {
            if !r.handle.is_finished() {
                return Err("กำลังจับภาพอยู่แล้ว".into());
            }
        }
        *guard = None;

        let hwnd = app
            .get_webview_window("main")
            .ok_or_else(|| "ไม่พบหน้าต่าง 'main'".to_string())?
            .hwnd()
            .map_err(|e| e.to_string())?;
        let hwnd_bits = hwnd.0 as isize;

        let (tid_tx, tid_rx) = std::sync::mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let stop_thread = stop.clone();
        let app_thread = app.clone();

        let handle = std::thread::spawn(move || {
            capture_win::capture_thread_main(app_thread, hwnd_bits, stop_thread, tid_tx);
        });

        let thread_id = tid_rx
            .recv()
            .map_err(|_| "ไม่สามารถเริ่มเธรดจับภาพได้".to_string())?;

        *guard = Some(RunningCapture {
            stop,
            thread_id,
            handle,
        });
        Ok(())
    }

    fn stop(&self) -> Result<(), String> {
        let mut guard = self.running.lock().map_err(|_| "ล็อกสถานะล้มเหลว".to_string())?;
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
fn wgc_start_capture(app: AppHandle, manager: tauri::State<'_, CaptureManager>) -> Result<(), String> {
    manager.start(app)
}

#[cfg(windows)]
#[tauri::command]
fn wgc_stop_capture(manager: tauri::State<'_, CaptureManager>) -> Result<(), String> {
    manager.stop()
}

#[cfg(not(windows))]
#[tauri::command]
fn wgc_start_capture() -> Result<(), String> {
    Err("จับภาพด้วย WGC ใช้ได้เฉพาะ Windows".into())
}

#[cfg(not(windows))]
#[tauri::command]
fn wgc_stop_capture() -> Result<(), String> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(CaptureManager::default())
        .invoke_handler(tauri::generate_handler![wgc_start_capture, wgc_stop_capture])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
