//! The removals a Client's unsaved changes refuse. A Client lists, with its view, the file contents
//! whose text it holds unsaved changes for; until a view of its leaves one out, no request removes
//! that content, whoever sends it. A close of the content, of its Panel, Tab or Workspace, a Tab set
//! or Workspace group close and a Worktree removal each refuse before any effect: a command as
//! `content-unsaved`, an operation with its own failure vocabulary as its busy answer. Moves and file
//! updates keep the content, so they go ahead.

use orchbee_workbench_protocol::{
    Panel, PanelContent, Tab, WorkbenchContentId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

use super::WorkbenchAuthority;

impl WorkbenchAuthority {
    /// The holder the Client view registry fills with each Client's unsaved file contents.
    #[must_use]
    pub fn unsaved_edits(&self) -> crate::UnsavedEdits {
        self.unsaved.clone()
    }

    /// Whether some Client holds unsaved changes for file content `content_id`.
    pub(super) fn holds_unsaved(&self, content_id: &WorkbenchContentId) -> bool {
        self.unsaved.holds_any([content_id])
    }

    /// Whether some Client holds unsaved changes for a file content of `panels`.
    pub(super) fn panels_hold_unsaved<'a>(
        &self,
        panels: impl IntoIterator<Item = &'a Panel>,
    ) -> bool {
        self.unsaved.holds_any(
            panels
                .into_iter()
                .flat_map(|panel| panel.contents.iter())
                .filter_map(|content| match content {
                    PanelContent::File(file) => Some(&file.content_id),
                    PanelContent::Terminal(_) => None,
                }),
        )
    }

    /// Whether some Client holds unsaved changes for a file content of a Tab that `selected` picks
    /// in Terminal Context `terminal_context_id`.
    pub(super) fn tabs_hold_unsaved(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
        selected: impl Fn(&Tab) -> bool,
    ) -> bool {
        self.panels_hold_unsaved(
            self.snapshot()
                .terminal_contexts
                .iter()
                .filter(|context| &context.terminal_context_id == terminal_context_id)
                .flat_map(|context| context.tabs.iter())
                .filter(|tab| selected(tab))
                .flat_map(|tab| tab.root.panels()),
        )
    }

    /// Whether some Client holds unsaved changes for a file content of any Area of Tabs of
    /// Workspace `workspace_id`.
    pub(super) fn workspace_holds_unsaved(&self, workspace_id: &WorkbenchWorkspaceId) -> bool {
        self.snapshot()
            .navigation
            .workspace(workspace_id)
            .is_some_and(|workspace| {
                workspace
                    .terminal_contexts()
                    .into_iter()
                    .any(|context| self.tabs_hold_unsaved(context, |_| true))
            })
    }
}
