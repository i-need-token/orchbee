//! Where the canonical Workbench places each bound terminal: its Workspace, Tab, Panel and
//! machine, in the order the Agent rows follow. A projection of one Snapshot.

use super::checkpoint::{self, MAXIMUM_ROWS, PlacementOrder};
use crate::machine_overview::display_label;
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget};
use orchbee_workbench_protocol::{
    PanelNode, PresentationBinding, Snapshot, TerminalPresentationId, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchTabId,
};
use std::sync::Arc;

#[derive(Clone, Debug)]
pub struct Placement {
    pub order: PlacementOrder,
    pub context: ClientContextTarget,
    pub tab: WorkbenchTabId,
    pub panel: WorkbenchPanelId,
    pub member: TerminalPresentationId,
    pub terminal: PresentationBinding,
    pub primary: Option<Arc<checkpoint::MainTerminal>>,
    pub label: String,
    pub label_custom: bool,
    /// The title of the conversation the terminal's Agent holds, as the Server reads it.
    pub conversation_title: Option<String>,
    pub workspace: String,
    pub tab_label: Option<String>,
    pub mark: Option<WorkbenchPlacement>,
}
/// Whether `snapshot` places `target`'s terminal where the target names it: in the same Context,
/// Tab, Panel and member, bound to the same terminal.
pub fn places(snapshot: &Snapshot, target: &checkpoint::Target) -> bool {
    placements(snapshot).is_ok_and(|placements| {
        placements.iter().any(|p| {
            p.context == target.context
                && p.tab == target.tab
                && p.panel == target.panel
                && p.member == target.member
                && p.terminal == target.terminal
        })
    })
}
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn placements(snapshot: &Snapshot) -> Result<Vec<Placement>, ()> {
    let workspaces = snapshot.navigation.ordered_workspaces().map_err(|_| ())?;
    let mut result = Vec::new();
    for (workspace_order, (project, workspace)) in workspaces.into_iter().enumerate() {
        let name = project.map_or_else(
            || display_label(&workspace.label),
            |project| {
                format!(
                    "{} / {}",
                    display_label(&project.label),
                    display_label(&workspace.label)
                )
            },
        );
        // Its Areas of Tabs in its layout's order, then its floating ones, whose Tabs follow in
        // order.
        let mut tabs_before = 0;
        for id in workspace.terminal_contexts() {
            let context = snapshot
                .terminal_contexts
                .iter()
                .find(|c| &c.terminal_context_id == id)
                .ok_or(())?;
            let machine = snapshot.navigation.context_placement(id);
            let target = ClientContextTarget {
                session_id: snapshot.session_id.clone(),
                location: ClientContextLocation::Workspace {
                    workspace_id: workspace.workspace_id.clone(),
                    terminal_context_id: id.clone(),
                },
            };
            for (tab_order, tab) in context.tabs.iter().enumerate() {
                let start = result.len();
                let at = (&tab.tab_id, name.as_str(), &machine);
                collect(&tab.root, &target, at, &mut result)?;
                for (panel_order, row) in result[start..].iter_mut().enumerate() {
                    row.tab_label = (context.tabs.len() > 1 || !tab.automatic_label)
                        .then(|| display_label(&tab.display_label(tab_order)));
                    row.order = PlacementOrder {
                        workspace: workspace_order.checked_sub(1).map(|i| i as u64),
                        tab: (tabs_before + tab_order) as u64,
                        pane: panel_order as u64,
                    };
                }
            }
            tabs_before += context.tabs.len();
        }
    }
    Ok(result)
}
/// The Tab, the Workspace's name and the Workspace's machine a Panel tree belongs to.
type Within<'a> = (&'a WorkbenchTabId, &'a str, &'a WorkbenchPlacement);

fn collect(
    node: &PanelNode,
    context: &ClientContextTarget,
    within: Within<'_>,
    rows: &mut Vec<Placement>,
) -> Result<(), ()> {
    let (tab, workspace, machine) = within;
    match node {
        PanelNode::Split { children, .. } => {
            for child in children.iter() {
                collect(&child.node, context, within, rows)?;
            }
        }
        PanelNode::Panel(panel) => {
            let panel_id = &panel.panel_id;
            for terminal in panel.terminals() {
                let primary_presentation = &terminal.primary_presentation;
                let child_presentations = &terminal.child_presentations;
                let main = primary_presentation.placement(machine);
                let primary = Arc::new(checkpoint::MainTerminal {
                    mark: (main != *machine).then(|| main.clone()),
                    presentation: primary_presentation.presentation_id.clone(),
                    label: primary_presentation
                        .custom_label
                        .as_ref()
                        .map(|label| display_label(label.as_str())),
                    program: primary_presentation
                        .launch_program
                        .as_ref()
                        .map(|program| program.as_str().to_owned()),
                });
                for member in std::iter::once(primary_presentation).chain(child_presentations) {
                    if let Some(binding) = &member.binding {
                        if rows.len() == MAXIMUM_ROWS {
                            return Err(());
                        }
                        let own = member.placement(machine);
                        rows.push(Placement {
                            mark: if member.presentation_id == primary.presentation {
                                primary.mark.clone()
                            } else {
                                (own != main).then_some(own)
                            },
                            order: PlacementOrder::default(),
                            primary: (member.presentation_id != primary.presentation)
                                .then(|| Arc::clone(&primary)),
                            context: context.clone(),
                            tab: tab.clone(),
                            panel: panel_id.clone(),
                            member: member.presentation_id.clone(),
                            terminal: binding.clone(),
                            label: display_label(
                                member
                                    .custom_label
                                    .as_ref()
                                    .map_or(member.label.as_str(), |l| l.as_str()),
                            ),
                            label_custom: member.custom_label.is_some(),
                            conversation_title: member
                                .conversation_title
                                .as_ref()
                                .map(|title| title.as_str().to_owned()),
                            workspace: workspace.into(),
                            tab_label: None,
                        });
                    }
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests;
