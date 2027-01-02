//! Answers the status of each worktree in a folder that holds one of every repository a feature
//! needs, and of the one folder asked about where the Workspace's folder holds no such worktrees.

use super::{
    JobOutcome, OwnerReport, checkouts::Checkouts, checkouts::worktrees_in, owner_report,
    status::Question, together,
};
use orchbee_capability_node_protocol::{WorktreeLineChanges, WorktreeMemberStatus};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, atomic::AtomicBool},
    time::Instant,
};

/// The most worktrees one folder answers for.
const MAXIMUM_MEMBERS: usize = 8;

pub(super) struct FolderStatus {
    folder: PathBuf,
    /// What is asked about where `folder` holds no worktrees.
    directory: PathBuf,
    counted: bool,
    checkouts: Arc<Checkouts>,
}

impl FolderStatus {
    pub(super) fn new(
        folder: &Path,
        directory: &Path,
        counted: bool,
        checkouts: &Arc<Checkouts>,
    ) -> Self {
        Self {
            folder: folder.to_owned(),
            directory: directory.to_owned(),
            counted,
            checkouts: Arc::clone(checkouts),
        }
    }

    pub(super) fn answer(&self, cancel: &AtomicBool, deadline: Instant) -> OwnerReport {
        let ask = |directory: &Path| {
            Question::new(directory, self.counted, &self.checkouts).answer(cancel, deadline)
        };
        let members = worktrees_in(&self.folder, MAXIMUM_MEMBERS);
        if members.is_empty() {
            return ask(&self.directory);
        }
        let (mut answered, mut unproven) = (Vec::new(), Vec::new());
        let reports = together::each(&members, |(_, root)| ask(root));
        for ((folder, _), report) in members.into_iter().zip(reports) {
            if !report.child_reaped || report.outcome == JobOutcome::Cancelled {
                unproven.push(report);
                continue;
            }
            // One that Git does not answer for is still one of them.
            let (status, changes) = match report.outcome {
                JobOutcome::StatusCompleted { status, .. } => (status, None),
                JobOutcome::StatusWithChangesCompleted {
                    status, changes, ..
                } => (status, changes),
                _ => (Vec::new(), None),
            };
            answered.push(WorktreeMemberStatus {
                folder,
                status,
                changes: changes.map(|changes| WorktreeLineChanges {
                    added: changes.added,
                    removed: changes.removed,
                }),
            });
        }
        if unproven.is_empty() {
            owner_report(JobOutcome::FolderStatusCompleted(answered))
        } else {
            together::ended(unproven)
        }
    }
}

#[cfg(test)]
mod tests;
