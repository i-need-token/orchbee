//! A Panel a restore held shows a placeholder in place of its terminal. One whose saved directory
//! was unavailable offers Retry, Start in home folder and Close; one whose terminal had ended
//! before the restart says how it ended and offers Reopen, which starts a new shell in its folder
//! below its earlier output, and Close; once a Reopen here finds that folder gone, it offers Start
//! in home folder between them. The global Actions menu offers the same Reopen. A Panel that holds
//! an Agent's start until a person starts it in Desktop shows the same placeholder with Close
//! alone. This owner keeps the placeholder's keyboard focus, sends one restore request at a time
//! and answers its outcome with a short notice. The Server decides whether the directory is back;
//! this Client never retries on its own. Close closes the held terminal: a main terminal with its
//! Panel, a child terminal alone, which a Session that closes no child terminal alone does not
//! offer.

use super::{ClientActionDisposition, WorkbenchClientUi};
use crate::{
    localization::{HeldRestoreAction, WorkbenchClientNotice},
    tui_hit_map::HeldRestoreTarget,
    workbench_port::{PendingReply, WorkbenchPort},
    workbench_state::{ClientPhaseKind, WorkbenchClientState},
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProtocolVersion, TerminalPresentationId, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason, WorkbenchPanelId, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse, WorkbenchRestoreDirectory, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchTerminalOutcome,
};
use std::{collections::HashSet, rc::Rc, time::Duration};

/// How long one restore waits for its reply; the launch itself runs inside it.
const REPLY: Duration = Duration::from_secs(30);
/// How long an outcome notice shows.
const NOTICE: Duration = Duration::from_secs(5);
/// The actions of a placeholder whose saved directory was unavailable, in reading order.
const DIRECTORY_ACTIONS: [HeldRestoreAction; 3] = [
    HeldRestoreAction::Retry,
    HeldRestoreAction::StartInHome,
    HeldRestoreAction::Close,
];
/// The actions of a placeholder whose terminal had ended before the restart, in reading order.
const ENDED_ACTIONS: [HeldRestoreAction; 2] = [HeldRestoreAction::Reopen, HeldRestoreAction::Close];
/// The actions of a placeholder whose terminal had ended before the restart once a Reopen found its
/// folder gone, in reading order.
const ENDED_FOLDER_GONE_ACTIONS: [HeldRestoreAction; 3] = [
    HeldRestoreAction::Reopen,
    HeldRestoreAction::StartInHome,
    HeldRestoreAction::Close,
];

/// The actions of a placeholder that holds an Agent's start: Close alone, since only Desktop's
/// conversation view starts it.
const DRAFT_ACTIONS: [HeldRestoreAction; 1] = [HeldRestoreAction::Close];

/// The actions a placeholder that holds an Agent's start offers: Close where it closes from here.
pub(super) fn draft_actions(closable: bool) -> &'static [HeldRestoreAction] {
    if closable { &DRAFT_ACTIONS } else { &[] }
}

/// The actions a placeholder offers in reading order: those of its hold, with Start in home folder
/// for an ended terminal whose folder a Reopen found gone, less Close where the held terminal does
/// not close from here. Close is last in each, and the first leads.
pub(super) fn actions(
    ended: bool,
    folder_gone: bool,
    closable: bool,
) -> &'static [HeldRestoreAction] {
    let all: &'static [HeldRestoreAction] = match (ended, folder_gone) {
        (false, _) => &DIRECTORY_ACTIONS,
        (true, false) => &ENDED_ACTIONS,
        (true, true) => &ENDED_FOLDER_GONE_ACTIONS,
    };
    if closable { all } else { &all[..all.len() - 1] }
}

#[derive(Default)]
pub(super) struct HeldRestore {
    origin: Option<Rc<dyn WorkbenchPort>>,
    flight: Option<Flight>,
    /// The focused action of the one placeholder that last held keyboard focus.
    focus: Option<(TerminalPresentationId, HeldRestoreAction)>,
    /// The held terminals whose last start in their saved folder here found it gone, until one of
    /// them starts.
    folder_gone: HashSet<TerminalPresentationId>,
    changed: bool,
}

struct Flight {
    request_id: WorkbenchRequestId,
    request: Box<dyn PendingReply>,
    presentation: TerminalPresentationId,
    directory: WorkbenchRestoreDirectory,
    agent_resume: bool,
    deadline: Instant,
}

