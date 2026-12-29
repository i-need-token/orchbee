//! A Workspace's change of machine with what is open in it. While an idle terminal or a web page is
//! open on the machine the Workspace leaves, the person is asked first whether these go along, and
//! nothing changes when they cancel. The question waits a moment for the Session to tell which
//! terminals are idle, then opens and says what it tells once it does.
//!
//! The Workspace changes before anything goes along, and each terminal and page then on its own, so
//! whatever cannot leaves the Workspace and the rest of it as they are: a few terminals at the same
//! time, each only while it still runs nothing, and beside them the pages one after the other. One
//! that closed or went elsewhere meanwhile is left alone. One notice then says what stayed although
//! the person was told that it goes.
//! `apps/orchbee/docs/machines.md#what-goes-along-with-a-workspace` owns the rules.

use super::super::WorkbenchClientUi;
use super::super::page_commands::Flight;
use super::{Choice, Level, MAXIMUM_RESENDS, Projections, Settled, action, settle};
use crate::localization::{NoticeContext, StayedBehind, StayedReason, WorkbenchClientNotice};
use crate::machine_change::{Answer, MovedTerminals, Question, WorkspaceMove};
use crate::workbench_port::PendingReply;
use crate::workbench_projection::web_page_label;
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::web_command::{
    WorkbenchWebCommandPrecommit as Precommit, WorkbenchWebCommandSubmission as Submission,
    classify_web_outcome,
};
use orchbee_connection_handshake::WORKSPACE_IDLE;
use orchbee_workbench_protocol::{
    Presentation, ProtocolVersion, Snapshot, TerminalId, TerminalPresentationId, WebContent,
    WebContentAddress, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandUnavailableReason as Unavailable, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchRejectionReason as Rejection, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    WorkbenchWorkspaceId, WorkspaceIdleOutcome, WorkspaceIdleReason, WorkspaceIdleRequest,
};
use std::collections::{HashMap, VecDeque};
use std::time::Duration;

/// How long the question waits to learn which terminals are idle before it opens and fills in.
const WAIT: Duration = Duration::from_millis(400);
/// How long the Session has to tell: its own four seconds, and the way there and back.
const TELL: Duration = Duration::from_secs(6);
/// How many terminals start again at the same time, as many as the Server takes from one window.
const TERMINALS_AT_ONCE: usize = 3;

/// A Workspace's change under way that may take along what is open in it.
pub(super) struct TakeAlong {
    choice: Choice,
    workspace: WorkbenchWorkspaceId,
    /// The Workspace's name.
    name: String,
    /// The machine the Workspace leaves.
    from: WorkbenchPlacement,
    /// The terminals open there, in the Workspace's order, each until its turn comes.
    terminals: VecDeque<Member>,
    /// So the web pages.
    pages: VecDeque<Member>,
    idle: Idle,
    stage: Stage,
}

/// A terminal or web page, by the name the person finds it by.
struct Member {
    id: MemberId,
    name: String,
}

#[derive(Clone, Debug, Eq, PartialEq)]
enum MemberId {
    Terminal(TerminalPresentationId),
    Page(WorkbenchContentId),
}

/// Which terminals run something, as far as the Session tells.
enum Idle {
    Reading {
        request: WorkspaceIdleRequest,
        reply: Box<dyn PendingReply>,
        deadline: Instant,
    },
    /// Nobody tells, so each terminal is asked as its turn comes.
    Untold,
    /// Those that are not idle, with why.
    Told(HashMap<TerminalPresentationId, WorkspaceIdleReason>),
}

enum Stage {
    /// The question waits for what the Session tells, until then at most.
    Waiting(Instant),
    /// The person answers.
    Asking,
    /// The Workspace itself changes, and the rest follows once it did.
    Placing {
        told: bool,
    },
    Following(Following),
}

/// What goes along, once its Workspace changed.
#[derive(Default)]
struct Following {
    /// The person read which terminals are idle, so one that runs a program by now is news.
    told: bool,
    moving: Vec<(Member, Flight)>,
    /// What could not move, and why the machine takes no terminal any more.
    failed: Vec<Member>,
    reason: Option<StayedReason>,
    /// The terminals that run a program by now.
    running: Vec<Member>,
    /// The pages that ask before they are left.
    asking: Vec<Member>,
}

