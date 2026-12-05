//! Change machine at every level of a Workspace: a Workspace or a Tab places its later terminals
//! on the chosen machine, and a terminal starts again there in the same folder
//! under that machine's home, else in that home, asking first while it runs a program. One change
//! runs at a time; the Server decides each, and this Client says only when one did not land.
//! `apps/orchbee/docs/machines.md#change-machine` owns the rules.

use super::WorkbenchClientUi;
use crate::{
    localization::WorkbenchClientNotice,
    machine_change::{Name, Question, Stops},
    machine_refusal::{Refusal, Refused},
    session_capabilities::{SessionAction, serves},
    workbench_port::{PendingReply, WorkbenchPort},
};
use orchbee_workbench_protocol::{
    ProtocolVersion, TabConfiguration, TerminalPresentationId, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome as Outcome, WorkbenchCommandUnavailableReason as Unavailable,
    WorkbenchPanelId, WorkbenchPlacement, WorkbenchRejectionReason as Rejection, WorkbenchRequest,
    WorkbenchResponse, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchTerminalGeometry, WorkbenchWorkspaceId,
};
use std::rc::Rc;
use std::time::{Duration, Instant};

/// How long one change waits for its reply: a Workspace's finds its folder on that machine, and a
/// terminal's starts the new terminal there.
const REPLY: Duration = Duration::from_secs(30);
/// How long a notice shows.
const NOTICE: Duration = Duration::from_secs(5);
/// How often a change refused for a revision race goes again, at the revision the Server named.
const MAXIMUM_RESENDS: u8 = 3;

/// The level a change applies to.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Level {
    Workspace(WorkbenchWorkspaceId),
    Tab {
        context: WorkbenchTerminalContextId,
        tab: WorkbenchTabId,
    },
    /// One terminal of a Panel: its main terminal, which a change of the Panel changes, or a child.
    Terminal {
        context: WorkbenchTerminalContextId,
        tab: WorkbenchTabId,
        panel: WorkbenchPanelId,
        member: TerminalPresentationId,
        main: bool,
    },
}

/// The change a person chose in a level's list.
pub(super) struct Choice {
    pub(super) level: Level,
    pub(super) machine: WorkbenchPlacement,
    /// The machine's name; empty for this computer.
    pub(super) label: String,
    /// What the terminal runs, for the question a busy terminal asks.
    pub(super) name: Option<Name>,
}

#[derive(Default)]
pub(super) struct MachinePlacement {
    origin: Option<Rc<dyn WorkbenchPort>>,
    change: Option<Change>,
    /// The question for the machine manager, until it takes it.
    question: Option<Question>,
}

struct Change {
    choice: Choice,
    stage: Stage,
    resends: u8,
}

enum Stage {
    Flight {
        command: Box<WorkbenchCommand>,
        request: Box<dyn PendingReply>,
        deadline: Instant,
    },
    /// The person answers whether to restart the busy terminal.
    Asking,
}

/// What a reply leaves.
enum Settled {
    Done,
    Ask,
    Resend(WorkbenchRevision),
    /// The machine is not connected, which the machine manager's notice says with how to connect.
    Disconnected,
    Notice(WorkbenchClientNotice),
}

impl MachinePlacement {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    /// Whether a change is under way, so no list offers another.
    pub(super) const fn busy(&self) -> bool {
        self.change.is_some()
    }

    pub(super) fn wake(&self) -> Option<Instant> {
        match &self.change {
            Some(Change {
                stage: Stage::Flight { deadline, .. },
                ..
            }) => Some(*deadline),
            _ => None,
        }
    }
}

