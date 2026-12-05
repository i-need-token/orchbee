//! The versioned records the TUI names when one cannot be used, and why it cannot. Local Runtime
//! versions the records and reports the problems; the native record localization maps its notices
//! onto these.

// module-layer: values

/// A record that Local Runtime versions, as the TUI's messages name it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum VersionedRecord {
    Machines,
    GitParentRepositories,
    PluginRegistry,
    SessionLifecycle,
    TuiPosition,
    SessionDetails,
    SessionPlugins,
}

impl VersionedRecord {
    #[cfg(test)]
    pub(crate) const ALL: [Self; 7] = [
        Self::Machines,
        Self::GitParentRepositories,
        Self::PluginRegistry,
        Self::SessionLifecycle,
        Self::TuiPosition,
        Self::SessionDetails,
        Self::SessionPlugins,
    ];
}

/// Why a process cannot use a record. Each selects one of the two localized messages.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RecordProblem {
    /// "Orchbee couldn't update {item} from an earlier version and left it unchanged."
    NotUpdated,
    /// "{item} was saved by a newer version of Orchbee, so this version won't change it."
    Newer,
}
