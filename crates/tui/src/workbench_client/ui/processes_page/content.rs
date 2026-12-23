//! The page as a content of the Workbench: opening a Workspace's page, which this window then
//! shows and focuses wherever it sits, and its category, which every window shows. A category a
//! person switched to shows here at once, before the Server has it.

use super::super::WorkbenchClientUi;
use super::{ProcessesPages, contents};
use crate::localization::WorkbenchClientNotice;
use crate::workbench_port::PendingReply;
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::{ContentChoice, MovedTarget};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::area_command::{
    WorkbenchAreaCommandCommit as Commit, WorkbenchAreaCommandPrecommit as Precommit,
    WorkbenchAreaCommandSubmission as Submission, classify_area_outcome,
};
use orchbee_workbench_protocol::{
    ProcessesView, ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchContentId,
    WorkbenchRejectionReason as Rejection, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    WorkbenchWorkspaceId,
};
use std::time::Duration;

/// How long one command waits for its reply.
const REPLY: Duration = Duration::from_secs(30);

/// How long a refusal's notice stays on the status line.
const NOTICE: Duration = Duration::from_secs(5);

/// How often a command the Server refused for a newer revision goes again.
const MAXIMUM_RESENDS: u8 = 3;

#[derive(Default)]
pub(super) struct Commands {
    opening: Option<Opening>,
    switches: Vec<Switch>,
}

/// A command on its way.
struct Flight {
    command: Box<WorkbenchCommand>,
    reply: Box<dyn PendingReply>,
    deadline: Instant,
    resends: u8,
}

struct Opening {
    flight: Flight,
    /// The Area this window showed when the page was asked for.
    shown: ClientContextLocation,
}

/// A category a person chose here and the layout this window holds does not show yet.
struct Switch {
    content: WorkbenchContentId,
    view: ProcessesView,
    /// The command under way and the category it asks for, which a later choice may differ from.
    flight: Option<(ProcessesView, Flight)>,
    /// The revision that shows the category, once the Server has it.
    landed: Option<WorkbenchRevision>,
}

/// What a reply leaves.
enum Settled {
    Committed(Commit),
    Resend(WorkbenchRevision),
    Refused,
    /// Whether it was done is unknown, so the layout is read again.
    Unknown,
}

impl Commands {
    pub(super) fn wake(&self) -> Option<Instant> {
        self.opening
            .iter()
            .map(|opening| opening.flight.deadline)
            .chain(
                self.switches
                    .iter()
                    .filter_map(|switch| Some(switch.flight.as_ref()?.1.deadline)),
            )
            .min()
    }
}

impl ProcessesPages {
    /// The category this window shows of the page `content`, whose own is `view`.
    pub(super) fn shown_view(
        &self,
        content: &WorkbenchContentId,
        view: ProcessesView,
    ) -> ProcessesView {
        self.commands
            .switches
            .iter()
            .find(|switch| switch.content == *content)
            .map_or(view, |switch| switch.view)
    }
}

impl WorkbenchClientUi {
    /// Whether the Session serves the page.
    pub(in crate::workbench_client::ui) fn serves_processes(&self) -> bool {
        crate::session_capabilities::serves_processes(
            self.start_jobs.session_capabilities().as_ref(),
        )
    }

    /// Shows the page of the Workspace `workspace_id`, a new one when it has none, and gives it
    /// the keyboard. While one is on its way to its place, another press waits for that one.
    pub(in crate::workbench_client::ui) fn open_processes_page(
        &mut self,
        workspace_id: WorkbenchWorkspaceId,
    ) {
        if self.processes.commands.opening.is_some() {
            return;
        }
        let shown = self
            .state
            .as_ref()
            .filter(|_| self.serves_processes())
            .map(|state| {
                let snapshot = state.cache().canonical_snapshot();
                // The page that is there stays on the category it is on.
                let view = contents(snapshot)
                    .find(|(context, _)| {
                        snapshot
                            .navigation
                            .context_workspace(context)
                            .is_some_and(|workspace| workspace.workspace_id == workspace_id)
                    })
                    .map_or(ProcessesView::Ports, |(_, page)| {
                        self.processes.shown_view(&page.content_id, page.view)
                    });
                (state.cache().location().clone(), view)
            });
        let Some((shown, view)) = shown else {
            self.processes_notice(WorkbenchClientNotice::ProcessesNotOpened);
            return;
        };
        let action = WorkbenchAction::ProcessesContentOpen {
            workspace_id,
            view,
            raised: false,
        };
        self.send_opening(action, shown, None, (0, None));
    }

    fn send_opening(
        &mut self,
        action: WorkbenchAction,
        shown: ClientContextLocation,
        revision: Option<WorkbenchRevision>,
        (resends, previous): (u8, Option<&orchbee_workbench_protocol::WorkbenchRequestId>),
    ) {
        let Some(flight) = self.send_processes_command(action, revision, resends) else {
            self.processes_notice(WorkbenchClientNotice::ProcessesNotOpened);
            return;
        };
        if let Some(state) = self.state.as_mut() {
            state.note_move_sent(flight.command.request_id.clone(), previous);
        }
        self.processes.commands.opening = Some(Opening { flight, shown });
    }

