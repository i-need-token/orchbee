//! What the pages a Workspace has one of, of ports and processes and of usage, have in common. One
//! is opened by a command whose reply says where the page sits, which this window then shows and
//! focuses; what a page itself changes in the layout goes the same way, and a press on one gives its
//! Panel the keyboard.

use super::held_intent::StructureAction;
use super::{ClientActionDisposition, WorkbenchClientUi};
use crate::localization::WorkbenchClientNotice;
use crate::tui_hit_map::FloatingAreaControl;
use crate::workbench_port::{PendingReply, WorkbenchPort};
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::{ContentChoice, DrawnContentTarget, MovedTarget};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::area_command::{
    WorkbenchAreaCommandCommit as Commit, WorkbenchAreaCommandPrecommit as Precommit,
    WorkbenchAreaCommandSubmission as Submission, classify_area_outcome,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchRejectionReason as Rejection,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision,
    WorkbenchTerminalContextId,
};
use std::rc::Rc;
use std::time::Duration;

/// How long one command waits for its reply.
const REPLY: Duration = Duration::from_secs(30);

/// How long a refusal's notice stays on the status line.
const NOTICE: Duration = Duration::from_secs(5);

/// How often a command the Server refused for a newer revision goes again.
pub(super) const MAXIMUM_RESENDS: u8 = 3;

/// A page a Workspace has one of.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum WorkspacePage {
    Processes,
    Usage,
}

impl WorkspacePage {
    const fn not_opened(self) -> WorkbenchClientNotice {
        match self {
            Self::Processes => WorkbenchClientNotice::ProcessesNotOpened,
            Self::Usage => WorkbenchClientNotice::UsageNotOpened,
        }
    }
}

#[derive(Default)]
pub(super) struct PageCommands {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The pages on their way, at most one of each.
    openings: Vec<Opening>,
}

/// A command on its way.
pub(super) struct Flight {
    pub(super) command: Box<WorkbenchCommand>,
    pub(super) reply: Box<dyn PendingReply>,
    pub(super) deadline: Instant,
    pub(super) resends: u8,
}

struct Opening {
    page: WorkspacePage,
    flight: Flight,
    /// The Area this window showed when the page was asked for.
    shown: ClientContextLocation,
}

/// What a reply leaves.
pub(super) enum Settled {
    Committed(Commit),
    Resend(WorkbenchRevision),
    Refused,
    /// Whether it was done is unknown, so the layout is read again.
    Unknown,
}

impl PageCommands {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    /// Forgets the origin; the connection ended, and with it what is on its way.
    pub(super) fn close(&mut self) {
        self.origin = None;
    }

    pub(super) fn wake(&self) -> Option<Instant> {
        self.openings
            .iter()
            .map(|opening| opening.flight.deadline)
            .min()
    }
}

impl WorkbenchClientUi {
    /// Shows the page `page` that `action` opens, a new one when its Workspace has none, and gives
    /// it the keyboard; without an action this window says that it cannot. While one is on its way
    /// to its place, another press waits for that one.
    pub(super) fn open_page(&mut self, page: WorkspacePage, action: Option<WorkbenchAction>) {
        let openings = &self.page_commands.openings;
        if openings.iter().any(|opening| opening.page == page) {
            return;
        }
        let shown = self
            .state
            .as_ref()
            .map(|state| state.cache().location().clone());
        match action.zip(shown) {
            Some((action, shown)) => self.send_opening(page, action, shown, None, (0, None)),
            None => self.page_notice(page.not_opened()),
        }
    }

    fn send_opening(
        &mut self,
        page: WorkspacePage,
        action: WorkbenchAction,
        shown: ClientContextLocation,
        revision: Option<WorkbenchRevision>,
        (resends, previous): (u8, Option<&WorkbenchRequestId>),
    ) {
        let Some(flight) = self.send_page_command(action, revision, resends) else {
            self.page_notice(page.not_opened());
            return;
        };
        if let Some(state) = self.state.as_mut() {
            state.note_move_sent(flight.command.request_id.clone(), previous);
        }
        self.page_commands.openings.push(Opening {
            page,
            flight,
            shown,
        });
    }

