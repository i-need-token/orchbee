//! What a request that unloads pages names in the projection: the Tabs, Panel, content, Workspace
//! or Project a close removes, the Workspace whose Areas a layout replacement removes, or the page
//! a move loads as another instance, and the web pages that leaves.

use orchbee_workbench_protocol::{
    Panel, PanelContent, Snapshot, Tab, TabSetCloseAction, WorkbenchAction,
    WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchPanelId, WorkbenchProjectId,
    WorkbenchRequest, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    WorkbenchWorktreeAction, Workspace, WorkspaceGroupCloseAction, WorktreeIntent,
};

use super::{PureWorkbenchAction, WorkbenchAuthority};

impl WorkbenchAuthority {
    /// The pages `request` would unload, in layout order: those of what a close removes, or the
    /// page a move loads as another instance. A request this authority refuses for another
    /// Session or an earlier revision unloads none, nor does one it already took, which only
    /// replays, any other request, or a move its plan refuses or leaves unchanged.
    #[must_use]
    pub fn leaving_pages(&self, request: &WorkbenchRequest) -> Vec<WorkbenchContentId> {
        let snapshot = self.projection.snapshot();
        let runs = match request {
            WorkbenchRequest::Command(command) => {
                command.session_id == snapshot.session_id
                    && command.expected_revision == snapshot.revision
                    && !self.ledger.contains(&command.request_id)
            }
            WorkbenchRequest::TabSetClose(request) => {
                request.session_id == snapshot.session_id
                    && matches!(&request.action, TabSetCloseAction::Start {
                        operation_id,
                        expected_revision,
                        ..
                    } if *expected_revision == snapshot.revision
                        && !self.tab_sets.holds(operation_id))
            }
            WorkbenchRequest::WorkspaceGroupClose(request) => {
                request.session_id == snapshot.session_id
                    && !self.workspace_groups.holds(request.action.operation_id())
            }
            WorkbenchRequest::WorktreeOperation(request) => {
                request.session_id == snapshot.session_id
                    && !self.worktrees.holds(request.action.operation_id())
            }
            _ => false,
        };
        if !runs {
            return Vec::new();
        }
        if let Some(closing) = Closing::of(request) {
            return closing.pages(snapshot);
        }
        let WorkbenchRequest::Command(command) = request else {
            return Vec::new();
        };
        let (WorkbenchAction::WebContentSetMachine { content_id, .. }
        | WorkbenchAction::WebContentSetProfile { content_id, .. }) = &command.action
        else {
            return Vec::new();
        };
        let moves = PureWorkbenchAction::from_action(&command.action)
            .and_then(|action| self.plan(command, action).ok())
            .is_some_and(|plan| {
                matches!(
                    plan.outcome,
                    WorkbenchCommandOutcome::WebContentUpdated { .. }
                )
            });
        if moves {
            vec![content_id.clone()]
        } else {
            Vec::new()
        }
    }
}

/// What a closing request names.
pub(super) enum Closing<'a> {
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
    pub(super) fn of(request: &'a WorkbenchRequest) -> Option<Self> {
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
                | WorkbenchAction::WorkspaceCloseIfIdle { workspace_id, .. }
                // Replacing a layout closes every Area of Tabs of the Workspace.
                | WorkbenchAction::WorkspaceReplaceLayout { workspace_id, .. } => {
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

    /// The web pages of what it closes, in layout order.
    pub(super) fn pages(&self, snapshot: &Snapshot) -> Vec<WorkbenchContentId> {
        self.contents(snapshot, &|content| content.web().is_some())
    }

    /// The contents `selected` picks of what it closes, in layout order; a terminal has no
    /// identity of its own and is never one.
    pub(super) fn contents(
        &self,
        snapshot: &Snapshot,
        selected: &dyn Fn(&PanelContent) -> bool,
    ) -> Vec<WorkbenchContentId> {
        let content = |panel: &Panel| {
            let content_id = match &panel.content {
                PanelContent::Terminal(_) => return None,
                PanelContent::File(file) => &file.content_id,
                PanelContent::Web(web) => &web.content_id,
                PanelContent::Processes(processes) => &processes.content_id,
            };
            selected(&panel.content).then(|| content_id.clone())
        };
        let tabs = |terminal_context_id: &WorkbenchTerminalContextId,
                    selected: &dyn Fn(&Tab) -> bool| {
            snapshot
                .terminal_contexts
                .iter()
                .filter(|context| &context.terminal_context_id == terminal_context_id)
                .flat_map(|context| context.tabs.iter())
                .filter(|tab| selected(tab))
                .flat_map(|tab| tab.root.panels())
                .filter_map(content)
                .collect::<Vec<_>>()
        };
        let workspaces = |selected: &dyn Fn(&Workspace) -> bool| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .filter(|workspace| selected(workspace))
                .flat_map(Workspace::terminal_contexts)
                .flat_map(|terminal_context_id| tabs(terminal_context_id, &|_| true))
                .collect()
        };
        match self {
            Self::Tabs {
                terminal_context_id,
                tab_ids,
            } => tabs(terminal_context_id, &|tab| tab_ids.contains(&tab.tab_id)),
            Self::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
            } => panel(snapshot, terminal_context_id, tab_id, panel_id)
                .and_then(content)
                .into_iter()
                .collect(),
            Self::Content {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
            } => panel(snapshot, terminal_context_id, tab_id, panel_id)
                .filter(|panel| panel.holds_content(content_id.as_str()))
                .and_then(content)
                .into_iter()
                .collect(),
            Self::Workspace(workspace_id) => {
                workspaces(&|workspace| &workspace.workspace_id == *workspace_id)
            }
            Self::Project(project_id) => {
                workspaces(&|workspace| workspace.project_id.as_ref() == Some(*project_id))
            }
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
