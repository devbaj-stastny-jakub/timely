mod db;
mod mcp;
mod overlay;
mod secrets;
mod status_bar;

use tauri::{Manager, RunEvent, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            db::db_query,
            db::db_batch,
            db::db_query_readonly,
            mcp::mcp_connection,
            mcp::mcp_start,
            mcp::mcp_stop,
            mcp::mcp_respond,
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_delete,
            status_bar::status_bar_set_timer,
            overlay::timer_overlay_show,
            overlay::timer_overlay_hide,
        ])
        // Closing the window only hides it: the app keeps running in the menu bar, so the timer,
        // daily sync and nightly push carry on. Quit from the menu bar or with Cmd+Q.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(|app| {
            app.manage(db::open(app.handle())?);
            app.manage(mcp::Mcp::default());
            status_bar::setup(app.handle())?;
            overlay::setup(app.handle())?;
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Clicking the Dock icon brings the hidden window back.
            if let RunEvent::Reopen { .. } = event {
                status_bar::show_main_window(app);
            }
        });
}
