//! What a Client without `workbench-areas` may not close. Such a Client reads each Workspace's first
//! Area of Tabs alone and each Panel as its first terminal, so a floating Area of Tabs, a file
//! content and any terminal content after a Panel's first are hidden from it; a request of its that
//! would close one of them is refused, and it closes them from a Client that shows them.

use orchbee_workbench_protocol::{
    Snapshot, Tab, TabSetCloseAction, WorkbenchAction, WorkbenchPanelId, WorkbenchRequest,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorktreeAction, Workspace,
    WorkspaceGroupCloseAction, WorktreeIntent,
};

use super::WorkbenchAuthority;

impl WorkbenchAuthority {
    /// Whether `request` would close something a Client without `workbench-areas` cannot read.
    /// Requests that name nothing this projection holds answer `false` and keep their own refusal.
    #[must_use]
    pub fn closes_unread_areas(&self, request: &WorkbenchRequest) -> bool {
        let snapshot = self.projection.snapshot();
        match request {
            WorkbenchRequest::Command(command) => match &command.action {
                WorkbenchAction::TabClose {
                    terminal_context_id,
                    tab_id,
                }
                | WorkbenchAction::TabCloseIfIdle {
                    terminal_context_id,
                    tab_id,
                } => tabs_hide(snapshot, terminal_context_id, |tab| &tab.tab_id == tab_id),
                WorkbenchAction::PanelClose {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id: None,
                }
                | WorkbenchAction::PanelCloseIfIdle {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id: None,
                } => panel_hides(snapshot, terminal_context_id, tab_id, panel_id),
                WorkbenchAction::WorkspaceClose { workspace_id }
                | WorkbenchAction::WorkspaceCloseIfIdle { workspace_id } => {
                    workspaces_hide(snapshot, |workspace| {
                        &workspace.workspace_id == workspace_id
                    })
                }
                _ => false,
            },
            WorkbenchRequest::TabSetClose(request) => match &request.action {
                TabSetCloseAction::Start {
                    terminal_context_id,
                    tab_ids,
                    ..
                } => tabs_hide(snapshot, terminal_context_id, |tab| {
                    tab_ids.contains(&tab.tab_id)
                }),
                TabSetCloseAction::Read { .. } => false,
            },
            WorkbenchRequest::WorkspaceGroupClose(request) => match &request.action {
                WorkspaceGroupCloseAction::Start { project_id, .. } => {
                    workspaces_hide(snapshot, |workspace| {
                        workspace.project_id.as_ref() == Some(project_id)
                    })
                }
                WorkspaceGroupCloseAction::Read { .. }
                | WorkspaceGroupCloseAction::Resume { .. } => false,
            },
            WorkbenchRequest::WorktreeOperation(request) => match &request.action {
                WorkbenchWorktreeAction::Start {
                    intent: WorktreeIntent::Remove { workspace_id, .. },
                    ..
                } => workspaces_hide(snapshot, |workspace| {
                    &workspace.workspace_id == workspace_id
                }),
                _ => false,
            },
            _ => false,
        }
    }
}

/// Whether such a Client reads all of the Terminal Context `terminal_context_id`, which it does
/// only for a Workspace's first Area of Tabs; `None` when no context has that identity.
fn reads_context(
    snapshot: &Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
) -> Option<bool> {
    snapshot
        .terminal_contexts
        .iter()
        .any(|context| &context.terminal_context_id == terminal_context_id)
        .then(|| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .any(|workspace| &workspace.terminal_context_id == terminal_context_id)
        })
}

/// Whether a selected Tab of the context holds a Panel such a Client reads only in part, or the
/// context floats.
fn tabs_hide(
    snapshot: &Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
    selected: impl Fn(&Tab) -> bool,
) -> bool {
    match reads_context(snapshot, terminal_context_id) {
        None => false,
        Some(false) => true,
        Some(true) => snapshot
            .terminal_contexts
            .iter()
            .filter(|context| &context.terminal_context_id == terminal_context_id)
            .flat_map(|context| context.tabs.iter())
            .filter(|tab| selected(tab))
            .any(|tab| {
                tab.root
                    .panels()
                    .into_iter()
                    .any(|panel| !panel.is_sole_terminal())
            }),
    }
}

fn panel_hides(
    snapshot: &Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
    tab_id: &WorkbenchTabId,
    panel_id: &WorkbenchPanelId,
) -> bool {
    match reads_context(snapshot, terminal_context_id) {
        None => false,
        Some(false) => true,
        Some(true) => snapshot
            .terminal_contexts
            .iter()
            .filter(|context| &context.terminal_context_id == terminal_context_id)
            .flat_map(|context| context.tabs.iter())
            .filter(|tab| &tab.tab_id == tab_id)
            .filter_map(|tab| tab.root.panel(panel_id))
            .any(|panel| !panel.is_sole_terminal()),
    }
}

/// Whether a selected Workspace has an Area of Tabs beside its first, or a Panel such a Client
/// reads only in part.
fn workspaces_hide(snapshot: &Snapshot, selected: impl Fn(&Workspace) -> bool) -> bool {
    snapshot
        .navigation
        .workspaces
        .iter()
        .filter(|workspace| selected(workspace))
        .any(|workspace| {
            workspace.terminal_contexts().len() > 1
                || tabs_hide(snapshot, &workspace.terminal_context_id, |_| true)
        })
}

#[cfg(test)]
mod tests;
