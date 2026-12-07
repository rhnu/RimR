mod commands;
mod error;
mod logging;

use tauri::Manager;

/// Starts the desktop application and its configured plugins.
///
/// # Panics
/// Panics if Tauri cannot initialize or run the application event loop.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        use tauri_plugin_window_state::StateFlags;

        builder = builder.plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}));
        // Setup shows the window after configuring its startup background.
        builder = builder.plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
                .build(),
        );
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
        builder = builder.plugin(tauri_plugin_process::init());
    }
    builder
        .plugin(logging::plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            logging::initialize_tracing()?;
            let state = rimr_app::AppState::from_default_config_path();
            if let rimr_app::state::BootstrapStatus::RecoveryRequired { error } = state.bootstrap_status() {
                tracing::error!(error = %error.report(), path = ?error.path, "startup requires recovery");
            }
            app.manage(state);
            show_main_window(app)?;
            Ok(())
        })
        .invoke_handler(commands::handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Sets the startup background before showing the main window.
fn show_main_window(app: &tauri::App) -> tauri::Result<()> {
    let window = app
        .get_webview_window("main")
        .ok_or(tauri::Error::WebviewNotFound)?;

    #[cfg(desktop)]
    if let Err(error) = window.theme().and_then(|theme| {
        // Match the startup HTML and the app's light and dark canvas colors.
        let shade = if theme == tauri::Theme::Dark { 10 } else { 255 };
        window.set_background_color(Some(tauri::window::Color(shade, shade, shade, 255)))
    }) {
        tracing::warn!(?error, "could not set the startup background");
    }

    window.show()?;
    #[cfg(desktop)]
    if let Err(error) = window.set_focus() {
        tracing::warn!(?error, "could not focus the main window");
    }
    Ok(())
}
