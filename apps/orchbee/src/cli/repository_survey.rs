//! The survey of the repositories in reach of a source, which `repository list` shows and the
//! Worktree commands look a repository up in. The Server reads them; nothing here runs Git or
//! keeps an answer.

use super::{
    Failure, FailureKind, command_interrupt::ArmedSignals, console_interrupt::SignalWatch, query,
    stage_reason_details,
};
use crate::{
    invocation::grammar::schemas::REPOSITORIES_FAILURE_ID,
    local_client::{GitFactsReadError, LocalClient},
};
use orchbee_connection_handshake::WORKTREE_SETS;
use orchbee_workbench_protocol::{
    RepositoriesFailure, RepositoriesOutcome, RepositoriesRequest, RepositoriesScope, Snapshot,
    WorktreeReference, WorktreeSource,
};
use std::time::{Duration, Instant};

/// How long one survey takes at most; the Server answers within six seconds.
const SURVEY: Duration = Duration::from_secs(8);

/// Refuses a Server that knows neither the survey nor a create or removal of several.
pub(super) fn served(client: &LocalClient) -> Result<(), Failure> {
    if client.server_serves(WORKTREE_SETS) {
        return Ok(());
    }
    Err(Failure::new(FailureKind::Incompatible)
        .details(stage_reason_details("capability", WORKTREE_SETS)))
}

/// Where to look for what is in reach of `source`.
pub(super) fn scope(source: WorktreeSource) -> RepositoriesScope {
    match source {
        WorktreeSource::Workspace { workspace_id } => RepositoriesScope::Workspace { workspace_id },
        WorktreeSource::WorkspaceDirectory { path, .. } | WorktreeSource::Directory { path } => {
            RepositoriesScope::Directory { path }
        }
    }
}

/// What one survey asks for.
pub(super) struct Survey {
    pub(super) scope: RepositoriesScope,
    pub(super) branches_like: Option<WorktreeReference>,
    pub(super) trust_repository: bool,
}

/// Asks a Server that is [`served`] once. An error leaves `client` without a connection.
pub(super) fn survey(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    asked: Survey,
    (deadline, signals): (Instant, &mut ArmedSignals),
) -> Result<RepositoriesOutcome, Failure> {
    signals.check_before(deadline)?;
    let result = client.repositories_before(
        RepositoriesRequest {
            protocol_version: snapshot.protocol_version,
            request_id: query::request_id()?,
            session_id: snapshot.session_id.clone(),
            scope: asked.scope,
            branches_like: asked.branches_like,
            trust_repository: asked.trust_repository,
        },
        deadline.min(Instant::now() + SURVEY),
        signals.poll_fd(),
    );
    signals.check_before(deadline)?;
    match result {
        Ok(result) => Ok(result.outcome),
        Err(error) => Err(match error {
            GitFactsReadError::Unavailable => {
                refusal(FailureKind::ServiceUnavailable, "session-unavailable")
            }
            GitFactsReadError::Timeout => refusal(FailureKind::Timeout, "read-timeout"),
            GitFactsReadError::Transport => refusal(FailureKind::TransportLoss, "connection-lost"),
            GitFactsReadError::Encoding | GitFactsReadError::Protocol => {
                refusal(FailureKind::ProtocolInvalid, "answer-invalid")
            }
        }),
    }
}

/// Why the Server could not say which repositories are in reach.
pub(super) fn failed(reason: RepositoriesFailure) -> Failure {
    match reason {
        RepositoriesFailure::Denied => refusal(FailureKind::Denied, "read-denied"),
        RepositoriesFailure::Unavailable => {
            refusal(FailureKind::ServiceUnavailable, "read-unavailable")
        }
        RepositoriesFailure::NotFound => refusal(FailureKind::NotFound, "source-not-found"),
        RepositoriesFailure::SourceChanged => {
            refusal(FailureKind::Rejected, "source-changed").mark_stale_view()
        }
        RepositoriesFailure::Timeout => refusal(FailureKind::Timeout, "read-timeout"),
    }
}

/// A refusal about the repositories in reach, or about one named in a command.
pub(super) fn refusal(kind: FailureKind, reason: &str) -> Failure {
    Failure::new(kind)
        .failure_schema(REPOSITORIES_FAILURE_ID)
        .details(stage_reason_details("repositories", reason))
}
