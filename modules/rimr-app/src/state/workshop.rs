use std::{
    collections::{HashMap, HashSet},
    path::Path,
};

use rimr_core::SourceKind;
use rimr_steam::{NativeOutcome, WorkshopFileId, workshop_file_id_from_mod_path};

use super::{
    AppState, SessionState,
    mods::{catalog_source, session_catalog},
    required_path,
};
use crate::{
    AppError, AppErrorCode, AppResult,
    dto::{
        UnsubscribeWorkshopItemsRequest, WorkshopUnsubscribeItemDto, WorkshopUnsubscribeResultDto,
        WorkshopUnsubscribeStatusDto,
    },
    workshop,
};

/// Resolve the catalog source even when Steam removed its files while the confirmation was open.
pub(super) fn workshop_item(state: &SessionState, source_key: &str) -> AppResult<WorkshopFileId> {
    let metadata = catalog_source(session_catalog(state)?, source_key)?;
    let path = Path::new(metadata.source_key.as_str());
    if metadata.source_kind == SourceKind::Workshop
        && let Some(id) =
            workshop_file_id_in_root(state.config.paths.workshop_mods_dir.as_deref(), path)
    {
        return Ok(id);
    }
    Err(invalid_workshop_source(path).with_source_key(source_key))
}

pub(super) fn workshop_file_id_in_root(root: Option<&Path>, path: &Path) -> Option<WorkshopFileId> {
    let root = root?;
    if path.parent() == Some(root) {
        return workshop_file_id_from_mod_path(path);
    }
    None
}

pub(super) fn invalid_workshop_source(path: &Path) -> AppError {
    AppError::new(
        AppErrorCode::PathInvalid,
        "The source is not a numbered item in the configured Steam Workshop directory.",
    )
    .with_path(path.to_path_buf())
}

impl AppState {
    /// Unsubscribes concrete Workshop sources using one Steam session for the selection.
    ///
    /// # Errors
    /// Returns an error when another Steam operation is active or the session cannot start.
    pub async fn unsubscribe_workshop_items(
        &self,
        request: UnsubscribeWorkshopItemsRequest,
    ) -> AppResult<WorkshopUnsubscribeResultDto> {
        let _operation = self.workshop_operation.try_lock().map_err(|error| {
            AppError::new(
                AppErrorCode::Conflict,
                "A Steam Workshop operation is already running.",
            )
            .with_source(error)
        })?;
        let (game_dir, sources) = {
            let state = self.read_state()?;
            let mut seen = HashSet::new();
            let sources: Vec<_> = request
                .source_keys
                .into_iter()
                .filter(|key| seen.insert(key.clone()))
                .map(|key| {
                    let id = workshop_item(&state, &key).map(|id| id.numeric());
                    (key, id)
                })
                .collect();
            (state.config.paths.game_dir.clone(), sources)
        };
        let mut unique_ids = HashSet::new();
        let ids: Vec<_> = sources
            .iter()
            .filter_map(|(_, id)| id.as_ref().ok().copied())
            .filter(|id| unique_ids.insert(*id))
            .collect();
        tracing::info!(
            sources = sources.len(),
            items = ids.len(),
            "unsubscribing Steam Workshop items"
        );
        let outcomes = if ids.is_empty() {
            HashMap::new()
        } else {
            let game_dir = required_path(game_dir, "gameDir")?;
            workshop::unsubscribe(&game_dir, ids).await?
        };
        let items = sources
            .into_iter()
            .map(|(key, target)| {
                let outcome =
                    match target {
                        Ok(id) => outcomes.get(&id).cloned().unwrap_or_else(|| {
                            NativeOutcome::Unconfirmed {
                                detail: format!(
                                    "The Steam helper did not return a result for {id}."
                                ),
                            }
                        }),
                        Err(error) => NativeOutcome::Failed {
                            detail: error.report(),
                        },
                    };
                unsubscribe_result(key, outcome)
            })
            .collect();
        Ok(WorkshopUnsubscribeResultDto { items })
    }
}

fn unsubscribe_result(source_key: String, outcome: NativeOutcome) -> WorkshopUnsubscribeItemDto {
    use WorkshopUnsubscribeStatusDto as Status;
    let (status, detail) = match outcome {
        NativeOutcome::Unsubscribed => (Status::Unsubscribed, None),
        NativeOutcome::NotSubscribed => (Status::NotSubscribed, None),
        NativeOutcome::Failed { detail } => (Status::Failed, Some(detail)),
        NativeOutcome::Unconfirmed { detail } => (Status::Unconfirmed, Some(detail)),
    };
    tracing::info!(%source_key, ?status, ?detail, "Steam Workshop unsubscribe result");
    WorkshopUnsubscribeItemDto {
        source_key,
        status,
        detail,
    }
}

#[cfg(test)]
mod tests;
