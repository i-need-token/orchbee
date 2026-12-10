//! Change machine at every level of a Workspace: a Workspace or a Tab places its later terminals
//! on the chosen machine, and a terminal starts again there in the same folder
//! under that machine's home, else in that home, asking first while it runs a program. One change
//! runs at a time; the Server decides each, and this Client says only when one did not land.
//! `apps/orchbee/docs/machines.md#change-machine` owns the rules.
//!
//! Restart terminals… uses the same changes: once the Session's moves left terminals on older
//! Terminal Hosts, it asks once, naming them, then places each on this computer again, one at a
//! time, which restarts it in its folder on the current Host, and says how many did not restart.

use super::WorkbenchClientUi;
use crate::{
    localization::{NoticeContext, WorkbenchClientNotice},
    machine_change::{LeftName, Name, Question, Stops},
    machine_refusal::{Refusal, Refused},
    session_capabilities::{SessionAction, serves},
    update_status::LeftTerminals,
    workbench_port::{PendingReply, WorkbenchPort},
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    PanelNode, ProtocolVersion, TabConfiguration, TerminalId, TerminalPresentationId,
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome as Outcome,
    WorkbenchCommandUnavailableReason as Unavailable, WorkbenchPanelId, WorkbenchPlacement,
    WorkbenchRejectionReason as Rejection, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchTerminalGeometry, WorkbenchWorkspaceId,
};
use std::collections::VecDeque;
use std::rc::Rc;
use std::time::Duration;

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
    /// The terminals the Session's moves left on older Terminal Hosts, which Restart terminals…
    /// restarts on this computer.
    left: Option<LeftTerminals>,
    /// Restart terminals…, from its question until its last restart settles.
    restarts: Option<Restarts>,
}

/// Restart terminals…: while the person answers, the terminals it asks about; once confirmed,
/// those whose restart is still to be sent.
struct Restarts {
    queue: VecDeque<Level>,
    asking: bool,
    /// How many restarts sent did not restart their terminal.
    failed: u32,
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