/// What came of one move.
enum Ended {
    Moved,
    /// A terminal that runs a program by now, or a page that asks before it is left, stays.
    Kept,
    /// The layout changed meanwhile, so the move goes again at this revision.
    Overtaken(WorkbenchRevision),
    Failed(Option<StayedReason>),
}

/// Where a terminal or web page is open.
enum Open<'a> {
    /// The level, and the terminal bound there now.
    Terminal(Level, Option<&'a TerminalId>),
    Page(&'a WebContent),
}

impl MemberId {
    const fn is_page(&self) -> bool {
        matches!(self, Self::Page(_))
    }
}

impl Idle {
    /// Takes what the Session tells, once it does; true then.
    fn settle(&mut self) -> bool {
        let Self::Reading { request, reply, .. } = self else {
            return false;
        };
        let Some(reply) = reply.poll() else {
            return false;
        };
        let told = match reply {
            Ok(WorkbenchResponse::WorkspaceIdle(result)) if result.answers(request) => {
                match result.outcome {
                    WorkspaceIdleOutcome::Idle {} => Self::Told(HashMap::new()),
                    WorkspaceIdleOutcome::Busy { members } => Self::Told(
                        members
                            .into_iter()
                            .map(|member| (member.presentation_id, member.reason))
                            .collect(),
                    ),
                    WorkspaceIdleOutcome::Failed { .. } => Self::Untold,
                }
            }
            _ => Self::Untold,
        };
        *self = told;
        true
    }

    /// Why `terminal` is known not to be idle.
    fn busy(&self, terminal: &Member) -> Option<WorkspaceIdleReason> {
        match (self, &terminal.id) {
            (Self::Told(busy), MemberId::Terminal(id)) => busy.get(id).copied(),
            _ => None,
        }
    }
}

impl TakeAlong {
    pub(super) fn wake(&self) -> Option<Instant> {
        let told = match self.idle {
            Idle::Reading { deadline, .. } => Some(deadline),
            Idle::Untold | Idle::Told(_) => None,
        };
        let staged = match &self.stage {
            Stage::Waiting(until) => Some(*until),
            Stage::Following(following) => following
                .moving
                .iter()
                .map(|(_, flight)| flight.deadline)
                .min(),
            Stage::Asking | Stage::Placing { .. } => None,
        };
        told.into_iter().chain(staged).min()
    }

    /// What the person is asked, with what the Session told so far.
    fn question(&self) -> WorkspaceMove {
        let of = |reason: Option<WorkspaceIdleReason>| -> Vec<String> {
            self.terminals
                .iter()
                .filter(|terminal| self.idle.busy(terminal) == reason)
                .map(|terminal| terminal.name.clone())
                .collect()
        };
        WorkspaceMove {
            workspace: self.name.clone(),
            to: self.choice.label.clone(),
            pages: self.pages.iter().map(|page| page.name.clone()).collect(),
            terminals: match self.idle {
                Idle::Reading { .. } => MovedTerminals::Reading,
                Idle::Untold => MovedTerminals::Untold,
                Idle::Told(_) => MovedTerminals::Told {
                    idle: of(None),
                    running: of(Some(WorkspaceIdleReason::Running)),
                    unknown: of(Some(WorkspaceIdleReason::Unknown)),
                },
            },
        }
    }

    /// Whether everything that goes along has had its turn.
    fn arrived(&self) -> bool {
        matches!(&self.stage, Stage::Following(following) if following.moving.is_empty())
            && self.terminals.is_empty()
            && self.pages.is_empty()
    }
}

/// An Agent waits in `member`, in a new conversation's draft or after a restart, and starts only
/// there.
fn holds_agent_start(member: &Presentation) -> bool {
    member.agent_draft.is_some()
        || member
            .launch_failure
            .as_ref()
            .is_some_and(|failure| failure.agent_resume)
}

/// The terminals and web pages of `workspace`, in every Area of it, that run on `machine`, in the
/// Workspace's order. What the person put on another machine is not among them, nor is a terminal in
/// which an Agent waits to start: another machine starts none. A page that shows a file of this
/// computer stays too, as another machine has none by its name.
fn open_on<'a>(
    snapshot: &'a Snapshot,
    workspace: &WorkbenchWorkspaceId,
    machine: &WorkbenchPlacement,
) -> Vec<(MemberId, Open<'a>)> {
    let mut open = Vec::new();
    let Some(workspace) = snapshot.navigation.workspace(workspace) else {
        return open;
    };
    let own = snapshot
        .navigation
        .context_placement(&workspace.terminal_context_id);
    for context in workspace.terminal_contexts() {
        let tabs = snapshot
            .terminal_contexts
            .iter()
            .filter(|area| area.terminal_context_id == *context)
            .flat_map(|area| &area.tabs);
        for tab in tabs {
            for panel in tab.root.panels() {
                let goes = |page: &&WebContent| {
                    page.machine == *machine
                        && !matches!(page.address, Some(WebContentAddress::File(_)))
                };
                if let Some(page) = panel.content.web().filter(goes) {
                    open.push((MemberId::Page(page.content_id.clone()), Open::Page(page)));
                }
                for terminal in panel.terminals() {
                    let main = &terminal.primary_presentation.presentation_id;
                    for member in terminal.presentations() {
                        if holds_agent_start(member) || member.placement(&own) != *machine {
                            continue;
                        }
                        let level = Level::Terminal {
                            context: context.clone(),
                            tab: tab.tab_id.clone(),
                            panel: panel.panel_id.clone(),
                            member: member.presentation_id.clone(),
                            main: member.presentation_id == *main,
                        };
                        let bound = member.binding.as_ref().map(|binding| &binding.terminal_id);
                        open.push((
                            MemberId::Terminal(member.presentation_id.clone()),
                            Open::Terminal(level, bound),
                        ));
                    }
                }
            }
        }
    }
    open
}

