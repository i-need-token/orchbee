//! What a Server without `worktree-sets` has for a branch list and a form: it says where the
//! Workspace stands, then Git lists the checkouts of the repository there. Nothing attaches to a
//! terminal.
use super::{
    AsLocalIo, Duration, Instant, LocalClient, LocalOperationClock, LocalStream, ProtocolVersion,
    WorkbenchRequestId, WorktreeNotice, snapshot,
};
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use crate::workbench_state::worktree_launch::{Discovery, Survey};
use orchbee_tui::workbench_client::worktree_port::listing_failure;
use orchbee_workbench_protocol::{
    CurrentDirectoryOutcome, CurrentDirectoryRequest, WorkbenchDirectoryPath,
    WorkbenchWorktreeQuery, WorkbenchWorktreeQueryOutcome, WorktreeSource,
};

pub(super) struct Listing {
    pub(super) addressed: AddressedWorktreeSource,
    /// What Git reads; absent, the directory in which the Workspace stands.
    pub(super) source: Option<WorktreeSource>,
    pub(super) requests: [WorkbenchRequestId; 4],
}

/// The Server's `workbench.current-directory` answer for the addressed Workspace, the read the Web
/// and Desktop Clients make before they list its worktrees. A refused read is no answer; a lost or
/// malformed exchange has already retired this lane's connection.
fn current_directory(
    client: &mut LocalClient,
    addressed: &AddressedWorktreeSource,
    request_id: WorkbenchRequestId,
    deadline: Instant,
    clock: &LocalOperationClock,
    wake: &LocalStream,
) -> Result<Option<WorkbenchDirectoryPath>, WorktreeNotice> {
    let result = client
        .current_directory(
            CurrentDirectoryRequest {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: addressed.cache.session_id().clone(),
                workspace_id: addressed.workspace_id().clone(),
                // A row names a Workspace, not a Panel: its first terminal answers.
                panel: None,
                new_workspace: false,
            },
            deadline.min(clock.now() + Duration::from_secs(5)),
            Some(wake.as_local_io()),
        )
        .map_err(|_| WorktreeNotice::SourceUnavailable)?;
    Ok(match result.outcome {
        CurrentDirectoryOutcome::Observed { directory, .. } => Some(directory),
        CurrentDirectoryOutcome::Failed { .. } => None,
    })
}

pub(super) fn list(
    slot: &mut Option<LocalClient>,
    listing: Listing,
    deadline: Instant,
    clock: &LocalOperationClock,
    wake: &LocalStream,
) -> Result<Survey, WorktreeNotice> {
    let Listing {
        addressed,
        source,
        requests,
    } = listing;
    let client = slot.as_mut().ok_or(WorktreeNotice::SourceUnavailable)?;
    let [before, directory, query, after] = requests;
    let fresh =
        snapshot(client, before, deadline, clock, wake).ok_or(WorktreeNotice::SourceUnavailable)?;
    if !addressed.unchanged(&fresh) {
        return Err(WorktreeNotice::SourceChanged);
    }
    let source = match source {
        Some(source) => source,
        None => {
            let observed = current_directory(client, &addressed, directory, deadline, clock, wake)?;
            addressed
                .resolve(observed.as_ref())
                .ok_or(WorktreeNotice::SourceUnavailable)?
        }
    };
    let reply = client
        .query_worktrees(
            WorkbenchWorktreeQuery {
                protocol_version: ProtocolVersion,
                request_id: query,
                session_id: addressed.cache.session_id().clone(),
                source: source.clone(),
                trust_repository: false,
            },
            deadline.min(clock.now() + Duration::from_secs(5)),
            Some(wake.as_local_io()),
        )
        .map_err(|_| WorktreeNotice::ListingUnavailable)?;
    let failure = listing_failure(&reply.outcome);
    let WorkbenchWorktreeQueryOutcome::Found {
        session_id,
        workbench_revision,
        worker_id,
        source: found,
        entries,
    } = reply.outcome
    else {
        return Err(failure);
    };
    if session_id != *addressed.cache.session_id()
        || workbench_revision < addressed.cache.revision()
    {
        return Err(WorktreeNotice::SourceChanged);
    }
    let fresh =
        snapshot(client, after, deadline, clock, wake).ok_or(WorktreeNotice::SourceUnavailable)?;
    if !addressed.unchanged(&fresh) {
        return Err(WorktreeNotice::SourceChanged);
    }
    Survey::listed(
        addressed,
        source,
        Discovery {
            source: found,
            worker: worker_id,
            entries,
        },
    )
    .ok_or(WorktreeNotice::SourceChanged)
}
