//! Takes contents out of Panels and closes the containers they leave empty: a Panel closes with
//! its content, collapsing its parent split, and then its emptied Tab, with a group only it held.
//! An emptied floating Area goes when the candidate settles.

use orchbee_workbench_protocol::{
    Panel, PanelContent, PanelNode, Snapshot, Tab, TerminalContext, WorkbenchPanelId,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

use super::PlanFailure;

/// Removes the Workspace holding the Area of Tabs `source` once a move to `target`, outside it,
/// leaves none of its Areas of Tabs with a Tab; a floating Area holding a Tab keeps it, and an
/// emptied floating Area goes when the candidate settles. Returns the removed Workspace.
pub(super) fn close_emptied_workspace(
    candidate: &mut Snapshot,
    source: &WorkbenchTerminalContextId,
    target: &WorkbenchTerminalContextId,
) -> Result<Option<WorkbenchWorkspaceId>, PlanFailure> {
    let index = candidate
        .navigation
        .workspaces
        .iter()
        .position(|workspace| workspace.holds_terminal_context(source))
        .ok_or(PlanFailure::Internal)?;
    let workspace = &candidate.navigation.workspaces[index];
    let emptied = !workspace.holds_terminal_context(target)
        && workspace.terminal_contexts().into_iter().all(|identity| {
            candidate
                .terminal_contexts
                .iter()
                .find(|context| &context.terminal_context_id == identity)
                .is_none_or(|context| context.tabs.is_empty())
        });
    if !emptied {
        return Ok(None);
    }
    let removed = candidate.navigation.workspaces.remove(index);
    candidate
        .navigation
        .workspace_order
        .retain(|id| id != &removed.workspace_id);
    let contexts = removed.terminal_contexts();
    candidate
        .terminal_contexts
        .retain(|context| !contexts.contains(&&context.terminal_context_id));
    Ok(Some(removed.workspace_id))
}

/// Takes the content `identity` names out of the leaf Panel `panel_id` of the Tab `tab_id`,
/// closing the Panel and then its Tab when it was the Tab's only Panel; `None` when nothing
/// matches.
pub(super) fn take_content(
    context: &mut TerminalContext,
    tab_id: &WorkbenchTabId,
    panel_id: &WorkbenchPanelId,
    identity: &str,
) -> Option<PanelContent> {
    let tab_index = context.tabs.iter().position(|tab| &tab.tab_id == tab_id)?;
    let panel = context.tabs[tab_index].root.panel(panel_id)?;
    if !panel.holds_content(identity) {
        return None;
    }
    let content = panel.content.clone();
    close_panel(context, tab_index, panel_id).then_some(content)
}

/// Closes the leaf Panel `panel_id` of the Tab at `tab_index`: its parent split collapses into the
/// sibling, and a Panel that is the whole Tab closes the Tab.
pub(super) fn close_panel(
    context: &mut TerminalContext,
    tab_index: usize,
    panel_id: &WorkbenchPanelId,
) -> bool {
    let Some(tab) = context.tabs.get_mut(tab_index) else {
        return false;
    };
    if matches!(&tab.root, PanelNode::Panel(panel) if &panel.panel_id == panel_id) {
        remove_tab(context, tab_index);
        return true;
    }
    remove_leaf_panel(&mut tab.root, panel_id)
}

/// Removes the Tab at `index` with the group only it held. Other groups, empty ones another Client
/// made included, stay.
pub(super) fn remove_tab(context: &mut TerminalContext, index: usize) -> Tab {
    let removed = context.tabs.remove(index);
    context.groups.retain(|group| {
        removed.group_id.as_ref() != Some(&group.group_id)
            || context
                .tabs
                .iter()
                .any(|tab| tab.group_id.as_ref() == Some(&group.group_id))
    });
    removed
}

/// Removes the leaf Panel `panel_id` by replacing its parent split with the sibling subtree. The
/// caller handles a leaf that is the Tab's root.
pub(super) fn remove_leaf_panel(node: &mut PanelNode, panel_id: &WorkbenchPanelId) -> bool {
    let PanelNode::Split { children, .. } = node else {
        return false;
    };
    for index in 0..2 {
        let is_target = matches!(
            &children[index].node,
            PanelNode::Panel(Panel { panel_id: identity, .. }) if identity == panel_id
        );
        if is_target {
            *node = children[1 - index].node.clone();
            return true;
        }
        if remove_leaf_panel(&mut children[index].node, panel_id) {
            return true;
        }
    }
    false
}
