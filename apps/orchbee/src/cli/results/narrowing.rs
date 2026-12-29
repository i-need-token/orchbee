//! `--machine` on a list where remote nodes run: the rows whose node runs on one machine.

use super::{ContentRow, Projection, TerminalListDocument};
use orchbee_workbench_protocol::{PanelNode, Snapshot, WorkbenchPlacement};
use std::collections::HashMap;

/// Keeps the rows of `projection`, a list, whose node runs on `machine`: a Workspace by its own
/// machine, a Tab by the machine its new terminals open on, a Panel by its contents' (each main
/// terminal's and each file's), and a terminal by its own. Any other projection passes unchanged.
pub(crate) fn narrow(
    projection: Projection,
    snapshot: &Snapshot,
    machine: &WorkbenchPlacement,
) -> Projection {
    let on = Placements::new(snapshot);
    match projection {
        Projection::WorkspaceList(rows) => Projection::WorkspaceList(
            rows.into_iter()
                .filter(|row| on.workspaces.get(row.workspace_id.as_str()) == Some(machine))
                .collect(),
        ),
        Projection::TabList(rows) => Projection::TabList(
            rows.into_iter()
                .filter(|row| on.tabs.get(row.tab_id.as_str()) == Some(machine))
                .collect(),
        ),
        Projection::PanelList(rows) => Projection::PanelList(
            rows.into_iter()
                .filter(|row| match &row.content {
                    ContentRow::Terminal { primary, .. } => {
                        on.presentations.get(primary.presentation_id.as_str()) == Some(machine)
                    }
                    ContentRow::File { machine: place, .. }
                    | ContentRow::Web { machine: place, .. } => place == machine.as_str(),
                    // They show every machine.
                    ContentRow::Processes { .. } | ContentRow::Usage { .. } => false,
                })
                .collect(),
        ),
        Projection::TerminalList(TerminalListDocument { rows, details }) => {
            let kept: Vec<bool> = rows
                .iter()
                .map(|row| on.presentations.get(row.presentation_id.as_str()) == Some(machine))
                .collect();
            // `details` follows the rows, or is empty.
            let rows = rows
                .into_iter()
                .zip(&kept)
                .filter_map(|(row, kept)| kept.then_some(row))
                .collect();
            let details = details
                .into_iter()
                .zip(&kept)
                .filter_map(|(details, kept)| kept.then_some(details))
                .collect();
            Projection::TerminalList(TerminalListDocument { rows, details })
        }
        projection => projection,
    }
}

/// Where each node of a snapshot runs, by its ID.
struct Placements<'a> {
    workspaces: HashMap<&'a str, WorkbenchPlacement>,
    tabs: HashMap<&'a str, WorkbenchPlacement>,
    presentations: HashMap<&'a str, WorkbenchPlacement>,
}

impl<'a> Placements<'a> {
    fn new(snapshot: &'a Snapshot) -> Self {
        let navigation = &snapshot.navigation;
        let mut placements = Self {
            workspaces: navigation
                .workspaces
                .iter()
                .map(|workspace| {
                    (
                        workspace.workspace_id.as_str(),
                        navigation.context_placement(&workspace.terminal_context_id),
                    )
                })
                .collect(),
            tabs: HashMap::new(),
            presentations: HashMap::new(),
        };
        for context in &snapshot.terminal_contexts {
            let workspace = navigation.context_placement(&context.terminal_context_id);
            for tab in &context.tabs {
                placements
                    .tabs
                    .insert(tab.tab_id.as_str(), tab.placement(&workspace));
                placements.presentations_in(&tab.root, &workspace);
            }
        }
        placements
    }

    fn presentations_in(&mut self, node: &'a PanelNode, workspace: &WorkbenchPlacement) {
        match node {
            PanelNode::Panel(panel) => {
                for presentation in panel.presentations() {
                    self.presentations.insert(
                        presentation.presentation_id.as_str(),
                        presentation.placement(workspace),
                    );
                }
            }
            PanelNode::Split { children, .. } => {
                for child in children.iter() {
                    self.presentations_in(&child.node, workspace);
                }
            }
        }
    }
}
