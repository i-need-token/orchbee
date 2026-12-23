//! Opens the page of ports and processes of a Workspace: the one it has is shown wherever it sits,
//! on the category asked for, and without one it opens as a Tab at the end of the Workspace's
//! floating window. Also changes the category one shows.

use orchbee_workbench_protocol::{
    Panel, PanelContent, PanelNode, ProcessesContent, ProcessesView, Snapshot,
    WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchPanelId, WorkbenchRejectionReason,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

use super::new_tab::NewTabPlace;
use super::{PlanFailure, WorkbenchAuthority, allocate, floating_area, identity};

pub(super) enum ProcessesOpenPlan {
    /// The candidate holds the page here, on the category asked for: a new one, the Workspace's
    /// own changed to it, or its own as it stood.
    Shown { place: ProcessesPlace, how: Shown },
    /// An open Close covers the floating window.
    Busy,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Shown {
    Opened,
    Changed,
    Unchanged,
}

/// Where a page of ports and processes sits.
pub(super) struct ProcessesPlace {
    content_id: WorkbenchContentId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
}

impl ProcessesPlace {
    pub(super) fn opened(self, revision: WorkbenchRevision, how: Shown) -> WorkbenchCommandOutcome {
        WorkbenchCommandOutcome::ProcessesContentOpened {
            revision,
            content_id: self.content_id,
            terminal_context_id: self.terminal_context_id,
            tab_id: self.tab_id,
            panel_id: self.panel_id,
            existing: how != Shown::Opened,
        }
    }
}

impl WorkbenchAuthority {
    /// Plans `content.processes.open` into `candidate`, advancing `last_identity` past the
    /// identities it mints. Typed refusals come before `Busy`.
    pub(super) fn plan_processes_open(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        workspace_id: &WorkbenchWorkspaceId,
        view: ProcessesView,
        raised: bool,
    ) -> Result<ProcessesOpenPlan, PlanFailure> {
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| &workspace.workspace_id == workspace_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::WorkspaceUnavailable,
            ))?;
        if let Some(place) = held(snapshot, &workspace.terminal_contexts()) {
            let how = if update(candidate, &place.content_id, view)? {
                Shown::Changed
            } else {
                Shown::Unchanged
            };
            return Ok(ProcessesOpenPlan::Shown { place, how });
        }
        let window = floating_area::held(workspace);
        if self.open_close_fences_context(window.unwrap_or(&workspace.terminal_context_id)) {
            return Ok(ProcessesOpenPlan::Busy);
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
            content: PanelContent::Processes(ProcessesContent {
                content_id: content_id.clone(),
                view,
            }),
            panel_id: panel_id.clone(),
        });
        NewTabPlace::default().open(context, tab_id.clone(), None, root)?;
        *last_identity = top;
        Ok(ProcessesOpenPlan::Shown {
            place: ProcessesPlace {
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
            },
            how: Shown::Opened,
        })
    }
}

/// Shows `view` in the page `content_id` of `candidate`; `false` when it already does. An identity
/// no such page holds is `content-unavailable`.
pub(super) fn update(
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
            match &mut tab.root.panel_mut(&panel_id)?.content {
                PanelContent::Processes(processes) => Some(processes),
                PanelContent::Terminal(_) | PanelContent::File(_) | PanelContent::Web(_) => None,
            }
        })
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::ContentUnavailable,
        ))?;
    let changed = content.view != view;
    content.view = view;
    Ok(changed)
}

/// The first page the Areas of Tabs `areas` hold, in their order.
fn held(snapshot: &Snapshot, areas: &[&WorkbenchTerminalContextId]) -> Option<ProcessesPlace> {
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
                tab.root.panels().into_iter().find_map(|panel| {
                    Some(ProcessesPlace {
                        content_id: panel.content.processes()?.content_id.clone(),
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