/// What `reply` to `command`, the move of `member` to the machine named `label`, leaves.
fn ended(
    member: &Member,
    command: &WorkbenchCommand,
    reply: Result<WorkbenchResponse, bool>,
    label: &str,
) -> Ended {
    // This computer, which has no name, is always connected.
    let disconnected = || (!label.is_empty()).then(|| StayedReason::Disconnected(label.to_owned()));
    if !member.id.is_page() {
        return match settle(command, reply) {
            Settled::Done => Ended::Moved,
            Settled::Ask => Ended::Kept,
            Settled::Resend(revision) => Ended::Overtaken(revision),
            Settled::Disconnected => Ended::Failed(disconnected()),
            Settled::Notice(WorkbenchClientNotice::TerminalLimitReached) => {
                Ended::Failed(Some(StayedReason::TerminalLimit))
            }
            Settled::Notice(_) => Ended::Failed(None),
        };
    }
    let outcome = match reply {
        Ok(WorkbenchResponse::Command(result)) if result.request_id == command.request_id => {
            result.outcome
        }
        _ => return Ended::Failed(None),
    };
    match classify_web_outcome(command, outcome) {
        Ok(Submission::Committed(_)) => Ended::Moved,
        Ok(Submission::DefinitePrecommit(Precommit::Rejected {
            reason: Rejection::PageUnsaved,
            ..
        })) => Ended::Kept,
        Ok(Submission::DefinitePrecommit(Precommit::Rejected {
            reason: Rejection::RevisionMismatch,
            revision,
        })) => Ended::Overtaken(revision),
        Ok(Submission::DefinitePrecommit(Precommit::Unavailable {
            reason: Unavailable::MachineDisconnected | Unavailable::NoCompatibleWorker,
        })) => Ended::Failed(disconnected()),
        _ => Ended::Failed(None),
    }
}

impl WorkbenchClientUi {
    /// What is open in the Workspace whose machine `choice` changes and can go along; `None` while
    /// nothing can, and where the machine chosen takes no terminal now.
    pub(super) fn take_along(&self, choice: &Choice) -> Option<TakeAlong> {
        let Level::Workspace(id) = &choice.level else {
            return None;
        };
        if !choice.takes_terminals {
            return None;
        }
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        let workspace = snapshot.navigation.workspace(id)?;
        let from = snapshot
            .navigation
            .context_placement(&workspace.terminal_context_id);
        if from == choice.machine {
            return None;
        }
        let mut projections = Projections::new();
        let (mut terminals, mut pages) = (VecDeque::new(), VecDeque::new());
        for (member, open) in open_on(snapshot, id, &from) {
            match open {
                Open::Terminal(level, bound) => terminals.push_back(Member {
                    id: member,
                    name: self.found_name(&level, bound, &mut projections),
                }),
                Open::Page(page) => pages.push_back(Member {
                    id: member,
                    name: web_page_label(page)
                        .map(|label| label.as_str().to_owned())
                        .unwrap_or_default(),
                }),
            }
        }
        let idle = match (terminals.is_empty(), pages.is_empty()) {
            (true, true) => return None,
            (true, false) => Idle::Told(HashMap::new()),
            (false, _) => self.read_idle(id).unwrap_or(Idle::Untold),
        };
        let now = self.clock.now();
        Some(TakeAlong {
            workspace: id.clone(),
            name: self
                .authored_locale()
                .workspace_display_label(&workspace.label)
                .to_owned(),
            from,
            terminals,
            pages,
            stage: Stage::Waiting(if matches!(idle, Idle::Reading { .. }) {
                now + WAIT
            } else {
                now
            }),
            idle,
            choice: choice.clone(),
        })
    }

