//! Order validation use case.
//!
//! Builds the catalog's load-order graph and returns validation diagnostics.

use std::collections::HashMap;

use crate::{
    domain::{ActiveModList, ModCatalog, PackageId},
    rules::{self, ValidateOpts, ValidationReport},
};

/// Result of order validation.
#[derive(Debug, Clone)]
pub struct ValidateOrderResult {
    /// Structured diagnostics produced by validation.
    pub report: ValidationReport,
    /// Draft identifiers that load a different identifier through the game's fallback.
    pub(crate) draft_ids_by_load_id: HashMap<PackageId, PackageId>,
}

/// Validates the user-managed order against dependency rules.
///
/// Builds a dependency graph from the catalog, then validates the active
/// list order and returns the diagnostics report.
pub fn validate_order(
    catalog: &ModCatalog,
    list: &ActiveModList,
    opts: &ValidateOpts,
) -> ValidateOrderResult {
    tracing::info!(
        mods_in_catalog = catalog.len(),
        active_mods = list.len(),
        "validating mod order"
    );
    let mut resolved = ActiveModList::empty();
    let mut draft_ids_by_load_id = HashMap::new();
    for id in list.iter() {
        let load_id = catalog.resolve_config_load_id(id).unwrap_or(id);
        if id != load_id {
            draft_ids_by_load_id.insert(load_id.clone(), id.clone());
        }
        resolved.append(load_id.clone());
    }
    let graph = rules::build_load_order_graph(catalog);
    let report = rules::validate_order(catalog, &resolved, &graph, opts);
    tracing::info!(
        warnings = report.warnings.len(),
        errors = report.errors.len(),
        infos = report.infos.len(),
        "mod order validation complete"
    );
    ValidateOrderResult {
        report,
        draft_ids_by_load_id,
    }
}

#[cfg(test)]
mod tests;
