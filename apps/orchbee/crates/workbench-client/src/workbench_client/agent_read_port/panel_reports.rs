//! What a Panel report read covers and returns: the active tab's selected Panels and each one's
//! report and metadata.

use crate::workbench_projection::{ClientPanel, ClientPresentation};
use crate::workbench_state::WorkbenchClientState;
use orchbee_workbench_protocol::{
    MAXIMUM_PANEL_NODES_PER_CONTEXT, MetadataTokens, PanelAgentView, PanelMetadataEffective,
    PresentationBinding, SessionId, TerminalPresentationId, WorkbenchPanelId, WorkbenchRevision,
};
use std::collections::BTreeMap;

pub(in crate::workbench_client) const MAXIMUM_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::workbench_client) struct SelectedPanel {
    pub(in crate::workbench_client) panel_id: WorkbenchPanelId,
    pub(in crate::workbench_client) presentation_id: TerminalPresentationId,
    pub(in crate::workbench_client) binding: PresentationBinding,
}
impl SelectedPanel {
    pub(in crate::workbench_client) fn capture(
        panel: &ClientPanel,
        presentation: &ClientPresentation,
    ) -> Option<Self> {
        let binding = presentation.binding()?;
        Some(Self {
            panel_id: panel.panel_id().clone(),
            presentation_id: presentation.presentation_id().clone(),
            binding: PresentationBinding {
                worker_id: binding.worker_id().clone(),
                terminal_id: binding.terminal_id().clone(),
            },
        })
    }
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::workbench_client) struct Scope {
    pub(in crate::workbench_client) session: SessionId,
    pub(in crate::workbench_client) revision: WorkbenchRevision,
    pub(in crate::workbench_client) panels: Vec<SelectedPanel>,
}
impl Scope {
    pub(in crate::workbench_client) fn capture(state: &WorkbenchClientState) -> Option<Self> {
        let cache = state.cache();
        let active = state.active()?.key().anchor().tab_id();
        let tab = cache.tabs().iter().find(|tab| tab.tab_id() == active)?;
        if tab.panel_count() > MAXIMUM_PANEL_NODES_PER_CONTEXT {
            return None;
        }
        Some(Self {
            session: cache.session_id().clone(),
            revision: cache.revision(),
            panels: (0..tab.panel_count())
                .filter_map(|i| tab.panel(i))
                .filter_map(|p| SelectedPanel::capture(p, state.selected_presentation(p)))
                .collect(),
        })
    }
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PanelReport {
    pub(crate) report: Option<PanelAgentView>,
    pub(crate) metadata: PanelMetadataEffective,
    pub(crate) tokens: MetadataTokens,
}
#[derive(Debug, Eq, PartialEq)]
pub(in crate::workbench_client) struct Round {
    pub(in crate::workbench_client) scope: Scope,
    pub(in crate::workbench_client) rows: BTreeMap<WorkbenchPanelId, PanelReport>,
}
