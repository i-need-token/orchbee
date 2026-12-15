//! Admit verified sidebar Agent targets into the existing Client selection and cleanup owners.
use super::ContextNavigationAdmission as Admission;
use super::{Arc, OperationDeadlines, WorkbenchClientUi, finish_action};
use crate::workbench_projection::ClientMemberTarget;
use crate::workbench_projection::{ClientMemberSelection, project_native_context_tabs};

impl WorkbenchClientUi {
    pub fn navigate_agent(&mut self, target: &crate::machine_agents::Target) -> Admission {
        self.navigate_member(
            &target.context,
            ClientMemberTarget {
                tab: target.tab.clone(),
                panel: target.panel.clone(),
                presentation: target.member.clone(),
            },
            Some((&target.terminal, Some(&target.physical))),
        )
    }

    pub fn navigate_main_terminal(
        &mut self,
        context: &crate::client_context::ClientContextTarget,
        member: &ClientMemberTarget,
    ) -> Admission {
        self.navigate_member(context, member.clone(), None)
    }

    /// Goes to the terminal `member` names while the Workbench still binds it as `binding`, a
    /// Panel's main terminal or a child alike.
    pub(super) fn navigate_terminal(
        &mut self,
        context: &crate::client_context::ClientContextTarget,
        member: ClientMemberTarget,
        binding: &orchbee_workbench_protocol::PresentationBinding,
    ) -> Admission {
        self.navigate_member(context, member, Some((binding, None)))
    }

    /// Goes to `member`. With an expected binding, any terminal of the Panel that the Workbench
    /// still binds so, and with an expected Agent host, only while that host runs it; without one,
    /// only the Panel's main terminal.
    fn navigate_member(
        &mut self,
        context: &crate::client_context::ClientContextTarget,
        member: ClientMemberTarget,
        expected: Option<(
            &orchbee_workbench_protocol::PresentationBinding,
            Option<&orchbee_agent_observation_protocol::AgentLaunchBinding>,
        )>,
    ) -> Admission {
        // Each retry re-decides whether background reads keep yielding to it.
        self.end_navigation_yield();
        if self.retirement_failure.is_some() || self.modal_owns_input() {
            return Admission::Unavailable;
        }
        let Some(state) = self.state.as_ref() else {
            return Admission::Unavailable;
        };
        if state.cache().session_id() != &context.session_id {
            return Admission::Unavailable;
        }
        if !state.context_selection_available() {
            return self.context_navigation_busy();
        }
        let Ok(destination) =
            project_native_context_tabs(state.cache().canonical_snapshot(), &context.location)
        else {
            return Admission::Unavailable;
        };
        let Some(index) = destination.tab_index(&member.tab) else {
            return Admission::Unavailable;
        };
        let Some(panel) = destination.tabs()[index].panel_by_id(&member.panel) else {
            return Admission::Unavailable;
        };
        let Some(terminal) = destination.member(&member) else {
            return Admission::Unavailable;
        };
        let binding = terminal.binding();
        if let Some((expected, _)) = expected {
            if binding.is_none_or(|bound| {
                bound.worker_id() != &expected.worker_id
                    || bound.terminal_id() != &expected.terminal_id
            }) {
                return Admission::Unavailable;
            }
        } else if !panel.is_main(&member.presentation) {
            return Admission::Unavailable;
        }
        let host = expected.and_then(|(_, host)| host);
        let selection = ClientMemberSelection {
            member: member.clone(),
            binding: binding.map(|binding| orchbee_workbench_protocol::PresentationBinding {
                worker_id: binding.worker_id().clone(),
                terminal_id: binding.terminal_id().clone(),
            }),
            expected_host: host.cloned(),
        };
        self.retained_frames.fence_selection(context, &selection);
        if destination.location() != state.cache().location() {
            // A Workspace an accepted close takes out of navigation is not a destination.
            let Some(context_index) = state.display_position(destination.location()) else {
                return Admission::Unavailable;
            };
            self.remember_history_positions();
            let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
                return Admission::Unavailable;
            };
            let (Some(mailbox), Some(state)) =
                (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
            else {
                return Admission::Unavailable;
            };
            let result = mailbox.try_enqueue_context_selection_for(
                state,
                deadlines,
                &self.clock,
                |state, generation| {
                    state
                        .start_context_selection_at_with_member(
                            generation,
                            context_index,
                            deadlines,
                            Some(selection),
                        )
                        .then_some(())
                        .ok_or(super::ActionBuildError::Busy)
                },
                finish_action,
            );
            return match result {
                Ok(Some(_)) => Admission::Admitted,
                Ok(None) => Admission::Unavailable,
                Err(error) => {
                    self.retire_for_admission(&error);
                    Admission::Unavailable
                }
            };
        }
        let already_selected = state
            .active()
            .is_some_and(|active| active.key().anchor().tab_id() == &member.tab)
            && state
                .selected_presentation(panel)
                .is_some_and(|shown| shown.presentation_id() == &member.presentation);
        let live = state.panel_viewer_live(&member.panel)
            && host.is_none_or(|host| {
                state.pane_by_panel(&member.panel).is_some_and(|record| {
                    self.projections.iter().any(|projection| {
                        projection.key == record.pane_ref()
                            && projection.value.epoch().to_text() == host.host_epoch.as_str()
                            && projection.value.host_terminal_id()
                                == Some(host.host_terminal_id.as_str())
                    })
                })
            });
        if already_selected
            && state.focus_panel_id() == Some(&member.panel)
            && (live || binding.is_none())
        {
            return Admission::Current;
        }
        self.remember_history_positions();
        if already_selected && live {
            return if self.move_panel_focus_admitted(&member.panel).is_some() {
                Admission::Admitted
            } else {
                Admission::Unavailable
            };
        }
        if self.select_presentation_with_host(
            index,
            &member.panel,
            &member.presentation,
            host.cloned(),
        ) {
            Admission::Admitted
        } else {
            Admission::Unavailable
        }
    }

