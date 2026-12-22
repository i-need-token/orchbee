//! A drag of a Tab or a Panel's title that a rest on a sidebar Workspace row carried on to another
//! Workspace. The rest shows that Workspace, and an end without a move shows again the Area of Tabs
//! the drag started in. A release that lands sends the move as it stands, named by the Area it
//! leaves, since this window then shows another Area than that one: a revision the Server refuses
//! sends it again at the newer one, a refusal says so on the status line, and once it lands this
//! window shows it there unless the person acted since.

use super::WorkbenchClientUi;
use crate::client_actions::MovedTabs;
use crate::client_view::ClientActionDisposition;
use crate::localization::WorkbenchClientNotice;
use crate::tui_hit_map::DropDestination;
use crate::workbench_client::input::{CarriedDrop, CarriedFrom};
use crate::workbench_port::{PendingReply, WorkbenchPort};
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::{MovedTarget, wire_direction};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::area_command::{
    WorkbenchAreaCommandCommit as Commit, WorkbenchAreaCommandPrecommit as Precommit,
    WorkbenchAreaCommandSubmission as Submission, classify_area_outcome,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome as Outcome,
    WorkbenchPanelId, WorkbenchPanelRelocateDestination, WorkbenchRejectionReason as Rejection,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision,
    WorkbenchTabRelocateDestination, WorkbenchTerminalContextId,
};
use std::rc::Rc;
use std::time::Duration;

/// How long one move waits for its reply.
const REPLY: Duration = Duration::from_secs(30);

/// How long a refused move's notice stays on the status line.
const NOTICE: Duration = Duration::from_secs(5);

/// How often a move the Server refused for a newer revision goes again.
const MAXIMUM_RESENDS: u8 = 3;

#[derive(Default)]
pub(super) struct CarriedMoves {
    origin: Option<Rc<dyn WorkbenchPort>>,
    flight: Option<Flight>,
}

/// A move on its way.
struct Flight {
    command: Box<WorkbenchCommand>,
    request: Box<dyn PendingReply>,
    deadline: Instant,
    resends: u8,
    /// The Area this window showed when the drag was released.
    shown: ClientContextLocation,
    /// The Panel a moved Tab shows where it lands.
    panel: Option<WorkbenchPanelId>,
}

/// What a reply leaves.
enum Settled {
    Landed {
        terminal_context_id: WorkbenchTerminalContextId,
        target: MovedTarget,
        revision: WorkbenchRevision,
    },
    Resend(WorkbenchRevision),
    Notice(WorkbenchClientNotice),
    /// Whether the move happened is unknown, so the layout is read again.
    Unknown,
}

impl CarriedMoves {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    pub(super) fn wake(&self) -> Option<Instant> {
        self.flight.as_ref().map(|flight| flight.deadline)
    }
}

impl WorkbenchClientUi {
    /// Shows `location` for a drag that rests on its Workspace's sidebar row, or that ends without
    /// a move and shows again the Area it started in. `None` while this window cannot now.
    pub(super) fn show_drag_location(
        &mut self,
        location: &ClientContextLocation,
    ) -> Option<ClientActionDisposition> {
        if self.retirement_failure.is_some() || self.modal_owns_input() {
            return None;
        }
        let state = self.state.as_ref()?;
        if state.cache().location() == location {
            return Some(ClientActionDisposition::KeepNavigator);
        }
        if !state.selectable_location(location) {
            return None;
        }
        self.select_location(location.clone())
            .map(|_| ClientActionDisposition::KeepNavigator)
    }

