//! Change machine at every level of a Workspace: a Workspace or a Tab places its later terminals
//! on the chosen machine, and a terminal starts again there in the same folder
//! under that machine's home, else in that home, asking first while it runs a program. A Workspace's
//! change also asks whether what is open in it goes along, which `workspace_move` takes along. One
//! change runs at a time; the Server decides each, and this Client says only when one did not land.
//! `apps/orchbee/docs/machines.md#change-machine` owns the rules.
//!
//! The terminals the Session's moves left on older Terminal Hosts restart through the same changes.
//! The status line's notice names the first of them and counts the rest, and their list shows in
//! the machine picker from the action menu. A Restart there places that terminal on this computer
//! again without asking, one at a time, which restarts it in its folder on the current Host. A
//! restart that fails says so on its row only, and once the list closes the notice names the
//! terminals still left.

use super::WorkbenchClientUi;
use crate::{
    localization::{NoticeContext, WorkbenchClientNotice},
    machine_change::{
        Answer, LeftAgent, LeftIntent, LeftList, LeftRestart, LeftRow, Name, Question,
    },
    machine_refusal::{Refusal, Refused},
    session_capabilities::{SessionAction, serves},
    update_status::LeftTerminals,
    workbench_port::{PendingReply, WorkbenchPort},
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    PanelNode, PresentationBinding, ProtocolVersion, TabConfiguration, TerminalId,
    TerminalPresentationId, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome as Outcome,
    WorkbenchCommandUnavailableReason as Unavailable, WorkbenchPanelId, WorkbenchPlacement,
    WorkbenchRejectionReason as Rejection, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchTerminalGeometry, WorkbenchWorkspaceId,
};
use std::collections::VecDeque;
use std::rc::Rc;
use std::time::Duration;

mod workspace_move;
use workspace_move::TakeAlong;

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
#[derive(Clone)]
pub(super) struct Choice {
    pub(super) level: Level,
    pub(super) machine: WorkbenchPlacement,
    /// Terminals start there now; one that is not connected, or of another version, starts none.
    pub(super) takes_terminals: bool,
    /// The machine's name; empty for this computer.
    pub(super) label: String,
    /// What the terminal runs, for the question a busy terminal asks.
    pub(super) name: Option<Name>,
}

#[derive(Default)]
pub(super) struct MachinePlacement {
    origin: Option<Rc<dyn WorkbenchPort>>,
    change: Option<Change>,
    /// A Workspace's change that may take along what is open in it, from the choice until all of
    /// that has moved.
    along: Option<TakeAlong>,
    /// The question for the machine manager, until it takes it.
    question: Option<Question>,
    /// The terminals the Session's moves left on older Terminal Hosts.
    left: Option<Left>,
}

/// The Tabs of other Areas than the current one, each projected once while terminals are named.
type Projections = Vec<(
    WorkbenchTerminalContextId,
    Option<crate::workbench_projection::ClientContextTabs>,
)>;

/// The terminals the Session's moves left on older Terminal Hosts, and what a person asked of them
/// in their list.
#[derive(Default)]
struct Left {
    /// Each as the Workbench bound it when the moves left it. One that restarted or ended since has
    /// another binding or none, so it is left no more.
    terminals: Vec<TerminalId>,
    /// Restarts asked for and not sent yet, in the order they were asked for.
    queue: VecDeque<TerminalId>,
    /// The restart in flight.
    sending: Option<TerminalId>,
    /// Terminals whose last restart did not restart them; each keeps running on its older Host.
    failed: Vec<TerminalId>,
    /// Terminals a restart placed here though the Workbench may still bind them as before.
    restarted: Vec<TerminalId>,
    /// The machine picker shows their list.
    shown: bool,
    /// They were reported before the Workbench loaded, which names them; the notice waits for it.
    unannounced: bool,
}

impl Left {
    /// Whether `terminal` restarts now or waits its turn.
    fn restarting(&self, terminal: &TerminalId) -> bool {
        self.sending.as_ref() == Some(terminal) || self.queue.contains(terminal)
    }

    fn restart(&self, terminal: &TerminalId) -> LeftRestart {
        if self.restarting(terminal) {
            LeftRestart::Restarting
        } else if self.failed.contains(terminal) {
            LeftRestart::Failed
        } else {
            LeftRestart::Idle
        }
    }
}