    /// Asks the Session which terminals of `workspace` run something, where it tells.
    fn read_idle(&self, workspace: &WorkbenchWorkspaceId) -> Option<Idle> {
        if !self
            .start_jobs
            .session_capabilities()?
            .contains(WORKSPACE_IDLE)
        {
            return None;
        }
        let origin = self.machine_placement.origin.as_ref()?;
        let request = WorkspaceIdleRequest {
            protocol_version: ProtocolVersion,
            request_id: origin.request_id().ok()?,
            session_id: self.state.as_ref()?.cache().session_id().clone(),
            workspace_id: workspace.clone(),
        };
        let deadline = self.clock.now() + TELL;
        let reply = origin
            .request(&WorkbenchRequest::WorkspaceIdle(request.clone()), deadline)
            .ok()?;
        Some(Idle::Reading {
            request,
            reply,
            deadline,
        })
    }

    /// Goes on with the change of a Workspace that may take along what is open in it; true when what
    /// shows changed.
    pub(super) fn drive_take_along(&mut self) -> bool {
        let Some(mut along) = self.machine_placement.along.take() else {
            return false;
        };
        let told = along.idle.settle();
        let changed = match along.stage {
            Stage::Waiting(until)
                if matches!(along.idle, Idle::Reading { .. }) && self.clock.now() < until =>
            {
                false
            }
            Stage::Waiting(_) => {
                let question = along.question();
                if !question.offers() {
                    self.place(along.choice);
                    return true;
                }
                along.stage = Stage::Asking;
                self.machine_placement.question = Some(Question::Workspace(question));
                true
            }
            Stage::Asking => {
                if told {
                    self.machine_placement.question = Some(Question::Workspace(along.question()));
                }
                told
            }
            Stage::Placing { .. } => false,
            Stage::Following(_) => {
                let settled = self.follow(&mut along);
                if along.arrived() {
                    self.report_stayed(along);
                    self.restart_next_left(false);
                    return true;
                }
                settled
            }
        };
        self.machine_placement.along = Some(along);
        changed
    }

    /// The person's answer to the question about a Workspace; false while none asks. `read` says
    /// whether they saw all that the Session told by then.
    pub(super) fn answer_take_along(&mut self, answer: Answer, read: bool) -> bool {
        let Some(mut along) = self
            .machine_placement
            .along
            .take_if(|along| matches!(along.stage, Stage::Asking))
        else {
            return false;
        };
        match answer {
            Answer::Cancel => {}
            Answer::Confirm { along: false } => {
                self.place(along.choice);
            }
            Answer::Confirm { along: true } => {
                if self.place(along.choice.clone()) {
                    along.stage = Stage::Placing {
                        told: read && matches!(along.idle, Idle::Told(_)),
                    };
                    self.machine_placement.along = Some(along);
                }
            }
        }
        true
    }

    /// The Workspace's own change ended. What is open in it follows one that landed; one that did
    /// not has said so, and nothing goes along.
    pub(super) fn follow_workspace(&mut self, landed: bool) {
        if let Some(mut along) = self.machine_placement.along.take()
            && landed
            && let Stage::Placing { told } = along.stage
        {
            along.stage = Stage::Following(Following {
                told,
                ..Following::default()
            });
            self.machine_placement.along = Some(along);
        }
    }

