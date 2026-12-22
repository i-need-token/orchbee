//! The bounds on a projection's shape that a command can reach: how many Projects, Workspaces,
//! Areas and Tabs it holds and how deep its Panel and Area trees nest. Snapshot validation enforces
//! the same bounds, so a candidate past one is refused here before validation reads it as a broken
//! document.

use orchbee_workbench_protocol::{
    MAXIMUM_AREA_NODE_DEPTH, MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_BROWSER_PROFILES,
    MAXIMUM_DIRECTORIES, MAXIMUM_PANEL_NODE_DEPTH, MAXIMUM_PANEL_NODES_PER_CONTEXT,
    MAXIMUM_PROJECTS, MAXIMUM_TAB_GROUPS_PER_CONTEXT, MAXIMUM_TABS_PER_CONTEXT,
    MAXIMUM_TERMINAL_CONTEXTS, MAXIMUM_WORKSPACES, MAXIMUM_WORKSPACES_PER_PROJECT, Navigation,
    PanelNode, Snapshot, TerminalContext,
};

/// Whether `candidate` holds more, or nests deeper, than a Session may.
pub(crate) fn exceeds_shape_limits(candidate: &Snapshot) -> bool {
    candidate.terminal_contexts.len() > MAXIMUM_TERMINAL_CONTEXTS
        || navigation_exceeds(&candidate.navigation)
        || candidate.terminal_contexts.iter().any(area_exceeds)
}

fn navigation_exceeds(navigation: &Navigation) -> bool {
    navigation.projects.len() > MAXIMUM_PROJECTS
        || navigation.directories.len() > MAXIMUM_DIRECTORIES
        || navigation.workspaces.len() > MAXIMUM_WORKSPACES
        || navigation.browser_profiles.len() > MAXIMUM_BROWSER_PROFILES
        || navigation.projects.iter().any(|project| {
            navigation
                .workspaces_in_project(Some(&project.project_id))
                .count()
                > MAXIMUM_WORKSPACES_PER_PROJECT
        })
        || navigation
            .workspaces
            .iter()
            .filter_map(|workspace| workspace.layout.as_ref())
            .any(|layout| {
                layout.root.depth() > MAXIMUM_AREA_NODE_DEPTH
                    || layout.terminal_contexts().len() > MAXIMUM_AREAS_PER_WORKSPACE
            })
}

fn area_exceeds(context: &TerminalContext) -> bool {
    context.tabs.len() > MAXIMUM_TABS_PER_CONTEXT
        || context.groups.len() > MAXIMUM_TAB_GROUPS_PER_CONTEXT
        || context
            .tabs
            .iter()
            .any(|tab| panel_depth(&tab.root) > MAXIMUM_PANEL_NODE_DEPTH)
        || context
            .tabs
            .iter()
            .map(|tab| tab.root.node_count())
            .sum::<usize>()
            > MAXIMUM_PANEL_NODES_PER_CONTEXT
}

fn panel_depth(node: &PanelNode) -> usize {
    match node {
        PanelNode::Panel(_) => 1,
        PanelNode::Split { children, .. } => {
            1 + children
                .iter()
                .map(|child| panel_depth(&child.node))
                .max()
                .unwrap_or(0)
        }
    }
}
