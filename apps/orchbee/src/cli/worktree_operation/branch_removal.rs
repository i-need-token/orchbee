//! Reads which branch a removal's checkout has before `--delete-branch` names it, and refuses,
//! before any effect, a branch Git may not delete or one whose unmerged commits `--force` did not
//! give up.
use crate::{
    cli::{Failure, FailureKind, command_interrupt::ArmedSignals, query},
    cli_outcome::stage_reason_details,
    local_client::{LocalClient, WorktreeRemovalFactsReadError},
};
use orchbee_connection_handshake::WORKTREE_BRANCH_REMOVAL;
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchWorkspaceId, WorktreeBranchDeletion, WorktreeRemovalFactsFailure,
    WorktreeRemovalFactsOutcome, WorktreeRemovalFactsRequest,
};
use std::time::{Duration, Instant};

/// How long the read may take; the Server answers within six seconds.
const READ: Duration = Duration::from_secs(8);

/// The branch the removal deletes, at the commit the read named.
pub(super) fn deletion(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    workspace_id: &WorkbenchWorkspaceId,
    force: bool,
    (deadline, signals): (Instant, &mut ArmedSignals),
) -> Result<WorktreeBranchDeletion, Failure> {
    if !client.server_serves(WORKTREE_BRANCH_REMOVAL) {
        return Err(
            Failure::new(FailureKind::Incompatible).details(stage_reason_details(
                "capability",
                "worktree-branch-removal",
            )),
        );
    }
    let request = WorktreeRemovalFactsRequest {
        protocol_version: snapshot.protocol_version,
        request_id: query::request_id()?,
        session_id: snapshot.session_id.clone(),
        workspace_id: workspace_id.clone(),
    };
    let result = client
        .worktree_removal_facts_before(
            request,
            deadline.min(Instant::now() + READ),
            signals.poll_fd(),
        )
        .map_err(|error| {
            Failure::new(match error {
                WorktreeRemovalFactsReadError::Unavailable => FailureKind::ServiceUnavailable,
                WorktreeRemovalFactsReadError::Timeout => FailureKind::Timeout,
                WorktreeRemovalFactsReadError::Transport => FailureKind::TransportLoss,
                WorktreeRemovalFactsReadError::Encoding
                | WorktreeRemovalFactsReadError::Protocol => FailureKind::ProtocolInvalid,
            })
        })?;
    let refused = |reason| {
        Failure::new(FailureKind::Rejected).details(stage_reason_details("branch-removal", reason))
    };
    match result.outcome {
        WorktreeRemovalFactsOutcome::Observed { branch: None, .. } => Err(refused("detached")),
        WorktreeRemovalFactsOutcome::Observed {
            branch: Some(branch),
            ..
        } => {
            if !branch.deletable {
                Err(refused("protected"))
            } else if !branch.merged && !force {
                Err(refused("unmerged"))
            } else {
                Ok(WorktreeBranchDeletion {
                    branch: branch.name,
                    tip: branch.tip,
                })
            }
        }
        WorktreeRemovalFactsOutcome::Failed { reason } => Err(match reason {
            WorktreeRemovalFactsFailure::Denied => Failure::new(FailureKind::Denied),
            WorktreeRemovalFactsFailure::NotFound => Failure::new(FailureKind::NotFound),
            WorktreeRemovalFactsFailure::Unavailable => {
                Failure::new(FailureKind::ServiceUnavailable)
                    .details(stage_reason_details("branch-removal", "unavailable"))
            }
            WorktreeRemovalFactsFailure::Timeout => Failure::new(FailureKind::Timeout),
            WorktreeRemovalFactsFailure::SourceChanged => refused("source-changed"),
        }),
    }
}
