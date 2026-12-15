//! New terminal in this Panel: a terminal content added at the end of a Panel of the selected Tab,
//! which this window then shows. It runs on its Tab's machine with the default launch profile, as a
//! split's new terminal does. Only a Session that serves the Area commands is offered it.

use super::WorkbenchClientUi;
use super::launch_profiles::NewTerminal;
use crate::client_view::ClientActionDisposition;
use crate::workbench_state::AreaRequest;
use orchbee_workbench_protocol::WorkbenchPanelId;

impl WorkbenchClientUi {
    /// The Panel the selected Tab focuses, which the global menu adds a terminal to.
    pub(super) fn focused_panel_id(&self) -> Option<WorkbenchPanelId> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        Some(tab.panel(active.panel_index())?.panel_id().clone())
    }

    /// Asks for a new terminal content of the Panel `panel` of the selected Tab.
    pub(super) fn new_content_terminal(
        &mut self,
        panel: &WorkbenchPanelId,
    ) -> ClientActionDisposition {
        let launch = self.default_create_launch(NewTerminal::Split).0;
        self.area_operation_launching(panel, AreaRequest::NewTerminal, launch)
    }
}
