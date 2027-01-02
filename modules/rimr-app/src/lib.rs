//! Application use cases, session coordination and local adapters.

mod app;
pub mod app_config;
mod bootstrap;
pub mod dto;
pub mod error;
mod files;
mod fs_utils;
mod game_launch;
mod installations;
mod mod_changes;
mod mod_file_info;
pub mod paths;
pub mod player_log;
pub mod portable;
pub mod ports;
pub mod saves;
mod services;
pub mod source;
pub mod state;
mod storage;
mod validation;
mod workshop;
mod workshop_manifest;
mod workshop_runtime;

pub use app::WorkspaceSession;
pub use error::{AppError, AppErrorCode, AppResult};
pub use portable::*;
pub use ports::{AppClock, Clock, ModSource};
pub use services::*;
pub use state::AppState;

mod domain {
    pub use rimr_core::*;
}
mod diagnostics {
    pub use rimr_core::{
        Diagnostic, DiagnosticCode, DiagnosticIdentity, DiagnosticLocation, Severity,
    };
}
mod formats {
    pub use rimr_core::{
        CompileOpts, ModsConfig, compile_metadata, parse_about_xml, parse_mods_config,
        serialize_mods_config,
    };
}
mod rules {
    pub use rimr_core::{ValidateOpts, ValidationReport, build_load_order_graph, validate_order};
}
