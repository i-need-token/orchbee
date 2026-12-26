//! The record of icon choices in the Session folder: one opaque document the Server publishes
//! while it holds the store and reads back when it holds the store next. The Server owns its
//! meaning.
use super::{SessionStore, publish_private};
use crate::private_filesystem;
use std::io::{self, Read};

/// The record's file in the Session folder, beside its staging file.
pub(crate) const FILE: &str = "navigation-icons.json";
pub(crate) const PENDING: &str = "navigation-icons.pending";
/// The most bytes one record of icon choices holds: every picture of a full Session as base64,
/// and a row for each Project and Workspace.
pub const MAXIMUM_NAVIGATION_ICON_RECORD_BYTES: usize = 4 * 1024 * 1024;

impl SessionStore {
    /// Publishes `bytes` as the record of icon choices through a flushed staging file and an
    /// atomic replace; only the store's holder publishes it. `validate`, the Server's own reader,
    /// must admit the bytes first. A failure before the replace leaves the earlier record
    /// unchanged.
    pub fn publish_navigation_icons(
        &mut self,
        bytes: &[u8],
        validate: impl FnOnce(&[u8]) -> bool,
    ) -> io::Result<()> {
        self.held()?;
        if bytes.len() > MAXIMUM_NAVIGATION_ICON_RECORD_BYTES || !validate(bytes) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        publish_private(
            &self.directory.join(PENDING),
            &self.directory.join(FILE),
            bytes,
            "icon record",
        )
    }

    /// The record of icon choices, or `None` when the Session folder holds none. A file larger
    /// than the bound is refused with `FileTooLarge`.
    pub fn read_navigation_icons(&self) -> io::Result<Option<Vec<u8>>> {
        let mut file = match private_filesystem::open_snapshot_file(&self.directory.join(FILE)) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        let mut bytes = Vec::new();
        (&mut file)
            .take(MAXIMUM_NAVIGATION_ICON_RECORD_BYTES as u64 + 1)
            .read_to_end(&mut bytes)?;
        if bytes.len() > MAXIMUM_NAVIGATION_ICON_RECORD_BYTES {
            return Err(io::ErrorKind::FileTooLarge.into());
        }
        Ok(Some(bytes))
    }
}
