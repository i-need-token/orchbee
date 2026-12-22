//! Snapshot-derived relocation identity and navigation preservation decisions.
use crate::{
    cli::{Failure, FailureKind, results},
    invocation::{Resource, TabContext, Target},
};
use orchbee_workbench_protocol::{
    ClientViewSelection, PanelNode, Snapshot, WorkbenchPanelId, WorkbenchTabId,
    WorkbenchTerminalContextId,
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Panel {
    pub(super) terminal_context_id: WorkbenchTerminalContextId,
    pub(super) tab_id: WorkbenchTabId,
    pub(super) panel_id: WorkbenchPanelId,
}
impl Panel {
    pub(super) fn same_tab(&self, other: &Self) -> bool {
        self.terminal_context_id == other.terminal_context_id && self.tab_id == other.tab_id
    }
    pub(super) fn exists(&self, snapshot: &Snapshot) -> bool {
        results::panel_entries(snapshot)
            .into_iter()
            .any(|(panel, context, tab)| {
                panel == &self.panel_id
                    && context.terminal_context_id == self.terminal_context_id
                    && tab.tab_id == self.tab_id
            })
    }
    /// The Panels of its Tab as `snapshot` arranges them, while it still holds the Tab.
    pub(super) fn tab_root<'a>(&self, snapshot: &'a Snapshot) -> Option<&'a PanelNode> {
        snapshot
            .terminal_contexts
            .iter()
            .find(|context| context.terminal_context_id == self.terminal_context_id)?
            .tabs
            .iter()
            .find(|tab| tab.tab_id == self.tab_id)
            .map(|tab| &tab.root)
    }
}
pub(super) fn panel(snapshot: &Snapshot, target: &Target) -> Result<Panel, Failure> {
    let (id, context, tab) = results::resolve_or_fail(
        results::panel_entries(snapshot)
            .into_iter()
            .map(|(id, context, tab)| (id.as_str(), "", (id, context, tab))),
        target,
        Resource::Panel,
    )?;
    Ok(Panel {
        terminal_context_id: context.terminal_context_id.clone(),
        tab_id: tab.tab_id.clone(),
        panel_id: id.clone(),
    })
}
pub(super) fn tab(snapshot: &Snapshot, target: &Target) -> Result<Panel, Failure> {
    let (context, tab) = results::resolve_or_fail(
        snapshot.terminal_contexts.iter().flat_map(|context| {
            context.tabs.iter().enumerate().map(move |(index, tab)| {
                (
                    tab.tab_id.as_str(),
                    tab.display_label(index),
                    (context, tab),
                )
            })
        }),
        target,
        Resource::Tab,
    )?;
    let panel = results::panel_ids_in(&tab.root)
        .first()
        .cloned()
        .cloned()
        .ok_or_else(|| Failure::new(FailureKind::NotFound))?;
    Ok(Panel {
        terminal_context_id: context.terminal_context_id.clone(),
        tab_id: tab.tab_id.clone(),
        panel_id: panel,
    })
}
pub(super) fn context(
    snapshot: &Snapshot,
    target: Option<&TabContext>,
    source: &Panel,
) -> Result<WorkbenchTerminalContextId, Failure> {
    match target {
        None => Ok(source.terminal_context_id.clone()),
        Some(TabContext::Workspace(target)) => results::resolve_or_fail(
            snapshot.navigation.workspaces.iter().map(|workspace| {
                (
                    workspace.workspace_id.as_str(),
                    workspace.label.as_str(),
                    workspace,
                )
            }),
            target,
            Resource::Workspace,
        )
        // The moved Panel's own Area when it sits in that Workspace, as `tab create` keeps the
        // caller's; else the Workspace's first Area.
        .map(|workspace| {
            if workspace.holds_terminal_context(&source.terminal_context_id) {
                source.terminal_context_id.clone()
            } else {
                workspace.terminal_context_id.clone()
            }
        }),
        Some(TabContext::Area(id)) => Ok(id.clone()),
    }
}
fn selected_panel(selection: &ClientViewSelection) -> Option<Panel> {
    Some(Panel {
        terminal_context_id: selection.terminal_context_id.clone(),
        tab_id: selection.tab_id.clone()?,
        panel_id: selection.panel_id.clone()?,
    })
}
/// Only the same empty view can enter a control that refreshes canonical membership.
pub(super) fn unchanged_empty_selection(
    before: Option<&ClientViewSelection>,
    current: Option<&ClientViewSelection>,
) -> bool {
    before == current
        && before.is_none_or(|selection| {
            selection.tab_id.is_none()
                && selection.panel_id.is_none()
                && selection.panel_count == 0
                && !selection.zoomed
        })
}

/// Preserve stable selection identities; topology repair may only leave a vanished selection.
pub(super) fn follows_original(
    before: Option<&ClientViewSelection>,
    current: Option<&ClientViewSelection>,
    snapshot: &Snapshot,
) -> bool {
    let Some(before) = before else {
        return current.is_none();
    };
    if let Some(panel) = selected_panel(before).filter(|panel| panel.exists(snapshot)) {
        return current.is_some_and(|current| {
            selected_panel(current).as_ref() == Some(&panel) && current.zoomed == before.zoomed
        });
    }
    let old_context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| context.terminal_context_id == before.terminal_context_id);
    let Some(current) = current else {
        return old_context.is_some_and(|context| context.tabs.is_empty());
    };
    let valid = selected_panel(current).is_some_and(|panel| panel.exists(snapshot))
        || (current.tab_id.is_none()
            && current.panel_id.is_none()
            && snapshot.terminal_contexts.iter().any(|context| {
                context.terminal_context_id == current.terminal_context_id
                    && context.tabs.is_empty()
            }));
    // A Workspace the move emptied is gone, and each Client chooses which one it shows next.
    valid
        && old_context.is_none_or(|context| {
            current.terminal_context_id == context.terminal_context_id
                && (before
                    .tab_id
                    .as_ref()
                    .is_none_or(|id| !context.tabs.iter().any(|tab| &tab.tab_id == id))
                    || current.tab_id == before.tab_id)
        })
}

#[cfg(test)]
mod tests;
