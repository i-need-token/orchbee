//! Join Client-local Agent versions to the exact live panes actually painted.
use super::{ClientProjectionStatus, PaneRef, WorkbenchClientUi, WorkbenchClientView};
use crate::workbench_client::agent_attention::{AgentAttentionDraw, PaintedPane};
use orchbee_workbench_protocol::WorkbenchPanelId;

impl WorkbenchClientView<'_> {
    pub(crate) fn set_attention_visible(&mut self, visible: bool) {
        self.attention_visible = visible;
    }

    /// Visual acknowledgement of the current paint candidate, without advancing Client seen state.
    pub(crate) fn will_see_agent(
        &self,
        binding: &orchbee_agent_observation_protocol::AgentLaunchBinding,
        sequence: orchbee_workbench_protocol::WorkbenchRevision,
    ) -> bool {
        self.attention_visible
            && self.outer_focused
            && self.attention_uncovered()
            && self
                .focus_panel_id()
                .and_then(|panel| self.pane_ref_for_panel(panel))
                .and_then(|pane| self.painted_attention_pane(&pane))
                .is_some_and(|pane| pane.matches(binding))
            && self
                .attention
                .is_some_and(|attention| attention.physical_current(binding, sequence))
    }
    pub fn machine_attention_version(&self) -> Option<(u64, usize)> {
        if self.retirement.is_some() {
            return None;
        }
        self.attention?.physical_view_version()
    }

    pub fn machine_agent_attention(
        &self,
        bindings: &[orchbee_agent_observation_protocol::AgentLaunchBinding],
    ) -> Option<orchbee_workbench_protocol::ClientTerminalAgentAttentionSnapshot> {
        if self.retirement.is_some() {
            return None;
        }
        self.attention?.read_physical(bindings, None)
    }

    fn attention_presentation(&self, pane: &PaneRef) -> Option<String> {
        let panel_id = pane.pane().panel();
        if self.pane_ref_for_panel(panel_id).as_ref() != Some(pane)
            || self.pane_projection_status(panel_id) != ClientProjectionStatus::FrameAvailable
            || self.pane_projection(panel_id)?.frame().is_none()
            || (self.zoom_active() && self.focus_panel_id() != Some(panel_id))
        {
            return None;
        }
        let tab = self.tab(self.active_position()?.checked_sub(1)?)?;
        (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .find(|panel| panel.panel_id() == panel_id)
            .map(|panel| {
                self.selected_presentation(panel)
                    .presentation_id()
                    .as_str()
                    .to_owned()
            })
    }

    fn attention_uncovered(&self) -> bool {
        self.settings().is_none()
            && self.close_confirmation().is_none()
            && self.workspace_close_confirmation().is_none()
            && self.panel_close_confirmation().is_none()
            && self.rename_draft().is_none()
            && self.setup_draft().is_none()
            && self.agent_board().is_none()
            && self.worktree().is_none()
    }

    fn painted_attention_pane(&self, pane: &PaneRef) -> Option<PaintedPane> {
        if self.pane_viewport(pane.pane().panel()).is_some()
            || self.pane_history_stand_in(pane.pane().panel()).is_some()
        {
            return None;
        }
        self.bound_attention_pane(pane)
    }

    fn bound_attention_pane(&self, pane: &PaneRef) -> Option<PaintedPane> {
        let presentation = self.attention_presentation(pane)?;
        let projection = self.pane_projection(pane.pane().panel())?;
        Some(PaintedPane {
            pane: pane.clone(),
            presentation,
            route: projection.frame()?.route,
            host_terminal_id: projection.host_terminal_id().map(str::to_owned),
        })
    }

    pub(crate) fn attention_draw<'a>(
        &self,
        panes: impl Iterator<Item = &'a PaneRef>,
    ) -> Option<AgentAttentionDraw> {
        if !self.attention_uncovered() {
            return None;
        }
        let panes = panes
            .filter_map(|pane| self.painted_attention_pane(pane))
            .collect();
        self.attention?.paint(
            panes,
            self.focus_panel_id()
                .and_then(|panel| self.pane_ref_for_panel(panel)),
        )
    }

    pub(crate) fn panel_unseen_count(&self, panel: &WorkbenchPanelId) -> usize {
        let Some(attention) = self.attention else {
            return 0;
        };
        let Some(tab) = self
            .active_position()
            .and_then(|position| position.checked_sub(1))
            .and_then(|index| self.tab(index))
        else {
            return 0;
        };
        (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .find(|entry| entry.panel_id() == panel)
            .map_or(0, |entry| {
                if self.attention_visible
                    && self.outer_focused
                    && self.attention_uncovered()
                    && self.focus_panel_id() == Some(panel)
                    && self
                        .pane_ref_for_panel(panel)
                        .and_then(|pane| self.painted_attention_pane(&pane))
                        .is_some_and(|pane| pane.presentation == entry.presentation_id().as_str())
                {
                    return 0;
                }
                attention.unseen_in(entry.presentation_id().as_str())
            })
    }
}

