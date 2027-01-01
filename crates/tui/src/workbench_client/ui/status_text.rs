//! Selects Workbench status precedence from the current immutable projection.
//! Text renders selected facts; it never reads a view, retains commands or changes retirement.

use super::WorkbenchClientView;
pub(crate) use crate::localization::PersistentStatus;
use crate::localization::{Locale, MachineUpdate, WorkbenchClientNotice, WorktreeMode};
use crate::workbench_state::workspace_setup::{LocationLabelStatus, SetupStatus};
use orchbee_workbench_protocol::{
    PresentationHold, TerminalRuntimeMachineState, TerminalRuntimeState, TerminalRuntimeStopReason,
};

/// One selected status fact, with its short form when it names a lasting state.
#[derive(Debug, Eq, PartialEq)]
pub(crate) struct NativeStatus {
    pub(crate) text: String,
    pub(crate) persistent: Option<PersistentStatus>,
    /// The ordinary Ready and controlling fact, or that a page of ports and processes is no
    /// terminal, which the floating status leaves unsaid.
    pub(crate) ordinary: bool,
    /// The documented shorter forms that replace `text` when it does not fit, longest first.
    pub(crate) shorter: Vec<String>,
    /// `text` states a notice, which the status line never drops for width.
    pub(crate) notice: bool,
}

impl NativeStatus {
    const fn fact(text: String) -> Self {
        Self {
            text,
            persistent: None,
            ordinary: false,
            shorter: Vec::new(),
            notice: false,
        }
    }

    /// A notice stated by its forms, longest first.
    fn notice(forms: impl IntoIterator<Item = String>) -> Self {
        let mut forms = forms.into_iter();
        Self {
            text: forms.next().unwrap_or_default(),
            persistent: None,
            ordinary: false,
            shorter: forms.collect(),
            notice: true,
        }
    }
}

