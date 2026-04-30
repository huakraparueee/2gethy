//! Windows Graphics Capture (WGC) — periodic still frames without WebView `getDisplayMedia`.

use std::io::Cursor;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use image::DynamicImage;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_QUIT};
use wgc::{
    capabilities::{is_min_update_interval_configurable, is_wgc_supported},
    new_item_with_picker, Wgc, WgcError, WgcSettings,
};

/// Owner window handle (e.g. from `WebviewWindow::hwnd().0 as isize`) — passed as `isize` to avoid
/// version mismatches between Tauri's `windows` crate and `wgc`'s.
pub fn capture_thread_main(
    app: AppHandle,
    owner_hwnd_bits: isize,
    stop: Arc<AtomicBool>,
    tid_tx: std::sync::mpsc::Sender<u32>,
    interval: Duration,
) {
    let owner = HWND(owner_hwnd_bits as *mut std::ffi::c_void);

    let tid = unsafe { GetCurrentThreadId() };
    let _ = tid_tx.send(tid);

    let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    // Only S_OK (0): S_FALSE means COM was already initialized on this thread — do not CoUninitialize twice.
    let should_uninitialize = hr.is_ok() && hr.0 == 0;

    let outcome = run_capture(&app, owner, &stop, interval);

    if should_uninitialize {
        unsafe {
            CoUninitialize();
        }
    }

    if let Err(msg) = outcome {
        let _ = app.emit("wgc-error", serde_json::json!({ "message": msg }));
    }
}

fn run_capture(
    app: &AppHandle,
    owner: HWND,
    stop: &Arc<AtomicBool>,
    interval: Duration,
) -> Result<(), String> {
    if !is_wgc_supported().map_err(|e| e.to_string())? {
        return Err("this system does not support Windows Graphics Capture".into());
    }

    let item = new_item_with_picker(Some(owner)).map_err(|e| match e {
        WgcError::NoItemSelected => "window or display selection was cancelled".to_string(),
        WgcError::WindowsError(err) => err.to_string(),
    })?;

    let mut settings = WgcSettings {
        frame_queue_length: 2,
        ..Default::default()
    };
    let os_throttles = is_min_update_interval_configurable().unwrap_or(false);
    if os_throttles {
        settings.min_update_interval = Some(interval);
    }

    let wgc = Wgc::new(item, settings).map_err(|e| e.to_string())?;

    let mut last_emit = Instant::now() - interval - Duration::from_secs(1);

    for frame in wgc {
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let frame = frame.map_err(|e| e.to_string())?;
        if !os_throttles && last_emit.elapsed() < interval {
            continue;
        }
        last_emit = Instant::now();

        let size = frame.size().map_err(|e| e.to_string())?;
        let pixels = frame.read_pixels(None).map_err(|e| e.to_string())?;
        let img = image::ImageBuffer::<image::Rgba<u8>, Vec<u8>>::from_raw(size.width, size.height, pixels)
            .ok_or_else(|| "buffer size does not match image dimensions".to_string())?;

        let mut png_bytes = Vec::new();
        DynamicImage::ImageRgba8(img)
            .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .map_err(|e| e.to_string())?;

        let data_url = format!("data:image/png;base64,{}", B64.encode(png_bytes));
        let _ = app.emit(
            "wgc-frame",
            serde_json::json!({
                "data_url": data_url,
            }),
        );
    }

    Ok(())
}

pub fn post_quit_to_thread(thread_id: u32) {
    unsafe {
        let _ = PostThreadMessageW(thread_id, WM_QUIT, windows::Win32::Foundation::WPARAM(0), windows::Win32::Foundation::LPARAM(0));
    }
}