impl WorkbenchClientUi {
    pub(in crate::workbench_client) fn configure_agent_notifications(
        &mut self,
        revision: u64,
        settings: &orchbee_user_settings::notification_policy::NotificationSettings,
    ) -> bool {
        self.notification_base = (revision, settings.clone());
        self.apply_notification_preferences()
    }

    pub(super) fn apply_notification_preferences(&mut self) -> bool {
        use orchbee_user_settings::notification_policy::NotificationDelivery as Delivery;
        use orchbee_workbench_protocol::AgentReminderMode;
        let (revision, base) = &self.notification_base;
        let mut effective = base.clone();
        let enabled = self.preferences.agent_notification_mode == AgentReminderMode::Hidden;
        effective.agent_delivery = if enabled {
            if base.agent_delivery == Delivery::Off {
                Delivery::Tui
            } else {
                base.agent_delivery
            }
        } else {
            Delivery::Off
        };
        effective.sound_enabled = enabled && self.preferences.sound_enabled;
        self.attention
            .configure_notifications(*revision, &effective)
    }

    pub(in crate::workbench_client) fn agent_notification_requires_card(&self) -> bool {
        self.attention.notification_requires_card()
    }

    /// Mirrors whether the visible card announces an Agent, for the action menu's offer.
    pub(in crate::workbench_client) fn observe_notification_target(&mut self, visible: bool) {
        self.notification_target = visible;
    }

    /// Mirrors the version the Update control offers, for the action menu's offer.
    /// Takes the version Update offers now; true when it changed.
    pub(in crate::workbench_client) fn observe_update(&mut self, version: Option<&str>) -> bool {
        if self.update_version.as_deref() == version {
            return false;
        }
        self.update_version = version.map(str::to_owned);
        true
    }

    /// The next due notification about an Agent of the Session on screen; its body begins with
    /// `session`, the Session's label, while two or more Sessions exist.
    pub(in crate::workbench_client) fn take_agent_notification(
        &mut self,
        locale: crate::localization::Locale,
        sink_available: bool,
        session: Option<&str>,
    ) -> Option<(
        orchbee_user_settings::notification_policy::NotificationDelivery,
        orchbee_workbench_protocol::Notification,
        Option<crate::machine_agents::Target>,
        crate::agent_notifications::NotificationEvent,
    )> {
        use crate::agent_notifications::AgentNotificationKind;
        use orchbee_workbench_protocol::NotificationSound;

        let (delivery, command) = self.attention.take_notification(sink_available)?;
        debug_assert_eq!(
            command.popup,
            delivery != orchbee_user_settings::notification_policy::NotificationDelivery::Off
        );
        debug_assert!(command.sequence > 0);
        let placement = self
            .agent_index
            .placement_by_presentation(&command.identity.presentation_id);
        let title = locale.agent_notification_title(
            &command.agent,
            matches!(command.kind, AgentNotificationKind::Request),
        );
        let body = placement.map(|placement| {
            let view = self.view();
            let tab = self
                .state
                .as_ref()
                .filter(|state| state.cache().location() == &placement.location)
                .and_then(|_| view.tab_by_id(&placement.tab_id));
            let live = tab.as_ref().and_then(|tab| {
                let panel = (0..tab.panel_count())
                    .filter_map(|index| tab.panel(index))
                    .find(|panel| panel.panel_id() == &placement.panel_id)?;
                Some(view.panel_label(tab, panel, locale))
            });
            let titles: &dyn crate::agent_board::LivePlacementNames = &view;
            let panel_label = live.unwrap_or_else(|| {
                super::panel_label(
                    placement.panel_name.chrome(Some(titles)),
                    placement.panel_position,
                    locale,
                )
            });
            // A child terminal goes by its own name, as the Panel's bottom bar shows it.
            let terminal =
                if placement.presentation_name.presentation == placement.panel_name.presentation {
                    None
                } else {
                    Some(
                        placement
                            .presentation_name
                            .chrome(Some(titles))
                            .map(|name| locale.chrome_name(name)),
                    )
                };
            let terminal_name = terminal.as_ref().map(|name| name.as_deref());
            locale.agent_notification_context(
                placement.workspace_label.as_deref(),
                placement.project_label.as_deref(),
                Some(&placement.tab_label),
                terminal_name.map_or(
                    crate::localization::NotificationTerminal::Main {
                        panel: Some(&panel_label),
                    },
                    |name| crate::localization::NotificationTerminal::Child {
                        panel: Some(&panel_label),
                        name,
                    },
                ),
            )
        });
        let body = match session {
            Some(session) => Some(crate::localization::Locale::agent_notification_in_session(
                session,
                body.as_deref(),
            )),
            None => body,
        };
        let sound = if command.sound {
            match command.kind {
                AgentNotificationKind::Done => NotificationSound::Done,
                AgentNotificationKind::Request => NotificationSound::Request,
            }
        } else {
            NotificationSound::None
        };
        let message = orchbee_workbench_protocol::Notification::normalize(
            &title,
            body.as_deref(),
            None,
            sound,
        )
        .ok()?;
        let target = self.agent_notification_target(&command);
        let event = command.event(&command.identity.presentation_id);
        Some((delivery, message, target, event))
    }

