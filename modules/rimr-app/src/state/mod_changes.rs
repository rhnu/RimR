use std::sync::Arc;

use super::{AppState, conflict};
use crate::{
    AppError, AppErrorCode, AppResult,
    dto::{self, ChangeTimingDto, ModChangeDto, ModChangeKindDto, ModChangesDto},
    game_launch,
    mod_changes::{Change, ChangeKind, Timing},
};

impl AppState {
    /// Analyze the published scan without holding the workspace lock during file traversal.
    ///
    /// # Errors
    /// Returns a conflict for a superseded scan, or the history storage/worker failure.
    pub async fn load_mod_changes(&self, scan_id: u64) -> AppResult<ModChangesDto> {
        let history = self.history.clone()?;
        let (snapshot, paths) = {
            let state = self.read_state()?;
            if state.generation != scan_id {
                return Err(conflict());
            }
            (
                Arc::clone(state.installations.as_ref().ok_or_else(conflict)?),
                state.config.paths.clone(),
            )
        };
        let observed_at = snapshot.observed_at;
        let (inventory, game_start) = tokio::task::spawn_blocking(move || {
            let game = game_launch::last_game_start(&paths).filter(|&start| start <= observed_at);
            (snapshot.observe(&paths), game)
        })
        .await
        .map_err(worker_error)?;

        // Only commit observations if this is still the active catalog. A rescan or path
        // change must not reuse this worker's sizes or advance the old roots' history.
        let _operation = self.operations.lock().await;
        if self.read_state()?.generation != scan_id {
            return Err(conflict());
        }
        let previous_start = history.previous_start;
        let started_at = history.started_at;
        let changes = tokio::task::spawn_blocking(move || {
            history.reconcile(inventory.batches, observed_at, game_start)
        })
        .await
        .map_err(worker_error)??;
        let startup = {
            let mut state = self.write_state()?;
            state.mod_folder_sizes.extend(inventory.sizes);
            *state.startup_scan.get_or_insert(scan_id) == scan_id
        };
        tracing::info!(
            scan_id,
            startup,
            changes = changes.len(),
            incomplete = inventory.incomplete,
            "mod history updated"
        );
        Ok(ModChangesDto {
            game_started_at_ms: game_start,
            previous_started_at_ms: previous_start,
            started_at_ms: started_at,
            startup,
            incomplete: inventory.incomplete,
            changes: changes.into_iter().map(change_dto).collect(),
        })
    }
}

fn worker_error(error: tokio::task::JoinError) -> AppError {
    AppError::new(AppErrorCode::Internal, "mod change worker failed").with_source(error)
}

fn change_dto(change: Change) -> ModChangeDto {
    ModChangeDto {
        source_key: change.source_key,
        source_kind: dto::source_kind(change.source_kind),
        package_id: change.package_id,
        name: change.name,
        event_id: change.detected_at.to_string(),
        kind: match change.kind {
            ChangeKind::Baseline | ChangeKind::Updated => ModChangeKindDto::Updated,
            ChangeKind::Added => ModChangeKindDto::Added,
            ChangeKind::Removed => ModChangeKindDto::Removed,
        },
        changed_at_ms: change.updated_at,
        since_game: timing_dto(change.since_game),
        since_rimr: timing_dto(change.since_rimr),
    }
}

fn timing_dto(timing: Timing) -> ChangeTimingDto {
    match timing {
        Timing::No => ChangeTimingDto::No,
        Timing::Yes => ChangeTimingDto::Yes,
        Timing::Uncertain => ChangeTimingDto::Uncertain,
    }
}
