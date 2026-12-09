//! One shared namespace and generation boundary for activation, recovery and explicit deletion.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NamedSessionDeleteOutcome {
    Absent,
    Deleted,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NamedSessionDeleteReason {
    DefaultSession,
    InUse,
    RecoveryRequired,
    Filesystem,
    TimedOut,
    Interrupted,
    Unsupported,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct NamedSessionDeleteFailure {
    pub reason: NamedSessionDeleteReason,
    pub pending: bool,
}

/// The retained object that holds a record the selected Session cannot admit.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum UnrecognizedRecordKind {
    /// A Session folder's `session.json`, or the folder itself.
    CatalogRecord,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum UnrecognizedRecordReason {
    /// It occupies the selected Session's folder but cannot be admitted for that Session.
    Unreadable,
    /// Its version is one this build cannot use: saved by a newer version of Orchbee, or an
    /// earlier one no step updates. It is never rewritten, so neither start nor delete proceeds.
    Version,
    /// Another folder spells the selected Session's name in different letter case, which only a
    /// case-sensitive directory can hold; both folders refuse the Session.
    LetterCase,
}

/// A read-only fact: the record is retained as found and is never migrated or repaired.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UnrecognizedRecord {
    pub kind: UnrecognizedRecordKind,
    pub reason: UnrecognizedRecordReason,
    pub path: std::path::PathBuf,
}

/// Why `session create` or `session rename` changed nothing.
#[derive(Debug, Eq, PartialEq)]
pub enum SessionChangeFailure {
    /// A Session already has the name, in some letter case; `default` always does.
    Exists,
    /// No Session has the name: the one to rename, or the one to copy.
    NotFound,
    /// The Session to rename or copy is being deleted.
    Deleting,
    /// Another command holds the Session namespace: a Session is starting or being deleted.
    InUse,
    /// A record the command needs cannot be admitted, or its version is one this build cannot
    /// use.
    Unreadable,
    /// The settings to copy could not be read or written.
    Settings(crate::SettingsEditError),
    /// Session storage could not be read or written.
    Filesystem,
}

impl SessionChangeFailure {
    fn storage(error: &std::io::Error) -> Self {
        match error.kind() {
            std::io::ErrorKind::InvalidData => Self::Unreadable,
            std::io::ErrorKind::WouldBlock => Self::InUse,
            std::io::ErrorKind::AlreadyExists => Self::Exists,
            _ => Self::Filesystem,
        }
    }
}

mod catalog;
pub(crate) mod details;
pub(crate) use catalog::HOST_FILES;
pub use catalog::{NamedSessionEntry, SessionCatalog};
pub use details::{SESSION_LABEL_LIMIT, SessionLabel};

/// The display name a person gave `session`, or `None` when it has none or its details cannot be
/// read. It reads without a lock and creates nothing.
#[must_use]
pub fn session_label(root: &crate::DataRoot, session: &crate::SessionName) -> Option<SessionLabel> {
    details::label(root, session)
}
