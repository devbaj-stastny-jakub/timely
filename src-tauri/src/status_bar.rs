//! macOS menu bar item: the Timely glyph, plus the running timer's elapsed time next to it.
//!
//! The webview owns the timer (it lives in SQLite behind Drizzle) and reports its start through
//! `status_bar_set_timer`; the clock ticks here, so it keeps counting while the webview is
//! throttled in the background. Start / Stop in the menu is sent back as an event.

use std::{
    sync::Mutex,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use tauri::{
    AppHandle, Emitter, Manager, State, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};

const TRAY_ID: &str = "status-bar";
/// Listened to by the webview's timer, which starts or stops it.
const TOGGLE_TIMER_EVENT: &str = "status-bar://toggle-timer";

pub struct StatusBar {
    /// Running timer's start, Unix ms; `None` while stopped.
    started_at: Mutex<Option<i64>>,
    toggle: MenuItem<Wry>,
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle-timer", "Start timer", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open Timely", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = PredefinedMenuItem::quit(app, Some("Quit Timely"))?;
    let menu = Menu::with_items(app, &[&toggle, &open, &separator, &quit])?;
    // Managed first: the menu handler and the ticker read it.
    app.manage(StatusBar {
        started_at: Mutex::new(None),
        toggle,
    });

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(tauri::include_image!("icons/tray.png"))
        .icon_as_template(true)
        .tooltip("Timely")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle-timer" => {
                // Stopping opens the entry's editor in the window, so bring it up.
                if app
                    .state::<StatusBar>()
                    .started_at
                    .lock()
                    .unwrap()
                    .is_some()
                {
                    show_main_window(app);
                }
                let _ = app.emit(TOGGLE_TIMER_EVENT, ());
            }
            "open" => show_main_window(app),
            _ => {}
        })
        .build(app)?;

    let app = app.clone();
    thread::spawn(move || {
        loop {
            thread::sleep(Duration::from_secs(1));
            refresh_title(&app);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn status_bar_set_timer(
    app: AppHandle,
    state: State<'_, StatusBar>,
    started_at: Option<i64>,
) -> tauri::Result<()> {
    *state.started_at.lock().unwrap() = started_at;
    state.toggle.set_text(if started_at.is_some() {
        "Stop timer"
    } else {
        "Start timer"
    })?;
    refresh_title(&app);
    Ok(())
}

fn refresh_title(app: &AppHandle) {
    let started_at = *app.state::<StatusBar>().started_at.lock().unwrap();
    let title = started_at.map(|started_at| format_elapsed(now_ms() - started_at));
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_title(title);
    }
}

/// `3_725_000` → `1:02`: hours and minutes, short enough for the menu bar.
fn format_elapsed(ms: i64) -> String {
    let minutes = ms.max(0) / 60_000;
    format!("{}:{:02}", minutes / 60, minutes % 60)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as i64)
}

/// Brings the window back after it was closed (hidden, see `lib.rs`) or minimized.
pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::format_elapsed;

    #[test]
    fn formats_hours_and_minutes() {
        assert_eq!(format_elapsed(0), "0:00");
        assert_eq!(format_elapsed(59_999), "0:00");
        assert_eq!(format_elapsed(3_725_000), "1:02");
        assert_eq!(format_elapsed(-5), "0:00");
    }
}
