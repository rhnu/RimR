use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::SourceKindDto;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub struct LoadModChangesRequest {
    #[ts(type = "number")]
    pub scan_id: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub struct ModChangesDto {
    #[ts(type = "number | null")]
    pub game_started_at_ms: Option<u64>,
    #[ts(type = "number | null")]
    pub previous_started_at_ms: Option<u64>,
    #[ts(type = "number")]
    pub started_at_ms: u64,
    pub startup: bool,
    pub incomplete: bool,
    pub changes: Vec<ModChangeDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub struct ModChangeDto {
    pub source_key: String,
    pub source_kind: SourceKindDto,
    pub package_id: String,
    pub name: Option<String>,
    pub event_id: String,
    pub kind: ModChangeKindDto,
    #[ts(type = "number | null")]
    pub changed_at_ms: Option<u64>,
    pub since_game: ChangeTimingDto,
    pub since_rimr: ChangeTimingDto,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub enum ModChangeKindDto {
    Added,
    Updated,
    Removed,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub enum ChangeTimingDto {
    Yes,
    Uncertain,
    No,
}
