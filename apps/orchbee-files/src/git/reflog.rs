//! `git.reflog`: where a branch or HEAD was, when it got there and what moved it.

use super::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError},
    output::GitOutput,
    runner::{self, Limits},
};
use std::sync::Mutex;

/// One entry of a reference's log.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Entry {
    /// The commit the reference went to.
    pub(super) commit: String,
    /// When it went there, in seconds since the Unix epoch.
    pub(super) time: i64,
    /// What Git says moved it, such as `commit: Add a parser`.
    pub(super) message: String,
}

/// The newest `limit` entries of `reference`'s log, newest first. A reference that has no log, or
/// that does not exist, as HEAD's branch before its first commit, has none.
pub(super) fn entries(
    found: &Found,
    reference: &str,
    limit: usize,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<Entry>, GitError> {
    let mut command = found.command(Access::Read, None);
    command
        .args(["log", "--no-show-signature", "--walk-reflogs", "-z"])
        // The selector holds the entry's own time, which no placeholder names alone.
        .args(["--date=unix", "--format=%H%x00%gd%x00%gs"])
        .arg(format!("--max-count={limit}"))
        .args([reference, "--"]);
    let ran = runner::run(command, Vec::new(), limits, output)?;
    if ran.exited_with(128) && String::from_utf8_lossy(&ran.stderr).contains("bad revision") {
        return Ok(Vec::new());
    }
    let ran = ran.checked(Classifier::General)?;
    let text = String::from_utf8_lossy(&ran.stdout);
    let fields = text.split('\0').collect::<Vec<_>>();
    Ok(fields.chunks_exact(3).filter_map(entry).collect())
}

fn entry(fields: &[&str]) -> Option<Entry> {
    let [commit, selector, message] = fields else {
        return None;
    };
    let (_, time) = selector.strip_suffix('}')?.rsplit_once("@{")?;
    Some(Entry {
        commit: Some(*commit)
            .filter(|name| command::is_object_name(name))?
            .to_owned(),
        time: time.parse().ok()?,
        message: (*message).to_owned(),
    })
}
