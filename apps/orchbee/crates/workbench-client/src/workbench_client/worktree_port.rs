//! The port through which the UI drives Worktree queries and operations: the jobs it submits, the
//! replies it takes, and the lane that carries one job at a time to the Server.

// module-layer: workflow

use crate::workbench_state::worktree_launch::addressed::{
    AddressedWorktreeSource, SidebarDiscovery,
};
use crate::workbench_state::worktree_launch::{
    Discovery, Origin, Plan, WorktreeNotice, WorktreeToken,
};
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchDirectoryPath, WorkbenchRequestId, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeQueryOutcome, WorktreeListStage, WorktreeQueryFailure, WorktreeSource,
};
use std::{io, time::Instant};

/// The single exchange whose receipt is settling; Read never submits a mutation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Exchange {
    Start,
    Read,
    Resume,
}
pub(super) enum Action {
    SidebarQuery {
        episode: u64,
        source: Box<AddressedWorktreeSource>,
    },
    Query {
        token: WorktreeToken,
        source: WorktreeSource,
        origin: Box<Origin>,
    },
    Start(Box<Plan>),
    Read(Box<Plan>),
    Resume {
        plan: Box<Plan>,
        expected_attempt: u32,
    },
}
pub(super) struct Job {
    pub(crate) action: Action,
    pub(crate) requests: [WorkbenchRequestId; 6],
    pub(crate) deadline: Instant,
    /// `worktrees.directory` from the applied Server configuration snapshot at submission.
    pub(crate) configured_root: ConfiguredRoot,
}
/// The Client never reads `config.toml`; an unapplied or unusable snapshot value stays unavailable.
pub(super) type ConfiguredRoot = Result<Option<WorkbenchDirectoryPath>, WorktreeNotice>;
pub(super) enum Reply {
    SidebarQuery {
        episode: u64,
        result: Result<Box<SidebarDiscovery>, WorktreeNotice>,
    },
    Query {
        token: WorktreeToken,
        result: Result<Discovery, WorktreeNotice>,
    },
    Operation {
        operation: WorkbenchRequestId,
        exchange: Exchange,
        result: Result<WorkbenchWorktreeOutcome, bool>,
        snapshot: Option<Snapshot>,
    },
}

/// The lane that carries one Worktree job at a time; the UI polls it and never waits on it, apart
/// from closing it.
pub(super) trait WorktreeLane {
    /// No job is in flight and no reply waits.
    fn idle(&self) -> bool;
    /// Hands `job` to the lane; refused while another job or its reply is pending, or once the lane
    /// stopped or failed.
    fn submit(&self, job: Job) -> bool;
    /// The reply to the last job, once.
    fn take(&self) -> Option<Reply>;
    /// The lane can carry no further job.
    fn failed(&self) -> bool;
    /// Stops the lane and waits for it to end; false when it ended in a fault.
    fn close(&mut self) -> bool;
    /// Stops admission and wakes the lane without waiting.
    fn request_stop(&mut self);
    /// Process exit: observes the lane's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
}

/// Names the one listing failure a person can act on directly: Git's refusal of a directory outside
/// a repository, which is exit status 128 at the probe, the same rule the Server applies. Any other
/// probe failure, including one without an exit status, is transient and stays generic.
pub(super) fn listing_failure(outcome: &WorkbenchWorktreeQueryOutcome) -> WorktreeNotice {
    match outcome {
        WorkbenchWorktreeQueryOutcome::Failed {
            reason:
                WorktreeQueryFailure::GitFailed {
                    stage: WorktreeListStage::Probe,
                    status: Some(128),
                },
        } => WorktreeNotice::NotRepository,
        _ => WorktreeNotice::ListingUnavailable,
    }
}
pub(super) fn configured_root(directory: Option<&str>) -> ConfiguredRoot {
    directory
        .map(WorkbenchDirectoryPath::parse)
        .transpose()
        .map_err(|_| WorktreeNotice::ConfigurationUnavailable)
}
