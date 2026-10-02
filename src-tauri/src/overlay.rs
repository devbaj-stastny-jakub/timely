//! Timer HUD: a small pill flashing "Timer started" / "Timer stopped" over everything, full-screen
//! apps included, when the timer is toggled with the global shortcut.
//!
//! It is a transparent, click-through webview (`overlay.html`, see src/overlay) turned into a
//! non-activating `NSPanel`: only panels can join another app's full-screen Space, and a
//! non-activating one shows without taking focus from whatever the user is doing. The webview
//! plays the animation and calls `timer_overlay_hide` once it has faded out.

use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, LogicalPosition, Manager, PhysicalPosition, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, utils::config::BackgroundThrottlingPolicy,
};

const LABEL: &str = "overlay";
/// Listened to by the overlay webview, which animates the pill in and back out.
const SHOW_EVENT: &str = "timer-overlay://show";
/// Room for the pill and its shadow; the page centres the pill at the top, leaving the gap below
/// the menu bar (or the top of a full-screen app).
const WIDTH: f64 = 360.0;
const HEIGHT: f64 = 96.0;

/// Id of the latest flash, so a fade-out finishing late cannot hide the flash that replaced it.
#[derive(Default)]
pub struct TimerOverlay(AtomicU64);

#[derive(Clone, Serialize)]
struct Flash {
    id: u64,
    timer: serde_json::Value,
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    app.manage(TimerOverlay::default());
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("overlay.html".into()))
        .title("Timely HUD")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        // Hidden until shown, but it must still get the show event right away.
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .build()?;
    window.set_ignore_cursor_events(true)?;
    #[cfg(target_os = "macos")]
    into_panel(&window)?;
    Ok(())
}

/// Shows the HUD on the screen under the mouse; `timer` is handed to the overlay webview as is.
#[tauri::command]
pub fn timer_overlay_show(
    app: AppHandle,
    state: State<'_, TimerOverlay>,
    timer: serde_json::Value,
) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    let id = state.0.fetch_add(1, Ordering::SeqCst) + 1;
    place_on_active_screen(&app, &window)?;
    window.emit_to(LABEL, SHOW_EVENT, Flash { id, timer })?;
    let shown = window.clone();
    // AppKit must be driven from the main thread; commands may run elsewhere.
    app.run_on_main_thread(move || order_front(&shown))
}

/// Hides the HUD once flash `id` has faded out, unless a newer one is showing.
#[tauri::command]
pub fn timer_overlay_hide(
    window: WebviewWindow,
    state: State<'_, TimerOverlay>,
    id: u64,
) -> tauri::Result<()> {
    if state.0.load(Ordering::SeqCst) != id {
        return Ok(());
    }
    window.hide()
}

/// Top centre of the monitor the cursor is on, right below its menu bar.
fn place_on_active_screen(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let cursor = app
        .cursor_position()
        .unwrap_or(PhysicalPosition::new(0.0, 0.0));
    let Some(monitor) = app
        .monitor_from_point(cursor.x, cursor.y)?
        .or(app.primary_monitor()?)
    else {
        return Ok(());
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let area_position = area.position.to_logical::<f64>(scale);
    let area_width = f64::from(area.size.width) / scale;
    window.set_position(LogicalPosition::new(
        area_position.x + (area_width - WIDTH) / 2.0,
        area_position.y,
    ))
}

/// Brings the panel up without making it key, so the frontmost app keeps its focus.
fn order_front(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    if let Ok(ns_window) = window.ns_window() {
        // SAFETY: a live NSWindow owned by Tauri, used on the main thread.
        unsafe { &*ns_window.cast::<objc2_app_kit::NSWindow>() }.orderFrontRegardless();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = window.show();
}

#[cfg(target_os = "macos")]
fn into_panel(window: &WebviewWindow) -> tauri::Result<()> {
    use objc2::{ClassType, runtime::AnyObject};
    use objc2_app_kit::{
        NSPanel, NSScreenSaverWindowLevel, NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask,
    };

    // SAFETY: a live NSWindow owned by Tauri; `setup` runs on the main thread.
    let ns_window = unsafe { &*window.ns_window()?.cast::<NSWindow>() };
    // Re-class Tao's NSWindow subclass as a plain NSPanel (what tauri-nspanel does too). NSPanel adds
    // no instance variables, so the object stays valid; Tao's own overrides only matter for windows
    // that take focus, which this one never does.
    unsafe { AnyObject::set_class(ns_window, NSPanel::class()) };
    ns_window.setStyleMask(ns_window.styleMask() | NSWindowStyleMask::NonactivatingPanel);
    // Panels hide whenever their app is not frontmost by default; this one is for exactly that.
    ns_window.setHidesOnDeactivate(false);
    ns_window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    // Above full-screen apps, the menu bar and the Dock.
    ns_window.setLevel(NSScreenSaverWindowLevel);
    Ok(())
}