/// The current hold of one Panel in the active Tab.
struct Held {
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    presentation_id: TerminalPresentationId,
    agent_resume: bool,
    /// Whether the held terminal had ended before the restart, rather than finding its saved
    /// directory unavailable.
    ended: bool,
    /// Whether the held terminal is one of the Panel's child terminals.
    child: bool,
    /// Whether it holds an Agent's start rather than a restore.
    draft: bool,
}

/// One key the focused placeholder owns.
#[derive(Clone, Copy)]
enum Key {
    Activate,
    Next,
    Previous,
}

impl HeldRestore {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    /// The action a key or press last left keyboard focus on in `presentation`'s placeholder;
    /// before either, its first action has focus.
    pub(super) fn focused(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<HeldRestoreAction> {
        self.focus
            .as_ref()
            .filter(|(focused, _)| focused == presentation)
            .map(|(_, action)| *action)
    }

    /// Whether the last start of `presentation` in its saved folder here found that folder gone.
    pub(super) fn folder_gone(&self, presentation: &TerminalPresentationId) -> bool {
        self.folder_gone.contains(presentation)
    }

    /// Whether a restore request is in flight; the placeholder then admits no action.
    pub(super) fn pending(&self, presentation: &TerminalPresentationId) -> bool {
        self.flight
            .as_ref()
            .is_some_and(|flight| &flight.presentation == presentation)
    }

    /// When the flight needs a turn without a reply: its deadline.
    pub(super) fn wake(&self) -> Option<Instant> {
        self.flight.as_ref().map(|flight| flight.deadline)
    }
}

impl WorkbenchClientUi {
    /// A key for the focused placeholder. `None` leaves the bytes to ordinary passthrough, which
    /// refuses them: a held Panel has no terminal.
    pub(super) fn held_restore_key(&mut self, input: &[u8]) -> Option<bool> {
        let panel = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::focus_panel_id)?
            .clone();
        let held = self.held(&panel)?;
        let keys = keys(input)?;
        let actions = self.held_actions(&held);
        for key in keys {
            let index = self
                .held_restore
                .focused(&held.presentation_id)
                .and_then(|current| actions.iter().position(|action| *action == current))
                .unwrap_or(0);
            match key {
                Key::Next | Key::Previous => {
                    let step = if matches!(key, Key::Next) {
                        1
                    } else {
                        actions.len() - 1
                    };
                    let action = actions[(index + step) % actions.len()];
                    self.held_restore.focus = Some((held.presentation_id.clone(), action));
                    self.held_restore.changed = true;
                }
                Key::Activate => {
                    let _disposition = self.run_held_restore(&panel, actions[index]);
                    break;
                }
            }
        }
        Some(true)
    }

    /// Activates one painted placeholder action while its Presentation is still held there.
    pub(super) fn activate_held_restore(
        &mut self,
        target: &HeldRestoreTarget,
    ) -> ClientActionDisposition {
        let current = self.held(&target.panel).is_some_and(|held| {
            held.presentation_id == target.presentation
                && self.held_actions(&held).contains(&target.action)
        });
        if !current {
            return ClientActionDisposition::KeepNavigator;
        }
        self.held_restore.focus = Some((target.presentation.clone(), target.action));
        self.run_held_restore(&target.panel, target.action)
    }

    fn run_held_restore(
        &mut self,
        panel: &WorkbenchPanelId,
        action: HeldRestoreAction,
    ) -> ClientActionDisposition {
        let directory = match action {
            // Reopen starts a terminal that had ended before the restart in its own folder, or
            // in the home folder where it names none.
            HeldRestoreAction::Retry | HeldRestoreAction::Reopen => {
                WorkbenchRestoreDirectory::Saved
            }
            HeldRestoreAction::StartInHome => WorkbenchRestoreDirectory::Home,
            // Close is the ordinary Panel close of this Panel for its main terminal, and closes a
            // child terminal alone, as its own Close child terminal does.
            HeldRestoreAction::Close => {
                let Some(held) = self.held(panel) else {
                    return ClientActionDisposition::KeepNavigator;
                };
                if !self.held_actions(&held).contains(&action) {
                    return ClientActionDisposition::KeepNavigator;
                }
                let focused = |ui: &Self| {
                    ui.state
                        .as_ref()
                        .and_then(WorkbenchClientState::focus_panel_id)
                        == Some(panel)
                };
                if !focused(self) {
                    let _disposition = self.structure_action(
                        super::held_intent::StructureAction::FocusPanel(panel.clone()),
                    );
                }
                if !focused(self) {
                    return ClientActionDisposition::KeepNavigator;
                }
                if !held.child {
                    return self.request_panel_close_confirmation();
                }
                return if self
                    .request_close_from_intent(
                        super::held_intent::CloseRequestIntent::CloseFocusedChild(
                            held.presentation_id,
                        ),
                    )
                    .accepted()
                {
                    ClientActionDisposition::DismissNavigator
                } else {
                    ClientActionDisposition::KeepNavigator
                };
            }
        };
        self.send_held_restore(panel, directory)
    }

