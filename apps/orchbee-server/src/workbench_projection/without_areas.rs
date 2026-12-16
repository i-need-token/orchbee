//! What a Client without `workbench-areas` reads: each Workspace's first Area of Tabs alone,
//! without its layout, and only the Panels holding a terminal. A Panel holding a file leaves its
//! split, and a Tab left without a Panel leaves its Terminal Context with any Tab group only it
//! held.

use std::collections::BTreeSet;

use orchbee_workbench_protocol::{PanelNode, Snapshot, TerminalContext};

/// Whether `snapshot` holds anything such a Client cannot read. Without any, it reads `snapshot`
/// as it stands.
pub(crate) fn holds_areas(snapshot: &Snapshot) -> bool {
    snapshot
        .navigation
        .workspaces
        .iter()
        .any(|workspace| workspace.layout.is_some())
        || snapshot.terminal_contexts.iter().any(|context| {
            context.tabs.iter().any(|tab| {
                tab.root
                    .panels()
                    .into_iter()
                    .any(|panel| !panel.is_sole_terminal())
            })
        })
}

/// `snapshot` as such a Client reads it.
pub(crate) fn project(snapshot: &Snapshot) -> Snapshot {
    let mut projected = snapshot.clone();
    let first: BTreeSet<_> = projected
        .navigation
        .workspaces
        .iter_mut()
        .map(|workspace| {
            workspace.layout = None;
            workspace.terminal_context_id.clone()
        })
        .collect();
    projected
        .terminal_contexts
        .retain(|context| first.contains(&context.terminal_context_id));
    projected
        .terminal_contexts
        .iter_mut()
        .for_each(keep_terminals);
    projected
}

fn keep_terminals(context: &mut TerminalContext) {
    let mut emptied_groups = BTreeSet::new();
    context.tabs.retain_mut(|tab| {
        let kept = terminals(&mut tab.root);
        if !kept && let Some(group_id) = &tab.group_id {
            emptied_groups.insert(group_id.clone());
        }
        kept
    });
    let tabs = &context.tabs;
    context.groups.retain(|group| {
        !emptied_groups.contains(&group.group_id)
            || tabs
                .iter()
                .any(|tab| tab.group_id.as_ref() == Some(&group.group_id))
    });
}

/// Keeps the Panels holding a terminal; `false` when `node` holds none.
fn terminals(node: &mut PanelNode) -> bool {
    match node {
        PanelNode::Panel(panel) => panel.is_sole_terminal(),
        PanelNode::Split { children, .. } => {
            let survivor = match [
                terminals(&mut children[0].node),
                terminals(&mut children[1].node),
            ] {
                [true, true] => return true,
                [false, false] => return false,
                [true, false] => 0,
                [false, true] => 1,
            };
            *node = children[survivor].node.clone();
            true
        }
    }
}