/// A terminal left on an older Host as the Workbench holds it now.
struct LeftEntry {
    terminal: TerminalId,
    binding: PresentationBinding,
    level: Level,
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

    /// Whether a change, or a restart of a terminal left on an older Host, is under way, so no list
    /// offers another change.
    pub(super) fn busy(&self) -> bool {
        self.change.is_some()
            || self.along.is_some()
            || self
                .left
                .as_ref()
                .is_some_and(|left| left.sending.is_some() || !left.queue.is_empty())
    }

    pub(super) fn wake(&self) -> Option<Instant> {
        let change = match &self.change {
            Some(Change {
                stage: Stage::Flight { deadline, .. },
                ..
            }) => Some(*deadline),
            _ => None,
        };
        let along = self.along.as_ref().and_then(TakeAlong::wake);
        change.into_iter().chain(along).min()
    }
}

/// Whether a change of `level` names its terminal by its Presentation: a child terminal does, and
/// so does a main terminal of a Panel holding several terminals, which the Panel alone leaves
/// unnamed and the Server refuses `panel-unavailable`.
fn names_member(level: &Level, snapshot: &orchbee_workbench_protocol::Snapshot) -> bool {
    let Level::Terminal {
        context,
        tab,
        panel,
        main,
        ..
    } = level
    else {
        return false;
    };
    !main
        || snapshot
            .terminal_contexts
            .iter()
            .find(|candidate| &candidate.terminal_context_id == context)
            .and_then(|context| {
                context
                    .tabs
                    .iter()
                    .find(|candidate| &candidate.tab_id == tab)
            })
            .and_then(|tab| tab.root.panel(panel))
            .is_some_and(|panel| panel.terminals().nth(1).is_some())
}

