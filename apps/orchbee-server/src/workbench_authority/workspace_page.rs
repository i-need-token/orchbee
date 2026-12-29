//! Opens a page a Workspace has one of, that of ports and processes or that of usage: the one it has
//! is shown wherever it sits, as the command asks for it, and without one it opens as a Tab at the
//! end of the Workspace's floating window. Also changes the category a page of ports and processes
//! shows.

use orchbee_workbench_protocol::{
    Panel, PanelContent, PanelNode, ProcessesContent, ProcessesView, Snapshot, UsageContent,
    WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchPanelId, WorkbenchRejectionReason,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

use super::new_tab::NewTabPlace;
use super::{PlanFailure, WorkbenchAuthority, allocate, floating_area, identity};

/// A page a Workspace has one of, as a command asks for it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum WorkspacePage {
    /// Ports and processes, on this category.
    Processes(ProcessesView),
    Usage,
}

impl WorkspacePage {
    /// Whether `content` is this page, on any category.
    const fn is(self, content: &PanelContent) -> bool {
        matches!(
            (self, content),
            (Self::Processes(_), PanelContent::Processes(_))
                | (Self::Usage, PanelContent::Usage(_))
        )
    }

    fn content(self, content_id: WorkbenchContentId) -> PanelContent {
        match self {
            Self::Processes(view) => PanelContent::Processes(ProcessesContent { content_id, view }),
            Self::Usage => PanelContent::Usage(UsageContent { content_id }),
        }
    }

    /// Shows the page `content_id` of `candidate` as asked for; `false` when it already is.
    fn show(
        self,
        candidate: &mut Snapshot,
        content_id: &WorkbenchContentId,
    ) -> Result<bool, PlanFailure> {
        match self {
            Self::Processes(view) => update_processes(candidate, content_id, view),
            Self::Usage => Ok(false),
        }
    }
}

pub(super) enum PageOpenPlan {
    /// The candidate holds the page here, as asked for: a new one, the Workspace's own changed to
    /// it, or its own as it stood.
    Shown { place: PagePlace, how: Shown },
    /// An open Close covers the floating window.
    Busy,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Shown {
    Opened,
    Changed,
    Unchanged,
}

/// Where a page sits.
pub(super) struct PagePlace {
    page: WorkspacePage,
    content_id: WorkbenchContentId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
}

impl PagePlace {
    pub(super) fn opened(self, revision: WorkbenchRevision, how: Shown) -> WorkbenchCommandOutcome {
        let Self {
            page,
            content_id,
            terminal_context_id,
            tab_id,
            panel_id,
        } = self;
        let existing = how != Shown::Opened;
        match page {
            WorkspacePage::Processes(_) => WorkbenchCommandOutcome::ProcessesContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                existing,
            },
            WorkspacePage::Usage => WorkbenchCommandOutcome::UsageContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                existing,
            },
        }
    }
}

impl WorkbenchAuthority {
    /// Plans the open of `page` in a Workspace into `candidate`, advancing `last_identity` past the
    /// identities it mints. Typed refusals come before `Busy`.
    pub(super) fn plan_page_open(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        workspace_id: &WorkbenchWorkspaceId,
        page: WorkspacePage,
        raised: bool,
    ) -> Result<PageOpenPlan, PlanFailure> {
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| &workspace.workspace_id == workspace_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::WorkspaceUnavailable,
            ))?;
        if let Some(place) = held(snapshot, &workspace.terminal_contexts(), page) {
            let how = if page.show(candidate, &place.content_id)? {
                Shown::Changed
            } else {
                Shown::Unchanged
            };
            return Ok(PageOpenPlan::Shown { place, how });
        }
        let window = floating_area::held(workspace);
        if self.open_close_fences_context(window.unwrap_or(&workspace.terminal_context_id)) {
            return Ok(PageOpenPlan::Busy);
        }
        // The content takes the top identity, its Panel and Tab the two below, and a floating
        // window that opens mints its own below those.
        let count = match window {
            Some(_) => 3,
            None => floating_area::identity_count(workspace)? + 2,
        };
        let top = allocate(*last_identity, count)?;
        let content_id = parse(WorkbenchContentId::parse, top)?;
        let panel_id = parse(WorkbenchPanelId::parse, top - 1)?;
        let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
        let terminal_context_id = match window {
            Some(window) => window.clone(),
            None => {
                floating_area::open(candidate, &workspace.terminal_context_id, top - 2, raised)?
            }
        };
        let context = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| context.terminal_context_id == terminal_context_id)
            .ok_or(PlanFailure::Internal)?;
        let root = PanelNode::Panel(Panel {
            content: page.content(content_id.clone()),
            panel_id: panel_id.clone(),
        });
        NewTabPlace::default().open(context, tab_id.clone(), None, root)?;
        *last_identity = top;
        Ok(PageOpenPlan::Shown {
            place: PagePlace {
                page,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
            },
            how: Shown::Opened,
        })
    }
}

/// Shows `view` in the page of ports and processes `content_id` of `candidate`; `false` when it
/// already does. An identity no such page holds is `content-unavailable`.
pub(super) fn update_processes(
    candidate: &mut Snapshot,
    content_id: &WorkbenchContentId,
    view: ProcessesView,
) -> Result<bool, PlanFailure> {
    let content = candidate
        .terminal_contexts
        .iter_mut()
        .flat_map(|context| &mut context.tabs)
        .find_map(|tab| {
            let panel_id = tab
                .root
                .panels()
                .into_iter()
                .find(|panel| {
                    panel
                        .content
                        .processes()
                        .is_some_and(|processes| &processes.content_id == content_id)
                })?
                .panel_id
                .clone();
            if let PanelContent::Processes(processes) = &mut tab.root.panel_mut(&panel_id)?.content
            {
                Some(processes)
            } else {
                None
            }
        })
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::ContentUnavailable,
        ))?;
    let changed = content.view != view;
    content.view = view;
    Ok(changed)
}

/// The first `page` the Areas of Tabs `areas` hold, in their order.
fn held(
    snapshot: &Snapshot,
    areas: &[&WorkbenchTerminalContextId],
    page: WorkspacePage,
) -> Option<PagePlace> {
    areas
        .iter()
        .filter_map(|area| {
            snapshot
                .terminal_contexts
                .iter()
                .find(|context| &context.terminal_context_id == *area)
        })
        .find_map(|context| {
            context.tabs.iter().find_map(|tab| {
                tab.root
                    .panels()
                    .into_iter()
                    .filter(|panel| page.is(&panel.content))
                    .find_map(|panel| {
                        Some(PagePlace {
                            page,
                            content_id: panel.content.content_id()?.clone(),
                            terminal_context_id: context.terminal_context_id.clone(),
                            tab_id: tab.tab_id.clone(),
                            panel_id: panel.panel_id.clone(),
                        })
                    })
            })
        })
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}
