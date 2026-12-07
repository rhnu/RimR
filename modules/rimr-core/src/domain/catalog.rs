//! Resolves game load identifiers and keeps metadata for every scanned source.

use std::{
    collections::HashMap,
    sync::{Arc, OnceLock},
};

use indexmap::IndexMap;

use crate::{
    domain::{ModMetadata, PackageId},
    ports::{ModSourceKey, SourceKind},
};

const WORKSHOP_LOAD_SUFFIX: &str = "_steam";

/// Result of inserting a physical source into a catalog.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CatalogInsertResult {
    Inserted,
    Duplicate,
}

/// Sources the game may select for an exact load identifier.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DuplicateResolution {
    pub load_id: PackageId,
    pub candidate_source_keys: Vec<ModSourceKey>,
}

impl DuplicateResolution {
    pub fn effective_source_key(&self) -> Option<&ModSourceKey> {
        match self.candidate_source_keys.as_slice() {
            [key] => Some(key),
            _ => None,
        }
    }
}

/// Every discovered source for an `About.xml` package ID with multiple copies.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DuplicatePackageId {
    pub package_id: PackageId,
    pub source_keys: Vec<ModSourceKey>,
    pub resolutions: Vec<DuplicateResolution>,
}

/// Physical mod metadata and the game's current resolution of load identifiers.
///
/// `About.xml` package IDs remain unchanged. In `RimWorld` 1.7 a Workshop copy
/// gets a separate load identifier when an official or local copy already
/// has the unqualified identifier.
#[derive(Debug, Clone, Default)]
pub struct ModCatalog {
    entries: Vec<Arc<ModMetadata>>,
    by_source_key: IndexMap<ModSourceKey, usize>,
    by_package: IndexMap<PackageId, Vec<usize>>,
    workshop_order: Option<Vec<ModSourceKey>>,
    // Build once after a batch of inserts. An insertion can change multiple
    // resolutions when a newly scanned package uses the Workshop suffix.
    resolved: OnceLock<ResolvedCatalog>,
}

#[derive(Debug, Clone, Default)]
struct ResolvedCatalog {
    by_load_id: IndexMap<PackageId, Vec<ModSourceKey>>,
    load_ids_by_package: HashMap<PackageId, Vec<PackageId>>,
    duplicates: Vec<DuplicatePackageId>,
}

impl ModCatalog {
    pub fn new() -> Self { Self::default() }

    /// Inserts metadata in discovery order within each source type.
    pub fn insert(&mut self, metadata: ModMetadata) -> CatalogInsertResult {
        if self.by_source_key.contains_key(&metadata.source_key) {
            return CatalogInsertResult::Duplicate;
        }

        self.resolved.take();
        let position = self.entries.len();
        self.by_source_key
            .insert(metadata.source_key.clone(), position);
        let result = if metadata.package_id.is_sentinel() {
            CatalogInsertResult::Inserted
        } else {
            let copies = self
                .by_package
                .entry(metadata.package_id.clone())
                .or_default();
            copies.push(position);
            if copies.len() == 1 {
                CatalogInsertResult::Inserted
            } else {
                CatalogInsertResult::Duplicate
            }
        };
        self.entries.push(Arc::new(metadata));
        result
    }

    /// Sets the ordered Workshop sources Steam reported for the current account.
    /// An empty result means none of the scanned Workshop copies are subscribed.
    pub fn set_workshop_order(&mut self, subscribed: Vec<ModSourceKey>) {
        self.resolved.take();
        self.workshop_order = Some(subscribed);
    }

    /// Returns the selected physical copy when the load identifier resolves unambiguously.
    pub fn get(&self, id: &PackageId) -> Option<&ModMetadata> {
        match self.candidate_source_keys(id) {
            [source_key] => self.get_by_source_key(source_key),
            _ => None,
        }
    }

    pub fn get_by_source_key(&self, source_key: &ModSourceKey) -> Option<&ModMetadata> {
        self.by_source_key
            .get(source_key)
            .map(|&position| self.entries[position].as_ref())
    }

    pub fn candidate_source_keys(&self, load_id: &PackageId) -> &[ModSourceKey] {
        self.resolved()
            .by_load_id
            .get(load_id)
            .map_or(&[], Vec::as_slice)
    }

    pub fn contains(&self, load_id: &PackageId) -> bool {
        self.resolved().by_load_id.contains_key(load_id)
    }

    /// Resolves a configuration entry, including the game's one-suffix fallback.
    /// An exact match takes priority, even when the physical copy is uncertain.
    pub fn resolve_config_load_id(&self, id: &PackageId) -> Option<&PackageId> {
        let load_ids = &self.resolved().by_load_id;
        if let Some((load_id, _)) = load_ids.get_key_value(id) {
            return Some(load_id);
        }
        let base = id.as_str().strip_suffix(WORKSHOP_LOAD_SUFFIX)?;
        load_ids
            .get_key_value(&PackageId::new(base))
            .map(|(load_id, _)| load_id)
    }

