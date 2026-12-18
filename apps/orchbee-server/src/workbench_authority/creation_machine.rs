//! Decides where a new terminal runs: the machine its creation names, else the one its parent
//! places terminals on. A new Tab takes its Workspace's machine and a copy its source Tab's, a
//! split its Tab's, a new child terminal its Panel's main terminal's, an unbound Presentation
//! started again its own, and a draft of an Agent's start the machine it names. A terminal placed
//! on a machine other than its Workspace's records that machine, and so does a Tab created there.
//! It neither reaches a machine nor chooses the folder a terminal starts in there.

use orchbee_workbench_protocol::{
    Directory, PanelNode, Presentation, Snapshot, Tab, TabCreationPlacement, TerminalContext,
    WorkbenchAction, WorkbenchDirectoryPath, WorkbenchPanelTerminalTarget, WorkbenchPlacement,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkerId, Workspace,
};

use super::WorkbenchAuthority;

/// Where a creation's new terminal runs, and where its Workspace stands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CreationMachine {
    /// Where the new terminal runs.
    pub target: WorkbenchPlacement,
    /// Where the Workspace places its terminals.
    pub workspace: WorkbenchPlacement,
    /// The Workspace's current folder, on the Workspace's machine.
    pub folder: WorkbenchDirectoryPath,
}

impl CreationMachine {
    /// Whether the new terminal runs on a machine other than its Workspace's.
    #[must_use]
    pub fn elsewhere(&self) -> bool {
        self.target != self.workspace
    }
}

/// A new terminal placed on a machine other than its Workspace's: that machine, the Worker that
/// serves it there, and the folder it starts in there, none for that Worker's home.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OtherMachineLaunch {
    pub machine: WorkbenchPlacement,
    pub worker_id: WorkerId,
    pub path: Option<WorkbenchDirectoryPath>,
}

/// The Worker and folder a creation's terminal starts on, with the machines its new terminal and
/// new Tab record, each only while it differs from the Workspace's.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct LaunchTarget {
    pub(super) worker_id: WorkerId,
    /// None for the Worker's home.
    pub(super) path: Option<WorkbenchDirectoryPath>,
    pub(super) machine: Option<WorkbenchPlacement>,
    pub(super) tab_machine: Option<WorkbenchPlacement>,
}

impl LaunchTarget {
    /// A terminal of the Workspace that `directory` is the primary Directory of, started on its
    /// Worker in `folder`.
    pub(super) fn in_workspace(directory: &Directory, folder: WorkbenchDirectoryPath) -> Self {
        Self {
            worker_id: directory.worker_id.clone(),
            path: Some(folder),
            machine: None,
            tab_machine: None,
        }
    }
}

impl WorkbenchAuthority {
    /// Where `action`'s new terminal runs and where its Workspace stands; none for an action that
    /// starts no terminal in a Workspace with a primary Directory, or that names a Tab, Panel or
    /// Presentation the projection lacks.
    #[must_use]
    pub fn creation_machine(&self, action: &WorkbenchAction) -> Option<CreationMachine> {
        creation_machine(self.projection.snapshot(), action)
    }

    /// Where a copy of the Tab `tab` of `context` runs, as a duplicate creation places it: on its
    /// source Tab's machine.
    #[must_use]
    pub fn duplicate_machine(
        &self,
        context: &WorkbenchTerminalContextId,
        tab: &WorkbenchTabId,
    ) -> Option<CreationMachine> {
        placed(
            self.projection.snapshot(),
            context,
            None,
            |context, workspace| Some(find_tab(context, tab)?.placement(workspace)),
        )
    }
}

/// The target a creation of `action` in the Workspace `workspace`, whose primary Directory is
/// `directory`, starts its terminal on: its Workspace's Worker and current folder, or the other
/// machine `elsewhere` reached for it. None when `elsewhere` no longer agrees with where the
/// creation places its terminal, which a concurrent change of a machine causes, so the caller
/// refuses the creation as busy and a retry places it anew.
pub(super) fn launch_target(
    snapshot: &Snapshot,
    action: &WorkbenchAction,
    workspace: &Workspace,
    directory: &Directory,
    elsewhere: Option<&OtherMachineLaunch>,
) -> Option<LaunchTarget> {
    let placed = creation_machine(snapshot, action).filter(CreationMachine::elsewhere);
    match (placed, elsewhere) {
        (None, None) => Some(LaunchTarget::in_workspace(
            directory,
            workspace
                .terminal_directory
                .clone()
                .unwrap_or_else(|| directory.path.clone()),
        )),
        (Some(placed), Some(elsewhere)) if placed.target == elsewhere.machine => {
            Some(LaunchTarget {
                worker_id: elsewhere.worker_id.clone(),
                path: elsewhere.path.clone(),
                // Only a new Tab can place itself elsewhere, by naming the machine.
                tab_machine: matches!(action, WorkbenchAction::TabCreate { .. })
                    .then(|| placed.target.clone()),
                machine: Some(placed.target),
            })
        }
        _ => None,
    }
}

