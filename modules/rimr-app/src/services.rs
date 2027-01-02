//! Application use cases for scanning, validation and library/game configuration operations.
//!
//! Game I/O goes through [`crate::ports::ModSource`].

mod library;
mod load_active;
mod save_active;
mod scan;
mod validate_order;

pub(crate) use library::{initial_list, new_list, next_revision};
pub use load_active::{ActiveLoadResult, load_active_list};
pub use save_active::{build_mods_config_bytes, write_active_list};
pub use scan::{ScanOpts, ScanReport, scan_mod_metadata};
pub use validate_order::{ValidateOrderResult, validate_order};

#[cfg(test)]
pub(crate) mod test_support;
