//! What a Client that reads less than all of the projection may not close. One without
//! `workbench-web-pages` reads no web page, and one without `workbench-areas` reads each Workspace's
//! first Area of Tabs alone and only the Panels holding a terminal, so any other Area of Tabs,
//! docked or floating, and a Panel holding a file or a page are hidden from it. A request of its
//! that would close one of them is refused, and it closes them from a Client that shows them.

use orchbee_workbench_protocol::{
    Panel, Snapshot, Tab, TabSetCloseAction, WorkbenchAction, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchProjectId, WorkbenchRequest, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, WorkbenchWorktreeAction, Workspace, WorkspaceGroupCloseAction,
    WorktreeIntent,
};

use super::WorkbenchAuthority;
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
            PublicationReader::WithoutPages => closing.holds_pages(snapshot),
            PublicationReader::WithoutAreas => closing.hides(snapshot),
        })
    }
}

/// What a closing request names.
enum Closing<'a> {
    Tabs {
        terminal_context_id: &'a WorkbenchTerminalContextId,
        tab_ids: &'a [WorkbenchTabId],
    },
    Panel {
        terminal_context_id: &'a WorkbenchTerminalContextId,
        tab_id: &'a WorkbenchTabId,
        panel_id: &'a WorkbenchPanelId,
    },
    /// One content of a Panel, which a Client without `workbench-areas` never names.
    Content {
        terminal_context_id: &'a WorkbenchTerminalContextId,
        tab_id: &'a WorkbenchTabId,
        panel_id: &'a WorkbenchPanelId,
        content_id: &'a WorkbenchContentId,
    },
    Workspace(&'a WorkbenchWorkspaceId),
    Project(&'a WorkbenchProjectId),
}

impl<'a> Closing<'a> {
    fn of(request: &'a WorkbenchRequest) -> Option<Self> {
        match request {
            WorkbenchRequest::Command(command) => match &command.action {
                WorkbenchAction::TabClose {
                    terminal_context_id,
                    tab_id,
                    ..
                }
                | WorkbenchAction::TabCloseIfIdle {
                    terminal_context_id,
                    tab_id,
                    ..
                } => Some(Self::Tabs {
                    terminal_context_id,
                    tab_ids: std::slice::from_ref(tab_id),
                }),
                // A child close takes one child terminal, which such a Client reads.
                WorkbenchAction::PanelClose {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id: None,
                    ..
                }
                | WorkbenchAction::PanelCloseIfIdle {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id: None,
                    ..
                } => Some(Self::Panel {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                }),
                WorkbenchAction::ContentClose {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    content_id,
                    ..
                }
                | WorkbenchAction::ContentCloseIfIdle {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    content_id,
                } => Some(Self::Content {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    content_id,
                }),
                WorkbenchAction::WorkspaceClose { workspace_id, .. }
                | WorkbenchAction::WorkspaceCloseIfIdle { workspace_id, .. } => {
                    Some(Self::Workspace(workspace_id))
                }
                _ => None,
            },
            WorkbenchRequest::TabSetClose(request) => match &request.action {
                TabSetCloseAction::Start {
                    terminal_context_id,
                    tab_ids,
                    ..
                } => Some(Self::Tabs {
                    terminal_context_id,
                    tab_ids,
                }),
                TabSetCloseAction::Read { .. } => None,
            },
            WorkbenchRequest::WorkspaceGroupClose(request) => match &request.action {
                WorkspaceGroupCloseAction::Start { project_id, .. } => {
                    Some(Self::Project(project_id))
                }
                WorkspaceGroupCloseAction::Read { .. }
                | WorkspaceGroupCloseAction::Resume { .. } => None,
            },
            WorkbenchRequest::WorktreeOperation(request) => match &request.action {
                WorkbenchWorktreeAction::Start {
                    intent: WorktreeIntent::Remove { workspace_id, .. },
                    ..
                } => Some(Self::Workspace(workspace_id)),
                _ => None,
            },
            _ => None,
        }
    }

    /// Whether what it closes holds a web page.
    fn holds_pages(&self, snapshot: &Snapshot) -> bool {
        let holds = |panel: &Panel| panel.content.web().is_some();
        let tabs_hold = |terminal_context_id: &WorkbenchTerminalContextId,
                         selected: &dyn Fn(&Tab) -> bool| {
            snapshot
                .terminal_contexts
                .iter()
                .filter(|context| &context.terminal_context_id == terminal_context_id)
                .flat_map(|context| context.tabs.iter())
                .filter(|tab| selected(tab))
                .any(|tab| tab.root.panels().into_iter().any(holds))
        };
        let workspaces_hold = |selected: &dyn Fn(&Workspace) -> bool| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .filter(|workspace| selected(workspace))
                .flat_map(Workspace::terminal_contexts)
                .any(|terminal_context_id| tabs_hold(terminal_context_id, &|_| true))
        };
        match self {
            Self::Tabs {
                terminal_context_id,
                tab_ids,
            } => tabs_hold(terminal_context_id, &|tab| tab_ids.contains(&tab.tab_id)),
            Self::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
            } => panel(snapshot, terminal_context_id, tab_id, panel_id).is_some_and(holds),
            Self::Content {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
            } => panel(snapshot, terminal_context_id, tab_id, panel_id).is_some_and(|panel| {
                panel.content.web().is_some() && panel.holds_content(content_id.as_str())
            }),
            Self::Workspace(workspace_id) => {
                workspaces_hold(&|workspace| &workspace.workspace_id == *workspace_id)
            }
            Self::Project(project_id) => {
                workspaces_hold(&|workspace| workspace.project_id.as_ref() == Some(*project_id))
            }
        }
    }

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

/// The Panel `panel_id` of the Tab `tab_id` of the Terminal Context `terminal_context_id`.
fn panel<'a>(
    snapshot: &'a Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
    tab_id: &WorkbenchTabId,
    panel_id: &WorkbenchPanelId,
) -> Option<&'a Panel> {
    snapshot
        .terminal_contexts
        .iter()
        .filter(|context| &context.terminal_context_id == terminal_context_id)
        .flat_map(|context| context.tabs.iter())
        .filter(|tab| &tab.tab_id == tab_id)
        .find_map(|tab| tab.root.panel(panel_id))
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
