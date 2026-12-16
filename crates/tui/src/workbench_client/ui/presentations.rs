//! Presentation navigation uses the existing switch admission and cleanup transaction.
use super::{
    ActionBuildError, AdmissionError, Arc, ClientActionDisposition, ClientPhaseKind,
    CommandMailbox, OperationDeadlines, SelectionPlan, SwitchMarker, WorkbenchClientState,
    WorkbenchClientUi, WorkbenchClientView, WorkbenchPanelId, finish_action,
};
use crate::tui_hit_map::DrawnContentTarget;
use crate::workbench_client::input::DrawnPresentationTarget;
use crate::workbench_state::ContentChoice;
use orchbee_workbench_protocol::TerminalPresentationId;

/// What a Switch within the active Tab shows in one Panel.
enum ShownSwitch<'a> {
    Presentation {
        presentation: &'a TerminalPresentationId,
        expected_host: Option<orchbee_agent_observation_protocol::AgentLaunchBinding>,
    },
    /// A file, which attaches no viewer, by its identity.
    File(&'a str),
}

impl WorkbenchClientUi {
    pub(super) fn select_presentation_in_active_tab(
        &mut self,
        panel_id: &WorkbenchPanelId,
        presentation_id: &TerminalPresentationId,
    ) -> ClientActionDisposition {
        if self.modal_owns_input() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(state) = self.state.as_ref() else {
            return ClientActionDisposition::KeepNavigator;
        };
        let Some(active) = state.active() else {
            return ClientActionDisposition::KeepNavigator;
        };
        let Some(index) = state
            .cache()
            .tabs()
            .iter()
            .position(|tab| tab.tab_id() == active.key().anchor().tab_id())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let tab = &state.cache().tabs()[index];
        let Some(panel) = (0..tab.panel_count())
            .filter_map(|i| tab.panel(i))
            .find(|p| p.panel_id() == panel_id)
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        if panel.presentation_index(presentation_id).is_none()
            || state
                .selected_presentation(panel)
                .is_some_and(|member| member.presentation_id() == presentation_id)
        {
            return ClientActionDisposition::KeepNavigator;
        }
        if self.select_presentation(index, panel_id, presentation_id) {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    /// Activates one exact presentation control after revalidating its painted
    /// pane source and destination against the current active membership.
    pub(in crate::workbench_client) fn activate_drawn_presentation(
        &mut self,
        target: &DrawnPresentationTarget,
    ) -> ClientActionDisposition {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some((index, panel)) = self.resolve_drawn_panel(target).and_then(|(index, panel)| {
            self.state
                .as_ref()?
                .selected_presentation(panel)
                .is_none_or(|member| member.presentation_id() != target.presentation())
                .then(|| (index, panel.panel_id().clone()))
        }) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if self.select_presentation(index, &panel, target.presentation()) {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    /// Resolves a control painted on the current Tab, with the same attached or unbound owner
    /// that painted it. Menu actions use the same check at admission and execution.
    pub(super) fn resolve_drawn_panel(
        &self,
        target: &DrawnPresentationTarget,
    ) -> Option<(usize, &crate::workbench_projection::ClientPanel)> {
        let state = self.state.as_ref()?;
        if !matches!(
            state.phase_kind(),
            ClientPhaseKind::Ready | ClientPhaseKind::SelectedWithoutAttachment
        ) || self.retirement_failure.is_some()
        {
            return None;
        }
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        let panel = tab.panel(tab.panel_index(target.panel())?)?;
        panel.presentation_index(target.presentation())?;
        if state.desired().map(|key| key.anchor()) != Some(active.key().anchor()) {
            return None;
        }
        let source_is_current = match target {
            DrawnPresentationTarget::Attached { pane, .. } => {
                pane.anchor() == active.key().anchor()
                    && state
                        .pane_by_panel(panel.panel_id())
                        .is_some_and(|record| record.pane_ref().eq(pane))
            }
            DrawnPresentationTarget::Unbound { selected, .. } => {
                state.view().unbound_panel_key(panel).as_ref() == Some(&selected.key)
                    && state
                        .selected_presentation(panel)
                        .is_some_and(|member| member.presentation_id() == &selected.presentation)
            }
        };
        source_is_current.then_some((active.index(), panel))
    }

    /// Shows the content one painted content tab names, after revalidating that the Tab, the
    /// Panel, the content and what the Panel showed are all still as painted.
    pub(super) fn activate_drawn_content(
        &mut self,
        target: &DrawnContentTarget,
    ) -> ClientActionDisposition {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some((index, choice)) = self.state.as_ref().and_then(|state| {
            if !matches!(
                state.phase_kind(),
                ClientPhaseKind::Ready | ClientPhaseKind::SelectedWithoutAttachment
            ) {
                return None;
            }
            let active = state.active()?;
            let tab = state.cache().tabs().get(active.index())?;
            if tab.tab_id() != &target.tab
                || state.desired().map(|key| key.anchor()) != Some(active.key().anchor())
            {
                return None;
            }
            let panel = tab.panel(tab.panel_index(&target.panel)?)?;
            let shown = state.shown_content(panel)?.identity();
            (shown == target.shown && shown != target.content)
                .then(|| ContentChoice::of(panel, &target.content))
                .flatten()
                .map(|choice| (active.index(), choice))
        }) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if self.select_content(index, &target.panel, &choice) {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    /// A button on the card of the file content a Panel shows. Copy path copies the shown file's
    /// path through the outer terminal's clipboard; Show in Desktop stays disabled until a Desktop
    /// window can be asked to show a content.
    pub(super) fn activate_content_card(
        &mut self,
        action: crate::tui_hit_map::ContentCardAction,
        target: &DrawnContentTarget,
    ) -> ClientActionDisposition {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        let crate::tui_hit_map::ContentCardAction::CopyPath = action else {
            self.show_in_desktop(target);
            return ClientActionDisposition::KeepNavigator;
        };
        let Some(path) = self.state.as_ref().and_then(|state| {
            let active = state.active()?;
            let tab = state.cache().tabs().get(active.index())?;
            if tab.tab_id() != &target.tab {
                return None;
            }
            let panel = tab.panel(tab.panel_index(&target.panel)?)?;
            let file = state.shown_content(panel)?.file()?;
            (file.content_id().as_str() == target.content)
                .then(|| file.path().map(|path| path.as_str().to_owned()))
                .flatten()
        }) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if !self.effects.enqueue_chrome(path)
            && let Some(state) = self.state.as_mut()
        {
            state.set_notice(crate::localization::WorkbenchClientNotice::CopyFailed);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// `Ctrl+b t` / `Ctrl+b T`: the focused Panel's next or previous content.
    pub(super) fn cycle_content(&mut self, forward: bool) -> ClientActionDisposition {
        if self.modal_owns_input() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some((index, panel, choice)) = self
            .state
            .as_ref()
            .and_then(|state| state.next_content(forward))
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        if self.select_content(index, &panel, &choice) {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    pub(super) fn select_content(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        choice: &ContentChoice,
    ) -> bool {
        match choice {
            ContentChoice::Terminal(presentation) => {
                self.select_presentation(index, panel, presentation)
            }
            ContentChoice::File(identity) => {
                self.switch_shown(index, panel, ShownSwitch::File(identity))
            }
        }
    }

    pub(super) fn cycle_presentation(&mut self, forward: bool) -> ClientActionDisposition {
        if self.modal_owns_input() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some((index, panel, presentation)) = self
            .state
            .as_ref()
            .and_then(|state| state.next_presentation(forward))
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        if self.select_presentation(index, &panel, &presentation) {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    pub(in crate::workbench_client) fn select_presentation(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        presentation: &TerminalPresentationId,
    ) -> bool {
        self.select_presentation_with_host(index, panel, presentation, None)
    }

    /// Shows the main terminal of a Panel whose shown child terminal is leaving with the close the
    /// Server accepted, in the tick that applies the acceptance, as the selection follows a leaving
    /// Tab: the child's drawer goes at once and the keyboard returns to that Panel's main terminal.
    /// A refused admission reports nothing, and a later tick tries again while the close is on its
    /// way.
    pub(super) fn follow_leaving_child(&mut self) -> bool {
        if self.retirement_failure.is_some() {
            return false;
        }
        let Some((index, panel, main)) = self
            .state
            .as_ref()
            .and_then(|state| state.leaving_child_shown())
        else {
            return false;
        };
        self.select_presentation(index, &panel, &main)
    }

    /// Attaches the terminal the focused Panel shows once it shows one without a viewer: another
    /// window or an Agent moved away the file it showed, so the terminal at its place shows here
    /// now. It takes the same-Tab attach a reselection would; a refused admission tries again on a
    /// later tick, and a refused attach leaves its fault on the pane, which ends the follow.
    pub(super) fn follow_shown_terminal(&mut self, mailbox: &Arc<CommandMailbox>) -> bool {
        if self.retirement_failure.is_some() {
            return false;
        }
        let Some(panel) = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::focus_shows_unattached_terminal)
        else {
            return false;
        };
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return false;
        };
        let Some(state) = self.state.as_mut() else {
            return false;
        };
        let result = mailbox.try_enqueue_switch_for(
            state,
            |state, generation| {
                if !state.invariant_holds() {
                    return Err(ActionBuildError::Protocol);
                }
                let target = state
                    .target_for_dead_panel_reattach(&panel, generation, deadlines)
                    .ok_or(ActionBuildError::Busy)?;
                if !state.begin_switch(target.clone()) {
                    return Err(ActionBuildError::Protocol);
                }
                Ok(SwitchMarker::new(target))
            },
            |state, result, facts| {
                if result.is_ok() {
                    state.finish_switch_membership_admission(
                        facts.discarded(),
                        facts.inherited(),
                        facts.authorized_cleanup(),
                    );
                }
            },
        );
        match result {
            Ok(_) => {
                self.pending_draws.clear();
                self.ordinary_poll_serial = None;
                true
            }
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::Busy
                | AdmissionError::Full
                | AdmissionError::StaleAttachment
                | AdmissionError::Build(
                    ActionBuildError::Busy
                    | ActionBuildError::NoOp
                    | ActionBuildError::OutOfRange(_),
                ),
            ) => false,
            Err(error) => {
                self.retire_for_admission(&error);
                true
            }
        }
    }

    pub(super) fn select_presentation_with_host(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        presentation: &TerminalPresentationId,
        expected_host: Option<orchbee_agent_observation_protocol::AgentLaunchBinding>,
    ) -> bool {
        self.switch_shown(
            index,
            panel,
            ShownSwitch::Presentation {
                presentation,
                expected_host,
            },
        )
    }

    /// Shows `choice` in `panel` of the Tab at `index` for a switch nobody asked for with a key or
    /// click: a refused admission says nothing, and a later tick may try again. True once the
    /// switch went out.
    pub(super) fn select_content_unasked(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        choice: &ContentChoice,
    ) -> bool {
        let shown = match choice {
            ContentChoice::Terminal(presentation) => ShownSwitch::Presentation {
                presentation,
                expected_host: None,
            },
            ContentChoice::File(identity) => ShownSwitch::File(identity),
        };
        self.admit_shown_switch(index, panel, shown, false)
    }

    fn switch_shown(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        shown: ShownSwitch<'_>,
    ) -> bool {
        self.admit_shown_switch(index, panel, shown, true)
    }

    /// Admits the switch `shown` names; `reported` shows the outcome on the status line, as for
    /// an action the person took.
    fn admit_shown_switch(
        &mut self,
        index: usize,
        panel: &WorkbenchPanelId,
        shown: ShownSwitch<'_>,
        reported: bool,
    ) -> bool {
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return false;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return false;
        };
        let result = mailbox.try_enqueue_switch_for(
            state,
            |state, generation| {
                if !state.invariant_holds() {
                    return Err(ActionBuildError::Protocol);
                }
                if !matches!(
                    state.plan_selection_index(index),
                    SelectionPlan::Switch { .. } | SelectionPlan::NoOp
                ) {
                    return Err(ActionBuildError::Busy);
                }
                let target = match shown {
                    ShownSwitch::Presentation {
                        presentation,
                        expected_host,
                    } => {
                        let mut target = state
                            .target_for_presentation(
                                index,
                                panel,
                                presentation,
                                generation,
                                deadlines,
                            )
                            .ok_or(ActionBuildError::Busy)?;
                        target.expected_host = expected_host.map(Box::new);
                        if !state.begin_switch(target.clone()) {
                            return Err(ActionBuildError::Busy);
                        }
                        target
                    }
                    ShownSwitch::File(identity) => {
                        let target = state
                            .target_for_file(index, panel, identity, generation, deadlines)
                            .ok_or(ActionBuildError::Busy)?;
                        if !state.begin_file_switch(target.clone(), identity) {
                            return Err(ActionBuildError::Busy);
                        }
                        target
                    }
                };
                Ok(SwitchMarker::new(target))
            },
            |state, result, facts| {
                if result.is_ok() {
                    state.finish_switch_membership_admission(
                        facts.discarded(),
                        facts.inherited(),
                        facts.authorized_cleanup(),
                    );
                }
                if reported {
                    finish_action(state, result);
                }
            },
        );
        match result {
            Ok(_) => {
                self.pending_draws.clear();
                self.ordinary_poll_serial = None;
                true
            }
            Err(error) => {
                self.retire_for_admission(&error);
                false
            }
        }
    }
}

impl<'a> WorkbenchClientView<'a> {
    pub(crate) fn drawn_presentation_target(
        &self,
        panel: &super::super::ClientPanel,
        index: usize,
    ) -> Option<DrawnPresentationTarget> {
        let presentation = panel.presentation(index)?.presentation_id().clone();
        Some(
            if let Some(pane) = self.pane_ref_for_panel(panel.panel_id()) {
                DrawnPresentationTarget::Attached { pane, presentation }
            } else {
                DrawnPresentationTarget::Unbound {
                    selected: self.unbound_pane(panel)?,
                    presentation,
                }
            },
        )
    }

    pub(crate) fn unbound_pane(
        &self,
        panel: &super::super::ClientPanel,
    ) -> Option<crate::workbench_client::input::PointerUnboundPane> {
        let state = self.state.as_ref()?;
        Some(crate::workbench_client::input::PointerUnboundPane {
            key: state.unbound_panel_key(panel)?,
            presentation: state
                .selected_presentation(panel)?
                .presentation_id()
                .clone(),
        })
    }

    pub(crate) fn panel_is_unbound(&self, panel: &WorkbenchPanelId) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.panel_is_unbound(panel))
    }

    /// Whether `panel` of the shown Tab holds no viewer because the Server had no room for one.
    pub(crate) fn pane_waits_for_room(&self, panel: &WorkbenchPanelId) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.pane_waits_for_room(panel))
    }
    pub(crate) fn selected_is_unbound(&self) -> bool {
        self.focus_panel_id()
            .is_some_and(|id| self.panel_is_unbound(id))
    }
    /// Why a restore holds the focused member, if one does.
    pub(crate) fn selected_hold(&self) -> Option<orchbee_workbench_protocol::PresentationHold<'a>> {
        let id = self.focus_panel_id()?;
        self.state.as_ref()?.panel_hold(id)
    }
    /// The terminal member `panel` shows in this Client; `None` while it shows a file.
    pub(crate) fn selected_presentation(
        &self,
        panel: &'a super::super::ClientPanel,
    ) -> Option<&'a super::super::ClientPresentation> {
        self.shown_content(panel)
            .and_then(crate::workbench_projection::ShownContent::member)
    }

    /// What `panel` shows in this Client: before any state, its first content.
    pub(crate) fn shown_content(
        &self,
        panel: &'a super::super::ClientPanel,
    ) -> Option<crate::workbench_projection::ShownContent<'a>> {
        self.state
            .as_ref()
            .map_or_else(|| panel.first_shown(), |state| state.shown_content(panel))
    }

    /// The main terminal of the terminal `panel` shows, which names its machine.
    pub(crate) fn shown_terminal_id(
        &self,
        panel: &'a super::super::ClientPanel,
    ) -> Option<&'a TerminalPresentationId> {
        match self.shown_content(panel)? {
            crate::workbench_projection::ShownContent::Terminal { terminal, .. } => {
                Some(terminal.presentation_id())
            }
            crate::workbench_projection::ShownContent::File(_) => None,
        }
    }

    /// The terminals of `panel` this Client lists, in canonical order: its main terminal and each
    /// child terminal but those leaving with their accepted closes.
    pub(crate) fn listed_members(
        &self,
        panel: &'a super::super::ClientPanel,
    ) -> Vec<&'a super::super::ClientPresentation> {
        self.state.as_ref().map_or_else(
            || panel.presentations().collect(),
            |state| state.listed_members(panel),
        )
    }
}

#[cfg(test)]
mod tests;
