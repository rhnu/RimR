//! Structured diagnostic codes.
//!
//! Each variant maps to a specific domain issue. The UI can use the enum
//! value for icon/sorting/translation without parsing the message string.

/// Categorizes a [`super::Diagnostic`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiagnosticCode {
    /// No readable target game version was available.
    GameVersionUnknown,
    /// An active mod does not declare support for the target game version.
    GameVersionUnsupported,
    /// `About.xml` could not be parsed as valid XML.
    XmlMalformed,
    /// `packageId` is missing, empty, or not a string.
    PackageIdMissing,
    /// Two or more mods share the same `packageId`.
    PackageIdDuplicate,
    /// A local mod and a Workshop mod expose distinct load IDs for the same package.
    PackageIdLocalOverride,
    /// More than one copy of a logical package is active.
    BothCopiesActive,
    /// An installed mod was discovered but its metadata file could not be read.
    SourceReadFailed,
    /// A hard runtime dependency is not installed.
    DependencyMissing,
    /// A package id appears in ModsConfig.xml but no installed mod matches it.
    ConfigModMissing,
    /// A package id is active in a `RimR` mod list but no installed mod matches it.
    ActiveModMissing,
    /// A hard runtime dependency is installed but not active.
    DependencyInactive,
    /// `loadAfter` constraint violated by current order.
    OrderViolationLoadAfter,
    /// `loadBefore` constraint violated by current order.
    OrderViolationLoadBefore,
    /// Two incompatible mods are both active.
    IncompatibleActive,
    /// Circular dependency detected in the active set.
    CircularDependency,
}

impl DiagnosticCode {
    /// Stable persistence identifier, shared with serialized diagnostic codes.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::GameVersionUnknown => "gameVersionUnknown",
            Self::GameVersionUnsupported => "gameVersionUnsupported",
            Self::XmlMalformed => "xmlMalformed",
            Self::PackageIdMissing => "packageIdMissing",
            Self::PackageIdDuplicate => "packageIdDuplicate",
            Self::PackageIdLocalOverride => "packageIdLocalOverride",
            Self::BothCopiesActive => "bothCopiesActive",
            Self::SourceReadFailed => "sourceReadFailed",
            Self::DependencyMissing => "dependencyMissing",
            Self::ConfigModMissing => "configModMissing",
            Self::ActiveModMissing => "activeModMissing",
            Self::DependencyInactive => "dependencyInactive",
            Self::OrderViolationLoadAfter => "orderViolationLoadAfter",
            Self::OrderViolationLoadBefore => "orderViolationLoadBefore",
            Self::IncompatibleActive => "incompatibleActive",
            Self::CircularDependency => "circularDependency",
        }
    }
}
