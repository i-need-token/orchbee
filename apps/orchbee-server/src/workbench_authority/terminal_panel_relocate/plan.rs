//! Deterministic relocation candidates conserve retained terminal bindings while
//! atomically changing Tab/Workspace topology. Runtime and Client effects stay outside.

use super::{
    CommitPlan, Minted, PlanFailure, RelocationPlan, WorkbenchPanelRelocateAdmission, allocate,
    exceeds_shape_limits, identity, insert_at_root, take_leaf_panel,
};
use crate::workbench_authority::new_tab::NewTabPlace;
use crate::workbench_authority::terminal_membership::tree_terminal_membership;
use crate::workbench_authority::{floating_area, panel_contents};
use orchbee_workbench_protocol::{
    MAXIMUM_CONTENTS_PER_PANEL, PanelNode, Snapshot, TerminalContext, WorkbenchCommandOutcome,
    WorkbenchPanelRelocateDestination, WorkbenchPanelSlotId, WorkbenchPanelTransfer,
    WorkbenchRejectionReason, WorkbenchSplitId, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, Workspace,
};

impl WorkbenchPanelRelocateAdmission<'_> {
    pub(super) fn plan(
        &self,
        directory_worker: Option<&orchbee_workbench_protocol::WorkerId>,
    ) -> Result<RelocationPlan, PlanFailure> {
        let snapshot = self.authority.projection.snapshot();
        let source = context(snapshot, &self.terminal_context_id)?;
        let source_position = source
            .tabs
            .iter()
            .position(|tab| tab.tab_id == self.tab_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::TabUnavailable,
            ))?;
        let source_tab = &source.tabs[source_position];
        let closed_source_tab = matches!(&source_tab.root, PanelNode::Panel(_));
        let count = match self.destination {
            WorkbenchPanelRelocateDestination::Tab { .. } => 3,
            WorkbenchPanelRelocateDestination::NewWorkspace {
                ref primary_directory_path,
                ..
            } => {
                if primary_directory_path.is_some() {
                    4
                } else {
                    3
                }
            }
            WorkbenchPanelRelocateDestination::NewTab { .. } => 1,
            // Joining a Panel mints nothing.
            WorkbenchPanelRelocateDestination::Panel { .. } => 0,
            WorkbenchPanelRelocateDestination::Float {} => floating_area::identity_count(
                snapshot
                    .navigation
                    .context_workspace(&self.terminal_context_id)
                    .ok_or(PlanFailure::Internal)?,
            )?,
        };

        // Resolve all caller-owned destinations before allocation or candidate mutation.
        let place = match &self.destination {
            WorkbenchPanelRelocateDestination::Tab {
                terminal_context_id,
                tab_id,
                target_panel_id,
                ..
            } => {
                let target_context = terminal_context_id
                    .as_ref()
                    .unwrap_or(&self.terminal_context_id);
                let target = context(snapshot, target_context)?;
                let tab = target.tabs.iter().find(|tab| &tab.tab_id == tab_id).ok_or(
                    PlanFailure::Rejected(WorkbenchRejectionReason::TabUnavailable),
                )?;
                if target_context == &self.terminal_context_id && tab_id == &self.tab_id {
                    return Err(PlanFailure::Rejected(WorkbenchRejectionReason::SameTab));
                }
                if let Some(panel) = target_panel_id
                    && tab.root.panel(panel).is_none()
                {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::PanelUnavailable,
                    ));
                }
                tree_terminal_membership(snapshot, target_context)
                    .map_err(|_| PlanFailure::Internal)?;
                NewTabPlace::default()
            }
            // The target answers as `content.move`'s Panel destination does, and joining its own
            // Panel leaves every content where it is.
            WorkbenchPanelRelocateDestination::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
                index,
            } => {
                let target_context = terminal_context_id
                    .as_ref()
                    .unwrap_or(&self.terminal_context_id);
                let target = context(snapshot, target_context)?
                    .tabs
                    .iter()
                    .find(|tab| &tab.tab_id == tab_id)
                    .ok_or(PlanFailure::Rejected(
                        WorkbenchRejectionReason::TabUnavailable,
                    ))?
                    .root
                    .panel(panel_id)
                    .ok_or(PlanFailure::Rejected(
                        WorkbenchRejectionReason::PanelUnavailable,
                    ))?;
                panel_contents::insertion_index(target, *index)?;
                if target_context == &self.terminal_context_id
                    && tab_id == &self.tab_id
                    && panel_id == &self.panel_id
                {
                    return Ok(RelocationPlan {
                        commit: self.authority.unchanged(),
                    });
                }
                let moved = source_tab
                    .root
                    .panel(&self.panel_id)
                    .ok_or(PlanFailure::Internal)?;
                if target.contents.len() + moved.contents.len() > MAXIMUM_CONTENTS_PER_PANEL {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ResourceLimit,
                    ));
                }
                tree_terminal_membership(snapshot, target_context)
                    .map_err(|_| PlanFailure::Internal)?;
                NewTabPlace::default()
            }
            WorkbenchPanelRelocateDestination::NewTab {
                terminal_context_id,
                index,
                ..
            } => {
                let target = terminal_context_id
                    .as_ref()
                    .unwrap_or(&self.terminal_context_id);
                let target_context = context(snapshot, target)?;
                tree_terminal_membership(snapshot, target).map_err(|_| PlanFailure::Internal)?;
                NewTabPlace::resolve(
                    target_context,
                    *index,
                    (closed_source_tab && target == &self.terminal_context_id)
                        .then_some(source_position),
                )?
            }
            WorkbenchPanelRelocateDestination::Float {} => NewTabPlace::default(),
            WorkbenchPanelRelocateDestination::NewWorkspace {
                project_id,
                primary_directory_id,
                primary_directory_path,
                ..
            } => {
                if project_id
                    .as_ref()
                    .is_some_and(|id| snapshot.navigation.project(id).is_none())
                {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ProjectUnavailable,
                    ));
                }
                if primary_directory_id.as_ref().is_some_and(|directory| {
                    !snapshot
                        .navigation
                        .directories
                        .iter()
                        .any(|member| &member.directory_id == directory)
                }) {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::WorkspaceDirectoryUnavailable,
                    ));
                }
                if primary_directory_path.is_some() {
                    if primary_directory_id.is_some() {
                        return Err(PlanFailure::Rejected(
                            WorkbenchRejectionReason::WorkspaceDirectoryConflict,
                        ));
                    }
                    if snapshot.navigation.directories.len()
                        >= orchbee_workbench_protocol::MAXIMUM_DIRECTORIES
                    {
                        return Err(PlanFailure::Rejected(
                            WorkbenchRejectionReason::ResourceLimit,
                        ));
                    }
                    let Some(panel) = source_tab.root.panel(&self.panel_id) else {
                        return Err(PlanFailure::Internal);
                    };
                    // Every terminal content of the Panel runs where the new Directory is.
                    let mut terminals = panel.terminals().peekable();
                    if terminals.peek().is_none()
                        || terminals.any(|terminal| {
                            terminal
                                .primary_presentation
                                .binding
                                .as_ref()
                                .is_none_or(|binding| Some(&binding.worker_id) != directory_worker)
                        })
                    {
                        return Err(PlanFailure::Rejected(
                            WorkbenchRejectionReason::WorkspaceDirectoryUnavailable,
                        ));
                    }
                }
                NewTabPlace::default()
            }
        };
        let last_identity = allocate(self.authority.last_identity, count)?;
        let minted = match &self.destination {
            WorkbenchPanelRelocateDestination::Tab { .. } => Some(Minted::Split {
                split_id: WorkbenchSplitId::parse(&identity(last_identity - 2))
                    .map_err(|_| PlanFailure::Internal)?,
                first_slot_id: WorkbenchPanelSlotId::parse(&identity(last_identity - 1))
                    .map_err(|_| PlanFailure::Internal)?,
                second_slot_id: WorkbenchPanelSlotId::parse(&identity(last_identity))
                    .map_err(|_| PlanFailure::Internal)?,
            }),
            WorkbenchPanelRelocateDestination::NewTab { .. }
            | WorkbenchPanelRelocateDestination::NewWorkspace { .. }
            | WorkbenchPanelRelocateDestination::Float {} => Some(Minted::Tab {
                tab_id: WorkbenchTabId::parse(&identity(last_identity))
                    .map_err(|_| PlanFailure::Internal)?,
            }),
            WorkbenchPanelRelocateDestination::Panel { .. } => None,
        };
        let target_context_id = match &self.destination {
            WorkbenchPanelRelocateDestination::Tab {
                terminal_context_id,
                ..
            }
            | WorkbenchPanelRelocateDestination::NewTab {
                terminal_context_id,
                ..
            }
            | WorkbenchPanelRelocateDestination::Panel {
                terminal_context_id,
                ..
            } => terminal_context_id
                .clone()
                .unwrap_or_else(|| self.terminal_context_id.clone()),
            WorkbenchPanelRelocateDestination::NewWorkspace { .. } => {
                WorkbenchTerminalContextId::parse(&identity(last_identity - 1))
                    .map_err(|_| PlanFailure::Internal)?
            }
            WorkbenchPanelRelocateDestination::Float {} => {
                floating_area::terminal_context_id(last_identity)?
            }
        };
        let revision = self.authority.next_revision()?;
        let mut candidate = snapshot.clone();
        let source = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| context.terminal_context_id == self.terminal_context_id)
            .ok_or(PlanFailure::Internal)?;
        let source_index = source
            .tabs
            .iter()
            .position(|tab| tab.tab_id == self.tab_id)
            .ok_or(PlanFailure::Internal)?;
        let mut moved = if closed_source_tab {
            if matches!(
                self.destination,
                WorkbenchPanelRelocateDestination::Panel { .. }
            ) {
                // Joining a Panel closes the emptied Tab as `content.move` does, with a group only
                // that Tab held; the other destinations keep relocation's empty groups.
                panel_contents::remove_tab(source, source_index).root
            } else {
                source.tabs.remove(source_index).root
            }
        } else {
            take_leaf_panel(&mut source.tabs[source_index].root, &self.panel_id)
                .ok_or(PlanFailure::Internal)?
        };
        // A floating destination is a new Area of the source's own Workspace, which it keeps.
        let closed_source_workspace_id = if source.tabs.is_empty()
            && !matches!(
                self.destination,
                WorkbenchPanelRelocateDestination::Float {}
            ) {
            panel_contents::close_emptied_workspace(
                &mut candidate,
                &self.terminal_context_id,
                &target_context_id,
            )?
        } else {
            None
        };
        let mut created_workspace_id = None;
        let mut created_directory_id = None;
        if let WorkbenchPanelRelocateDestination::NewWorkspace {
            project_id,
            primary_directory_id,
            primary_directory_path,
            label,
            ..
        } = &self.destination
        {
            let workspace_id = WorkbenchWorkspaceId::parse(&identity(last_identity - 2))
                .map_err(|_| PlanFailure::Internal)?;
            if let Some(path) = primary_directory_path {
                let directory_id = orchbee_workbench_protocol::WorkbenchDirectoryId::parse(
                    &identity(last_identity - 3),
                )
                .map_err(|_| PlanFailure::Internal)?;
                candidate
                    .navigation
                    .directories
                    .push(orchbee_workbench_protocol::Directory {
                        directory_id: directory_id.clone(),
                        worker_id: directory_worker.ok_or(PlanFailure::Internal)?.clone(),
                        path: path.clone(),
                        machine: None,
                    });
                created_directory_id = Some(directory_id);
            }
            candidate.navigation.workspaces.push(Workspace {
                layout: None,
                terminal_directory: None,
                automatic_label: false,
                project_id: project_id.clone(),
                label: label.as_str().to_owned(),
                primary_directory_id: created_directory_id
                    .clone()
                    .or_else(|| primary_directory_id.clone()),
                terminal_context_id: target_context_id.clone(),
                workspace_id: workspace_id.clone(),
            });
            super::super::workspace_organization::append_workspace_order(
                &mut candidate.navigation,
                &workspace_id,
            );
            candidate.terminal_contexts.push(TerminalContext {
                groups: Vec::new(),
                tabs: Vec::new(),
                terminal_context_id: target_context_id.clone(),
            });
            created_workspace_id = Some(workspace_id);
        }
        if matches!(
            self.destination,
            WorkbenchPanelRelocateDestination::Float {}
        ) {
            floating_area::open(&mut candidate, &self.terminal_context_id, last_identity)?;
        }
        let transfer =
            (closed_source_tab || target_context_id != self.terminal_context_id).then(|| {
                WorkbenchPanelTransfer {
                    target_terminal_context_id: target_context_id.clone(),
                    closed_source_tab,
                    closed_source_workspace_id,
                    created_workspace_id,
                    created_directory_id,
                }
            });
        // A moved terminal keeps running where it runs, naming its machine wherever that differs
        // from its new Workspace's.
        super::super::creation_machine::rehome(
            &mut moved,
            &snapshot
                .navigation
                .context_placement(&self.terminal_context_id),
            &candidate.navigation.context_placement(&target_context_id),
        );
        let target = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| context.terminal_context_id == target_context_id)
            .ok_or(PlanFailure::Internal)?;
        let outcome = match (&self.destination, &minted) {
            (
                WorkbenchPanelRelocateDestination::Tab {
                    tab_id,
                    target_panel_id,
                    direction,
                    ..
                },
                Some(
                    minted @ Minted::Split {
                        split_id,
                        first_slot_id,
                        second_slot_id,
                    },
                ),
            ) => {
                let tab = target
                    .tabs
                    .iter_mut()
                    .find(|tab| &tab.tab_id == tab_id)
                    .ok_or(PlanFailure::Internal)?;
                let graft = match target_panel_id {
                    Some(panel_id) => super::super::panel_mut(&mut tab.root, panel_id)
                        .ok_or(PlanFailure::Internal)?,
                    None => &mut tab.root,
                };
                insert_at_root(graft, moved, *direction, minted);
                WorkbenchCommandOutcome::PanelRelocated {
                    revision,
                    terminal_context_id: self.terminal_context_id.clone(),
                    tab_id: self.tab_id.clone(),
                    panel_id: self.panel_id.clone(),
                    target_tab_id: tab_id.clone(),
                    split_id: split_id.clone(),
                    first_slot_id: first_slot_id.clone(),
                    second_slot_id: second_slot_id.clone(),
                    transfer,
                }
            }
            (
                WorkbenchPanelRelocateDestination::NewTab { .. }
                | WorkbenchPanelRelocateDestination::NewWorkspace { .. }
                | WorkbenchPanelRelocateDestination::Float {},
                Some(Minted::Tab { tab_id }),
            ) => {
                let label = match &self.destination {
                    WorkbenchPanelRelocateDestination::NewTab { label, .. }
                    | WorkbenchPanelRelocateDestination::NewWorkspace {
                        tab_label: label, ..
                    } => label.as_ref(),
                    WorkbenchPanelRelocateDestination::Tab { .. }
                    | WorkbenchPanelRelocateDestination::Panel { .. }
                    | WorkbenchPanelRelocateDestination::Float {} => None,
                };
                place.open(target, tab_id.clone(), label, moved)?;
                WorkbenchCommandOutcome::PanelRelocatedToNewTab {
                    revision,
                    terminal_context_id: self.terminal_context_id.clone(),
                    tab_id: self.tab_id.clone(),
                    panel_id: self.panel_id.clone(),
                    new_tab_id: tab_id.clone(),
                    transfer,
                }
            }
            (
                WorkbenchPanelRelocateDestination::Panel {
                    tab_id,
                    panel_id,
                    index,
                    ..
                },
                None,
            ) => {
                let PanelNode::Panel(moved) = moved else {
                    return Err(PlanFailure::Internal);
                };
                let panel = target
                    .tabs
                    .iter_mut()
                    .find(|tab| &tab.tab_id == tab_id)
                    .and_then(|tab| tab.root.panel_mut(panel_id))
                    .ok_or(PlanFailure::Internal)?;
                // The target is another Panel, so the move left its contents as resolved.
                let boundary = index.map_or(panel.contents.len(), |index| index.value());
                if boundary > panel.contents.len() {
                    return Err(PlanFailure::Internal);
                }
                panel.contents.splice(boundary..boundary, moved.contents);
                WorkbenchCommandOutcome::PanelRelocatedIntoPanel {
                    revision,
                    terminal_context_id: target_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                }
            }
            // Destination planning fixes the minted identity shape; a cross-shape pair cannot form a valid relocation.
            _ => return Err(PlanFailure::Internal),
        };
        // Check the resulting shape, allowing a final-leaf exchange at capacity.
        if exceeds_shape_limits(&candidate) {
            return Err(PlanFailure::Rejected(
                WorkbenchRejectionReason::ResourceLimit,
            ));
        }
        candidate.revision = revision;
        let projection = self.authority.prepare_projection(candidate)?;
        Ok(RelocationPlan {
            commit: CommitPlan {
                projection: Some(projection),
                last_identity: Some(last_identity),
                catalog_next: None,
                outcome,
            },
        })
    }
}

fn context<'a>(
    snapshot: &'a Snapshot,
    id: &WorkbenchTerminalContextId,
) -> Result<&'a TerminalContext, PlanFailure> {
    snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == id)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TerminalContextUnavailable,
        ))
}
