//! Workspaces follow the directory sampled from their first terminal: they record it and an
//! automatic Workspace takes its name. The File Bar's scopes follow sampled directories too: a
//! scope names a Workspace, whose root is its current directory, or one of its terminals, whose
//! root is where that terminal stands on the machine that runs it.
use super::{SessionCoordinator, presentation_binding};
use orchbee_server::same_directory;
use orchbee_workbench_protocol::{
    CurrentDirectoryPanel, PanelNode, Presentation, PresentationBinding, Snapshot,
    WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement, WorkbenchWorkspaceId, WorkerId,
    Workspace,
};
use std::collections::BTreeMap;

/// The last directory considered for each Workspace's first terminal. It is process-local, so a
/// restart considers each restored terminal's first sample afresh.
pub(super) type FollowedDirectories = BTreeMap<WorkbenchWorkspaceId, WorkbenchDirectoryPath>;

/// The primary binding of the first Tab's leading Panel, the Workspace's first terminal; none
/// while it runs on a machine other than its Workspace's, whose folders the Workspace's are not.
pub(super) fn first_terminal<'a>(
    snapshot: &'a Snapshot,
    workspace: &Workspace,
) -> Option<&'a PresentationBinding> {
    let context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| context.terminal_context_id == workspace.terminal_context_id)?;
    let mut node = &context.tabs.first()?.root;
    loop {
        match node {
            PanelNode::Panel(panel) => {
                let primary_presentation = &panel.sole_terminal()?.primary_presentation;
                break primary_presentation
                    .binding
                    .as_ref()
                    .filter(|_| primary_presentation.machine.is_none());
            }
            PanelNode::Split { children, .. } => node = &children.first()?.node,
        }
    }
}

/// The terminal a Client shows in one Panel of the Workspace, in any of its Areas of Tabs, `None`
/// while that Presentation is unbound. `Err` when the Workspace has no such Panel or the Panel no
/// such Presentation.
pub(super) fn displayed_terminal<'a>(
    snapshot: &'a Snapshot,
    workspace: &Workspace,
    target: &CurrentDirectoryPanel,
) -> Result<Option<&'a PresentationBinding>, ()> {
    fn find<'a>(
        node: &'a PanelNode,
        target: &CurrentDirectoryPanel,
    ) -> Option<Option<&'a PresentationBinding>> {
        match node {
            PanelNode::Panel(panel) => (panel.panel_id == target.panel_id).then(|| {
                panel
                    .presentations()
                    .find(|presentation| presentation.presentation_id == target.presentation_id)
                    .map(|presentation| presentation.binding.as_ref())
            })?,
            PanelNode::Split { children, .. } => {
                children.iter().find_map(|child| find(&child.node, target))
            }
        }
    }
    snapshot
        .terminal_contexts
        .iter()
        .filter(|context| workspace.holds_terminal_context(&context.terminal_context_id))
        .flat_map(|context| &context.tabs)
        .find_map(|tab| find(&tab.root, target))
        .ok_or(())
}

/// What a File Bar scope names: a Workspace, or a terminal of one by its Presentation.
enum Scoped<'a> {
    Workspace(&'a Workspace),
    Terminal(&'a Workspace, &'a Presentation),
}

impl<'a> Scoped<'a> {
    /// The Workspace or terminal `scope` names in `snapshot`; `None` for one it does not hold.
    fn find(snapshot: &'a Snapshot, scope: &str) -> Option<Self> {
        if let Ok(workspace) = WorkbenchWorkspaceId::parse(scope)
            && let Some(workspace) = snapshot.navigation.workspace(&workspace)
        {
            return Some(Self::Workspace(workspace));
        }
        snapshot.terminal_contexts.iter().find_map(|context| {
            let presentation = context
                .tabs
                .iter()
                .find_map(|tab| presentation_in(&tab.root, scope))?;
            let workspace = snapshot
                .navigation
                .context_workspace(&context.terminal_context_id)?;
            Some(Self::Terminal(workspace, presentation))
        })
    }

    const fn workspace(&self) -> &'a Workspace {
        match self {
            Self::Workspace(workspace) | Self::Terminal(workspace, _) => workspace,
        }
    }
}

fn presentation_in<'a>(node: &'a PanelNode, id: &str) -> Option<&'a Presentation> {
    match node {
        PanelNode::Panel(panel) => panel
            .presentations()
            .find(|presentation| presentation.presentation_id.as_str() == id),
        PanelNode::Split { children, .. } => children
            .iter()
            .find_map(|child| presentation_in(&child.node, id)),
    }
}

