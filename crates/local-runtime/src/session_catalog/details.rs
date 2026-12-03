//! A Session's details, `sessions/<session>/details.json`: the display name a person gives it and
//! when `session create` made it. The name stays the Session's identity, its folder and runtime
//! name; the display name is only shown, in any language. A Session whose details hold that time
//! keeps its own settings from the start, while one made otherwise reads the copies every Session
//! shared until it writes its own (`record_migration::reads_shared_copies`).

use crate::{
    DataRoot, OpenedRecord, SessionName, VersionedFile, VersionedRecord,
    record_migration::SESSION_DETAILS_LIMIT as LIMIT,
};
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering,
    io,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

/// The most characters a Session's display name holds.
pub const SESSION_LABEL_LIMIT: usize = 64;

/// A Session's display name: 1 to [`SESSION_LABEL_LIMIT`] characters, not only spaces, and no
/// control characters.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SessionLabel(String);

impl SessionLabel {
    /// The display name `value` spells, or `None` when it breaks the rule.
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        let valid = !value.trim().is_empty()
            && value.chars().count() <= SESSION_LABEL_LIMIT
            && !value.chars().any(char::is_control);
        valid.then(|| Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Record {
    version: u64,
    /// Fields a later release added, kept unread and written back unchanged.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: serde_json::Map<String, serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    label: Option<String>,
    /// When `session create` made the Session, in milliseconds since the Unix epoch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    created: Option<u64>,
}

impl Record {
    fn new(label: Option<&SessionLabel>, created: Option<u64>) -> Self {
        Self {
            version: VersionedRecord::SessionDetails.current_version(),
            extensions: serde_json::Map::new(),
            label: label.map(|label| label.as_str().to_owned()),
            created,
        }
    }
}

/// What a listing shows of one Session's details.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Details {
    pub(crate) label: Option<String>,
    /// When the Session was made, in milliseconds since the Unix epoch: as `session create`
    /// recorded it, or else when its folder was created, where the file system keeps that.
    pub(crate) created: Option<u64>,
}

impl Details {
    /// The listing order after `default`: the Session made first comes first, a Session whose
    /// creation time is unknown after every other, and the name settles the rest.
    pub(crate) fn order(&self, name: &str, other: &Self, other_name: &str) -> Ordering {
        match (self.created, other.created) {
            (Some(left), Some(right)) => left.cmp(&right),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => Ordering::Equal,
        }
        .then_with(|| {
            name.to_ascii_lowercase()
                .cmp(&other_name.to_ascii_lowercase())
        })
    }
}

fn parse(bytes: &[u8]) -> Option<Record> {
    let record: Record = serde_json::from_slice(bytes).ok()?;
    let current = record.version == VersionedRecord::SessionDetails.current_version();
    let label = record
        .label
        .as_deref()
        .is_none_or(|label| SessionLabel::parse(label).is_some());
    (current && label).then_some(record)
}

fn admits(bytes: &[u8]) -> bool {
    parse(bytes).is_some()
}

fn file(root: &DataRoot, session: &SessionName) -> VersionedFile {
    VersionedFile::session(root.clone(), VersionedRecord::SessionDetails, session)
}

/// Reads `session`'s details, whose folder is `folder`, without a lock or creating anything. A
/// missing, invalid or unusable record shows no display name, and the folder's creation time
/// stands in for the time.
pub(crate) fn read(root: &DataRoot, session: &SessionName, folder: &Path) -> Details {
    let record = match file(root, session).read(LIMIT, admits) {
        Ok(OpenedRecord::Readable(bytes)) => parse(&bytes),
        _ => None,
    };
    let (label, created) = record.map_or((None, None), |record| (record.label, record.created));
    Details {
        label,
        created: created.or_else(|| folder_created(folder)),
    }
}

/// `session`'s display name alone, as [`read`] reads it.
pub(crate) fn label(root: &DataRoot, session: &SessionName) -> Option<SessionLabel> {
    let record = match file(root, session).read(LIMIT, admits) {
        Ok(OpenedRecord::Readable(bytes)) => parse(&bytes)?,
        _ => return None,
    };
    record.label.as_deref().and_then(SessionLabel::parse)
}

fn folder_created(folder: &Path) -> Option<u64> {
    let created = std::fs::metadata(folder).ok()?.created().ok()?;
    milliseconds(created)
}

fn milliseconds(time: SystemTime) -> Option<u64> {
    u64::try_from(time.duration_since(UNIX_EPOCH).ok()?.as_millis()).ok()
}

/// Records the details of the Session `session create` makes now: its display name, when given,
/// and the time. A Session that already holds details refuses it as `AlreadyExists`.
pub(crate) fn create(
    root: &DataRoot,
    session: &SessionName,
    label: Option<&SessionLabel>,
) -> io::Result<()> {
    let (mut writer, opened) = file(root, session).acquire(LIMIT, admits)?;
    if !matches!(opened?, OpenedRecord::Absent) {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    let record = Record::new(label, milliseconds(SystemTime::now()));
    writer.replace(&serde_json::to_vec_pretty(&record).map_err(io::Error::other)?)
}

/// Sets `session`'s display name, or removes it for `None`, and keeps the rest of its details;
/// answers whether it changed. A record this build cannot use is refused as `InvalidData` and
/// stays as it is.
pub(crate) fn set_label(
    root: &DataRoot,
    session: &SessionName,
    label: Option<&SessionLabel>,
) -> io::Result<bool> {
    let (mut writer, opened) = file(root, session).acquire(LIMIT, admits)?;
    let mut record = match opened? {
        OpenedRecord::Absent => Record::new(None, None),
        OpenedRecord::Readable(bytes) => parse(&bytes).ok_or(io::ErrorKind::InvalidData)?,
        OpenedRecord::Unusable(_) => return Err(io::ErrorKind::InvalidData.into()),
    };
    if record.label.as_deref() == label.map(SessionLabel::as_str) {
        return Ok(false);
    }
    record.label = label.map(|label| label.as_str().to_owned());
    writer.replace(&serde_json::to_vec_pretty(&record).map_err(io::Error::other)?)?;
    Ok(true)
}