/// The action that places `level` on `machine`. A terminal starts again in the grid of this
/// Client's window, which then sizes it to its Panel; the first try asks the Server to refuse while
/// it runs a program. `named` names the terminal by its Presentation, as [`names_member`] decides.
fn action(
    level: &Level,
    machine: &WorkbenchPlacement,
    geometry: WorkbenchTerminalGeometry,
    (if_idle, named): (bool, bool),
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
            ..
        } => {
            let terminal_context_id = context.clone();
            let tab_id = tab.clone();
            let panel_id = panel.clone();
            let presentation_id = named.then(|| member.clone());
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

/// The terminals under `node` of the Tab `tab` in `context` that `left` names, each Panel's main
/// terminal before its children.
fn left_in(
    node: &PanelNode,
    left: &[TerminalId],
    context: &WorkbenchTerminalContextId,
    tab: &WorkbenchTabId,
    entries: &mut Vec<LeftEntry>,
) {
    match node {
        PanelNode::Panel(panel) => {
            let panel_id = &panel.panel_id;
            let members = panel.terminals().flat_map(|terminal| {
                std::iter::once((&terminal.primary_presentation, true)).chain(
                    terminal
                        .child_presentations
                        .iter()
                        .map(|child| (child, false)),
                )
            });
            for (member, main) in members {
                let Some(binding) = member
                    .binding
                    .as_ref()
                    .filter(|binding| left.contains(&binding.terminal_id))
                else {
                    continue;
                };
                entries.push(LeftEntry {
                    terminal: binding.terminal_id.clone(),
                    binding: binding.clone(),
                    level: Level::Terminal {
                        context: context.clone(),
                        tab: tab.clone(),
                        panel: panel_id.clone(),
                        member: member.presentation_id.clone(),
                        main,
                    },
                });
            }
        }
        PanelNode::Split { children, .. } => {
            for child in children.iter() {
                left_in(&child.node, left, context, tab, entries);
            }
        }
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
    /// Before a Workspace's, they are asked whether what is open in it goes along, if anything can.
    pub(super) fn change_machine(&mut self, choice: Choice) {
        if self.machine_placement.busy() {
            return;
        }
        match self.take_along(&choice) {
            Some(along) => {
                self.machine_placement.along = Some(along);
                self.drive_take_along();
            }
            None => {
                self.place(choice);
            }
        }
    }

    /// Changes the machine of the level alone; false when that could not go out, which the notice
    /// says.
    fn place(&mut self, choice: Choice) -> bool {
        let action = action(
            &choice.level,
            &choice.machine,
            self.window_geometry(),
            (true, self.names_member(&choice.level)),
        );
        self.submit_machine_change(choice, action, None, 0)
    }

    /// Whether a change of `level` names its terminal by its Presentation, in the layout this
    /// window holds.
    fn names_member(&self, level: &Level) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| names_member(level, state.cache().canonical_snapshot()))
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

    /// Sends one change; false when it could not go out, which the notice says.
    fn submit_machine_change(
        &mut self,
        choice: Choice,
        action: WorkbenchAction,
        revision: Option<WorkbenchRevision>,
        resends: u8,
    ) -> bool {
        let sent = self.send_machine_change(choice, action, revision, resends);
        if !sent {
            let now = self.clock.now();
            self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now);
        }
        sent
    }

    /// Sends one change; false when it could not go out.
    fn send_machine_change(
        &mut self,
        choice: Choice,
        action: WorkbenchAction,
        revision: Option<WorkbenchRevision>,
        resends: u8,
    ) -> bool {
        let now = self.clock.now();
        let (Some(state), Some(origin), Some(Ok(request_id))) = (
            self.state.as_ref(),
            self.machine_placement.origin.as_ref(),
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
        match origin.request(&WorkbenchRequest::Command(command.clone()), deadline) {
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
                true
            }
            Err(_) => false,
        }
    }

    /// Settles the change's reply, goes on with what a Workspace takes along, and keeps the notice
    /// about the terminals left in step with them; true when what shows changed.
    pub(super) fn drive_machine_placement(&mut self) -> bool {
        let refreshed = self.refresh_left_notice();
        let settled = self.settle_machine_change();
        self.drive_take_along() || settled || refreshed
    }

    /// Settles the change's reply; true when what shows changed.
    fn settle_machine_change(&mut self) -> bool {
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
        let settled = settle(&command, reply);
        if let Some(terminal) = self
            .machine_placement
            .left
            .as_mut()
            .and_then(|left| left.sending.take())
        {
            self.settle_left_restart(terminal, choice, *command, resends, settled);
            return true;
        }
        let landed = matches!(settled, Settled::Done);
        match settled {
            Settled::Done => {}
            Settled::Ask => {
                self.machine_placement.question = Some(Question::Restart {
                    to: choice.label.clone(),
                    name: choice.name.clone(),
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
        // One that goes again is still under way.
        if self.machine_placement.change.is_none() {
            self.follow_workspace(landed);
        }
        // Restarts of terminals left on older Hosts wait for the change before them.
        self.restart_next_left(false);
        true
    }

    /// The question a change asks, once: before a busy terminal restarts, and before a Workspace
    /// goes with what is open in it. A Workspace's comes again with what the Session told since.
    pub fn take_machine_question(&mut self) -> Option<Question> {
        self.machine_placement.question.take()
    }

    /// A task the Server refused because a person disconnected the machine it needs, once.
    pub fn take_machine_refusal(&mut self) -> Option<Refusal> {
        self.state
            .as_mut()
            .and_then(super::WorkbenchClientState::take_machine_refusal)
    }

    /// The person's answer to the question last taken.
    pub fn answer_machine_question(&mut self, answer: Answer) {
        // What the question would have said next goes with it.
        let read = self.machine_placement.question.take().is_none();
        if self.answer_take_along(answer, read) {
            self.restart_next_left(false);
            return;
        }
        let Some(Change {
            choice,
            stage: Stage::Asking,
            ..
        }) = self.machine_placement.change.take()
        else {
            // The connection that asked ended, and with it the change.
            if answer != Answer::Cancel {
                self.note_machine_change(
                    WorkbenchClientNotice::MachineChangeFailed,
                    self.clock.now(),
                );
            }
            return;
        };
        if answer != Answer::Cancel {
            let action = action(
                &choice.level,
                &choice.machine,
                self.window_geometry(),
                (false, self.names_member(&choice.level)),
            );
            self.submit_machine_change(choice, action, None, 0);
        }
        self.restart_next_left(false);
    }

    fn note_machine_change(&mut self, notice: WorkbenchClientNotice, now: Instant) {
        self.command_notice.set(Some((notice, now + NOTICE)));
    }

    /// Takes the terminals the Session's moves left on older Terminal Hosts, and names them in the
    /// status line's notice once any was not reported before; true when that shows. Before the
    /// Workbench loads, the notice waits for it. A restart asked for, or one that failed, stays with
    /// its terminal.
    pub fn report_left_terminals(&mut self, reported: LeftTerminals) -> bool {
        let left = self
            .machine_placement
            .left
            .get_or_insert_with(Left::default);
        let terminals = reported.terminals;
        let news = terminals
            .iter()
            .any(|terminal| !left.terminals.contains(terminal));
        left.queue.retain(|terminal| terminals.contains(terminal));
        left.failed.retain(|terminal| terminals.contains(terminal));
        left.restarted
            .retain(|terminal| terminals.contains(terminal));
        left.terminals = terminals;
        // A Client started after the move hears of them before its Workbench loads.
        left.unannounced = self.state.is_none() && !left.terminals.is_empty();
        news && self.show_left_notice()
    }

    /// Whether the action menu offers the list of the terminals left: some still run in the
    /// Workbench, and no Update is offered, which would move them again.
    pub(super) fn left_list_offered(&self) -> bool {
        self.update_version.is_none() && !self.left_entries().is_empty()
    }

    /// Shows the list of the terminals left, from its menu row; the notice it repeats goes.
    pub(super) fn show_left_terminals(&mut self) {
        let Some(left) = self.machine_placement.left.as_mut() else {
            return;
        };
        left.shown = true;
        self.clear_left_notice();
    }

    /// The list of the terminals left while it shows, for the machine picker: `None` once it
    /// closed, and once none is left, which closes it and the notice.
    pub fn left_terminals_list(&mut self) -> Option<LeftList> {
        if !self
            .machine_placement
            .left
            .as_ref()
            .is_some_and(|left| left.shown)
        {
            return None;
        }
        let rows = self.left_rows();
        if rows.is_empty() {
            if let Some(left) = self.machine_placement.left.as_mut() {
                left.shown = false;
            }
            self.clear_left_notice();
            return None;
        }
        Some(LeftList { rows })
    }

    /// What the person chose in the list of the terminals left.
    pub fn answer_left_terminals(&mut self, intent: LeftIntent) {
        match intent {
            LeftIntent::GoTo(terminal) => {
                if let Some(left) = self.machine_placement.left.as_mut() {
                    left.shown = false;
                }
                self.go_to_left(&terminal);
                self.show_left_notice();
            }
            LeftIntent::Restart(terminal) => self.restart_left(vec![terminal]),
            LeftIntent::RestartAll => {
                let all = self
                    .left_ordered()
                    .into_iter()
                    .map(|entry| entry.terminal)
                    .collect();
                self.restart_left(all);
            }
            LeftIntent::Close => {
                if let Some(left) = self.machine_placement.left.as_mut() {
                    left.shown = false;
                }
                self.show_left_notice();
            }
        }
    }

    /// The terminals of the Workbench the moves left on older Hosts, each Workspace in its order
    /// and each Panel's main terminal before its children. One a restart placed here is left no
    /// more.
    fn left_entries(&self) -> Vec<LeftEntry> {
        let (Some(left), Some(state)) = (self.machine_placement.left.as_ref(), self.state.as_ref())
        else {
            return Vec::new();
        };
        let mut entries = Vec::new();
        for context in &state.cache().canonical_snapshot().terminal_contexts {
            for tab in &context.tabs {
                left_in(
                    &tab.root,
                    &left.terminals,
                    &context.terminal_context_id,
                    &tab.tab_id,
                    &mut entries,
                );
            }
        }
        entries.retain(|entry| !left.restarted.contains(&entry.terminal));
        entries
    }

    /// Those terminals in the sidebar's order: its Workspaces' order, then the Workbench's own
    /// inside each Workspace. A Workspace the sidebar does not list follows those it does.
    fn left_ordered(&self) -> Vec<LeftEntry> {
        let workspaces = &self.search.places().workspaces;
        let rank = |entry: &LeftEntry| {
            let Level::Terminal { context, .. } = &entry.level else {
                return workspaces.len();
            };
            workspaces
                .iter()
                .position(|workspace| {
                    workspace.target.location.terminal_context_id() == Some(context)
                })
                .unwrap_or(workspaces.len())
        };
        let mut entries = self.left_entries();
        entries.sort_by_key(|entry| rank(entry));
        entries
    }

    /// Each terminal left, as the machine picker lists it: by the name the sidebar shows, with its
    /// Workspace, its Agent and its restart.
    fn left_rows(&self) -> Vec<LeftRow> {
        let Some(left) = self.machine_placement.left.as_ref() else {
            return Vec::new();
        };
        let mut projections = Vec::new();
        self.left_ordered()
            .into_iter()
            .map(|entry| {
                let (name, workspace, agent) = self.left_names(&entry, &mut projections);
                LeftRow {
                    restart: left.restart(&entry.terminal),
                    terminal: entry.terminal,
                    name,
                    workspace,
                    agent,
                }
            })
            .collect()
    }

    /// How a terminal left is named, as the person finds it: an Agent by its title, else its
    /// Agent, with that Agent's state, as the sidebar names it; another terminal by its Tab's name
    /// when it is the Tab's only one, else by the name its Panel shows for it. Then its
    /// Workspace's name. `projections` keeps each other Workspace's Tabs, once projected.
    fn left_names(
        &self,
        entry: &LeftEntry,
        projections: &mut Projections,
    ) -> (String, String, Option<LeftAgent>) {
        let locale = self.authored_locale();
        let workspace_name = |name: &str| locale.workspace_display_label(name).to_owned();
        let name = self.found_name(&entry.level, Some(&entry.terminal), projections);
        if let Some(place) = self.agent_place(&entry.terminal) {
            let agent = LeftAgent {
                name: place.provider.clone(),
                state: place.state,
                state_label: place
                    .state_label
                    .clone()
                    .unwrap_or_else(|| locale.machine_picker_text(place.state_key).to_owned()),
            };
            return (name, workspace_name(&place.workspace), Some(agent));
        }
        let Level::Terminal { context, .. } = &entry.level else {
            return (name, String::new(), None);
        };
        let workspace = self
            .search
            .places()
            .workspaces
            .iter()
            .find(|workspace| workspace.target.location.terminal_context_id() == Some(context))
            .map(|workspace| workspace.name.clone())
            .or_else(|| {
                self.state.as_ref().and_then(|state| {
                    state
                        .cache()
                        .canonical_snapshot()
                        .navigation
                        .workspaces
                        .iter()
                        .find(|workspace| workspace.holds_terminal_context(context))
                        .map(|workspace| workspace.label.clone())
                })
            })
            .unwrap_or_default();
        (
            name,
            workspace_name(&crate::machine_overview::display_label(&workspace)),
            None,
        )
    }

    /// The Agent in `terminal`, as the sidebar lists it.
    fn agent_place(&self, terminal: &TerminalId) -> Option<&crate::machine_picker::AgentPlace> {
        self.search
            .places()
            .agents
            .iter()
            .find(|place| place.target.terminal.terminal_id == *terminal)
    }

    /// The name the person finds the terminal at `level` by, whose terminal bound there now is
    /// `bound`: an Agent by its title, else its Agent; another terminal by its Tab's name when it is
    /// the Tab's only one, else by the name its Panel shows for it.
    fn found_name(
        &self,
        level: &Level,
        bound: Option<&TerminalId>,
        projections: &mut Projections,
    ) -> String {
        if let Some(place) = bound.and_then(|terminal| self.agent_place(terminal)) {
            return place
                .title
                .clone()
                .unwrap_or_else(|| place.provider.clone());
        }
        let Level::Terminal {
            context,
            tab,
            panel,
            member,
            ..
        } = level
        else {
            return String::new();
        };
        let name = self
            .panel_terminal_name(context, tab, panel, member, projections)
            .unwrap_or_else(|| self.authored_locale().panel_terminal_label(0).into_owned());
        crate::machine_overview::display_label(&name)
    }

    /// The name the Tab strip shows for the Tab `tab` in `context` when its terminal `member` is
    /// the Tab's only one and the Tab has a name of its own; else the name the Panel `panel` shows
    /// for that terminal: its custom label, the title its program set, or the program it launched.
    fn panel_terminal_name(
        &self,
        context: &WorkbenchTerminalContextId,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
        member: &TerminalPresentationId,
        projections: &mut Projections,
    ) -> Option<String> {
        let state = self.state.as_ref()?;
        let current = state.cache().terminal_context_id() == Some(context);
        if !current && !projections.iter().any(|(id, _)| id == context) {
            // Another Area's Tabs, as the Workbench would show them there.
            let tabs = state.cache().location_of(context).and_then(|location| {
                crate::workbench_projection::project_native_context_tabs(
                    state.cache().canonical_snapshot(),
                    &location,
                )
                .ok()
            });
            projections.push((context.clone(), tabs));
        }
        let tabs = if current {
            state.cache()
        } else {
            projections
                .iter()
                .find(|(id, _)| id == context)
                .and_then(|(_, tabs)| tabs.as_ref())?
        };
        let tab = tabs.tabs().get(tabs.tab_index(tab)?)?;
        let panel = tab.panel(tab.panel_index(panel)?)?;
        let member = panel.presentation(panel.presentation_index(member)?)?;
        // An automatic Tab name follows its only terminal's, which the Panel's name gives.
        if !tab.automatic_label() && tab.panel_count() == 1 && panel.presentation_count() == 1 {
            return Some(tab.tab_label().as_str().to_owned());
        }
        Some(
            self.view()
                .presentation_label(panel, member, self.authored_locale())
                .into_owned(),
        )
    }

    /// Shows the terminal left, as its sidebar row does: its Workspace, Tab and Panel, focused.
    fn go_to_left(&mut self, terminal: &TerminalId) {
        let Some(entry) = self
            .left_entries()
            .into_iter()
            .find(|entry| entry.terminal == *terminal)
        else {
            return;
        };
        if let Some(target) = self.agent_place(terminal).map(|place| place.target.clone()) {
            let _admission = self.navigate_agent(&target);
            return;
        }
        let Level::Terminal {
            context,
            tab,
            panel,
            member,
            ..
        } = entry.level
        else {
            return;
        };
        let Some(destination) = self.state.as_ref().and_then(|state| {
            let location = state.cache().location_of(&context)?;
            Some(crate::client_context::ClientContextTarget {
                session_id: state.cache().session_id().clone(),
                location,
            })
        }) else {
            return;
        };
        let member = crate::workbench_projection::ClientMemberTarget {
            tab,
            panel,
            presentation: member,
        };
        let _admission = self.navigate_terminal(&destination, member, &entry.binding);
    }

    /// Asks to restart each of `terminals` still left and not restarting yet, after the restarts
    /// asked for before, without asking again: the person chose it in the list.
    fn restart_left(&mut self, terminals: Vec<TerminalId>) {
        let Some(left) = self.machine_placement.left.as_mut() else {
            return;
        };
        for terminal in terminals {
            if left.terminals.contains(&terminal)
                && !left.restarted.contains(&terminal)
                && !left.restarting(&terminal)
            {
                left.failed.retain(|failed| *failed != terminal);
                left.queue.push_back(terminal);
            }
        }
        self.restart_next_left(false);
    }

    /// Sends the next restart asked for once no change runs, as a change of the terminal's machine
    /// to this computer that does not ask. Once the last one settles, `ended` among them, the
    /// notice names the terminals still left while their list is closed.
    fn restart_next_left(&mut self, mut ended: bool) {
        while self.machine_placement.change.is_none() && self.machine_placement.along.is_none() {
            let Some(terminal) = self
                .machine_placement
                .left
                .as_mut()
                .and_then(|left| left.queue.pop_front())
            else {
                break;
            };
            // One that ended or restarted since is left no more.
            let Some(entry) = self
                .left_entries()
                .into_iter()
                .find(|entry| entry.terminal == terminal)
            else {
                ended = true;
                continue;
            };
            let choice = Choice {
                level: entry.level,
                machine: WorkbenchPlacement::Local,
                takes_terminals: true,
                label: String::new(),
                name: None,
            };
            let action = action(
                &choice.level,
                &choice.machine,
                self.window_geometry(),
                (false, self.names_member(&choice.level)),
            );
            if self.send_machine_change(choice, action, None, 0) {
                if let Some(left) = self.machine_placement.left.as_mut() {
                    left.sending = Some(terminal);
                }
                return;
            }
            if let Some(left) = self.machine_placement.left.as_mut() {
                left.failed.push(terminal);
            }
            ended = true;
        }
        let idle = self
            .machine_placement
            .left
            .as_ref()
            .is_some_and(|left| left.sending.is_none() && left.queue.is_empty() && !left.shown);
        if ended && idle {
            self.show_left_notice();
        }
    }

    /// What the reply to the restart of `terminal` leaves: a race goes again at the Server's
    /// revision, a terminal restarted or already current is left no more, and anything else did
    /// not restart it, which its row says.
    fn settle_left_restart(
        &mut self,
        terminal: TerminalId,
        choice: Choice,
        command: WorkbenchCommand,
        resends: u8,
        settled: Settled,
    ) {
        let restarted = match settled {
            Settled::Done => true,
            Settled::Resend(revision) if resends < MAXIMUM_RESENDS => {
                if self.send_machine_change(choice, command.action, Some(revision), resends + 1) {
                    if let Some(left) = self.machine_placement.left.as_mut() {
                        left.sending = Some(terminal);
                    }
                    return;
                }
                false
            }
            Settled::Ask | Settled::Resend(_) | Settled::Disconnected | Settled::Notice(_) => false,
        };
        if let Some(left) = self.machine_placement.left.as_mut() {
            if restarted {
                left.restarted.push(terminal);
            } else {
                left.failed.push(terminal);
            }
        }
        self.restart_next_left(true);
    }

    /// How many terminals left are not restarting, and the first of them in the sidebar's order by
    /// the names the sidebar shows; `None` when there is none.
    fn left_notice_facts(&self) -> Option<(u32, String, String)> {
        let left = self.machine_placement.left.as_ref()?;
        let waiting: Vec<LeftEntry> = self
            .left_ordered()
            .into_iter()
            .filter(|entry| !left.restarting(&entry.terminal))
            .collect();
        let first = waiting.first()?;
        let (name, workspace, _) = self.left_names(first, &mut Vec::new());
        Some((
            u32::try_from(waiting.len()).unwrap_or(u32::MAX),
            name,
            workspace,
        ))
    }

    /// Names the first terminal left that is not restarting, and counts them, in the status line's
    /// notice until the person acts; none once all restart or none is left. True when it shows.
    fn show_left_notice(&mut self) -> bool {
        let Some((count, name, workspace)) = self.left_notice_facts() else {
            self.clear_left_notice();
            return false;
        };
        self.command_notice
            .set_context(NoticeContext::LeftTerminal { name, workspace });
        let notice = WorkbenchClientNotice::TerminalsLeft(count);
        match self.state.as_mut() {
            // It lasts until the person acts, like the notices of a finished start.
            Some(state) => state.set_notice(notice),
            None => self.note_machine_change(notice, self.clock.now()),
        }
        true
    }

    /// Keeps the notice about the terminals left in step with them while it shows: it names the
    /// first one not restarting and counts them, and goes once there is none. Terminals reported
    /// before the Workbench loaded are named once it has. True when it changed.
    fn refresh_left_notice(&mut self) -> bool {
        if self.state.is_some()
            && let Some(left) = self.machine_placement.left.as_mut()
            && std::mem::take(&mut left.unannounced)
        {
            return self.show_left_notice();
        }
        let Some(WorkbenchClientNotice::TerminalsLeft(shown)) = self
            .state
            .as_ref()
            .and_then(super::WorkbenchClientState::notice)
        else {
            return false;
        };
        let Some((count, name, workspace)) = self.left_notice_facts() else {
            self.clear_left_notice();
            return true;
        };
        let named = matches!(
            self.command_notice.context(),
            Some(NoticeContext::LeftTerminal { name: shown_name, workspace: shown_workspace })
                if *shown_name == name && *shown_workspace == workspace
        );
        if shown == count && named {
            return false;
        }
        self.show_left_notice()
    }

    fn clear_left_notice(&mut self) {
        let left = |notice: &WorkbenchClientNotice| {
            matches!(notice, WorkbenchClientNotice::TerminalsLeft(_))
        };
        if let Some(state) = self.state.as_mut()
            && state.notice().is_some_and(|notice| left(&notice))
        {
            state.clear_notice();
        }
        self.command_notice.clear_if(left);
    }
}