impl SessionCoordinator {
    /// The machine whose files the File Bar scope `scope` shows: its Workspace's primary
    /// Directory's, or the machine that runs its terminal. `None` for a scope the Session does
    /// not have.
    pub(crate) fn file_bar_placement(&self, scope: &str) -> Option<WorkbenchPlacement> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        let scoped = Scoped::find(snapshot, scope)?;
        let workspace = &scoped.workspace().workspace_id;
        let directory = snapshot.navigation.workspace_directory(workspace);
        let placement =
            WorkbenchPlacement::of(directory.and_then(|directory| directory.machine.as_ref()));
        Some(match scoped {
            Scoped::Workspace(_) => placement,
            Scoped::Terminal(_, presentation) => presentation.placement(&placement),
        })
    }

    /// The Workspace the File Bar scope `scope` belongs to: its own, or its terminal's.
    pub(crate) fn file_bar_owner(&self, scope: &str) -> Option<WorkbenchWorkspaceId> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        Some(
            Scoped::find(snapshot, scope)?
                .workspace()
                .workspace_id
                .clone(),
        )
    }

    /// The root of the File Bar scope `scope` on the bar of `machine`, this computer's for `None`,
    /// whose Worker `serving` serves now: `Some(None)` where its files are another machine's, and
    /// `None` for a scope the Session does not have. A Workspace's root is its current directory on
    /// its own machine's bar. A terminal's is where it stands on the bar of the machine that runs
    /// it: the directory last sampled from it, else the one its creation started it in, else, while
    /// it runs on its Workspace's machine, its Workspace's current directory.
    pub(crate) fn file_bar_root(
        &self,
        scope: &str,
        machine: Option<&WorkbenchMachineId>,
        serving: Option<&WorkerId>,
    ) -> Option<Option<WorkbenchDirectoryPath>> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        let navigation = &snapshot.navigation;
        Some(match Scoped::find(snapshot, scope)? {
            Scoped::Workspace(workspace) => navigation
                .workspace_directory(&workspace.workspace_id)
                .filter(|directory| match machine {
                    None => Some(&directory.worker_id) == serving,
                    Some(machine) => directory.machine.as_ref() == Some(machine),
                })
                .and_then(|_| navigation.workspace_current_path(&workspace.workspace_id))
                .cloned(),
            Scoped::Terminal(workspace, presentation) => {
                let placement = navigation.context_placement(&workspace.terminal_context_id);
                if presentation.placement(&placement).machine() != machine {
                    return Some(None);
                }
                let binding = presentation.binding.as_ref();
                binding
                    .and_then(|binding| self.terminal_directory(binding))
                    .or_else(|| binding.and_then(|binding| self.terminal_launch_directory(binding)))
                    .or_else(|| {
                        presentation
                            .machine
                            .is_none()
                            .then(|| navigation.workspace_current_path(&workspace.workspace_id))
                            .flatten()
                            .cloned()
                    })
            }
        })
    }

    /// Whether the terminal of the Presentation `presentation` runs on another machine; `None` when
    /// the Workbench holds no such Presentation.
    pub(crate) fn presentation_elsewhere(&self, presentation: &str) -> Option<bool> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        match Scoped::find(snapshot, presentation)? {
            Scoped::Terminal(workspace, presentation) => {
                let placement = snapshot
                    .navigation
                    .context_placement(&workspace.terminal_context_id);
                Some(presentation.placement(&placement).machine().is_some())
            }
            Scoped::Workspace(_) => None,
        }
    }

    /// The terminal the Presentation `presentation` shows, where it runs on this machine.
    pub(crate) fn presentation_here(&self, presentation: &str) -> Option<&PresentationBinding> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        match Scoped::find(snapshot, presentation)? {
            Scoped::Terminal(workspace, presentation) => {
                let placement = snapshot
                    .navigation
                    .context_placement(&workspace.terminal_context_id);
                (presentation.binding.as_ref())
                    .filter(|_| presentation.placement(&placement).machine().is_none())
            }
            Scoped::Workspace(_) => None,
        }
    }

    /// Whether the terminal of the Presentation `presentation` did not start, as one a restore holds
    /// for a person, so that none comes there by itself.
    pub(crate) fn presentation_unstarted(&self, presentation: &str) -> bool {
        self.workbench.as_ref().is_some_and(|workbench| {
            matches!(
                Scoped::find(workbench.snapshot(), presentation),
                Some(Scoped::Terminal(_, presentation)) if presentation.launch_failure.is_some()
            )
        })
    }

    /// The directory the creation of the terminal `binding` names started it in; none for one
    /// that started in its machine's home folder, and none for one adopted from a binding record.
    pub(super) fn terminal_launch_directory(
        &self,
        binding: &PresentationBinding,
    ) -> Option<WorkbenchDirectoryPath> {
        self.terminals.binding_facts().find_map(|facts| {
            let launched = facts.launch_directory?;
            (presentation_binding(facts.authorization).as_ref() == Some(binding))
                .then(|| WorkbenchDirectoryPath::parse(launched.as_str()).ok())
                .flatten()
        })
    }

    /// Called with every committed sample's directory under the Session gate. The first
    /// directory seen for a Workspace's first terminal, and each later different one, including
    /// one from a replacement first terminal, is recorded and names an automatic Workspace.
    /// Repeating a directory does nothing, so another Workspace's later rename never reshuffles
    /// this one's suffix.
    pub(super) fn follow_first_terminal_directory(
        &mut self,
        binding: &PresentationBinding,
        directory: &WorkbenchDirectoryPath,
    ) {
        let Some(workbench) = self.workbench.as_mut() else {
            return;
        };
        let snapshot = workbench.snapshot();
        self.followed_directories
            .retain(|workspace_id, _| snapshot.navigation.workspace(workspace_id).is_some());
        let Some(workspace_id) = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| first_terminal(snapshot, workspace) == Some(binding))
            .map(|workspace| workspace.workspace_id.clone())
        else {
            return;
        };
        if self
            .followed_directories
            .insert(workspace_id.clone(), directory.clone())
            .is_none_or(|previous| !same_directory(previous.as_str(), directory.as_str()))
        {
            workbench.follow_workspace_directory(&workspace_id, directory);
        }
    }
}

#[cfg(test)]
mod tests;
