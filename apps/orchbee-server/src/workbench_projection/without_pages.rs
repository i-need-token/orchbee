//! What a Client that reads `workbench-areas` but not `workbench-web-pages` reads: the Session
//! without its web pages and browser profiles. A Panel holding a page leaves its split, a Tab left
//! without a Panel leaves its Area of Tabs with any Tab group only it held, and an Area of Tabs left
//! without a Tab leaves its Workspace's layout as an emptied one does.

use std::collections::BTreeSet;

use orchbee_workbench_protocol::{PanelNode, Snapshot, TerminalContext, WebContent};

/// Whether `snapshot` holds anything such a Client cannot read. Without any, it reads `snapshot`
/// as it stands.
pub(crate) fn holds_pages(snapshot: &Snapshot) -> bool {
    !snapshot.navigation.browser_profiles.is_empty()
        || snapshot.terminal_contexts.iter().any(|context| {
            context.tabs.iter().any(|tab| {
                tab.root
                    .panels()
                    .into_iter()
                    .any(|panel| panel.content.web().is_some())
            })
        })
}

/// `snapshot` as such a Client reads it.
pub(crate) fn project(snapshot: &Snapshot) -> Snapshot {
    let mut projected = snapshot.clone();
    projected.navigation.browser_profiles.clear();
    drop_pages(&mut projected, |_| true);
    projected
}

/// Drops each Panel holding a web page `dropped` selects from `snapshot`, then what that leaves
/// empty: Tabs with the Tab groups only they held, and Areas of Tabs, which leave their
/// Workspace's layout as emptied ones do.
pub(crate) fn drop_pages(snapshot: &mut Snapshot, dropped: impl Fn(&WebContent) -> bool) {
    let mut emptied = false;
    for context in &mut snapshot.terminal_contexts {
        emptied |= drop_context_pages(context, &dropped);
    }
    if emptied {
        super::settle_areas(snapshot);
    }
}

/// Whether a Tab of `context` lost its last Panel.
fn drop_context_pages(
    context: &mut TerminalContext,
    dropped: &impl Fn(&WebContent) -> bool,
) -> bool {
    let mut emptied_groups = BTreeSet::new();
    let before = context.tabs.len();
    context.tabs.retain_mut(|tab| {
        let kept = keep_panels(&mut tab.root, dropped);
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
    context.tabs.len() != before
}

/// Drops every Panel under `node` that holds a selected page; `false` when `node` holds nothing
/// else.
fn keep_panels(node: &mut PanelNode, dropped: &impl Fn(&WebContent) -> bool) -> bool {
    match node {
        PanelNode::Panel(panel) => panel.content.web().is_none_or(|web| !dropped(web)),
        PanelNode::Split { children, .. } => {
            let survivor = match [
                keep_panels(&mut children[0].node, dropped),
                keep_panels(&mut children[1].node, dropped),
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
