//! One notification per Agent state on this computer. Before a Client raises a notification about
//! an Agent, a TUI and a desktop window alike, it claims the state in `internal/notified/` of its
//! data root, and only the Client whose claim creates the state's file raises it. Every Client
//! names a state alike, whether it reads the Agent through the Session it shows, a Session in the
//! background or another machine, so whichever claims first notifies. A claim that cannot be made
//! counts as won, since a second notification costs less than a missing one. Desktop Main claims
//! the same way for its window. Each process removes the claims older than a day, at most once an
//! hour.

use crate::{
    DataRoot, data_root::create_state_directory, digest_hex::lower_hex, private_filesystem,
};
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::Path,
    sync::Mutex,
    time::{Duration, Instant, SystemTime},
};

/// One state of one Agent, as every Client of this computer names it: the terminal's
/// Presentation, the incarnation that hosts it, and the Server's sequence, which advances whenever
/// the Agent's label or state changes. Its text is
/// `<presentation>\0<generation>:<host epoch>:<host terminal>\0<sequence>`, the sequence in
/// decimal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NotificationEvent(String);

impl NotificationEvent {
    pub fn new(
        presentation_id: &str,
        generation: &str,
        host_epoch: &str,
        host_terminal_id: &str,
        sequence: u64,
    ) -> Self {
        Self(format!(
            "{presentation_id}\0{generation}:{host_epoch}:{host_terminal_id}\0{sequence}"
        ))
    }

    /// The claim's file name: the first 32 lowercase hexadecimal digits of the text's SHA-256.
    fn file_name(&self) -> String {
        let mut name = lower_hex(&Sha256::digest(self.0.as_bytes()));
        name.truncate(32);
        name
    }
}

/// How long a claim stays: far longer than any two Clients take to raise one state.
const KEPT: Duration = Duration::from_secs(24 * 60 * 60);
/// How often one process removes the claims older than [`KEPT`].
const PRUNE_EVERY: Duration = Duration::from_secs(60 * 60);
static PRUNED: Mutex<Option<Instant>> = Mutex::new(None);

/// Whether this Client raises the notification about `event`: false only when another Client of
/// `root` claimed it first.
pub fn claim_notification(root: &DataRoot, event: &NotificationEvent) -> bool {
    let folder = root.notified();
    let claimed = create_state_directory(&folder).and_then(|_pins| {
        private_filesystem::open_file(&folder.join(event.file_name()), true, true).map(drop)
    });
    prune(&folder);
    !claimed.is_err_and(|error| error.kind() == io::ErrorKind::AlreadyExists)
}

/// Removes the claims older than [`KEPT`] once [`PRUNE_EVERY`] has passed since this process last
/// did; an entry that cannot be read or removed stays.
fn prune(folder: &Path) {
    let now = Instant::now();
    {
        let Ok(mut pruned) = PRUNED.lock() else {
            return;
        };
        if pruned.is_some_and(|at| now.duration_since(at) < PRUNE_EVERY) {
            return;
        }
        *pruned = Some(now);
    }
    let (Ok(entries), Some(cutoff)) = (fs::read_dir(folder), SystemTime::now().checked_sub(KEPT))
    else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let old = entry.metadata().is_ok_and(|metadata| {
            metadata.is_file() && metadata.modified().is_ok_and(|modified| modified < cutoff)
        });
        if old {
            let _ = private_filesystem::remove_file(&entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::NotificationEvent;

    /// Desktop Main hashes the same text to name the same claim, so its windows and the TUI claim
    /// one state under one name.
    #[test]
    fn a_claim_is_named_by_the_digest_of_its_text() {
        assert_eq!(
            NotificationEvent::new("p", "g", "e", "t", 7).file_name(),
            "cbe8ec65f465d3abcbcd9d6d9e8f5de7"
        );
    }
}
