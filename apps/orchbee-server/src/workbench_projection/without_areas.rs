//! What a Client without `workbench-areas` reads: each Workspace's first Area of Tabs alone,
//! without its layout, and each Panel as its first terminal content. A Panel without a terminal
//! content leaves its split, and a Tab left without a Panel leaves its Terminal Context with any
//! Tab group only it held.

use std::collections::BTreeSet;

use orchbee_workbench_protocol::{PanelContent, PanelNode, Snapshot, TerminalContext};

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
        .for_each(keep_first_terminals);
    projected
}

fn keep_first_terminals(context: &mut TerminalContext) {
    let mut emptied_groups = BTreeSet::new();
    context.tabs.retain_mut(|tab| {
        let kept = first_terminals(&mut tab.root);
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

/// Keeps each Panel's first terminal content alone; `false` when `node` holds none.
fn first_terminals(node: &mut PanelNode) -> bool {
    match node {
        PanelNode::Panel(panel) => {
            let Some(index) = panel
                .contents
                .iter()
                .position(|content| matches!(content, PanelContent::Terminal(_)))
            else {
                return false;
            };
            if panel.contents.len() > 1 {
                let first = panel.contents.swap_remove(index);
                panel.contents = vec![first];
            }
            true
        }
        PanelNode::Split { children, .. } => {
            let survivor = match [
                first_terminals(&mut children[0].node),
                first_terminals(&mut children[1].node),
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
