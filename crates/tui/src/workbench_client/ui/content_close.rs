//! Closes one content of a Panel holding several, from its content menu or, for the focused
//! Panel's shown content, from the global menu. A file runs nothing and closes at once with
//! `content.close`; a terminal closes with its child terminals through the Panel close
//! confirmation, which first asks the Server whether anything runs in them. Only a Session that
//! serves the Area commands is offered either.
//!
//! A web page closes with `content.close` too, whether its own Tab or its Panel closes: it asks
//! nothing here, and the Server refuses the close of a page that asks before it is left, which a
//! person then closes in Desktop.

use super::WorkbenchClientUi;
use super::held_intent::{CloseRequestIntent, StructureAction};
use crate::client_view::ClientActionDisposition;
use crate::workbench_projection::{ClientContent, ClientPanel};
use crate::workbench_state::{AreaRequest, DrawnContentTarget};
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};

/// A page a close ends: its Panel and the page's identity.
pub(super) type ClosedPage = (WorkbenchPanelId, String);

/// The page `panel` shows as its one content.
fn page_of(panel: &ClientPanel) -> Option<ClosedPage> {
    match panel.contents() {
        [ClientContent::Web(page)] => Some((
            panel.panel_id().clone(),
            page.content_id().as_str().to_owned(),
        )),
        _ => None,
    }
}

impl WorkbenchClientUi {
    /// The page a close of the Tab `tab` ends, while that Tab is the one this window shows and is
    /// one web page. A Session that does not serve the Area commands closes it as any Tab.
    pub(super) fn shown_tab_page(&self, tab: &WorkbenchTabId) -> Option<ClosedPage> {
        let state = self.state.as_ref()?;
        let shown = state.cache().tabs().get(state.active()?.index())?;
        (self.serves_area_commands() && shown.tab_id() == tab && shown.panel_count() == 1)
            .then(|| page_of(shown.panel(0)?))
            .flatten()
    }

    /// The page the focused Panel shows, which a close of that Panel ends.
    pub(super) fn focused_page(&self) -> Option<ClosedPage> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let panel = state
            .cache()
            .tabs()
            .get(active.index())?
            .panel(active.panel_index())?;
        self.serves_area_commands()
            .then(|| page_of(panel))
            .flatten()
    }

    /// Sends the close of `page` with `content.close`; `false` when this window could not send it
    /// now.
    pub(super) fn close_page(&mut self, (panel, page): ClosedPage) -> bool {
        self.area_operation(
            &panel,
            AreaRequest::CloseContent {
                content: page,
                confirmed: true,
            },
        ) == ClientActionDisposition::DismissNavigator
    }

    /// The Panel of the selected Tab `drawn` names, while it still holds that content beside
    /// another: a Panel's only content closes with the Panel's own close.
    fn closing_panel(&self, drawn: &DrawnContentTarget) -> Option<&ClientPanel> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        if tab.tab_id() != &drawn.tab {
            return None;
        }
        tab.panel(tab.panel_index(&drawn.panel)?)
            .filter(|panel| panel.contents().len() > 1)
            .filter(|panel| panel.content_position(&drawn.content).is_some())
    }

    /// Whether the global menu offers to close the focused Panel's shown content alone.
    pub(super) fn focused_content_closes_alone(&self) -> bool {
        self.serves_area_commands()
            && self
                .focused_content()
                .is_some_and(|drawn| self.closing_panel(&drawn).is_some())
    }

    /// Closes `drawn`. A terminal's question is the focused Panel's, so its Panel takes the focus
    /// first, as a held terminal's Close does.
    pub(super) fn close_content(&mut self, drawn: &DrawnContentTarget) -> ClientActionDisposition {
        // A file or page asks nothing here: it closes at once.
        let Some(card) = self.closing_panel(drawn).and_then(|panel| {
            Some(!matches!(
                panel
                    .contents()
                    .get(panel.content_position(&drawn.content)?)?,
                ClientContent::Terminal(_)
            ))
        }) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if card {
            return self.area_operation(
                &drawn.panel,
                AreaRequest::CloseContent {
                    content: drawn.content.clone(),
                    confirmed: true,
                },
            );
        }
        let focused = |ui: &Self| {
            ui.state
                .as_ref()
                .and_then(crate::workbench_state::WorkbenchClientState::focus_panel_id)
                == Some(&drawn.panel)
        };
        if !focused(self) {
            let _disposition =
                self.structure_action(StructureAction::FocusPanel(drawn.panel.clone()));
        }
        if !focused(self) {
            return ClientActionDisposition::KeepNavigator;
        }
        if self
            .request_close_from_intent(CloseRequestIntent::CloseFocusedContent(
                drawn.content.clone(),
            ))
            .accepted()
        {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }
}
