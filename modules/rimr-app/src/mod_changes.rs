//! Compare observations of one physical installation, independently of list identity.
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use rimr_core::SourceKind;

mod history;
#[cfg(test)]
mod tests;

pub(crate) use history::History;

pub(crate) fn now_ms() -> u64 {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
    )
    .unwrap_or(u64::MAX)
}

pub(crate) struct Batch {
    pub kind: SourceKind,
    root: String,
    pub items: HashMap<String, Observation>,
    pub unavailable: HashSet<String>,
}

impl Batch {
    pub fn new(kind: SourceKind, root: &Path) -> Self {
        Self {
            kind,
            root: root.to_string_lossy().into_owned(),
            items: HashMap::new(),
            unavailable: HashSet::new(),
        }
    }
}

pub(crate) struct Observation {
    pub package_id: String,
    pub name: Option<String>,
    pub sample: Sample,
}

pub(crate) struct Sample {
    pub version: String,
    pub updated_at: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Timing {
    No,
    Uncertain,
    Yes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ChangeKind {
    Baseline,
    Added,
    Updated,
    Removed,
}

/// `observed_at` is the last sighting of this state. A transition happened
/// after `lower` and no later than `detected_at`, not necessarily at publication.
struct Record {
    package_id: String,
    name: Option<String>,
    version: Option<String>,
    updated_at: Option<u64>,
    observed_at: u64,
    kind: ChangeKind,
    lower: Option<u64>,
    detected_at: u64,
}

impl Record {
    fn observe(
        previous: Option<Self>,
        current: Observation,
        last_scan: Option<u64>,
        at: u64,
    ) -> Self {
        let Observation {
            package_id,
            name,
            sample,
        } = current;
        let lower = previous.as_ref().map(|old| old.observed_at).or(last_scan);
        let kind = match previous {
            Some(mut old) if old.version.as_ref() == Some(&sample.version) => {
                old.observed_at = at;
                old.package_id = package_id;
                old.name = name;
                return old;
            },
            Some(old) if old.version.is_some() => ChangeKind::Updated,
            None if last_scan.is_none() => ChangeKind::Baseline,
            _ => ChangeKind::Added,
        };
        Self {
            package_id,
            name,
            version: Some(sample.version),
            updated_at: sample.updated_at,
            observed_at: at,
            kind,
            lower,
            detected_at: at,
        }
    }

    fn removed(mut self, at: u64) -> Self {
        if self.version.take().is_some() {
            self.kind = ChangeKind::Removed;
            self.lower = Some(self.observed_at);
            self.detected_at = at;
            self.updated_at = None;
        }
        self.observed_at = at;
        self
    }

    fn since(&self, baseline: Option<u64>) -> Timing {
        let Some(start) = baseline else {
            return Timing::No;
        };
        if self.detected_at <= start {
            return Timing::No;
        }
        let recent = self
            .updated_at
            .is_some_and(|at| at > start && at <= self.detected_at);
        match self.kind {
            // A recent publication on first sighting is useful context, not a confirmed change.
            ChangeKind::Baseline => {
                if recent {
                    Timing::Uncertain
                } else {
                    Timing::No
                }
            },
            _ if self.lower.is_some_and(|at| at >= start) || recent => Timing::Yes,
            _ => Timing::Uncertain,
        }
    }
}

pub(crate) struct Change {
    pub source_key: String,
    pub source_kind: SourceKind,
    pub package_id: String,
    pub name: Option<String>,
    pub kind: ChangeKind,
    pub detected_at: u64,
    pub updated_at: Option<u64>,
    pub since_game: Timing,
    pub since_rimr: Timing,
}
