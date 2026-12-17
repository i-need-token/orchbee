//! Joins the Tabs of an Area of Tabs to another Area of Tabs of its Workspace.

use super::{PlanFailure, WorkbenchRejectionReason as Reason};
use orchbee_workbench_protocol::{
    MAXIMUM_PANEL_NODES_PER_CONTEXT, MAXIMUM_TAB_GROUPS_PER_CONTEXT, MAXIMUM_TABS_PER_CONTEXT,
    Snapshot, WorkbenchTerminalContextId,
};

/// Moves every Tab of the Area of Tabs `source`, in order and with its groups, to the end of the
/// Area of Tabs `target` of the same Workspace, its pinned Tabs joining the end of the pinned ones
/// there. The emptied source goes when the candidate settles. The Workspace's last docked Area of
/// Tabs never joins a floating one: that is `last-docked-area`.
pub(super) fn merge(
    candidate: &mut Snapshot,
    source: &WorkbenchTerminalContextId,
    target: &WorkbenchTerminalContextId,
) -> Result<(), PlanFailure> {
    let workspace = candidate
        .navigation
        .context_workspace(source)
        .ok_or(PlanFailure::Rejected(Reason::TerminalContextUnavailable))?;
    if candidate.navigation.context_workspace(target).is_none() {
        return Err(PlanFailure::Rejected(Reason::TerminalContextUnavailable));
    }
    if source == target || !workspace.holds_terminal_context(target) {
        return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
    }
    if workspace.floats(target)
        && !workspace.floats(source)
        && workspace
            .layout
            .as_ref()
            .is_none_or(|layout| layout.docked_terminal_contexts().len() == 1)
    {
        return Err(PlanFailure::Rejected(Reason::LastDockedArea));
    }
    join_tabs(candidate, source, target)
}

/// Moves every Tab of the Area of Tabs `source` to `target`, as [`merge`] does, leaving it empty; an
/// Area that would hold more than it can is `resource-limit`.
pub(super) fn join_tabs(
    candidate: &mut Snapshot,
    source: &WorkbenchTerminalContextId,
    target: &WorkbenchTerminalContextId,
) -> Result<(), PlanFailure> {
    let source_context = candidate
        .terminal_contexts
        .iter_mut()
        .find(|context| &context.terminal_context_id == source)
        .ok_or(PlanFailure::Internal)?;
    let tabs = std::mem::take(&mut source_context.tabs);
    let groups = std::mem::take(&mut source_context.groups);
    let target_context = candidate
        .terminal_contexts
        .iter_mut()
        .find(|context| &context.terminal_context_id == target)
        .ok_or(PlanFailure::Internal)?;
    let nodes = target_context
        .tabs
        .iter()
        .chain(&tabs)
        .map(|tab| tab.root.node_count())
        .sum::<usize>();
    if target_context.tabs.len() + tabs.len() > MAXIMUM_TABS_PER_CONTEXT
        || target_context.groups.len() + groups.len() > MAXIMUM_TAB_GROUPS_PER_CONTEXT
        || nodes > MAXIMUM_PANEL_NODES_PER_CONTEXT
    {
        return Err(PlanFailure::Rejected(Reason::ResourceLimit));
    }
    let (pinned, unpinned): (Vec<_>, Vec<_>) = tabs.into_iter().partition(|tab| tab.pinned);
    let boundary = target_context
        .tabs
        .iter()
        .take_while(|tab| tab.pinned)
        .count();
    target_context.tabs.splice(boundary..boundary, pinned);
    target_context.tabs.extend(unpinned);
    target_context.groups.extend(groups);
    Ok(())
}
