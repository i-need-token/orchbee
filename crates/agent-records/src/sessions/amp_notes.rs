//! The notes in which Amp keeps the thread it showed last:
//! `last-threads/<name>-interactive-session.json` in `~/.local/share/amp` and in the folder of each
//! account there, one named for a directory and one for a directory with a terminal.

use super::named;
use crate::{
    files::{folders, json_file, listed, modified},
    times::since,
};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

/// Every note, with its name and when it was written.
fn notes(home: &Path) -> impl Iterator<Item = (String, PathBuf, u64)> {
    let data = home.join(".local").join("share").join("amp");
    let accounts = folders(&data.join("accounts"));
    (std::iter::once(data).chain(accounts))
        .flat_map(|account| listed(&account.join("last-threads")))
        .filter_map(|(name, note, metadata)| Some((name, note, modified(&metadata)?)))
}

/// The thread in the newest note written since `instant` whose name `wanted` admits.
pub(super) fn noted(home: &Path, instant: u64, wanted: impl Fn(&str) -> bool) -> Option<String> {
    let (_, note) = notes(home)
        .filter(|(name, _, written)| wanted(name) && since(*written, instant))
        .map(|(_, note, written)| (written, note))
        .max()?;
    named(&json_file::<String>(&note)?)
}

/// What the notes are named by in place of `text`.
pub(super) fn digest(text: &str) -> String {
    let digest = Sha256::digest(text);
    digest[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
