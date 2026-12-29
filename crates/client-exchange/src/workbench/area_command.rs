//! Submits one Area command, `content.move`, `content.close`, `content.close-if-idle`,
//! `area.merge`, `tab.relocate`, `area.relocate`, `area.set-split-ratio`,
//! `content.processes.open`, `content.processes.update` or `content.usage.open`, and checks that
//! its outcome answers it: the correlated request, a committed revision that succeeds the expected
//! one, or a later one once a closed page passed its leave check, and the identities the command
//! named. It sends only what the caller admitted for a Server that lists `workbench-areas`, for the
//! page of ports and processes `workbench-processes`, and for the usage page `workbench-usage`, and
//! it does not authorize replay after unknown delivery.

use crate::time::Instant;
use std::{fmt, io};

use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason,
    WorkbenchContentId, WorkbenchContentMoveDestination, WorkbenchPanelId,
    WorkbenchRejectionReason, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTabRelocateDestination, WorkbenchTerminalContextId,
    WorkbenchWireError, read_workbench_response, write_workbench_request,
};

use crate::{Exchange, ExchangeAttempt, Exchanges};

impl<X: Exchange> Exchanges<X> {
    pub fn submit_workbench_area_command(
        &mut self,
        request: WorkbenchAreaCommandRequest,
        deadline: Instant,
    ) -> WorkbenchAreaCommandSubmission {
        use WorkbenchAreaCommandNotSubmitted as NotSubmitted;
        use WorkbenchAreaCommandOutcomeUnknownReason as Unknown;
        let command = request.0;
        let request_id = command.request_id.clone();
        let mut frame = Vec::new();
        if let Err(error) =
            write_workbench_request(&mut frame, &WorkbenchRequest::Command(command.clone()))
        {
            return WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(
                NotSubmitted::RequestEncoding(error),
            );
        }
        let deadline = match self.submission_deadline_before(deadline) {
            Ok(deadline) => deadline,
            Err(error) => {
                return WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(
                    NotSubmitted::RequestNotSubmitted(error),
                );
            }
        };
        if !self.connection.is_connected() {
            return WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(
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
                match classify_area_outcome(&command, result.outcome) {
                    Ok(submission) => return submission,
                    Err(reason) => reason,
                }
            }
            ExchangeAttempt::Result(_) => Unknown::UnexpectedResponse,
            ExchangeAttempt::NotSubmitted(error) => {
                return WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(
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
        WorkbenchAreaCommandSubmission::OutcomeUnknown { request_id, reason }
    }
}

/// A command this exchange admits: one of the Area commands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchAreaCommandRequest(WorkbenchCommand);

impl WorkbenchAreaCommandRequest {
    pub const fn command(&self) -> &WorkbenchCommand {
        &self.0
    }
}

impl TryFrom<WorkbenchCommand> for WorkbenchAreaCommandRequest {
    type Error = WorkbenchCommand;
    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(
            command.action,
            WorkbenchAction::ContentMove { .. }
                | WorkbenchAction::ContentClose { .. }
                | WorkbenchAction::ContentCloseIfIdle { .. }
                | WorkbenchAction::AreaMerge { .. }
                | WorkbenchAction::TabRelocate { .. }
                | WorkbenchAction::AreaRelocate { .. }
                | WorkbenchAction::AreaSplitRatioSet { .. }
                | WorkbenchAction::ProcessesContentOpen { .. }
                | WorkbenchAction::ProcessesContentUpdate { .. }
                | WorkbenchAction::UsageContentOpen { .. }
        ) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchAreaCommandPrecommit {
    /// `confirmation-required` answers only `content.close-if-idle`, at the expected revision.
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

/// What a committed Area command did.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchAreaCommandCommit {
    /// The content now sits in `panel_id` of `tab_id` in `terminal_context_id`.
    ContentMoved {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    /// A terminal content's close was accepted: its terminals end as a closed Panel's do.
    ContentCloseAccepted {
        close_request_id: WorkbenchRequestId,
        accepted_revision: WorkbenchRevision,
    },
    /// A file content closed at once.
    ContentClosed { revision: WorkbenchRevision },
    /// The source Area's Tabs joined the target Area of Tabs.
    AreaMerged { revision: WorkbenchRevision },
    /// The Tab, or the moved group's first Tab, now sits in `terminal_context_id`: the Area the
    /// command named, or the new Area it made.
    TabRelocated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    /// The Area stands where the destination put it.
    AreaRelocated { revision: WorkbenchRevision },
    /// The split of the layout took the requested ratio.
    SplitRatioConfigured { revision: WorkbenchRevision },
    /// The Workspace's page of the kind the command asked for sits in `panel_id` of `tab_id` in
    /// `terminal_context_id`: a new one, or, with `existing`, the one that was there, whose revision
    /// stays when it already showed the category the command asked for.
    PageOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        existing: bool,
    },
    /// The page of ports and processes shows the category the command asked for.
    ProcessesUpdated { revision: WorkbenchRevision },
    /// Nothing changed at the expected revision: the split of the layout already had the
    /// requested ratio, the page already showed that category, or the content's move would leave
    /// it where it stands.
    Unchanged { revision: WorkbenchRevision },
}

#[derive(Debug)]
pub enum WorkbenchAreaCommandSubmission {
    DefinitelyNotSubmitted(WorkbenchAreaCommandNotSubmitted),
    DefinitePrecommit(WorkbenchAreaCommandPrecommit),
    Committed(WorkbenchAreaCommandCommit),
    OutcomeUnknown {
        request_id: WorkbenchRequestId,
        reason: WorkbenchAreaCommandOutcomeUnknownReason,
    },
}

#[derive(Debug)]
pub enum WorkbenchAreaCommandNotSubmitted {
    ConnectionUnavailable,
    RequestEncoding(WorkbenchWireError),
    RequestNotSubmitted(io::Error),
}

impl fmt::Display for WorkbenchAreaCommandNotSubmitted {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectionUnavailable => f.write_str("local Client Connection is unavailable"),
            Self::RequestEncoding(error) => {
                write!(f, "OBWP Area command request encoding failed: {error}")
            }
            Self::RequestNotSubmitted(error) => write!(
                f,
                "OBWP Area command request failed before any transport handoff: {error}"
            ),
        }
    }
}

#[derive(Debug)]
pub enum WorkbenchAreaCommandOutcomeUnknownReason {
    Write(io::Error),
    Response(WorkbenchWireError),
    ResponseDeadline(io::Error),
    UnexpectedResponse,
    CorrelationMismatch {
        expected: WorkbenchRequestId,
        received: WorkbenchRequestId,
    },
    /// The outcome does not answer the command: another command's receipt, a revision that does
    /// not follow the expected one, or identities the command did not name.
    ActionIncompatible,
}

impl fmt::Display for WorkbenchAreaCommandOutcomeUnknownReason {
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
                f.write_str("received an outcome that does not answer the Area command")
            }
        }
    }
}