    /// Sends the move a released drag carried on to the Workspace this window shows; `None` when
    /// it cannot go, which leaves the drag to show again the Area it started in.
    pub(super) fn drop_carried(
        &mut self,
        carried: &CarriedFrom,
        drop: &CarriedDrop,
    ) -> Option<ClientActionDisposition> {
        if self.carried_moves.flight.is_some()
            || self.retirement_failure.is_some()
            || self.modal_owns_input()
            || !self.serves_area_commands()
        {
            return None;
        }
        let state = self.state.as_ref()?;
        let (action, panel) = match (carried, drop) {
            (CarriedFrom::Tabs { from, moved }, CarriedDrop::Area { area, index }) => {
                (from != area).then_some(())?;
                let (tab_id, group_id) = match moved {
                    MovedTabs::Tab(tab) => (Some(tab.clone()), None),
                    MovedTabs::Group(group) => (None, Some(group.clone())),
                };
                (
                    WorkbenchAction::TabRelocate {
                        terminal_context_id: from.clone(),
                        tab_id,
                        group_id,
                        destination: WorkbenchTabRelocateDestination::Area {
                            terminal_context_id: area.clone(),
                            index: *index,
                        },
                    },
                    Some(state.remembered_panel(from, moved)?),
                )
            }
            (CarriedFrom::Panel { from, tab, panel }, CarriedDrop::Shown { area, destination }) => {
                (from != area && state.cache().terminal_context_id() == Some(area)).then_some(())?;
                let destination = match destination {
                    DropDestination::Split {
                        panel: target,
                        direction,
                    } => WorkbenchPanelRelocateDestination::Tab {
                        terminal_context_id: Some(area.clone()),
                        tab_id: state
                            .cache()
                            .tabs()
                            .iter()
                            .find(|shown| shown.panel_by_id(target).is_some())?
                            .tab_id()
                            .clone(),
                        target_panel_id: Some(target.clone()),
                        direction: wire_direction(*direction),
                    },
                    DropDestination::NewTab { index } => {
                        WorkbenchPanelRelocateDestination::NewTab {
                            terminal_context_id: Some(area.clone()),
                            label: None,
                            index: *index,
                        }
                    }
                    // A carried Panel lands on the Area this window focuses alone.
                    DropDestination::Float
                    | DropDestination::AreaTab { .. }
                    | DropDestination::AreaSplit { .. } => return None,
                };
                (
                    WorkbenchAction::PanelRelocate {
                        terminal_context_id: from.clone(),
                        tab_id: tab.clone(),
                        panel_id: panel.clone(),
                        destination,
                    },
                    None,
                )
            }
            _ => return None,
        };
        let shown = state.cache().location().clone();
        self.send_carried_move(action, shown, panel, None, (0, None))
            .then_some(ClientActionDisposition::KeepNavigator)
    }

    /// Sends one move, the `resends`th time, at `revision` or the layout's; false when it could
    /// not go out. A resend of `previous` keeps showing it where it lands while that one did.
    fn send_carried_move(
        &mut self,
        action: WorkbenchAction,
        shown: ClientContextLocation,
        panel: Option<WorkbenchPanelId>,
        revision: Option<WorkbenchRevision>,
        (resends, previous): (u8, Option<&WorkbenchRequestId>),
    ) -> bool {
        let now = self.clock.now();
        let (Some(state), Some(origin), Some(Ok(request_id))) = (
            self.state.as_mut(),
            self.carried_moves.origin.as_ref(),
            self.mailbox
                .as_ref()
                .map(|mailbox| mailbox.allocate_workbench_request_id()),
        ) else {
            return false;
        };
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id,
            session_id: state.cache().session_id().clone(),
            expected_revision: revision.unwrap_or_else(|| state.cache().revision()),
            action,
        };
        let deadline = now + REPLY;
        let Ok(request) = origin.request(&WorkbenchRequest::Command(command.clone()), deadline)
        else {
            return false;
        };
        state.note_move_sent(command.request_id.clone(), previous);
        self.carried_moves.flight = Some(Flight {
            command: Box::new(command),
            request,
            deadline,
            resends,
            shown,
            panel,
        });
        true
    }

    /// Settles the move's reply; true when what shows changed.
    pub(super) fn drive_carried_moves(&mut self) -> bool {
        let Some(reply) = self
            .carried_moves
            .flight
            .as_ref()
            .and_then(|flight| flight.request.poll())
        else {
            return false;
        };
        let Some(flight) = self.carried_moves.flight.take() else {
            return false;
        };
        let now = self.clock.now();
        let refused = not_moved(&flight.command.action);
        match settle(&flight, reply) {
            Settled::Landed {
                terminal_context_id,
                target,
                revision,
            } => {
                if let Some(state) = self.state.as_mut() {
                    state.note_move_landed(
                        &flight.command.request_id,
                        flight.shown,
                        terminal_context_id,
                        target,
                        revision,
                    );
                }
            }
            Settled::Resend(revision) if flight.resends < MAXIMUM_RESENDS => {
                let Flight {
                    command,
                    resends,
                    shown,
                    panel,
                    ..
                } = flight;
                let previous = command.request_id;
                if !self.send_carried_move(
                    command.action,
                    shown,
                    panel,
                    Some(revision),
                    (resends + 1, Some(&previous)),
                ) {
                    self.command_notice.set(Some((refused, now + NOTICE)));
                }
            }
            Settled::Resend(_) => self.command_notice.set(Some((refused, now + NOTICE))),
            Settled::Notice(notice) => self.command_notice.set(Some((notice, now + NOTICE))),
            Settled::Unknown => {
                self.command_notice.set(Some((
                    WorkbenchClientNotice::ChangeOutcomeUnknown,
                    now + NOTICE,
                )));
                if let Some(state) = self.state.as_mut() {
                    state.owe_publication_read();
                }
            }
        }
        true
    }
}

