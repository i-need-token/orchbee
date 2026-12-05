//! What a pane graphics read covers and returns: the active tab's captured sources and the canvases
//! read for them.

use crate::pane_canvas::{Canvas, Lane, Source};
use crate::workbench_projection::{ClientPanel, ClientPresentation};
use crate::workbench_state::WorkbenchClientState;
use orchbee_workbench_protocol::{
    PaneGraphicsTarget, PresentationBinding, SessionId, WorkbenchPanelId, WorkbenchRevision,
};
use std::collections::BTreeMap;

pub(in crate::workbench_client) const BATCH: usize = 64;
/// Capturing a source reads Client projection types, so it lives with the read, not in
/// `pane_canvas`.
impl Source {
    pub(in crate::workbench_client) fn capture(
        panel: &ClientPanel,
        presentation: &ClientPresentation,
    ) -> Self {
        Self {
            target: PaneGraphicsTarget {
                panel_id: panel.panel_id().clone(),
                presentation_id: Some(presentation.presentation_id().clone()),
            },
            binding: presentation.binding().map(|b| PresentationBinding {
                worker_id: b.worker_id().clone(),
                terminal_id: b.terminal_id().clone(),
            }),
            lane: Lane::Session,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::workbench_client) struct Scope {
    pub(in crate::workbench_client) session: SessionId,
    pub(in crate::workbench_client) revision: WorkbenchRevision,
    pub(in crate::workbench_client) sources: Vec<Source>,
}
impl Scope {
    pub(in crate::workbench_client) fn matches(&self, state: &WorkbenchClientState) -> bool {
        let cache = state.cache();
        if &self.session != cache.session_id() {
            return false;
        }
        let Some(active) = state.active() else {
            return self.sources.is_empty();
        };
        let Some(tab) = cache
            .tabs()
            .iter()
            .find(|tab| tab.tab_id() == active.key().anchor().tab_id())
        else {
            return false;
        };
        self.sources.iter().all(|source| {
            (0..tab.panel_count())
                .filter_map(|i| tab.panel(i))
                .find(|p| p.panel_id() == &source.target.panel_id)
                .is_some_and(|p| Source::capture(p, state.selected_presentation(p)) == *source)
        })
    }
}
pub(in crate::workbench_client) struct Job {
    pub(in crate::workbench_client) scope: Scope,
    pub(in crate::workbench_client) previous: BTreeMap<WorkbenchPanelId, Canvas>,
}
pub(in crate::workbench_client) struct Round {
    pub(in crate::workbench_client) scope: Scope,
    pub(in crate::workbench_client) rows: BTreeMap<WorkbenchPanelId, Canvas>,
}
