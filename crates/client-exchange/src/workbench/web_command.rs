//! Submits one web page command a Client sends, `content.web.open`, `content.web.set-machine`,
//! `content.web.set-profile`, `browser-profile.create` or `browser-profile.delete`, and checks
//! that its outcome answers it: the correlated request, a committed revision that succeeds the
//! expected one or a revision that stays where it was, either of them later once a moved page
//! passed its leave check, and the identities the command named. It sends only what the caller
//! admitted for a Server that lists `workbench-web-pages`, and `workbench-local-pages` for a page
//! at a file, and it does not authorize replay after unknown delivery.

use crate::time::Instant;
use std::{fmt, io};

use orchbee_workbench_protocol::{
    WebContentPlacement, WebContentPlacementFallback, WorkbenchAction, WorkbenchBrowserProfileId,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason,
    WorkbenchContentId, WorkbenchPanelId, WorkbenchRejectionReason, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchWebOpenDestination, WorkbenchWireError,
    read_workbench_response, write_workbench_request,
};

use crate::{Exchange, ExchangeAttempt, Exchanges};

impl<X: Exchange> Exchanges<X> {
    pub fn submit_workbench_web_command(
        &mut self,
        request: WorkbenchWebCommandRequest,
        deadline: Instant,
    ) -> WorkbenchWebCommandSubmission {
        use WorkbenchWebCommandNotSubmitted as NotSubmitted;
        use WorkbenchWebCommandOutcomeUnknownReason as Unknown;
        let command = request.0;
        let request_id = command.request_id.clone();
        let mut frame = Vec::new();
        if let Err(error) =
            write_workbench_request(&mut frame, &WorkbenchRequest::Command(command.clone()))
        {
            return WorkbenchWebCommandSubmission::DefinitelyNotSubmitted(
                NotSubmitted::RequestEncoding(error),
            );
        }
        let deadline = match self.submission_deadline_before(deadline) {
            Ok(deadline) => deadline,
            Err(error) => {
                return WorkbenchWebCommandSubmission::DefinitelyNotSubmitted(
                    NotSubmitted::RequestNotSubmitted(error),
                );
            }
        };
        if !self.connection.is_connected() {
            return WorkbenchWebCommandSubmission::DefinitelyNotSubmitted(
                NotSubmitted::ConnectionUnavailable,
            );
        }
        let reason = match self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io))
        {
            ExchangeAttempt::Result(WorkbenchResponse::Command(result))
                if result.request_id != request_id =>
            {
                Unknown::CorrelationMismatch {
                    expected: request_id.clone(),
                    received: result.request_id,
                }
            }
            ExchangeAttempt::Result(WorkbenchResponse::Command(result)) => {
                match classify_web_outcome(&command, result.outcome) {
                    Ok(submission) => return submission,
                    Err(reason) => reason,
                }
            }
            ExchangeAttempt::Result(_) => Unknown::UnexpectedResponse,
            ExchangeAttempt::NotSubmitted(error) => {
                return WorkbenchWebCommandSubmission::DefinitelyNotSubmitted(
                    NotSubmitted::RequestNotSubmitted(error),
                );
            }
            ExchangeAttempt::WriteFailed(error) => Unknown::Write(error),
            ExchangeAttempt::ReadFailed(error) => Unknown::Response(error),
            ExchangeAttempt::ReadDeadline(error) => Unknown::ResponseDeadline(error),
        };
        let write_error = match &reason {
            Unknown::Write(error) => Some(error),
            _ => None,
        };
        self.forget_connection_after_unknown(write_error);
        WorkbenchWebCommandSubmission::OutcomeUnknown { request_id, reason }
    }
}

/// A command this exchange admits: one of the web page commands a Client sends. Only the page
/// host sends `content.web.update` and `browser-profile.delete-complete`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchWebCommandRequest(WorkbenchCommand);

impl WorkbenchWebCommandRequest {
    pub const fn command(&self) -> &WorkbenchCommand {
        &self.0
    }
}

