//! Which conversation an Antigravity run has open, and where that conversation's transcripts lie,
//! from what Antigravity keeps in `~/.gemini/antigravity-cli`.
//!
//! Antigravity creates a conversation's presence lock, `presence/<id>.lock`, when the conversation
//! starts, at its first message or at once on `/clear` and `/fork`, never removes or writes it, and
//! holds it open and locked while it runs that conversation, also after `/resume` returns to an
//! older one. Every Antigravity process of the account shares that folder, so a run's conversation
//! is the one whose lock its own processes hold open: none before the first message, and nothing
//! while they hold several. Its transcripts are in `brain/<id>/.system_generated/logs`.

use crate::{RunAnchor, Unnamed, is_conversation_id, locks};
use std::path::{Path, PathBuf};

/// The conversation whose presence lock in `root`, Antigravity's folder, one of `processes` holds
/// open.
///
/// # Errors
///
/// [`Unnamed::NotStarted`] while they hold none, and [`Unnamed::NotFound`] while they hold several
/// or their open files cannot be read.
pub fn open_conversation(root: &Path, processes: &[RunAnchor]) -> Result<String, Unnamed> {
    let mut held =
        locks::held(&root.join("presence"), processes, |_| true).ok_or(Unnamed::NotFound)?;
    held.sort_unstable();
    held.dedup();
    match held.as_slice() {
        [] => Err(Unnamed::NotStarted),
        [id] => Ok(id.clone()),
        _ => Err(Unnamed::NotFound),
    }
}

/// Whether an Antigravity has the conversation `id` open now that holds its presence lock in `root`,
/// Antigravity's folder: only the first of several that open one gets it. macOS and Linux tell it
/// only of the processes `among`.
#[must_use]
pub fn taken(root: &Path, id: &str, among: &[RunAnchor]) -> bool {
    is_conversation_id(id) && locks::taken(&root.join("presence").join(format!("{id}.lock")), among)
}

/// The transcripts of the conversation whose folder in `brain` is `folder`, the full one first.
pub fn transcripts(folder: &Path) -> impl Iterator<Item = PathBuf> + use<> {
    let logs = folder.join(".system_generated").join("logs");
    ["transcript_full.jsonl", "transcript.jsonl"]
        .into_iter()
        .map(move |name| logs.join(name))
}