/// The notice a refused move of `action` shows.
const fn not_moved(action: &WorkbenchAction) -> WorkbenchClientNotice {
    match action {
        WorkbenchAction::TabRelocate { .. } => WorkbenchClientNotice::TabNotMoved,
        _ => WorkbenchClientNotice::PanelNotApplied,
    }
}

/// What `reply` to the move `flight` leaves.
fn settle(flight: &Flight, reply: Result<WorkbenchResponse, bool>) -> Settled {
    let command = &flight.command;
    let outcome = match reply {
        Ok(WorkbenchResponse::Command(result)) if result.request_id == command.request_id => {
            result.outcome
        }
        Err(false) => return Settled::Notice(not_moved(&command.action)),
        Ok(_) | Err(true) => return Settled::Unknown,
    };
    let refusal = |reason, revision| match reason {
        Rejection::RevisionMismatch => Settled::Resend(revision),
        Rejection::LastDockedArea => Settled::Notice(WorkbenchClientNotice::LastDockedArea),
        Rejection::ResourceLimit if command.action.adds_split() => {
            Settled::Notice(WorkbenchClientNotice::SplitLimit)
        }
        _ => Settled::Notice(not_moved(&command.action)),
    };
    if let WorkbenchAction::TabRelocate { .. } = &command.action {
        return match classify_area_outcome(command, outcome) {
            Ok(Submission::Committed(Commit::TabRelocated {
                revision,
                terminal_context_id,
                tab_id,
            })) => match &flight.panel {
                Some(panel) => Settled::Landed {
                    terminal_context_id,
                    target: MovedTarget {
                        tab: tab_id,
                        panel: panel.clone(),
                        shown: None,
                    },
                    revision,
                },
                None => Settled::Unknown,
            },
            Ok(Submission::DefinitePrecommit(Precommit::Rejected { revision, reason })) => {
                refusal(reason, revision)
            }
            Ok(
                Submission::DefinitePrecommit(Precommit::Denied | Precommit::Unavailable { .. })
                | Submission::DefinitelyNotSubmitted(_),
            ) => Settled::Notice(WorkbenchClientNotice::TabNotMoved),
            Ok(Submission::Committed(_) | Submission::OutcomeUnknown { .. }) | Err(_) => {
                Settled::Unknown
            }
        };
    }
    let WorkbenchAction::PanelRelocate {
        terminal_context_id: from,
        tab_id: tab,
        panel_id: panel,
        destination,
    } = &command.action
    else {
        return Settled::Unknown;
    };
    let successor = |revision: WorkbenchRevision| {
        command.expected_revision.value().checked_add(1) == Some(revision.value())
    };
    let (area, target_tab) = match destination {
        WorkbenchPanelRelocateDestination::Tab {
            terminal_context_id: Some(area),
            tab_id,
            ..
        } => (area, Some(tab_id)),
        WorkbenchPanelRelocateDestination::NewTab {
            terminal_context_id: Some(area),
            ..
        } => (area, None),
        _ => return Settled::Unknown,
    };
    match outcome {
        Outcome::PanelRelocated {
            revision,
            terminal_context_id,
            tab_id,
            panel_id,
            target_tab_id,
            transfer,
            ..
        } if successor(revision)
            && (&terminal_context_id, &tab_id, &panel_id) == (from, tab, panel)
            && target_tab == Some(&target_tab_id) =>
        {
            Settled::Landed {
                terminal_context_id: transfer.map_or_else(
                    || area.clone(),
                    |transfer| transfer.target_terminal_context_id,
                ),
                target: MovedTarget {
                    tab: target_tab_id,
                    panel: panel_id,
                    shown: None,
                },
                revision,
            }
        }
        Outcome::PanelRelocatedToNewTab {
            revision,
            terminal_context_id,
            tab_id,
            panel_id,
            new_tab_id,
            transfer,
        } if successor(revision)
            && (&terminal_context_id, &tab_id, &panel_id) == (from, tab, panel)
            && target_tab.is_none() =>
        {
            Settled::Landed {
                terminal_context_id: transfer.map_or_else(
                    || area.clone(),
                    |transfer| transfer.target_terminal_context_id,
                ),
                target: MovedTarget {
                    tab: new_tab_id,
                    panel: panel_id,
                    shown: None,
                },
                revision,
            }
        }
        Outcome::Rejected { revision, reason } => refusal(reason, revision),
        Outcome::Denied {} | Outcome::Unavailable { .. } => {
            Settled::Notice(WorkbenchClientNotice::PanelNotApplied)
        }
        _ => Settled::Unknown,
    }
}
