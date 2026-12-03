//! Which installed plugins a Session enables, `sessions/<session>/plugins.json`. Plugins are
//! installed for the computer in `internal/plugins/registry.json`, whose `enabled` flags hold the
//! choice every Session shared before each kept its own. A Session that reads the shared copies,
//! `default` or one `session create` did not make, reads those flags until it saves a choice of its
//! own, and that save leaves them as they were, so an earlier release still reads them; a Session
//! `session create` makes starts with no plugin enabled. A plugin that leaves the computer stays
//! in the lists that name it, as its folders stay, so it is enabled again where it was when it
//! returns; the registry forgetting its folder drops it at the list's next save. A build whose
//! Session settings are not live reads and writes only the shared flags, for every Session.

use super::{PluginRegistryError as Error, plugin_identifier};
use crate::{DataRoot, OpenedRecord, SessionName, VersionedFile, VersionedRecord, VersionedWriter};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeSet, io};

/// The largest `plugins.json` read or written: identifiers of at most 120 characters, no more than
/// the registry keeps folders for, take well under this.
const LIMIT: usize = 64 * 1024;

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Record {
    version: u64,
    /// Fields a later release added, kept unread and written back unchanged.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: serde_json::Map<String, serde_json::Value>,
    /// The plugins the Session enables, by identifier.
    enabled: BTreeSet<String>,
}

impl Record {
    fn new(enabled: BTreeSet<String>) -> Self {
        Self {
            version: VersionedRecord::SessionPlugins.current_version(),
            extensions: serde_json::Map::new(),
            enabled,
        }
    }
}

fn parse(bytes: &[u8]) -> Option<Record> {
    let record: Record = serde_json::from_slice(bytes).ok()?;
    let current = record.version == VersionedRecord::SessionPlugins.current_version();
    let identifiers = record
        .enabled
        .iter()
        .all(|id| plugin_identifier(id).is_ok_and(|valid| valid == *id));
    (current && identifiers).then_some(record)
}

fn admits(bytes: &[u8]) -> bool {
    parse(bytes).is_some()
}

fn file(root: &DataRoot, session: &SessionName) -> VersionedFile {
    VersionedFile::session(root.clone(), VersionedRecord::SessionPlugins, session)
}

fn storage(error: &io::Error) -> Error {
    match error.kind() {
        io::ErrorKind::WouldBlock => Error::Busy,
        _ => Error::StorageUnavailable,
    }
}

/// Whether `session`, while it has saved no choice of its own, enables what the registry's shared
/// flags enable rather than nothing.
fn reads_shared_flags(root: &DataRoot, session: &SessionName) -> bool {
    crate::record_migration::reads_shared_copies(root, session)
}

/// The choice `session` saved, without a lock or creating anything; `None` while it has saved
/// none. A record this build cannot use counts as none, as a store works without such a record.
pub(crate) fn saved(
    root: &DataRoot,
    session: &SessionName,
) -> Result<Option<BTreeSet<String>>, Error> {
    Ok(
        match file(root, session)
            .read(LIMIT, admits)
            .map_err(|error| storage(&error))?
        {
            OpenedRecord::Readable(bytes) => parse(&bytes).map(|record| record.enabled),
            OpenedRecord::Absent | OpenedRecord::Unusable(_) => None,
        },
    )
}

/// The plugins `session` enables in place of the shared flags, or `None` while it enables what
/// they enable.
pub(super) fn chosen(
    root: &DataRoot,
    session: &SessionName,
) -> Result<Option<BTreeSet<String>>, Error> {
    Ok(match saved(root, session)? {
        Some(enabled) => Some(enabled),
        None if reads_shared_flags(root, session) => None,
        None => Some(BTreeSet::new()),
    })
}

/// One Session's choice, open under its writer lock until it is saved or dropped.
pub(super) struct Choice {
    writer: VersionedWriter,
    record: Record,
}

impl Choice {
    /// Opens `session`'s choice under its writer lock. A Session that has saved none starts from
    /// what it enabled until then: the `shared` flags for a Session that reads them, otherwise
    /// nothing. A choice this build cannot use is refused as `UnusableRegistry`.
    pub(super) fn open(
        root: &DataRoot,
        session: &SessionName,
        shared: impl FnOnce() -> BTreeSet<String>,
    ) -> Result<Self, Error> {
        let (writer, opened) = file(root, session)
            .acquire(LIMIT, admits)
            .map_err(|error| storage(&error))?;
        let record = match opened.map_err(|error| storage(&error))? {
            OpenedRecord::Absent if reads_shared_flags(root, session) => Record::new(shared()),
            OpenedRecord::Absent => Record::new(BTreeSet::new()),
            OpenedRecord::Readable(bytes) => parse(&bytes).ok_or(Error::InvalidRegistry)?,
            OpenedRecord::Unusable(_) => return Err(Error::UnusableRegistry),
        };
        Ok(Self { writer, record })
    }

    /// Enables or disables the plugin `id` and saves the choice, answering whether that changed
    /// it. Each save drops the identifiers of plugins the registry has forgotten, those `known`
    /// refuses; a change that leaves the choice as it was writes nothing.
    pub(super) fn set(
        mut self,
        id: &str,
        enabled: bool,
        known: impl Fn(&str) -> bool,
    ) -> Result<bool, Error> {
        let changed = if enabled {
            self.record.enabled.insert(id.to_owned())
        } else {
            self.record.enabled.remove(id)
        };
        if !changed {
            return Ok(false);
        }
        self.record
            .enabled
            .retain(|named| named == id || known(named));
        let bytes = serde_json::to_vec_pretty(&self.record).map_err(|_| Error::InvalidRegistry)?;
        if bytes.len() > LIMIT {
            return Err(Error::LimitExceeded);
        }
        self.writer
            .replace(&bytes)
            .map_err(|error| storage(&error))?;
        Ok(true)
    }
}

/// Gives the Session `to`, which `session create --copy` makes, what `from` enables: its saved
/// choice or, while it has none, the `shared` flags for a Session that reads them. A source that
/// enables nothing leaves the copy with the defaults and writes nothing. A record this build cannot
/// use is refused as `InvalidData`.
pub(crate) fn copy(
    root: &DataRoot,
    from: &SessionName,
    to: &SessionName,
    shared: impl FnOnce() -> io::Result<BTreeSet<String>>,
) -> io::Result<()> {
    let enabled = match file(root, from).read(LIMIT, admits)? {
        OpenedRecord::Readable(bytes) => parse(&bytes).ok_or(io::ErrorKind::InvalidData)?.enabled,
        OpenedRecord::Unusable(_) => return Err(io::ErrorKind::InvalidData.into()),
        OpenedRecord::Absent if reads_shared_flags(root, from) => shared()?,
        OpenedRecord::Absent => BTreeSet::new(),
    };
    if enabled.is_empty() {
        return Ok(());
    }
    let (mut writer, _) = file(root, to).acquire(LIMIT, admits)?;
    writer.replace(&serde_json::to_vec_pretty(&Record::new(enabled)).map_err(io::Error::other)?)
}
