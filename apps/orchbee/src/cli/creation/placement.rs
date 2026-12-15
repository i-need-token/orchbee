//! Where a new terminal beside a Panel runs when its creation names no machine, as the Server
//! places it: a new Tab on its Workspace's machine, a split on its Tab's, a child terminal on its
//! Panel's main terminal's, and a Presentation started again on its own. What belongs to one
//! machine, such as the folder a terminal is in, means nothing on another.
use crate::cli::results;
use orchbee_workbench_protocol::{
    PanelNode, Snapshot, TerminalPresentationId, WorkbenchPanelId, WorkbenchPlacement,
};

/// The level of a Panel a new terminal beside it takes its machine from.
#[derive(Clone, Copy, Debug)]
pub(in crate::cli) enum Parent<'a> {
    /// A new Tab.
    Workspace,
    /// A split.
    Tab,
    /// A new child terminal, or a command typed into the Panel.
    MainTerminal,
    /// The Presentation of the Panel started again.
    Presentation(&'a TerminalPresentationId),
}

/// Where a new terminal and its Panel's main terminal run.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::cli) struct Machines {
    /// Where a new terminal runs that names no machine.
    pub(in crate::cli) new_terminal: WorkbenchPlacement,
    /// Where the main terminal of the one terminal the Panel stands for runs; none for a Panel
    /// that holds several terminals or none.
    pub(in crate::cli) main_terminal: Option<WorkbenchPlacement>,
}

/// Where a new terminal that takes its machine from `parent` of the Panel `panel` runs, beside
/// where that Panel's main terminal runs; none for a Panel or Presentation `snapshot` lacks, and
/// for a main terminal a Panel without exactly one terminal does not have.
pub(in crate::cli) fn machines(
    snapshot: &Snapshot,
    panel: &WorkbenchPanelId,
    parent: Parent<'_>,
) -> Option<Machines> {
    let (_, context, tab) = results::panel_entries(snapshot)
        .into_iter()
        .find(|(id, _, _)| *id == panel)?;
    let workspace = snapshot
        .navigation
        .context_placement(&context.terminal_context_id);
    let PanelNode::Panel(found) = panel_node(&tab.root, panel)? else {
        return None;
    };
    let main_terminal = found
        .sole_terminal()
        .map(|terminal| terminal.primary_presentation.placement(&workspace));
    let new_terminal = match parent {
        Parent::Workspace => workspace,
        Parent::Tab => tab.placement(&workspace),
        Parent::MainTerminal => main_terminal.clone()?,
        Parent::Presentation(presentation) => found
            .presentations()
            .find(|candidate| &candidate.presentation_id == presentation)?
            .placement(&workspace),
    };
    Some(Machines {
        new_terminal,
        main_terminal,
    })
}

/// The Panel `panel` under `node`.
pub(in crate::cli) fn panel_node<'a>(
    node: &'a PanelNode,
    panel: &WorkbenchPanelId,
) -> Option<&'a PanelNode> {
    match node {
        PanelNode::Panel(found) => (&found.panel_id == panel).then_some(node),
        PanelNode::Split { children, .. } => children
            .iter()
            .find_map(|slot| panel_node(&slot.node, panel)),
    }
}