    /// Whether a change or Restart terminals… is under way, so no list offers another.
    pub(super) const fn busy(&self) -> bool {
        self.change.is_some() || self.restarts.is_some()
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

/// The levels of the terminals under `node` of the Tab `tab` in `context` that `left` names, each
/// Panel's main terminal before its children.
fn left_in(
    node: &PanelNode,
    left: &[TerminalId],
    context: &WorkbenchTerminalContextId,
    tab: &WorkbenchTabId,
    levels: &mut Vec<Level>,
) {
    match node {
        PanelNode::Panel {
            child_presentations,
            panel_id,
            primary_presentation,
        } => {
            let members = std::iter::once((primary_presentation, true))
                .chain(child_presentations.iter().map(|child| (child, false)));
            for (member, main) in members {
                if member
                    .binding
                    .as_ref()
                    .is_some_and(|binding| left.contains(&binding.terminal_id))
                {
                    levels.push(Level::Terminal {
                        context: context.clone(),
                        tab: tab.clone(),
                        panel: panel_id.clone(),
                        member: member.presentation_id.clone(),
                        main,
                    });
                }
            }
        }
        PanelNode::Split { children, .. } => {
            for child in children.iter() {
                left_in(&child.node, left, context, tab, levels);
            }
        }
    }
}

/// How many terminals the Panels under `node` hold, main terminals and children alike.
fn terminals_in(node: &PanelNode) -> usize {
    match node {
        PanelNode::Panel {
            child_presentations,
            ..
        } => 1 + child_presentations.len(),
        PanelNode::Split { children, .. } => {
            children.iter().map(|child| terminals_in(&child.node)).sum()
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
    pub(super) fn change_machine(&mut self, choice: Choice) {
        if self.machine_placement.busy() {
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

    /// Sends one change; false when it could not go out, which the notice says.
    fn submit_machine_change(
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
            self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now);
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
            Err(_) => {
                self.note_machine_change(WorkbenchClientNotice::MachineChangeFailed, now);
                false
            }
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
        let settled = settle(&command, reply);
        if self.machine_placement.restarts.is_some() {
            self.settle_left_restart(choice, *command, resends, settled);
            return true;
        }
        match settled {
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
    pub fn take_machine_question(&mut self) -> Option<Question> {
        self.machine_placement.question.take()
    }

    /// A task the Server refused because a person disconnected the machine it needs, once.
    pub fn take_machine_refusal(&mut self) -> Option<Refusal> {
        self.state
            .as_mut()
            .and_then(super::WorkbenchClientState::take_machine_refusal)
    }

    /// The person's answer to the question last taken: whether to restart the terminal, or the
    /// terminals Restart terminals… named. Declined, Restart terminals… stays offered.
    pub fn answer_machine_question(&mut self, confirm: bool) {
        if let Some(restarts) = self
            .machine_placement
            .restarts
            .as_mut()
            .filter(|restarts| restarts.asking)
        {
            if confirm {
                restarts.asking = false;
                self.restart_next_left();
            } else {
                self.machine_placement.restarts = None;
            }
            return;
        }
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

    /// Takes the terminals the Session's moves left on older Terminal Hosts, and says how many of
    /// them the Workbench shows and the oldest Host's version; true when that notice shows.
    pub fn report_left_terminals(&mut self, left: LeftTerminals) -> bool {
        let version = left.version.clone();
        self.machine_placement.left = Some(left);
        let Some(count) = u32::try_from(self.left_levels().len())
            .ok()
            .filter(|count| *count > 0)
        else {
            return false;
        };
        self.command_notice
            .set_context(NoticeContext::HostVersion(version));
        let notice = WorkbenchClientNotice::TerminalsLeft(count);
        match self.state.as_mut() {
            // It lasts until the person acts, like the notices of a finished start.
            Some(state) => state.set_notice(notice),
            None => self.note_machine_change(notice, self.clock.now()),
        }
        true
    }

    /// Whether the action menu offers Restart terminals…: terminals the moves left on older
    /// Hosts still run in the Workbench, no Update is offered, which would move them again, and
    /// no change runs.
    pub(super) fn left_restart_offered(&self) -> bool {
        self.update_version.is_none()
            && !self.machine_placement.busy()
            && !self.left_levels().is_empty()
    }

    /// The terminals of the Workbench the moves left on older Hosts, in its order, as the levels
    /// their restart changes. A terminal that ended or restarted since has another binding.
    fn left_levels(&self) -> Vec<Level> {
        let (Some(left), Some(state)) = (self.machine_placement.left.as_ref(), self.state.as_ref())
        else {
            return Vec::new();
        };
        let mut levels = Vec::new();
        for context in &state.cache().canonical_snapshot().terminal_contexts {
            for tab in &context.tabs {
                left_in(
                    &tab.root,
                    &left.terminals,
                    &context.terminal_context_id,
                    &tab.tab_id,
                    &mut levels,
                );
            }
        }
        levels
    }

    /// Restart terminals…: asks once, naming every terminal it restarts as the Workbench shows
    /// it and the Session's version, on whose Host they start again; nothing restarts until the
    /// person confirms.
    pub(super) fn ask_left_restart(&mut self) {
        if self.machine_placement.busy() {
            return;
        }
        let Some(version) = self
            .machine_placement
            .left
            .as_ref()
            .map(|left| left.session_version.clone())
        else {
            return;
        };
        let (queue, names): (VecDeque<Level>, Vec<LeftName>) =
            self.left_names(self.left_levels()).into_iter().unzip();
        if queue.is_empty() {
            return;
        }
        self.machine_placement.question = Some(Question {
            to: String::new(),
            stops: Stops::Left { names, version },
        });
        self.machine_placement.restarts = Some(Restarts {
            queue,
            asking: true,
            failed: 0,
        });
    }

    /// Each terminal of `levels` with the name the Workbench shows for it, as its Panel names it,
    /// else by its Tab's label and the plain word for a terminal. A terminal no Tab of the
    /// Workbench holds is dropped, so it is neither named nor restarted.
    fn left_names(&self, levels: Vec<Level>) -> Vec<(Level, LeftName)> {
        let Some(state) = self.state.as_ref() else {
            return Vec::new();
        };
        let locale = self.authored_locale();
        let view = self.view();
        let mut contexts: Vec<(
            WorkbenchTerminalContextId,
            Option<crate::workbench_projection::ClientContextTabs>,
        )> = Vec::new();
        let mut named = Vec::new();
        for level in levels {
            let Level::Terminal {
                context,
                tab,
                panel,
                member,
                ..
            } = &level
            else {
                continue;
            };
            if state.cache().terminal_context_id() != Some(context)
                && !contexts.iter().any(|(id, _)| id == context)
            {
                // Another Workspace's Tabs, as the Workbench would show them there.
                let tabs = state
                    .cache()
                    .navigation()
                    .iter()
                    .find(|other| other.location.terminal_context_id() == Some(context))
                    .and_then(|other| {
                        crate::workbench_projection::project_native_context_tabs(
                            state.cache().canonical_snapshot(),
                            &other.location,
                        )
                        .ok()
                    });
                contexts.push((context.clone(), tabs));
            }
            let tabs = if state.cache().terminal_context_id() == Some(context) {
                Some(state.cache())
            } else {
                contexts
                    .iter()
                    .find(|(id, _)| id == context)
                    .and_then(|(_, tabs)| tabs.as_ref())
            };
            let shown = tabs.and_then(|tabs| {
                let index = tabs.tab_index(tab)?;
                let tab = tabs.tabs().get(index)?;
                let position = tab.panel_index(panel)?;
                let panel = tab.panel(position)?;
                let member = panel.presentation(panel.presentation_index(member)?)?;
                // A Tab of one terminal goes by its label alone, as the Workbench shows it; a
                // Panel's main terminal goes by its pane title, and a child by its own name.
                let terminal = if member.presentation_id() == panel.presentation_id() {
                    (tab.panel_count() > 1 || panel.presentation_count() > 1).then(|| {
                        super::panel_label(view.panel_name(panel), position + 1, locale)
                            .into_owned()
                    })
                } else {
                    Some(view.presentation_label(panel, member, locale).into_owned())
                };
                Some(LeftName {
                    tab: tab.display_label(index).into_owned(),
                    terminal,
                })
            });
            let name = shown.or_else(|| {
                let tabs = &state
                    .cache()
                    .canonical_snapshot()
                    .terminal_contexts
                    .iter()
                    .find(|candidate| candidate.terminal_context_id == *context)?
                    .tabs;
                let index = tabs.iter().position(|candidate| candidate.tab_id == *tab)?;
                let found = tabs.get(index)?;
                Some(LeftName {
                    tab: orchbee_workbench_protocol::tab_display_label(
                        &found.label,
                        found.automatic_label,
                        index,
                    )
                    .into_owned(),
                    terminal: (terminals_in(&found.root) > 1)
                        .then(|| locale.shell().panel_title.to_owned()),
                })
            });
            if let Some(name) = name {
                named.push((level, name));
            }
        }
        named
    }

    /// Sends the next confirmed restart of a terminal left on an older Host, as a change of its
    /// machine to this computer that does not ask, since the person confirmed; after the last, says
    /// how many did not restart.
    fn restart_next_left(&mut self) {
        loop {
            let Some(restarts) = self.machine_placement.restarts.as_mut() else {
                return;
            };
            let Some(level) = restarts.queue.pop_front() else {
                let failed = restarts.failed;
                self.machine_placement.restarts = None;
                self.report_not_restarted(failed);
                return;
            };
            let choice = Choice {
                level,
                machine: WorkbenchPlacement::Local,
                label: String::new(),
                name: None,
            };
            let action = action(
                &choice.level,
                &choice.machine,
                self.window_geometry(),
                false,
            );
            if self.submit_machine_change(choice, action, None, 0) {
                return;
            }
            self.count_failed_restart();
        }
    }

    /// What a restart's reply leaves: a race goes again at the Server's revision, a terminal
    /// restarted or already current counts as done, and anything else did not restart it.
    fn settle_left_restart(
        &mut self,
        choice: Choice,
        command: WorkbenchCommand,
        resends: u8,
        settled: Settled,
    ) {
        match settled {
            Settled::Done => {}
            Settled::Resend(revision) if resends < MAXIMUM_RESENDS => {
                if self.submit_machine_change(choice, command.action, Some(revision), resends + 1) {
                    return;
                }
                self.count_failed_restart();
            }
            Settled::Ask | Settled::Resend(_) | Settled::Disconnected | Settled::Notice(_) => {
                self.count_failed_restart();
            }
        }
        self.restart_next_left();
    }

    fn count_failed_restart(&mut self) {
        if let Some(restarts) = self.machine_placement.restarts.as_mut() {
            restarts.failed = restarts.failed.saturating_add(1);
        }
    }

    /// Says that `failed` of the terminals left on older Hosts did not restart and keep running
    /// there; nothing when all did.
    fn report_not_restarted(&mut self, failed: u32) {
        let Some(version) = self
            .machine_placement
            .left
            .as_ref()
            .map(|left| left.version.clone())
            .filter(|_| failed > 0)
        else {
            return;
        };
        self.command_notice
            .set_context(NoticeContext::HostVersion(version));
        self.note_machine_change(
            WorkbenchClientNotice::TerminalsNotRestarted(failed),
            self.clock.now(),
        );
    }
}