    /// Effective game identifiers whose source can have this logical package ID.
    pub fn load_ids_for_package(&self, package_id: &PackageId) -> &[PackageId] {
        self.resolved()
            .load_ids_by_package
            .get(package_id)
            .map_or(&[], Vec::as_slice)
    }

    pub fn len(&self) -> usize { self.resolved().by_load_id.len() }

    pub fn is_empty(&self) -> bool { self.resolved().by_load_id.is_empty() }

    /// One representative per load ID. Use [`Self::get`] to read rules from the
    /// confirmed source only.
    pub fn iter(&self) -> impl Iterator<Item = (&PackageId, &ModMetadata)> {
        self.resolved()
            .by_load_id
            .iter()
            .filter_map(|(load_id, candidates)| {
                Some((load_id, self.get_by_source_key(candidates.first()?)?))
            })
    }

    pub fn iter_sources(&self) -> impl ExactSizeIterator<Item = &ModMetadata> {
        self.entries.iter().map(Arc::as_ref)
    }

    pub fn package_ids(&self) -> impl Iterator<Item = &PackageId> {
        self.resolved().by_load_id.keys()
    }

    pub fn duplicate_variants(&self) -> &[DuplicatePackageId] { &self.resolved().duplicates }

    pub fn duplicates(&self) -> impl Iterator<Item = &PackageId> {
        self.duplicate_variants()
            .iter()
            .map(|entry| &entry.package_id)
    }

    pub fn has_duplicates(&self) -> bool { !self.duplicate_variants().is_empty() }

    fn resolved(&self) -> &ResolvedCatalog { self.resolved.get_or_init(|| self.resolve_load_ids()) }

    fn resolve_load_ids(&self) -> ResolvedCatalog {
        let mut by_load_id = IndexMap::<PackageId, Vec<ModSourceKey>>::new();
        for kind in [SourceKind::Expansion, SourceKind::Local] {
            for metadata in self
                .entries
                .iter()
                .filter(|entry| entry.source_kind == kind)
            {
                if !metadata.package_id.is_sentinel() {
                    by_load_id
                        .entry(metadata.package_id.clone())
                        .or_insert_with(|| vec![metadata.source_key.clone()]);
                }
            }
        }

        if let Some(order) = &self.workshop_order {
            for metadata in order.iter().filter_map(|key| self.get_by_source_key(key)) {
                add_workshop_source(&mut by_load_id, self, metadata, true);
            }
        } else {
            for metadata in self.iter_sources() {
                add_workshop_source(&mut by_load_id, self, metadata, false);
            }
            for candidates in by_load_id.values_mut() {
                candidates.sort_unstable_by(|a, b| a.as_str().cmp(b.as_str()));
            }
        }

        let mut load_ids_by_package = HashMap::<PackageId, Vec<PackageId>>::new();
        for (load_id, source_keys) in &by_load_id {
            for metadata in source_keys
                .iter()
                .filter_map(|key| self.get_by_source_key(key))
            {
                let load_ids = load_ids_by_package
                    .entry(metadata.package_id.clone())
                    .or_default();
                if !load_ids.contains(load_id) {
                    load_ids.push(load_id.clone());
                }
            }
        }
        let duplicates = self
            .by_package
            .iter()
            .filter(|(_, positions)| positions.len() > 1)
            .map(|(package_id, positions)| DuplicatePackageId {
                package_id: package_id.clone(),
                source_keys: positions
                    .iter()
                    .map(|&position| self.entries[position].source_key.clone())
                    .collect(),
                resolutions: load_ids_by_package
                    .get(package_id)
                    .into_iter()
                    .flatten()
                    .map(|load_id| DuplicateResolution {
                        load_id: load_id.clone(),
                        candidate_source_keys: by_load_id[load_id].clone(),
                    })
                    .collect(),
            })
            .collect();

        ResolvedCatalog {
            by_load_id,
            load_ids_by_package,
            duplicates,
        }
    }
}

fn add_workshop_source(
    by_load_id: &mut IndexMap<PackageId, Vec<ModSourceKey>>,
    catalog: &ModCatalog,
    metadata: &ModMetadata,
    order_known: bool,
) {
    if metadata.source_kind != SourceKind::Workshop || metadata.package_id.is_sentinel() {
        return;
    }

    let has_non_workshop = |load_id: &PackageId| {
        by_load_id
            .get(load_id)
            .and_then(|keys| keys.first())
            .and_then(|key| catalog.get_by_source_key(key))
            .is_some_and(|existing| existing.source_kind != SourceKind::Workshop)
    };
    let load_id = if has_non_workshop(&metadata.package_id) {
        PackageId::new(&format!("{}{WORKSHOP_LOAD_SUFFIX}", metadata.package_id))
    } else {
        metadata.package_id.clone()
    };
    if !has_non_workshop(&load_id) {
        let candidates = by_load_id.entry(load_id).or_default();
        if candidates.is_empty() || !order_known {
            candidates.push(metadata.source_key.clone());
        }
    }
}

#[cfg(test)]
mod tests;
