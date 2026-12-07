//! Duplicate packageId and simultaneously active copy checks.

use crate::{
    diagnostics::{Diagnostic, DiagnosticCode, DiagnosticIdentity, DiagnosticLocation, Severity},
    domain::{ActiveModList, DuplicatePackageId, ModCatalog, PackageId},
    ports::{ModSourceKey, SourceKind},
    rules::ValidationReport,
};

pub(crate) fn check_duplicates(
    catalog: &ModCatalog,
    list: &ActiveModList,
    report: &mut ValidationReport,
) {
    for duplicate in catalog.duplicate_variants() {
        let ordinary_local_copy = duplicate.source_keys.len() == 2
            && duplicate.resolutions.len() == 2
            && duplicate
                .resolutions
                .iter()
                .all(|resolution| resolution.effective_source_key().is_some())
            && duplicate.source_keys.iter().any(|key| {
                catalog
                    .get_by_source_key(key)
                    .is_some_and(|metadata| metadata.source_kind == SourceKind::Local)
            });
        if ordinary_local_copy {
            report.infos.push(duplicate_diagnostic(
                duplicate,
                Severity::Info,
                DiagnosticCode::PackageIdLocalOverride,
            ));
        } else {
            report.warnings.push(duplicate_diagnostic(
                duplicate,
                Severity::Warning,
                DiagnosticCode::PackageIdDuplicate,
            ));
        }

        let active_ids = duplicate
            .resolutions
            .iter()
            .filter(|resolution| {
                resolution
                    .candidate_source_keys
                    .iter()
                    .all(|key| duplicate.source_keys.contains(key))
            })
            .map(|resolution| &resolution.load_id)
            .filter(|id| list.contains(id))
            .cloned()
            .collect::<Vec<_>>();
        if active_ids.len() > 1 {
            report.warnings.push(
                duplicate_diagnostic(
                    duplicate,
                    Severity::Warning,
                    DiagnosticCode::BothCopiesActive,
                )
                .with_related_packages(active_ids),
            );
        }
    }
}

fn duplicate_diagnostic(
    duplicate: &DuplicatePackageId,
    severity: Severity,
    code: DiagnosticCode,
) -> Diagnostic {
    let locations = duplicate
        .source_keys
        .iter()
        .map(|key| DiagnosticLocation::about_xml(key, "/ModMetaData/packageId"))
        .collect::<Vec<_>>();
    let load_ids = duplicate
        .resolutions
        .iter()
        .map(|resolution| resolution.load_id.clone())
        .collect::<Vec<_>>();
    let used = duplicate
        .resolutions
        .iter()
        .filter_map(|resolution| resolution.effective_source_key())
        .collect::<Vec<_>>();
    let unused = duplicate.source_keys.iter().filter(|key| {
        !duplicate
            .resolutions
            .iter()
            .any(|resolution| resolution.candidate_source_keys.contains(key))
    });
    let uncertain = duplicate
        .resolutions
        .iter()
        .filter(|resolution| resolution.candidate_source_keys.len() > 1)
        .map(|resolution| resolution.load_id.as_str());
    let message = match code {
        DiagnosticCode::PackageIdLocalOverride => {
            "Local and Workshop copies have separate load identifiers"
        },
        DiagnosticCode::BothCopiesActive => {
            "Multiple copies are active; RimWorld may disable the extra copies when loading the configuration"
        },
        _ => "Multiple sources declare the same package ID",
    };
    let used_paths = used
        .iter()
        .map(|key| key.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let mut diagnostic = Diagnostic::new(
        severity,
        code,
        format!("{message}: {}", duplicate.package_id),
    )
    .with_suppression_identity(
        DiagnosticIdentity::new()
            .with_field("packageId", duplicate.package_id.as_str())
            .with_sources(duplicate.source_keys.iter().map(ToString::to_string)),
    )
    .with_param("packageId", duplicate.package_id.as_str())
    .with_param(
        "loadIds",
        load_ids
            .iter()
            .map(PackageId::as_str)
            .collect::<Vec<_>>()
            .join(", "),
    )
    .with_param("uncertainLoadIds", uncertain.collect::<Vec<_>>().join(", "))
    .with_param("usedPaths", used_paths)
    .with_param(
        "shadowedPaths",
        unused
            .map(ModSourceKey::as_str)
            .collect::<Vec<_>>()
            .join(", "),
    )
    .with_param(
        "paths",
        locations
            .iter()
            .map(|location| location.path.as_ref())
            .collect::<Vec<_>>()
            .join(", "),
    )
    .with_related_packages(load_ids);
    if let [used] = used.as_slice() {
        diagnostic = diagnostic.with_param("usedPath", used.as_str());
    }
    if let Some((first, rest)) = locations.split_first() {
        diagnostic = diagnostic
            .with_location(first.clone())
            .with_related_locations(rest.to_vec());
    }
    diagnostic
}

#[cfg(test)]
mod tests;
