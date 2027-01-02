mod backups;
mod logs;
mod mod_changes;
mod mod_lists;
mod mods;
mod saves;
mod workshop;

pub use backups::*;
pub use logs::*;
pub use mod_changes::*;
pub use mod_lists::*;
pub use mods::*;
pub use saves::*;
use serde::{Deserialize, Serialize};
use ts_rs::TS;
pub use workshop::*;

use crate::app_config::AppConfig;
pub use crate::error::{CommandError, CommandErrorCode, CommandResult};

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(rename_all = "camelCase")]
pub struct SaveAppConfigRequest {
    pub config: AppConfig,
}
