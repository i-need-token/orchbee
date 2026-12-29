//! What a Client that reads `workbench-areas` but not every kind of content reads: the Session
//! without the contents it cannot read, and without browser profiles when those include web pages.
//! A Panel holding one leaves its split, a Tab left without a Panel leaves its Area of Tabs with
//! any Tab group only it held, and an Area of Tabs left without a Tab leaves its Workspace's layout
//! as an emptied one does.

use std::collections::BTreeSet;

use orchbee_workbench_protocol::{PanelContent, PanelNode, Snapshot, TerminalContext};

use crate::publication_reader::{ContentKinds, PublicationReader};

/// The kinds of content `snapshot` holds. A reader that knows them all reads it as it stands.
pub(crate) fn kinds(snapshot: &Snapshot) -> ContentKinds {
    let profiles = if snapshot.navigation.browser_profiles.is_empty() {
        ContentKinds::NONE
    } else {
        ContentKinds::WEB_PAGES
    };
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .fold(profiles, |kinds, panel| {
            kinds.with(ContentKinds::of(&panel.content))
        })
}

/// `snapshot` without the contents `reader` cannot read.
pub(crate) fn project(snapshot: &Snapshot, reader: PublicationReader) -> Snapshot {
    let mut projected = snapshot.clone();
    if !reader.reads_web_pages() {
        projected.navigation.browser_profiles.clear();
    }
    drop_contents(&mut projected, |content| !reader.reads_kind(content));
    projected
}

/// Drops each Panel whose content `dropped` selects from `snapshot`, then what that leaves empty:
/// Tabs with the Tab groups only they held, and Areas of Tabs, which leave their Workspace's layout
/// as emptied ones do.
pub(crate) fn drop_contents(snapshot: &mut Snapshot, dropped: impl Fn(&PanelContent) -> bool) {
    let mut emptied = false;
    for context in &mut snapshot.terminal_contexts {
        emptied |= drop_context_contents(context, &dropped);
    }
    if emptied {
        super::settle_areas(snapshot);
    }
}

/// Whether a Tab of `context` lost its last Panel.
fn drop_context_contents(
    context: &mut TerminalContext,
    dropped: &impl Fn(&PanelContent) -> bool,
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

/// Drops every Panel under `node` that holds a selected content; `false` when `node` holds nothing
/// else.
fn keep_panels(node: &mut PanelNode, dropped: &impl Fn(&PanelContent) -> bool) -> bool {
    match node {
        PanelNode::Panel(panel) => !dropped(&panel.content),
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