    /// Reopens the terminal `panel` shows while a restore holds it because it had ended before the
    /// restart, as its placeholder's Reopen does.
    pub(super) fn reopen_held_terminal(
        &mut self,
        panel: &WorkbenchPanelId,
    ) -> ClientActionDisposition {
        let Some(held) = self.held(panel).filter(|held| held.ended) else {
            return ClientActionDisposition::KeepNavigator;
        };
        self.held_restore.focus = Some((held.presentation_id, HeldRestoreAction::Reopen));
        self.send_held_restore(panel, WorkbenchRestoreDirectory::Saved)
    }

    /// Whether `panel` shows a terminal a restore holds because it had ended before the restart,
    /// and if so whether a restore of it is in flight.
    pub(super) fn ended_hold_pending(&self, panel: &WorkbenchPanelId) -> Option<bool> {
        let held = self.held(panel).filter(|held| held.ended)?;
        Some(self.held_restore.pending(&held.presentation_id))
    }

    fn send_held_restore(
        &mut self,
        panel: &WorkbenchPanelId,
        directory: WorkbenchRestoreDirectory,
    ) -> ClientActionDisposition {
        if self.held_restore.flight.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(held) = self.held(panel) else {
            return ClientActionDisposition::KeepNavigator;
        };
        let now = self.clock.now();
        let (Some(state), Some(origin), Some(Ok(request_id))) = (
            self.state.as_ref(),
            self.held_restore.origin.as_ref(),
            self.mailbox
                .as_ref()
                .map(|mailbox| mailbox.allocate_workbench_request_id()),
        ) else {
            self.note_held_restore(WorkbenchClientNotice::RestoreNotStarted, now);
            return ClientActionDisposition::KeepNavigator;
        };
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: state.cache().session_id().clone(),
            expected_revision: state.cache().revision(),
            action: WorkbenchAction::PanelRestoreTerminal {
                terminal_context_id: held.terminal_context_id,
                tab_id: held.tab_id,
                panel_id: held.panel_id,
                presentation_id: held.presentation_id.clone(),
                directory,
            },
        };
        let deadline = now + REPLY;
        match origin.request(&WorkbenchRequest::Command(command), deadline) {
            Ok(request) => {
                self.held_restore.flight = Some(Flight {
                    request_id,
                    request,
                    presentation: held.presentation_id,
                    directory,
                    agent_resume: held.agent_resume,
                    deadline,
                });
                self.held_restore.changed = true;
            }
            Err(_) => self.note_held_restore(WorkbenchClientNotice::RestoreNotStarted, now),
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Settles the flight's reply and reports whether the placeholder needs a repaint.
    pub(super) fn drive_held_restore(&mut self) -> bool {
        let mut changed = std::mem::take(&mut self.held_restore.changed);
        let Some(flight) = self.held_restore.flight.as_ref() else {
            return changed;
        };
        let Some(reply) = flight.request.poll() else {
            return changed;
        };
        let flight = self
            .held_restore
            .flight
            .take()
            .expect("a polled flight is present");
        changed = true;
        let notice = match reply {
            Ok(WorkbenchResponse::Command(result)) if result.request_id == flight.request_id => {
                match &result.outcome {
                    WorkbenchCommandOutcome::PanelTerminalCreated { .. } => {
                        self.held_restore.folder_gone.remove(&flight.presentation);
                    }
                    WorkbenchCommandOutcome::Unavailable {
                        reason: WorkbenchCommandUnavailableReason::DirectoryUnavailable,
                    } if flight.directory == WorkbenchRestoreDirectory::Saved => {
                        self.held_restore
                            .folder_gone
                            .insert(flight.presentation.clone());
                    }
                    _ => {}
                }
                match result.outcome {
                    WorkbenchCommandOutcome::PanelTerminalCreated { .. }
                        if flight.directory == WorkbenchRestoreDirectory::Home
                            && flight.agent_resume =>
                    {
                        Some(WorkbenchClientNotice::RestoreAgentNotResumed)
                    }
                    // A failed launch shows its own guidance in the Panel.
                    WorkbenchCommandOutcome::PanelTerminalCreated {
                        terminal_outcome:
                            WorkbenchTerminalOutcome::Started { .. }
                            | WorkbenchTerminalOutcome::Failed { .. },
                        ..
                    } => None,
                    WorkbenchCommandOutcome::Unavailable {
                        reason: WorkbenchCommandUnavailableReason::DirectoryUnavailable,
                    } => Some(WorkbenchClientNotice::RestoreDirectoryUnavailable),
                    _ => Some(WorkbenchClientNotice::RestoreNotStarted),
                }
            }
            Ok(_) | Err(_) => Some(WorkbenchClientNotice::RestoreNotStarted),
        };
        if let Some(notice) = notice {
            self.note_held_restore(notice, self.clock.now());
        }
        changed
    }

    fn note_held_restore(&mut self, notice: WorkbenchClientNotice, now: Instant) {
        self.command_notice.set(Some((notice, now + NOTICE)));
    }

    /// The actions `held`'s placeholder offers: all of its hold's, except Close for a child
    /// terminal where the Session closes no child terminal alone.
    fn held_actions(&self, held: &Held) -> &'static [HeldRestoreAction] {
        let closable = !held.child || self.child_terminal_actions();
        if held.draft {
            return draft_actions(closable);
        }
        actions(
            held.ended,
            self.held_restore.folder_gone(&held.presentation_id),
            closable,
        )
    }

