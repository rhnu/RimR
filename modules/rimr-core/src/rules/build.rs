//! Builds a load-order graph from the catalog's confirmed sources.

use crate::{
    diagnostics::DiagnosticLocation,
    domain::ModCatalog,
    rules::graph::{EdgeKind, EdgeSource, LoadOrderGraph},
};

/// Rules belong to the physical copy selected for a load ID. About.xml
/// targets refer to logical packages, which may have multiple load IDs.
pub fn build_load_order_graph(catalog: &ModCatalog) -> LoadOrderGraph {
    let mut graph = LoadOrderGraph::new();

    for load_id in catalog.package_ids() {
        let Some(metadata) = catalog.get(load_id) else {
            continue;
        };
        let rules = &metadata.rules;
        for (targets, kind, xml_path) in [
            (
                &rules.load_after,
                EdgeKind::LoadAfter,
                "/ModMetaData/loadAfter",
            ),
            (
                &rules.load_before,
                EdgeKind::LoadBefore,
                "/ModMetaData/loadBefore",
            ),
            (
                &rules.force_load_after,
                EdgeKind::ForceLoadAfter,
                "/ModMetaData/forceLoadAfter",
            ),
            (
                &rules.force_load_before,
                EdgeKind::ForceLoadBefore,
                "/ModMetaData/forceLoadBefore",
            ),
        ] {
            let location = DiagnosticLocation::about_xml(&metadata.source_key, xml_path);
            for target in targets {
                if *target == metadata.package_id {
                    continue;
                }
                for target_id in catalog.load_ids_for_package(target) {
                    let (from, to) = match kind {
                        EdgeKind::LoadAfter | EdgeKind::ForceLoadAfter => (load_id, target_id),
                        EdgeKind::LoadBefore | EdgeKind::ForceLoadBefore => (target_id, load_id),
                    };
                    graph.add_edge_with_location(
                        from.clone(),
                        to.clone(),
                        kind,
                        EdgeSource::About,
                        Some(location.clone()),
                    );
                }
            }
        }

        for target in &rules.incompatible_with {
            if *target == metadata.package_id {
                continue;
            }
            for target_id in catalog.load_ids_for_package(target) {
                graph.add_incompatibility(load_id.clone(), target_id.clone());
            }
        }
    }

    graph
}

#[cfg(test)]
mod tests;