    /// Sends `action` at `revision`, or at the one of the layout this window holds.
    pub(super) fn send_page_command(
        &mut self,
        action: WorkbenchAction,
        revision: Option<WorkbenchRevision>,
        resends: u8,
    ) -> Option<Flight> {
        let state = self.state.as_ref()?;
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: self
                .mailbox
                .as_ref()?
                .allocate_workbench_request_id()
                .ok()?,
            session_id: state.cache().session_id().clone(),
            expected_revision: revision.unwrap_or_else(|| state.cache().revision()),
            action,
        };
        let deadline = self.clock.now() + REPLY;
        let reply = self
            .page_commands
            .origin
            .as_ref()?
            .request(&WorkbenchRequest::Command(command.clone()), deadline)
            .ok()?;
        Some(Flight {
            command: Box::new(command),
            reply,
            deadline,
            resends,
        })
    }

    /// Goes to the pages whose place a reply told; true when one came.
    pub(super) fn settle_page_openings(&mut self) -> bool {
        if self.retirement.is_some() || self.state.is_none() {
            return false;
        }
        let mut settled = false;
        let mut at = 0;
        while let Some(opening) = self.page_commands.openings.get(at) {
            let Some(reply) = opening.flight.reply.poll() else {
                at += 1;
                continue;
            };
            let opening = self.page_commands.openings.remove(at);
            self.settle_page_opening(opening, reply);
            settled = true;
        }
        settled
    }

    fn settle_page_opening(&mut self, opening: Opening, reply: Result<WorkbenchResponse, bool>) {
        let Opening {
            page,
            flight,
            shown,
        } = opening;
        match settle(&flight.command, reply) {
            Settled::Committed(Commit::PageOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            }) => {
                if let Some(state) = self.state.as_mut() {
                    state.note_move_landed(
                        &flight.command.request_id,
                        shown,
                        terminal_context_id,
                        MovedTarget {
                            tab: tab_id,
                            panel: panel_id,
                            shown: Some(ContentChoice::Card(content_id.as_str().to_owned())),
                        },
                        revision,
                    );
                }
            }
            Settled::Resend(revision) if flight.resends < MAXIMUM_RESENDS => {
                let previous = flight.command.request_id;
                self.send_opening(
                    page,
                    flight.command.action,
                    shown,
                    Some(revision),
                    (flight.resends + 1, Some(&previous)),
                );
            }
            Settled::Resend(_) | Settled::Refused => self.page_notice(page.not_opened()),
            Settled::Committed(_) | Settled::Unknown => self.page_command_unknown(),
        }
    }

    /// Gives the Panel of the pressed page `page` the keyboard, and with it its Area of Tabs, which
    /// is `area` while this window draws that one without the focus.
    pub(super) fn focus_page(
        &mut self,
        page: &DrawnContentTarget,
        area: Option<&WorkbenchTerminalContextId>,
    ) -> ClientActionDisposition {
        if let Some(area) = area {
            return self.activate_floating_area(&FloatingAreaControl::FocusPanel {
                area: area.clone(),
                tab: page.tab.clone(),
                panel: page.panel.clone(),
            });
        }
        if self.focused_panel_id().as_ref() == Some(&page.panel) {
            return ClientActionDisposition::KeepNavigator;
        }
        self.structure_action(StructureAction::FocusPanel(page.panel.clone()))
    }

    pub(super) fn page_command_unknown(&mut self) {
        self.page_notice(WorkbenchClientNotice::ChangeOutcomeUnknown);
        if let Some(state) = self.state.as_mut() {
            state.owe_publication_read();
        }
    }

    pub(super) fn page_notice(&mut self, notice: WorkbenchClientNotice) {
        let until = self.clock.now() + NOTICE;
        self.command_notice.set(Some((notice, until)));
    }
}

/// What `reply` to `command` leaves.
pub(super) fn settle(
    command: &WorkbenchCommand,
    reply: Result<WorkbenchResponse, bool>,
) -> Settled {
    let outcome = match reply {
        Ok(WorkbenchResponse::Command(result)) if result.request_id == command.request_id => {
            result.outcome
        }
        Err(false) => return Settled::Refused,
        Ok(_) | Err(true) => return Settled::Unknown,
    };
    match classify_area_outcome(command, outcome) {
        Ok(Submission::Committed(commit)) => Settled::Committed(commit),
        Ok(Submission::DefinitePrecommit(Precommit::Rejected {
            revision,
            reason: Rejection::RevisionMismatch,
        })) => Settled::Resend(revision),
        Ok(Submission::DefinitePrecommit(_) | Submission::DefinitelyNotSubmitted(_)) => {
            Settled::Refused
        }
        Ok(Submission::OutcomeUnknown { .. }) | Err(_) => Settled::Unknown,
    }
}
