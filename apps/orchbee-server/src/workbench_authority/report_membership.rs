//! Committed primary and child memberships define logical report resource lifetime.
use orchbee_workbench_protocol::{
    PanelNode, PresentationBinding, Snapshot, TerminalId, TerminalPresentationId, WorkbenchPanelId,
    WorkbenchTerminalContextId, WorkerId,
};
use std::collections::{BTreeMap, BTreeSet};
pub(super) type BindingKey = (WorkerId, TerminalId);
pub(super) fn key(binding: &PresentationBinding) -> BindingKey {
    (binding.worker_id.clone(), binding.terminal_id.clone())
}
#[derive(Default)]
pub(super) struct ReportMembership {
    /// The main bindings of each Panel's terminal contents, in their order; a Panel without a
    /// terminal content has none.
    panels: BTreeMap<WorkbenchPanelId, Vec<Option<PresentationBinding>>>,
    pub(super) presentations: BTreeMap<String, Option<PresentationBinding>>,
    pub(super) owners: BTreeMap<TerminalPresentationId, WorkbenchPanelId>,
    pub(super) live: BTreeSet<BindingKey>,
}
impl ReportMembership {
    pub(super) fn read(snapshot: &Snapshot) -> Self {
        let mut result = Self::default();
        for context in &snapshot.terminal_contexts {
            for tab in &context.tabs {
                result.include(&tab.root);
            }
        }
        result
    }
    /// Every bound terminal, primary or child, under the named Terminal Contexts.
    pub(super) fn context_terminals<'a>(
        snapshot: &Snapshot,
        contexts: impl IntoIterator<Item = &'a WorkbenchTerminalContextId>,
    ) -> BTreeSet<BindingKey> {
        let contexts: BTreeSet<_> = contexts.into_iter().collect();
        let mut result = Self::default();
        for context in snapshot
            .terminal_contexts
            .iter()
            .filter(|context| contexts.contains(&context.terminal_context_id))
        {
            for tab in &context.tabs {
                result.include(&tab.root);
            }
        }
        result.live
    }
    /// The main binding a report or read that names only the Panel `panel_id` addresses: that of
    /// its terminal content bound to `expected`, else of its first terminal content. `None` for a
    /// Panel without a terminal content.
    pub(super) fn panel_binding(
        &self,
        panel_id: &WorkbenchPanelId,
        expected: Option<&PresentationBinding>,
    ) -> Option<&Option<PresentationBinding>> {
        let terminals = self.panels.get(panel_id)?;
        expected
            .and_then(|expected| {
                terminals
                    .iter()
                    .find(|binding| binding.as_ref() == Some(expected))
            })
            .or_else(|| terminals.first())
    }
    fn include(&mut self, node: &PanelNode) {
        match node {
            PanelNode::Panel(panel) => {
                let panel_id = &panel.panel_id;
                let terminals: Vec<_> = panel
                    .terminals()
                    .map(|terminal| terminal.primary_presentation.binding.clone())
                    .collect();
                if !terminals.is_empty() {
                    self.panels.insert(panel_id.clone(), terminals);
                }
                for p in panel.presentations() {
                    self.owners
                        .insert(p.presentation_id.clone(), panel_id.clone());
                    self.presentations
                        .insert(p.presentation_id.as_str().to_owned(), p.binding.clone());
                    if let Some(binding) = &p.binding {
                        self.live.insert(key(binding));
                    }
                }
            }
            PanelNode::Split { children, .. } => {
                for child in children.iter() {
                    self.include(&child.node);
                }
            }
        }
    }
}