impl WorkbenchClientView<'_> {
    /// Select one current status without changing the retained operation or its outcome.
    pub(crate) fn status(&self, locale: Locale, columns: u16) -> NativeStatus {
        let view = self;
        // A lost local connection the shell is bringing back says so until it returns or gives up.
        if view.rejoining() {
            let reconnecting = locale.status().reconnecting.to_owned();
            return NativeStatus {
                text: reconnecting.clone(),
                persistent: Some(PersistentStatus::Reconnecting),
                ordinary: false,
                shorter: vec![reconnecting],
                notice: false,
            };
        }
        // The Server's state speaks for every terminal ahead of any one operation's.
        if view.retirement().is_none() {
            match view.terminal_runtime() {
                TerminalRuntimeState::Serving => {}
                TerminalRuntimeState::Reconnecting => {
                    return NativeStatus {
                        text: view.phase_status_text(locale),
                        persistent: Some(PersistentStatus::Reconnecting),
                        ordinary: false,
                        shorter: vec![locale.status().reconnecting.to_owned()],
                        notice: false,
                    };
                }
                TerminalRuntimeState::GivenUp => {
                    return NativeStatus::notice([locale.terminal_given_up_notice()]);
                }
            }
        }
        if let Some(notice) = view.worktree_stated_notice() {
            if notice == crate::localization::WorktreeNotice::Failed
                && matches!(
                    view.worktree_failure(),
                    Some(orchbee_workbench_protocol::WorktreeOperationFailure::LaunchRequestTooLarge {})
                )
            {
                return NativeStatus::notice(
                    locale.native_notice_forms(WorkbenchClientNotice::LaunchRequestTooLarge, None),
                );
            }
            if notice == crate::localization::WorktreeNotice::Failed
                && (view.worktree()).is_some_and(|worktree| worktree.mode() != WorktreeMode::Remove)
                && let Some(refused) =
                    (view.worktree_failure()).and_then(|failure| locale.worktree_refused(failure))
            {
                let mut status = NativeStatus::fact(refused);
                status.shorter = vec![locale.worktree_status_line(notice, None)];
                return status;
            }
            if notice == crate::localization::WorktreeNotice::Pending
                && let Some((mode, files)) = view.worktree_files()
            {
                return NativeStatus::fact(locale.worktree_files(mode, files));
            }
            if notice == crate::localization::WorktreeNotice::Removed
                && let Some((branch, outcome)) = view.worktree_removed_branch()
            {
                let branch = crate::terminal_text::sanitize_terminal_text(branch);
                return NativeStatus::fact(locale.worktree_removed(Some((&branch, outcome))));
            }
            return NativeStatus::fact(
                locale.worktree_status_line(notice, view.worktree().map(|v| v.stage())),
            );
        }
        if let Some((status, _)) = view.takeover_status() {
            return NativeStatus::fact(locale.takeover_status(status).to_owned());
        }
        if let Some(text) = view
            .workspace_close_status()
            .and_then(|status| locale.workspace_close_status(status))
        {
            return NativeStatus::fact(text);
        }
        if view.retirement().is_none()
            && (view.phase() == crate::localization::DisplayPhase::Ready
                && view
                    .focus_panel_id()
                    .and_then(|panel| view.terminal_end(panel))
                    .is_some()
                || view.phase() == crate::localization::DisplayPhase::SelectedWithoutAttachment
                    && view.selected_provenance()
                        == Some(crate::localization::DisplayProvenance::Failed))
        {
            let status = view.phase_status_text(locale);
            let end = view
                .focus_panel_id()
                .and_then(|panel| view.terminal_end(panel));
            let text = match end {
                Some(end)
                    if crate::terminal_text::display_width(&status) > usize::from(columns) =>
                {
                    locale.terminal_end_compact(end)
                }
                _ => status,
            };
            return NativeStatus {
                text,
                persistent: end.map(PersistentStatus::TerminalEnded),
                ordinary: false,
                shorter: Vec::new(),
                notice: false,
            };
        }
        let directory_unconfigured = view.phase() == crate::localization::DisplayPhase::Empty
            && view.workspace_directory_unconfigured();
        // A setup outcome that says nothing leaves the line as if there were none.
        let setup = view.setup_status().filter(|status| {
            locale.setup_status(*status).is_some()
                || *status == SetupStatus::WorkspaceCreated && directory_unconfigured
        });
        if view.notice().is_none()
            && view.retirement().is_none()
            && setup.is_none()
            && let Some(progress) = view.duplicate_progress()
            && let Some(text) = locale.duplication_progress(progress)
        {
            return NativeStatus::fact(text);
        }
        let phase = view.phase_status_text(locale);
        let text = status_with_setup(
            locale,
            phase.clone(),
            view.retirement().is_some(),
            view.notice(),
            setup,
            directory_unconfigured,
        );
        // Only the bare fact has a short form; an appended recovery fact keeps the full text.
        let persistent = if view.retirement().is_none()
            && view.notice().is_none()
            && setup == Some(SetupStatus::WorkspaceCreated)
            && directory_unconfigured
        {
            Some(PersistentStatus::DirectoryMissing)
        } else if text == phase
            && view.retirement().is_none()
            && view.notice().is_none()
            && setup.is_none()
            && view.phase() == crate::localization::DisplayPhase::SelectedWithoutAttachment
            // An Agent's held start is no fault: its line is an ordinary fact.
            && let Some(super::PanelHold::Restore(hold)) = view.selected_hold()
        {
            Some(match hold {
                PresentationHold::DirectoryUnavailable { .. } => {
                    PersistentStatus::DirectoryUnavailable
                }
                PresentationHold::EndedBeforeRestart { end, .. } => {
                    PersistentStatus::EndedBeforeRestart(end)
                }
            })
        } else if text == phase
            // A retired connection is Disconnected whatever its last operation's outcome; the
            // pane keeps the full fact, including an unknown outcome that will not replay.
            && (view.retirement().is_some()
                || (view.notice().is_none()
                    && setup.is_none()
                    && view.phase() == crate::localization::DisplayPhase::Retired))
        {
            Some(PersistentStatus::Disconnected)
        } else if text == phase
            && view.retirement().is_none()
            && view.notice().is_none()
            && setup.is_none()
            && let Some(machine) = view.machine_runtime()
        {
            Some(match machine {
                TerminalRuntimeMachineState::Reconnecting => PersistentStatus::Reconnecting,
                TerminalRuntimeMachineState::Disconnected => PersistentStatus::MachineDisconnected,
                TerminalRuntimeMachineState::GivenUp => PersistentStatus::MachineGivenUp,
                TerminalRuntimeMachineState::Updating => PersistentStatus::MachineUpdating,
                TerminalRuntimeMachineState::NeedsUpdate => PersistentStatus::MachineNeedsUpdate,
                TerminalRuntimeMachineState::LocalNeedsUpdate => PersistentStatus::LocalNeedsUpdate,
                TerminalRuntimeMachineState::HeldBySession => PersistentStatus::MachineHeld,
                TerminalRuntimeMachineState::HubElevated => PersistentStatus::MachineHubElevated,
            })
        } else {
            None
        };
        let ordinary = text == phase
            && view.retirement().is_none()
            && view.notice().is_none()
            && setup.is_none()
            && view.quick_workspace_recovery().is_none()
            && view.machine_runtime().is_none()
            && view.focused_machine_stop().is_none()
            && (view.rests_on_page()
                || view.phase() == crate::localization::DisplayPhase::Ready
                    && view.controller()
                        == Some(crate::localization::DisplayController::Controlling)
                    && view.active_position().is_some());
        // A stated notice keeps its outcome when the line is short: an appended recovery fact
        // yields first, then the notice's advice, then its context.
        if let Some(notice) = view.notice().filter(|_| view.retirement().is_none()) {
            let forms = locale.native_notice_forms(notice, view.notice_context());
            return match appended_setup_fact(locale, false, setup) {
                Some(fact) => {
                    let stated = forms
                        .first()
                        .map_or_else(String::new, |notice| format!("{notice} · {fact}"));
                    NativeStatus::notice(std::iter::once(stated).chain(forms))
                }
                None => NativeStatus::notice(forms),
            };
        }
        NativeStatus {
            text,
            persistent,
            ordinary,
            shorter: Vec::new(),
            notice: false,
        }
    }

    /// Describe the selected presentation after the feature-owned recovery precedence.
    pub(crate) fn phase_status_text(&self, locale: Locale) -> String {
        let view = self;
        if view.retirement().is_none() {
            match view.terminal_runtime() {
                TerminalRuntimeState::Serving => {}
                TerminalRuntimeState::Reconnecting => {
                    return locale.terminal_reconnecting(view.safe_tab_label(locale).as_deref());
                }
                TerminalRuntimeState::GivenUp => {
                    return locale.terminal_cant_reconnect(view.safe_tab_label(locale).as_deref());
                }
            }
            // The focused terminal's own machine speaks for it in the same way.
            let label = || view.safe_tab_label(locale);
            // A terminal its machine stopped for good says so whatever its machine does now.
            if let Some(stop) = view.focused_machine_stop() {
                return match stop.reason {
                    TerminalRuntimeStopReason::Reclaimed => {
                        let machine = view.machine_label(&stop.machine);
                        locale.terminal_machine_stopped(label().as_deref(), machine.as_deref())
                    }
                    TerminalRuntimeStopReason::Removed => {
                        locale.terminal_machine_removed(label().as_deref())
                    }
                };
            }
            if let Some(machine) = view.machine_runtime() {
                return view.machine_status_text(machine, locale);
            }
        }
        if view.retirement().is_none()
            && view.phase() == crate::localization::DisplayPhase::Ready
            && let Some(end) = view
                .focus_panel_id()
                .and_then(|panel| view.terminal_end(panel))
        {
            return locale.terminal_end(end);
        }
        if let Some(recovery) = view.quick_workspace_recovery() {
            return locale.quick_workspace_failure(
                recovery.project,
                recovery.workspace,
                recovery.unknown,
            );
        }
        // A focus the Server had no room for says why it shows nothing live.
        if view.retirement().is_none()
            && view
                .focus_panel_id()
                .is_some_and(|panel| view.pane_waits_for_room(panel))
        {
            return locale.not_shown_live().to_owned();
        }
        if view.phase() == crate::localization::DisplayPhase::SelectedWithoutAttachment
            && view.selected_is_unbound()
            && view.retirement().is_none()
        {
            // A held restore or an Agent's held start names what its placeholder says; any other
            // unbound member is an empty slot.
            return view.selected_hold().map_or_else(
                || locale.native_unbound_terminal().to_owned(),
                |hold| match hold {
                    super::PanelHold::Restore(hold) => locale.held_restore_heading(hold),
                    super::PanelHold::Draft(draft) => locale.agent_draft_heading(
                        crate::agent_provider::product_name(draft.provider_id.agent().id()),
                    ),
                },
            );
        }
        locale.native_phase_status_values(
            view.phase(),
            view.safe_tab_label(locale).as_deref(),
            view.controller(),
            view.selected_provenance(),
            view.retirement(),
        )
    }

    /// The shown Tab's label, safe to draw, which a phase status names first.
    /// The state a terminal shows while the node of the machine it runs on serves none of the
    /// Session's terminals, after the Tab's label when it has one.
    pub(crate) fn machine_status_text(
        &self,
        machine: TerminalRuntimeMachineState,
        locale: Locale,
    ) -> String {
        let label = self.safe_tab_label(locale);
        match machine {
            TerminalRuntimeMachineState::Reconnecting => {
                locale.terminal_reconnecting(label.as_deref())
            }
            TerminalRuntimeMachineState::Disconnected => {
                locale.terminal_machine_disconnected(label.as_deref())
            }
            TerminalRuntimeMachineState::GivenUp => {
                locale.terminal_cant_reconnect(label.as_deref())
            }
            TerminalRuntimeMachineState::Updating
            | TerminalRuntimeMachineState::NeedsUpdate
            | TerminalRuntimeMachineState::LocalNeedsUpdate => MachineUpdate::of(machine)
                .map_or_else(String::new, |update| {
                    locale.terminal_machine_update(label.as_deref(), update)
                }),
            TerminalRuntimeMachineState::HeldBySession => {
                locale.terminal_machine_held(label.as_deref())
            }
            TerminalRuntimeMachineState::HubElevated => {
                locale.terminal_machine_hub_elevated(label.as_deref())
            }
        }
    }

    /// The status line's hint while the focused terminal's machine, or this computer, needs an
    /// update, which names that machine and the key that opens Settings › Machines, longest form
    /// first; none while nothing needs one, while it is being updated, or while the focused
    /// terminal's status names something else: a retired connection, the Session's own state, or a
    /// stop.
    pub(crate) fn machine_update_notice(&self, locale: Locale) -> Vec<String> {
        let Some((machine, update)) = self
            .focused_runtime_machine()
            .filter(|_| {
                self.retirement().is_none()
                    && self.terminal_runtime() == TerminalRuntimeState::Serving
                    && self.focused_machine_stop().is_none()
            })
            .and_then(|named| Some((&named.machine, MachineUpdate::of(named.state)?)))
        else {
            return Vec::new();
        };
        let label = self
            .machine_label(machine)
            .map(|label| crate::terminal_text::sanitize_terminal_text(&label).into_owned());
        locale.machine_update_notice(update, label.as_deref())
    }

    /// The status line's hint while the focused terminal's machine waits for an older Session that
    /// the switcher lists, which names that Session as the switcher shows it and the key that opens
    /// the switcher, longest form first; none where no switcher is offered or it does not list that
    /// Session, or while the focused terminal's status names something else, as for
    /// [`Self::machine_update_notice`].
    pub(crate) fn held_session_notice(
        &self,
        locale: Locale,
        sessions: &crate::client_view::sessions::Switcher,
    ) -> Vec<String> {
        let Some(session) = self
            .focused_runtime_machine()
            .filter(|_| {
                sessions.offered()
                    && self.retirement().is_none()
                    && self.terminal_runtime() == TerminalRuntimeState::Serving
                    && self.focused_machine_stop().is_none()
            })
            .and_then(|named| named.holder.as_ref()?.session.as_deref())
            .filter(|session| {
                sessions
                    .rows()
                    .iter()
                    .any(|row| row.name.eq_ignore_ascii_case(session))
            })
        else {
            return Vec::new();
        };
        locale.held_session_notice(&crate::terminal_text::sanitize_terminal_text(
            sessions.shown(session),
        ))
    }

    pub(crate) fn safe_tab_label(&self, locale: Locale) -> Option<String> {
        self.active_position()
            .and_then(|position| self.tab(position - 1))
            .map(|tab| {
                crate::terminal_text::sanitize_terminal_text(&tab.display_label(locale))
                    .into_owned()
            })
    }
}

