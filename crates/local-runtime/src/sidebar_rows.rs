//! What an Agent's row in the TUI's sidebar shows at its end beside its title: one choice for all
//! rows, kept per computer in `internal/state/sidebar-rows.json` with nothing else. A TUI reads it
//! once as it starts and changes only what its person changed, under the record's lock, so TUIs that
//! run at once never undo each other's choice.
//!
//! Two installed versions may use the record at once, so it never migrates. A record this build
//! cannot use stays as it is, and a choice then lasts as long as the TUI it was made in.

use crate::{DataRoot, PrivateCache, StateRecord};
use serde::{Deserialize, Serialize};
use std::io;

const VERSION: u64 = 1;
const LIMIT: usize = 16 * 1024;
const RECORD: StateRecord = StateRecord::SidebarRows;

/// What every Agent's row shows at its end; the default is the title alone.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SidebarRowEnd {
    /// How long the Agent has been in its state.
    #[serde(default)]
    pub time: bool,
    /// Which Agent it is.
    #[serde(default)]
    pub agent: bool,
}

/// The choice kept for this computer, or the default where none is kept or can be read.
#[must_use]
pub fn sidebar_row_end(root: &DataRoot) -> SidebarRowEnd {
    PrivateCache::read_existing(&root.state(), RECORD.file_name(), LIMIT)
        .and_then(parse)
        .map(|record| record.row_end)
        .unwrap_or_default()
}

/// Applies `change` to the choice kept now and answers the choice kept from now on.
///
/// # Errors
/// The record is busy, unusable or cannot be written; it then stays as it was.
pub fn change_sidebar_row_end(
    root: &DataRoot,
    change: impl FnOnce(&mut SidebarRowEnd),
) -> io::Result<SidebarRowEnd> {
    let mut writer = PrivateCache::acquire_waiting(&root.state(), RECORD.name())?;
    let mut record = parse(writer.read(RECORD.file_name(), LIMIT)?)?;
    change(&mut record.row_end);
    let bytes = serde_json::to_vec_pretty(&record).map_err(io::Error::other)?;
    writer.replace(RECORD.file_name(), &bytes)?;
    Ok(record.row_end)
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Record {
    version: u64,
    /// Fields a later release added, kept unread and written back unchanged.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: serde_json::Map<String, serde_json::Value>,
    #[serde(default)]
    row_end: SidebarRowEnd,
}

/// The record in `bytes`, a new one where none exists yet.
fn parse(bytes: Option<Vec<u8>>) -> io::Result<Record> {
    let Some(bytes) = bytes else {
        return Ok(Record {
            version: VERSION,
            extensions: serde_json::Map::new(),
            row_end: SidebarRowEnd::default(),
        });
    };
    serde_json::from_slice(&bytes)
        .ok()
        .filter(|record: &Record| record.version == VERSION)
        .ok_or_else(|| io::ErrorKind::InvalidData.into())
}

#[cfg(test)]
mod tests;
