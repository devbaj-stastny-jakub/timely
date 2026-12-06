//! Timer HUD: a small pill flashing "Timer started" / "Timer stopped" over everything, full-screen
//! apps included, when the timer is toggled with the global shortcut.
//!
//! It is a transparent, click-through webview (`overlay.html`, see src/overlay) shown in a
//! non-activating `NSPanel`: only panels can join another app's full-screen Space, and a
//! non-activating one shows without taking focus from whatever the user is doing. Tauri can't make
//! a panel, so its (never shown) window hands its content view, webview included, to one made here.
//! The webview plays the animation and calls `timer_overlay_hide` once it has faded out.

use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    utils::config::BackgroundThrottlingPolicy,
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
    window.emit_to(LABEL, SHOW_EVENT, Flash { id, timer })?;
    // AppKit must be driven from the main thread; commands may run elsewhere.
    app.run_on_main_thread(move || show(&window))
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
    let app = window.app_handle().clone();
    app.run_on_main_thread(move || hide(&window))
}

#[cfg(target_os = "macos")]
mod panel {
    use objc2::{MainThreadMarker, MainThreadOnly, rc::Retained};
    use objc2_app_kit::{
        NSBackingStoreType, NSColor, NSEvent, NSPanel, NSScreen, NSScreenSaverWindowLevel, NSView,
        NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask,
    };
    use objc2_foundation::{NSPoint, NSRect, NSSize};
    use tauri::WebviewWindow;

    use super::{HEIGHT, WIDTH};

    /// Moves the window's content view (with the webview in it) into a new non-activating panel.
    ///
    /// A real panel, not Tao's window re-classed as one: `NSPanel` may be bigger than Tao's window
    /// class (it is on macOS 27), and `objc2` aborts on such a re-class.
    pub fn adopt(window: &WebviewWindow) -> tauri::Result<()> {
        let mtm = MainThreadMarker::new().expect("the overlay is set up on the main thread");
        // SAFETY: a live NSWindow owned by Tauri, used on the main thread.
        let ns_window = unsafe { &*window.ns_window()?.cast::<NSWindow>() };
        let Some(content) = ns_window.contentView() else {
            return Ok(());
        };

        let panel = NSPanel::initWithContentRect_styleMask_backing_defer(
            NSPanel::alloc(mtm),
            NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(WIDTH, HEIGHT)),
            NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel,
            NSBackingStoreType::Buffered,
            false,
        );
        panel.setOpaque(false);
        panel.setBackgroundColor(Some(&NSColor::clearColor()));
        panel.setHasShadow(false);
        panel.setIgnoresMouseEvents(true);
        // Panels hide whenever their app is not frontmost by default; this one is for exactly that.
        panel.setHidesOnDeactivate(false);
        panel.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::IgnoresCycle,
        );
        // Above full-screen apps, the menu bar and the Dock.
        panel.setLevel(NSScreenSaverWindowLevel);

        // Detach the view from Tao's window first, so that window doesn't keep pointing at it.
        ns_window.setContentView(Some(&NSView::new(mtm)));
        panel.setContentView(Some(&content));
        // Lives as long as the app. `panel_of` finds it again through the content view.
        std::mem::forget(panel);
        Ok(())
    }

    /// The panel holding the window's webview, once `adopt` has moved it there.
    fn panel_of(window: &WebviewWindow) -> Option<Retained<NSWindow>> {
        // SAFETY: Tao's content view, kept alive by the panel; used on the main thread.
        let view = unsafe { &*window.ns_view().ok()?.cast::<NSView>() };
        view.window()
    }

    /// Top centre of the screen under the mouse, right below its menu bar; up front without
    /// becoming key, so the frontmost app keeps its focus.
    pub fn show(window: &WebviewWindow) {
        let (Some(mtm), Some(panel)) = (MainThreadMarker::new(), panel_of(window)) else {
            return;
        };
        let mouse = NSEvent::mouseLocation();
        let screens = NSScreen::screens(mtm);
        let screen = screens
            .iter()
            .find(|screen| {
                let frame = screen.frame();
                (frame.min().x..=frame.max().x).contains(&mouse.x)
                    && (frame.min().y..=frame.max().y).contains(&mouse.y)
            })
            .or_else(|| NSScreen::mainScreen(mtm));
        if let Some(screen) = screen {
            // AppKit's y axis points up, so the top edge is the visible frame's max y.
            let area = screen.visibleFrame();
            panel.setFrameTopLeftPoint(NSPoint::new(
                area.min().x + (area.size.width - WIDTH) / 2.0,
                area.max().y,
            ));
        }
        panel.orderFrontRegardless();
    }

    pub fn hide(window: &WebviewWindow) {
        if let Some(panel) = panel_of(window) {
            panel.orderOut(None);
        }
    }
}

#[cfg(target_os = "macos")]
use panel::{adopt as into_panel, hide, show};

#[cfg(not(target_os = "macos"))]
fn show(window: &WebviewWindow) {
    let _ = window.show();
}

#[cfg(not(target_os = "macos"))]
fn hide(window: &WebviewWindow) {
    let _ = window.hide();
}