fn status_with_setup(
    locale: Locale,
    phase: String,
    retired: bool,
    notice: Option<WorkbenchClientNotice>,
    setup: Option<SetupStatus>,
    directory_unconfigured: bool,
) -> String {
    let primary = if retired {
        Some(phase.clone())
    } else {
        notice.map(|notice| locale.native_notice(notice))
    };
    match (primary, setup) {
        (Some(primary), setup) => match appended_setup_fact(locale, retired, setup) {
            Some(fact) => format!("{primary} · {fact}"),
            None => primary,
        },
        (None, Some(SetupStatus::WorkspaceCreated)) if directory_unconfigured => {
            locale.setup_workspace_directory_action().to_owned()
        }
        (None, Some(status)) => locale.setup_status(status).map_or(phase, str::to_owned),
        (None, None) => phase,
    }
}

/// The recovery fact a stated notice, or a retired connection's phase, carries after it.
fn appended_setup_fact(
    locale: Locale,
    retired: bool,
    setup: Option<SetupStatus>,
) -> Option<&'static str> {
    match setup? {
        SetupStatus::LocationLabel {
            status: LocationLabelStatus::CommittedNeedRefresh,
            ..
        } if retired => Some(locale.location_rename_committed_fact()),
        SetupStatus::CommittedNeedRefresh | SetupStatus::TabsCommittedNeedRefresh if retired => {
            Some(locale.setup_committed_fact())
        }
        status @ (SetupStatus::CommittedNeedRefresh
        | SetupStatus::OutcomeUnknown
        | SetupStatus::TabsCommittedNeedRefresh
        | SetupStatus::TabsOutcomeUnknown
        | SetupStatus::LocationLabel {
            status: LocationLabelStatus::CommittedNeedRefresh | LocationLabelStatus::OutcomeUnknown,
            ..
        }) => locale.setup_status(status),
        _ => None,
    }
}

pub(super) const fn setup_status_transient(status: SetupStatus) -> bool {
    !matches!(
        status,
        SetupStatus::TabsCommittedNeedRefresh
            | SetupStatus::TabsOutcomeUnknown
            | SetupStatus::CommittedNeedRefresh
            | SetupStatus::OutcomeUnknown
            | SetupStatus::LocationLabel {
                status: LocationLabelStatus::CommittedNeedRefresh
                    | LocationLabelStatus::OutcomeUnknown,
                ..
            }
    )
}

#[cfg(test)]
mod tests;
