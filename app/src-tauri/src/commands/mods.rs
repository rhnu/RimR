use rimr_app::{
    app_config::default_data_dir,
    dto::{
        ActiveListLoadDto, CatalogSnapshotDto, CleanModsRequest, ConfiguredDirectoryKind,
        CopyWorkshopModToLocalRequest, CopyWorkshopModToLocalResultDto, LoadModChangesRequest,
        LoadModFolderSizeRequest, LoadModPreviewRequest, ModChangesDto, ModCleanupPreviewDto,
        ModCleanupPreviewRequest, ModCleanupResultDto, ModFolderSizeDto, ModPreviewDto,
        ModSourceRequest, OpenConfiguredDirectoryRequest, OpenModSettingsFileRequest,
        OpenSteamWorkshopPageRequest, UnsubscribeWorkshopItemsRequest, ValidateActiveOrderRequest,
        ValidateOrderDto, WorkshopUnsubscribeResultDto,
    },
    state::AppState,
};
use tauri::{Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::error::CommandResult;

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn rebuild_mod_catalog(state: State<'_, AppState>) -> CommandResult<CatalogSnapshotDto> {
    tracing::info!(command = "rebuild_mod_catalog", "command invoked");
    state
        .rebuild_mod_catalog()
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn load_mod_changes(
    state: State<'_, AppState>,
    request: LoadModChangesRequest,
) -> CommandResult<ModChangesDto> {
    state
        .load_mod_changes(request.scan_id)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn load_mod_preview(
    state: State<'_, AppState>,
    request: LoadModPreviewRequest,
) -> CommandResult<ModPreviewDto> {
    tracing::info!(command = "load_mod_preview", source_key = %request.source_key, "command invoked");
    state
        .load_mod_preview(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn load_mod_folder_size(
    state: State<'_, AppState>,
    request: LoadModFolderSizeRequest,
) -> CommandResult<ModFolderSizeDto> {
    tracing::info!(command = "load_mod_folder_size", source_key = %request.source_key, "command invoked");
    state
        .load_mod_folder_size(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn preview_mod_cleanup(
    state: State<'_, AppState>,
    request: ModCleanupPreviewRequest,
) -> CommandResult<ModCleanupPreviewDto> {
    tracing::info!(command = "preview_mod_cleanup", kind = ?request.kind, "command invoked");
    state
        .preview_mod_cleanup(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn clean_mods(
    state: State<'_, AppState>,
    request: CleanModsRequest,
) -> CommandResult<ModCleanupResultDto> {
    tracing::info!(
        command = "clean_mods",
        kind = ?request.kind,
        source_keys = request.source_keys.len(),
        "command invoked"
    );
    state
        .clean_mods(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn load_active_list(state: State<'_, AppState>) -> CommandResult<ActiveListLoadDto> {
    tracing::info!(command = "load_active_list", "command invoked");
    state
        .load_active_list()
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri extracts command arguments by value"
)]
pub fn validate_active_order(
    state: State<'_, AppState>,
    request: ValidateActiveOrderRequest,
) -> CommandResult<ValidateOrderDto> {
    tracing::info!(
        command = "validate_active_order",
        active_mods = request.active_mods.len(),
        "command invoked"
    );
    state
        .validate_active_order(request)
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri extracts command arguments by value"
)]
pub fn open_mod_folder(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: ModSourceRequest,
) -> CommandResult<()> {
    tracing::info!(command = "open_mod_folder", source_key = %request.source_key, "command invoked");
    let mod_path = state.resolve_mod_folder_path(&request.source_key)?;
    if !mod_path.is_dir() {
        return Err(crate::error::CommandError::new(
            crate::error::CommandErrorCode::PathInvalid,
            "mod folder does not exist",
        )
        .with_path(mod_path));
    }
    app.opener()
        .open_path(mod_path.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|error| {
            crate::error::CommandError::new(
                crate::error::CommandErrorCode::Internal,
                error.to_string(),
            )
            .with_path(mod_path.clone())
        })?;
    tracing::info!(path = ?mod_path, "mod folder opened");
    Ok(())
}

#[tauri::command]
#[tracing::instrument(skip_all, fields(source_key = %request.source_key))]
pub async fn list_mod_settings_files(
    state: State<'_, AppState>,
    request: ModSourceRequest,
) -> CommandResult<Vec<String>> {
    let files = state.mod_settings_files(&request.source_key).await?;
    Ok(files
        .iter()
        .filter_map(|path| path.file_name()?.to_str().map(str::to_owned))
        .collect())
}

#[tauri::command]
#[tracing::instrument(skip_all, fields(source_key = %request.source_key))]
pub async fn open_mod_settings_file(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: OpenModSettingsFileRequest,
) -> CommandResult<()> {
    // The game may have removed the file since the menu was opened. Only
    // launch a path discovered in the current Config directory.
    let files = state.mod_settings_files(&request.source_key).await?;
    let Some(path) = files
        .iter()
        .find(|path| path.file_name() == Some(request.file_name.as_ref()))
    else {
        return Ok(());
    };
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|error| {
            rimr_app::AppError::new(
                rimr_app::AppErrorCode::Internal,
                "opening mod settings file failed",
            )
            .with_path(path.clone())
            .with_source(error)
        })?;
    tracing::info!(?path, "mod settings file opened");
    Ok(())
}

#[tauri::command]
#[tracing::instrument(skip_all)]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri extracts command arguments by value"
)]
pub fn open_steam_workshop_page(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: OpenSteamWorkshopPageRequest,
) -> CommandResult<()> {
    tracing::info!(
        command = "open_steam_workshop_page",
        source_key = %request.source_key,
        target = ?request.target,
        "command invoked"
    );
    let url = state.resolve_steam_workshop_url(&request)?;
    app.opener().open_url(&url, None::<&str>).map_err(|error| {
        crate::error::CommandError::new(crate::error::CommandErrorCode::Internal, error.to_string())
    })?;
    tracing::info!(url = %url, "Steam Workshop page opened");
    Ok(())
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn copy_workshop_mod_to_local(
    state: State<'_, AppState>,
    request: CopyWorkshopModToLocalRequest,
) -> CommandResult<CopyWorkshopModToLocalResultDto> {
    tracing::info!(source_key = %request.source_key, "copying Steam Workshop mod to local mods");
    state
        .copy_workshop_mod_to_local(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn unsubscribe_workshop_items(
    state: State<'_, AppState>,
    request: UnsubscribeWorkshopItemsRequest,
) -> CommandResult<WorkshopUnsubscribeResultDto> {
    state
        .unsubscribe_workshop_items(request)
        .await
        .map_err(crate::error::from_app)
}

#[tauri::command]
#[tracing::instrument(skip_all)]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri extracts command arguments by value"
)]
pub fn launch_game(app: tauri::AppHandle) -> CommandResult<()> {
    const STEAM_RUN_URL: &str = "steam://rungameid/294100";
    tracing::info!(command = "launch_game", "command invoked");
    app.opener()
        .open_url(STEAM_RUN_URL, None::<&str>)
        .map_err(|error| {
            crate::error::CommandError::new(
                crate::error::CommandErrorCode::Internal,
                error.to_string(),
            )
        })?;
    tracing::info!(url = %STEAM_RUN_URL, "game launch URL opened");
    Ok(())
}

#[tauri::command]
#[tracing::instrument(skip_all)]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri extracts command arguments by value"
)]
pub fn open_configured_directory(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: OpenConfiguredDirectoryRequest,
) -> CommandResult<()> {
    tracing::info!(
        command = "open_configured_directory",
        kind = ?request.kind,
        "command invoked"
    );

    let config = state.get_config()?;
    let path = match request.kind {
        ConfiguredDirectoryKind::GameDir => config.paths.game_dir,
        ConfiguredDirectoryKind::GameDataDir => config.paths.game_data_dir,
        ConfiguredDirectoryKind::LocalModsDir => config.paths.local_mods_dir,
        ConfiguredDirectoryKind::WorkshopModsDir => config.paths.workshop_mods_dir,
        ConfiguredDirectoryKind::RimrDataDir => {
            config.paths.rimr_data_dir.or_else(default_data_dir)
        },
        ConfiguredDirectoryKind::RimrModListsDir => config
            .paths
            .rimr_data_dir
            .or_else(default_data_dir)
            .map(|path| path.join("current")),
        ConfiguredDirectoryKind::RimrLogsDir => {
            Some(app.path().app_log_dir().map_err(|error| {
                crate::error::CommandError::new(
                    crate::error::CommandErrorCode::Internal,
                    error.to_string(),
                )
            })?)
        },
    }
    .ok_or_else(|| {
        crate::error::CommandError::new(
            crate::error::CommandErrorCode::PathNotConfigured,
            format!("{:?} is not configured", request.kind),
        )
    })?;

    if !path.is_dir() {
        return Err(crate::error::CommandError::new(
            crate::error::CommandErrorCode::PathInvalid,
            "directory does not exist",
        )
        .with_path(path));
    }

    app.opener()
        .open_path(path.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|error| {
            crate::error::CommandError::new(
                crate::error::CommandErrorCode::Internal,
                error.to_string(),
            )
            .with_path(path.clone())
        })?;

    tracing::info!(path = ?path, "configured directory opened");
    Ok(())
}
