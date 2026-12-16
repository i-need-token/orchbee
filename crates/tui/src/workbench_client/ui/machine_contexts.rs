//! The Workspace contexts this view navigates, as the machine sidebar names them.
use super::WorkbenchClientView;
use crate::client_context::ClientContextTarget;
use crate::machine_overview::{Context, display_label};
use crate::workbench_projection::ClientMemberTarget;

impl WorkbenchClientView<'_> {
    /// Every Workspace context of the navigated Session, in the view's order, labelled for the
    /// sidebar.
    #[must_use]
    pub fn machine_contexts(&self) -> Vec<Context> {
        let Some(session) = self.navigation_session() else {
            return Vec::new();
        };
        (0..self.context_count())
            .filter_map(|index| self.context_at(index))
            .map(|context| Context {
                target: ClientContextTarget {
                    session_id: session.clone(),
                    location: context.location().clone(),
                },
                project_id: context.project_id().cloned(),
                project: context.project_label().map(display_label),
                workspace: context.workspace_label().map(display_label),
            })
            .collect()
    }

    /// The context the view shows now.
    #[must_use]
    pub fn active_context_target(&self) -> Option<ClientContextTarget> {
        let location = self
            .context_at(self.active_context_position()?.checked_sub(1)?)?
            .location()
            .clone();
        Some(ClientContextTarget {
            session_id: self.navigation_session()?.clone(),
            location,
        })
    }

    /// Where a reconnect to the same Session shows again: the context the view shows now, at the
    /// Area of Tabs it focuses there, docked or floating, and the member it focuses there. A
    /// focused Panel that shows a file names its Tab by the Panel's first terminal, or else by the
    /// first terminal of the Tab, so the reconnect still comes back on that Tab, and the Client that
    /// takes on this one's memory shows the file there again.
    #[must_use]
    pub fn rejoin_position(&self) -> Option<(ClientContextTarget, Option<ClientMemberTarget>)> {
        let mut target = self.active_context_target()?;
        let state = self.state.as_ref()?;
        if state.docked_location() == &target.location {
            state.location().clone_into(&mut target.location);
        }
        let member = (&target.location == state.location())
            .then(|| self.shown_member().or_else(|| self.focused_tab_terminal()))
            .flatten();
        Some((target, member))
    }

    /// The focused Tab's terminal nearest the focus: the focused Panel's first, else the first
    /// one any of the Tab's Panels holds.
    fn focused_tab_terminal(&self) -> Option<ClientMemberTarget> {
        let tab = self.tab(self.active_position()?.checked_sub(1)?)?;
        let panels: Vec<_> = (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .collect();
        let focused = panels
            .iter()
            .find(|panel| Some(panel.panel_id()) == self.focus_panel_id());
        focused.into_iter().chain(panels.iter()).find_map(|panel| {
            Some(ClientMemberTarget {
                tab: tab.tab_id().clone(),
                panel: panel.panel_id().clone(),
                presentation: panel.first_primary()?.presentation_id().clone(),
            })
        })
    }
}