/// The action that places `level` on `machine`. A terminal starts again in the grid of this
/// Client's window, which then sizes it to its Panel; the first try asks the Server to refuse while
/// it runs a program.
fn action(
    level: &Level,
    machine: &WorkbenchPlacement,
    geometry: WorkbenchTerminalGeometry,
    if_idle: bool,
) -> WorkbenchAction {
    match level {
        Level::Workspace(workspace_id) => WorkbenchAction::WorkspaceSetMachine {
            workspace_id: workspace_id.clone(),
            machine: machine.clone(),
        },
        // The Server records none for the Workspace's machine, so the Tab follows it again.
        Level::Tab { context, tab } => WorkbenchAction::TabsConfigure {
            terminal_context_id: context.clone(),
            operation: TabConfiguration::SetMachine {
                tab_id: tab.clone(),
                machine: Some(machine.clone()),
            },
        },
        Level::Terminal {
            context,
            tab,
            panel,
            member,
            main,
        } => {
            let terminal_context_id = context.clone();
            let tab_id = tab.clone();
            let panel_id = panel.clone();
            let presentation_id = (!main).then(|| member.clone());
            let machine = machine.clone();
            if if_idle {
                WorkbenchAction::PanelSetMachineIfIdle {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id,
                    machine,
                    geometry,
                }
            } else {
                WorkbenchAction::PanelSetMachine {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id,
                    machine,
                    geometry,
                }
            }
        }
    }
}

/// What `reply` to `command` leaves. A terminal that did not start shows its own failure in its
/// Panel, and a level already on that machine changes nothing.
fn settle(command: &WorkbenchCommand, reply: Result<WorkbenchResponse, bool>) -> Settled {
    let outcome = match reply {
        Ok(WorkbenchResponse::Command(result))
            if result.request_id == command.request_id
                && command.admits_machine_change_outcome(&result.outcome) =>
        {
            result.outcome
        }
        Err(false) => return Settled::Notice(WorkbenchClientNotice::MachineChangeFailed),
        Ok(_) | Err(true) => return Settled::Notice(WorkbenchClientNotice::ChangeOutcomeUnknown),
    };
    match outcome {
        Outcome::WorkspacePrimaryDirectoryAccepted { .. }
        | Outcome::TabsConfigured { .. }
        | Outcome::PanelTerminalCreated { .. }
        | Outcome::Unchanged { .. } => Settled::Done,
        Outcome::Rejected {
            reason: Rejection::ConfirmationRequired,
            ..
        } => Settled::Ask,
        Outcome::Rejected {
            reason: Rejection::RevisionMismatch,
            revision,
        } => Settled::Resend(revision),
        Outcome::Unavailable {
            reason: Unavailable::MachineDisconnected | Unavailable::NoCompatibleWorker,
        } => Settled::Disconnected,
        Outcome::Unavailable {
            reason: Unavailable::TerminalLimitReached,
        } => Settled::Notice(WorkbenchClientNotice::TerminalLimitReached),
        _ => Settled::Notice(WorkbenchClientNotice::MachineChangeFailed),
    }
}

impl WorkbenchClientUi {
    /// Whether every level offers Change machine: the Session changes machines, and another
    /// machine is saved or, with none saved, a level runs on a machine no longer saved, which it
    /// can leave only so.
    pub(super) fn machine_placement_offered(&self) -> bool {
        self.machine_facts.as_ref().is_some_and(|facts| {
            !facts.machines.is_empty()
                || self.state.as_ref().is_some_and(|state| {
                    crate::machine_marks::runs_elsewhere(state.cache().canonical_snapshot())
                })
        }) && serves(
            self.start_jobs.session_capabilities().as_ref(),
            SessionAction::ChangeMachine,
        )
    }

    /// Starts the change the person chose; one already under way keeps the lists from offering it.
    pub(super) fn change_machine(&mut self, choice: Choice) {
        if self.machine_placement.change.is_some() {
            return;
        }
        let action = action(&choice.level, &choice.machine, self.window_geometry(), true);
        self.submit_machine_change(choice, action, None, 0);
    }

    /// The grid of this Client's window, else the one a creation asks for without one.
    fn window_geometry(&self) -> WorkbenchTerminalGeometry {
        self.state
            .as_ref()
            .map(super::WorkbenchClientState::latest_geometry)
            .and_then(|geometry| {
                WorkbenchTerminalGeometry::new(
                    geometry.columns(),
                    geometry.rows(),
                    geometry.cell_pixel_width(),
                    geometry.cell_pixel_height(),
                )
                .ok()
            })
            .or_else(|| WorkbenchTerminalGeometry::new(80, 24, 0, 0).ok())
            .expect("an 80x24 grid is a valid terminal geometry")
    }