impl TryFrom<WorkbenchCommand> for WorkbenchWebCommandRequest {
    type Error = WorkbenchCommand;
    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(
            command.action,
            WorkbenchAction::WebContentOpen { .. }
                | WorkbenchAction::WebContentSetMachine { .. }
                | WorkbenchAction::WebContentSetProfile { .. }
                | WorkbenchAction::BrowserProfileCreate { .. }
                | WorkbenchAction::BrowserProfileDelete { .. }
        ) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchWebCommandPrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

/// What a web page command did.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchWebCommandCommit {
    /// The new page sits in `panel_id` of `tab_id` in `terminal_context_id`, shown as `placed`;
    /// `fallback` says why `beside` became a new Tab after the caller's.
    WebContentOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        placed: WebContentPlacement,
        fallback: Option<WebContentPlacementFallback>,
    },
    /// The Area or the floating window the page would join already shows it here, so nothing
    /// changed at the expected revision.
    WebContentExisting {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    /// The page runs on the machine, or uses the profile, the command named.
    WebContentUpdated { revision: WorkbenchRevision },
    BrowserProfileCreated {
        revision: WorkbenchRevision,
        profile_id: WorkbenchBrowserProfileId,
    },
    /// The profile is deleting: marked at the successor revision, or already deleting at the
    /// expected one, which asks the page host to clear its logins again.
    BrowserProfileDeleting { revision: WorkbenchRevision },
    /// Nothing changed at the expected revision: the page already runs on that machine or uses
    /// that profile.
    Unchanged { revision: WorkbenchRevision },
}

#[derive(Debug)]
pub enum WorkbenchWebCommandSubmission {
    DefinitelyNotSubmitted(WorkbenchWebCommandNotSubmitted),
    DefinitePrecommit(WorkbenchWebCommandPrecommit),
    Committed(WorkbenchWebCommandCommit),
    OutcomeUnknown {
        request_id: WorkbenchRequestId,
        reason: WorkbenchWebCommandOutcomeUnknownReason,
    },
}

#[derive(Debug)]
pub enum WorkbenchWebCommandNotSubmitted {
    ConnectionUnavailable,
    RequestEncoding(WorkbenchWireError),
    RequestNotSubmitted(io::Error),
}

impl fmt::Display for WorkbenchWebCommandNotSubmitted {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectionUnavailable => f.write_str("local Client Connection is unavailable"),
            Self::RequestEncoding(error) => {
                write!(f, "OBWP web page command request encoding failed: {error}")
            }
            Self::RequestNotSubmitted(error) => write!(
                f,
                "OBWP web page command request failed before any transport handoff: {error}"
            ),
        }
    }
}

#[derive(Debug)]
pub enum WorkbenchWebCommandOutcomeUnknownReason {
    Write(io::Error),
    Response(WorkbenchWireError),
    ResponseDeadline(io::Error),
    UnexpectedResponse,
    CorrelationMismatch {
        expected: WorkbenchRequestId,
        received: WorkbenchRequestId,
    },
    /// The outcome does not answer the command: another command's receipt, a revision that does
    /// not follow the expected one, or a place the destination does not lead to.
    ActionIncompatible,
}

impl fmt::Display for WorkbenchWebCommandOutcomeUnknownReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Write(error) => write!(f, "request write failed: {error}"),
            Self::Response(error) => write!(f, "invalid command response: {error}"),
            Self::ResponseDeadline(error) => write!(f, "command response failed: {error}"),
            Self::UnexpectedResponse => f.write_str("expected workbench.command.result response"),
            Self::CorrelationMismatch { expected, received } => write!(
                f,
                "expected Workbench request identity {expected} but received {received}"
            ),
            Self::ActionIncompatible => {
                f.write_str("received an outcome that does not answer the web page command")
            }
        }
    }
}

