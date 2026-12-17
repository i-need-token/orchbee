//! A command that unloads pages waits for their leave checks. The page registry hands the page
//! host an unload for each loaded page the command would leave, in turn, and the command runs once
//! each passed, meeting its leave gate again under the Session gate of its admission. A connection
//! holds each command's checks by its request, so asking again reads how they stand; a refusal,
//! or a stream or connection that leaves, ends them, and the pages they unloaded load again unless
//! the command committed.

use super::{WorkbenchClientConnection, WorkbenchExecution, unavailable_or_denied};
use crate::page_registry::{At, LeaveGate, LeaveTurn, Ticket};
use crate::session_coordinator::{
    command_page_unsaved, group_page_unsaved, tab_set_page_unsaved, worktree_page_unsaved,
};
use orchbee_server::PublicationReader;
use orchbee_workbench_protocol::{
    TabSetCloseAction, TabSetCloseOutcome, WorkbenchAction, WorkbenchCommandOutcome,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchWorktreeAction,
    WorkbenchWorktreeOutcome, WorkspaceGroupCloseAction, WorkspaceGroupCloseOutcome,
    WorktreeIntent,
};
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
};

/// The leave checks a connection's commands wait for, by their requests.
pub(super) type LeaveChecks = Mutex<BTreeMap<WorkbenchRequestId, Ticket>>;

/// The identity of `request` when it is a command that may unload pages, which runs their leave
/// checks first: a page's move to another machine or profile, a close of content, a Panel, a
/// Tab or a Workspace, a Workspace layout replacement, the Start of a Tab set or Workspace group
/// Close, and a Worktree removal.
pub(crate) fn leave_checked(request: &WorkbenchRequest) -> Option<&WorkbenchRequestId> {
    match request {
        WorkbenchRequest::Command(command) => matches!(
            command.action,
            WorkbenchAction::WebContentSetMachine { .. }
                | WorkbenchAction::WebContentSetProfile { .. }
                | WorkbenchAction::ContentClose { .. }
                | WorkbenchAction::ContentCloseIfIdle { .. }
                | WorkbenchAction::PanelClose { .. }
                | WorkbenchAction::PanelCloseIfIdle { .. }
                | WorkbenchAction::TabClose { .. }
                | WorkbenchAction::TabCloseIfIdle { .. }
                | WorkbenchAction::WorkspaceClose { .. }
                | WorkbenchAction::WorkspaceCloseIfIdle { .. }
                | WorkbenchAction::WorkspaceReplaceLayout { .. }
        )
        .then_some(&command.request_id),
        WorkbenchRequest::TabSetClose(request) => {
            matches!(request.action, TabSetCloseAction::Start { .. }).then_some(&request.request_id)
        }
        WorkbenchRequest::WorkspaceGroupClose(request) => {
            matches!(request.action, WorkspaceGroupCloseAction::Start { .. })
                .then_some(&request.request_id)
        }
        WorkbenchRequest::WorktreeOperation(request) => matches!(
            request.action,
            WorkbenchWorktreeAction::Start {
                intent: WorktreeIntent::Remove { .. },
                ..
            }
        )
        .then_some(&request.request_id),
        _ => None,
    }
}

/// Whether `request` says a person confirmed leaving its pages known to ask before they are left.
fn leave_confirmed(request: &WorkbenchRequest) -> bool {
    match request {
        WorkbenchRequest::Command(command) => match &command.action {
            WorkbenchAction::WebContentSetMachine {
                leave_confirmed, ..
            }
            | WorkbenchAction::WebContentSetProfile {
                leave_confirmed, ..
            }
            | WorkbenchAction::ContentClose {
                leave_confirmed, ..
            }
            | WorkbenchAction::PanelClose {
                leave_confirmed, ..
            }
            | WorkbenchAction::PanelCloseIfIdle {
                leave_confirmed, ..
            }
            | WorkbenchAction::TabClose {
                leave_confirmed, ..
            }
            | WorkbenchAction::TabCloseIfIdle {
                leave_confirmed, ..
            }
            | WorkbenchAction::WorkspaceClose {
                leave_confirmed, ..
            }
            | WorkbenchAction::WorkspaceCloseIfIdle {
                leave_confirmed, ..
            }
            | WorkbenchAction::WorkspaceReplaceLayout {
                leave_confirmed, ..
            } => *leave_confirmed,
            _ => false,
        },
        WorkbenchRequest::TabSetClose(request) => matches!(
            request.action,
            TabSetCloseAction::Start {
                leave_confirmed: true,
                ..
            }
        ),
        WorkbenchRequest::WorkspaceGroupClose(request) => matches!(
            request.action,
            WorkspaceGroupCloseAction::Start {
                leave_confirmed: true,
                ..
            }
        ),
        WorkbenchRequest::WorktreeOperation(request) => matches!(
            request.action,
            WorkbenchWorktreeAction::Start {
                intent: WorktreeIntent::Remove {
                    leave_confirmed: true,
                    ..
                },
                ..
            }
        ),
        _ => false,
    }
}