/// Classifies `outcome` as the answer to `command`, one of the Area commands.
pub fn classify_area_outcome(
    command: &WorkbenchCommand,
    outcome: WorkbenchCommandOutcome,
) -> Result<WorkbenchAreaCommandSubmission, WorkbenchAreaCommandOutcomeUnknownReason> {
    use WorkbenchAreaCommandCommit as Commit;
    let expected = command.expected_revision;
    let successor =
        |revision: WorkbenchRevision| expected.value().checked_add(1) == Some(revision.value());
    let committed = match (&command.action, outcome) {
        (_, WorkbenchCommandOutcome::Denied {}) => {
            return Ok(WorkbenchAreaCommandSubmission::DefinitePrecommit(
                WorkbenchAreaCommandPrecommit::Denied,
            ));
        }
        (_, WorkbenchCommandOutcome::Unavailable { reason }) => {
            return Ok(WorkbenchAreaCommandSubmission::DefinitePrecommit(
                WorkbenchAreaCommandPrecommit::Unavailable { reason },
            ));
        }
        (action, WorkbenchCommandOutcome::Rejected { revision, reason })
            if reason != WorkbenchRejectionReason::ConfirmationRequired
                || (matches!(action, WorkbenchAction::ContentCloseIfIdle { .. })
                    && revision == expected) =>
        {
            return Ok(WorkbenchAreaCommandSubmission::DefinitePrecommit(
                WorkbenchAreaCommandPrecommit::Rejected { revision, reason },
            ));
        }
        (
            WorkbenchAction::ContentMove {
                terminal_context_id: source,
                content_id: expected_content,
                destination,
                ..
            },
            WorkbenchCommandOutcome::ContentMoved {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
            },
        ) if successor(revision)
            && &content_id == expected_content
            && lands_at(
                source,
                destination,
                &terminal_context_id,
                &tab_id,
                &panel_id,
            ) =>
        {
            Commit::ContentMoved {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
            }
        }
        // A split beside the content's own Panel, or beside the whole Tab that Panel alone fills,
        // leaves the content where it stands, as floating one that fills a Tab of the floating
        // window does.
        (
            WorkbenchAction::ContentMove {
                destination:
                    WorkbenchContentMoveDestination::Split { .. }
                    | WorkbenchContentMoveDestination::Float { .. },
                ..
            },
            WorkbenchCommandOutcome::Unchanged { revision },
        ) if revision == expected => Commit::Unchanged { revision },
        (
            WorkbenchAction::ContentClose {
                terminal_context_id: context,
                tab_id: tab,
                panel_id: panel,
                content_id: content,
                ..
            }
            | WorkbenchAction::ContentCloseIfIdle {
                terminal_context_id: context,
                tab_id: tab,
                panel_id: panel,
                content_id: content,
            },
            outcome,
        ) => match outcome {
            WorkbenchCommandOutcome::ContentCloseAccepted {
                close_request_id,
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
                accepted_revision,
            } if (&terminal_context_id, &tab_id, &panel_id, &content_id)
                == (context, tab, panel, content)
                && super::admits_close_accepted(command, &close_request_id, accepted_revision) =>
            {
                Commit::ContentCloseAccepted {
                    close_request_id,
                    accepted_revision,
                }
            }
            WorkbenchCommandOutcome::ContentClosed {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
            } if revision > expected
                && (&terminal_context_id, &tab_id, &panel_id, &content_id)
                    == (context, tab, panel, content) =>
            {
                Commit::ContentClosed { revision }
            }
            _ => return Err(WorkbenchAreaCommandOutcomeUnknownReason::ActionIncompatible),
        },
        (
            WorkbenchAction::AreaMerge {
                target_terminal_context_id: target,
                ..
            },
            WorkbenchCommandOutcome::AreaMerged {
                revision,
                target_terminal_context_id,
            },
        ) if successor(revision) && &target_terminal_context_id == target => {
            Commit::AreaMerged { revision }
        }
        (
            WorkbenchAction::TabRelocate {
                terminal_context_id: source,
                tab_id: moved,
                destination,
                ..
            },
            WorkbenchCommandOutcome::TabRelocated {
                revision,
                terminal_context_id,
                tab_id,
            },
        ) if successor(revision)
            // A moved group answers with its first Tab, which the command does not name.
            && moved.as_ref().is_none_or(|moved| moved == &tab_id)
            && match destination {
                WorkbenchTabRelocateDestination::Area {
                    terminal_context_id: target,
                    ..
                } => target == &terminal_context_id,
                // A new Area is a Terminal Context of its own, never the source's.
                WorkbenchTabRelocateDestination::NewArea { .. }
                | WorkbenchTabRelocateDestination::Float {} => &terminal_context_id != source,
            } =>
        {
            Commit::TabRelocated {
                revision,
                terminal_context_id,
                tab_id,
            }
        }
        (
            WorkbenchAction::AreaRelocate { .. },
            WorkbenchCommandOutcome::AreaRelocated { revision },
        ) if successor(revision) => Commit::AreaRelocated { revision },
        (
            WorkbenchAction::AreaSplitRatioSet {
                previous_ratio,
                ratio,
                ..
            },
            WorkbenchCommandOutcome::SplitRatioConfigured { revision },
        ) if ratio != previous_ratio && successor(revision) => {
            Commit::SplitRatioConfigured { revision }
        }
        (
            WorkbenchAction::AreaSplitRatioSet {
                previous_ratio,
                ratio,
                ..
            },
            WorkbenchCommandOutcome::Unchanged { revision },
        ) if ratio == previous_ratio && revision == expected => Commit::Unchanged { revision },
        (
            WorkbenchAction::ProcessesContentOpen { .. },
            WorkbenchCommandOutcome::ProcessesContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                existing,
            },
        )
        | (
            WorkbenchAction::UsageContentOpen { .. },
            WorkbenchCommandOutcome::UsageContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                existing,
            },
        ) if successor(revision) || (existing && revision == expected) => Commit::PageOpened {
            revision,
            content_id,
            terminal_context_id,
            tab_id,
            panel_id,
            existing,
        },
        (
            WorkbenchAction::ProcessesContentUpdate { .. },
            WorkbenchCommandOutcome::ProcessesContentUpdated { revision },
        ) if successor(revision) => Commit::ProcessesUpdated { revision },
        (
            WorkbenchAction::ProcessesContentUpdate { .. },
            WorkbenchCommandOutcome::Unchanged { revision },
        ) if revision == expected => Commit::Unchanged { revision },
        _ => return Err(WorkbenchAreaCommandOutcomeUnknownReason::ActionIncompatible),
    };
    Ok(WorkbenchAreaCommandSubmission::Committed(committed))
}

/// Whether a moved content landing in `panel` of `tab` in `context` is where `destination`, sent
/// from the Terminal Context `source`, puts it.
fn lands_at(
    source: &WorkbenchTerminalContextId,
    destination: &WorkbenchContentMoveDestination,
    context: &WorkbenchTerminalContextId,
    tab: &WorkbenchTabId,
    panel: &WorkbenchPanelId,
) -> bool {
    match destination {
        WorkbenchContentMoveDestination::Split {
            terminal_context_id,
            tab_id,
            target_panel_id,
            ..
        } => {
            terminal_context_id.as_ref().unwrap_or(source) == context
                && tab_id == tab
                && target_panel_id.as_ref() != Some(panel)
        }
        WorkbenchContentMoveDestination::NewTab {
            terminal_context_id,
            ..
        } => terminal_context_id.as_ref().unwrap_or(source) == context,
        WorkbenchContentMoveDestination::Float { .. } => context != source,
    }
}

#[cfg(test)]
mod tests;