/// Classifies `outcome` as the answer to `command`, one of the web page commands a Client sends.
pub fn classify_web_outcome(
    command: &WorkbenchCommand,
    outcome: WorkbenchCommandOutcome,
) -> Result<WorkbenchWebCommandSubmission, WorkbenchWebCommandOutcomeUnknownReason> {
    use WorkbenchWebCommandCommit as Commit;
    let expected = command.expected_revision;
    let successor =
        |revision: WorkbenchRevision| expected.value().checked_add(1) == Some(revision.value());
    let committed = match (&command.action, outcome) {
        (_, WorkbenchCommandOutcome::Denied {}) => {
            return Ok(WorkbenchWebCommandSubmission::DefinitePrecommit(
                WorkbenchWebCommandPrecommit::Denied,
            ));
        }
        (_, WorkbenchCommandOutcome::Unavailable { reason }) => {
            return Ok(WorkbenchWebCommandSubmission::DefinitePrecommit(
                WorkbenchWebCommandPrecommit::Unavailable { reason },
            ));
        }
        (_, WorkbenchCommandOutcome::Rejected { revision, reason }) => {
            return Ok(WorkbenchWebCommandSubmission::DefinitePrecommit(
                WorkbenchWebCommandPrecommit::Rejected { revision, reason },
            ));
        }
        (
            WorkbenchAction::WebContentOpen {
                adopt, destination, ..
            },
            WorkbenchCommandOutcome::WebContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                placed,
                fallback,
                existing,
            },
        ) => match placed {
            Some(placed)
                if !existing
                    && successor(revision)
                    && adopt.as_ref().is_none_or(|adopt| adopt == &content_id)
                    && shown_where(
                        destination,
                        placed,
                        fallback,
                        &terminal_context_id,
                        &tab_id,
                        &panel_id,
                    ) =>
            {
                Commit::WebContentOpened {
                    revision,
                    content_id,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    placed,
                    fallback,
                }
            }
            None if existing
                && revision == expected
                && match destination {
                    WorkbenchWebOpenDestination::NewTab {
                        terminal_context_id: target,
                        ..
                    }
                    | WorkbenchWebOpenDestination::Split {
                        terminal_context_id: target,
                        ..
                    } => target == &terminal_context_id,
                    // Neither names the Area it leads to: one beside the caller's, or the
                    // Workspace's floating window.
                    WorkbenchWebOpenDestination::Beside { .. }
                    | WorkbenchWebOpenDestination::Float { .. } => true,
                } =>
            {
                Commit::WebContentExisting {
                    revision,
                    content_id,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                }
            }
            _ => return Err(WorkbenchWebCommandOutcomeUnknownReason::ActionIncompatible),
        },
        (
            WorkbenchAction::WebContentSetMachine { .. }
            | WorkbenchAction::WebContentSetProfile { .. },
            WorkbenchCommandOutcome::WebContentUpdated { revision },
        ) if revision > expected => Commit::WebContentUpdated { revision },
        (
            WorkbenchAction::WebContentSetMachine { .. }
            | WorkbenchAction::WebContentSetProfile { .. },
            WorkbenchCommandOutcome::Unchanged { revision },
        ) if revision >= expected => Commit::Unchanged { revision },
        (
            WorkbenchAction::BrowserProfileCreate { .. },
            WorkbenchCommandOutcome::BrowserProfileCreated {
                revision,
                profile_id,
            },
        ) if successor(revision) => Commit::BrowserProfileCreated {
            revision,
            profile_id,
        },
        (
            WorkbenchAction::BrowserProfileDelete { .. },
            WorkbenchCommandOutcome::BrowserProfileDeleting { revision },
        ) if successor(revision) || revision == expected => {
            Commit::BrowserProfileDeleting { revision }
        }
        _ => return Err(WorkbenchWebCommandOutcomeUnknownReason::ActionIncompatible),
    };
    Ok(WorkbenchWebCommandSubmission::Committed(committed))
}

/// Whether a new page shown as `placed` in `panel` of `tab` in `context` is where `destination`
/// leads.
fn shown_where(
    destination: &WorkbenchWebOpenDestination,
    placed: WebContentPlacement,
    fallback: Option<WebContentPlacementFallback>,
    context: &WorkbenchTerminalContextId,
    tab: &WorkbenchTabId,
    panel: &WorkbenchPanelId,
) -> bool {
    match destination {
        WorkbenchWebOpenDestination::NewTab {
            terminal_context_id,
            ..
        } => {
            placed == WebContentPlacement::NewTab
                && fallback.is_none()
                && terminal_context_id == context
        }
        WorkbenchWebOpenDestination::Split {
            terminal_context_id,
            tab_id,
            panel_id,
            ..
        } => {
            placed == WebContentPlacement::Split
                && fallback.is_none()
                && terminal_context_id == context
                && tab_id == tab
                && panel_id != panel
        }
        WorkbenchWebOpenDestination::Float { .. } => {
            placed == WebContentPlacement::Float && fallback.is_none()
        }
        WorkbenchWebOpenDestination::Beside {
            terminal_context_id,
            tab_id,
            panel_id,
        } => match placed {
            // A split divides the caller's Panel; a new Area is a Terminal Context of its own.
            WebContentPlacement::Split => {
                terminal_context_id == context && tab_id == tab && panel_id != panel
            }
            WebContentPlacement::NewArea => terminal_context_id != context,
            // A fallback opens after the caller's Tab; otherwise the Area right of it takes the
            // page, or the caller's float.
            WebContentPlacement::NewTab => {
                fallback.is_none() || (terminal_context_id == context && tab_id != tab)
            }
            WebContentPlacement::Float => false,
        },
    }
}

#[cfg(test)]
mod tests;