    /// Opens the Agent a notification card announced through the same revalidating navigation as
    /// a sidebar Agent row, never another target. An admitted opening marks that Agent's current
    /// attention read, as explicit focus does. The user's own landing switch or a background read
    /// holds the opening, which then replays through here; a stale target reports the Agent
    /// unavailable.
    pub fn open_notification_target(
        &mut self,
        target: &crate::machine_agents::Target,
    ) -> crate::client_view::notifications::TargetOpening {
        use crate::client_view::notifications::TargetOpening;
        use crate::localization::WorkbenchClientNotice;

        match self.navigate_agent(target) {
            Admission::Current | Admission::Admitted => {
                self.attention.acknowledge_focused_presentations(
                    &std::iter::once(target.physical.presentation_id.as_str()).collect(),
                );
                TargetOpening::Opened
            }
            Admission::Busy if self.settling_for_user_action() => {
                self.hold_intent(super::held_intent::HeldIntent::AgentTarget(Box::new(
                    target.clone(),
                )));
                TargetOpening::Held
            }
            Admission::Busy => {
                if let Some(state) = self.state.as_mut() {
                    state.set_notice(WorkbenchClientNotice::LocalBusy);
                }
                TargetOpening::Busy
            }
            Admission::Unavailable => {
                if let Some(state) = self.state.as_mut() {
                    state.set_notice(WorkbenchClientNotice::AgentUnavailable);
                }
                TargetOpening::Unavailable
            }
        }
    }

    /// Opens an Agent of this Session that a notification announced while another Session was on
    /// screen, once the switch to this one landed: the terminal `physical` names, wherever the
    /// canonical Workbench places it now, through the same navigation as a card's target. This
    /// Client's first frame can come before it may navigate, so the opening waits for that as a
    /// held invocation does.
    pub fn open_session_agent(
        &mut self,
        physical: &orchbee_agent_observation_protocol::AgentLaunchBinding,
        agent: &str,
    ) -> crate::client_view::notifications::TargetOpening {
        use crate::client_view::notifications::TargetOpening;

        if self.session_agent_waits() {
            self.hold_intent(super::held_intent::HeldIntent::SessionAgent(
                Box::new(physical.clone()),
                agent.to_owned(),
            ));
            return TargetOpening::Held;
        }
        self.open_session_agent_now(physical, agent)
    }

    /// Whether this Client cannot navigate yet: it still starts or settles, or other work of its
    /// own holds the selection.
    pub(super) fn session_agent_waits(&self) -> bool {
        self.settling_for_user_action()
            || self
                .state
                .as_ref()
                .is_none_or(|state| !state.context_selection_available())
    }

    /// Opens the Agent a switch to this Session was for. A terminal this Session no longer holds
    /// is unavailable, and the notice says so.
    pub(super) fn open_session_agent_now(
        &mut self,
        physical: &orchbee_agent_observation_protocol::AgentLaunchBinding,
        agent: &str,
    ) -> crate::client_view::notifications::TargetOpening {
        use crate::client_view::notifications::TargetOpening;
        use crate::localization::WorkbenchClientNotice;

        if let Some(target) = self.agent_target(physical.clone(), agent.to_owned()) {
            return self.open_notification_target(&target);
        }
        if let Some(state) = self.state.as_mut() {
            state.set_notice(WorkbenchClientNotice::AgentUnavailable);
        }
        TargetOpening::Unavailable
    }
}

#[cfg(test)]
mod tests;