/// Whether `answer` committed what its command asked, so that the pages it unloaded leave with
/// the layout or load as their new instance. An answer of unknown outcome counts as not
/// committed: a page that still loads as the instance it unloaded is loaded again.
fn committed(answer: &WorkbenchExecution) -> bool {
    let WorkbenchExecution::Response(response) = answer else {
        return false;
    };
    match response {
        WorkbenchResponse::Command(result) => !matches!(
            result.outcome,
            WorkbenchCommandOutcome::Rejected { .. }
                | WorkbenchCommandOutcome::Unavailable { .. }
                | WorkbenchCommandOutcome::Denied {}
                | WorkbenchCommandOutcome::Unchanged { .. }
        ),
        WorkbenchResponse::TabSetClose(result) => {
            matches!(result.outcome, TabSetCloseOutcome::Available { .. })
        }
        WorkbenchResponse::WorkspaceGroupClose(result) => {
            matches!(result.outcome, WorkspaceGroupCloseOutcome::Available { .. })
        }
        WorkbenchResponse::WorktreeOperation(result) => {
            matches!(result.outcome, WorkbenchWorktreeOutcome::Available { .. })
        }
        _ => false,
    }
}

impl WorkbenchClientConnection<'_> {
    /// Runs `request`, which may unload pages, for a Client that reads all of the projection:
    /// pending while a page it unloads runs its leave check, `page-unsaved` once one asks before
    /// it is left, and otherwise its own answer. `leaveConfirmed` counts only from a connection on
    /// which a window publishes its view.
    pub(super) fn execute_leaving(
        &self,
        request: WorkbenchRequest,
        agent_pages_refused: bool,
    ) -> WorkbenchExecution {
        let service = self.service;
        let Some(request_id) = leave_checked(&request).cloned() else {
            return service.execute_for(request, PublicationReader::Full, agent_pages_refused);
        };
        let at = service.page_moment();
        if let Some(refused) =
            service.refusal(&request, PublicationReader::Full, agent_pages_refused)
        {
            self.end_leave_check(&request_id, false, at);
            return WorkbenchExecution::Response(refused);
        }
        let held = self.leave_checks().get(&request_id).copied();
        if let Some(ticket) = held {
            match service.with_pages(|registry| registry.leave_turn(ticket, at)) {
                LeaveTurn::Waiting => return WorkbenchExecution::Pending,
                LeaveTurn::Refused => {
                    self.end_leave_check(&request_id, false, at);
                    return self.page_unsaved(&request);
                }
                LeaveTurn::Cleared => {}
            }
        }
        if let Some(gate) = service.terminals.web_pages() {
            service.read_live(&gate, at, false);
        }
        let confirmed = leave_confirmed(&request) && self.shows_window();
        let unchecked = service.with_pages(|registry| registry.unchecked(confirmed));
        if held.is_none() && unchecked.is_empty() {
            return service.dispatch(request, PublicationReader::Full, None);
        }
        let mut gate = LeaveGate::new(unchecked, held.is_some());
        let asked = request.clone();
        let answer = service.dispatch(request, PublicationReader::Full, Some(&mut gate));
        if !gate.found_any() {
            if held.is_some() {
                self.end_leave_check(&request_id, committed(&answer), at);
            }
            return answer;
        }
        let pages = gate.into_found();
        if let Some(ticket) = held {
            service.with_pages(|registry| registry.leave_more(ticket, pages, at));
            return WorkbenchExecution::Pending;
        }
        match service.with_pages(|registry| registry.leave(pages, at)) {
            Some(ticket) => {
                self.leave_checks().insert(request_id, ticket);
                WorkbenchExecution::Pending
            }
            None => WorkbenchExecution::Response(unavailable_or_denied(asked, false)),
        }
    }

    /// Ends the leave checks of the request `request_id`, whose stream closed: the pages they
    /// unloaded load again.
    pub(super) fn abandon_leave_check(&self, request_id: &WorkbenchRequestId) {
        self.end_leave_check(request_id, false, self.service.page_moment());
    }

    /// Takes every leave check this connection holds, which its departure ends.
    pub(super) fn take_leave_checks(&self) -> Vec<Ticket> {
        std::mem::take(&mut *self.leave_checks())
            .into_values()
            .collect()
    }

    fn end_leave_check(&self, request_id: &WorkbenchRequestId, committed: bool, at: At) {
        let ticket = self.leave_checks().remove(request_id);
        if let Some(ticket) = ticket {
            self.service
                .with_pages(|registry| registry.end_leave(ticket, committed, at));
        }
    }

    fn leave_checks(&self) -> std::sync::MutexGuard<'_, BTreeMap<WorkbenchRequestId, Ticket>> {
        self.leave_checks
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    /// The answer to `request` while a page it unloads asks before it is left: a person decides in
    /// a Desktop window.
    fn page_unsaved(&self, request: &WorkbenchRequest) -> WorkbenchExecution {
        let revision = self.service.terminals.workbench_revision();
        WorkbenchExecution::Response(match (request, revision) {
            (WorkbenchRequest::Command(command), Some(revision)) => {
                WorkbenchResponse::Command(command_page_unsaved(command, revision))
            }
            (WorkbenchRequest::TabSetClose(request), Some(revision)) => {
                WorkbenchResponse::TabSetClose(tab_set_page_unsaved(request, revision))
            }
            (WorkbenchRequest::WorkspaceGroupClose(request), _) => {
                WorkbenchResponse::WorkspaceGroupClose(group_page_unsaved(request))
            }
            (WorkbenchRequest::WorktreeOperation(request), _) => {
                WorkbenchResponse::WorktreeOperation(worktree_page_unsaved(request))
            }
            (request, _) => unavailable_or_denied(request.clone(), false),
        })
    }
}