    fn submit_machine_change(
        &mut self,
        choice: Choice,
        action: WorkbenchAction,
        revision: Option<WorkbenchRevision>,
        resends: u8,
    ) {
        let now = self.clock.now();
        let (Some(state), Some(origin), Some(Ok(request_id))) = (
            self.state.as_ref(),
            self.machine_placement.origin.as_ref(),
            self.mailbox
                .as_ref()
                .map(|mailbox| mailbox.allocate_workbench_request_id()),
        ) else {
            self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now);
            return;
        };
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id,
            session_id: state.cache().session_id().clone(),
            expected_revision: revision.unwrap_or_else(|| state.cache().revision()),
            action,
        };
        let deadline = now + REPLY;
        match origin.request(
            &WorkbenchRequest::Command(command.clone()),
            deadline,
            self.clock.clone(),
        ) {
            Ok(request) => {
                self.machine_placement.change = Some(Change {
                    choice,
                    stage: Stage::Flight {
                        command: Box::new(command),
                        request,
                        deadline,
                    },
                    resends,
                });
            }
            Err(_) => self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now),
        }
    }

    /// Settles the change's reply; true when what shows changed.
    pub(super) fn drive_machine_placement(&mut self) -> bool {
        let Some(Change {
            stage: Stage::Flight { request, .. },
            ..
        }) = &self.machine_placement.change
        else {
            return false;
        };
        let Some(reply) = request.poll() else {
            return false;
        };
        let Some(Change {
            choice,
            stage: Stage::Flight { command, .. },
            resends,
        }) = self.machine_placement.change.take()
        else {
            return false;
        };
        let now = self.clock.now();
        match settle(&command, reply) {
            Settled::Done => {}
            Settled::Ask => {
                self.machine_placement.question = Some(Question {
                    to: choice.label.clone(),
                    stops: Stops::Busy {
                        count: 1,
                        names: choice.name.iter().cloned().collect(),
                    },
                });
                self.machine_placement.change = Some(Change {
                    choice,
                    stage: Stage::Asking,
                    resends,
                });
            }
            Settled::Resend(revision) if resends < MAXIMUM_RESENDS => {
                self.submit_machine_change(choice, command.action, Some(revision), resends + 1);
            }
            Settled::Resend(_) => {
                self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now);
            }
            Settled::Disconnected => {
                let refusal = Refusal {
                    refused: Refused::ChangeMachine {
                        workspace: matches!(choice.level, Level::Workspace(_)),
                    },
                    machine: choice.machine.machine().cloned(),
                };
                match self.state.as_mut() {
                    Some(state) => state.refuse_for_machine(refusal),
                    None => {
                        self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now)
                    }
                }
            }
            Settled::Notice(notice) => self.note_machine_change(notice, now),
        }
        true
    }

    /// The question a busy terminal's restart asks, once.
    pub(in crate::workbench_client) fn take_machine_question(&mut self) -> Option<Question> {
        self.machine_placement.question.take()
    }

    /// A task the Server refused because a person disconnected the machine it needs, once.
    pub(in crate::workbench_client) fn take_machine_refusal(&mut self) -> Option<Refusal> {
        self.state
            .as_mut()
            .and_then(super::WorkbenchClientState::take_machine_refusal)
    }

    /// The person's answer to the question last taken: whether to restart the terminal.
    pub(in crate::workbench_client) fn answer_machine_question(&mut self, confirm: bool) {
        let Some(Change {
            choice,
            stage: Stage::Asking,
            ..
        }) = self.machine_placement.change.take()
        else {
            return;
        };
        if confirm {
            let action = action(
                &choice.level,
                &choice.machine,
                self.window_geometry(),
                false,
            );
            self.submit_machine_change(choice, action, None, 0);
        }
    }

    fn note_machine_change(&mut self, notice: WorkbenchClientNotice, now: Instant) {
        self.command_notice.set(Some((notice, now + NOTICE)));
    }
}