    /// Shows the category `view` of the page `content` here now, and in every window once the
    /// Server has it.
    pub(super) fn switch_processes_category(
        &mut self,
        content: &WorkbenchContentId,
        view: ProcessesView,
    ) {
        let switches = &mut self.processes.commands.switches;
        let at = switches
            .iter()
            .position(|switch| switch.content == *content)
            .unwrap_or_else(|| {
                switches.push(Switch {
                    content: content.clone(),
                    view,
                    flight: None,
                    landed: None,
                });
                switches.len() - 1
            });
        switches[at].view = view;
        if switches[at].flight.is_none() {
            self.send_category(at, None, 0);
        }
    }

    /// Asks for the category the switch at `at` shows. Without a way to, the page shows its own
    /// again.
    fn send_category(&mut self, at: usize, revision: Option<WorkbenchRevision>, resends: u8) {
        let switch = &self.processes.commands.switches[at];
        let view = switch.view;
        let action = WorkbenchAction::ProcessesContentUpdate {
            content_id: switch.content.clone(),
            view,
        };
        let flight = self.send_processes_command(action, revision, resends);
        if let Some(flight) = flight {
            let switch = &mut self.processes.commands.switches[at];
            switch.landed = None;
            switch.flight = Some((view, flight));
        } else {
            self.processes.commands.switches.remove(at);
            self.processes_notice(WorkbenchClientNotice::ProcessesNotSwitched);
        }
    }

    fn send_processes_command(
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
            .processes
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

    /// Settles the commands' replies; true when what this window shows changed.
    pub(super) fn drive_processes_commands(&mut self) -> bool {
        self.settle_opening() | self.settle_switches()
    }

    fn settle_opening(&mut self) -> bool {
        let Some(reply) = self
            .processes
            .commands
            .opening
            .as_ref()
            .and_then(|opening| opening.flight.reply.poll())
        else {
            return false;
        };
        let Some(Opening { flight, shown }) = self.processes.commands.opening.take() else {
            return false;
        };
        match settle(&flight.command, reply) {
            Settled::Committed(Commit::ProcessesOpened {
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
                    flight.command.action,
                    shown,
                    Some(revision),
                    (flight.resends + 1, Some(&previous)),
                );
            }
            Settled::Resend(_) | Settled::Refused => {
                self.processes_notice(WorkbenchClientNotice::ProcessesNotOpened);
            }
            Settled::Committed(_) | Settled::Unknown => self.processes_command_unknown(),
        }
        true
    }

    fn settle_switches(&mut self) -> bool {
        if self.processes.commands.switches.is_empty() {
            return false;
        }
        let mut changed = false;
        let mut at = 0;
        while let Some(switch) = self.processes.commands.switches.get_mut(at) {
            let reply = switch
                .flight
                .as_ref()
                .and_then(|(_, flight)| flight.reply.poll());
            let Some(reply) = reply else {
                at += 1;
                continue;
            };
            let Some((asked, flight)) = switch.flight.take() else {
                continue;
            };
            let count = self.processes.commands.switches.len();
            match settle(&flight.command, reply) {
                Settled::Committed(
                    Commit::ProcessesUpdated { revision } | Commit::Unchanged { revision },
                ) => {
                    if self.processes.commands.switches[at].view == asked {
                        self.processes.commands.switches[at].landed = Some(revision);
                    } else {
                        self.send_category(at, Some(revision), 0);
                    }
                }
                Settled::Resend(revision) if flight.resends < MAXIMUM_RESENDS => {
                    self.send_category(at, Some(revision), flight.resends + 1);
                }
                Settled::Resend(_) | Settled::Refused => {
                    self.processes.commands.switches.remove(at);
                    self.processes_notice(WorkbenchClientNotice::ProcessesNotSwitched);
                }
                Settled::Committed(_) | Settled::Unknown => {
                    self.processes.commands.switches.remove(at);
                    self.processes_command_unknown();
                }
            }
            if self.processes.commands.switches.len() == count {
                at += 1;
            } else {
                changed = true;
            }
        }
        // A switch ends once the layout this window holds shows it, or its page is gone.
        if let Some(state) = self.state.as_ref() {
            let revision = state.cache().revision();
            let snapshot = state.cache().canonical_snapshot();
            self.processes.commands.switches.retain(|switch| {
                switch.landed.is_none_or(|landed| revision < landed)
                    && contents(snapshot).any(|(_, page)| page.content_id == switch.content)
            });
        }
        changed
    }

    fn processes_command_unknown(&mut self) {
        self.processes_notice(WorkbenchClientNotice::ChangeOutcomeUnknown);
        if let Some(state) = self.state.as_mut() {
            state.owe_publication_read();
        }
    }

    pub(super) fn processes_notice(&mut self, notice: WorkbenchClientNotice) {
        let until = self.clock.now() + NOTICE;
        self.command_notice.set(Some((notice, until)));
    }
}

/// What `reply` to `command` leaves.
fn settle(command: &WorkbenchCommand, reply: Result<WorkbenchResponse, bool>) -> Settled {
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