/// Where a creation that holds a draft of an Agent's start places it, reaching no machine: the
/// machine the draft starts on, and a target that starts nothing, with the new Tab recorded on
/// that machine while it differs from the Workspace's, as a terminal's Tab would be.
pub(super) fn held_target(
    snapshot: &Snapshot,
    action: &WorkbenchAction,
    directory: &Directory,
) -> Option<(LaunchTarget, WorkbenchPlacement)> {
    let placed = creation_machine(snapshot, action)?;
    let target = LaunchTarget {
        worker_id: directory.worker_id.clone(),
        path: None,
        machine: None,
        tab_machine: (matches!(action, WorkbenchAction::TabCreate { .. }) && placed.elsewhere())
            .then(|| placed.target.clone()),
    };
    Some((target, placed.target))
}

/// The machine `action` names for its new terminal, if any: a draft's start names the one it
/// starts on.
fn named(action: &WorkbenchAction) -> Option<&WorkbenchPlacement> {
    match action {
        WorkbenchAction::TabCreate { options, .. }
        | WorkbenchAction::PanelSplit { options, .. }
        | WorkbenchAction::PanelCreateTerminal { options, .. } => options.machine.as_ref(),
        WorkbenchAction::PanelStartAgentDraft { draft, .. } => Some(&draft.machine),
        // Only these actions start a terminal in an existing Workspace.
        _ => None,
    }
}

pub(super) fn creation_machine(
    snapshot: &Snapshot,
    action: &WorkbenchAction,
) -> Option<CreationMachine> {
    let context_id = match action {
        WorkbenchAction::TabCreate {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelSplit {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelCreateTerminal {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelStartAgentDraft {
            terminal_context_id,
            ..
        } => terminal_context_id,
        // Only these actions start a terminal in an existing Workspace.
        _ => return None,
    };
    placed(snapshot, context_id, named(action), |context, workspace| {
        Some(match action {
            // A copy runs where its source Tab places terminals.
            WorkbenchAction::TabCreate {
                placement: Some(TabCreationPlacement::Duplicate { tab_id }),
                ..
            }
            | WorkbenchAction::PanelSplit { tab_id, .. } => {
                find_tab(context, tab_id)?.placement(workspace)
            }
            WorkbenchAction::PanelCreateTerminal {
                tab_id,
                panel_id,
                target,
                ..
            } => {
                let panel = find_tab(context, tab_id)?.root.panel(panel_id)?;
                match target {
                    WorkbenchPanelTerminalTarget::Child { .. } => panel
                        .sole_terminal()?
                        .primary_presentation
                        .placement(workspace),
                    WorkbenchPanelTerminalTarget::Unbound { presentation_id } => panel
                        .presentations()
                        .find(|presentation| &presentation.presentation_id == presentation_id)?
                        .placement(workspace),
                }
            }
            // A draft's start names its machine; nothing is inherited.
            _ => workspace.clone(),
        })
    })
}

/// A creation in `context_id`'s Workspace: on `named` when the creation names a machine, else on
/// the one `inherit` takes from the creation's parent in the context, given the Workspace's.
fn placed(
    snapshot: &Snapshot,
    context_id: &WorkbenchTerminalContextId,
    named: Option<&WorkbenchPlacement>,
    inherit: impl FnOnce(&TerminalContext, &WorkbenchPlacement) -> Option<WorkbenchPlacement>,
) -> Option<CreationMachine> {
    let navigation = &snapshot.navigation;
    let workspace = navigation.context_workspace(context_id)?;
    let directory = navigation.directory(workspace.primary_directory_id.as_ref()?)?;
    let placement = WorkbenchPlacement::of(directory.machine.as_ref());
    let context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == context_id)?;
    let inherited = inherit(context, &placement)?;
    Some(CreationMachine {
        target: named.cloned().unwrap_or(inherited),
        folder: workspace
            .terminal_directory
            .clone()
            .unwrap_or_else(|| directory.path.clone()),
        workspace: placement,
    })
}

/// Keeps each terminal of `node`, moved from a Workspace that places terminals on `from` to one
/// that places them on `to`, running where it runs: each names its machine wherever that differs
/// from `to`'s.
pub(super) fn rehome(node: &mut PanelNode, from: &WorkbenchPlacement, to: &WorkbenchPlacement) {
    match node {
        PanelNode::Split { children, .. } => {
            for slot in children.iter_mut() {
                rehome(&mut slot.node, from, to);
            }
        }
        PanelNode::Panel(panel) => {
            for presentation in panel.presentations_mut() {
                rehome_presentation(presentation, from, to);
            }
        }
    }
}

/// Keeps one terminal, moved from a Workspace that places terminals on `from` to one that places
/// them on `to`, running where it runs.
pub(super) fn rehome_presentation(
    presentation: &mut Presentation,
    from: &WorkbenchPlacement,
    to: &WorkbenchPlacement,
) {
    // A draft names the machine it starts on whatever its Workspace's.
    if presentation.agent_draft.is_some() {
        return;
    }
    let placement = presentation.placement(from);
    presentation.machine = (placement != *to).then_some(placement);
}

fn find_tab<'a>(context: &'a TerminalContext, id: &WorkbenchTabId) -> Option<&'a Tab> {
    context.tabs.iter().find(|tab| &tab.tab_id == id)
}