    /// Settles what is on its way, then sends what comes next: a page, and a few terminals once the
    /// Session has told which run something. True when something settled.
    fn follow(&mut self, along: &mut TakeAlong) -> bool {
        let Stage::Following(following) = &mut along.stage else {
            return false;
        };
        let mut settled = false;
        let mut at = 0;
        while let Some((_, flight)) = following.moving.get(at) {
            let Some(reply) = flight.reply.poll() else {
                at += 1;
                continue;
            };
            settled = true;
            let (member, flight) = following.moving.remove(at);
            match ended(&member, &flight.command, reply, &along.choice.label) {
                Ended::Moved => {}
                Ended::Kept if member.id.is_page() => following.asking.push(member),
                Ended::Kept if following.told => following.running.push(member),
                // They read that a terminal which runs something stays.
                Ended::Kept => {}
                Ended::Overtaken(revision) if flight.resends < MAXIMUM_RESENDS => {
                    let again = self.send_page_command(
                        flight.command.action,
                        Some(revision),
                        flight.resends + 1,
                    );
                    match again {
                        Some(flight) => following.moving.push((member, flight)),
                        None => following.failed.push(member),
                    }
                }
                Ended::Overtaken(_) => following.failed.push(member),
                Ended::Failed(reason) => {
                    following.failed.push(member);
                    following.reason = following.reason.take().or(reason);
                }
            }
        }
        let terminals = if matches!(along.idle, Idle::Reading { .. }) {
            0
        } else {
            let idle = &along.idle;
            along
                .terminals
                .retain(|terminal| idle.busy(terminal).is_none());
            TERMINALS_AT_ONCE
        };
        for (waiting, at_once, page) in [
            (&mut along.terminals, terminals, false),
            (&mut along.pages, 1, true),
        ] {
            while following
                .moving
                .iter()
                .filter(|(member, _)| member.id.is_page() == page)
                .count()
                < at_once
            {
                let Some(member) = waiting.pop_front() else {
                    break;
                };
                // One that closed or went elsewhere meanwhile is left alone.
                let Some(command) = self.along_action(
                    (&along.workspace, &along.from),
                    &along.choice.machine,
                    &member.id,
                ) else {
                    continue;
                };
                let flight = if following.reason.is_some() && !page {
                    None
                } else {
                    self.send_page_command(command, None, 0)
                };
                match flight {
                    Some(flight) => following.moving.push((member, flight)),
                    None => following.failed.push(member),
                }
            }
        }
        settled
    }

    /// The command that takes `member` along to `machine`, while it is still open in the Workspace on
    /// the machine that one left.
    fn along_action(
        &self,
        (workspace, from): (&WorkbenchWorkspaceId, &WorkbenchPlacement),
        machine: &WorkbenchPlacement,
        member: &MemberId,
    ) -> Option<WorkbenchAction> {
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        let (_, open) = open_on(snapshot, workspace, from)
            .into_iter()
            .find(|(id, _)| id == member)?;
        Some(match open {
            Open::Terminal(level, _) => action(
                &level,
                machine,
                self.window_geometry(),
                (true, self.names_member(&level)),
            ),
            Open::Page(page) => WorkbenchAction::WebContentSetMachine {
                content_id: page.content_id.clone(),
                machine: machine.clone(),
                leave_confirmed: false,
            },
        })
    }

    /// Says in one notice, until the person acts, what stayed on the machine the Workspace left
    /// although they were told that it goes along.
    fn report_stayed(&mut self, along: TakeAlong) {
        let (Stage::Following(following), Some(state)) = (along.stage, self.state.as_mut()) else {
            return;
        };
        let snapshot = state.cache().canonical_snapshot();
        let there: Vec<MemberId> = open_on(snapshot, &along.workspace, &along.from)
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        let (mut terminals, mut pages) = (0_u16, 0_u16);
        let mut stayed = |members: Vec<Member>| -> Vec<String> {
            members
                .into_iter()
                .filter(|member| there.contains(&member.id))
                .map(|member| {
                    let count = if member.id.is_page() {
                        &mut pages
                    } else {
                        &mut terminals
                    };
                    *count = count.saturating_add(1);
                    member.name
                })
                .collect()
        };
        let stayed = StayedBehind {
            failed: stayed(following.failed),
            reason: following.reason,
            running: stayed(following.running),
            asking: stayed(following.asking),
        };
        if terminals == 0 && pages == 0 {
            return;
        }
        self.command_notice
            .set_context(NoticeContext::StayedBehind(stayed));
        state.set_notice(WorkbenchClientNotice::WorkspaceStayedBehind { terminals, pages });
    }
}

#[cfg(test)]
mod tests;
