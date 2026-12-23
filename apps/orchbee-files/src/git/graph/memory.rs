//! What the last answers listed, so the next one can tell a Client what changed since the one it
//! holds, and read again only what is behind a file that changed. An answer is kept as Git listed
//! it, which costs far less than its commits, and until no Client has asked from it for half an
//! hour.

use super::{
    Digest,
    listing::{Head, Listing},
    logs::Stash,
};
use crate::git::reads::Remote;
use std::{
    collections::VecDeque,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

/// The answers remembered of one repository: several Clients may read it, and each asks again from
/// the last answer it took in, which others may have followed meanwhile.
const PER_REPOSITORY: usize = 8;
/// The most they take in all, in bytes.
const BYTES: usize = 32 * 1024 * 1024;
/// How long an answer nobody asks from stays.
const UNUSED: Duration = Duration::from_secs(30 * 60);

/// What one answer listed.
pub(super) struct Answer {
    /// The working tree's Git directory.
    pub(super) repository: PathBuf,
    pub(super) state: String,
    /// The most commits it was asked for.
    pub(super) commits: usize,
    /// Stands for the shallow boundary and the replaced objects, on which every commit's parents
    /// depend.
    pub(super) edge: Digest,
    pub(super) listing: Listing,
    pub(super) head: Head,
    /// The stashes and what stands for the log they were read from.
    pub(super) stashes: (Digest, Vec<Stash>),
    /// The remotes and what stands for the configuration they were read from.
    pub(super) remotes: (Digest, Vec<Remote>),
}

impl Answer {
    fn bytes(&self) -> usize {
        let stashes = self.stashes.1.iter();
        self.listing.bytes().len()
            + stashes
                .map(|stash| size_of::<Stash>() + stash.message.len())
                .sum::<usize>()
    }
}

/// The last answers of every repository, each with when it was used last, in that order.
#[derive(Default)]
pub(in crate::git) struct Memory(VecDeque<(Instant, Arc<Answer>)>);

impl Memory {
    /// The answer that `state` names, which counts as used.
    pub(super) fn recall(&mut self, repository: &Path, state: &str) -> Option<Arc<Answer>> {
        let at = self
            .0
            .iter()
            .position(|(_, answer)| answer.repository == repository && answer.state == state)?;
        let (_, answer) = self.0.remove(at)?;
        self.0.push_back((Instant::now(), Arc::clone(&answer)));
        Some(answer)
    }

    /// The answer of `repository` used last.
    pub(super) fn latest(&self, repository: &Path) -> Option<Arc<Answer>> {
        self.0
            .iter()
            .rfind(|(_, answer)| answer.repository == repository)
            .map(|(_, answer)| Arc::clone(answer))
    }

    /// Keeps `answer` as the one used last, and drops those used longest ago past the bounds.
    pub(super) fn keep(&mut self, answer: Answer) {
        self.0
            .retain(|(_, kept)| kept.repository != answer.repository || kept.state != answer.state);
        let same = |(_, kept): &&(Instant, Arc<Answer>)| kept.repository == answer.repository;
        if self.0.iter().filter(same).count() >= PER_REPOSITORY
            && let Some(at) = self.0.iter().position(|kept| same(&kept))
        {
            self.0.remove(at);
        }
        self.0.push_back((Instant::now(), Arc::new(answer)));
        let mut bytes = self.0.iter().map(|(_, kept)| kept.bytes()).sum::<usize>();
        while bytes > BYTES
            && let Some((_, dropped)) = self.0.pop_front()
        {
            bytes -= dropped.bytes();
        }
    }

    /// Drops the answers nobody asked from for long.
    pub(in crate::git) fn sweep(&mut self, now: Instant) {
        self.0
            .retain(|(used, _)| now.saturating_duration_since(*used) < UNUSED);
    }
}
