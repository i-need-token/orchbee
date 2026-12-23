//! What two reference logs tell: the stash list, and the branches HEAD was on. HEAD's log is read
//! from its file, which takes no process; a reftable repository has no such file, so Git reads it.

use super::{MAXIMUM_SECONDS, Source, Tail, listing::References};
use crate::git::{
    command,
    errors::{Classifier, GitError},
    history, reflog, runner,
};
use orchbee_files_protocol::ErrorCode;
use serde::Serialize;
use std::collections::HashSet;

/// The most stashes an answer lists.
const STASHES: usize = 1000;
/// The most of a stash's message an answer carries.
const STASH_MESSAGE: usize = 16 * 1024;
/// How far back HEAD's log is read, in entries and in bytes of its file.
const VISIT_ENTRIES: usize = 1000;
const VISIT_BYTES: u64 = 512 * 1024;
/// The most visited branches an answer lists.
const VISITS: usize = 100;

/// One entry of the stash list.
#[derive(Clone, Serialize)]
pub(super) struct Stash {
    /// `n` of `stash@{n}`.
    index: u64,
    commit: String,
    /// The commit it was made on.
    pub(super) base: String,
    /// In milliseconds.
    time: i64,
    pub(super) message: String,
    /// The commit of its untracked files.
    #[serde(skip_serializing_if = "Option::is_none")]
    untracked: Option<String>,
}

/// The newest stashes, newest first. An entry that is no stash, or a list Git cannot read, as when
/// the last stash goes meanwhile, leaves the rest of the graph as it is.
pub(super) fn stashes(source: &Source<'_>) -> Result<Vec<Stash>, GitError> {
    let mut command = source.command();
    command
        .args(["-c", "i18n.logOutputEncoding=UTF-8", "log"])
        .args(["--no-show-signature", "--walk-reflogs", "-z"])
        .arg("--format=%H%x00%P%x00%ct%x00%gs")
        .arg(format!("--max-count={STASHES}"))
        .args(["refs/stash", "--"]);
    let ran = runner::run(command, Vec::new(), source.limits, source.output)?;
    let ran = match ran.checked(Classifier::General) {
        Err(error) if error.code == ErrorCode::GitFailed => return Ok(Vec::new()),
        ran => ran?,
    };
    let text = String::from_utf8_lossy(&ran.stdout);
    let fields = text.split('\0').collect::<Vec<_>>();
    Ok((0..)
        .zip(fields.chunks_exact(4))
        .filter_map(|(index, fields)| stash(index, fields))
        .collect())
}

fn stash(index: u64, fields: &[&str]) -> Option<Stash> {
    let [commit, parents, seconds, message] = fields else {
        return None;
    };
    let mut parents = parents.split(' ');
    let base = parents.next()?;
    // The second parent holds what was staged.
    let untracked = parents.nth(1);
    let named = [Some(*commit), Some(base), untracked];
    if !named.into_iter().flatten().all(command::is_object_name) {
        return None;
    }
    let seconds = seconds.parse::<i64>().unwrap_or_default();
    Some(Stash {
        index,
        commit: (*commit).to_owned(),
        base: base.to_owned(),
        time: seconds.clamp(-MAXIMUM_SECONDS, MAXIMUM_SECONDS) * 1000,
        message: history::cut(message, STASH_MESSAGE).0,
        untracked: untracked.map(str::to_owned),
    })
}

/// A local branch HEAD was on.
#[derive(Serialize)]
pub(super) struct Visit {
    name: String,
    /// When HEAD last came to it, in milliseconds.
    time: i64,
}

/// The local branches of `references` that HEAD was on in this working tree, the one it came to
/// last first, from its log. None where the log cannot be read, since nothing else rests on it.
pub(super) fn visited(source: &Source<'_>, references: &References<'_>) -> Vec<Visit> {
    let mut visits = Visits::new(references);
    if let Some(log) = Tail::read(&source.found.git_dir.join("logs/HEAD"), VISIT_BYTES) {
        let mut lines = log.bytes.split(|byte| *byte == b'\n').collect::<Vec<_>>();
        if log.size > VISIT_BYTES {
            // What was read starts inside a line.
            lines.remove(0);
        }
        let lines = lines.iter().rev().filter(|line| !line.is_empty());
        for line in lines.take(VISIT_ENTRIES) {
            if let Some((time, message)) = logged(line) {
                visits.take(time, &message);
            }
        }
    } else if source.reftable {
        let (found, limits, output) = (source.found, source.limits, source.output);
        let entries = reflog::entries(found, "HEAD", VISIT_ENTRIES, limits, output);
        for entry in entries.unwrap_or_default() {
            visits.take(entry.time, &entry.message);
        }
    }
    visits.end()
}

/// The time and the message of a log's `line`, which reads
/// `<old> <new> <name> <<address>> <seconds> <zone>` and, after a tab, the message.
fn logged(line: &[u8]) -> Option<(i64, String)> {
    let line = String::from_utf8_lossy(line);
    let (entry, message) = line.split_once('\t').unwrap_or((&line, ""));
    let time = entry.rsplit(' ').nth(1)?.parse().ok()?;
    Some((time, message.to_owned()))
}

/// Collects visits from a log read from its newest entry back.
struct Visits<'a> {
    references: &'a References<'a>,
    seen: HashSet<String>,
    visits: Vec<Visit>,
    /// The branch HEAD was on after the entry to take next.
    on: Option<String>,
    /// The time of the entry taken last.
    since: Option<i64>,
}

impl<'a> Visits<'a> {
    fn new(references: &'a References<'a>) -> Self {
        let current = references.current.map(|(name, _)| name);
        Self {
            references,
            seen: HashSet::new(),
            visits: Vec::new(),
            on: current
                .and_then(|name| name.strip_prefix("refs/heads/"))
                .map(str::to_owned),
            since: None,
        }
    }

    fn take(&mut self, time: i64, message: &str) {
        let moved = message
            .strip_prefix("checkout: moving from ")
            .and_then(|moved| moved.split_once(" to "));
        if let Some((from, to)) = moved {
            // No move led to a branch that was renamed, or begun without a commit, while HEAD was
            // on it. The first entry made there, which was taken before this one, tells when.
            if let Some(on) = self.on.take().filter(|on| on != to) {
                self.visit(&on, self.since.unwrap_or(time));
            }
            self.visit(to, time);
            self.on = Some(from.to_owned());
        }
        self.since = Some(time);
    }

    /// Adds `branch`, unless a later entry named it or it is no local branch now.
    fn visit(&mut self, branch: &str, time: i64) {
        let name = format!("refs/heads/{branch}");
        if self.visits.len() < VISITS
            && self.references.find(&name).is_some()
            && self.seen.insert(name.clone())
        {
            let time = time.clamp(-MAXIMUM_SECONDS, MAXIMUM_SECONDS) * 1000;
            self.visits.push(Visit { name, time });
        }
    }

    /// The visits, with the branch HEAD was on before every move: the oldest entry is the only
    /// sign of when it came there.
    fn end(mut self) -> Vec<Visit> {
        if let (Some(on), Some(since)) = (self.on.take(), self.since) {
            self.visit(&on, since);
        }
        self.visits
    }
}
