//! What a Client that reads less than all of the projection may not close. One without
//! `workbench-web-pages` or `workbench-processes` reads no content of that kind, and one without
//! `workbench-areas` reads each Workspace's first Area of Tabs alone and only the Panels holding a
//! terminal, so any other Area of Tabs, docked or floating, and a Panel holding anything else are
//! hidden from it. A request of its that would close one of them is refused, and it closes them
//! from a Client that shows them.

use orchbee_workbench_protocol::{
    Snapshot, Tab, WorkbenchRequest, WorkbenchTerminalContextId, Workspace,
};

use super::WorkbenchAuthority;
use super::closing_scope::Closing;
use crate::PublicationReader;

impl WorkbenchAuthority {
    /// Whether `request` is one that can close what a partial reader cannot read, so that only
    /// such requests need [`Self::closes_unread`].
    #[must_use]
    pub fn may_close_unread(request: &WorkbenchRequest) -> bool {
        Closing::of(request).is_some()
    }

    /// Whether `request` would close something a Client that reads the projection as `reader`
    /// does cannot read. Requests that name nothing this projection holds answer `false` and keep
    /// their own refusal.
    #[must_use]
    pub fn closes_unread(&self, request: &WorkbenchRequest, reader: PublicationReader) -> bool {
        let snapshot = self.projection.snapshot();
        Closing::of(request).is_some_and(|closing| match reader {
            PublicationReader::Full => false,
            PublicationReader::WithoutProcesses
            | PublicationReader::WithoutPages
            | PublicationReader::TerminalsAndFiles => !closing
                .contents(snapshot, &|content| !reader.reads_kind(content))
                .is_empty(),
            PublicationReader::WithoutAreas => closing.hides(snapshot),
        })
    }
}

impl Closing<'_> {
    fn hides(&self, snapshot: &Snapshot) -> bool {
        match self {
            Self::Tabs {
                terminal_context_id,
                tab_ids,
            } => tabs_hide(snapshot, terminal_context_id, |tab| {
                tab_ids.contains(&tab.tab_id)
            }),
            Self::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
            } => match reads_context(snapshot, terminal_context_id) {
                None => false,
                Some(false) => true,
                Some(true) => snapshot
                    .terminal_contexts
                    .iter()
                    .filter(|context| &context.terminal_context_id == *terminal_context_id)
                    .flat_map(|context| context.tabs.iter())
                    .filter(|tab| &tab.tab_id == *tab_id)
                    .filter_map(|tab| tab.root.panel(panel_id))
                    .any(|panel| !panel.is_sole_terminal()),
            },
            // Such a Client sends no content command; the authority refuses one on its own.
            Self::Content { .. } => false,
            Self::Workspace(workspace_id) => workspaces_hide(snapshot, |workspace| {
                &workspace.workspace_id == *workspace_id
            }),
            Self::Project(project_id) => workspaces_hide(snapshot, |workspace| {
                workspace.project_id.as_ref() == Some(*project_id)
            }),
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

/// Whether a selected Tab of the context holds a Panel such a Client cannot read, or the context
/// is not its Workspace's first Area of Tabs.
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

/// Whether a selected Workspace has an Area of Tabs beside its first, or a Panel such a Client
/// cannot read.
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
