//! Reads which branch each checkout of a removal has before `--delete-branch` names it, and refuses,
//! before any effect, a branch Git may not delete or one whose unmerged commits `--force` did not
//! give up. Of several worktrees, one whose branch nothing could delete keeps it while the others'
//! go.
use crate::{
    cli::{Failure, FailureKind, command_interrupt::ArmedSignals, query},
    cli_outcome::stage_reason_details,
    local_client::{GitFactsReadError, LocalClient},
};
use orchbee_connection_handshake::WORKTREE_BRANCH_REMOVAL;
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorktreeBranchDeletion,
    WorktreeReference, WorktreeRemovalFactsFailure, WorktreeRemovalFactsOutcome,
    WorktreeRemovalFactsRequest, WorktreeSetRemoval, repository_name,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// How long one read may take; the Server answers within six seconds.
const READ: Duration = Duration::from_secs(8);

/// What `--delete-branch` comes to for one checkout.
enum Judged {
    Delete(WorktreeBranchDeletion),
    /// Nothing could delete it, whatever the command says.
    Keep(Option<WorktreeReference>, &'static str),
    /// It has commits that `--force` has to give up.
    Unmerged,
}

/// A branch that stays although `--delete-branch` was given.
pub(super) struct KeptBranch {
    path: WorkbenchDirectoryPath,
    branch: Option<WorktreeReference>,
    reason: &'static str,
}

impl KeptBranch {
    pub(super) fn document(&self) -> Value {
        json!({"path": self.path, "branch": self.branch, "reason": self.reason})
    }
}

/// Reads on one connection, for one removal.
pub(super) struct Reads<'a> {
    pub(super) client: &'a mut LocalClient,
    pub(super) snapshot: &'a Snapshot,
    /// None where no Workspace has the worktrees.
    pub(super) workspace_id: Option<&'a WorkbenchWorkspaceId>,
    pub(super) force: bool,
    pub(super) deadline: Instant,
    pub(super) signals: &'a mut ArmedSignals,
}

impl Reads<'_> {
    /// The branch that goes with `checkout`, or without it with the Workspace's own, at the commit
    /// the read named.
    pub(super) fn deletion(
        &mut self,
        checkout: Option<&WorkbenchDirectoryPath>,
    ) -> Result<WorktreeBranchDeletion, Failure> {
        match self.judged(checkout)? {
            Judged::Delete(deletion) => Ok(deletion),
            Judged::Keep(_, reason) => Err(refused(reason, &[])),
            Judged::Unmerged => Err(refused("unmerged", &[])),
        }
    }

    /// Each of the worktrees `held` with the branch that goes with it, and those that stay.
    pub(super) fn deletions(
        &mut self,
        held: Vec<WorkbenchDirectoryPath>,
    ) -> Result<(Vec<WorktreeSetRemoval>, Vec<KeptBranch>), Failure> {
        let (mut members, mut kept, mut unmerged) = (vec![], vec![], vec![]);
        for path in held {
            let delete_branch = match self.judged(Some(&path))? {
                Judged::Delete(deletion) => Some(deletion),
                Judged::Keep(branch, reason) => {
                    kept.push(KeptBranch {
                        path: path.clone(),
                        branch,
                        reason,
                    });
                    None
                }
                Judged::Unmerged => {
                    unmerged.push(path.clone());
                    None
                }
            };
            members.push(WorktreeSetRemoval {
                path,
                delete_branch,
            });
        }
        if !unmerged.is_empty() {
            return Err(refused("unmerged", &unmerged));
        }
        if kept.len() == members.len() {
            let reason = kept
                .iter()
                .map(|kept| kept.reason)
                .find(|reason| *reason == PROTECTED)
                .unwrap_or(DETACHED);
            let paths: Vec<_> = members.into_iter().map(|member| member.path).collect();
            return Err(refused(reason, &paths));
        }
        Ok((members, kept))
    }

    fn judged(&mut self, checkout: Option<&WorkbenchDirectoryPath>) -> Result<Judged, Failure> {
        if !self.client.server_serves(WORKTREE_BRANCH_REMOVAL) {
            return Err(
                Failure::new(FailureKind::Incompatible).details(stage_reason_details(
                    "capability",
                    "worktree-branch-removal",
                )),
            );
        }
        let request = WorktreeRemovalFactsRequest {
            protocol_version: self.snapshot.protocol_version,
            request_id: query::request_id()?,
            session_id: self.snapshot.session_id.clone(),
            workspace_id: self.workspace_id.cloned(),
            checkout: checkout.cloned(),
        };
        let result = self
            .client
            .worktree_removal_facts_before(
                request,
                self.deadline.min(Instant::now() + READ),
                self.signals.poll_fd(),
            )
            .map_err(|error| {
                Failure::new(match error {
                    GitFactsReadError::Unavailable => FailureKind::ServiceUnavailable,
                    GitFactsReadError::Timeout => FailureKind::Timeout,
                    GitFactsReadError::Transport => FailureKind::TransportLoss,
                    GitFactsReadError::Encoding | GitFactsReadError::Protocol => {
                        FailureKind::ProtocolInvalid
                    }
                })
            })?;
        match result.outcome {
            WorktreeRemovalFactsOutcome::Observed { branch: None, .. } => {
                Ok(Judged::Keep(None, DETACHED))
            }
            WorktreeRemovalFactsOutcome::Observed {
                branch: Some(branch),
                ..
            } => Ok(if !branch.deletable {
                Judged::Keep(Some(branch.name), PROTECTED)
            } else if !branch.merged && !self.force {
                Judged::Unmerged
            } else {
                Judged::Delete(WorktreeBranchDeletion {
                    branch: branch.name,
                    tip: branch.tip,
                })
            }),
            WorktreeRemovalFactsOutcome::Failed { reason } => Err(match reason {
                WorktreeRemovalFactsFailure::Denied => Failure::new(FailureKind::Denied),
                WorktreeRemovalFactsFailure::Unavailable => {
                    Failure::new(FailureKind::ServiceUnavailable)
                        .details(stage_reason_details("branch-removal", "unavailable"))
                }
                WorktreeRemovalFactsFailure::Timeout => Failure::new(FailureKind::Timeout),
                WorktreeRemovalFactsFailure::NotFound
                | WorktreeRemovalFactsFailure::SourceChanged => refused("source-changed", &[]),
            }),
        }
    }
}

const DETACHED: &str = "detached";
const PROTECTED: &str = "protected";

/// Refuses the removal for `reason`, naming the repositories of `worktrees` where it is about some
/// of several.
fn refused(reason: &str, worktrees: &[WorkbenchDirectoryPath]) -> Failure {
    let mut details = stage_reason_details("branch-removal", reason);
    if !worktrees.is_empty() {
        let names: Vec<_> = worktrees.iter().map(repository_name).collect();
        details.insert("repositories".to_owned(), json!(names));
    }
    Failure::new(FailureKind::Rejected).details(details)
}