    /// The hold of `panel` in the active Tab, while this Client may act on it.
    fn held(&self, panel: &WorkbenchPanelId) -> Option<Held> {
        if self.retirement_failure.is_some() {
            return None;
        }
        let state = self.state.as_ref()?;
        if !matches!(
            state.phase_kind(),
            ClientPhaseKind::Ready | ClientPhaseKind::SelectedWithoutAttachment
        ) {
            return None;
        }
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        let panel = tab.panel(tab.panel_index(panel)?)?;
        let member = state.selected_presentation(panel)?;
        let (agent_resume, ended, draft) = match member.hold() {
            Some((hold, agent_resume)) => (
                agent_resume,
                matches!(
                    hold,
                    orchbee_workbench_protocol::PresentationHold::EndedBeforeRestart { .. }
                ),
                false,
            ),
            None => {
                member.agent_draft()?;
                (false, false, true)
            }
        };
        Some(Held {
            terminal_context_id: state.cache().terminal_context_id()?.clone(),
            tab_id: tab.tab_id().clone(),
            panel_id: panel.panel_id().clone(),
            presentation_id: member.presentation_id().clone(),
            agent_resume,
            ended,
            child: !panel.is_main(member.presentation_id()),
            draft,
        })
    }
}

/// The placeholder's keys in `input`, or `None` when any byte means something else.
fn keys(mut input: &[u8]) -> Option<Vec<Key>> {
    const TABLE: [(&[u8], Key); 10] = [
        (b"\r\n", Key::Activate),
        (b"\r", Key::Activate),
        (b"\n", Key::Activate),
        (b" ", Key::Activate),
        (b"\t", Key::Next),
        (b"\x1b[C", Key::Next),
        (b"\x1bOC", Key::Next),
        (b"\x1b[Z", Key::Previous),
        (b"\x1b[D", Key::Previous),
        (b"\x1bOD", Key::Previous),
    ];
    let mut keys = Vec::new();
    while !input.is_empty() {
        let (bytes, key) = TABLE.iter().find(|(bytes, _)| input.starts_with(bytes))?;
        keys.push(*key);
        input = &input[bytes.len()..];
    }
    (!keys.is_empty()).then_some(keys)
}

#[cfg(test)]
mod tests;
