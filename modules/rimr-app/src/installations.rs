//! File observations belong to a particular scan, not to About.xml or IPC conversion.
use std::{collections::HashMap, path::Path, sync::Arc};

use rimr_core::{ModCatalog, ModSourceKey, PackageId, SourceKind};
use rimr_steam::{WorkshopManifest, workshop_file_id_from_mod_path};

use crate::{
    app_config::PathsConfig,
    mod_changes::{Batch, Observation, Sample},
    mod_file_info::{self, CachedModFolderSize},
};

#[derive(Debug)]
pub(crate) struct InstallationSnapshot {
    pub sources: HashMap<ModSourceKey, Installation>,
    workshop_available: bool,
    pub observed_at: u64,
}

#[derive(Debug)]
pub(crate) struct Installation {
    kind: SourceKind,
    name: Option<Arc<str>>,
    package_id: PackageId,
    pub directory_modified_at_ms: Option<u64>,
    pub workshop_id: Option<u64>,
    pub workshop_updated_at_ms: Option<u64>,
    manifest: Option<String>,
}

impl InstallationSnapshot {
    pub fn capture(
        catalog: &ModCatalog,
        workshop: Option<&WorkshopManifest>,
        observed_at: u64,
    ) -> Self {
        let sources = catalog
            .iter_sources()
            .map(|metadata| {
                let path = Path::new(metadata.source_key.as_str());
                let workshop_id = if metadata.source_kind == SourceKind::Workshop {
                    workshop_file_id_from_mod_path(path).map(|id| id.numeric())
                } else {
                    None
                };
                let installed = workshop_id.and_then(|id| workshop?.installed(id));
                (
                    metadata.source_key.clone(),
                    Installation {
                        kind: metadata.source_kind,
                        name: metadata.name.clone(),
                        package_id: metadata.package_id.clone(),
                        directory_modified_at_ms: mod_file_info::directory_modified_at_ms(path),
                        workshop_id,
                        workshop_updated_at_ms: installed.and_then(|item| item.updated_at_ms),
                        manifest: installed.and_then(|item| item.manifest.clone()),
                    },
                )
            })
            .collect();
        Self {
            sources,
            workshop_available: workshop.is_some(),
            observed_at,
        }
    }

    // Only this background pass walks local files. A missing root is not an empty root.
    pub fn observe(&self, paths: &PathsConfig) -> Inventory {
        let mut inventory = Inventory::default();
        for (kind, root) in [
            (SourceKind::Local, &paths.local_mods_dir),
            (SourceKind::Workshop, &paths.workshop_mods_dir),
        ] {
            let Some(root) = root else { continue };
            if !root.is_dir() || (kind == SourceKind::Workshop && !self.workshop_available) {
                inventory.incomplete = true;
                continue;
            }
            let mut batch = Batch::new(kind, root);
            for (key, item) in self.sources.iter().filter(|(_, item)| item.kind == kind) {
                let path = key.as_str();
                let sample = if kind == SourceKind::Workshop {
                    item.manifest.as_ref().map(|manifest| Sample {
                        version: manifest.clone(),
                        updated_at: item.workshop_updated_at_ms,
                    })
                } else {
                    match mod_file_info::local_inventory(Path::new(path)) {
                        Ok(files) => {
                            inventory
                                .sizes
                                .insert(path.to_owned(), files.cached_folder_size(path.to_owned()));
                            Some(Sample {
                                version: files.fingerprint,
                                updated_at: files.modified_at_ms,
                            })
                        },
                        Err(error) => {
                            tracing::warn!(path, error = %error.report(), "local file inventory incomplete");
                            None
                        },
                    }
                };
                if let Some(sample) = sample {
                    batch.items.insert(
                        path.to_owned(),
                        Observation {
                            package_id: item.package_id.as_str().to_owned(),
                            name: item.name.as_deref().map(str::to_owned),
                            sample,
                        },
                    );
                } else {
                    inventory.incomplete = true;
                    batch.unavailable.insert(path.to_owned());
                }
            }
            inventory.batches.push(batch);
        }
        inventory
    }
}

#[derive(Default)]
pub(crate) struct Inventory {
    pub batches: Vec<Batch>,
    pub sizes: HashMap<String, CachedModFolderSize>,
    pub incomplete: bool,
}
