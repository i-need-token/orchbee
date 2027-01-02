//! Which conversation a Letta Code shows. Each run begins a log as it starts and names it for that
//! moment, `~/.letta/logs/debug/<agent>/<begun>-<random>.log`. There it notes the conversation of
//! every message, and every one that comes to its screen but the one an agent begins with. That one
//! is told by the note of the last conversation in its directory, which the Lettas there share.

use super::super::session_stores::{letta_folders, letta_last, letta_noted};
use crate::{
    RunProbe,
    files::listed,
    times::{since, unix_milliseconds},
};
use std::{collections::BTreeMap, path::Path};

/// How long after its start a run may take to begin its log.
const BEGINNING_MILLISECONDS: u64 = 15_000;

/// Another run that started so shortly before a log began may have begun it too, and then no log
/// tells.
pub(super) fn read(home: &Path, probe: &RunProbe) -> Option<String> {
    let started = unix_milliseconds(probe.anchor.created)?;
    let mut logs: BTreeMap<(u64, String), Vec<_>> = BTreeMap::new();
    // One that goes over to another agent goes on under the same name in that one's folder.
    for (name, log, _) in letta_folders(home).iter().flat_map(|folder| listed(folder)) {
        if let Some(begun) = begun(&name).filter(|begun| begins(started, *begun)) {
            logs.entry((begun, name)).or_default().push(log);
        }
    }
    let noted = || {
        (!probe.shared_directory)
            .then(|| letta_last(probe.directory.as_deref()?))
            .flatten()
    };
    // A person may have turned the logs off.
    let Some(((begun, _), own)) = logs.pop_first() else {
        return noted().map(|(_, session)| session);
    };
    let others = || (probe.others.iter()).filter_map(|other| unix_milliseconds(other.created));
    if !logs.is_empty() || others().any(|other| begins(other, begun)) {
        return None;
    }
    let shown = letta_noted(own).into_iter().max();
    let unnamed = noted().filter(|(written, session)| {
        (shown.as_ref()).is_none_or(|shown| *written > shown.at && session.starts_with("default:"))
    });
    unnamed
        .map(|(_, session)| session)
        .or(shown.map(|shown| shown.session))
}

/// When the log `name` began, in Unix milliseconds.
fn begun(name: &str) -> Option<u64> {
    name.strip_suffix(".log")?.split_once('-')?.0.parse().ok()
}

/// Whether a run that `started` may have begun a log at `begun`.
fn begins(started: u64, begun: u64) -> bool {
    since(begun, started) && begun <= started.saturating_add(BEGINNING_MILLISECONDS)
}