    /// The exact Agent a notification announces, read from the canonical Workbench as it is raised:
    /// the Session, Workspace, Tab, Panel, and terminal binding hosting the observed incarnation.
    /// Opening it later revalidates every part through the sidebar's Agent navigation.
    fn agent_notification_target(
        &self,
        command: &crate::agent_notifications::AgentNotificationCommand,
    ) -> Option<crate::machine_agents::Target> {
        use orchbee_agent_observation_protocol as obap;

        let identity = &command.identity;
        let physical = obap::AgentLaunchBinding {
            presentation_id: obap::AgentPresentationId::parse(&identity.presentation_id).ok()?,
            generation: obap::AgentAttachmentGeneration::parse(&identity.generation).ok()?,
            host_epoch: obap::AgentHostEpoch::parse(&identity.host_epoch).ok()?,
            host_terminal_id: obap::AgentHostTerminalId::parse(&identity.host_terminal_id).ok()?,
        };
        self.agent_target(physical, command.agent.clone())
    }

    /// The Agent `agent` the terminal `physical` names, where the canonical Workbench places its
    /// Presentation now.
    pub(in crate::workbench_client) fn agent_target(
        &self,
        physical: orchbee_agent_observation_protocol::AgentLaunchBinding,
        agent: String,
    ) -> Option<crate::machine_agents::Target> {
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        let placement = crate::machine_agents::placements(snapshot)
            .ok()?
            .into_iter()
            .find(|placement| placement.member.as_str() == physical.presentation_id.as_str())?;
        Some(crate::machine_agents::Target {
            context: placement.context,
            tab: placement.tab,
            panel: placement.panel,
            member: placement.member,
            terminal: placement.terminal,
            physical,
            agent,
        })
    }

    pub(in crate::workbench_client) fn read_terminal_agent_attention(
        &self,
        bindings: &[orchbee_agent_observation_protocol::AgentLaunchBinding],
    ) -> Option<orchbee_workbench_protocol::ClientTerminalAgentAttentionSnapshot> {
        self.attention.read_physical(bindings, self.outer_focused)
    }
    pub(in crate::workbench_client) fn read_agent_attention(
        &self,
        sessions: &[orchbee_agent_observation_protocol::AgentSessionId],
    ) -> Option<orchbee_workbench_protocol::ClientAgentAttentionSnapshot> {
        self.attention.read(sessions, self.outer_focused)
    }
    pub(super) fn after_attention_draw(&mut self, draw: AgentAttentionDraw) {
        let view = self.view();
        if !view.attention_uncovered() {
            return;
        }
        let visible: Vec<_> = draw
            .panes
            .iter()
            .filter(|proof| view.painted_attention_pane(&proof.pane).as_ref() == Some(*proof))
            .cloned()
            .collect();
        let focus = self
            .state
            .as_ref()
            .and_then(|state| state.focus_pane_ref())
            .filter(|pane| draw.focused_pane.as_ref() == Some(pane));
        self.attention
            .acknowledge(&draw, self.outer_focused, &visible, focus.as_ref());
    }
}

// These integration fixtures use Windows client control and legacy notification adapters.
#[cfg(test)]
pub(super) mod tests;
