//! "Download as": saves a Reco document to the Downloads folder as Markdown, Word or PDF.
//!
//! Markdown is the text itself. Word goes through macOS's own `textutil` (HTML → .docx). PDF is
//! printed by the app's WebKit view straight to a file, no print panel: the page's print styles
//! show only the document being exported (the web layer mounts it in `#print-root` first).

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

/// A free path in Downloads: "Name.pdf", then "Name 2.pdf", …
fn target(app: &AppHandle, name: &str, ext: &str) -> Result<PathBuf, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let clean: String = name
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '-' } else { c })
        .collect::<String>()
        .trim()
        .trim_end_matches(&format!(".{ext}"))
        .chars()
        .take(120)
        .collect();
    let base = if clean.is_empty() { "Reco document".to_string() } else { clean };
    let mut p = dir.join(format!("{base}.{ext}"));
    let mut n = 2;
    while p.exists() {
        p = dir.join(format!("{base} {n}.{ext}"));
        n += 1;
    }
    Ok(p)
}

fn wait_for(path: &Path, timeout: Duration) -> bool {
    let start = Instant::now();
    let mut last = 0u64;
    while start.elapsed() < timeout {
        if let Ok(m) = std::fs::metadata(path) {
            let len = m.len();
            // Written and no longer growing.
            if len > 0 && len == last {
                return true;
            }
            last = len;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

#[tauri::command]
pub fn export_markdown(app: AppHandle, name: String, text: String) -> Result<String, String> {
    let p = target(&app, &name, "md")?;
    std::fs::write(&p, text).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn export_docx(app: AppHandle, name: String, html: String) -> Result<String, String> {
    let p = target(&app, &name, "docx")?;
    let tmp = std::env::temp_dir().join(format!("reco-export-{}.html", std::process::id()));
    std::fs::write(&tmp, html).map_err(|e| e.to_string())?;
    let out = std::process::Command::new("/usr/bin/textutil")
        .args(["-convert", "docx", "-inputencoding", "UTF-8", "-output"])
        .arg(&p)
        .arg(&tmp)
        .output()
        .map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&tmp);
    if !out.status.success() {
        return Err(format!("Couldn't make the Word file: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(p.to_string_lossy().into_owned())
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn export_pdf(app: AppHandle, name: String) -> Result<String, String> {
    let p = target(&app, &name, "pdf")?;
    let win = app.get_webview_window("main").ok_or("No window")?;
    let path = p.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    win.with_webview(move |w| {
        let r = unsafe { print_to(w.inner() as *mut _, w.ns_window() as *mut _, &path) };
        let _ = tx.send(r);
    })
    .map_err(|e| e.to_string())?;
    rx.recv_timeout(Duration::from_secs(5)).map_err(|_| "The window didn't respond".to_string())??;
    let watch = p.clone();
    let done = tauri::async_runtime::spawn_blocking(move || wait_for(&watch, Duration::from_secs(30)))
        .await
        .map_err(|e| e.to_string())?;
    if !done {
        return Err("Couldn't make the PDF".into());
    }
    Ok(p.to_string_lossy().into_owned())
}

/// Prints the WKWebView's current page (in print media) to `path`, with no panels.
#[cfg(target_os = "macos")]
unsafe fn print_to(webview: *mut objc2::runtime::AnyObject, window: *mut objc2::runtime::AnyObject, path: &Path) -> Result<(), String> {
    use objc2::runtime::{AnyObject, Bool};
    use objc2::{class, msg_send, sel};
    use objc2_foundation::{NSRect, NSString};

    if webview.is_null() || window.is_null() {
        return Err("No web view".into());
    }
    let shared: *mut AnyObject = msg_send![class!(NSPrintInfo), sharedPrintInfo];
    let info: *mut AnyObject = msg_send![shared, copy];
    let dict: *mut AnyObject = msg_send![info, dictionary];
    let url: *mut AnyObject = msg_send![class!(NSURL), fileURLWithPath: &*NSString::from_str(&path.to_string_lossy())];
    let _: () = msg_send![dict, setObject: &*NSString::from_str("NSPrintSaveJob"), forKey: &*NSString::from_str("NSPrintJobDisposition")];
    let _: () = msg_send![dict, setObject: url, forKey: &*NSString::from_str("NSPrintJobSavingURL")];
    // Fit the width to the page, flow onto as many pages as it needs.
    let _: () = msg_send![info, setHorizontalPagination: 1isize];
    let _: () = msg_send![info, setVerticalPagination: 0isize];
    let _: () = msg_send![info, setVerticallyCentered: Bool::NO];
    let _: () = msg_send![info, setHorizontallyCentered: Bool::NO];
    let _: () = msg_send![info, setTopMargin: 40.0f64];
    let _: () = msg_send![info, setBottomMargin: 40.0f64];
    let _: () = msg_send![info, setLeftMargin: 44.0f64];
    let _: () = msg_send![info, setRightMargin: 44.0f64];

    let op: *mut AnyObject = msg_send![webview, printOperationWithPrintInfo: info];
    if op.is_null() {
        return Err("Printing isn't available".into());
    }
    let _: () = msg_send![op, setShowsPrintPanel: Bool::NO];
    let _: () = msg_send![op, setShowsProgressPanel: Bool::NO];
    // WebKit's print view starts with no size, which prints blank pages.
    let view: *mut AnyObject = msg_send![op, view];
    if !view.is_null() {
        let bounds: NSRect = msg_send![webview, bounds];
        let _: () = msg_send![view, setFrame: bounds];
    }
    let nil: *mut AnyObject = std::ptr::null_mut();
    let _: () = msg_send![op, runOperationModalForWindow: window, delegate: nil, didRunSelector: sel!(self), contextInfo: std::ptr::null_mut::<std::ffi::c_void>()];
    Ok(())
}
